import Foundation

/// Turns a proposed delta into what actually happened.
///
/// The rule this file exists to enforce: **the game master's prose is authoritative
/// about the story, and authoritative about nothing else.** Every number is
/// recomputed from the Outcome Ledger, every id is resolved against what is
/// already on file, and anything that does not reconcile is recorded as a warning
/// rather than thrown away or believed.
///
/// Nothing here fails a turn. A delta that references a quest that does not exist,
/// removes an item never held, or names a stat that is not a stat, produces a
/// warning and carries on — the scene has already been written and the player has
/// already read it. Losing it to a bookkeeping dispute would be the worst outcome
/// available.
public struct DeltaApplier: Sendable {
    let rules: Configuration.Game

    public init(rules: Configuration.Game = .init()) {
        self.rules = rules
    }

    public struct Applied: Sendable {
        /// Memberwise-empty, so a caller reconstructing a past turn from the
        /// database can fill in what it knows and leave the rest.
        public init() {}

        public var warnings: [String] = []
        public var check: CheckRecord?
        public var damageTaken: Int = 0
        public var damageDealt: Int = 0
        public var xpAwarded: Int = 0
        public var levelsGained: Int = 0
        public var died: Bool = false
        public var toll: Progression.DeathToll?
        public var suggestedActions: [String] = []
        public var summary: String = ""
    }

    /// Applies one delta to the store, returning what really happened.
    public func apply(
        _ delta: Delta,
        turn: Int,
        ledger: OutcomeLedger,
        store: CampaignStore,
        randomiser: inout Dice
    ) async throws -> Applied {
        var applied = Applied()
        var character = try await store.character()

        applied.summary = delta.narrationSummary ?? ""
        applied.suggestedActions = Array((delta.suggestedActions ?? []).prefix(4))

        try await applyLocation(delta, turn: turn, store: store, character: &character, into: &applied)
        // After the location, so anybody the scene introduces is placed in the
        // room the scene actually established, not the one it left.
        try await applyEntities(
            delta, turn: turn, locationID: character.locationID, store: store, into: &applied
        )
        try await applyRelations(delta, turn: turn, store: store, into: &applied)
        try await applyInventory(delta, turn: turn, store: store, into: &applied)
        try await applyQuests(delta, turn: turn, store: store, into: &applied)
        applyConditions(delta, to: &character)
        applyCurrency(delta, to: &character, into: &applied)

        // The check comes after the world is updated, so a hostile the GM only
        // just introduced is already on file when its damage is worked out.
        try await resolveCheck(delta, turn: turn, ledger: ledger, store: store, character: &character, into: &applied)
        try await awardExperience(delta, turn: turn, store: store, character: &character, into: &applied)

        if character.isDead {
            let inventory = try await store.inventory()
            let toll = Progression.die(&character, inventory: inventory, rules: rules, randomiser: &randomiser)
            applied.died = true
            applied.toll = toll

            if let dropped = toll.itemDropped {
                try await store.removeItem(dropped, quantity: 1)
            }
        }

        try await store.save(character)
        return applied
    }

    // MARK: - The check

    /// Re-resolves the declared check against the ledger.
    ///
    /// The GM chose the row; the server owns the arithmetic. A slot, stat or tier
    /// that is not in the ledger cannot be resolved at all, so it is dropped with
    /// a warning — inventing a check after the fact would be exactly the fudging
    /// the ledger exists to prevent.
    private func resolveCheck(
        _ delta: Delta,
        turn: Int,
        ledger: OutcomeLedger,
        store: CampaignStore,
        character: inout Character,
        into applied: inout Applied
    ) async throws {
        guard let declared = delta.check else { return }

        // A check that could not be *read* is not the same as a turn that needed
        // no check, and for eighteen real turns the two were indistinguishable —
        // both arrived here as a nil and left through a silent return. Whenever a
        // check was declared and something about it is unusable, say so: this is
        // the one table whose value is that nothing in it was fudged, and a turn
        // that quietly recorded no roll is how it came to hold nothing at all.
        guard let stat = declared.stat, let tier = declared.tier else {
            applied.warnings.append(Self.unreadable(declared))
            return
        }

        let slot = declared.slot ?? 1
        guard let outcome = ledger.outcome(slot: slot, stat: stat, tier: tier) else {
            applied.warnings.append(
                "The game master called for a \(stat.rawValue)/\(tier.rawValue) check in slot \(slot), "
                + "which is not in this turn's ledger. No check was applied."
            )
            return
        }

        let record = CheckRecord(
            turn: turn,
            slot: slot,
            stat: stat,
            tier: tier,
            what: declared.what ?? "",
            roll: outcome.roll,
            modifier: outcome.modifier,
            dc: outcome.dc,
            margin: outcome.margin,
            succeeded: outcome.succeeded
        )
        try await store.record(record)
        applied.check = record

        // Only a declared attack exchanges blows. A skill check may well name
        // somebody — shadowing them, lying to them, picking their pocket — and
        // its consequences belong to the narration, not to anybody's HP.
        guard declared.intent == "attack" else { return }
        guard let targetID = declared.target, !targetID.isEmpty else {
            applied.warnings.append("An attack was declared with no target. No damage was applied.")
            return
        }

        // The ledger is built before the game master writes, so it cannot contain
        // somebody the same turn invented — and "walk up and punch the stranger"
        // invents one routinely. Falling back to the stored entity costs nothing
        // in integrity: the roll, the DC and the margin all still come from the
        // pre-cast ledger, and only the target's threat and remaining health are
        // read from the database, where `applyEntities` has just written them.
        let hostile: OutcomeLedger.Hostile
        if let known = ledger.hostile(id: targetID) {
            hostile = known
        } else if let entity = try await store.entity(id: targetID) {
            hostile = OutcomeLedger.Hostile(
                id: entity.id,
                name: entity.name,
                threat: entity.threat,
                hp: entity.hp ?? (10 + entity.threat * 6)
            )
        } else {
            applied.warnings.append(
                "The check attacked '\(targetID)', who is not in the world. No damage was applied."
            )
            return
        }

        if outcome.succeeded {
            applied.damageDealt = outcome.damageDealt
            let remaining = max(0, hostile.hp - outcome.damageDealt)
            var updated = Entity(id: hostile.id, kind: .npc, name: hostile.name)
            updated.attributes = ["threat": "\(hostile.threat)", "hp": "\(remaining)"]
            updated.status = remaining == 0 ? "dead" : "active"
            updated.importance = 2
            try await store.upsert(updated, turn: turn)
        } else {
            applied.damageTaken = hostile.damage(margin: outcome.margin)
            Progression.apply(damage: applied.damageTaken, to: &character)
        }
    }

    /// Why a declared check could not be resolved, in the words of what was wrong.
    ///
    /// Named rather than inlined because the stat case has to say the renamed word
    /// back: "the stat 'sinew' is not one this game has" is a sentence somebody can
    /// act on, where "the check could not be read" sends them to the parser.
    private static func unreadable(_ check: Delta.Check) -> String {
        let what = check.what.map { " (\($0))" } ?? ""

        if let written = check.unreadableStat {
            return "The game master declared a check\(what) on '\(written)', which is not one of "
                + "this game's stats (\(Stat.allCases.map(\.rawValue).joined(separator: ", "))). "
                + "No check was applied."
        }
        if check.stat == nil {
            return "The game master declared a check\(what) with no stat. No check was applied."
        }
        return "The game master declared a check\(what) with no difficulty tier. No check was applied."
    }

    // MARK: - The world

    private func applyLocation(
        _ delta: Delta,
        turn: Int,
        store: CampaignStore,
        character: inout Character,
        into applied: inout Applied
    ) async throws {
        guard let location = delta.location, let id = location.id, !id.isEmpty else { return }

        var place = try await store.entity(id: id)
            ?? Entity(id: id, kind: .place, name: location.name ?? id)
        if let name = location.name, !name.isEmpty { place.name = name }
        if let summary = location.summary, !summary.isEmpty { place.summary = summary }
        // Where the player is is always in scope, so it is always worth briefing.
        place.importance = max(place.importance, 2)

        try await store.upsert(place, turn: turn)
        character.locationID = id
    }

    private func applyEntities(
        _ delta: Delta,
        turn: Int,
        locationID: String,
        store: CampaignStore,
        into applied: inout Applied
    ) async throws {
        for proposed in delta.entities ?? [] {
            // A name is what it takes to *create* somebody, and for a while it was
            // required to do anything at all — so an update to somebody who already
            // exists was thrown away for lacking the one field it did not need.
            // Found when the game master shut a gate on a patrol with
            // `{"id": "npc_weepers_arch_patrol", "present": false}`: correct, and
            // dropped, because presence needs only the id that was right there.
            //
            // Named path first, because matching an existing name is what stops the
            // same person being created twice under two ids. An unknown name is
            // created rather than rejected — the game master inventing a character
            // is the game working.
            var entity: Entity
            if let name = proposed.name, !name.isEmpty {
                let kind = proposed.kind ?? .npc
                entity = try await store.entity(named: name, kind: kind)
                    ?? Entity(id: proposed.id ?? Self.slug(name, kind: kind), kind: kind, name: name)
            } else if let id = proposed.id, !id.isEmpty, let known = try await store.entity(id: id) {
                // No name, but an id already on file. Everything below this point
                // needs the row, not the word, and the row is here.
                entity = known
            } else if let id = proposed.id, !id.isEmpty {
                applied.warnings.append(
                    "An entity was declared as '\(id)' with no name, and no such entity exists. "
                    + "Nothing was created, because there is nothing to call it."
                )
                continue
            } else {
                applied.warnings.append("An entity was declared with neither a name nor an id, and was ignored.")
                continue
            }

            // The kind of an entity already on file is what is on file. Only a
            // creation takes it from the delta, which the named path above did.
            let kind = entity.kind

            if let summary = proposed.summary, !summary.isEmpty { entity.summary = summary }
            if let status = proposed.status, !status.isEmpty { entity.status = status }
            if let importance = proposed.importance { entity.importance = importance.clamped(to: 1...3) }
            if var attributes = proposed.attributes {
                // `hp` is the server's number and nobody else's. The game master
                // sets `threat`, which is characterisation — how dangerous is this
                // person — and health is derived from it and then tracked by
                // `resolveCheck`, which is the only thing allowed to move it.
                //
                // Found on turn 26 of a real campaign: a beadle the server had
                // beaten down to 8 was written back up to 14 by an upsert, silently
                // healing him mid-fight. Nothing warned, because merging what the
                // delta proposed is exactly what this line did.
                //
                // The cause was not a disobedient model. The contract's own example
                // showed an entity carrying `"hp": "18"`, three lines above the
                // sentence forbidding it — so the briefing demonstrated the thing it
                // prohibited, and the game master followed the example, which is the
                // right thing for it to do. The example is fixed; this is the guard
                // that should have been here anyway, because a rule the server does
                // not enforce is a rule the server does not have.
                if let claimed = attributes.removeValue(forKey: "hp") {
                    applied.warnings.append(
                        "The game master set \(entity.name)'s health to \(claimed). "
                        + "Health is the server's to compute, so it was ignored."
                    )
                }
                entity.attributes.merge(attributes) { _, new in new }
            }

            try await store.upsert(entity, turn: turn)

            // Re-read the id: an upsert that matched an existing row keeps the id
            // already on file, and a fact attached to the proposed id would be
            // orphaned. Keyed off the resolved entity's own name rather than the
            // delta's, which the id path has not got one of.
            let storedID = try await store.entity(named: entity.name, kind: kind)?.id ?? entity.id
            for fact in proposed.facts ?? [] where !fact.isEmpty {
                try await store.addFact(fact, to: storedID, turn: turn)
            }

            if proposed.op == "remove" {
                var departed = entity
                departed.status = "gone"
                try await store.upsert(departed, turn: turn)
            }

            // Presence is what the next briefing reads to decide who is in the
            // room, so a scene that introduces somebody without recording it
            // leaves them out of the very next turn's context — the fastest way
            // for a conversation to be forgotten mid-sentence.
            guard let present = proposed.present, !locationID.isEmpty else { continue }
            if present {
                try await store.place(storedID, at: locationID, turn: turn)
            } else {
                try await store.upsert(Relation(
                    subjectID: storedID, verb: "is at", objectID: locationID,
                    turn: turn, active: false
                ))
            }
        }
    }

    private func applyRelations(
        _ delta: Delta,
        turn: Int,
        store: CampaignStore,
        into applied: inout Applied
    ) async throws {
        for proposed in delta.relations ?? [] {
            guard
                let subject = proposed.subject, !subject.isEmpty,
                let verb = proposed.verb, !verb.isEmpty,
                let object = proposed.object, !object.isEmpty
            else {
                applied.warnings.append("An incomplete relation was ignored.")
                continue
            }

            // "is at" is presence, and presence has to replace rather than
            // accumulate or every room fills up with everyone who ever stood in it.
            if verb == "is at" {
                try await store.place(subject, at: object, turn: turn)
            } else {
                try await store.upsert(Relation(
                    subjectID: subject,
                    verb: verb,
                    objectID: object,
                    turn: turn,
                    active: proposed.active ?? true
                ))
            }
        }
    }

    private func applyInventory(
        _ delta: Delta,
        turn: Int,
        store: CampaignStore,
        into applied: inout Applied
    ) async throws {
        for proposed in delta.inventory ?? [] {
            guard let item = proposed.item, !item.isEmpty else { continue }
            let quantity = max(1, proposed.qty ?? 1)

            if proposed.op == "remove" {
                let held = try await store.removeItem(item, quantity: quantity)
                if !held {
                    applied.warnings.append("The scene removed '\(item)', which was not being carried.")
                }
                continue
            }

            try await store.addItem(InventoryItem(
                item: item,
                quantity: quantity,
                isQuestItem: proposed.isQuestItem ?? false,
                notes: proposed.notes ?? "",
                acquiredTurn: turn
            ))
        }
    }

    private func applyQuests(
        _ delta: Delta,
        turn: Int,
        store: CampaignStore,
        into applied: inout Applied
    ) async throws {
        let open = try await store.quests(state: nil)

        for proposed in delta.quests ?? [] {
            guard let id = proposed.id, !id.isEmpty else { continue }

            guard var quest = open.first(where: { $0.id == id }) else {
                guard let title = proposed.title, !title.isEmpty else {
                    applied.warnings.append("The scene updated quest '\(id)', which does not exist.")
                    continue
                }
                var created = Quest(id: id, title: title)
                created.state = proposed.state ?? .open
                created.tier = (proposed.tier ?? 1).clamped(to: 1...5)
                created.giverID = proposed.giver ?? ""
                created.notes = proposed.note ?? ""
                created.openedTurn = turn
                try await store.upsert(created)
                continue
            }

            if let title = proposed.title, !title.isEmpty { quest.title = title }
            if let note = proposed.note, !note.isEmpty { quest.notes = note }
            if let tier = proposed.tier { quest.tier = tier.clamped(to: 1...5) }
            if let state = proposed.state {
                quest.state = state
                if state != .open { quest.closedTurn = turn }
            }
            try await store.upsert(quest)
        }
    }

    private func applyConditions(_ delta: Delta, to character: inout Character) {
        guard let conditions = delta.conditions else { return }

        var current = Set(character.conditions.map { $0.lowercased() })
        for removed in conditions.remove ?? [] { current.remove(removed.lowercased()) }
        for added in conditions.add ?? [] where !added.isEmpty { current.insert(added.lowercased()) }

        // Capped so a run of eventful turns cannot bury the sheet under a dozen
        // adjectives, each of which then has to be briefed every turn.
        character.conditions = Array(current.sorted().prefix(6))
    }

    /// Currency changes hands, within reason.
    ///
    /// Clamped because the GM has no sense of scale for money — a scene where a
    /// merchant "pays handsomely" can produce any number at all, and an unbounded
    /// one makes the economy meaningless within a few turns.
    private func applyCurrency(_ delta: Delta, to character: inout Character, into applied: inout Applied) {
        guard let change = delta.currencyChange, change != 0 else { return }
        let bounded = change.clamped(to: -500...500)

        if bounded != change {
            applied.warnings.append("Currency change of \(change) was clamped to \(bounded).")
        }
        character.currency = max(0, character.currency + bounded)
    }

    private func awardExperience(
        _ delta: Delta,
        turn: Int,
        store: CampaignStore,
        character: inout Character,
        into applied: inout Applied
    ) async throws {
        let flags = delta.xpFlags ?? []
        guard !flags.isEmpty else { return }

        // Both scalers come from what the world says, not from what the delta
        // claims: the tier of a quest actually closed this turn, and the threat of
        // the hostile actually fought. Keyed on the turn rather than on the check,
        // because a quest can be completed by talking to somebody and that rolls
        // no dice at all.
        let closed = try await store.quests(state: nil).filter { $0.closedTurn == turn && $0.state == .done }
        let questTier = closed.map(\.tier).max() ?? 1
        let threat = delta.hostiles?.compactMap(\.threat).max() ?? 1

        applied.xpAwarded = Progression.xp(for: flags, questTier: questTier, threat: threat)
        applied.levelsGained = Progression.award(xp: applied.xpAwarded, to: &character, rules: rules)
    }

    /// A stable id from a name: `npc_kestrel`, `loc_the_ivory_vault`.
    public static func slug(_ name: String, kind: EntityKind) -> String {
        let prefix: String
        switch kind {
        case .npc: prefix = "npc"
        case .place: prefix = "loc"
        case .faction: prefix = "fac"
        case .item: prefix = "itm"
        case .creature: prefix = "cre"
        case .organisation: prefix = "org"
        }

        let body = name
            .lowercased()
            .map { $0.isLetter || $0.isNumber ? $0 : "_" }
            .reduce(into: "") { result, character in
                if character == "_", result.hasSuffix("_") { return }
                result.append(character)
            }
            .trimmingCharacters(in: CharacterSet(charactersIn: "_"))

        return "\(prefix)_\(body.isEmpty ? UUID().uuidString.prefix(8).lowercased() : body)"
    }
}

import Foundation

/// One turn, start to finish.
///
/// Roll the deck → assemble the briefing → call the game master → parse → verify →
/// apply → record. The order is the design: dice before prose, prose before
/// bookkeeping, and every number recomputed on the way back.
public actor TurnEngine {
    let store: CampaignStore
    let narrator: Narrator
    let configuration: Configuration
    let gate: TurnGate
    let chronicler: Chronicler

    private var dice: Dice

    public init(
        store: CampaignStore,
        narrator: Narrator,
        configuration: Configuration,
        seed: UInt64? = nil
    ) {
        self.store = store
        self.narrator = narrator
        self.configuration = configuration
        self.chronicler = Chronicler(narrator: narrator, configuration: configuration.briefing)
        self.dice = Dice(seed: seed)
        // One turn at a time. The Mini has 8 GB and an agy subprocess is not
        // small; more importantly, two turns resolving against the same world
        // would interleave their writes.
        self.gate = TurnGate(limit: 1)
    }

    public struct Outcome: Sendable {
        public let turn: Turn
        public let applied: DeltaApplier.Applied
        public let briefingTokens: Int
    }

    /// Plays one turn. `input` empty means "open the scene".
    ///
    /// The gate is taken and released explicitly rather than through
    /// `withTurn`, whose body must be `@Sendable` and so cannot capture this
    /// actor's own state. The guard itself is not optional: `run` suspends at
    /// every `await`, and actor reentrancy would otherwise let a second turn
    /// interleave its writes with the first one's against the same world.
    public func play(
        _ input: String,
        onProgress: (@Sendable (String) async -> Void)? = nil
    ) async throws -> Outcome {
        await gate.acquire()

        do {
            let outcome = try await run(input, onProgress: onProgress)
            await gate.release()
            return outcome
        } catch {
            await gate.release()
            throw error
        }
    }

    /// Answers a question out of character. Nothing happens.
    ///
    /// Deliberately not a turn, and deliberately not a shorter one. It takes no
    /// snapshot because there is nothing to take back, folds nothing because the
    /// turn count has not moved, rolls no dice because no outcome is available —
    /// and that last one is not merely tidiness. `dice` is a sequence: a deck
    /// drawn here would shift every roll after it, so asking a question before
    /// kicking a door would change what the door did. A player must never be
    /// able to feel that a question cost them something.
    ///
    /// It does take the gate, because it is still an `agy` subprocess and the
    /// Mini can afford one at a time.
    ///
    /// Nothing here fails the player either: a game master that cannot be
    /// reached leaves a recorded aside saying so, in the same spirit as a turn
    /// that keeps its scene when the bookkeeping is lost.
    public func ask(
        _ question: String,
        kind: Aside.Kind = .world,
        onProgress: (@Sendable (String) async -> Void)? = nil
    ) async throws -> Aside {
        await gate.acquire()

        do {
            let aside = try await answer(question, kind: kind, onProgress: onProgress)
            await gate.release()
            return aside
        } catch {
            await gate.release()
            throw error
        }
    }

    private func answer(
        _ question: String,
        kind: Aside.Kind,
        onProgress: (@Sendable (String) async -> Void)?
    ) async throws -> Aside {
        let campaign = try await store.campaign()
        let started = Date()

        // The same reads a turn does, minus the dice. `gather` is given an empty
        // deck rather than a drawn one: it builds a ledger this path throws away,
        // and building it from nothing is what guarantees the sequence the next
        // real turn draws from is untouched.
        let gathered = try await gather(input: question, campaign: campaign, deck: [], asideKind: kind)
        let builder = BriefingBuilder(configuration: configuration.briefing)
        let briefing = kind == .sensei
            ? builder.buildSensei(gathered.inputs)
            : builder.buildAside(gathered.inputs)

        let response = await narrator.execute(TurnRequest(
            prompt: briefing.text,
            isNewSession: true,
            onMonologue: onProgress
        ))

        var aside = Aside(afterTurn: campaign.turn, question: question)
        aside.kind = kind
        aside.elapsedMilliseconds = Int(Date().timeIntervalSince(started) * 1000)

        if response.isError {
            aside.status = "model_error"
            aside.answer = "The game master could not be reached."
        } else {
            // Stripped of any JSON block the model wrote out of habit. There is
            // no contract on this path, so a block that arrives anyway is not an
            // error — it is just something the player should not have to read.
            aside.answer = DeltaParser.parse(response.response).narration
        }

        try await store.record(aside)
        return aside
    }

    private func run(
        _ input: String,
        onProgress: (@Sendable (String) async -> Void)?
    ) async throws -> Outcome {
        var campaign = try await store.campaign()
        let number = campaign.turn + 1
        let started = Date()
        var snapshotWarning: String?

        // Before anything this turn writes. Taken here rather than beside the
        // apply — which is where the writes actually start — because this is the
        // one point every exit path has already passed, including the one where
        // the game master cannot be reached and the turn is recorded as a
        // failure. A snapshot the failure paths skip is a snapshot missing from
        // exactly the turns somebody wants to take back.
        //
        // It is a file copy of a database measured in hundreds of kilobytes,
        // against a model call measured in seconds. A turn that cannot be
        // snapshotted is still played: losing the scene over a rewind point
        // nobody has asked for yet would be the worse trade.
        do {
            try await store.takeSnapshot(turn: number)
        } catch {
            snapshotWarning = "This turn could not be snapshotted, so it cannot be taken back: \(error)"
        }

        // Fold anything owed before the briefing is assembled, so this turn is
        // briefed on the record as it now stands rather than on the record as it
        // was one window ago. Inside the gate, so the fold and a turn can never
        // want the one agy subprocess at the same time. See `Chronicler`.
        campaign = try await catchUpTheRecord(campaign, onProgress: onProgress)

        // The dice come first, before the game master has seen a word of what the
        // player typed. That ordering is the whole safeguard behind the ledger.
        let deck = dice.deck(slots: 3)
        let gathered = try await gather(input: input, campaign: campaign, deck: deck)
        let briefing = BriefingBuilder(configuration: configuration.briefing)
            .build(gathered.inputs, ledger: gathered.ledger)

        let briefingFile = try writeBriefing(briefing.text, turn: number)

        let response = await narrator.execute(TurnRequest(
            prompt: briefing.text,
            // Stateless by design: every turn is a fresh conversation, so the
            // briefing is the only thing the GM knows. See PRD.md §3.
            isNewSession: true,
            onMonologue: onProgress
        ))

        var turn = Turn(n: number)
        turn.playerInput = input
        turn.briefingFile = briefingFile
        turn.chapter = campaign.chapter
        turn.elapsedMilliseconds = Int(Date().timeIntervalSince(started) * 1000)

        guard !response.isError else {
            turn.narration = response.response
            turn.status = "model_error"
            turn.warnings = ["The game master could not be reached."] + [snapshotWarning].compactMap { $0 }
            try await store.record(turn)
            return Outcome(turn: turn, applied: DeltaApplier.Applied(), briefingTokens: briefing.estimatedTokens)
        }

        let parsed = DeltaParser.parse(response.response)
        turn.narration = parsed.narration
        turn.rawDelta(parsed.rawJSON)

        guard let delta = parsed.delta else {
            // The scene stands. The bookkeeping is what was lost, and the turn is
            // flagged so it is visible rather than silently absent.
            turn.status = "delta_missing"
            turn.warnings = parsed.warnings + [snapshotWarning].compactMap { $0 }
            campaign.turn = number
            try await store.record(turn)
            try await store.save(campaign)
            return Outcome(turn: turn, applied: DeltaApplier.Applied(), briefingTokens: briefing.estimatedTokens)
        }

        let applier = DeltaApplier(rules: configuration.game)

        // The generator moves through a local before going back onto the actor:
        // actor-isolated storage cannot be passed `inout` across an `await`, and
        // the alternative — handing the applier its own generator — would make the
        // death roll unreproducible from the seed the turn was played with.
        var randomiser = dice
        let applied = try await applier.apply(
            delta,
            turn: number,
            ledger: briefing.ledger,
            store: store,
            randomiser: &randomiser
        )
        dice = randomiser

        turn.summary = applied.summary.isEmpty
            ? BriefingBuilder.condense(parsed.narration, to: 160)
            : applied.summary
        turn.warnings = parsed.warnings + applied.warnings + briefing.droppedWarnings
            + [snapshotWarning].compactMap { $0 }
        turn.status = applied.died ? "death" : "ok"

        // Filed here rather than in `DeltaApplier`, because the applier's job is to
        // decide whether to believe a claim about the world and a vocabulary list
        // makes none. It is also the one place that knows the mode without reading
        // the campaign row a second time — and gating on the mode is what stops a
        // standard campaign whose game master volunteered a language block from
        // quietly accumulating a glossary nobody asked for.
        //
        // A language block that fails to arrive in a mode that wanted one is a
        // warning, not a failure. The scene is written and read; losing it over a
        // missing word list would be the worst outcome available, exactly as it is
        // for a missing delta.
        if campaign.mode.teachesLanguage {
            let words = delta.language?.vocabulary ?? []
            if words.isEmpty {
                turn.warnings.append("The game master returned no vocabulary for this turn.")
            } else {
                try await store.record(vocabulary: words, turn: number)
            }

            // Kept on the turn, and only when there was something of the player's to
            // correct. The opening scene has no input at all, and a turn whose input
            // was English — which M6 will refuse outright — has no Japanese in it
            // either; in both cases an empty list is the honest record, and a warning
            // about it would be the server complaining that nothing was wrong.
            // Verified against what the player actually typed, not believed. The
            // delta is proposed and never trusted, and a correction is the one kind
            // of claim where being wrong teaches the wrong thing: found in real play
            // on turn 2, where the game master quoted お金かない — か without dakuten —
            // and explained the mistake at length, when the player had written お金がない
            // correctly. A study tool that invents errors is worse than one that
            // misses them, because the player cannot tell and has no reason to doubt.
            let (kept, invented) = Self.verify(
                delta.language?.corrections ?? [], against: input
            )
            turn.corrections = kept
            for quoted in invented {
                turn.warnings.append(
                    "The game master corrected \"\(quoted)\", which is not in what you wrote. "
                    + "It was dropped."
                )
            }
        }

        campaign.turn = number
        campaign.playedAt = Date()
        if campaign.stage != .playing { campaign.stage = .playing }

        try await store.record(turn)
        try await store.save(campaign)

        if applied.died {
            try await store.record(WorldEvent(
                turn: number,
                kind: "death",
                description: "The character died and woke elsewhere.",
                locationID: gathered.inputs.character.locationID
            ))
        }

        // After the turn is safely recorded, never before. Pruning is the only
        // thing here that deletes, and it must never be the reason a turn was
        // lost — so it runs last and its failure is a warning on the next turn
        // rather than an error on this one.
        do {
            try await store.pruneSnapshots(configuration.snapshots, latestTurn: number)
        } catch {
            // Nothing the player can act on, and the disk cost of a missed prune
            // is one more copy of a small database.
        }

        return Outcome(turn: turn, applied: applied, briefingTokens: briefing.estimatedTokens)
    }

    /// Folds finished turns into the record, and closes a chapter when one ends.
    ///
    /// Returns the campaign because closing a chapter changes it, and the turn
    /// about to be played must be stamped with the chapter it actually belongs
    /// to rather than the one that ended a moment ago.
    ///
    /// Nothing here can fail the turn. A record that could not be folded is a
    /// briefing with a shorter memory; a turn refused over it would be a game
    /// that stops working after turn twelve.
    private func catchUpTheRecord(
        _ campaign: Campaign,
        onProgress: (@Sendable (String) async -> Void)?
    ) async throws -> Campaign {
        var campaign = campaign

        let written: [Recap]
        do {
            written = try await chronicler.catchUp(
                store: store,
                campaign: campaign,
                bible: try await store.bible(),
                onProgress: onProgress
            )
        } catch {
            return campaign
        }

        // A chapter closing is the one thing here with consequences outside the
        // recaps table: the counter the turns are stamped with moves on, and the
        // snapshot at this turn stops being disposable. That snapshot is the world
        // as the chapter ended — it was taken moments ago, at the top of this
        // turn — so the chapter is claimed by promoting it rather than by copying
        // the database a second time.
        for chapter in written where chapter.kind == "chapter" {
            campaign.chapter += 1
            try? await store.markSnapshot(turn: campaign.turn + 1, as: "chapter")

            try? await store.record(WorldEvent(
                turn: chapter.toTurn,
                kind: "chapter",
                description: "Chapter \(campaign.chapter - 1) ended: \(chapter.text)"
            ))
        }

        if !written.isEmpty { try await store.save(campaign) }
        return campaign
    }

    /// Reads everything the briefing needs, in one place.
    ///
    /// Recall is keyed on the player's input *plus* the last two turns' prose, so
    /// a follow-up like "ask him about it" — which names nothing at all — still
    /// retrieves the person and the subject the previous scene established.
    /// Splits corrections into the ones quoting the player and the ones that are not.
    ///
    /// Whitespace is normalised out of both sides before comparing, because a model
    /// quoting a sentence back drops or adds a space often and means nothing by it.
    /// Nothing else is normalised: the whole point is to catch a character the player
    /// did not type, and か is not が however leniently it is read.
    ///
    /// A correction with no `wrote` at all is kept. It cannot be checked, and the
    /// note may still be worth reading — `Present.scene` drops the ones with nothing
    /// to show.
    static func verify(
        _ corrections: [Delta.Language.Correction], against input: String
    ) -> (kept: [Delta.Language.Correction], invented: [String]) {
        let said = input.filter { !$0.isWhitespace }

        var kept: [Delta.Language.Correction] = []
        var invented: [String] = []

        for correction in corrections {
            guard let quoted = correction.wrote, !quoted.isEmpty else {
                kept.append(correction)
                continue
            }
            if said.contains(quoted.filter { !$0.isWhitespace }) {
                kept.append(correction)
            } else {
                invented.append(quoted)
            }
        }

        return (kept, invented)
    }

    private func gather(
        input: String, campaign: Campaign, deck: [Int], asideKind: Aside.Kind = .world
    ) async throws -> (inputs: BriefingBuilder.Inputs, ledger: OutcomeLedger) {
        let character = try await store.character()
        let bible = try await store.bible()
        let location = character.locationID.isEmpty ? nil : try await store.entity(id: character.locationID)
        let present = character.locationID.isEmpty ? [] : try await store.entitiesPresent(at: character.locationID)
        let recent = try await store.recentTurns(limit: configuration.briefing.verbatimTurns)

        let recallText = ([input] + recent.suffix(2).map(\.narration)).joined(separator: " ")
        let hits = try await store.recall(recallText, limit: configuration.briefing.recallLimit)

        var recalled: [(Entity, [EntityFact])] = []
        for hit in hits where hit.ref.hasPrefix("entity:") {
            let id = String(hit.ref.dropFirst("entity:".count))
            // Anything already in the room is in the briefing twice over
            // otherwise, and duplicated context is budget spent on nothing.
            guard !present.contains(where: { $0.id == id }), id != location?.id else { continue }
            guard let entity = try await store.entity(id: id) else { continue }
            recalled.append((entity, try await store.facts(for: id, limit: 4)))
        }

        // Everyone in the room who could be fought, not only those the game master
        // thought to rate. Found in play: a clerk introduced without a `threat`
        // attribute was not in the ledger, so a player who walked up and punched
        // him hit nothing at all. "Go anywhere, do anything" has to include
        // hitting the wrong person; `Entity.threat` supplies a default of 1 and
        // the ledger derives HP from it.
        let fightable = present.filter {
            ($0.kind == .npc || $0.kind == .creature) && $0.status == "active"
        }

        let inputs = BriefingBuilder.Inputs(
            campaign: campaign,
            bible: bible,
            character: character,
            location: location,
            present: present,
            quests: try await store.quests(state: .open),
            inventory: try await store.inventory(),
            recentTurns: recent,
            // The first turn that will be quoted verbatim, not the last one
            // before it: a recap that reaches into the verbatim window still
            // carries everything before it. See `recaps(before:)`.
            recaps: try await store.recaps(
                before: campaign.turn - configuration.briefing.verbatimTurns + 1
            ),
            recalled: recalled,
            // Only those since the last turn. Everything older has either been
            // overtaken by a scene or was never about the world; quoting it
            // forever would make an aside a second, permanent story channel.
            // Narrowed to the kind being briefed. A turn and a world aside both want
            // what the game master has said about the world; a sensei call wants what
            // the sensei has said about the language, and neither wants the other's.
            asides: try await store.pendingAsides(after: campaign.turn, kind: asideKind),
            // Read only in the mode that has any, so a standard campaign does not
            // pay a query per turn to be handed an empty list.
            taughtWords: campaign.mode.teachesLanguage
                ? try await store.mostSeenWords(limit: 12).map(\.written)
                : [],
            playerInput: input
        )

        return (inputs, OutcomeLedger(
            character: character,
            difficulty: campaign.difficulty,
            hostiles: fightable,
            deck: deck
        ))
    }

    /// Keeps the briefing on disk beside the campaign.
    ///
    /// Also stored on the turn row, but a file is what you actually reach for: the
    /// first question about a scene that contradicts itself is what the GM was
    /// told, and `cat` beats extracting a multi-kilobyte column by hand.
    private func writeBriefing(_ text: String, turn: Int) throws -> String {
        let name = String(format: "%04d.txt", turn)
        let url = store.dataRoot.briefings(for: store.slug).appendingPathComponent(name)
        try text.write(to: url, atomically: true, encoding: .utf8)
        return "briefings/\(name)"
    }
}

extension Turn {
    /// Stores the raw block as it arrived, so a delta that failed to decode can
    /// still be read back and understood after the fact.
    mutating func rawDelta(_ json: String) {
        deltaJSON = json
    }
}

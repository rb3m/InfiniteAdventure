import AdventureCore
import Foundation
import Hummingbird

/// World creation, refinement, and character creation.
///
/// The same three model calls the terminal wizard makes, behind HTTP. The wizard
/// itself — the questions — lives in the client, which is the whole reason
/// `WorldSmith` holds no questions and the wizard holds no model calls.
func addCreationRoutes(to router: some RouterMethods<AdventureRequestContext>, services: Services) {

    /// Answers in, a world out. The campaign row is written *before* the model
    /// call, so a failure there costs the call and not the answers.
    router.post("/api/campaigns") { request, context -> API.DraftView in
        let body = try await request.decode(as: API.CreateRequest.self, context: context)

        // A name the player did not choose must not collide with one they made
        // earlier. Without this, a second "weird west" campaign lands on the
        // first one's directory and is refused as already having a world — which
        // reads as the game refusing to let you play the same genre twice.
        // The `await` is lifted out of the `??`, whose right side is an autoclosure
        // and cannot suspend.
        let existing = await services.dataRoot.campaignIDs()
        let slug = body.slug.map { Slug.make($0) }
            ?? Slug.unique(Slug.make(body.genre), taken: existing)

        let store = try await services.store(for: slug)
        var campaign = try await store.campaign()

        guard campaign.stage == .world else {
            throw HTTPError(.conflict, message: "Campaign '\(slug)' already has a world.")
        }

        campaign.genre = body.genre
        campaign.scale = Scale(rawValue: body.scale) ?? .region
        campaign.difficulty = Difficulty(rawValue: body.difficulty) ?? .standard
        campaign.tone = Tone(
            humour: body.tone.humour.clamped(to: 0...10),
            grit: body.tone.grit.clamped(to: 0...10),
            darkness: body.tone.darkness.clamped(to: 0...10),
            weirdness: body.tone.weirdness.clamped(to: 0...10),
            power: body.tone.power.clamped(to: 0...10),
            combat: body.tone.combat.clamped(to: 0...10)
        )
        campaign.wishes = body.wishes ?? ""
        try await store.save(campaign)

        var draft = try await services.smith().draftWorld(for: campaign) { message in
            await services.events.broadcast(.monologue(message))
        }
        draft.bible.normalise()
        await services.setDraft(draft, for: slug)

        return Present.draft(draft, slug: slug, statPool: await services.configuration.game.startingStatPool)
    }

    router.post("/api/campaigns/:slug/refine") { request, context -> API.DraftView in
        let slug = try context.parameters.require("slug")
        let body = try await request.decode(as: API.RefineRequest.self, context: context)

        guard let current = await services.draft(for: slug) else {
            throw HTTPError(.conflict, message: "There is no draft world to revise.")
        }

        let store = try await services.store(for: slug)
        let campaign = try await store.campaign()

        var revised = try await services.smith().refineWorld(
            current, for: campaign, instruction: body.instruction
        ) { message in
            await services.events.broadcast(.monologue(message))
        }
        revised.bible.normalise()
        await services.setDraft(revised, for: slug)

        return Present.draft(revised, slug: slug, statPool: await services.configuration.game.startingStatPool)
    }

    /// Approving the draft is what actually writes a world.
    ///
    /// Until this point an abandoned creation leaves nothing behind but an empty
    /// campaign row, which is why the draft is held in memory rather than on disk.
    router.post("/api/campaigns/:slug/approve") { _, context -> API.DraftView in
        let slug = try context.parameters.require("slug")

        guard let draft = await services.draft(for: slug) else {
            throw HTTPError(.conflict, message: "There is no draft world to approve.")
        }

        let store = try await services.store(for: slug)
        var campaign = try await store.campaign()

        campaign.title = draft.title
        campaign.currencyName = draft.currencyName
        campaign.stage = .character
        try await store.save(campaign)
        try await store.save(draft.bible)
        try await Seed.world(draft.bible, into: store)

        await services.setDraft(nil, for: slug)
        return Present.draft(draft, slug: slug, statPool: await services.configuration.game.startingStatPool)
    }

    /// What creation currently has to offer, whether or not it has been approved.
    ///
    /// This is what makes character creation resumable in a browser. The draft
    /// lives in memory until approval, but afterwards the bible is on disk — and
    /// a campaign left at the `character` stage needs its options back before it
    /// can go any further. Without this a closed tab stranded a world that had
    /// been approved and paid for.
    router.get("/api/campaigns/:slug/creation") { _, context -> API.DraftView in
        let slug = try context.parameters.require("slug")
        let pool = await services.configuration.game.startingStatPool

        if let pending = await services.draft(for: slug) {
            return Present.draft(pending, slug: slug, statPool: pool)
        }

        let store = try await services.store(for: slug)
        let campaign = try await store.campaign()
        let bible = try await store.bible()

        guard !bible.characterOptions.professions.isEmpty else {
            throw HTTPError(.notFound, message: "This campaign has no world yet.")
        }

        var draft = WorldSmith.Draft()
        draft.title = campaign.title
        draft.currencyName = campaign.currencyName
        draft.bible = bible
        return Present.draft(draft, slug: slug, statPool: pool)
    }

    /// The character, and the opening scene in the same call.
    ///
    /// Together because a character without a scene is a dead end the player
    /// cannot act on, and splitting them would let a browser leave a campaign
    /// stuck at `opening` with no obvious way forward.
    router.post("/api/campaigns/:slug/character") { request, context -> API.TurnResult in
        let slug = try context.parameters.require("slug")
        let body = try await request.decode(as: API.CharacterRequest.self, context: context)

        let store = try await services.store(for: slug)
        var campaign = try await store.campaign()

        guard campaign.stage == .character || campaign.stage == .opening else {
            throw HTTPError(.conflict, message: "This campaign is not waiting for a character.")
        }

        let bible = try await store.bible()
        let rules = await services.configuration.game

        var character = try await store.character()
        character.name = body.name
        character.origin = body.origin
        character.profession = body.profession
        character.background = body.background
        character.motivation = body.motivation ?? ""
        character.appearance = body.appearance ?? ""
        try await store.save(character)

        let outfit = try await services.smith().outfit(
            character, campaign: campaign, bible: bible,
            statTotal: rules.startingStatPool + Stat.allCases.count
        ) { message in
            await services.events.broadcast(.monologue(message))
        }

        character.stats = Spend.stats(
            requested: body.stats,
            suggested: outfit.suggestedStats,
            pool: rules.startingStatPool,
            maximum: rules.maxStat
        )
        character.backstory = outfit.backstory
        if character.appearance.isEmpty { character.appearance = outfit.appearance }
        character.currency = max(0, outfit.currency)
        character.level = 1
        character.xp = 0
        character.hpMax = Progression.hpMax(might: character.stats.might, level: 1, rules: rules)
        character.hp = character.hpMax

        var start = Entity(
            id: outfit.location.id.isEmpty ? "loc_start" : outfit.location.id,
            kind: .place,
            name: outfit.location.name.isEmpty ? "Where it starts" : outfit.location.name
        )
        start.summary = outfit.location.summary
        start.importance = 3
        try await store.upsert(start, turn: 0)
        character.locationID = start.id

        for item in outfit.items where !item.item.isEmpty {
            try await store.addItem(InventoryItem(
                item: item.item, isQuestItem: item.isQuestItem,
                notes: item.notes, acquiredTurn: 0
            ))
        }

        try await store.save(character)
        campaign.stage = .opening
        try await store.save(campaign)

        // The opening is an ordinary turn with no input, exactly as in the
        // terminal. One place for the tone and the delta contract, not two.
        let engine = try await services.engine(for: slug)
        let outcome = try await engine.play("") { message in
            await services.events.broadcast(.monologue(message))
        }

        let scene = Present.scene(
            turn: outcome.turn, applied: outcome.applied,
            bible: bible, briefingTokens: outcome.briefingTokens
        )
        let sheet = try await Routes.sheet(store: store)

        await services.events.broadcast(.encode(scene, as: .scene))
        await services.events.broadcast(.encode(sheet, as: .sheet))

        return API.TurnResult(scene: scene, sheet: sheet)
    }
}

/// Turning a title into a campaign directory name.
enum Slug {
    static func make(_ raw: String) -> String {
        let body = raw
            .lowercased()
            .map { $0.isLetter || $0.isNumber ? $0 : "-" }
            .reduce(into: "") { result, character in
                if character == "-", result.hasSuffix("-") { return }
                result.append(character)
            }
            .trimmingCharacters(in: CharacterSet(charactersIn: "-"))

        // A slug is a directory name, so an empty one would write to the campaigns
        // directory itself and a long one would hit the filesystem's limit.
        let trimmed = String(body.prefix(48))
        return trimmed.isEmpty ? "campaign-\(Int(Date().timeIntervalSince1970))" : trimmed
    }

    /// The first free variant: `weird-west`, then `weird-west-2`, and so on.
    ///
    /// Numbered rather than stamped with a timestamp, because a slug is what the
    /// player sees in a URL and reads in a directory listing, and
    /// `weird-west-1789412034` is not something anybody wants to look at twice.
    static func unique(_ base: String, taken: [String]) -> String {
        let existing = Set(taken)
        guard existing.contains(base) else { return base }

        for suffix in 2...99 where !existing.contains("\(base)-\(suffix)") {
            return "\(base)-\(suffix)"
        }

        return "\(base)-\(Int(Date().timeIntervalSince1970))"
    }
}

/// Spending the stat pool, from whatever the client sent.
enum Spend {
    /// Honours the request when it fits the pool, falls back to the suggestion,
    /// and falls back again to an even spread.
    ///
    /// Validated rather than trusted, and not only against a malicious client: a
    /// browser with a stale pool size would otherwise create a character three
    /// points stronger than the rules allow, permanently and invisibly.
    static func stats(
        requested: API.CharacterRequest.StatsRequest?,
        suggested: Stats?,
        pool: Int,
        maximum: Int
    ) -> Stats {
        let budget = pool + Stat.allCases.count

        if let requested {
            let candidate = Stats(
                might: requested.might, wits: requested.wits,
                charm: requested.charm, guile: requested.guile
            )
            if isLegal(candidate, budget: budget, maximum: maximum) { return candidate }
        }

        if let suggested, isLegal(suggested, budget: budget, maximum: maximum) { return suggested }

        let each = budget / Stat.allCases.count
        var even = Stats(might: each, wits: each, charm: each, guile: each)
        even.might += budget - even.total
        return even
    }

    private static func isLegal(_ stats: Stats, budget: Int, maximum: Int) -> Bool {
        guard stats.total == budget else { return false }
        return Stat.allCases.allSatisfy { (1...maximum).contains(stats[$0]) }
    }
}

/// Writing a freshly approved bible into the world as entities.
enum Seed {
    /// Regions and factions become searchable rows immediately, rather than
    /// staying prose nobody can look up.
    static func world(_ bible: Bible, into store: CampaignStore) async throws {
        for region in bible.regions {
            var entity = Entity(
                id: DeltaApplier.slug(region.name, kind: .place), kind: .place, name: region.name
            )
            entity.summary = [region.feel, region.tension].filter { !$0.isEmpty }.joined(separator: ". ")
            entity.importance = 2
            try await store.upsert(entity, turn: 0)
        }

        for faction in bible.factions {
            var entity = Entity(
                id: DeltaApplier.slug(faction.name, kind: .faction), kind: .faction, name: faction.name
            )
            entity.summary = "Wants \(faction.wants). Hates \(faction.hates)."
            entity.importance = 2
            try await store.upsert(entity, turn: 0)
            try await store.addFact("Wants \(faction.wants)", to: entity.id, turn: 0)
            try await store.addFact("Hates \(faction.hates)", to: entity.id, turn: 0)
        }

        guard !bible.lore.isEmpty else { return }
        var history = Entity(id: "org_history", kind: .organisation, name: "History")
        history.summary = "What everyone here knows about the past."
        try await store.upsert(history, turn: 0)
        for fact in bible.lore {
            try await store.addFact(fact, to: history.id, turn: 0)
        }
    }
}

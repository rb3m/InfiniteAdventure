import AdventureCore
import Foundation
import Hummingbird

/// Listing campaigns, reading one, and reading its world.
func addCampaignRoutes(to router: some RouterMethods<AdventureRequestContext>, services: Services) {

    router.get("/api/campaigns") { _, _ -> API.CampaignList in
        var summaries: [API.CampaignSummary] = []

        for slug in await services.dataRoot.campaignIDs() {
            // A directory that will not open is skipped rather than failing the
            // whole listing: one corrupt campaign must not hide the others.
            guard let store = try? await services.store(for: slug),
                  let campaign = try? await store.campaign(),
                  let character = try? await store.character()
            else { continue }

            summaries.append(Present.campaign(campaign, character: character))
        }

        return API.CampaignList(
            campaigns: summaries.sorted { $0.playedAt > $1.playedAt }
        )
    }

    router.get("/api/campaigns/:slug") { _, context -> API.TurnResult in
        let slug = try context.parameters.require("slug")
        let store = try await services.store(for: slug)
        let sheet = try await Routes.sheet(store: store)

        // The most recent scene, so a reconnecting browser has something to show
        // without asking for the whole history first.
        let campaign = try await store.campaign()
        let bible = try await store.bible()
        let last = try await store.turn(campaign.turn)

        let scene = last.map { Present.scene(turn: $0, checks: [], bible: bible) }
            ?? Present.emptyScene()

        return API.TurnResult(scene: scene, sheet: sheet)
    }

    router.get("/api/campaigns/:slug/history") { request, context -> API.History in
        let slug = try context.parameters.require("slug")
        let store = try await services.store(for: slug)
        let bible = try await store.bible()

        let limit = request.uri.queryParameters.get("limit", as: Int.self) ?? 30
        let turns = try await store.recentTurns(limit: min(max(limit, 1), 200))

        var scenes: [API.Scene] = []
        for turn in turns {
            scenes.append(Present.scene(
                turn: turn,
                checks: try await store.checks(turn: turn.n),
                bible: bible
            ))
        }

        // From one turn *before* the oldest one shown. An aside taken after turn
        // 11 is read above turn 12, so a window starting at 12 that asked only
        // for asides from 12 onwards would drop the one sitting at its top edge.
        let asides = try await store.asides(from: max((turns.first?.n ?? 1) - 1, 0))

        return API.History(turns: scenes, asides: asides.map(Present.aside))
    }

    router.get("/api/campaigns/:slug/bible") { _, context -> API.BibleView in
        let slug = try context.parameters.require("slug")
        let store = try await services.store(for: slug)
        return Present.bible(try await store.bible(), campaign: try await store.campaign())
    }

    router.get("/api/campaigns/:slug/sheet") { _, context -> API.Sheet in
        let slug = try context.parameters.require("slug")
        return try await Routes.sheet(store: try await services.store(for: slug))
    }

    /// Who you are. Not on the panel, and deliberately: the panel is a glance,
    /// read on every turn, and this is read when somebody comes back after a
    /// month having forgotten their own backstory.
    router.get("/api/campaigns/:slug/character") { _, context -> API.CharacterView in
        let slug = try context.parameters.require("slug")
        let store = try await services.store(for: slug)

        return Present.character(
            try await store.character(),
            campaign: try await store.campaign(),
            bible: try await store.bible()
        )
    }

    /// The story so far — the briefing's own memory, read back.
    router.get("/api/campaigns/:slug/story") { _, context -> API.StoryView in
        let slug = try context.parameters.require("slug")
        let store = try await services.store(for: slug)
        let campaign = try await store.campaign()

        // Everything folded, plus the turns since. `recaps(before:)` is asked for
        // the whole campaign rather than the briefing's window, because a player
        // reading the story wants all of it and a game master mid-turn does not.
        let recaps = try await store.recaps(before: campaign.turn + 1)
        let lastFolded = recaps.map(\.toTurn).max() ?? 0

        return Present.story(
            campaign: campaign,
            recaps: recaps,
            sinceLastFold: try await store.turns(from: lastFolded + 1, to: campaign.turn)
        )
    }

    // MARK: - MugenMonogatari

    router.get("/api/campaigns/:slug/glossary") { _, context -> API.GlossaryView in
        let slug = try context.parameters.require("slug")
        let store = try await services.store(for: slug)

        // An empty glossary rather than a 404 for a standard campaign. The dialog
        // that opens this is only on screen in the other mode, so reaching here at
        // all means something is confused — and answering "nothing" is a state the
        // browser already renders, where an error is a dead end in the middle of a
        // game.
        guard try await store.campaign().mode.teachesLanguage else {
            return Present.glossary([])
        }
        return Present.glossary(try await store.glossary())
    }

    /// Changing the level mid-campaign, which is the point of the mode.
    ///
    /// Deliberately not on the Settings page. Settings holds service-wide tunables
    /// that are the same for every campaign; this belongs to one story and changes
    /// in the middle of a scene, and putting it there would mean leaving the scene
    /// to reach it.
    ///
    /// No engine is dropped, unlike a settings change: the level is read from the
    /// campaign row when a briefing is assembled, so the next turn picks it up with
    /// nothing cached to invalidate.
    router.put("/api/campaigns/:slug/level") { request, context -> API.Sheet in
        let slug = try context.parameters.require("slug")
        let body = try await request.decode(as: API.LevelRequest.self, context: context)
        let store = try await services.store(for: slug)
        var campaign = try await store.campaign()

        guard campaign.mode.teachesLanguage else {
            throw HTTPError(.conflict, message: "This campaign is not played in a language.")
        }
        guard let level = JapaneseLevel(rawValue: body.level) else {
            throw HTTPError(.badRequest, message: "'\(body.level)' is not a level.")
        }

        let previous = campaign.jlptLevel
        campaign.jlptLevel = level
        try await store.save(campaign)

        // Recorded in the world's own memory rather than only in a column, because
        // this is the one setting that marks something the *player* did rather than
        // something the service was configured to do. It is the milestone the whole
        // mode exists for, and a campaign should be able to say when it happened.
        if previous != level, campaign.turn > 0 {
            try await store.record(WorldEvent(
                turn: campaign.turn,
                kind: "level",
                description: "The story moved from JLPT \(previous.label) to \(level.label)."
            ))
        }

        let sheet = try await Routes.sheet(store: store)
        await services.events.broadcast(.encode(sheet, as: .sheet))
        return sheet
    }

    // MARK: - Rewind

    router.get("/api/campaigns/:slug/rewind") { _, context -> API.RewindPoints in
        let slug = try context.parameters.require("slug")
        let store = try await services.store(for: slug)
        let campaign = try await store.campaign()
        let snapshots = try await store.snapshots()

        // One query for the labels rather than one per point: retention keeps up
        // to 40 of them and 40 round trips to name them would be absurd.
        var summaries: [Int: String] = [:]
        if let earliest = snapshots.map(\.turn).min() {
            for turn in try await store.turns(from: earliest, to: campaign.turn) {
                summaries[turn.n] = turn.summary.isEmpty ? turn.playerInput : turn.summary
            }
        }

        return Present.rewindPoints(snapshots, summaries: summaries, latestTurn: campaign.turn)
    }

    /// Takes the turn back. Out of character by design — `PRD.md` §8.1.
    ///
    /// The confirmation is the browser's job, and it has the discard count from
    /// `GET /rewind` to confirm against. What the server owes is that the answer
    /// says what it cost, and that the whole service is looking at the restored
    /// world afterwards rather than at a cached view of the one that was undone.
    router.post("/api/campaigns/:slug/rewind") { request, context -> API.TurnResult in
        let slug = try context.parameters.require("slug")
        let body = try await request.decode(as: API.RewindRequest.self, context: context)
        let store = try await services.store(for: slug)

        let rewound: CampaignStore.Rewound
        do {
            rewound = try await store.rewind(to: body.turn)
        } catch let error as CampaignStore.RewindError {
            throw HTTPError(.conflict, message: error.description)
        }

        // The engine caches nothing about the world, but it does hold the dice
        // sequence that a rewound turn would otherwise replay identically —
        // taking a turn back and getting the same roll again is not a rewind, it
        // is a slower way to lose. Dropping the engine reseeds it.
        await services.forgetEngine(slug)

        let campaign = try await store.campaign()
        let bible = try await store.bible()
        let scene = try await store.turn(campaign.turn).map { Present.scene(turn: $0, checks: [], bible: bible) }
            ?? Present.emptyScene()
        let sheet = try await Routes.sheet(store: store)

        let events = await services.events
        await events.broadcast(.encode(scene, as: .scene))
        await events.broadcast(.encode(sheet, as: .sheet))
        // Phrased as what was *lost*, not as where we landed. "Rewound to turn 2"
        // beside a screen showing turn 1 reads as an off-by-one bug; the world
        // before turn 2 is the world at the end of turn 1, and only one of those
        // two sentences matches what the player is looking at.
        let count = rewound.discardedTurns.count
        await events.broadcast(.notice(
            "Back to before turn \(rewound.to) — \(count) turn\(count == 1 ? "" : "s") discarded."
        ))

        return API.TurnResult(scene: scene, sheet: sheet)
    }
}

enum Routes {
    /// The side panel, assembled from six tables.
    ///
    /// One function rather than six endpoints, because the browser wants all of it
    /// at once and fetching the parts separately would show a scene beside a
    /// character sheet that has not caught up with it.
    static func sheet(store: CampaignStore) async throws -> API.Sheet {
        let campaign = try await store.campaign()
        let character = try await store.character()
        let location = character.locationID.isEmpty
            ? nil
            : try await store.entity(id: character.locationID)

        // Two reads a standard campaign has no reason to make. The glossary is
        // empty there and always will be, so asking would be two round trips on
        // every turn to be told nothing — and the mode is on the row already.
        let vocabulary = campaign.mode.teachesLanguage
            ? try await store.vocabulary(forTurn: campaign.turn)
            : []
        let glossaryCount = campaign.mode.teachesLanguage
            ? try await store.glossaryCount()
            : 0

        return Present.sheet(
            character: character,
            campaign: campaign,
            bible: try await store.bible(),
            inventory: try await store.inventory(),
            location: location,
            present: character.locationID.isEmpty
                ? []
                : try await store.entitiesPresent(at: character.locationID),
            quests: try await store.quests(state: .open),
            vocabulary: vocabulary,
            glossaryCount: glossaryCount
        )
    }
}

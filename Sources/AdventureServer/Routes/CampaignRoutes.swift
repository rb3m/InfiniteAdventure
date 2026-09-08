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

        let scene = last.map {
            Present.scene(turn: $0, checks: [], bible: bible)
        } ?? API.Scene(
            turn: 0, playerInput: "", narration: "", summary: "", status: "new",
            warnings: [], suggestedActions: [], check: nil,
            damageDealt: 0, damageTaken: 0, xpAwarded: 0, levelsGained: 0,
            death: nil, elapsedMilliseconds: 0, briefingTokens: 0
        )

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

        return API.History(turns: scenes)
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

        return Present.sheet(
            character: character,
            campaign: campaign,
            bible: try await store.bible(),
            inventory: try await store.inventory(),
            location: location,
            present: character.locationID.isEmpty
                ? []
                : try await store.entitiesPresent(at: character.locationID),
            quests: try await store.quests(state: .open)
        )
    }
}

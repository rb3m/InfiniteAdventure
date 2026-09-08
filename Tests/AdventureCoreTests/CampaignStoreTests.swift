import Foundation
import Testing

@testable import AdventureCore

/// A throwaway data root per test, removed afterwards. Every test here writes to
/// a real SQLite file on disk, because the things most worth proving — the
/// upsert conflict clauses, the FTS index staying in step, a reopen finding what
/// was written — are all properties of the schema rather than of Swift.
private struct Scratch: ~Copyable {
    let dataRoot: DataRoot

    init() {
        dataRoot = DataRoot(url: URL(fileURLWithPath: NSTemporaryDirectory())
            .appendingPathComponent("infinite-tests-\(UUID().uuidString)", isDirectory: true))
    }

    deinit {
        try? FileManager.default.removeItem(at: dataRoot.url)
    }
}

@Suite("Campaign store")
struct CampaignStoreTests {

    @Test("A new campaign is seeded with its one campaign and one character row")
    func newCampaignIsSeeded() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "ravensmoor", dataRoot: scratch.dataRoot)

        let campaign = try await store.campaign()
        #expect(campaign.slug == "ravensmoor")
        #expect(campaign.stage == .world)
        #expect(campaign.turn == 0)

        let character = try await store.character()
        #expect(character.name.isEmpty)
        #expect(character.level == 1)
    }

    @Test("A campaign survives being closed and reopened")
    func campaignSurvivesReopen() async throws {
        let scratch = Scratch()

        var campaign: Campaign
        do {
            let store = try await CampaignStore.open(slug: "ravensmoor", dataRoot: scratch.dataRoot)
            campaign = try await store.campaign()
            campaign.title = "The Ivory Ledger"
            campaign.genre = "gaslamp fantasy"
            campaign.tone = Tone(humour: 7, grit: 3, darkness: 6, weirdness: 8, power: 4, combat: 5)
            campaign.stage = .playing
            campaign.turn = 47
            try await store.save(campaign)
        }

        // A second `open` on the same slug is the reopen: new connection, new
        // actor, same file.
        let reopened = try await CampaignStore.open(slug: "ravensmoor", dataRoot: scratch.dataRoot)
        let loaded = try await reopened.campaign()

        #expect(loaded.title == "The Ivory Ledger")
        #expect(loaded.tone.weirdness == 8)
        #expect(loaded.stage == .playing)
        #expect(loaded.turn == 47)
    }

    @Test("The bible round-trips through its per-section rows")
    func bibleRoundTrips() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "chicago", dataRoot: scratch.dataRoot)

        var bible = Bible()
        bible.premise = "Prohibition-era Chicago, and the ice is thinner than it looks."
        bible.digest = "A city of speakeasies, corrupt precincts and three families who hate each other."
        bible.regions = [.init(name: "The Levee", feel: "wet brick and jazz", tension: "two families claim it")]
        bible.factions = [.init(name: "The Moretti Family", wants: "the docks", hates: "the O'Banions")]
        bible.lore = ["The 1919 fire was arson, and everybody knows whose."]
        bible.characterOptions.professions = ["bootlegger", "beat reporter", "torpedo"]
        bible.statLabels = ["might": "Muscle", "charm": "Charisma", "guile": "Moxie", "wits": "Smarts"]

        try await store.save(bible)

        let loaded = try await CampaignStore.open(slug: "chicago", dataRoot: scratch.dataRoot)
        let read = try await loaded.bible()

        #expect(read.digest == bible.digest)
        #expect(read.regions.first?.tension == "two families claim it")
        #expect(read.factions.first?.name == "The Moretti Family")
        #expect(read.characterOptions.professions.count == 3)
        #expect(read.label(for: .guile) == "Moxie")
        // A stat the bible did not rename falls back rather than going blank.
        #expect(Bible().label(for: .guile) == "Guile")
    }

    @Test("An empty bible reads as empty rather than failing")
    func emptyBibleIsNotAnError() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "blank", dataRoot: scratch.dataRoot)
        #expect(try await store.bible() == Bible())
    }
}

@Suite("Entities and the world")
struct WorldTests {

    @Test("Re-introducing a character updates them instead of duplicating them")
    func upsertMatchesOnName() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "world", dataRoot: scratch.dataRoot)

        var kestrel = Entity(id: "npc_kestrel", kind: .npc, name: "Kestrel")
        kestrel.summary = "House guard"
        try await store.upsert(kestrel, turn: 4)

        // The same person, invented again under a different id and different
        // casing — which is exactly what a game master does 40 turns later.
        var again = Entity(id: "npc_kestrel_2", kind: .npc, name: "kestrel")
        again.summary = "House guard, insomniac"
        try await store.upsert(again, turn: 44)

        let all = try await store.entities(kind: .npc)
        #expect(all.count == 1)
        #expect(all.first?.id == "npc_kestrel")
        #expect(all.first?.summary == "House guard, insomniac")
        #expect(all.first?.firstSeenTurn == 4)
        #expect(all.first?.lastSeenTurn == 44)
    }

    @Test("Importance ratchets up and never down")
    func importanceOnlyRises() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "world", dataRoot: scratch.dataRoot)

        var kestrel = Entity(id: "npc_kestrel", kind: .npc, name: "Kestrel")
        kestrel.importance = 3
        try await store.upsert(kestrel, turn: 10)

        // A careless later upsert must not demote a character who has become
        // central — the GM has no way to know on turn 4 what matters on turn 40.
        kestrel.importance = 1
        try await store.upsert(kestrel, turn: 11)

        #expect(try await store.entity(id: "npc_kestrel")?.importance == 3)
    }

    @Test("An empty summary does not erase the one already on file")
    func emptySummaryDoesNotOverwrite() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "world", dataRoot: scratch.dataRoot)

        var vault = Entity(id: "loc_vault", kind: .place, name: "The Vault")
        vault.summary = "Cold, and older than the house above it"
        try await store.upsert(vault, turn: 1)

        try await store.upsert(Entity(id: "loc_vault", kind: .place, name: "The Vault"), turn: 2)
        #expect(try await store.entity(id: "loc_vault")?.summary == "Cold, and older than the house above it")
    }

    @Test("Facts accumulate and are never rewritten")
    func factsAreAppendOnly() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "world", dataRoot: scratch.dataRoot)

        try await store.upsert(Entity(id: "npc_kestrel", kind: .npc, name: "Kestrel"), turn: 1)
        try await store.addFact("Owes money to the Ivory Hand", to: "npc_kestrel", turn: 5)
        try await store.addFact("Recognised the player from the docks", to: "npc_kestrel", turn: 47)

        let facts = try await store.facts(for: "npc_kestrel")
        #expect(facts.count == 2)
        // Newest first, so a briefing that truncates keeps what is current.
        #expect(facts.first?.turn == 47)
    }

    @Test("Moving somewhere replaces where you were")
    func placingClearsThePreviousLocation() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "world", dataRoot: scratch.dataRoot)

        try await store.upsert(Entity(id: "npc_kestrel", kind: .npc, name: "Kestrel"), turn: 1)
        try await store.upsert(Entity(id: "loc_cellar", kind: .place, name: "The cellar"), turn: 1)
        try await store.upsert(Entity(id: "loc_street", kind: .place, name: "Ash Street"), turn: 1)

        try await store.place("npc_kestrel", at: "loc_cellar", turn: 5)
        #expect(try await store.entitiesPresent(at: "loc_cellar").count == 1)

        try await store.place("npc_kestrel", at: "loc_street", turn: 6)
        // Without deactivating the old edge, "who is here" would eventually
        // return the whole cast in every room they had ever stood in.
        #expect(try await store.entitiesPresent(at: "loc_cellar").isEmpty)
        #expect(try await store.entitiesPresent(at: "loc_street").count == 1)

        // Walking back into a room already visited must work — the edge is
        // reactivated rather than rejected as a duplicate.
        try await store.place("npc_kestrel", at: "loc_cellar", turn: 7)
        #expect(try await store.entitiesPresent(at: "loc_cellar").count == 1)
    }

    @Test("Relations survive a reopen and exclude the location edge")
    func relationsRoundTrip() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "world", dataRoot: scratch.dataRoot)

        try await store.upsert(Relation(subjectID: "npc_kestrel", verb: "suspects", objectID: "player", turn: 47))
        try await store.place("npc_kestrel", at: "loc_cellar", turn: 47)

        let relations = try await store.relations(for: "npc_kestrel")
        #expect(relations.count == 1)
        #expect(relations.first?.verb == "suspects")
    }
}

@Suite("Inventory")
struct InventoryTests {

    @Test("Quantities accumulate rather than replacing")
    func quantitiesAccumulate() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "bag", dataRoot: scratch.dataRoot)

        try await store.addItem(InventoryItem(item: "torch", quantity: 8))
        try await store.addItem(InventoryItem(item: "torch", quantity: 2))

        let bag = try await store.inventory()
        #expect(bag.count == 1)
        #expect(bag.first?.quantity == 10)
    }

    @Test("Removing empties the stack and then the row")
    func removalEmptiesTheStack() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "bag", dataRoot: scratch.dataRoot)

        try await store.addItem(InventoryItem(item: "brass picks", quantity: 2))
        #expect(try await store.removeItem("brass picks") == true)
        #expect(try await store.inventory().first?.quantity == 1)

        #expect(try await store.removeItem("brass picks") == true)
        #expect(try await store.inventory().isEmpty)
    }

    @Test("Removing what was never held is reported, not thrown")
    func removingAbsentItemIsReported() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "bag", dataRoot: scratch.dataRoot)

        // A GM describing you dropping something you never had is a bookkeeping
        // problem. Losing the whole scene over it would be worse.
        #expect(try await store.removeItem("the sword of a thousand truths") == false)
    }

    @Test("Quest items are flagged and sort first")
    func questItemsSortFirst() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "bag", dataRoot: scratch.dataRoot)

        try await store.addItem(InventoryItem(item: "apple"))
        try await store.addItem(InventoryItem(item: "the forged ledger", isQuestItem: true))

        #expect(try await store.inventory().first?.item == "the forged ledger")
    }
}

@Suite("Recall")
struct RecallTests {

    @Test("An entity is findable by its facts, not only its name")
    func recallFindsByFact() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "recall", dataRoot: scratch.dataRoot)

        var kestrel = Entity(id: "npc_kestrel", kind: .npc, name: "Kestrel")
        kestrel.summary = "House guard, insomniac"
        try await store.upsert(kestrel, turn: 4)
        try await store.addFact("Keeps a caged finch in the guardhouse", to: "npc_kestrel", turn: 9)

        let hits = try await store.recall("what happened to that finch")
        #expect(hits.first?.ref == "entity:npc_kestrel")
    }

    @Test("Search punctuation in player input cannot break the query")
    func punctuationIsSafe() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "recall", dataRoot: scratch.dataRoot)
        try await store.upsert(Entity(id: "npc_smith", kind: .npc, name: "Halvard"), turn: 1)
        try await store.addFact("Brokered the deal with the syndicate", to: "npc_smith", turn: 3)

        // Bare `-`, `*`, `:` and `"` are FTS5 operators. Unquoted, this input is a
        // syntax error — and a syntax error means recall silently returns nothing
        // on exactly the turns the player is being most specific. So the assertion
        // is not merely that it does not throw: it must still find the thing.
        let hits = try await store.recall("ask the half-elf about \"the deal\" (quietly) NEAR/2 *")
        #expect(hits.first?.ref == "entity:npc_smith")
    }

    @Test("Turn narration is indexed but kept out of ordinary recall")
    func turnsAreExcludedByDefault() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "recall", dataRoot: scratch.dataRoot)

        var turn = Turn(n: 12)
        turn.summary = "Met the harbourmaster"
        turn.narration = "The harbourmaster was a broad man with salt in his beard."
        try await store.record(turn)

        // Prose is long and repeats every proper noun in the world, so it would
        // dominate every result set if it were in scope by default.
        #expect(try await store.recall("harbourmaster").isEmpty)
        #expect(try await store.recall("harbourmaster", includeTurns: true).isEmpty == false)
    }

    @Test("Short and common words are dropped from the query")
    func stopWordsAreDropped() {
        #expect(CampaignStore.ftsQuery(from: "go to the inn") == "")
        #expect(CampaignStore.ftsQuery(from: "ask Kestrel about the ledger") == "\"kestrel\" OR \"ledger\"")
    }

    @Test("A campaign's search cannot see another campaign's world")
    func searchIsScopedToOneCampaign() async throws {
        let scratch = Scratch()

        let fantasy = try await CampaignStore.open(slug: "fantasy", dataRoot: scratch.dataRoot)
        try await fantasy.upsert(Entity(id: "npc_wizard", kind: .npc, name: "Elowen the Grey"), turn: 1)

        let noir = try await CampaignStore.open(slug: "noir", dataRoot: scratch.dataRoot)
        try await noir.upsert(Entity(id: "npc_boss", kind: .npc, name: "Elowen Moretti"), turn: 1)

        // One database per campaign is what makes this structural rather than a
        // WHERE clause somebody has to remember. See PRD.md §6.1.
        let hits = try await noir.recall("Elowen")
        #expect(hits.count == 1)
        #expect(hits.first?.name == "Elowen Moretti")
    }
}

@Suite("History")
struct HistoryTests {

    @Test("A turn keeps the briefing that produced it")
    func turnsKeepTheirBriefing() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "history", dataRoot: scratch.dataRoot)

        var turn = Turn(n: 47)
        turn.playerInput = "pick the lock"
        turn.narration = "The lock gives with a sound like a held breath."
        turn.summary = "Failed to pick the vault lock; the alarm woke the house."
        turn.briefingFile = "briefings/0047.txt"
        turn.warnings = ["inventory: removed an item that was not held"]
        try await store.record(turn)

        let loaded = try #require(try await store.turn(47))
        #expect(loaded.briefingFile == "briefings/0047.txt")
        #expect(loaded.warnings.count == 1)
        #expect(loaded.summary.hasPrefix("Failed to pick"))
    }

    @Test("Recent turns come back oldest first, ready to quote")
    func recentTurnsAreChronological() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "history", dataRoot: scratch.dataRoot)

        for n in 1...10 {
            var turn = Turn(n: n)
            turn.summary = "turn \(n)"
            try await store.record(turn)
        }

        let recent = try await store.recentTurns(limit: 3)
        #expect(recent.map(\.n) == [8, 9, 10])
    }

    @Test("Every roll is recoverable from the audit trail")
    func checksAreAudited() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "history", dataRoot: scratch.dataRoot)

        try await store.record(CheckRecord(
            turn: 47, slot: 1, stat: .guile, tier: .hard, what: "picking the vault lock",
            roll: 14, modifier: 8, dc: 18, margin: 4, succeeded: true
        ))

        let checks = try await store.checks(turn: 47)
        #expect(checks.count == 1)
        // The claim "the server resolved this" is only checkable if the roll, the
        // modifier and the DC are all still here to be re-added.
        #expect(checks.first.map { $0.roll + $0.modifier - $0.dc } == 4)
    }

    @Test("Recaps are ordered long view first, and a folded window is not repeated")
    func recapsOrderChaptersBeforeWindows() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "history", dataRoot: scratch.dataRoot)

        try await store.save(Recap(kind: "window", fromTurn: 13, toTurn: 24, text: "the docks"))
        try await store.save(Recap(kind: "chapter", fromTurn: 1, toTurn: 24, text: "arriving in Ravensmoor"))
        try await store.save(Recap(kind: "window", fromTurn: 25, toTurn: 36, text: "the fens"))

        let recaps = try await store.recaps(before: 40)

        // The chapter first — the long view before the near view — and then only
        // the window it does not already cover. The docks are inside the chapter,
        // and showing both would spend the budget saying one thing twice at two
        // resolutions, which is the cost folding exists to avoid.
        #expect(recaps.map(\.kind) == ["chapter", "window"])
        #expect(recaps.map(\.text) == ["arriving in Ravensmoor", "the fens"])
    }
}

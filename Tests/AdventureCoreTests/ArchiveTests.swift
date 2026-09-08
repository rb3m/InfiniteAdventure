import Foundation
import Testing

@testable import AdventureCore

/// Export and import. `PRD.md` §8.2.
///
/// The half worth the most tests is the import, because an archive is a browser
/// upload and every number in one is a number somebody could have typed.
private struct Scratch: ~Copyable {
    let dataRoot: DataRoot

    init() {
        dataRoot = DataRoot(url: URL(fileURLWithPath: NSTemporaryDirectory())
            .appendingPathComponent("infinite-archive-\(UUID().uuidString)", isDirectory: true))
    }

    deinit {
        try? FileManager.default.removeItem(at: dataRoot.url)
    }
}

@Suite("Archives")
struct ArchiveTests {

    private let archivist = Archivist(rules: Configuration.Game())

    /// A campaign with a world, a character, two turns and a bit of everything.
    private func populated(_ store: CampaignStore) async throws {
        var campaign = try await store.campaign()
        campaign.title = "Gilded Basin"
        campaign.genre = "1920s gangsters"
        campaign.currencyName = "Clams"
        campaign.difficulty = .harsh
        campaign.tone = Tone(humour: 3, grit: 8, darkness: 7, weirdness: 2, power: 1, combat: 6)
        campaign.stage = .playing
        campaign.turn = 2
        try await store.save(campaign)

        var bible = Bible()
        bible.digest = "A Prohibition port town of speakeasies and dirty aldermen."
        bible.statLabels = ["might": "Muscle", "guile": "Moxie"]
        bible.characterOptions.origins = ["dockside", "uptown"]
        bible.characterOptions.professions = ["fixer", "bootlegger"]
        bible.characterOptions.backgrounds = ["ran with the Ivory Hand"]
        try await store.save(bible)

        var character = try await store.character()
        character.name = "Sal Vance"
        character.origin = "dockside"
        character.profession = "fixer"
        character.background = "ran with the Ivory Hand"
        character.motivation = "to buy back a name"
        character.backstory = "Sal collected for the Hand until the ledger walked."
        character.stats = Stats(might: 3, wits: 6, charm: 4, guile: 5)
        character.xp = 450
        character.level = 2
        character.currency = 40
        character.locationID = "place-anchor"
        try await store.save(character)

        var place = Entity(id: "place-anchor", kind: .place, name: "The Anchor & Ash")
        place.summary = "A speakeasy under a chandler's shop."
        place.importance = 3
        try await store.upsert(place, turn: 1)

        var mire = Entity(id: "npc-mire", kind: .npc, name: "Halvard Mire")
        mire.importance = 2
        try await store.upsert(mire, turn: 1)

        try await store.addFact("Owes money to the Ivory Hand.", to: "npc-mire", turn: 1)
        try await store.place("npc-mire", at: "place-anchor", turn: 1)
        try await store.upsert(Relation(subjectID: "npc-mire", verb: "owes money to", objectID: "place-anchor", turn: 2))

        var quest = Quest(id: "quest-ledger", title: "The Ivory Ledger")
        quest.notes = "Deliver it by Friday."
        try await store.upsert(quest)

        try await store.addItem(InventoryItem(item: "brass picks", quantity: 2))

        for n in 1...2 {
            var turn = Turn(n: n)
            turn.summary = "turn \(n) happened"
            turn.narration = "Something happened on turn \(n)."
            try await store.record(turn)
            try await store.record(CheckRecord(
                turn: n, slot: 0, stat: .guile, tier: .standard, what: "picking a lock",
                roll: 14, modifier: 5, dc: 14, margin: 5, succeeded: true
            ))
        }

        try await store.record(WorldEvent(turn: 2, kind: "deal", description: "Mire made an offer."))
        try await store.save(Recap(kind: "window", fromTurn: 1, toTurn: 12, text: "the first twelve"))
    }

    // MARK: - Round trip

    @Test("A campaign survives being exported and imported")
    func campaignRoundTrip() async throws {
        let scratch = Scratch()
        let source = try await CampaignStore.open(slug: "gilded", dataRoot: scratch.dataRoot)
        try await populated(source)

        let archive = try await archivist.export(.campaign, from: source)
        // Through the encoder and back, because that is the trip a real file
        // takes and a field that will not survive JSON survives an in-memory copy.
        let restored = try Archive.decode(try archive.encoded())

        let target = try await CampaignStore.open(slug: "gilded-2", dataRoot: scratch.dataRoot)
        let imported = try await archivist.restore(restored, into: target)

        #expect(imported.stage == .playing)
        #expect(imported.turns == 2)

        let campaign = try await target.campaign()
        #expect(campaign.title == "Gilded Basin")
        #expect(campaign.currencyName == "Clams")
        #expect(campaign.difficulty == .harsh)
        #expect(campaign.tone.grit == 8)
        #expect(campaign.turn == 2)
        // The slug is the directory it landed in, never the one in the file.
        #expect(campaign.slug == "gilded-2")

        let character = try await target.character()
        #expect(character.name == "Sal Vance")
        #expect(character.backstory.contains("ledger walked"))
        #expect(character.stats.guile == 5)

        #expect(try await target.bible().statLabels["guile"] == "Moxie")
        #expect(try await target.allEntities().count == 2)
        #expect(try await target.facts(for: "npc-mire").count == 1)
        #expect(try await target.quests(state: nil).count == 1)
        #expect(try await target.inventory().first?.quantity == 2)
        #expect(try await target.allTurns().count == 2)
        #expect(try await target.allChecks().count == 2)
        #expect(try await target.allEvents().count == 1)
        #expect(try await target.allRecaps().count == 1)
    }

    @Test("Presence survives, so an imported campaign does not resume in an empty room")
    func presenceSurvives() async throws {
        let scratch = Scratch()
        let source = try await CampaignStore.open(slug: "gilded", dataRoot: scratch.dataRoot)
        try await populated(source)

        let target = try await CampaignStore.open(slug: "gilded-2", dataRoot: scratch.dataRoot)
        _ = try await archivist.restore(try await archivist.export(.campaign, from: source), into: target)

        // `relations(for:)` drops `is at` and a briefing never wants it, which is
        // exactly why the export must not reuse that query: without the edge the
        // game master is told nobody is present in a room the prose says two
        // people are standing in.
        let present = try await target.entitiesPresent(at: "place-anchor")
        #expect(present.map(\.name) == ["Halvard Mire"])
    }

    @Test("A world export carries the world and nothing of the person or the story")
    func worldScope() async throws {
        let scratch = Scratch()
        let source = try await CampaignStore.open(slug: "gilded", dataRoot: scratch.dataRoot)
        try await populated(source)

        let archive = try await archivist.export(.world, from: source)
        #expect(archive.bible != nil)
        #expect(archive.world?.entities.count == 2)
        #expect(archive.character == nil, "a world is not a person")
        #expect(archive.play == nil, "a world is not a story")

        let target = try await CampaignStore.open(slug: "gilded-again", dataRoot: scratch.dataRoot)
        let imported = try await archivist.restore(archive, into: target)

        // Straight to the character wizard: the world was invented, refined and
        // approved already, so there is nothing left to review.
        #expect(imported.stage == .character)
        #expect(imported.turns == 0)
        #expect(try await target.character().name.isEmpty)
        #expect(try await target.allTurns().isEmpty)
    }

    @Test("A character export carries the person and nothing of the world")
    func characterScope() async throws {
        let scratch = Scratch()
        let source = try await CampaignStore.open(slug: "gilded", dataRoot: scratch.dataRoot)
        try await populated(source)

        let archive = try await archivist.export(.character, from: source)
        #expect(archive.character?.name == "Sal Vance")
        #expect(archive.bible == nil, "carrying the world would make the whole scope pointless")
        #expect(archive.world == nil)
        #expect(archive.play == nil)
    }

    // MARK: - Nothing in a file is trusted

    @Test("An import can never write into a campaign that already has something")
    func importNeverOverwrites() async throws {
        let scratch = Scratch()
        let source = try await CampaignStore.open(slug: "gilded", dataRoot: scratch.dataRoot)
        try await populated(source)

        let archive = try await archivist.export(.campaign, from: source)

        // Pointed back at itself, which is the shape of the accident that would
        // destroy a game in progress.
        await #expect(throws: Archive.Problem.self) {
            _ = try await archivist.restore(archive, into: source)
        }
        #expect(try await source.character().name == "Sal Vance", "the campaign must be untouched")
    }

    @Test("A world with nothing for the wizard to offer is refused at the door")
    func refusesAWorldWithNoOptions() throws {
        var archive = Archive(scope: .world)
        archive.bible = Bible()          // no character options at all

        // It would import perfectly well and then strand the player on a wizard
        // with nothing on it — a worse failure than a refusal, because it happens
        // later and says less about why.
        #expect(throws: Archive.Problem.self) { try archive.check() }

        // A campaign archive is fine without them: it already has a character and
        // never visits the wizard.
        var campaign = Archive(scope: .campaign)
        campaign.bible = Bible()
        campaign.character = Character()
        #expect(throws: Never.self) { try campaign.check() }
    }

    @Test("A file from a newer build is refused rather than read optimistically")
    func refusesNewerVersions() throws {
        var archive = Archive(scope: .world)
        archive.bible = Bible()
        archive.version = Archive.currentVersion + 1

        #expect(throws: Archive.Problem.self) { try archive.check() }
    }

    @Test("Something that is not an archive says so, rather than a key path")
    func refusesRubbish() {
        #expect(throws: Archive.Problem.self) {
            _ = try Archive.decode(Data("{\"hello\":\"world\"}".utf8))
        }
        #expect(throws: Archive.Problem.self) {
            _ = try Archive.decode(Data("not json at all".utf8))
        }
    }

    @Test("A hand-edited character is bounded, and its derived numbers recomputed")
    func boundsAHandEditedCharacter() {
        var character = Character()
        character.stats = Stats(might: 99, wits: 6, charm: 0, guile: 4)
        character.xp = 450
        character.level = 9        // a lie: 450 XP is level 2
        character.hp = 4000
        character.hpMax = 4000
        character.currency = -50

        var warnings: [String] = []
        let bounded = Archivist.bounded(character, rules: Configuration.Game(), warnings: &warnings)

        #expect(bounded.stats.might == 10)
        #expect(bounded.stats.charm == 1, "a stat of zero would disable a whole kind of action")
        #expect(bounded.level == 2, "the level comes from the XP, never from a field claiming one")
        #expect(bounded.hpMax == Progression.hpMax(might: 10, level: 2, rules: Configuration.Game()))
        #expect(bounded.hp == bounded.hpMax, "HP cannot exceed a maximum computed from the formula")
        #expect(bounded.currency == 0)
        #expect(!warnings.isEmpty, "a silent correction is indistinguishable from a bug")
    }

    @Test("A tone dial outside 0-10 is clamped and said out loud")
    func clampsTone() {
        var warnings: [String] = []
        let tone = Archivist.clamped(
            Tone(humour: 40, grit: -3, darkness: 5, weirdness: 5, power: 5, combat: 5),
            warnings: &warnings
        )

        #expect(tone.humour == 10)
        #expect(tone.grit == 0)
        #expect(warnings.count == 1)
    }

    // MARK: - A character arriving somewhere new

    @Test("An imported character is offered against this world's options, not its own")
    func prefillOffersThisWorldsOptions() async throws {
        let scratch = Scratch()
        let source = try await CampaignStore.open(slug: "gilded", dataRoot: scratch.dataRoot)
        try await populated(source)

        let archive = try await archivist.export(.character, from: source)

        // The shire has never heard of a fixer.
        var shire = Bible()
        shire.characterOptions.origins = ["hill-born", "river-born"]
        shire.characterOptions.professions = ["cheesemonger", "poacher"]
        shire.characterOptions.backgrounds = ["lost a wager badly"]

        let prefill = try archivist.prefill(from: archive, for: shire, pool: 12)

        // What the player typed comes across as typed.
        #expect(prefill.name == "Sal Vance")
        #expect(prefill.motivation == "to buy back a name")

        // What the world decides does not. It arrives as what it *was*, with no
        // suggestion, because a wrong near-miss is worse than none: the player
        // reads it as a considered equivalent and takes it.
        #expect(prefill.wasProfession == "fixer")
        #expect(prefill.profession.isEmpty)
        #expect(prefill.wasOrigin == "dockside")
        #expect(prefill.origin.isEmpty)
    }

    @Test("Re-importing into the same world matches exactly")
    func prefillIntoTheSameWorld() async throws {
        let scratch = Scratch()
        let source = try await CampaignStore.open(slug: "gilded", dataRoot: scratch.dataRoot)
        try await populated(source)

        let archive = try await archivist.export(.character, from: source)
        let prefill = try archivist.prefill(from: archive, for: try await source.bible(), pool: 12)

        #expect(prefill.origin == "dockside")
        #expect(prefill.profession == "fixer")
        #expect(prefill.background == "ran with the Ivory Hand")
    }

    @Test("A spread larger than this world's pool is scaled, keeping its shape")
    func fitsTheSpreadToThePool() {
        // A level 6 character carried into a fresh campaign: 24 points spent
        // against a pool of 8.
        var warnings: [String] = []
        let fitted = Archivist.fitted(Stats(might: 2, wits: 4, charm: 3, guile: 10), to: 8, warnings: &warnings)

        #expect(fitted.total - 4 == 8, "exactly the pool, no more and no less")
        #expect(fitted.guile > fitted.wits, "a Guile specialist arrives a weaker Guile specialist")
        #expect(Stat.allCases.allSatisfy { fitted[$0] >= 1 })
        #expect(warnings.count == 1)
    }

    @Test("A spread that already fits is left exactly alone")
    func leavesALegalSpread() {
        var warnings: [String] = []
        let stats = Stats(might: 3, wits: 6, charm: 4, guile: 5)
        let fitted = Archivist.fitted(stats, to: 14, warnings: &warnings)

        #expect(fitted == stats)
        #expect(warnings.isEmpty)
    }

    // MARK: - The file itself

    @Test("The filename says what it is and when, and sorts")
    func filename() {
        var archive = Archive(scope: .world)
        var settings = Archive.Settings()
        settings.title = "The Gilded Basin"
        archive.campaign = settings

        let name = archive.suggestedFilename
        #expect(name.hasPrefix("the-gilded-basin-world-"))
        #expect(name.hasSuffix(".json"))
    }
}

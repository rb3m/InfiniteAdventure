import Foundation
import Testing

@testable import AdventureCore

/// M1: the mode and the level exist, survive a reopen, and change nothing for a
/// campaign that is not in the mode.
///
/// The last of those is the one worth testing hardest. `PRD-MugenMonogatari.md` §9
/// is a list of things this mode deliberately leaves alone, and a list like that is
/// a claim — the value of the whole design being a *mode* rather than a second game
/// rests on a standard campaign being untouched by every change made for this one.
@Suite("MugenMonogatari: the mode and the level")
struct MugenMonogatariTests {

    private struct Scratch: ~Copyable {
        let dataRoot: DataRoot

        init() {
            dataRoot = DataRoot(url: URL(fileURLWithPath: NSTemporaryDirectory())
                .appendingPathComponent("infinite-mugen-\(UUID().uuidString)", isDirectory: true))
        }

        deinit { try? FileManager.default.removeItem(at: dataRoot.url) }
    }

    @Test("A campaign is standard until something says otherwise")
    func defaultsToStandard() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "ravensmoor", dataRoot: scratch.dataRoot)

        let campaign = try await store.campaign()
        #expect(campaign.mode == .standard)
        #expect(campaign.mode.teachesLanguage == false)
        // Stored at its default rather than being nullable, so no reader has to
        // decide what an absent level means. `mode` is the field that says whether
        // to look at it at all.
        #expect(campaign.jlptLevel == .n5)
    }

    @Test("The mode and the level survive a reopen, which is the only thing a column is for")
    func roundTripsThroughTheRow() async throws {
        let scratch = Scratch()

        do {
            let store = try await CampaignStore.open(slug: "basin", dataRoot: scratch.dataRoot)
            var campaign = try await store.campaign()
            campaign.mode = .japanese
            campaign.jlptLevel = .n3
            campaign.genre = "1920s gangsters"
            try await store.save(campaign)
        }

        // A fresh actor against the same file, so this reads the database rather
        // than anything held in memory.
        let store = try await CampaignStore.open(slug: "basin", dataRoot: scratch.dataRoot)
        let campaign = try await store.campaign()
        #expect(campaign.mode == .japanese)
        #expect(campaign.mode.teachesLanguage)
        #expect(campaign.jlptLevel == .n3)
        // The two new columns were appended to the end of the SELECT, so the fields
        // that were already there must still be read from the positions they were.
        #expect(campaign.genre == "1920s gangsters")
        #expect(campaign.slug == "basin")
    }

    @Test("The level can be changed without touching anything else on the row")
    func levelChangesAlone() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "basin", dataRoot: scratch.dataRoot)

        var campaign = try await store.campaign()
        campaign.mode = .japanese
        campaign.jlptLevel = .n5
        campaign.turn = 12
        campaign.chapter = 2
        try await store.save(campaign)

        // What the panel control does: read, raise, write. The whole feature.
        var raised = try await store.campaign()
        raised.jlptLevel = .n2
        try await store.save(raised)

        let after = try await store.campaign()
        #expect(after.jlptLevel == .n2)
        #expect(after.mode == .japanese)
        // Raising the level must not disturb where the campaign is, because the
        // point of the mode is that one story carries the player up through the
        // levels — not that changing level starts a new one.
        #expect(after.turn == 12)
        #expect(after.chapter == 2)
    }

    @Test("An unknown mode or level in the database reads as the safe default")
    func unknownValuesFallBack() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "basin", dataRoot: scratch.dataRoot)
        _ = try await store.campaign()

        // A database written by a future build, opened by this one. It happens the
        // other way round in a migration, and this way round on a rollback — which
        // is the direction nobody plans for.
        try await store.write { database in
            try database.execute("UPDATE campaign SET mode = 'klingon', jlpt_level = 'n9';")
        }

        let campaign = try await store.campaign()
        #expect(campaign.mode == .standard)
        #expect(campaign.jlptLevel == .n5)
    }

    @Test("The glossary table exists, is empty, and is not in the search index")
    func glossaryStartsEmptyAndUnindexed() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "basin", dataRoot: scratch.dataRoot)
        _ = try await store.campaign()

        let (rows, indexed) = try await store.read { database -> (Int, Int) in
            let count = try database.prepare("SELECT COUNT(*) FROM glossary;")
            _ = try count.step()

            // The glossary is deliberately outside FTS: a hit on "to hide oneself"
            // would put a fact about Japanese into a briefing under a heading that
            // means "established earlier in this world; keep it consistent". The
            // same argument version 3 made for asides.
            let triggers = try database.prepare("""
                SELECT COUNT(*) FROM sqlite_master
                 WHERE type = 'trigger' AND (sql LIKE '%glossary%' OR tbl_name = 'glossary');
                """)
            _ = try triggers.step()
            return (count.int(at: 0), triggers.int(at: 0))
        }

        #expect(rows == 0)
        #expect(indexed == 0)
    }

    // MARK: - The level as an instruction

    @Test("Every level states a ceiling, and says what it must not reach for")
    func everyLevelIsStated() {
        for level in JapaneseLevel.allCases {
            let block = level.briefingBlock()
            #expect(block.contains("LANGUAGE"))
            #expect(!block.isEmpty)

            guard level != .free else { continue }
            #expect(block.contains(level.label))
            // A ceiling stated only as what is allowed gets read generously — the
            // model decides for itself whether a causative-passive counts as a
            // basic form. Every graded level names something it may not use.
            #expect(block.contains("No ") || block.contains("no ") || block.contains("Avoid")
                || block.contains("only") || block.contains("Unrestricted"))
        }
    }

    @Test("N5 demands furigana on everything and N1 demands none")
    func furiganaFollowsTheLevel() {
        #expect(JapaneseLevel.n5.furigana == .everyKanji)
        #expect(JapaneseLevel.n4.furigana == .everyKanji)
        #expect(JapaneseLevel.n1.furigana == .none)

        // Absolute at the levels where the reader cannot check the claim halfway
        // through a sentence.
        #expect(JapaneseLevel.n5.briefingBlock().contains("EVERY kanji"))
        #expect(JapaneseLevel.n1.briefingBlock().contains("Do not add readings"))

        // Every instruction names the notation, or the game master has no way to
        // produce a reading the renderer will turn into ruby.
        for furigana in [JapaneseLevel.Furigana.everyKanji, .uncommonOnly, .rareOnly] {
            #expect(furigana.instruction.contains("[漢字|かんじ]"))
        }
    }

    @Test("A lower level asks for fewer words, not more")
    func vocabularyCountsRiseWithLevel() {
        // A beginner's sentence holds fewer words worth stopping on, and a panel
        // listing eight of them after a fifteen-character scene is listing the
        // whole scene back.
        #expect(JapaneseLevel.n5.vocabularyCount.upperBound < JapaneseLevel.n1.vocabularyCount.upperBound)
        for level in JapaneseLevel.allCases {
            #expect(level.vocabularyCount.lowerBound >= 3)
            #expect(level.vocabularyCount.upperBound <= 8)
        }
    }

    // MARK: - The briefing

    /// A world the size the real ones are, so the floor measured below is the floor
    /// that actually happens rather than the floor an empty fixture reports.
    private func realisticWorld() -> (Bible, Character, Entity, Entity, [InventoryItem]) {
        var bible = Bible()
        bible.digest = String(repeating: "soot-choked harbour bootleg rye derricks fog ", count: 16)
        bible.rulesOfTheWorld = String(repeating: "no magic only money and leverage ", count: 14)
        bible.statLabels = ["might": "Muscle", "wits": "Smarts", "charm": "Charisma", "guile": "Moxie"]

        var character = Character()
        character.name = "Kestrel"
        character.stats = Stats(might: 4, wits: 6, charm: 3, guile: 5)
        character.conditions = ["hunted"]
        character.locationID = "loc_blind_flue"

        var here = Entity(id: "loc_blind_flue", kind: .place, name: "The Blind Flue")
        here.summary = String(repeating: "a dry soot conduit humming with pneumatic pipes ", count: 4)
        var npc = Entity(id: "npc_watchman", kind: .npc, name: "Sluice Watchman")
        npc.summary = String(repeating: "a constable with a bullseye lantern ", count: 3)

        return (bible, character, here, npc, (1...8).map { InventoryItem(item: "item \($0)", quantity: 1) })
    }

    private func floor(for mode: GameMode, level: JapaneseLevel = .n5) -> Briefing {
        let (bible, character, here, npc, bag) = realisticWorld()
        var campaign = Campaign(slug: "basin")
        campaign.mode = mode
        campaign.jlptLevel = level
        campaign.currencyName = "clams"

        // Nothing droppable supplied at all, so what comes back is exactly the set
        // of sections the trimmer is not allowed to touch.
        return BriefingBuilder().build(
            BriefingBuilder.Inputs(
                campaign: campaign, bible: bible, character: character,
                location: here, present: [npc], quests: [], inventory: bag,
                recentTurns: [], recaps: [], recalled: [], playerInput: "門を開けます"
            ),
            ledger: OutcomeLedger(character: character, difficulty: .standard, hostiles: [npc], deck: [12, 4, 17])
        )
    }

    @Test("Neither mode's never-dropped sections exceed the lowest budget somebody can set")
    func floorsFitUnderTheSettableBudget() {
        // The test PRD.md §6.2 wishes had existed. The budget was once below what
        // could not be dropped, so the trimmer discarded the story recap on turn
        // two of a real game — and this mode walked straight back into it by adding
        // a second section that can never be dropped. Measured, both times.
        let settable = Configuration.Briefing.budgetBounds.lowerBound

        for mode in GameMode.allCases {
            let briefing = floor(for: mode)
            #expect(briefing.dropped.isEmpty)
            #expect(
                briefing.estimatedTokens < settable,
                Comment(rawValue: "\(mode.rawValue) cannot drop \(briefing.estimatedTokens) tokens, "
                    + "but the budget may be set as low as \(settable)")
            )
        }
    }

    @Test("The language section is what the Japanese floor costs, and it is never dropped")
    func theLanguageSectionIsNeverDropped() {
        let standard = floor(for: .standard).estimatedTokens
        let japanese = floor(for: .japanese).estimatedTokens

        // Around 700 tokens. Asserted as a band rather than a number so ordinary
        // rewording does not fail the test, but a section that doubles does.
        #expect(japanese > standard)
        #expect(japanese - standard > 400)
        #expect(japanese - standard < 1200)

        // Even squeezed to the legal minimum, the language section survives: a
        // briefing that loses it produces a scene in English, which is not a
        // degraded turn but the wrong game.
        let (bible, character, here, npc, bag) = realisticWorld()
        var campaign = Campaign(slug: "basin")
        campaign.mode = .japanese
        var squeezed = Configuration.Briefing()
        squeezed.tokenBudget = Configuration.Briefing.budgetBounds.lowerBound

        let briefing = BriefingBuilder(configuration: squeezed).build(
            BriefingBuilder.Inputs(
                campaign: campaign, bible: bible, character: character,
                location: here, present: [npc], quests: [],
                inventory: bag,
                recentTurns: (1...20).map { turn in
                    var past = Turn(n: turn)
                    past.playerInput = "門を開けます"
                    past.narration = String(repeating: "長い場面がここにあります。", count: 40)
                    past.summary = "門を開けた。"
                    return past
                },
                recaps: [], recalled: [], playerInput: "門を開けます"
            ),
            ledger: OutcomeLedger(character: character, difficulty: .standard, hostiles: [npc], deck: [12, 4, 17])
        )

        #expect(briefing.text.contains("LANGUAGE"))
        #expect(briefing.text.contains("カタカナ"))
        #expect(!briefing.dropped.isEmpty, "a 20-turn history at the minimum budget should have been trimmed")
        #expect(!briefing.dropped.contains("language"))
    }

    @Test("A standard campaign is told nothing about Japanese at all")
    func standardCampaignsAreUntouched() {
        let briefing = floor(for: .standard)

        // PRD-MugenMonogatari.md §9 is a list of what this mode leaves alone, and a
        // list like that is a claim. This is the claim, tested.
        for trace in ["LANGUAGE", "カタカナ", "JLPT", "furigana", "vocabulary", "corrections", "language"] {
            #expect(!briefing.text.contains(trace), Comment(rawValue: "a standard briefing mentioned '\(trace)'"))
        }
        #expect(briefing.text.contains("150-350 words"))
    }

    @Test("The level reaches the briefing, and changing it changes the briefing")
    func theLevelReachesTheBriefing() {
        let n5 = floor(for: .japanese, level: .n5).text
        let n1 = floor(for: .japanese, level: .n1).text

        #expect(n5.contains("JLPT N5"))
        #expect(n5.contains("EVERY kanji"))
        #expect(n5.contains("150-250 characters"))

        #expect(n1.contains("JLPT N1"))
        #expect(n1.contains("Do not add readings"))
        #expect(n1.contains("400-600 characters"))

        // A word count does not survive translation into a language with no spaces.
        #expect(!n5.contains("150-350 words"))
    }

    @Test("Both voices are named, and the story is told not to punish a mistake")
    func theTwoVoicesAreSeparated() {
        let text = floor(for: .japanese).text

        // The risk the one-call design carries: a game master told to teach starts
        // teaching inside the prose. The instruction against it is the mitigation,
        // so its absence is worth failing a build over.
        #expect(text.contains("THE TWO VOICES ARE SEPARATE"))
        #expect(text.contains("never breaks to teach"))
        // And a wrong particle must never cost the player the scene.
        #expect(text.lowercased().contains("what they meant"))
    }

    @Test("An opening scene is told there is nothing to correct")
    func openingSceneAsksForNoCorrections() {
        let (bible, character, here, npc, bag) = realisticWorld()
        var campaign = Campaign(slug: "basin")
        campaign.mode = .japanese

        func briefing(playerInput: String) -> String {
            BriefingBuilder().build(
                BriefingBuilder.Inputs(
                    campaign: campaign, bible: bible, character: character,
                    location: here, present: [npc], quests: [], inventory: bag,
                    recentTurns: [], recaps: [], recalled: [], playerInput: playerInput
                ),
                ledger: OutcomeLedger(character: character, difficulty: .standard, hostiles: [npc], deck: [12])
            ).text
        }

        // Found by playing it. The opening scene is `TurnEngine.play("")`, so the
        // prompt reads "Open the scene." — and the game master dutifully corrected
        // *that*, returning a note on the server's own instruction with severity
        // "fine", offered to the player as though they had written it.
        let opening = briefing(playerInput: "")
        #expect(opening.contains("omit it entirely"))
        #expect(opening.contains("has not written anything yet"))

        let ordinary = briefing(playerInput: "門を開けます")
        #expect(!ordinary.contains("omit it entirely"))
        #expect(ordinary.contains("what was wrong with the Japanese the player wrote"))
    }

    @Test("Free states no ceiling, and still asks for some readings")
    func freeIsNotUnhelpful() {
        let block = JapaneseLevel.free.briefingBlock()
        #expect(block.contains("No level ceiling"))
        // A reader who has outgrown a ceiling has not necessarily outgrown every
        // rare kanji, so `free` is not the same as N1.
        #expect(block.contains("[漢字|かんじ]"))
    }
}

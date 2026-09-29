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

    @Test("Free states no ceiling, and still asks for some readings")
    func freeIsNotUnhelpful() {
        let block = JapaneseLevel.free.briefingBlock()
        #expect(block.contains("No level ceiling"))
        // A reader who has outgrown a ceiling has not necessarily outgrown every
        // rare kanji, so `free` is not the same as N1.
        #expect(block.contains("[漢字|かんじ]"))
    }
}

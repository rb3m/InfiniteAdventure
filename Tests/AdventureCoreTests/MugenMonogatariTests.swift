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

    // MARK: - The glossary

    private func word(
        _ written: String, _ reading: String, _ meaning: String,
        kind: Delta.WordKind? = nil
    ) -> Delta.Language.Word {
        var word = Delta.Language.Word()
        word.written = written
        word.reading = reading
        word.meaning = meaning
        word.kind = kind
        return word
    }

    @Test("A word met again is counted, not duplicated, and keeps the turn it was first met")
    func metAgainIsCounted() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "basin", dataRoot: scratch.dataRoot)

        try await store.record(vocabulary: [word("門", "とう", "gate")], turn: 4)
        try await store.record(vocabulary: [word("門", "とう", "gate, gateway")], turn: 40)

        let glossary = try await store.glossary()
        #expect(glossary.count == 1)
        #expect(glossary.first?.timesSeen == 2)
        // The only field here recording something that cannot happen twice.
        #expect(glossary.first?.firstTurn == 4)
        #expect(glossary.first?.lastTurn == 40)
        // A second sighting is a second judgement, made with more of the story in
        // view, so the newer gloss wins.
        #expect(glossary.first?.meaning == "gate, gateway")
    }

    @Test("The same writing with a different reading is a different word")
    func readingDistinguishesWords() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "basin", dataRoot: scratch.dataRoot)

        // 開く is ひらく and あく, and they are two things to learn. Keying on the
        // written form alone would have the second one overwrite the first and the
        // player would never meet it again.
        try await store.record(vocabulary: [
            word("開く", "ひらく", "to open (something)"),
            word("開く", "あく", "to open (by itself)"),
        ], turn: 1)

        #expect(try await store.glossaryCount() == 2)
    }

    @Test("A word the player cannot learn from is not stored")
    func unusableWordsAreDropped() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "basin", dataRoot: scratch.dataRoot)

        let stored = try await store.record(vocabulary: [
            word("", "とう", "gate"),            // nothing to read
            word("門", "とう", ""),              // nothing to learn
            word("  ", " ", "  "),               // whitespace is not content
            word("門", "とう", "gate"),          // the only real one
        ], turn: 1)

        #expect(stored == 1)
        #expect(try await store.glossaryCount() == 1)
    }

    @Test("A word with no separate reading stores its own writing, so the index still means something")
    func kanaOnlyWordsKeepAReading() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "basin", dataRoot: scratch.dataRoot)

        var bare = Delta.Language.Word()
        bare.written = "ランプ"
        bare.meaning = "lamp"
        try await store.record(vocabulary: [bare], turn: 1)

        // Not empty: the unique index is on the pair, and a table full of empty
        // readings would collapse every kana word onto one row per writing — which
        // is right, but only by accident, and stops being right the moment a
        // reading arrives later.
        #expect(try await store.glossary().first?.reading == "ランプ")
        // Met again, with the reading spelled out this time. Still one word.
        try await store.record(vocabulary: [word("ランプ", "ランプ", "oil lamp")], turn: 2)
        #expect(try await store.glossaryCount() == 1)
        #expect(try await store.glossary().first?.timesSeen == 2)
    }

    @Test("The panel gets the turn just played, and coinages sink to the bottom of it")
    func thePanelGetsThisTurn() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "basin", dataRoot: scratch.dataRoot)

        try await store.record(vocabulary: [word("運河", "うんが", "canal")], turn: 1)
        try await store.record(vocabulary: [
            word("アイヴォリー・ハンド", "アイヴォリー・ハンド", "a syndicate", kind: .coined),
            word("階段", "かいだん", "stairs"),
            word("小舟", "こぶね", "a small boat"),
        ], turn: 2)

        let panel = try await store.vocabulary(forTurn: 2)
        #expect(panel.count == 3)
        #expect(!panel.map(\.written).contains("運河"))
        // What the player is here to learn goes first; what this world made up is
        // worth knowing and not worth memorising.
        #expect(panel.last?.kind == .coined)

        #expect(try await store.vocabulary(forTurn: 1).map(\.written) == ["運河"])
        // And a turn that taught nothing new has nothing to show, which is a real
        // state and not an error.
        #expect(try await store.vocabulary(forTurn: 3).isEmpty)
    }

    @Test("What the briefing asks to be reused is Japanese, never the world's own inventions")
    func taughtWordsExcludeCoinages() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "basin", dataRoot: scratch.dataRoot)

        try await store.record(vocabulary: [
            word("ヌリガネ", "ヌリガネ", "an invented alloy", kind: .coined),
            word("水", "みず", "water"),
            word("ランプ", "ランプ", "lamp", kind: .loanword),
        ], turn: 1)
        // Met twice, so it should lead.
        try await store.record(vocabulary: [word("水", "みず", "water")], turn: 2)

        let taught = try await store.mostSeenWords()
        #expect(taught.first?.written == "水")
        // Telling the game master to reuse a word it invented would tighten the
        // story around its own inventions. The line exists to reuse *Japanese*.
        #expect(!taught.map(\.written).contains("ヌリガネ"))
        // A real loanword is real vocabulary and stays.
        #expect(taught.map(\.written).contains("ランプ"))
    }

    @Test("The glossary reads in the order the player met things")
    func glossaryReadsInMeetingOrder() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "basin", dataRoot: scratch.dataRoot)

        try await store.record(vocabulary: [word("門", "とう", "gate")], turn: 1)
        try await store.record(vocabulary: [word("水", "みず", "water")], turn: 2)
        // The older word, met again. It must not jump to the top: a list that
        // reshuffles every turn makes the word you saw yesterday unfindable.
        try await store.record(vocabulary: [word("門", "とう", "gate")], turn: 3)

        #expect(try await store.glossary().map(\.written) == ["水", "門"])
    }

    @Test("The briefing asks the game master to prefer words the player has already met")
    func taughtWordsReachTheBriefing() {
        let (bible, character, here, npc, bag) = realisticWorld()
        var campaign = Campaign(slug: "basin")
        campaign.mode = .japanese

        func text(taught: [String]) -> String {
            BriefingBuilder().build(
                BriefingBuilder.Inputs(
                    campaign: campaign, bible: bible, character: character,
                    location: here, present: [npc], quests: [], inventory: bag,
                    recentTurns: [], recaps: [], recalled: [],
                    taughtWords: taught, playerInput: "門を開けます"
                ),
                ledger: OutcomeLedger(character: character, difficulty: .standard, hostiles: [npc], deck: [12])
            ).text
        }

        let with = text(taught: ["運河", "鯨油", "ランプ"])
        #expect(with.contains("ALREADY TAUGHT"))
        #expect(with.contains("運河・鯨油・ランプ"))

        // A campaign on its first turn has taught nothing, and a heading over an
        // empty list is a heading that reads as a mistake.
        #expect(!text(taught: []).contains("ALREADY TAUGHT"))
    }

    // MARK: - Corrections

    private func correction(
        _ wrote: String, _ shouldBe: String, _ note: String, _ severity: Delta.Severity
    ) -> Delta.Language.Correction {
        var correction = Delta.Language.Correction()
        correction.wrote = wrote
        correction.shouldBe = shouldBe
        correction.note = note
        correction.severity = severity
        return correction
    }

    @Test("Corrections survive the turn row, which is the only thing a column is for")
    func correctionsRoundTrip() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "basin", dataRoot: scratch.dataRoot)

        var turn = Turn(n: 7)
        turn.playerInput = "紙が読みます"
        turn.narration = "あなたは紙を読む。"
        turn.corrections = [
            correction("紙が読みます", "紙を読みます",
                       "が marks the subject, so this reads as though the paper does the reading.",
                       .grammar),
            correction("男に聞きます", "男に聞きます", "Correct — に marks the person asked.", .fine),
        ]
        try await store.record(turn)

        let read = try await store.turn(7)
        #expect(read?.corrections.count == 2)
        #expect(read?.corrections.first?.wrote == "紙が読みます")
        #expect(read?.corrections.first?.shouldBe == "紙を読みます")
        #expect(read?.corrections.first?.severity == .grammar)
        // The second is the quiet one: correct Japanese, kept so the player can see
        // it was looked at rather than skipped.
        #expect(read?.corrections.last?.severity == .fine)
    }

    @Test("A turn with nothing to correct reads back as an empty list, not as a failure")
    func noCorrectionsIsFine() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "basin", dataRoot: scratch.dataRoot)

        var turn = Turn(n: 1)
        turn.narration = "門が開く。"
        try await store.record(turn)

        #expect(try await store.turn(1)?.corrections.isEmpty == true)
    }

    @Test("A correction whose severity this build does not know still arrives")
    func unknownSeverityDoesNotLoseTheCorrection() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "basin", dataRoot: scratch.dataRoot)

        var turn = Turn(n: 1)
        turn.playerInput = "門を開けます"
        try await store.record(turn)

        // A future build's word, written into the column by hand. `Correction`
        // decodes field by field, so the severity is lost and the teaching is not —
        // the same rule that keeps a check when its stat cannot be read.
        try await store.write { database in
            try database.execute("""
                UPDATE turns SET corrections =
                  '[{"wrote":"門を開けます","should_be":"門を開けます","note":"Fine.","severity":"splendid"}]'
                 WHERE n = 1;
                """)
        }

        let read = try await store.turn(1)
        #expect(read?.corrections.count == 1)
        #expect(read?.corrections.first?.note == "Fine.")
        #expect(read?.corrections.first?.severity == nil)
    }

    @Test("Corrections are not reachable from the world's own memory")
    func correctionsAreOutsideTheIndex() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "basin", dataRoot: scratch.dataRoot)

        var turn = Turn(n: 1)
        turn.playerInput = "門が読みます"
        turn.narration = "門が開く。"
        turn.summary = "門を開けた。"
        turn.corrections = [
            correction("門が読みます", "門を読みます", "ジャバウォック is the word being checked for.", .grammar),
        ]
        try await store.record(turn)

        // A sentence about the player's grammar is not a sentence about the world.
        // Recalled into a later briefing it would sit under a heading meaning
        // "established earlier here; stay consistent with it" — which is how a
        // game master ends up narrating a note about a particle.
        let hits = try await store.recall("ジャバウォック", limit: 5)
        #expect(hits.isEmpty)
    }

    @Test("A correction quoting words the player never wrote is dropped")
    func inventedCorrectionsAreRefused() {
        // Found in real play, on turn 2 of the Commander's first campaign. The game
        // master quoted お金かない — か without dakuten — and explained the mistake at
        // length. The player had written お金がない, correctly. A study tool that
        // invents errors is worse than one that misses them: the player cannot tell,
        // and has no reason to doubt the teacher.
        let typed = "お金がない、けど 中で借金を回収したら支払ういます"

        let (kept, invented) = TurnEngine.verify([
            correction("お金かない", "お金がない", "You typed か without dakuten.", .grammar),
            correction("支払ういます", "支払います", "支払う is godan; the ます-form is 支払います.", .grammar),
        ], against: typed)

        #expect(kept.count == 1)
        #expect(kept.first?.wrote == "支払ういます")
        #expect(invented == ["お金かない"])
    }

    @Test("Quoting is compared without whitespace, and on nothing else")
    func verificationIsLenientAboutSpacingOnly() {
        let typed = "お金がない、けど 中で借金を回収した"

        // A model re-quoting a sentence drops or adds a space often and means nothing
        // by it, so spacing is normalised out of both sides.
        let (spaced, _) = TurnEngine.verify(
            [correction("けど中で借金を", "", "…", .nuance)], against: typed)
        #expect(spaced.count == 1)

        // Nothing else is normalised. That is the whole point: か is not が however
        // leniently the comparison is read.
        let (swapped, invented) = TurnEngine.verify(
            [correction("お金かない", "", "…", .grammar)], against: typed)
        #expect(swapped.isEmpty)
        #expect(invented.count == 1)
    }

    @Test("A quote in a different normal form is the same quote")
    func normalisationDoesNotLookLikeAnInventedError() {
        // Found while testing the check above: a game master quoted the player's
        // sentence back with か + COMBINING KATAKANA-HIRAGANA VOICED SOUND MARK where
        // the player had typed が as a single character. Identical text, different
        // normal form — and it looked exactly like the か/が substitution the check
        // exists to catch.
        //
        // Swift compares Strings by canonical equivalence, so this passes for free.
        // The test is here because it will not survive anyone "optimising" the
        // comparison onto `utf8` or `unicodeScalars`, and the failure would be
        // silent: legitimate teaching quietly dropped as invented.
        let typed = "お金がない"                       // が  U+304C
        let quoted = "お金か\u{3099}ない"              // か U+304B + combining mark

        let (kept, invented) = TurnEngine.verify(
            [correction(quoted, "お金がありません", "…", .nuance)], against: typed)
        #expect(kept.count == 1)
        #expect(invented.isEmpty)

        // And the substitution it is actually guarding against still fails, so the
        // leniency above has not swallowed the rule.
        let (dropped, caught) = TurnEngine.verify(
            [correction("お金かない", "お金がない", "…", .grammar)], against: typed)
        #expect(dropped.isEmpty)
        #expect(caught == ["お金かない"])
    }

    @Test("A severity this build cannot read is never shown as approval")
    func unknownSeverityIsNotFine() {
        // Found by reading what a real game master sent: it used "spelling" for
        // もいました → おもいました, which is not one of the four this build knew. The
        // severity decoded to nil, the presenter defaulted it to `fine`, and the
        // interface put a green tick over a misspelling — telling the player they had
        // got right the very thing being corrected.
        //
        // `spelling` is a case now. The rule the fallback encodes is the general one:
        // `fine` is the only severity that tells the player they were right, so it is
        // the only one that must never be guessed.
        #expect(Delta.Severity(rawValue: "spelling") == .spelling)
        #expect(Delta.Severity(rawValue: "calligraphy") == nil)
        #expect(Delta.Severity.allCases.first == .fine)
    }

    @Test("A correction with nothing quoted is kept, because it cannot be checked")
    func uncheckableCorrectionsSurvive() {
        var bare = Delta.Language.Correction()
        bare.note = "Your particles were fine throughout."
        bare.severity = .fine

        let (kept, invented) = TurnEngine.verify([bare], against: "門を開けます")
        #expect(kept.count == 1)
        #expect(invented.isEmpty)
    }

    @Test("The contract asks for Japanese suggestions and for the quote to be exact")
    func theContractSaysBothThings() {
        let (bible, character, here, npc, bag) = realisticWorld()
        var campaign = Campaign(slug: "basin")
        campaign.mode = .japanese

        let briefing = BriefingBuilder().build(BriefingBuilder.Inputs(
            campaign: campaign, bible: bible, character: character,
            location: here, present: [npc], quests: [], inventory: bag,
            recentTurns: [], recaps: [], recalled: [], playerInput: "門を開けます"
        ), ledger: OutcomeLedger(character: character, difficulty: .standard, hostiles: [npc], deck: [12])).text

        // A suggestion fills the composer, and a turn that is not Japanese is refused
        // — so an English suggestion is a button that hands the player something the
        // game will not take. Found in real play: every suggestion for five turns.
        #expect(briefing.contains("SUGGESTED ACTIONS ARE IN JAPANESE"))
        #expect(briefing.contains("refused"))

        // And the quote has to be the player's own characters, because the server
        // will now drop it if it is not.
        #expect(briefing.contains("copied exactly"))
        // One entry per problem, each with its own short fix. The Commander's
        // ruling: when several things are wrong it is better to take them one at a
        // time, which is also why `corrections` was an array all along.
        #expect(briefing.contains("One entry per problem"))

        // A standard campaign is told none of it.
        var plain = campaign
        plain.mode = .standard
        let english = BriefingBuilder().build(BriefingBuilder.Inputs(
            campaign: plain, bible: bible, character: character,
            location: here, present: [npc], quests: [], inventory: bag,
            recentTurns: [], recaps: [], recalled: [], playerInput: "I open the gate"
        ), ledger: OutcomeLedger(character: character, difficulty: .standard, hostiles: [npc], deck: [12])).text
        #expect(!english.contains("SUGGESTED ACTIONS ARE IN JAPANESE"))
    }

    // MARK: - The hatch, and the rule that can refuse a turn

    @Test("先生 reaches the sensei and Game Master reaches the referee")
    func addressesGoToDifferentPeople() {
        #expect(Aside.addressed(in: "先生、「隠れる」はどう使いますか。")?.kind == .sensei)
        #expect(Aside.addressed(in: "せんせい、これはなんですか")?.kind == .sensei)
        // Day one: the player may not be able to type kana yet, and the first thing
        // they will want to ask is how.
        #expect(Aside.addressed(in: "sensei, how do I say 'I hide under the bed'?")?.kind == .sensei)

        #expect(Aside.addressed(in: "Game Master, how big is the box?")?.kind == .world)
        #expect(Aside.addressed(in: "GM: is the door locked?")?.kind == .world)
    }

    @Test("The boundary rule already worked in Japanese, which it was not written for")
    func theBoundaryRuleSurvivesJapanese() {
        // 先生、どうやって… is a question: the boundary is 、, which is not a letter.
        #expect(Aside.addressed(in: "先生、どうやって言いますか")?.question == "どうやって言いますか")

        // 先生は市場で本を読んでいる is an ordinary turn about a teacher in a market,
        // because the boundary is は — a letter. Japanese has no spaces and the rule
        // never needed them. This is the same test that separates "GM, ..." from
        // "Gmork the troll swings at me", arriving in a language it never saw.
        #expect(Aside.addressed(in: "先生は市場で本を読んでいる") == nil)
        #expect(Aside.addressed(in: "先生を探します") == nil)

        // And an address with nothing after it is not a question; there is nothing
        // to answer.
        #expect(Aside.addressed(in: "先生、") == nil)
    }

    @Test("What counts as Japanese is script, not correctness")
    func japaneseIsScriptNotGrammar() {
        #expect(JapaneseInput.containsJapanese("門を開けます"))
        #expect(JapaneseInput.containsJapanese("ドアをあけます"))
        #expect(JapaneseInput.containsJapanese("ひらく"))
        // One character is enough. A rule that judged *how much* Japanese is enough
        // would one day refuse a sentence somebody worked hard on.
        #expect(JapaneseInput.containsJapanese("I open the 門"))
        #expect(JapaneseInput.containsJapanese("ｱ"))

        #expect(!JapaneseInput.containsJapanese("I open the door"))
        // Romaji is Latin, and refusing it is the decision in PRD-MugenMonogatari
        // §8.1 rather than an oversight: accepting it means never learning the kana.
        #expect(!JapaneseInput.containsJapanese("doa wo akemasu"))
        #expect(!JapaneseInput.containsJapanese("123 !?"))
    }

    @Test("A turn without Japanese is refused, and the three things that are not turns are not")
    func refusalAppliesOnlyToTurns() {
        #expect(JapaneseInput.refuses("I open the door"))
        #expect(JapaneseInput.refuses("doa wo akemasu"))
        #expect(!JapaneseInput.refuses("ドアを開けます"))

        // The opening scene. The player did not write it.
        #expect(!JapaneseInput.refuses(""))
        #expect(!JapaneseInput.refuses("   "))

        // The hatch is exempt, and it has to be: it exists so somebody who cannot
        // yet phrase a move can ask how, and a hatch that must itself be phrased in
        // Japanese is a locked door with the key behind it.
        #expect(!JapaneseInput.refuses("sensei, how do I say 'I hide'?"))
        #expect(!JapaneseInput.refuses("Game Master, how big is the box?"))
    }

    @Test("The refusal says how to get through it, not only that the door is shut")
    func theRefusalOffersTheWayOut() {
        #expect(JapaneseInput.refusal.contains("日本語"))
        // A refusal that only says no leaves a player who cannot phrase their move
        // with nowhere to go, which is how a study tool becomes a wall.
        #expect(JapaneseInput.refusal.contains("先生、"))
        // And it says the bar is script, not correctness, because a beginner will
        // otherwise assume they have to be right before they may play.
        #expect(JapaneseInput.refusal.lowercased().contains("does not have to be correct"))
    }

    @Test("A sensei aside is never quoted at the game master, nor the other way round")
    func thetwoKindsStayOutOfEachOthersBriefings() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "basin", dataRoot: scratch.dataRoot)

        var world = Aside(afterTurn: 4, question: "GM, how big is the box?")
        world.answer = "About the size of a hat box."
        try await store.record(world)

        var sensei = Aside(afterTurn: 4, question: "先生、「隠れる」はどう使いますか。")
        sensei.kind = .sensei
        sensei.answer = "隠れる is intransitive — you hide yourself."
        try await store.record(sensei)

        // The turn briefing quotes world asides so the game master cannot contradict
        // an answer it gave a minute ago. A question about particles arriving there
        // would sit under a heading meaning "you said this about the world".
        let forTheTurn = try await store.pendingAsides(after: 4)
        #expect(forTheTurn.count == 1)
        #expect(forTheTurn.first?.kind == .world)

        let forTheSensei = try await store.pendingAsides(after: 4, kind: .sensei)
        #expect(forTheSensei.count == 1)
        #expect(forTheSensei.first?.kind == .sensei)

        // Both are still in the record, which is a different question from what gets
        // briefed. The history shows everything that was asked.
        #expect(try await store.asides(from: 0).count == 2)
    }

    @Test("The sensei briefing carries the language and pointedly not the world")
    func theSenseiBriefingHasNoWorldState() {
        let (bible, character, here, npc, bag) = realisticWorld()
        var campaign = Campaign(slug: "basin")
        campaign.mode = .japanese
        campaign.jlptLevel = .n4

        var quest = Quest(id: "q_ledger", title: "The Ivory Ledger")
        quest.notes = "The vault is not the way in"

        var past = Turn(n: 12)
        past.narration = "[門|とう]が開く。ヌリガネの匂いがする。"

        let briefing = BriefingBuilder().buildSensei(BriefingBuilder.Inputs(
            campaign: campaign, bible: bible, character: character,
            location: here, present: [npc], quests: [quest], inventory: bag,
            recentTurns: [past], recaps: [], recalled: [],
            taughtWords: ["門", "水"], playerInput: "「隠れる」はどう使いますか"
        )).text

        // What it is for.
        #expect(briefing.contains("Japanese teacher"))
        #expect(briefing.contains("JLPT N4"))
        #expect(briefing.contains("隠れる"))
        // The scene, for a question that means "that thing in front of me".
        #expect(briefing.contains("[門|とう]が開く"))

        // And what it deliberately has not got. Every one of these is scene material
        // in front of a model that has spent the campaign writing scenes — the same
        // argument the aside briefing makes about the ledger, one step further.
        #expect(!briefing.contains("Sluice Watchman"))
        #expect(!briefing.contains("The Ivory Ledger"))
        #expect(!briefing.contains("OUTCOME LEDGER"))
        #expect(!briefing.contains("HOW TO REPLY"))
        #expect(!briefing.contains("item 1"))
        // It must not invite a scene, and it says so in as many words.
        #expect(briefing.contains("not narrating"))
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
        // of sections the trimmer is not allowed to touch — including the taught-words
        // line, which an established campaign always has and which therefore belongs
        // in the floor rather than in the part of the budget that can be given up.
        return BriefingBuilder().build(
            BriefingBuilder.Inputs(
                campaign: campaign, bible: bible, character: character,
                location: here, present: [npc], quests: [], inventory: bag,
                recentTurns: [], recaps: [], recalled: [],
                taughtWords: ["門", "水", "砂糖", "羊皮紙", "紋章", "符丁",
                              "裏書き", "証文", "店", "男", "紙", "火"],
                playerInput: "門を開けます"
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

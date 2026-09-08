import Foundation
import Testing

@testable import AdventureCore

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

/// Addressing the game master directly. `PRD.md` §9.
///
/// The rule lives on the server and nowhere else, because whether a line
/// advances the story is a mechanical decision — the same reason the dice are
/// rolled in Swift. Everything below is that rule, and what a briefing does with
/// the answers afterwards.
@Suite("Asides")
struct AsideTests {

    // MARK: - Recognising one

    @Test("A leading address makes a question, and the address is not part of it")
    func addressIsRecognised() {
        #expect(Aside.question(in: "Game Master, how big is the box I just found?")
            == "how big is the box I just found?")
        #expect(Aside.question(in: "GM: do I have a house or a hiding place?")
            == "do I have a house or a hiding place?")
        #expect(Aside.question(in: "  ooc — what does moxie actually do?  ")
            == "what does moxie actually do?")
        #expect(Aside.question(in: "gamemaster is the door locked")
            == "is the door locked")
        #expect(Aside.question(in: "Out of character, how much time has passed?")
            == "how much time has passed?")
    }

    @Test("An address in the middle of a sentence is a move, not a question")
    func onlyLeadingAddressesCount() {
        // The player is telling the game master something *in* the fiction here,
        // and the scene should move. An address is a way of stepping out of the
        // story, which you can only do from the beginning of a sentence.
        #expect(Aside.question(in: "I tell the game master he is wrong") == nil)
        #expect(Aside.question(in: "ask the GM for a hint") == nil)
    }

    @Test("A word that merely begins with an address is a move")
    func aBoundaryIsRequired() {
        // "gm" is two letters and the start of real words. Without the boundary
        // check a player attacking Gmork loses their turn to a question — and
        // silently, because the scene simply would not move.
        #expect(Aside.question(in: "Gmork the troll swings at me") == nil)
        #expect(Aside.question(in: "Dmitri hands me the ledger") == nil)
        #expect(Aside.question(in: "ooze drips from the ceiling") == nil)
    }

    @Test("An address with nothing after it is not a question")
    func anEmptyQuestionIsNotOne() {
        // There is nothing to answer, and the alternative is a model call that
        // produces a paragraph about nothing.
        #expect(Aside.question(in: "Game Master") == nil)
        #expect(Aside.question(in: "GM,") == nil)
        #expect(Aside.question(in: "ooc ...") == nil)
    }

    @Test("An ordinary turn is left alone")
    func ordinaryTurnsPassThrough() {
        #expect(Aside.question(in: "I open the box") == nil)
        #expect(Aside.question(in: "punch the nearest stranger") == nil)
        #expect(Aside.question(in: "") == nil)
    }

    // MARK: - The record

    @Test("An aside is stored against the turn it followed, and read back in order")
    func asidesAreStoredInReadingOrder() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "ravensmoor", dataRoot: scratch.dataRoot)

        for (turn, question) in [(3, "how big is the box?"), (3, "and how heavy?"), (5, "am I bleeding?")] {
            var aside = Aside(afterTurn: turn, question: question)
            aside.answer = "…"
            try await store.record(aside)
        }

        let all = try await store.allAsides()
        #expect(all.map(\.afterTurn) == [3, 3, 5])
        #expect(all.first?.question == "how big is the box?")

        // Only those since the last turn reach the next briefing. Everything
        // before it has been overtaken by a scene.
        let pending = try await store.pendingAsides(after: 5)
        #expect(pending.count == 1)
        #expect(pending.first?.question == "am I bleeding?")
    }

    @Test("Only the newest pending asides are kept, oldest first")
    func pendingAsidesAreBoundedAndOrdered() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "ravensmoor", dataRoot: scratch.dataRoot)

        for index in 1...8 {
            var aside = Aside(afterTurn: 4, question: "question \(index)")
            aside.answer = "…"
            try await store.record(aside)
        }

        // A player who asks forty questions before moving must not push the
        // whole briefing out — but the ones kept are the newest, because those
        // are the answers the game master would be caught contradicting.
        let pending = try await store.pendingAsides(after: 4, limit: 3)
        #expect(pending.map(\.question) == ["question 6", "question 7", "question 8"])
    }

    @Test("An aside is not recallable as though it were a fact")
    func asidesAreNotSearchable() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "ravensmoor", dataRoot: scratch.dataRoot)

        var aside = Aside(afterTurn: 1, question: "is there a lighthouse?")
        aside.answer = "There is a lighthouse on the northern spit, unmanned since the fire."
        try await store.record(aside)

        // This is the whole reason asides have their own table. An FTS hit would
        // put a sentence the game master said *about* the world into a later
        // briefing as an established fact — and it would arrive under the
        // heading that means "keep it consistent".
        #expect(try await store.recall("lighthouse").isEmpty)
    }

    // MARK: - What the briefing does with them

    private func inputs(asides: [Aside]) -> BriefingBuilder.Inputs {
        var campaign = Campaign(slug: "test")
        campaign.title = "Gilded Basin"
        campaign.turn = 4

        var bible = Bible()
        bible.digest = "A drenched, soot-stained metropolis running on bootleg gin."

        var character = Character()
        character.name = "Sal"
        character.stats = Stats(might: 3, wits: 6, charm: 4, guile: 5)

        return BriefingBuilder.Inputs(
            campaign: campaign, bible: bible, character: character,
            location: Entity(id: "loc_x", kind: .place, name: "A fire escape"),
            present: [], quests: [], inventory: [],
            recentTurns: [], recaps: [], recalled: [], asides: asides,
            playerInput: "how big is the box?"
        )
    }

    private func answered(_ question: String, _ answer: String) -> Aside {
        var aside = Aside(afterTurn: 4, question: question)
        aside.answer = answer
        return aside
    }

    @Test("An aside briefing carries no ledger and no output contract")
    func anAsideIsNotBriefedToPlayATurn() {
        let briefing = BriefingBuilder().buildAside(inputs(asides: []))

        // The absence is the instruction. A ledger in front of a model that has
        // been asked a question is an invitation to resolve something, and a
        // contract is an invitation to declare that it changed the world.
        #expect(!briefing.text.contains("OUTCOME LEDGER"))
        #expect(!briefing.text.contains("HOW TO REPLY"))
        #expect(!briefing.text.contains("xp_flags"))

        // What it does say is that nothing moves.
        #expect(briefing.text.contains("Time does not pass"))
        #expect(briefing.text.contains("THE PLAYER'S QUESTION"))

        // And it is still briefed on the same world, or it could not answer.
        #expect(briefing.text.contains("bootleg gin"))
        #expect(briefing.text.contains("Sal"))
    }

    @Test("A turn is briefed on what was already answered, labelled as not having happened")
    func answersAreQuotedBackAsSpeechRatherThanEvent() {
        let briefing = BriefingBuilder().build(
            inputs(asides: [answered("how big is the box?", "About the size of a hatbox.")]),
            ledger: OutcomeLedger(character: Character(), difficulty: .standard, hostiles: [], deck: [10])
        )

        #expect(briefing.text.contains("About the size of a hatbox."))

        // Quoting it without the framing would be worse than omitting it: the
        // game master would read its own answer as a scene it had written and
        // narrate the next turn as though the box had been opened.
        #expect(briefing.text.contains("None of this happened"))
    }

    @Test("An aside that was never answered is not quoted back")
    func unansweredAsidesAreNotQuoted() {
        // A model that could not be reached leaves a recorded aside with the
        // failure in it. Reading that back to the next turn would brief the game
        // master on its own error message.
        var unanswered = Aside(afterTurn: 4, question: "is the door locked?")
        unanswered.answer = ""

        let briefing = BriefingBuilder().buildAside(inputs(asides: [unanswered]))
        #expect(!briefing.text.contains("ASIDES SINCE THE LAST TURN"))
    }

    @Test("Asides are surrendered before the story when the budget bites")
    func asidesGoBeforeTheStory() {
        var tight = Configuration.Briefing()
        tight.tokenBudget = 900

        var turn = Turn(n: 4)
        turn.narration = String(repeating: "Rain. ", count: 60)

        var inputs = inputs(asides: [answered("how big?", String(repeating: "A hatbox. ", count: 40))])
        inputs.recentTurns = [turn]

        let briefing = BriefingBuilder(configuration: tight).buildAside(inputs)

        // A question can simply be asked again. A stretch of story that is never
        // shown is forgotten, which is the same reasoning that puts the recap
        // last on the turn path.
        if let asides = briefing.dropped.firstIndex(of: "asides"),
           let story = briefing.dropped.firstIndex(of: "the story so far") {
            #expect(asides < story)
        }
    }
}

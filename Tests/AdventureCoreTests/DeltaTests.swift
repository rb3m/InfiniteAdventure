import Foundation
import Testing

@testable import AdventureCore

@Suite("Reading the game master's reply")
struct DeltaParserTests {

    @Test("Prose and a fenced block are separated cleanly")
    func splitsProseFromBlock() {
        let reply = """
        The lock gives with a sound like a held breath.

        ```json
        {"narration_summary": "Picked the vault lock.", "xp_flags": ["problem_solved"]}
        ```
        """

        let result = DeltaParser.parse(reply)
        #expect(result.narration == "The lock gives with a sound like a held breath.")
        #expect(result.delta?.narrationSummary == "Picked the vault lock.")
        #expect(result.delta?.xpFlags == ["problem_solved"])
        #expect(result.warnings.isEmpty)
    }

    @Test("snake_case keys map onto the Swift properties")
    func decodesSnakeCase() {
        let reply = """
        Scene.

        ```json
        {"narration_summary": "x", "currency_change": -15,
         "suggested_actions": ["run"], "scene_tags": ["night"],
         "inventory": [{"op": "add", "item": "lamp", "is_quest_item": true}]}
        ```
        """

        let delta = DeltaParser.parse(reply).delta
        #expect(delta?.currencyChange == -15)
        #expect(delta?.suggestedActions == ["run"])
        #expect(delta?.sceneTags == ["night"])
        #expect(delta?.inventory?.first?.isQuestItem == true)
    }

    @Test("A fence with no language tag still parses")
    func handlesUntaggedFence() {
        let reply = "Scene.\n\n```\n{\"narration_summary\": \"x\"}\n```"
        #expect(DeltaParser.parse(reply).delta?.narrationSummary == "x")
    }

    @Test("An unfenced trailing object is recovered")
    func handlesBareObject() {
        let reply = "Scene.\n\n{\"narration_summary\": \"x\", \"conditions\": {\"add\": [\"hunted\"]}}"
        let result = DeltaParser.parse(reply)
        #expect(result.narration == "Scene.")
        #expect(result.delta?.conditions?.add == ["hunted"])
    }

    @Test("Braces inside the prose do not become the delta")
    func prefersTheLastBlock() {
        // Narration legitimately contains braces — a note pinned to a door, a
        // ledger entry, dialogue. The contract puts the delta last, so the last
        // balanced object wins rather than the first.
        let reply = """
        The note reads: {payment due, {interest} accruing}. You pocket it.

        ```json
        {"narration_summary": "Took the note."}
        ```
        """

        let result = DeltaParser.parse(reply)
        #expect(result.delta?.narrationSummary == "Took the note.")
        #expect(result.narration.contains("interest"))
    }

    @Test("No block at all keeps the scene and says what is missing")
    func missingBlockKeepsProse() {
        let result = DeltaParser.parse("The door opens onto rain.")
        #expect(result.narration == "The door opens onto rain.")
        #expect(result.delta == nil)
        #expect(result.warnings.count == 1)
    }

    @Test("A malformed block loses the bookkeeping, never the scene")
    func malformedBlockKeepsProse() {
        let reply = "The door opens.\n\n```json\n{\"stat\": not-json,}\n```"
        let result = DeltaParser.parse(reply)
        #expect(result.narration == "The door opens.")
        #expect(result.delta == nil)
        #expect(result.rawJSON.isEmpty == false)
    }

    @Test("An unknown key is ignored rather than failing the decode")
    func unknownKeysAreIgnored() {
        let reply = "Scene.\n\n```json\n{\"narration_summary\": \"x\", \"weather\": \"rain\"}\n```"
        #expect(DeltaParser.parse(reply).delta?.narrationSummary == "x")
    }

    @Test("A stat or tier that is not one loses that field, not the delta")
    func badEnumeratesDegradeGracefully() {
        // The rest of the delta must still arrive — anything else would throw away
        // a whole turn's inventory over one wrong word.
        //
        // And the check itself must survive its own bad field, which is what this
        // test used to assert the opposite of. A bogus stat took the tier, the
        // target and the intent down with it, so a check that could not be *read*
        // reached `DeltaApplier` as a nil and was indistinguishable from a turn
        // that needed no check at all. That is how eighteen played turns came to
        // record no rolls whatsoever while every warning list stayed empty.
        let reply = """
        Scene.

        ```json
        {"check": {"stat": "strength", "tier": "hard"},
         "inventory": [{"op": "add", "item": "rope"}]}
        ```
        """
        let result = DeltaParser.parse(reply)
        #expect(result.delta?.inventory?.first?.item == "rope")

        let check = result.delta?.check
        #expect(check != nil)
        #expect(check?.stat == nil)
        #expect(check?.unreadableStat == "strength")
        #expect(check?.tier == .hard)
    }
}

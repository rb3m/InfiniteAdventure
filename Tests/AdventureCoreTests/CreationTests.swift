import Foundation
import Testing

@testable import AdventureCore

@Suite("Finding a model's JSON")
struct JSONBlockTests {

    @Test("A fenced block is found and decoded")
    func decodesFencedBlock() throws {
        struct Payload: Codable { var title: String; var currencyName: String }
        let reply = """
        Here is your world.

        ```json
        {"title": "Gilded Basin", "currency_name": "Clams"}
        ```
        """

        let payload = try JSONBlock.decode(Payload.self, from: reply)
        #expect(payload.title == "Gilded Basin")
        #expect(payload.currencyName == "Clams")
    }

    @Test("A block wrapped in commentary on both sides still parses")
    func toleratesTrailingProse() throws {
        struct Payload: Codable { var title: String }
        let reply = """
        Sure! Here you go:

        ```json
        {"title": "Ravensmoor"}
        ```

        Let me know if you'd like changes.
        """
        #expect(try JSONBlock.decode(Payload.self, from: reply).title == "Ravensmoor")
    }

    @Test("A reply with no JSON at all is a clear error, not a crash")
    func missingJSONThrows() {
        struct Payload: Codable { var title: String }
        #expect(throws: CreationError.self) {
            _ = try JSONBlock.decode(Payload.self, from: "I'd rather not.")
        }
    }
}

@Suite("Tidying what the model handed back")
struct BibleNormaliseTests {

    @Test("Stat labels are lowercased onto the four real keys")
    func statLabelsAreNormalised() {
        var bible = Bible()
        // Capitalised keys, and one that is not a stat at all — both happen.
        bible.statLabels = ["Might": "Muscle", "WITS": "Smarts", "luck": "Fortune", "charm": "  "]
        bible.normalise()

        #expect(bible.label(for: .might) == "Muscle")
        #expect(bible.label(for: .wits) == "Smarts")
        // A blank label falls back rather than rendering as empty space.
        #expect(bible.label(for: .charm) == "Charm")
        // Anything that is not one of the four is dropped.
        #expect(bible.statLabels["luck"] == nil)
        #expect(bible.statLabels.count == 2)
    }

    @Test("An overlong digest is trimmed at a word boundary")
    func digestIsCapped() {
        var bible = Bible()
        bible.digest = Array(repeating: "smog", count: 200).joined(separator: " ")
        bible.normalise()

        let words = bible.digest.split(separator: " ")
        #expect(words.count <= 131)
        // Cut mid-word it reads as damage, and the game master imitates what it
        // is shown.
        #expect(bible.digest.hasSuffix("…"))
    }

    @Test("A digest already within budget is left exactly alone")
    func shortDigestUntouched() {
        var bible = Bible()
        bible.digest = "A drenched, soot-stained metropolis running on bootleg gin."
        let before = bible.digest
        bible.normalise()
        #expect(bible.digest == before)
    }
}

@Suite("Entity ids")
struct SlugTests {

    @Test("A name becomes a readable, stable id")
    func namesSlugCleanly() {
        #expect(DeltaApplier.slug("Kestrel", kind: .npc) == "npc_kestrel")
        #expect(DeltaApplier.slug("The Ivory Hand", kind: .faction) == "fac_the_ivory_hand")
        #expect(DeltaApplier.slug("402 Cherry Street", kind: .place) == "loc_402_cherry_street")
    }

    @Test("Punctuation collapses instead of doubling up")
    func punctuationCollapses() {
        #expect(DeltaApplier.slug("Frankie 'Two-Times' Torrio", kind: .npc) == "npc_frankie_two_times_torrio")
        #expect(DeltaApplier.slug("Little Italy (The Meatpacking District)", kind: .place)
            == "loc_little_italy_the_meatpacking_district")
    }
}

@Suite("Briefing budget")
struct BriefingBudgetTests {

    private func inputs(
        recentTurns: [Turn] = [], quests: [Quest] = [], asides: [Aside] = []
    ) -> BriefingBuilder.Inputs {
        var campaign = Campaign(slug: "test")
        campaign.title = "Gilded Basin"
        campaign.turn = recentTurns.count

        var bible = Bible()
        bible.digest = "A drenched, soot-stained metropolis running on bootleg gin."

        var character = Character()
        character.name = "Sal"
        character.stats = Stats(might: 3, wits: 6, charm: 4, guile: 5)
        character.hp = 31
        character.hpMax = 31

        return BriefingBuilder.Inputs(
            campaign: campaign, bible: bible, character: character,
            location: Entity(id: "loc_x", kind: .place, name: "A fire escape"),
            present: [], quests: quests, inventory: [],
            recentTurns: recentTurns, recaps: [], recalled: [], asides: asides,
            playerInput: "look around"
        )
    }

    private let ledger = OutcomeLedger(
        character: {
            var character = Character()
            character.stats = Stats(might: 3, wits: 6, charm: 4, guile: 5)
            return character
        }(),
        difficulty: .standard,
        hostiles: [],
        deck: [10, 4, 17]
    )

    @Test("The default budget clears the floor of what can never be dropped")
    func budgetClearsTheFixedFloor() {
        // Found by playing: the rules, the contract and the ledger alone came to
        // ~2,025 tokens, so a 2,000 budget threw away the story recap on turn two
        // and would have thrown away every recalled fact after it. Whether it
        // happened at all depended on how many people were in the room.
        let briefing = BriefingBuilder(configuration: .init()).build(inputs(), ledger: ledger)
        #expect(briefing.dropped.isEmpty)
        #expect(briefing.estimatedTokens < Configuration.Briefing().tokenBudget)
    }

    @Test("A briefing that must be trimmed says exactly what it lost")
    func trimmingIsReported() {
        var tight = Configuration.Briefing()
        tight.tokenBudget = 1200

        var turn = Turn(n: 1)
        turn.playerInput = "look"
        turn.narration = String(repeating: "The rain does not let up. ", count: 200)

        let briefing = BriefingBuilder(configuration: tight).build(
            inputs(recentTurns: [turn], quests: [Quest(id: "q1", title: "Buy back the paper")]),
            ledger: ledger
        )

        // Silence here looks exactly like a game master with a poor memory, and
        // only the trimmer can tell the difference.
        #expect(!briefing.dropped.isEmpty)
        #expect(briefing.droppedWarnings.count == 1)
    }

    @Test("The story is the last thing surrendered, not the first")
    func recapSurvivesLongest() {
        var tight = Configuration.Briefing()
        tight.tokenBudget = 1200

        var turn = Turn(n: 1)
        turn.narration = String(repeating: "Rain. ", count: 40)

        let briefing = BriefingBuilder(configuration: tight).build(
            inputs(recentTurns: [turn], quests: [Quest(id: "q1", title: "Buy back the paper")]),
            ledger: ledger
        )

        // Quests go before the recap: a quest is restated by the world, whereas a
        // stretch of story that is never shown is simply forgotten.
        #expect(briefing.dropped.first == "quests")

        // And if the story went at all, it went last of the three.
        if let story = briefing.dropped.firstIndex(of: "the story so far") {
            #expect(story == briefing.dropped.count - 1)
        }
    }

    @Test("The prompt and the contract are never droppable")
    func essentialsAlwaysSurvive() {
        var starved = Configuration.Briefing()
        starved.tokenBudget = 1

        let briefing = BriefingBuilder(configuration: starved).build(inputs(), ledger: ledger)
        #expect(briefing.text.contains("HOW TO REPLY"))
        #expect(briefing.text.contains("THE PLAYER'S TURN"))
        #expect(briefing.text.contains("OUTCOME LEDGER"))
    }
}

@Suite("Character options fit on a button")
struct OptionLabelTests {

    @Test("A parenthetical explanation is dropped")
    func parentheticalsAreRemoved() {
        // Verbatim from the first world drafted on the Mini. Asking the model for
        // four words was not enough on its own.
        let raw = "Galvanic Plumber (Brazes weeping pipe joints under low pressure "
            + "using lead solder, zinc rods, and whispered apologies)"
        #expect(Bible.asLabel(raw) == "Galvanic Plumber")
    }

    @Test("An option with no explanation is left exactly alone")
    func shortOptionsUntouched() {
        #expect(Bible.asLabel("Deep-Sea Welder") == "Deep-Sea Welder")
        #expect(Bible.asLabel("Copper Hill Fallen Gentry") == "Copper Hill Fallen Gentry")
    }

    @Test("An explanation after a dash is trimmed too")
    func trailingPunctuationIsTrimmed() {
        #expect(Bible.asLabel("Night Constable — ") == "Night Constable")
        #expect(Bible.asLabel("Drain-Sweeper,") == "Drain-Sweeper")
    }

    @Test("A run-on with no bracket at all is still cut to length")
    func longOptionsAreClamped() {
        let raw = "A person who sweeps the drains and also does several other things besides"
        let label = Bible.asLabel(raw)
        #expect(label.split(separator: " ").count <= 6)
        #expect(label.hasSuffix("…"))
    }

    @Test("normalise applies it to all three lists")
    func normaliseTrimsEveryList() {
        var bible = Bible()
        bible.characterOptions.origins = ["Rig-born (raised on the platforms)"]
        bible.characterOptions.professions = ["Tea-Chemist (masks the copper tang)"]
        bible.characterOptions.backgrounds = ["Ex-Boxer (bad knees)"]
        bible.normalise()

        #expect(bible.characterOptions.origins == ["Rig-born"])
        #expect(bible.characterOptions.professions == ["Tea-Chemist"])
        #expect(bible.characterOptions.backgrounds == ["Ex-Boxer"])
    }
}

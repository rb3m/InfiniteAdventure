import Foundation
import Testing

@testable import AdventureCore

@Suite("Dice and the ladder")
struct DiceTests {

    @Test("A seeded generator reproduces its rolls")
    func seededRollsAreReproducible() {
        var first = Dice(seed: 42)
        var second = Dice(seed: 42)
        #expect(first.deck(slots: 3) == second.deck(slots: 3))
    }

    @Test("d20 stays inside 1...20 over a long run")
    func d20StaysInRange() {
        var dice = Dice(seed: 7)
        for _ in 0..<5_000 {
            let roll = dice.d20()
            #expect(roll >= 1 && roll <= 20)
        }
    }

    @Test("Difficulty shifts the whole ladder, and keeps the spacing")
    func difficultyShiftsTheLadder() {
        let forgiving = DifficultyLadder(difficulty: .forgiving)
        let standard = DifficultyLadder(difficulty: .standard)
        let harsh = DifficultyLadder(difficulty: .harsh)

        #expect(standard.dc(for: .standard) == 14)
        #expect(forgiving.dc(for: .standard) == 12)
        #expect(harsh.dc(for: .standard) == 16)

        // The gaps are what make a tier choice meaningful; a shift must not
        // compress them.
        #expect(standard.dc(for: .hard) - standard.dc(for: .standard) == 4)
        #expect(harsh.dc(for: .hard) - harsh.dc(for: .standard) == 4)
    }
}

@Suite("Modifiers")
struct ModifierTests {

    private func character(might: Int = 5, hp: Int = 40, hpMax: Int = 40, conditions: [String] = []) -> Character {
        var character = Character()
        character.stats = Stats(might: might, wits: 5, charm: 5, guile: 5)
        character.hp = hp
        character.hpMax = hpMax
        character.conditions = conditions
        return character
    }

    @Test("An unknown condition is flavour and changes nothing")
    func unknownConditionIsInert() {
        let plain = Modifiers.total(stat: .might, character: character())
        let flavoured = Modifiers.total(stat: .might, character: character(conditions: ["blessed by the river"]))
        #expect(plain == flavoured)
    }

    @Test("A known condition moves the stat it names")
    func knownConditionApplies() {
        #expect(Modifiers.total(stat: .might, character: character(conditions: ["wounded"])) == 3)
        // ...and leaves the ones it does not name alone.
        #expect(Modifiers.total(stat: .charm, character: character(conditions: ["wounded"])) == 5)
    }

    @Test("Being nearly dead costs, and cannot be cleared by forgetting it")
    func lowHealthPenaltyApplies() {
        #expect(Modifiers.total(stat: .might, character: character(hp: 9, hpMax: 40)) == 3)
        #expect(Modifiers.total(stat: .wits, character: character(hp: 9, hpMax: 40)) == 4)
        // Exactly a quarter still counts as nearly dead.
        #expect(Modifiers.total(stat: .might, character: character(hp: 10, hpMax: 40)) == 3)
        #expect(Modifiers.total(stat: .might, character: character(hp: 11, hpMax: 40)) == 5)
    }
}

@Suite("The Outcome Ledger")
struct OutcomeLedgerTests {

    private var character: Character {
        var character = Character()
        character.stats = Stats(might: 4, wits: 7, charm: 6, guile: 8)
        character.hp = 31
        character.hpMax = 44
        return character
    }

    @Test("Every stat and tier is resolved for every slot")
    func coversTheWholeMenu() {
        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [14, 3, 19])
        #expect(ledger.outcomes.count == 3 * Stat.allCases.count * Tier.allCases.count)

        for slot in 1...3 {
            for stat in Stat.allCases {
                for tier in Tier.allCases {
                    #expect(ledger.outcome(slot: slot, stat: stat, tier: tier) != nil)
                }
            }
        }
    }

    @Test("The verdict is the arithmetic the server did, not the GM's")
    func verdictsAreComputedFromTheDeck() {
        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [14])

        // Guile 8 + roll 14 = 22, against a hard DC of 18: succeeds by 4.
        let hard = ledger.outcome(slot: 1, stat: .guile, tier: .hard)
        #expect(hard?.total == 22)
        #expect(hard?.margin == 4)
        #expect(hard?.succeeded == true)

        // The same roll against extreme (22) is exactly on the number, and
        // landing on the DC is a success — margin zero, narrowly.
        let extreme = ledger.outcome(slot: 1, stat: .guile, tier: .extreme)
        #expect(extreme?.margin == 0)
        #expect(extreme?.succeeded == true)
        #expect(extreme?.band == "narrow success")

        // Might 4 + 14 = 18 against extreme 22: fails by 4.
        let might = ledger.outcome(slot: 1, stat: .might, tier: .extreme)
        #expect(might?.margin == -4)
        #expect(might?.succeeded == false)
    }

    @Test("A slot's roll is shared by every stat in it")
    func oneDiePerSlot() {
        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [11, 2])
        for stat in Stat.allCases {
            #expect(ledger.outcome(slot: 1, stat: stat, tier: .easy)?.roll == 11)
            #expect(ledger.outcome(slot: 2, stat: stat, tier: .easy)?.roll == 2)
        }
    }

    @Test("Damage scales with how comfortably the check landed")
    func damageBandsFollowTheMargin() {
        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [20])

        // Guile 8 + 20 = 28. Against trivial (6) that is a margin of 22: a triumph.
        #expect(ledger.outcome(slot: 1, stat: .guile, tier: .trivial)?.damageDealt == 14)
        // Against extreme (22), a margin of 6: solid.
        #expect(ledger.outcome(slot: 1, stat: .guile, tier: .extreme)?.damageDealt == 9)
        // A failure deals nothing at all.
        var weak = Character()
        weak.stats = Stats(might: 1, wits: 1, charm: 1, guile: 1)
        let poor = OutcomeLedger(character: weak, difficulty: .harsh, hostiles: [], deck: [1])
        #expect(poor.outcome(slot: 1, stat: .might, tier: .extreme)?.damageDealt == 0)
    }

    @Test("A hostile's bite is precomputed, and worse when the failure is bad")
    func hostileDamageIsPrecomputed() {
        var brute = Entity(id: "npc_brute", kind: .npc, name: "Rustwater Bravo")
        brute.attributes = ["threat": "3", "hp": "22"]

        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [brute], deck: [10])
        let hostile = try? #require(ledger.hostile(id: "npc_brute"))

        #expect(hostile?.threat == 3)
        #expect(hostile?.hp == 22)
        #expect(hostile?.damage(margin: -1) == 9)
        #expect(hostile?.damage(margin: -3) == 15)
    }

    @Test("A hostile with no recorded HP gets one from its threat")
    func hostileHPFallsBackToThreat() {
        var wolf = Entity(id: "beast_wolf", kind: .creature, name: "Winter Wolf")
        wolf.attributes = ["threat": "2"]

        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [wolf], deck: [10])
        #expect(ledger.hostile(id: "beast_wolf")?.hp == 22)
    }

    @Test("The rendered ledger states every verdict the GM might need")
    func renderIsComplete() {
        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [14, 3])
        let text = ledger.render { $0.defaultLabel }

        #expect(text.contains("SLOT 1"))
        #expect(text.contains("SLOT 2"))
        #expect(text.contains("Do not compute anything."))

        // The key, not the label. A row's job is to be *declarable*: the game
        // master has to write `"stat": "might"` back, and for eighteen real turns
        // this table showed only a bible's renamed word, so it wrote that instead
        // and every check it called for was silently discarded. A world that has
        // not renamed anything shows the bare key; a world that has shows both.
        for stat in Stat.allCases {
            #expect(text.contains(stat.rawValue))
        }
    }
}

@Suite("Anyone present can be fought")
struct FightabilityTests {

    @Test("An entity with no threat rating still has combat values")
    func unratedEntitiesAreFightable() {
        var character = Character()
        character.stats = Stats(might: 6, wits: 5, charm: 5, guile: 5)
        character.hp = 34
        character.hpMax = 34

        // A clerk the game master never thought to rate. Found in play: excluding
        // him from the ledger meant a player who walked up and punched him hit
        // nothing at all, with only a warning to show for it.
        let clerk = Entity(id: "npc_tobin", kind: .npc, name: "Tobin Ash")
        #expect(clerk.attributes["threat"] == nil)

        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [clerk], deck: [15])
        let hostile = ledger.hostile(id: "npc_tobin")

        #expect(hostile?.threat == 1)
        #expect(hostile?.hp == 16)
        #expect(hostile?.damage(margin: -1) == 5)
    }
}

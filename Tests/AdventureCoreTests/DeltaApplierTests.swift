import Foundation
import Testing

@testable import AdventureCore

private struct Scratch: ~Copyable {
    let dataRoot: DataRoot

    init() {
        dataRoot = DataRoot(url: URL(fileURLWithPath: NSTemporaryDirectory())
            .appendingPathComponent("infinite-applier-\(UUID().uuidString)", isDirectory: true))
    }

    deinit { try? FileManager.default.removeItem(at: dataRoot.url) }
}

/// Builds a store with a playable character already in it.
private func fixture(_ scratch: borrowing Scratch, slug: String = "test") async throws -> CampaignStore {
    let store = try await CampaignStore.open(slug: slug, dataRoot: scratch.dataRoot)

    var character = try await store.character()
    character.name = "Kestrel's Luck"
    character.stats = Stats(might: 4, wits: 7, charm: 6, guile: 8)
    character.hp = 31
    character.hpMax = 44
    character.currency = 200
    character.xp = 300
    character.level = 1
    try await store.save(character)

    return store
}

private func decode(_ json: String) throws -> Delta {
    let reply = "Scene.\n\n```json\n\(json)\n```"
    return try #require(DeltaParser.parse(reply).delta)
}

@Suite("Applying a delta")
struct DeltaApplierTests {

    @Test("The declared check is re-resolved from the ledger, not believed")
    func checkIsRecomputed() async throws {
        let scratch = Scratch()
        let store = try await fixture(scratch)
        let character = try await store.character()
        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [14, 3, 19])

        let delta = try decode("""
        {"check": {"slot": 1, "stat": "guile", "tier": "hard", "what": "picking the lock"}}
        """)

        var dice = Dice(seed: 1)
        let applied = try await DeltaApplier().apply(
            delta, turn: 1, ledger: ledger, store: store, randomiser: &dice
        )

        // Guile 8 + slot-1 roll of 14 = 22 against a hard DC of 18.
        let check = try #require(applied.check)
        #expect(check.roll == 14)
        #expect(check.modifier == 8)
        #expect(check.dc == 18)
        #expect(check.margin == 4)
        #expect(check.succeeded)

        // ...and it is on the audit trail, recomputable from its own columns.
        let recorded = try await store.checks(turn: 1)
        #expect(recorded.count == 1)
    }

    @Test("A check the ledger never offered is refused")
    func unknownCheckIsRefused() async throws {
        let scratch = Scratch()
        let store = try await fixture(scratch)
        let character = try await store.character()
        // A one-slot deck: slot 4 does not exist.
        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [14])

        let delta = try decode("""
        {"check": {"slot": 4, "stat": "might", "tier": "easy"}}
        """)

        var dice = Dice(seed: 1)
        let applied = try await DeltaApplier().apply(
            delta, turn: 1, ledger: ledger, store: store, randomiser: &dice
        )

        // Inventing a check after the fact is exactly the fudging the ledger
        // exists to prevent, so nothing is recorded and the discrepancy is said
        // out loud.
        #expect(applied.check == nil)
        #expect(applied.warnings.count == 1)
        #expect(try await store.checks(turn: 1).isEmpty)
    }

    @Test("Damage comes from the ledger's bands and the hostile's threat")
    func damageIsServerComputed() async throws {
        let scratch = Scratch()
        let store = try await fixture(scratch)

        var brute = Entity(id: "npc_brute", kind: .npc, name: "Rustwater Bravo")
        brute.attributes = ["threat": "3", "hp": "22"]
        try await store.upsert(brute, turn: 0)

        let character = try await store.character()
        let ledger = OutcomeLedger(
            character: character, difficulty: .standard, hostiles: [brute], deck: [14]
        )

        // Guile 8 + 14 = 22 vs standard 14: succeeds by 8, which is the triumph band.
        let delta = try decode("""
        {"check": {"slot": 1, "stat": "guile", "tier": "standard", "target": "npc_brute", "intent": "attack"}}
        """)

        var dice = Dice(seed: 1)
        let applied = try await DeltaApplier().apply(
            delta, turn: 1, ledger: ledger, store: store, randomiser: &dice
        )

        #expect(applied.damageDealt == 14)
        #expect(applied.damageTaken == 0)
        #expect(try await store.entity(id: "npc_brute")?.hp == 8)
    }

    @Test("Failing a fight costs the player, scaled by how badly")
    func failureCostsHealth() async throws {
        let scratch = Scratch()
        let store = try await fixture(scratch)

        var brute = Entity(id: "npc_brute", kind: .npc, name: "Rustwater Bravo")
        brute.attributes = ["threat": "3", "hp": "22"]
        try await store.upsert(brute, turn: 0)

        let character = try await store.character()
        // Might 4 + roll 2 = 6 vs extreme 22: fails by 16.
        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [brute], deck: [2])

        let delta = try decode("""
        {"check": {"slot": 1, "stat": "might", "tier": "extreme", "target": "npc_brute", "intent": "attack"}}
        """)

        var dice = Dice(seed: 1)
        let applied = try await DeltaApplier().apply(
            delta, turn: 1, ledger: ledger, store: store, randomiser: &dice
        )

        #expect(applied.damageTaken == 15)
        #expect(try await store.character().hp == 16)
    }

    @Test("Attacking somebody who does not exist at all deals no damage")
    func unknownTargetIsRefused() async throws {
        let scratch = Scratch()
        let store = try await fixture(scratch)
        let character = try await store.character()
        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [14])

        let delta = try decode("""
        {"check": {"slot": 1, "stat": "guile", "tier": "easy", "target": "npc_invented_just_now", "intent": "attack"}}
        """)

        var dice = Dice(seed: 1)
        let applied = try await DeltaApplier().apply(
            delta, turn: 1, ledger: ledger, store: store, randomiser: &dice
        )

        #expect(applied.damageDealt == 0)
        #expect(applied.warnings.contains { $0.contains("npc_invented_just_now") })
    }


    @Test("Somebody invented this very turn can still be punched")
    func targetInventedThisTurnIsResolved() async throws {
        let scratch = Scratch()
        let store = try await fixture(scratch)
        let character = try await store.character()

        // The ledger is rolled before the game master writes a word, so it cannot
        // contain a character the same turn invents — and "punch the nearest
        // stranger" invents one every time. Found in play: the punch landed on
        // nothing and the player got a warning instead of a fight.
        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [14])
        var dice = Dice(seed: 1)

        let applied = try await DeltaApplier().apply(try decode("""
        {"entities": [{"op": "upsert", "kind": "npc", "id": "npc_garrick", "name": "Garrick",
                       "summary": "A stranger with a bad night ahead", "present": true}],
         "check": {"slot": 1, "stat": "guile", "tier": "standard",
                   "target": "npc_garrick", "intent": "attack"}}
        """), turn: 1, ledger: ledger, store: store, randomiser: &dice)

        // The roll, the DC and the margin still come from the pre-cast ledger;
        // only Garrick's threat and health were read from the database.
        #expect(applied.check?.roll == 14)
        #expect(applied.check?.margin == 8)
        #expect(applied.damageDealt == 14)
        #expect(applied.warnings.isEmpty)
        #expect(try await store.entity(id: "npc_garrick")?.hp == 2)
    }

    @Test("An invented character is created, and the same one twice is not")
    func entitiesAreCreatedAndDeduplicated() async throws {
        let scratch = Scratch()
        let store = try await fixture(scratch)
        let character = try await store.character()
        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [10])

        var dice = Dice(seed: 1)
        let applier = DeltaApplier()

        _ = try await applier.apply(try decode("""
        {"entities": [{"op": "upsert", "kind": "npc", "id": "npc_kestrel", "name": "Kestrel",
                       "summary": "House guard", "facts": ["Keeps a caged finch"]}]}
        """), turn: 1, ledger: ledger, store: store, randomiser: &dice)

        // The same person, 40 turns later, under an id the GM made up afresh.
        _ = try await applier.apply(try decode("""
        {"entities": [{"op": "upsert", "kind": "npc", "id": "npc_the_guard", "name": "Kestrel",
                       "summary": "House guard, insomniac", "importance": 3,
                       "facts": ["Recognised the player"]}]}
        """), turn: 41, ledger: ledger, store: store, randomiser: &dice)

        let all = try await store.entities(kind: .npc)
        #expect(all.count == 1)
        #expect(all.first?.summary == "House guard, insomniac")
        #expect(all.first?.importance == 3)

        // Both facts must have landed on the surviving row, not one of them on an
        // orphaned id.
        #expect(try await store.facts(for: "npc_kestrel").count == 2)
    }

    @Test("Removing an item never carried warns instead of failing the turn")
    func absentItemWarns() async throws {
        let scratch = Scratch()
        let store = try await fixture(scratch)
        let character = try await store.character()
        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [10])

        var dice = Dice(seed: 1)
        let applied = try await DeltaApplier().apply(try decode("""
        {"inventory": [{"op": "remove", "item": "the sword of a thousand truths"}]}
        """), turn: 1, ledger: ledger, store: store, randomiser: &dice)

        #expect(applied.warnings.contains { $0.contains("not being carried") })
    }

    @Test("XP is computed by the server from flags alone")
    func experienceIsServerAwarded() async throws {
        let scratch = Scratch()
        let store = try await fixture(scratch)
        let character = try await store.character()
        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [10])

        var dice = Dice(seed: 1)
        let applied = try await DeltaApplier().apply(try decode("""
        {"xp_flags": ["problem_solved", "discovery"], "hostiles": [{"id": "x", "threat": 3}]}
        """), turn: 1, ledger: ledger, store: store, randomiser: &dice)

        #expect(applied.xpAwarded == 40)
        #expect(try await store.character().xp == 340)
    }

    @Test("Crossing a threshold levels the character up and restores them")
    func levellingRestoresHealth() async throws {
        let scratch = Scratch()
        let store = try await fixture(scratch)

        var character = try await store.character()
        character.xp = 390
        character.hp = 3
        try await store.save(character)

        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [10])
        var dice = Dice(seed: 1)

        // 390 + 25 crosses the 400 threshold for level 2.
        let applied = try await DeltaApplier().apply(try decode("""
        {"xp_flags": ["problem_solved"]}
        """), turn: 1, ledger: ledger, store: store, randomiser: &dice)

        #expect(applied.levelsGained == 1)
        let levelled = try await store.character()
        #expect(levelled.level == 2)
        #expect(levelled.hp == levelled.hpMax)
    }

    @Test("Currency is clamped, and cannot go negative")
    func currencyIsBounded() async throws {
        let scratch = Scratch()
        let store = try await fixture(scratch)
        let character = try await store.character()
        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [10])

        var dice = Dice(seed: 1)
        let applied = try await DeltaApplier().apply(try decode("""
        {"currency_change": 99999}
        """), turn: 1, ledger: ledger, store: store, randomiser: &dice)

        #expect(applied.warnings.contains { $0.contains("clamped") })
        #expect(try await store.character().currency == 700)
    }

    @Test("Conditions are merged, lowercased and capped")
    func conditionsAreNormalised() async throws {
        let scratch = Scratch()
        let store = try await fixture(scratch)

        var character = try await store.character()
        character.conditions = ["wounded"]
        try await store.save(character)

        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [10])
        var dice = Dice(seed: 1)

        _ = try await DeltaApplier().apply(try decode("""
        {"conditions": {"add": ["Hunted", "SOAKED", "hunted"], "remove": ["wounded"]}}
        """), turn: 1, ledger: ledger, store: store, randomiser: &dice)

        #expect(try await store.character().conditions == ["hunted", "soaked"])
    }

    @Test("Presence replaces rather than accumulating")
    func presenceIsExclusive() async throws {
        let scratch = Scratch()
        let store = try await fixture(scratch)
        let character = try await store.character()
        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [10])

        var dice = Dice(seed: 1)
        let applier = DeltaApplier()

        _ = try await applier.apply(try decode("""
        {"entities": [{"op": "upsert", "kind": "npc", "id": "npc_kestrel", "name": "Kestrel"}],
         "relations": [{"subject": "npc_kestrel", "verb": "is at", "object": "loc_cellar"}]}
        """), turn: 1, ledger: ledger, store: store, randomiser: &dice)

        _ = try await applier.apply(try decode("""
        {"relations": [{"subject": "npc_kestrel", "verb": "is at", "object": "loc_street"}]}
        """), turn: 2, ledger: ledger, store: store, randomiser: &dice)

        #expect(try await store.entitiesPresent(at: "loc_cellar").isEmpty)
        #expect(try await store.entitiesPresent(at: "loc_street").count == 1)
    }
}

@Suite("Death")
struct DeathTests {

    @Test("Dying costs money and experience, but never a level")
    func deathCannotDemote() async throws {
        var character = Character()
        character.stats = Stats(might: 4, wits: 5, charm: 5, guile: 5)
        character.level = 3
        character.xp = 910          // Level 3's floor is 900.
        character.currency = 200
        character.hp = 0
        character.hpMax = 44

        var dice = Dice(seed: 5)
        let toll = Progression.die(&character, inventory: [], rules: .init(), randomiser: &dice)

        #expect(toll.currencyLost == 50)
        #expect(character.currency == 150)
        // 10% of 910 is 91, which would drop below the floor of 900. Only 10 is
        // actually taken: you can be set back, never demoted.
        #expect(toll.xpLost == 10)
        #expect(character.xp == 900)
        #expect(character.level == 3)
    }

    @Test("You wake at half health with your conditions cleared")
    func deathHealsAndClears() async throws {
        var character = Character()
        character.stats = Stats(might: 5, wits: 5, charm: 5, guile: 5)
        character.level = 2
        character.hp = 0
        character.conditions = ["wounded", "hunted"]

        var dice = Dice(seed: 5)
        _ = Progression.die(&character, inventory: [], rules: .init(), randomiser: &dice)

        #expect(character.conditions.isEmpty)
        #expect(character.hpMax == 39)      // 20 + 3×5 + 2×2
        #expect(character.hp == 19)
        #expect(character.deaths == 1)
    }

    @Test("A quest item is never the thing you drop")
    func questItemsSurviveDeath() async throws {
        var character = Character()
        character.hp = 0

        let inventory = [
            InventoryItem(item: "the forged ledger", isQuestItem: true),
            InventoryItem(item: "apple"),
        ]

        // Whatever the dice say, the story-critical item cannot be the loss —
        // stranding a campaign is not a consequence worth having.
        for seed in UInt64(1)...50 {
            var dice = Dice(seed: seed)
            var subject = character
            let toll = Progression.die(&subject, inventory: inventory, rules: .init(), randomiser: &dice)
            #expect(toll.itemDropped == "apple")
        }
    }

    @Test("Carrying nothing droppable is not a crash")
    func noDroppableItemsIsSafe() async throws {
        var character = Character()
        character.hp = 0

        var dice = Dice(seed: 3)
        let toll = Progression.die(
            &character,
            inventory: [InventoryItem(item: "the forged ledger", isQuestItem: true)],
            rules: .init(),
            randomiser: &dice
        )
        #expect(toll.itemDropped == nil)
    }

    @Test("Dying in play empties the stack and records the event")
    func deathRunsThroughTheApplier() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "death", dataRoot: scratch.dataRoot)

        var character = try await store.character()
        character.stats = Stats(might: 1, wits: 1, charm: 1, guile: 1)
        character.hp = 4
        character.hpMax = 40
        character.currency = 100
        try await store.save(character)

        var brute = Entity(id: "npc_brute", kind: .npc, name: "Rustwater Bravo")
        brute.attributes = ["threat": "3", "hp": "22"]
        try await store.upsert(brute, turn: 0)

        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [brute], deck: [1])
        var dice = Dice(seed: 9)

        let applied = try await DeltaApplier().apply(try decode("""
        {"check": {"slot": 1, "stat": "might", "tier": "extreme", "target": "npc_brute", "intent": "attack"}}
        """), turn: 1, ledger: ledger, store: store, randomiser: &dice)

        #expect(applied.died)
        #expect(applied.toll?.currencyLost == 25)

        let survivor = try await store.character()
        #expect(survivor.hp > 0)
        #expect(survivor.deaths == 1)
    }
}

@Suite("Presence")
struct PresenceTests {

    private func stage() async throws -> (CampaignStore, OutcomeLedger, DataRoot) {
        let dataRoot = DataRoot(url: URL(fileURLWithPath: NSTemporaryDirectory())
            .appendingPathComponent("infinite-presence-\(UUID().uuidString)", isDirectory: true))
        let store = try await CampaignStore.open(slug: "scene", dataRoot: dataRoot)

        var character = try await store.character()
        character.locationID = "loc_tavern"
        try await store.save(character)
        try await store.upsert(Entity(id: "loc_tavern", kind: .place, name: "The tavern"), turn: 0)

        return (store, OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [10]), dataRoot)
    }

    @Test("Someone declared present joins the scene")
    func presentEntitiesArePlaced() async throws {
        let (store, ledger, dataRoot) = try await stage()
        defer { try? FileManager.default.removeItem(at: dataRoot.url) }

        var dice = Dice(seed: 1)
        _ = try await DeltaApplier().apply(try decode("""
        {"entities": [{"op": "upsert", "kind": "npc", "id": "npc_oona", "name": "Oona Skeat",
                       "summary": "Tapster", "present": true}]}
        """), turn: 1, ledger: ledger, store: store, randomiser: &dice)

        let here = try await store.entitiesPresent(at: "loc_tavern")
        #expect(here.map(\.name) == ["Oona Skeat"])
    }

    @Test("Someone merely mentioned stays out of the room")
    func mentionedEntitiesAreNotPlaced() async throws {
        let (store, ledger, dataRoot) = try await stage()
        defer { try? FileManager.default.removeItem(at: dataRoot.url) }

        var dice = Dice(seed: 1)
        // "Halvard Mire sent me" — he is named, he is not here. Placing him would
        // have the game master narrating him as present next turn, contradicting
        // the scene it just wrote.
        _ = try await DeltaApplier().apply(try decode("""
        {"entities": [{"op": "upsert", "kind": "npc", "id": "npc_halvard", "name": "Halvard Mire",
                       "summary": "Sent the messenger"}]}
        """), turn: 1, ledger: ledger, store: store, randomiser: &dice)

        #expect(try await store.entitiesPresent(at: "loc_tavern").isEmpty)
        // ...but he is on file, and findable.
        #expect(try await store.entity(named: "Halvard Mire", kind: .npc) != nil)
    }

    @Test("Leaving the scene removes someone from it")
    func departingEntitiesAreRemoved() async throws {
        let (store, ledger, dataRoot) = try await stage()
        defer { try? FileManager.default.removeItem(at: dataRoot.url) }

        var dice = Dice(seed: 1)
        let applier = DeltaApplier()

        _ = try await applier.apply(try decode("""
        {"entities": [{"op": "upsert", "kind": "npc", "id": "npc_oona", "name": "Oona Skeat", "present": true}]}
        """), turn: 1, ledger: ledger, store: store, randomiser: &dice)

        _ = try await applier.apply(try decode("""
        {"entities": [{"op": "upsert", "kind": "npc", "id": "npc_oona", "name": "Oona Skeat", "present": false}]}
        """), turn: 2, ledger: ledger, store: store, randomiser: &dice)

        #expect(try await store.entitiesPresent(at: "loc_tavern").isEmpty)
    }

    @Test("Leaving the scene works on an id alone, which is how it is actually written")
    func departingByIDAlone() async throws {
        let (store, ledger, dataRoot) = try await stage()
        defer { try? FileManager.default.removeItem(at: dataRoot.url) }

        var dice = Dice(seed: 1)
        let applier = DeltaApplier()

        _ = try await applier.apply(try decode("""
        {"entities": [{"op": "upsert", "kind": "npc", "id": "npc_oona", "name": "Oona Skeat", "present": true}]}
        """), turn: 1, ledger: ledger, store: store, randomiser: &dice)

        // The test above supplies the name on the way out, and so the name was
        // required to do anything at all for as long as nobody checked. A real
        // game master does not repeat it: shutting a gate on a patrol it had
        // already introduced, it wrote exactly this, and the whole update was
        // dropped for missing the one field an update does not need.
        let applied = try await applier.apply(try decode("""
        {"entities": [{"op": "upsert", "kind": "npc", "id": "npc_oona", "present": false}]}
        """), turn: 2, ledger: ledger, store: store, randomiser: &dice)

        #expect(try await store.entitiesPresent(at: "loc_tavern").isEmpty)
        #expect(applied.warnings.isEmpty)
        // Resolved, not recreated: still one Oona, and still the same row.
        #expect(try await store.entity(id: "npc_oona")?.name == "Oona Skeat")
    }

    @Test("An id nobody has heard of cannot be updated into existence")
    func unknownIDWithNoNameIsRefused() async throws {
        let (store, ledger, dataRoot) = try await stage()
        defer { try? FileManager.default.removeItem(at: dataRoot.url) }

        var dice = Dice(seed: 1)

        // Nothing to call it and nothing on file to look up, so there is no row to
        // update and no name to create one under. Saying so is the whole of the
        // fix: the warning has to name which of the two was missing, or it sends
        // the next reader to look at the game master instead of the delta.
        let applied = try await DeltaApplier().apply(try decode("""
        {"entities": [{"op": "upsert", "kind": "npc", "id": "npc_nobody", "present": true}]}
        """), turn: 1, ledger: ledger, store: store, randomiser: &dice)

        #expect(try await store.entity(id: "npc_nobody") == nil)
        #expect(applied.warnings.count == 1)
        #expect(applied.warnings.first?.contains("npc_nobody") == true)
    }
}


@Suite("Attack intent")
struct AttackIntentTests {

    @Test("The game master cannot set an entity's health, and is told so")
    func healthIsTheServersAlone() async throws {
        let dataRoot = DataRoot(url: URL(fileURLWithPath: NSTemporaryDirectory())
            .appendingPathComponent("infinite-hp-\(UUID().uuidString)", isDirectory: true))
        defer { try? FileManager.default.removeItem(at: dataRoot.url) }

        let store = try await CampaignStore.open(slug: "malm", dataRoot: dataRoot)
        var character = try await store.character()
        character.stats = Stats(might: 7, wits: 5, charm: 5, guile: 5)
        character.locationID = "loc_ditch"
        try await store.save(character)
        try await store.upsert(Entity(id: "loc_ditch", kind: .place, name: "The ditch"), turn: 0)

        var ned = Entity(id: "npc_ned", kind: .npc, name: "Beadle Ned")
        ned.attributes = ["threat": "1", "hp": "8"]
        try await store.upsert(ned, turn: 1)

        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [ned], deck: [10])
        var dice = Dice(seed: 3)

        // Turn 26 of a real campaign, in miniature. The server had beaten Ned down
        // to 8; an ordinary upsert wrote him back up to 14 and healed him mid-fight,
        // and nothing warned, because merging what the delta proposed was exactly
        // what the applier did.
        let applied = try await DeltaApplier().apply(try decode("""
        {"entities": [{"op": "upsert", "kind": "npc", "id": "npc_ned", "name": "Beadle Ned",
                       "attributes": {"threat": "1", "hp": "14", "mood": "furious"}}]}
        """), turn: 26, ledger: ledger, store: store, randomiser: &dice)

        let after = try await store.entity(id: "npc_ned")
        #expect(after?.hp == 8, "health is the server's to compute, and it was overwritten")
        // Everything else the game master said about him is still characterisation
        // and still applies. Only the one number is taken away.
        #expect(after?.attributes["mood"] == "furious")
        #expect(after?.threat == 1)

        // Silent is the half that made it a bug rather than a quirk.
        #expect(applied.warnings.count == 1)
        #expect(applied.warnings.first?.contains("Beadle Ned") == true)
        #expect(applied.warnings.first?.contains("14") == true)
    }

    @Test("A hostile the game master invents still gets health, derived from its threat")
    func newHostilesGetHealthFromThreat() async throws {
        let dataRoot = DataRoot(url: URL(fileURLWithPath: NSTemporaryDirectory())
            .appendingPathComponent("infinite-hp2-\(UUID().uuidString)", isDirectory: true))
        defer { try? FileManager.default.removeItem(at: dataRoot.url) }

        let store = try await CampaignStore.open(slug: "malm", dataRoot: dataRoot)
        var character = try await store.character()
        character.stats = Stats(might: 7, wits: 5, charm: 5, guile: 5)
        character.locationID = "loc_ditch"
        try await store.save(character)
        try await store.upsert(Entity(id: "loc_ditch", kind: .place, name: "The ditch"), turn: 0)

        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [18])
        var dice = Dice(seed: 3)

        // Taking `hp` away must not leave a new hostile with none. Threat is the
        // dial the game master has, and `10 + threat * 6` is what the ledger has
        // always derived from it — so a threat-3 knight starts at 28 and takes a
        // heavy blow down to 14.
        _ = try await DeltaApplier().apply(try decode("""
        {"entities": [{"op": "upsert", "kind": "npc", "id": "npc_guy", "name": "Sir Guy",
                       "present": true, "attributes": {"threat": "3", "hp": "200"}}],
         "check": {"slot": 1, "stat": "might", "tier": "easy", "intent": "attack",
                   "target": "npc_guy", "what": "striking Sir Guy"}}
        """), turn: 1, ledger: ledger, store: store, randomiser: &dice)

        let guy = try await store.entity(id: "npc_guy")
        #expect(guy?.threat == 3)
        // 10 + 3*6 = 28, not the 200 the game master asked for.
        #expect(guy?.hp != nil && guy!.hp! < 28)
    }

    @Test("Naming somebody in a skill check does not hurt them")
    func skillChecksDoNoDamage() async throws {
        let dataRoot = DataRoot(url: URL(fileURLWithPath: NSTemporaryDirectory())
            .appendingPathComponent("infinite-intent-\(UUID().uuidString)", isDirectory: true))
        defer { try? FileManager.default.removeItem(at: dataRoot.url) }

        let store = try await CampaignStore.open(slug: "intent", dataRoot: dataRoot)
        var character = try await store.character()
        character.stats = Stats(might: 4, wits: 7, charm: 6, guile: 8)
        character.hp = 34
        character.hpMax = 34
        try await store.save(character)

        var tobin = Entity(id: "npc_tobin", kind: .npc, name: "Tobin Ash")
        tobin.attributes = ["threat": "1", "hp": "7"]
        try await store.upsert(tobin, turn: 0)

        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [tobin], deck: [7])
        var dice = Dice(seed: 1)

        // Found in play, not in review: the game master used `target` to mean
        // "who this check is about", and shadowing a man through fog took five HP
        // off him. Intent has to be declared, never inferred from threat.
        let applied = try await DeltaApplier().apply(try decode("""
        {"check": {"slot": 1, "stat": "guile", "tier": "standard",
                   "what": "following Tobin Ash through the fog", "target": "npc_tobin"}}
        """), turn: 1, ledger: ledger, store: store, randomiser: &dice)

        #expect(applied.check?.succeeded == true)
        #expect(applied.damageDealt == 0)
        #expect(applied.damageTaken == 0)
        #expect(try await store.entity(id: "npc_tobin")?.hp == 7)
    }

    @Test("An attack with nobody named is refused and said out loud")
    func attackWithoutTargetWarns() async throws {
        let dataRoot = DataRoot(url: URL(fileURLWithPath: NSTemporaryDirectory())
            .appendingPathComponent("infinite-intent-\(UUID().uuidString)", isDirectory: true))
        defer { try? FileManager.default.removeItem(at: dataRoot.url) }

        let store = try await CampaignStore.open(slug: "intent", dataRoot: dataRoot)
        let character = try await store.character()
        let ledger = OutcomeLedger(character: character, difficulty: .standard, hostiles: [], deck: [12])

        var dice = Dice(seed: 1)
        let applied = try await DeltaApplier().apply(try decode("""
        {"check": {"slot": 1, "stat": "might", "tier": "easy", "intent": "attack"}}
        """), turn: 1, ledger: ledger, store: store, randomiser: &dice)

        #expect(applied.damageDealt == 0)
        #expect(applied.warnings.contains { $0.contains("no target") })
    }
}

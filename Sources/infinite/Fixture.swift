import AdventureCore
import Foundation

/// A hand-written campaign, ready to play in one command.
///
/// Phase 3 replaces this with the real creation wizard. Until then it is what
/// makes the turn engine testable against the live `agy` binary in minutes rather
/// than after a whole creation flow exists — which is the reason PRD.md §10 puts
/// the engine before the wizard.
enum Fixture {

    static func build(slug: String, dataRoot: DataRoot) async throws -> CampaignStore {
        let store = try await CampaignStore.open(slug: slug, dataRoot: dataRoot)

        var campaign = try await store.campaign()
        campaign.title = "Ravensmoor"
        campaign.genre = "gaslamp fantasy"
        campaign.scale = .city
        campaign.difficulty = .standard
        campaign.currencyName = "marks"
        campaign.tone = Tone(humour: 4, grit: 6, darkness: 6, weirdness: 7, power: 3, combat: 4)
        campaign.wishes = "There should be a heist. Everyone is tired."
        campaign.stage = .playing
        try await store.save(campaign)

        var bible = Bible()
        bible.premise = """
            Ravensmoor is a canal city built on the bones of something older, kept \
            alight by whale-oil and older arrangements nobody writes down.
            """
        bible.digest = """
            Ravensmoor: a tired canal city of whale-oil lamps, black water and older \
            arrangements. Three powers matter — the Ivory Hand, who own the debt; the \
            Lamplighters' Guild, who own the dark; and the Assizes, who own the paper. \
            Magic exists, is illegal, and smells of burnt sugar. Nobody here is well \
            rested and nobody here is entirely honest.
            """
        bible.rulesOfTheWorld = """
            Small magic works and is a hanging offence. No gods answer. The canals \
            connect everything and drown roughly one person a week.
            """
        bible.regions = [
            .init(name: "The Levee", feel: "wet brick, lamp smoke, moored barges",
                  tension: "the Ivory Hand and the Guild both claim the moorings"),
            .init(name: "Assize Hill", feel: "clean stone and expensive silence",
                  tension: "the paper says one thing, the ledgers another"),
            .init(name: "Undermoor", feel: "flooded streets nobody admits are streets",
                  tension: "something down there is organised"),
        ]
        bible.factions = [
            .init(name: "The Ivory Hand", wants: "every debt in the city on one ledger",
                  hates: "the Lamplighters' Guild"),
            .init(name: "The Lamplighters' Guild", wants: "to keep the dark where they put it",
                  hates: "anyone who owns a private lamp"),
            .init(name: "The Assizes", wants: "the appearance of order", hates: "surprises"),
        ]
        bible.lore = [
            "The flood of '81 was opened deliberately, and three families know whose hand was on the sluice.",
            "The Ivory Hand's ledger is real, physical, and has been stolen twice.",
        ]
        // Present because a real world always has them — `character_options` is
        // generated per world and creation offers nothing else. The fixture went
        // without for four phases and nothing noticed until a world exported
        // from it imported into a character wizard with an empty screen.
        bible.characterOptions.origins = [
            "canal-born", "Assize Hill money", "off the barges", "came up from Undermoor",
        ]
        bible.characterOptions.professions = [
            "debt collector turned thief", "lamplighter", "clerk of the Assizes",
            "bargeman", "fence",
        ]
        bible.characterOptions.backgrounds = [
            "worked for the Ivory Hand for nine years before the ledger went missing",
            "lit the Levee lamps until the night one would not go out",
            "signed something on Assize Hill without reading it",
        ]
        bible.namingStyle.people = ["Kestrel", "Halvard Mire", "Oona Skeat", "Tobin Ash"]
        bible.namingStyle.places = ["The Drowned Chandler", "Sixpenny Stair", "The Ivory Hand's counting house"]
        bible.statLabels = ["might": "Might", "wits": "Wits", "charm": "Charm", "guile": "Guile"]
        bible.hooks = ["A debt called in early", "A lamp that will not go out", "A body in the Levee"]
        try await store.save(bible)

        var character = try await store.character()
        character.name = "Wren Sable"
        character.origin = "canal-born"
        character.profession = "debt collector turned thief"
        character.background = "worked for the Ivory Hand for nine years before the ledger went missing"
        character.appearance = "narrow, soot-cuffed, walks like someone counting exits"
        character.motivation = "to buy back a name the Hand still owns"
        character.backstory = """
            Wren collected for the Ivory Hand until the night the ledger walked. They were \
            not blamed, which was worse than being blamed.
            """
        character.stats = Stats(might: 4, wits: 7, charm: 6, guile: 8)
        character.level = 1
        character.xp = 0
        character.currency = 40
        character.hp = Progression.hpMax(might: 4, level: 1, rules: .init())
        character.hpMax = character.hp
        character.locationID = "loc_drowned_chandler"
        try await store.save(character)

        var tavern = Entity(id: "loc_drowned_chandler", kind: .place, name: "The Drowned Chandler")
        tavern.summary = "A low tavern on the Levee, half a storey below the waterline, lit badly on purpose."
        tavern.importance = 3
        try await store.upsert(tavern, turn: 0)

        var hand = Entity(id: "fac_ivory_hand", kind: .faction, name: "The Ivory Hand")
        hand.summary = "Moneylenders who own most of the city's debt, and its ledger."
        hand.importance = 3
        try await store.upsert(hand, turn: 0)

        try await store.addFact("Still owns the paper on Wren Sable's name", to: "fac_ivory_hand", turn: 0)

        try await store.addItem(InventoryItem(item: "brass picks", quantity: 1, acquiredTurn: 0))
        try await store.addItem(InventoryItem(item: "a debtor's ledger stub", isQuestItem: true, acquiredTurn: 0))
        try await store.addItem(InventoryItem(item: "oil lamp", acquiredTurn: 0))

        return store
    }
}

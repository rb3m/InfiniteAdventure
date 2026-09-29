import Foundation

/// The four stats, 1-10.
///
/// The keys never change; only their *labels* do, and those come from the world
/// bible. That separation is the whole trick — code reasons about `might`, the
/// player reads "Muscle" in a 1920s campaign, and the mapping lives in one place.
public struct Stats: Codable, Sendable, Equatable {
    public var might: Int
    public var wits: Int
    public var charm: Int
    public var guile: Int

    public init(might: Int = 1, wits: Int = 1, charm: Int = 1, guile: Int = 1) {
        self.might = might
        self.wits = wits
        self.charm = charm
        self.guile = guile
    }

    public subscript(key: Stat) -> Int {
        get {
            switch key {
            case .might: return might
            case .wits: return wits
            case .charm: return charm
            case .guile: return guile
            }
        }
        set {
            switch key {
            case .might: might = newValue
            case .wits: wits = newValue
            case .charm: charm = newValue
            case .guile: guile = newValue
            }
        }
    }

    public var total: Int { might + wits + charm + guile }
}

public enum Stat: String, Codable, Sendable, CaseIterable {
    case might, wits, charm, guile

    /// The default labels, used until a bible overrides them.
    public var defaultLabel: String { rawValue.capitalized }

    /// What this stat is for, stated to the game master so it picks the right one.
    public var governs: String {
        switch self {
        case .might: return "force, endurance, taking a hit"
        case .wits: return "knowledge, perception, technical skill, planning"
        case .charm: return "persuasion, lying well, being liked, commanding"
        case .guile: return "stealth, speed, sleight of hand, precision"
        }
    }
}

/// How hard a check is. The DC each tier means comes from `DifficultyLadder`,
/// which the campaign's difficulty setting shifts.
public enum Tier: String, Codable, Sendable, CaseIterable {
    case trivial, easy, standard, hard, extreme
}

/// The tone dial, 0-10 each. Numeric on purpose: a number can be quoted back
/// identically on turn 200 as on turn 5, which is what actually stops drift.
/// A prose instruction ("make it funny") cannot be re-asserted with the same
/// precision, and drifts as the model paraphrases it.
public struct Tone: Codable, Sendable, Equatable {
    public var humour: Int = 5
    public var grit: Int = 5
    public var darkness: Int = 5
    public var weirdness: Int = 5
    /// How much magic or advanced technology this world runs on.
    public var power: Int = 5
    /// How often trouble turns violent.
    public var combat: Int = 5

    public init() {}

    public init(humour: Int, grit: Int, darkness: Int, weirdness: Int, power: Int, combat: Int) {
        self.humour = humour
        self.grit = grit
        self.darkness = darkness
        self.weirdness = weirdness
        self.power = power
        self.combat = combat
    }
}

public enum Difficulty: String, Codable, Sendable, CaseIterable {
    case forgiving, standard, harsh
}

public enum Scale: String, Codable, Sendable, CaseIterable {
    case city, region, continent, planet, system, galaxy
}

/// Where a campaign is in the flow. Persisted, so an interrupted creation is
/// resumable rather than lost — the wizard is several screens and a browser
/// closes.
public enum Stage: String, Codable, Sendable {
    case world, character, opening, playing
}

public struct Campaign: Codable, Sendable, Equatable {
    public var slug: String
    public var title: String = ""
    public var genre: String = ""
    public var scale: Scale = .region
    public var difficulty: Difficulty = .standard
    public var currencyName: String = "coins"
    public var tone: Tone = Tone()
    public var wishes: String = ""
    /// Which game this is. Fixed for the campaign's life — see `GameMode`.
    public var mode: GameMode = .standard
    /// Meaningful only when `mode.teachesLanguage`. The one field on this row the
    /// player is expected to change mid-campaign, which is the whole point of it.
    public var jlptLevel: JapaneseLevel = .n5
    public var stage: Stage = .world
    public var turn: Int = 0
    public var chapter: Int = 1
    public var createdAt: Date = Date()
    public var playedAt: Date = Date()

    public init(slug: String) {
        self.slug = slug
    }
}

public struct Character: Codable, Sendable, Equatable {
    public var name: String = ""
    public var origin: String = ""
    public var profession: String = ""
    public var background: String = ""
    public var appearance: String = ""
    public var motivation: String = ""
    public var backstory: String = ""
    public var stats: Stats = Stats()
    public var hp: Int = 20
    public var hpMax: Int = 20
    public var level: Int = 1
    public var xp: Int = 0
    public var currency: Int = 0
    public var locationID: String = ""
    public var conditions: [String] = []
    public var deaths: Int = 0

    public init() {}

    public var isDead: Bool { hp <= 0 }
}

public enum EntityKind: String, Codable, Sendable, CaseIterable {
    case npc, place, faction, item, creature, organisation
}

public struct Entity: Codable, Sendable, Equatable {
    public var id: String
    public var kind: EntityKind
    public var name: String
    public var summary: String = ""
    /// active | dead | destroyed | departed | unknown
    public var status: String = "active"
    /// 1 named once, 2 recurring, 3 always in scope.
    public var importance: Int = 1
    /// Free-form per-kind detail: a creature's `threat`, a place's `region`.
    /// Deliberately schemaless — the game master invents kinds of detail no
    /// column could anticipate, and forcing them into columns would mean either
    /// losing them or migrating the schema mid-campaign.
    public var attributes: [String: String] = [:]
    public var firstSeenTurn: Int = 0
    public var lastSeenTurn: Int = 0

    public init(id: String, kind: EntityKind, name: String) {
        self.id = id
        self.kind = kind
        self.name = name
    }

    public var threat: Int { Int(attributes["threat"] ?? "") ?? 1 }
    public var hp: Int? { attributes["hp"].flatMap(Int.init) }
}

public struct EntityFact: Codable, Sendable, Equatable {
    public var id: Int
    public var entityID: String
    public var fact: String
    public var turn: Int

    public init(id: Int = 0, entityID: String, fact: String, turn: Int) {
        self.id = id
        self.entityID = entityID
        self.fact = fact
        self.turn = turn
    }
}

public struct Relation: Codable, Sendable, Equatable {
    public var subjectID: String
    public var verb: String
    public var objectID: String
    public var turn: Int = 0
    public var active: Bool = true

    public init(subjectID: String, verb: String, objectID: String, turn: Int = 0, active: Bool = true) {
        self.subjectID = subjectID
        self.verb = verb
        self.objectID = objectID
        self.turn = turn
        self.active = active
    }
}

public enum QuestState: String, Codable, Sendable {
    case open, done, failed, abandoned
}

public struct Quest: Codable, Sendable, Equatable {
    public var id: String
    public var title: String
    public var giverID: String = ""
    public var state: QuestState = .open
    public var tier: Int = 1
    public var notes: String = ""
    public var openedTurn: Int = 0
    public var closedTurn: Int = 0

    public init(id: String, title: String) {
        self.id = id
        self.title = title
    }
}

public struct InventoryItem: Codable, Sendable, Equatable {
    public var item: String
    public var quantity: Int = 1
    public var isQuestItem: Bool = false
    public var notes: String = ""
    public var acquiredTurn: Int = 0

    public init(item: String, quantity: Int = 1, isQuestItem: Bool = false, notes: String = "", acquiredTurn: Int = 0) {
        self.item = item
        self.quantity = quantity
        self.isQuestItem = isQuestItem
        self.notes = notes
        self.acquiredTurn = acquiredTurn
    }
}

public struct Turn: Codable, Sendable, Equatable {
    public var n: Int
    public var playerInput: String = ""
    public var narration: String = ""
    public var summary: String = ""
    public var deltaJSON: String = ""
    public var briefingFile: String = ""
    public var status: String = "ok"
    public var warnings: [String] = []
    public var chapter: Int = 1
    public var elapsedMilliseconds: Int = 0
    public var createdAt: Date = Date()
    /// What was wrong — or right — with the Japanese the player wrote this turn.
    ///
    /// Empty in every mode but MugenMonogatari, and empty there too on a turn the
    /// player got right in a way the game master had nothing to add to. It lives on
    /// the turn rather than in a table of its own because a correction is *about*
    /// one particular turn's input and has no meaning apart from it — the mirror of
    /// the argument that gave asides their own table, read the other way.
    ///
    /// Deliberately outside `search`, like the glossary and the asides: a sentence
    /// about the player's grammar is not a sentence about the world, and the FTS
    /// index means "established earlier here; stay consistent with it".
    public var corrections: [Delta.Language.Correction] = []

    public init(n: Int) {
        self.n = n
    }
}

/// One word this campaign has taught, and how often the player has met it.
///
/// Held once per `(written, reading)` pair rather than once per appearance, because
/// 開く is ひらく and あく and they are two words to learn, while 門 met on turn 4 and
/// again on turn 40 is one word met twice.
///
/// `timesSeen`, `firstTurn` and `lastTurn` are what make this a record of study
/// rather than a list of things a model once said. `lastTurn` is also how the panel
/// knows which words belong to the turn just played — see `CampaignStore.vocabulary`.
public struct GlossaryWord: Codable, Sendable, Equatable {
    public var written: String
    public var reading: String = ""
    public var meaning: String = ""
    /// Whether this is the language or something the world made up. The one field a
    /// study aid must not get wrong; see `PRD-MugenMonogatari.md` §6.4.
    public var kind: Delta.WordKind = .real
    /// The level the game master judged it at. A claim, not a fact, and stored as
    /// the string it arrived as so a level this build does not know is not lost.
    public var level: String = ""
    public var partOfSpeech: String = ""
    public var timesSeen: Int = 1
    public var firstTurn: Int = 0
    public var lastTurn: Int = 0

    public init(written: String) {
        self.written = written
    }
}

/// One resolved check, with everything needed to recompute it from scratch.
public struct CheckRecord: Codable, Sendable, Equatable {
    public var turn: Int
    public var slot: Int
    public var stat: Stat
    public var tier: Tier
    public var what: String
    public var roll: Int
    public var modifier: Int
    public var dc: Int
    public var margin: Int
    public var succeeded: Bool

    public init(
        turn: Int, slot: Int, stat: Stat, tier: Tier, what: String,
        roll: Int, modifier: Int, dc: Int, margin: Int, succeeded: Bool
    ) {
        self.turn = turn
        self.slot = slot
        self.stat = stat
        self.tier = tier
        self.what = what
        self.roll = roll
        self.modifier = modifier
        self.dc = dc
        self.margin = margin
        self.succeeded = succeeded
    }
}

public struct WorldEvent: Codable, Sendable, Equatable {
    public var turn: Int
    public var kind: String
    public var description: String
    public var locationID: String = ""
    public var participants: [String] = []

    public init(turn: Int, kind: String, description: String, locationID: String = "", participants: [String] = []) {
        self.turn = turn
        self.kind = kind
        self.description = description
        self.locationID = locationID
        self.participants = participants
    }
}

public struct Recap: Codable, Sendable, Equatable {
    public var kind: String
    public var fromTurn: Int
    public var toTurn: Int
    public var text: String

    public init(kind: String, fromTurn: Int, toTurn: Int, text: String) {
        self.kind = kind
        self.fromTurn = fromTurn
        self.toTurn = toTurn
        self.text = text
    }
}

/// A rewind point: one turn's worth of the world, on disk beside the campaign.
///
/// `kind` is what retention reads. A `turn` snapshot is disposable — the ladder
/// in `PRD.md` §8.1 thins them out as the game moves on — whereas a `chapter`
/// snapshot is kept forever, because a chapter is the coarsest thing a player
/// would ever ask to go back to and there are only ever a handful of them.
public struct Snapshot: Codable, Sendable, Equatable {
    public var id: Int
    /// The turn this is the world *before*. Restoring it takes that turn back.
    public var turn: Int
    /// Relative to the campaign directory, as `briefingFile` is.
    public var file: String
    public var kind: String
    public var createdAt: Date

    public init(id: Int = 0, turn: Int, file: String, kind: String = "turn", createdAt: Date = Date()) {
        self.id = id
        self.turn = turn
        self.file = file
        self.kind = kind
        self.createdAt = createdAt
    }
}

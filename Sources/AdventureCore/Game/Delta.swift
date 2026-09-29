import Foundation

/// What the game master says changed this turn.
///
/// **Proposed, never trusted.** Every number here is re-derived by the server from
/// the Outcome Ledger before anything is written; the delta's job is to say what
/// the GM *meant*, not to be believed about what it costs. See `DeltaApplier`.
///
/// Decoding is deliberately forgiving. Every field is optional and every unknown
/// key is ignored, because a turn that produced good prose and a slightly wrong
/// JSON block should lose the block, not the scene.
public struct Delta: Codable, Sendable, Equatable {
    public var check: Check?
    public var narrationSummary: String?
    public var location: Location?
    public var entities: [EntityDelta]?
    public var relations: [RelationDelta]?
    public var inventory: [InventoryDelta]?
    public var quests: [QuestDelta]?
    public var conditions: Conditions?
    public var xpFlags: [String]?
    public var hostiles: [HostileDelta]?
    public var suggestedActions: [String]?
    public var sceneTags: [String]?
    /// The teaching half of a turn. Present only in a MugenMonogatari campaign,
    /// and its absence there is a turn to flag rather than a turn to lose.
    public var language: Language?
    /// Currency the scene says changed hands. Clamped by the applier — a GM that
    /// hands out a fortune every turn should not be able to.
    public var currencyChange: Int?

    public struct Check: Codable, Sendable, Equatable {
        public var slot: Int?
        public var stat: Stat?
        public var tier: Tier?
        public var what: String?
        /// Who or what the check concerns. Not necessarily an opponent — a check
        /// to shadow somebody through fog is *about* them without being against
        /// them.
        public var target: String?
        /// `"attack"` means blows are being exchanged and the server should work
        /// out the damage. Anything else, including absent, means it is a skill
        /// check whose consequences are the game master's to narrate.
        ///
        /// Explicit because the alternative — inferring combat from a target that
        /// happens to have a threat rating — read "follow him at a distance" as an
        /// assault and quietly took five HP off a man the player was tailing.
        public var intent: String?

        /// The stat exactly as the game master wrote it, kept **only** when it did
        /// not decode into a `Stat`.
        ///
        /// This exists because the failure it records was invisible for eighteen
        /// real turns. The ledger labels its rows with the bible's renamed stats,
        /// so a noir game master read `Sinew` and wrote `"stat": "sinew"` — which
        /// is not a `Stat`, so the whole check decoded to nil, and a check that
        /// could not be read looked exactly like a turn that needed no check at
        /// all. `DeltaApplier` can only warn about the difference if something
        /// carries the unreadable word this far.
        ///
        /// Not in `CodingKeys`, so it is never written back out: it is a note
        /// about a decode, not part of the contract.
        public var unreadableStat: String?

        private enum CodingKeys: String, CodingKey {
            case slot, stat, tier, what, target, intent
        }

        public init() {}

        /// Decoded field by field for the same reason `Delta` is — and here the
        /// reason is sharper. `stat` and `tier` are enums, and the synthesised
        /// decoder throws the *whole* check away when either one is a word it does
        /// not know, taking the tier, the target and the intent with it.
        public init(from decoder: Decoder) throws {
            let container = try decoder.container(keyedBy: CodingKeys.self)

            func value<T: Decodable>(_ key: CodingKeys) -> T? {
                try? container.decodeIfPresent(T.self, forKey: key)
            }

            slot = value(.slot)
            stat = value(.stat)
            tier = value(.tier)
            what = value(.what)
            target = value(.target)
            intent = value(.intent)

            if stat == nil, let written: String = value(.stat) {
                unreadableStat = written
            }
        }
    }

    public struct Location: Codable, Sendable, Equatable {
        public var id: String?
        public var name: String?
        public var summary: String?
        public var moved: Bool?
    }

    public struct EntityDelta: Codable, Sendable, Equatable {
        /// upsert | remove. Anything else is ignored.
        public var op: String?
        public var kind: EntityKind?
        public var id: String?
        public var name: String?
        public var summary: String?
        public var status: String?
        public var importance: Int?
        public var attributes: [String: String]?
        public var facts: [String]?
        /// Whether this character is in the scene *right now*.
        ///
        /// Explicit rather than inferred from being mentioned. A scene routinely
        /// names someone who is not there — "Halvard Mire sent me" — and placing
        /// them in the room would have the game master narrating them as present
        /// next turn, contradicting the story it just told. Absent means absent;
        /// only `true` puts someone in the room.
        public var present: Bool?
    }

    public struct RelationDelta: Codable, Sendable, Equatable {
        public var subject: String?
        public var verb: String?
        public var object: String?
        public var active: Bool?
    }

    public struct InventoryDelta: Codable, Sendable, Equatable {
        /// add | remove
        public var op: String?
        public var item: String?
        public var qty: Int?
        public var isQuestItem: Bool?
        public var notes: String?
    }

    public struct QuestDelta: Codable, Sendable, Equatable {
        /// add | update
        public var op: String?
        public var id: String?
        public var title: String?
        public var state: QuestState?
        public var tier: Int?
        public var giver: String?
        public var note: String?
    }

    public struct Conditions: Codable, Sendable, Equatable {
        public var add: [String]?
        public var remove: [String]?
    }

    public struct HostileDelta: Codable, Sendable, Equatable {
        public var id: String?
        public var name: String?
        public var threat: Int?
        public var hp: Int?
    }

    /// The teaching half of a turn, in a MugenMonogatari campaign.
    ///
    /// Absent in every other mode, and absent without complaint: a standard
    /// campaign's game master is never asked for it, so nothing here is missing
    /// when it is not there. See `PRD-MugenMonogatari.md` §6 and §7.
    ///
    /// Held apart from the narration and from the delta because the three are
    /// three different voices — the world's, the referee's, and the teacher's —
    /// and the one-call design (§2) works only if a mix of them is *visible*
    /// rather than subtle. A correction that arrives inside the prose is a bug
    /// this shape makes obvious.
    public struct Language: Codable, Sendable, Equatable {
        /// Words from this turn worth stopping on. 3-8, by level.
        public var vocabulary: [Word]?
        /// What was wrong, or right, with what the player wrote.
        public var corrections: [Correction]?

        public struct Word: Codable, Sendable, Equatable {
            /// As it appears in the scene. **Not** `kanji`: plenty of words have
            /// none, and a field named for the script it usually holds is a field
            /// somebody eventually puts the wrong thing in.
            public var written: String?
            public var reading: String?
            public var meaning: String?
            public var kind: WordKind?
            /// The level the game master judged it at. A claim, not a fact.
            public var level: String?
            public var partOfSpeech: String?

            private enum CodingKeys: String, CodingKey {
                case written, reading, meaning, kind, level, partOfSpeech
            }

            public init() {}

            /// Field by field, so one unrecognised `kind` costs the kind and not
            /// the word. The whole-struct version of this mistake emptied the
            /// `checks` table for eighteen turns; see `Delta.Check`.
            public init(from decoder: Decoder) throws {
                let container = try decoder.container(keyedBy: CodingKeys.self)
                func value<T: Decodable>(_ key: CodingKeys) -> T? {
                    try? container.decodeIfPresent(T.self, forKey: key)
                }
                written = value(.written)
                reading = value(.reading)
                meaning = value(.meaning)
                kind = value(.kind)
                level = value(.level)
                partOfSpeech = value(.partOfSpeech)
            }
        }

        public struct Correction: Codable, Sendable, Equatable {
            /// The player's own words, quoted back. Verbatim, so they can see what
            /// is being talked about.
            public var wrote: String?
            public var shouldBe: String?
            /// *Why*, in terms of what the parts of the sentence are doing — which
            /// is what the Vault's teaching role asks for and what separates a
            /// correction from a diff.
            public var note: String?
            public var severity: Severity?

            private enum CodingKeys: String, CodingKey {
                case wrote, shouldBe, note, severity
            }

            public init() {}

            public init(from decoder: Decoder) throws {
                let container = try decoder.container(keyedBy: CodingKeys.self)
                func value<T: Decodable>(_ key: CodingKeys) -> T? {
                    try? container.decodeIfPresent(T.self, forKey: key)
                }
                wrote = value(.wrote)
                shouldBe = value(.shouldBe)
                note = value(.note)
                severity = value(.severity)
            }
        }
    }

    /// Whether a word is the language, or something this world made up.
    ///
    /// The distinction a study aid must never blur. A fantasy world coins words,
    /// and a glossary that mixes its coinages in with real vocabulary teaches
    /// confident nonsense to a reader who cannot yet tell. Katakana carries the
    /// signal in the prose (`PRD-MugenMonogatari.md` §6.4); this carries it in the
    /// record, because ベッド is katakana too and is a perfectly real word.
    public enum WordKind: String, Codable, Sendable, CaseIterable {
        /// Ordinary Japanese. Worth learning.
        case real
        /// A loanword that is genuinely in the language — ベッド, コーヒー.
        case loanword
        /// This campaign invented it. Worth knowing here and nowhere else.
        case coined
    }

    /// How wrong the player's Japanese was, which is mostly a question about how
    /// loudly to say so.
    ///
    /// `fine` exists so the interface can be quiet. A turn written correctly should
    /// get a small mark and not a lecture, and only the game master can tell the
    /// difference between "unusual but correct" and "wrong".
    /// `spelling` was added after a real game master reached for it unprompted —
    /// もいました for おもいました is not a grammar mistake and calling it one teaches
    /// the wrong lesson about what went wrong.
    public enum Severity: String, Codable, Sendable, CaseIterable {
        case fine, nuance, spelling, grammar, wrong
    }

    public init() {}

    /// Decoded field by field, each one independently.
    ///
    /// The synthesised decoder is all-or-nothing: one bad value anywhere throws,
    /// and the whole delta is lost. That is the wrong trade here — a game master
    /// that writes `"stat": "strength"` (not a stat) alongside a perfectly good
    /// inventory change should lose the check, not the inventory. Every field is
    /// therefore attempted on its own and simply left nil when it will not decode.
    ///
    /// The cost is that a typo fails silently rather than loudly. That is paid for
    /// by `DeltaApplier`, which warns about anything it cannot reconcile, and by
    /// the raw block being kept on the turn row either way.
    public init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)

        func value<T: Decodable>(_ key: CodingKeys) -> T? {
            try? container.decodeIfPresent(T.self, forKey: key)
        }

        check = value(.check)
        narrationSummary = value(.narrationSummary)
        location = value(.location)
        entities = value(.entities)
        relations = value(.relations)
        inventory = value(.inventory)
        quests = value(.quests)
        conditions = value(.conditions)
        xpFlags = value(.xpFlags)
        hostiles = value(.hostiles)
        suggestedActions = value(.suggestedActions)
        sceneTags = value(.sceneTags)
        language = value(.language)
        currencyChange = value(.currencyChange)
    }
}

/// Pulling the delta out of what the game master wrote.
///
/// The contract asks for prose, then one fenced JSON block, then nothing. Models
/// comply with that most of the time, so the parser handles the ways they do not:
/// a fence with no language tag, an unfenced object at the end, or a trailing
/// sentence after the block.
public enum DeltaParser {

    public struct Result: Sendable {
        public let narration: String
        public let delta: Delta?
        public let rawJSON: String
        public let warnings: [String]
    }

    /// Splits a response into narration and delta.
    ///
    /// The **last** JSON object in the response wins, not the first. Narration
    /// legitimately contains braces — a ledger entry, a note pinned to a door,
    /// dialogue with a brace in it — and the contract puts the delta at the end.
    public static func parse(_ response: String) -> Result {
        guard let block = JSONBlock.last(in: response) else {
            return Result(
                narration: response.trimmingCharacters(in: .whitespacesAndNewlines),
                delta: nil,
                rawJSON: "",
                warnings: ["No JSON block found in the game master's reply."]
            )
        }

        let narration = String(response[response.startIndex..<block.start])
            .trimmingCharacters(in: .whitespacesAndNewlines)

        do {
            let decoder = JSONDecoder()
            decoder.keyDecodingStrategy = .convertFromSnakeCase
            let delta = try decoder.decode(Delta.self, from: Data(block.json.utf8))
            return Result(narration: narration, delta: delta, rawJSON: block.json, warnings: [])
        } catch {
            // The prose is the game; a malformed block costs the bookkeeping, not
            // the scene. The caller decides whether to ask for a repair.
            return Result(
                narration: narration,
                delta: nil,
                rawJSON: block.json,
                warnings: ["The JSON block did not decode: \(error)"]
            )
        }
    }

}

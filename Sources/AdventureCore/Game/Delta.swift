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
        guard let block = lastJSONBlock(in: response) else {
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

    struct Block {
        let json: String
        let start: String.Index
    }

    /// Finds the last balanced JSON object in the text, preferring a fenced one.
    static func lastJSONBlock(in text: String) -> Block? {
        if let fenced = lastFencedBlock(in: text) { return fenced }
        return lastBareObject(in: text)
    }

    private static func lastFencedBlock(in text: String) -> Block? {
        // Language tag optional: models write ```json, ```JSON, or a bare ```.
        var searchRange = text.startIndex..<text.endIndex
        var last: Block?

        while let open = text.range(of: "```", range: searchRange) {
            let afterFence = text[open.upperBound...]
            guard let lineEnd = afterFence.firstIndex(of: "\n") else { break }

            let tag = afterFence[afterFence.startIndex..<lineEnd]
                .trimmingCharacters(in: .whitespaces)
                .lowercased()
            let bodyStart = text.index(after: lineEnd)

            guard let close = text.range(of: "```", range: bodyStart..<text.endIndex) else { break }

            let body = String(text[bodyStart..<close.lowerBound]).trimmingCharacters(in: .whitespacesAndNewlines)
            if (tag.isEmpty || tag == "json"), body.hasPrefix("{") {
                last = Block(json: body, start: open.lowerBound)
            }

            searchRange = close.upperBound..<text.endIndex
        }

        return last
    }

    /// An unfenced trailing object. Scanned by brace depth from the last `{` that
    /// balances, because a regex cannot match nested braces and the delta always
    /// has them.
    private static func lastBareObject(in text: String) -> Block? {
        let characters = Array(text)
        var depth = 0
        var end: Int?

        for index in stride(from: characters.count - 1, through: 0, by: -1) {
            switch characters[index] {
            case "}":
                if depth == 0 { end = index }
                depth += 1
            case "{":
                depth -= 1
                if depth == 0, let closing = end {
                    let json = String(characters[index...closing])
                    guard json.contains("\"") else { return nil }
                    return Block(json: json, start: text.index(text.startIndex, offsetBy: index))
                }
            default:
                continue
            }
        }

        return nil
    }
}

import Foundation

/// Finding the JSON a model buried in its prose.
///
/// Shared by the turn contract and the creation flows, because both ask agy for
/// "words, then one fenced block" and both meet the same three deviations: a fence
/// with no language tag, no fence at all, and a trailing sentence after the block.
public enum JSONBlock {

    public struct Found: Sendable {
        public let json: String
        /// Where the block begins, so the caller can keep the prose before it.
        public let start: String.Index
    }

    /// The **last** balanced JSON object in the text, preferring a fenced one.
    ///
    /// Last rather than first, and that matters: prose legitimately contains
    /// braces — a note pinned to a door, a ledger entry, dialogue — and every
    /// contract here puts the payload at the end.
    public static func last(in text: String) -> Found? {
        lastFenced(in: text) ?? lastBare(in: text)
    }

    private static func lastFenced(in text: String) -> Found? {
        var searchRange = text.startIndex..<text.endIndex
        var last: Found?

        while let open = text.range(of: "```", range: searchRange) {
            let afterFence = text[open.upperBound...]
            guard let lineEnd = afterFence.firstIndex(of: "\n") else { break }

            let tag = afterFence[afterFence.startIndex..<lineEnd]
                .trimmingCharacters(in: .whitespaces)
                .lowercased()
            let bodyStart = text.index(after: lineEnd)

            guard let close = text.range(of: "```", range: bodyStart..<text.endIndex) else { break }

            let body = String(text[bodyStart..<close.lowerBound])
                .trimmingCharacters(in: .whitespacesAndNewlines)
            if (tag.isEmpty || tag == "json"), body.hasPrefix("{") {
                last = Found(json: body, start: open.lowerBound)
            }

            searchRange = close.upperBound..<text.endIndex
        }

        return last
    }

    /// An unfenced trailing object, scanned by brace depth from the end.
    ///
    /// By depth rather than by pattern because a regex cannot match nested braces,
    /// and every payload here has them.
    private static func lastBare(in text: String) -> Found? {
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
                    return Found(json: json, start: text.index(text.startIndex, offsetBy: index))
                }
            default:
                continue
            }
        }

        return nil
    }

    /// Decodes the trailing block into `type`, with snake_case keys.
    public static func decode<Value: Decodable>(_ type: Value.Type, from text: String) throws -> Value {
        guard let found = last(in: text) else {
            throw CreationError.noJSON(text)
        }

        let decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        return try decoder.decode(Value.self, from: Data(found.json.utf8))
    }
}

/// What can go wrong asking the game master to invent something.
///
/// Distinct from a turn failing, and handled differently: a turn that loses its
/// delta still shows the player a scene, but a world that will not generate has
/// nothing to fall back on, so these are thrown rather than warned about.
public enum CreationError: Error, CustomStringConvertible {
    case unreachable(String)
    case noJSON(String)
    case malformed(String)

    public var description: String {
        switch self {
        case .unreachable(let reason):
            return "The game master could not be reached: \(reason)"
        case .noJSON(let reply):
            return "The game master replied without a JSON block:\n\(reply.prefix(400))"
        case .malformed(let reason):
            return "The game master's JSON did not decode: \(reason)"
        }
    }
}

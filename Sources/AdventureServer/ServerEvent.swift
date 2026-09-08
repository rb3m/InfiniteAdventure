import AdventureCore
import Foundation

/// One server-sent event, already encoded.
///
/// `data` is always a **single-line** JSON object. SSE terminates a field at a
/// newline, so a payload containing one would be silently truncated at the first
/// line break — which is why encoding happens here, compactly, rather than
/// anywhere a `.prettyPrinted` encoder could reach it. Narration is full of
/// newlines, so this is not a theoretical concern.
public struct ServerEvent: Sendable, Equatable {
    public enum Name: String, Sendable {
        /// A finished turn: the scene, what changed, and what it cost.
        case scene
        /// An out-of-character question and its answer. Its own event rather
        /// than a scene, so a client cannot render one as though the story
        /// moved — which is the only thing an aside promises it did not do.
        case aside
        /// A live progress line while the game master is writing.
        case monologue
        /// Whether a turn is in flight, so the composer can lock.
        case busy
        /// The character sheet, inventory, location and quests, after a change.
        case sheet
        /// Something went wrong that the player should see.
        case problem
        /// Something deliberate happened that the player should see. Separate
        /// from `problem` because the browser marks a problem with a warning,
        /// and a rewind the player just asked for is not one.
        case notice
        /// Keeps intermediaries from closing an idle stream.
        case ping
    }

    public let name: Name
    public let data: String

    public init(name: Name, data: String) {
        self.name = name
        self.data = data
    }

    /// The wire form: an event name, one data line, and the blank line that ends
    /// the frame.
    public var wireFormat: String {
        "event: \(name.rawValue)\ndata: \(data)\n\n"
    }

    public static let ping = ServerEvent(name: .ping, data: "{}")

    private static let encoder: JSONEncoder = {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return encoder
    }()

    public static func encode(_ value: some Encodable, as name: Name) -> ServerEvent {
        let data = (try? encoder.encode(value)).flatMap { String(data: $0, encoding: .utf8) } ?? "{}"

        // Belt and braces. The encoder does not emit literal newlines, but a
        // future field holding pre-formatted text would, and the failure mode is
        // a silently truncated event rather than an error anybody would notice.
        return ServerEvent(name: name, data: data.replacingOccurrences(of: "\n", with: " "))
    }

    public static func monologue(_ text: String) -> ServerEvent {
        encode(["text": text], as: .monologue)
    }

    public static func busy(_ busy: Bool, queued: Int = 0) -> ServerEvent {
        struct Busy: Encodable {
            let busy: Bool
            let queued: Int
        }
        return encode(Busy(busy: busy, queued: queued), as: .busy)
    }

    public static func problem(_ message: String) -> ServerEvent {
        encode(["message": message], as: .problem)
    }

    public static func notice(_ message: String) -> ServerEvent {
        encode(["message": message], as: .notice)
    }
}

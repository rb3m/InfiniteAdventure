import Foundation

/// Reading and writing the JSON documents in the data root.
///
/// Every write is atomic — a rename over the old file — because the alternative
/// is a truncated `config.json` if the machine loses power mid-save, and a data
/// root without its config has no password and no resolved binary path.
enum JSONFile {

    static let encoder: JSONEncoder = {
        let encoder = JSONEncoder()
        // Sorted keys so a save that changes nothing rewrites identical bytes,
        // which keeps `config.json` readable and diffable by hand.
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        return encoder
    }()

    /// Returns `nil` when the file is simply absent, which is the normal first-run
    /// case and not an error. A file that exists but will not parse *is* an error.
    static func read<Value: Decodable>(_ type: Value.Type, at url: URL) throws -> Value? {
        guard let data = try? Data(contentsOf: url) else { return nil }
        return try JSONDecoder().decode(Value.self, from: data)
    }

    static func write(_ value: some Encodable, to url: URL) throws {
        try FileManager.default.createDirectory(
            at: url.deletingLastPathComponent(),
            withIntermediateDirectories: true
        )
        try encoder.encode(value).write(to: url, options: .atomic)
    }

    /// Moves a file that would not parse aside instead of overwriting it.
    ///
    /// SleekBlade caught `JSONDecodeError` and carried on with an empty list, so
    /// the next save silently replaced a corrupt-but-recoverable file with an
    /// empty one. Renaming costs nothing and keeps the bytes, which is the same
    /// instinct as snapshotting before anything irreversible.
    @discardableResult
    static func quarantine(_ url: URL) -> URL? {
        let stamp = ISO8601DateFormatter().string(from: Date()).replacingOccurrences(of: ":", with: "")
        let target = url.appendingPathExtension("broken-\(stamp)")

        do {
            try FileManager.default.moveItem(at: url, to: target)
            return target
        } catch {
            return nil
        }
    }
}

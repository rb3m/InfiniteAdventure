import Foundation

/// Mutable state shared across an isolation boundary, guarded by a lock.
///
/// Used where a value type is the right model for the data — the stream parsers
/// stay plain structs, testable synchronously against fixture lines — but the
/// closure that mutates them is handed to another task.
final class Locked<Value>: @unchecked Sendable {
    private let lock = NSLock()
    private var storage: Value

    init(_ value: Value) {
        storage = value
    }

    var value: Value {
        lock.lock()
        defer { lock.unlock() }
        return storage
    }

    @discardableResult
    func withLock<Result>(_ body: (inout Value) -> Result) -> Result {
        lock.lock()
        defer { lock.unlock() }
        return body(&storage)
    }
}

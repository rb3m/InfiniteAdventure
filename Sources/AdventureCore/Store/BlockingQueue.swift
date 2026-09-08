import Foundation

/// A serial queue for blocking file and database work.
///
/// Two properties matter, and both are relied on by every store.
///
/// **It is off the cooperative pool.** File and SQLite calls block on disk; a
/// store actor that ran them inline would park one of the pool's small number of
/// threads for the duration.
///
/// **It preserves call order.** `withCheckedThrowingContinuation` runs its body
/// synchronously — the enqueue happens *before* the actor suspends — so work
/// reaches the queue in the same order the mutations that triggered it happened.
/// A store can mutate its in-memory state and hand off the write without a later
/// write overtaking an earlier one and leaving stale data on disk. That
/// reordering is exactly what an actor's reentrancy at `await` would otherwise
/// allow, and it is silent when it happens.
struct BlockingQueue: Sendable {
    private let queue: DispatchQueue

    init(label: String) {
        queue = DispatchQueue(label: "com.infiniteadventure.\(label)", qos: .userInitiated)
    }

    func run<Result: Sendable>(_ body: @escaping @Sendable () throws -> Result) async throws -> Result {
        try await withCheckedThrowingContinuation { continuation in
            queue.async {
                continuation.resume(with: Swift.Result { try body() })
            }
        }
    }

    func run<Result: Sendable>(_ body: @escaping @Sendable () -> Result) async -> Result {
        await withCheckedContinuation { continuation in
            queue.async {
                continuation.resume(returning: body())
            }
        }
    }
}

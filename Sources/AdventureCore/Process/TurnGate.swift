import Foundation

/// Caps how many CLI subprocesses may run at once.
///
/// This is the single most important number in the configuration. One `claude`
/// or `agy` subprocess is 300–600 MB resident; the Mac Mini has 8 GB and is also
/// running the service, Ollama and macOS. Two at a time is the ceiling, and
/// Council mode holds exactly one slot no matter how many personas are seated.
/// See PRD.md §7.
public actor TurnGate {
    private let limit: Int
    private var active = 0
    private var waiting: [CheckedContinuation<Void, Never>] = []

    public init(limit: Int) {
        self.limit = max(1, limit)
    }

    /// How many turns are queued behind the active ones — surfaced to the client
    /// so a wait reads as a queue position rather than a hang.
    public var queueDepth: Int { waiting.count }

    public var activeTurns: Int { active }

    /// Takes a slot, waiting if the cap is reached.
    ///
    /// `onQueued` receives the caller's 1-based queue position, and only when it
    /// actually has to wait. It is **synchronous and runs on the actor**, which
    /// is the whole point: there is no suspension between computing the position
    /// and joining the queue, so the number cannot be stale by the time it is
    /// used. Reading the depth from outside beforehand looks equivalent and is
    /// not — several callers arriving together all read zero and all report no
    /// queue. The callback must not call back into the gate.
    public func acquire(onQueued: (@Sendable (Int) -> Void)? = nil) async {
        guard active >= limit else {
            active += 1
            return
        }

        onQueued?(waiting.count + 1)

        await withCheckedContinuation { continuation in
            waiting.append(continuation)
        }
        active += 1
    }

    public func release() {
        active = max(0, active - 1)
        guard !waiting.isEmpty else { return }
        waiting.removeFirst().resume()
    }
}

extension TurnGate {
    /// Runs `body` holding one slot. Non-isolated so the body executes off the
    /// actor — otherwise a multi-minute CLI call would serialise every other
    /// caller trying merely to read `queueDepth`.
    public nonisolated func withTurn<T>(
        onQueued: (@Sendable (Int) -> Void)? = nil,
        _ body: () async throws -> T
    ) async rethrows -> T {
        await acquire(onQueued: onQueued)
        do {
            let value = try await body()
            await release()
            return value
        } catch {
            await release()
            throw error
        }
    }
}

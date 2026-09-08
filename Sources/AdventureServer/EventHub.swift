import AdventureCore
import Foundation

/// Fan-out of server-sent events to the connected browsers.
///
/// **Broadcast-only, and that is a deliberate divergence from SwiftBlade**, whose
/// hub addresses each event to one client because it runs many independent
/// conversations at once. Infinite Adventure has one player and one game: every
/// tab should see the same scene, the same sheet and the same progress, and
/// addressing bought nothing except a way to lose events.
///
/// It did lose them, immediately. The live monologue was addressed to a client id
/// taken from a cookie, so a tab that had not yet been issued one — or a second
/// tab, or a client whose cookie jar was written a moment later — watched a turn
/// in complete silence while another tab got the progress. Broadcasting removes
/// the failure rather than documenting it.
public actor EventHub {

    private var subscribers: [UUID: AsyncStream<ServerEvent>.Continuation] = [:]

    /// The tail of the current turn's progress, replayed to a browser that
    /// connects mid-turn.
    ///
    /// Capped, and cleared at the start of each turn. This exists so a reconnect
    /// does not stare at nothing while the game master is already three minutes
    /// into writing — not so the server keeps a transcript. Scenes are
    /// deliberately *not* replayed: they are in the database and the client
    /// refetches them, so replaying would show them twice.
    private var monologue: [ServerEvent] = []
    private let ringBufferSize: Int

    /// One timer shared by every subscriber, running only while somebody is
    /// listening. A per-connection timer would be a task per browser tab for the
    /// life of the process, and a timer with no listeners is pure waste on a
    /// machine this size.
    private var heartbeat: Task<Void, Never>?
    private let heartbeatInterval: Duration

    public init(ringBufferSize: Int = 200, heartbeatInterval: Duration = .seconds(15)) {
        self.ringBufferSize = max(1, ringBufferSize)
        self.heartbeatInterval = heartbeatInterval
    }

    public var subscriberCount: Int { subscribers.count }

    /// Opens a stream for one browser. The caller must `unsubscribe` when the
    /// connection ends.
    public func subscribe() -> (id: UUID, stream: AsyncStream<ServerEvent>) {
        // Bounded, dropping the oldest: a browser that stops reading must cost a
        // fixed amount of memory rather than an ever-growing queue.
        let (stream, continuation) = AsyncStream.makeStream(
            of: ServerEvent.self,
            bufferingPolicy: .bufferingNewest(256)
        )

        for event in monologue {
            continuation.yield(event)
        }

        let id = UUID()
        subscribers[id] = continuation
        startHeartbeat()

        return (id, stream)
    }

    public func unsubscribe(_ id: UUID) {
        subscribers.removeValue(forKey: id)?.finish()
        stopHeartbeatIfIdle()
    }

    public func broadcast(_ event: ServerEvent) {
        if event.name == .monologue {
            monologue.append(event)
            if monologue.count > ringBufferSize {
                monologue.removeFirst(monologue.count - ringBufferSize)
            }
        }

        for continuation in subscribers.values {
            continuation.yield(event)
        }
    }

    /// Drops the replay buffer, so a turn does not open with the last one's
    /// progress lines.
    public func clearMonologue() {
        monologue = []
    }

    private func startHeartbeat() {
        guard heartbeat == nil else { return }

        heartbeat = Task { [heartbeatInterval] in
            while !Task.isCancelled {
                try? await Task.sleep(for: heartbeatInterval)
                guard !Task.isCancelled else { return }
                self.broadcast(.ping)
            }
        }
    }

    private func stopHeartbeatIfIdle() {
        guard subscribers.isEmpty else { return }
        heartbeat?.cancel()
        heartbeat = nil
    }
}

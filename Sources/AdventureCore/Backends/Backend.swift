import Foundation

/// What a CLI backend needs to launch: where the binary is, how long to wait, and
/// the environment its own tool calls will inherit.
public struct BackendContext: Sendable {
    public let executable: String
    public let environment: [String: String]
    private let timeouts: TimeoutSettings

    /// Hard ceiling for one turn. The working deadline is `idleTimeout`.
    ///
    /// Computed rather than stored, so a change made in Settings reaches the next
    /// turn instead of the next restart.
    public var timeout: Duration { timeouts.ceiling }

    /// How long the CLI may emit nothing before it is treated as hung.
    public var idleTimeout: Duration { timeouts.idle }

    public init(executable: String, timeouts: TimeoutSettings, environment: [String: String]) {
        self.executable = executable
        self.timeouts = timeouts
        self.environment = environment
    }

    /// Fixed deadlines, for callers with nowhere to change them from.
    public init(executable: String, timeout: Duration, idleTimeout: Duration = .seconds(60), environment: [String: String]) {
        self.init(
            executable: executable,
            timeouts: .fixed(timeout: timeout, idle: idleTimeout),
            environment: environment
        )
    }
}

/// One way of reaching a narrator.
///
/// There is exactly one implementation today — `AgyHandler` — and a protocol for
/// one implementation would normally be over-engineering. It earns its place
/// because PRD.md §12 names the second one: if latency or prose quality
/// disappoints, a `ClaudeAPIHandler` slots in here and no game logic changes.
/// SwiftBlade proved the shape across three very different CLIs.
public protocol NarratorBackend: Sendable {
    var key: String { get }
    var label: String { get }

    func execute(_ request: TurnRequest) async -> ModelResponse
}

/// Finds the game master, or explains why it cannot.
public struct Narrator: Sendable {
    public let handler: (any NarratorBackend)?
    public let label: String
    public let path: String?

    public var isAvailable: Bool { handler != nil }

    public init(handler: (any NarratorBackend)?, label: String, path: String?) {
        self.handler = handler
        self.label = label
        self.path = path
    }

    public static func build(
        configuration: Configuration,
        resolver: BinaryResolver,
        timeouts: TimeoutSettings? = nil
    ) -> Narrator {
        let deadlines = timeouts ?? TimeoutSettings(configuration.timeouts.clamped())

        guard let executable = resolver.resolve("agy") else {
            return Narrator(handler: nil, label: AgyHandler.staticLabel, path: nil)
        }

        let context = BackendContext(
            executable: executable,
            timeouts: deadlines,
            environment: resolver.childEnvironment()
        )

        return Narrator(
            handler: AgyHandler(context: context),
            label: AgyHandler.staticLabel,
            path: executable
        )
    }

    /// Runs one turn. A missing binary is an ordinary error response rather than
    /// a thrown one, so a turn that cannot reach the GM still writes a row and
    /// still shows the player something.
    public func execute(_ request: TurnRequest) async -> ModelResponse {
        guard let handler else {
            return ModelResponse(
                response: "The game master is unreachable: the `agy` binary was not found.",
                isError: true
            )
        }
        return await handler.execute(request)
    }
}

import Foundation

/// Uniform result from any CLI backend.
///
/// Every handler returns this shape so the dispatcher never needs to know which
/// CLI it just spoke to. `conversationID` is whatever that CLI calls its
/// resumable thread — agy says `conversation_id`, claude says `session_id`.
public struct ModelResponse: Sendable, Equatable {
    public var response: String
    public var conversationID: String
    public var thinking: String
    public var isError: Bool

    public init(
        response: String = "",
        conversationID: String = "",
        thinking: String = "",
        isError: Bool = false
    ) {
        self.response = response
        self.conversationID = conversationID
        self.thinking = thinking
        self.isError = isError
    }
}

/// Everything a backend needs to run one turn.
public struct TurnRequest: Sendable {
    public var prompt: String
    public var workingDirectory: String?
    /// The CLI thread to resume. Only meaningful for the backend that issued it.
    public var conversationID: String
    /// First turn of a session: send full context, never resume.
    public var isNewSession: Bool
    /// Echo-detection baseline — the last assistant message. See `EchoGuard`.
    public var previousOutput: String
    /// How hard to think, or `""` to pass no flag and leave the CLI its default.
    /// All three CLIs spell it `--effort`; see `Role.effort` for why only
    /// low/medium/high.
    public var effort: String
    /// Live progress for the Inner Monologue. Awaited sequentially, so an actor
    /// on the far side is safe.
    public var onMonologue: (@Sendable (String) async -> Void)?

    public init(
        prompt: String,
        workingDirectory: String? = nil,
        conversationID: String = "",
        isNewSession: Bool = false,
        previousOutput: String = "",
        effort: String = "",
        onMonologue: (@Sendable (String) async -> Void)? = nil
    ) {
        self.prompt = prompt
        self.workingDirectory = workingDirectory
        self.conversationID = conversationID
        self.isNewSession = isNewSession
        self.previousOutput = previousOutput
        self.effort = effort
        self.onMonologue = onMonologue
    }

    func report(_ message: String) async {
        await onMonologue?(message)
    }
}

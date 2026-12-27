import Foundation

/// Wrapper around the `agy` CLI (the "Gemini"/Antigravity backend, and the
/// Director in orchestrator mode).
///
/// The handler is named for the binary it actually invokes. SleekBlade called this
/// `gemini_handler.py` for historical reasons and its own `AGENTS.md` flagged the
/// name as misleading; there is no reason to carry that forward.
public struct AgyHandler: NarratorBackend {
    static let staticLabel = "agy (Antigravity)"
    static let responseMarker = "RESPONSE_START"

    public let key = "agy"
    public let label = AgyHandler.staticLabel

    /// The game master only has to write, so every tool that has a permission is
    /// denied. A denied tool fails at once rather than asking, so a turn cannot
    /// wedge on a confirmation nobody is there to give — which is what
    /// `--dangerously-skip-permissions` used to be here for. That flag approved
    /// everything, including commands asking to leave the sandbox; do not bring it
    /// back. `--mode auto` alone is not enough: it lets agy read any file and edit
    /// its working directory. Web search has no permission of its own.
    ///
    /// `--settings` lasts for the one call, and deny rules outrank any allow rule
    /// in the user's own agy settings.
    static let toolRefusals = """
        {"allowNonWorkspaceAccess": false, "permissions": {"deny": ["command(*)", \
        "write_file(*)", "read_file(*)", "read_url(*)", "execute_url(*)", "download_url(*)", "mcp(*)"]}}
        """

    private let context: BackendContext

    public init(context: BackendContext) {
        self.context = context
    }

    public func execute(_ request: TurnRequest) async -> ModelResponse {
        let parser = Locked(AgyStreamParser())

        do {
            let outcome = try await CLIRunner.run(
                command: buildCommand(request),
                workingDirectory: request.workingDirectory,
                timeout: context.timeout,
                idleTimeout: context.idleTimeout,
                environment: context.environment
            ) { line in
                if let message = parser.withLock({ $0.handle(line) }) {
                    await request.report(message)
                }
            }

            return await finish(parser: parser.value, outcome: outcome, request: request)
        } catch {
            return ModelResponse(
                response: "Exception executing agy CLI: \(error)",
                conversationID: request.conversationID,
                isError: true
            )
        }
    }

    /// Builds the agy argv.
    ///
    /// Resuming by explicit conversation id keeps each session pinned to its own
    /// CLI conversation. `--continue` is a fallback only: it attaches to the most
    /// recent conversation *on the machine*, which is the wrong one as soon as an
    /// older session is loaded. See PRD.md §4.4.
    func buildCommand(_ request: TurnRequest) -> [String] {
        var command = [
            context.executable,
            "--print",
            request.prompt,
            "--output-format", "stream-json",
            "--mode", "auto",
            "--sandbox",
            "--settings", Self.toolRefusals,
            // Derived from our own ceiling rather than left at the CLI's 5m
            // default, so the two deadlines cannot silently drift apart when agy
            // is upgraded. It sits just *inside* the ceiling on purpose: an agy
            // that reports its own timeout exits cleanly and hands back a
            // conversation id and a reason, which killing it cannot.
            "--print-timeout", Self.printTimeout(within: context.timeout),
        ]

        // Omitted entirely when unset, rather than substituting a default of our
        // own. A model alias or effort level we invented is a thing to go stale
        // the next time the CLI changes; leaving the flag off keeps whatever the
        // user configured in the CLI itself.
        if !request.effort.isEmpty {
            command.append(contentsOf: ["--effort", request.effort])
        }

        guard !request.isNewSession else { return command }

        if request.conversationID.isEmpty {
            command.append("--continue")
        } else {
            command.append(contentsOf: ["--conversation", request.conversationID])
        }

        return command
    }

    private func finish(
        parser: AgyStreamParser,
        outcome: CLIProcessOutcome,
        request: TurnRequest
    ) async -> ModelResponse {
        var responseText = parser.bestResponse
        let conversationID = parser.conversationID.isEmpty ? request.conversationID : parser.conversationID

        if outcome.wasCancelled {
            guard !responseText.isEmpty else {
                return ModelResponse(
                    response: "Stopped before agy produced anything.",
                    conversationID: conversationID,
                    isError: true
                )
            }
            responseText += "\n\n[Note: stopped by request — this answer is incomplete]"
        } else if outcome.timedOut || parser.reportedTimeout {
            // A timeout agy reported itself is the same event as one we imposed,
            // and must not fall through to the non-fatal-failure branch below.
            // It used to: `bestResponse` degrades to the streamed deltas, so a
            // turn cut off mid-sentence came back looking like a complete answer
            // with no truncation marker at all. That is the worst of the three
            // outcomes, because nothing about it looks wrong.
            let note = Self.timeoutNote(outcome: outcome, parser: parser, ceiling: context.timeout)

            guard !responseText.isEmpty else {
                return ModelResponse(
                    response: "Error: \(note), with no output.",
                    conversationID: conversationID,
                    isError: true
                )
            }
            responseText += "\n\n[Note: \(note) — this answer is incomplete]"
        } else if failed(outcome, parser: parser) {
            if responseText.isEmpty {
                let reason = errorReason(outcome, parser: parser)

                // A stale or missing conversation is recoverable: retry once
                // clean. `isNewSession` on the retry makes a second recursion
                // impossible.
                if Self.isSessionError(reason), !request.isNewSession {
                    var retry = request
                    retry.conversationID = ""
                    retry.isNewSession = true
                    return await execute(retry)
                }

                return ModelResponse(
                    response: "Error executing agy CLI: \(reason)",
                    conversationID: conversationID,
                    isError: true
                )
            }

            // Some agy builds report a non-zero exit or a non-SUCCESS status —
            // trailing housekeeping failing — *after* already delivering a
            // complete, correct answer. Discarding a good response in favour of
            // a bogus error is worse than a log line. See PRD.md §4.1.
            await request.report(
                "⚠️ [agy] Non-fatal status after a captured response: "
                + "status=\(parser.status.isEmpty ? "none" : parser.status) exit=\(outcome.exitCode)"
            )
        }

        let (thinking, answer) = Self.splitThinking(responseText)
        let deduplicated = EchoGuard.stripEchoedPrefix(answer, previousOutput: request.previousOutput)

        return ModelResponse(
            response: deduplicated.trimmingCharacters(in: .whitespacesAndNewlines),
            conversationID: conversationID,
            thinking: thinking
        )
    }

    private func failed(_ outcome: CLIProcessOutcome, parser: AgyStreamParser) -> Bool {
        if outcome.exitCode != 0 { return true }
        return !parser.status.isEmpty && parser.status != AgyStreamParser.successStatus
    }

    private func errorReason(_ outcome: CLIProcessOutcome, parser: AgyStreamParser) -> String {
        // `result.error` first: it is the CLI explaining itself, where stderr is
        // whatever leaked out and `status` is a single word for every failure.
        let reported = parser.error.trimmingCharacters(in: .whitespacesAndNewlines)
        if !reported.isEmpty { return reported }

        let stderr = outcome.standardError.trimmingCharacters(in: .whitespacesAndNewlines)
        if !stderr.isEmpty { return stderr }
        if !parser.status.isEmpty { return parser.status }
        return "unknown error"
    }

    /// Says which clock ran out, in words that mean something to whoever reads
    /// the message: our heartbeat, our ceiling, or agy's own print timeout.
    static func timeoutNote(
        outcome: CLIProcessOutcome,
        parser: AgyStreamParser,
        ceiling: Duration
    ) -> String {
        switch outcome.termination {
        case .idle:
            return "agy stopped producing output and was treated as hung"
        case .ceiling:
            return "agy exceeded the \(Int(ceiling.components.seconds))s ceiling"
        default:
            return parser.reportedTimeout
                ? "agy reported its own timeout waiting for a response"
                : "agy timed out"
        }
    }

    /// agy's `--print-timeout`, kept a margin inside our hard ceiling so the CLI
    /// always gets to report the expiry before we would kill it. Never below a
    /// floor, so a very short configured ceiling cannot produce a zero.
    static func printTimeout(within ceiling: Duration) -> String {
        let seconds = max(Int(ceiling.components.seconds) - printTimeoutMargin, printTimeoutFloor)
        return "\(seconds)s"
    }

    static let printTimeoutMargin = 30
    static let printTimeoutFloor = 30

    static func isSessionError(_ message: String) -> Bool {
        let lowered = message.lowercased()
        return lowered.contains("session") || lowered.contains("conversation")
    }

    /// Splits an explicit `RESPONSE_START` marker into (thinking, response).
    ///
    /// Vestigial: the model is never actually asked to emit this marker, so the
    /// thinking block is almost always empty. Carried over for parity, and
    /// harmless — it no-ops when the marker is absent.
    static func splitThinking(_ text: String) -> (thinking: String, response: String) {
        guard let range = text.range(of: responseMarker) else { return ("", text) }
        return (
            String(text[text.startIndex..<range.lowerBound]).trimmingCharacters(in: .whitespacesAndNewlines),
            String(text[range.upperBound...]).trimmingCharacters(in: .whitespacesAndNewlines)
        )
    }
}

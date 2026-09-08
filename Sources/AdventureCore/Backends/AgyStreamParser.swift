import Foundation

/// Parses the `agy` CLI's stream-json output.
///
/// The event contract was captured from the live CLI, not assumed — an earlier
/// parser guessed a `{"type":"message"}` shape that never matched a single line,
/// so every response silently fell through to raw text for months:
///
/// ```
/// {"event":"init",   "conversation_id":"<uuid>", "init":{...}}
/// {"event":"step_update", "step_update":{"step_type":"agent_response",
///                                        "state":"ACTIVE", "text_delta":"..."}}
/// {"event":"step_update", "step_update":{"step_type":"tool", "state":"ACTIVE"}}
/// {"event":"result", "result":{"conversation_id":"<uuid>", "status":"SUCCESS",
///                              "response":"<the full final answer>"}}
/// ```
///
/// `result.response` is authoritative. `text_delta` chunks are incremental and
/// only drive the live Inner Monologue. See PRD.md §4.1.
///
/// Deliberately synchronous and value-typed: `CLIRunner` delivers lines one at a
/// time on a single task, so no isolation is needed, and the parser can be tested
/// against fixture lines with no subprocess involved.
struct AgyStreamParser {
    static let successStatus = "SUCCESS"

    /// Fallback buffers are capped; the authoritative response is not. Holding an
    /// unbounded copy of every delta *and* the final response would be the double
    /// retention PRD.md §7 rule 2 exists to prevent.
    static let streamedTextLimit = 1024 * 1024
    static let plainTextLimit = 64 * 1024

    /// What the CLI says went wrong, verbatim from `result.error`.
    ///
    /// This field was parsed and discarded for a long time, which is how a
    /// `--print-timeout` expiry — reported plainly as
    /// `error: "timeout waiting for response"` — reached the handler as a bare
    /// `ERROR` status indistinguishable from any other failure. See
    /// `AgyHandler.isTimeoutError`.
    static let timeoutErrorMarker = "timeout waiting for response"

    private(set) var conversationID = ""
    private(set) var status = ""
    private(set) var response = ""
    private(set) var error = ""
    private(set) var streamedText = ""
    private(set) var plainText = ""

    /// Folds one line into the parse state, returning a monologue message when
    /// there is something worth showing.
    mutating func handle(_ line: String) -> String? {
        guard let event = Self.decode(line) else {
            // Not stream-json — warnings, or plain text if the format changes.
            // Keep it so a response is still recoverable.
            let clean = ANSI.strip(line).trimmingCharacters(in: .whitespacesAndNewlines)
            guard !clean.isEmpty else { return nil }
            append(&plainText, clean + "\n", limit: Self.plainTextLimit)
            return "📜 [GM log] \(clean)"
        }

        switch event["event"] as? String {
        case "init":
            conversationID = event["conversation_id"] as? String ?? conversationID
            return nil

        case "result":
            let result = event["result"] as? [String: Any] ?? [:]
            if let id = result["conversation_id"] as? String, !id.isEmpty { conversationID = id }
            status = result["status"] as? String ?? ""
            response = result["response"] as? String ?? ""
            error = result["error"] as? String ?? ""
            return nil

        case "step_update":
            return handleStepUpdate(event["step_update"] as? [String: Any] ?? [:])

        default:
            return nil
        }
    }

    private mutating func handleStepUpdate(_ step: [String: Any]) -> String? {
        if let delta = step["text_delta"] as? String, !delta.isEmpty {
            append(&streamedText, delta, limit: Self.streamedTextLimit)
            let clean = ANSI.strip(delta).trimmingCharacters(in: .whitespacesAndNewlines)
            return clean.isEmpty ? nil : "📜 [GM] \(clean)"
        }

        // Tool activity carries no text. Surface it so the monologue shows
        // progress instead of sitting silent through a long tool-driven turn.
        guard step["step_type"] as? String == "tool", step["state"] as? String == "ACTIVE" else {
            return nil
        }

        let tool = step["tool_name"] as? String ?? step["name"] as? String ?? "tool"
        return "🔧 [GM] Running \(tool)..."
    }

    /// True when the CLI stopped because *its own* `--print-timeout` expired.
    ///
    /// Matched on the error text because that is the only place agy says so;
    /// `status` is the same `ERROR` it uses for everything else.
    var reportedTimeout: Bool {
        error.lowercased().contains(Self.timeoutErrorMarker)
    }

    /// The answer, preferring the authoritative field and degrading gracefully.
    var bestResponse: String {
        for candidate in [response, streamedText, plainText] {
            let trimmed = candidate.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty { return trimmed }
        }
        return ""
    }

    private func append(_ buffer: inout String, _ text: String, limit: Int) {
        guard buffer.utf8.count < limit else { return }
        buffer += text
    }

    /// Matches SleekBlade's `_parse_event`: a line is only considered an event if
    /// it is a complete JSON object.
    static func decode(_ line: String) -> [String: Any]? {
        let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
        guard trimmed.hasPrefix("{"), trimmed.hasSuffix("}"), let data = trimmed.data(using: .utf8) else {
            return nil
        }
        return try? JSONSerialization.jsonObject(with: data) as? [String: Any]
    }
}

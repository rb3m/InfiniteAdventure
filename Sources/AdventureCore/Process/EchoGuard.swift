import Foundation

/// Removes a replayed conversation prefix from a CLI response — but only when
/// it is genuinely there.
///
/// This exists because `agy` once replayed the entire conversation on every
/// `--continue`. The fix written for that fell back to slicing
/// `response[previous.count...]` whenever the prefix did *not* match, and when
/// a later CLI update stopped echoing, that fallback started eating the
/// beginning of every fresh answer — up to 15k characters.
///
/// The guard is kept precisely because the behaviour has flipped once and could
/// flip back: it no-ops when there is no echo and self-activates if there is.
///
/// **Do not reintroduce length arithmetic.** See PRD.md §4.3.
public enum EchoGuard {

    public static func stripEchoedPrefix(_ response: String, previousOutput: String) -> String {
        guard !response.isEmpty, !previousOutput.isEmpty else { return response }

        let previous = previousOutput.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !previous.isEmpty else { return response }

        let candidate = response.drop(while: \.isWhitespace)
        guard candidate.hasPrefix(previous) else { return response }

        return String(candidate.dropFirst(previous.count).drop(while: \.isWhitespace))
    }
}

import Foundation

/// A campaign id, which is a directory name before it is anything else.
///
/// In `AdventureCore` rather than beside the routes that first needed it,
/// because the rule is about the filesystem — `DataRoot` turns one of these into
/// a path — and because importing an archive has to apply exactly the same rule.
/// One rule in two places drifts silently the first time either copy changes.
public enum Slug {
    public static func make(_ raw: String) -> String {
        let body = raw
            .lowercased()
            .map { $0.isLetter || $0.isNumber ? $0 : "-" }
            .reduce(into: "") { result, character in
                if character == "-", result.hasSuffix("-") { return }
                result.append(character)
            }
            .trimmingCharacters(in: CharacterSet(charactersIn: "-"))

        // A slug is a directory name, so an empty one would write to the campaigns
        // directory itself and a long one would hit the filesystem's limit.
        let trimmed = String(body.prefix(48))
        return trimmed.isEmpty ? "campaign-\(Int(Date().timeIntervalSince1970))" : trimmed
    }

    /// The first free variant: `weird-west`, then `weird-west-2`, and so on.
    ///
    /// Numbered rather than stamped with a timestamp, because a slug is what the
    /// player sees in a URL and reads in a directory listing, and
    /// `weird-west-1789412034` is not something anybody wants to look at twice.
    public static func unique(_ base: String, taken: [String]) -> String {
        let existing = Set(taken)
        guard existing.contains(base) else { return base }

        for suffix in 2...99 where !existing.contains("\(base)-\(suffix)") {
            return "\(base)-\(suffix)"
        }

        return "\(base)-\(Int(Date().timeIntervalSince1970))"
    }
}

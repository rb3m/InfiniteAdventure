import Foundation

/// Exponential backoff per source IP for failed authentication.
///
/// Basic auth over plain HTTP on a LAN is an accepted trade (PRD.md §8), but an
/// unthrottled endpoint turns one password into an offline-speed guessing target
/// for anything already on the network. Blocking doubles with each failure, so a
/// mistyped password costs a second and a script costs minutes.
public actor LoginThrottle {
    public static let maximumDelay: TimeInterval = 300

    private struct Entry {
        var failures: Int
        var blockedUntil: Date
    }

    private var entries: [String: Entry] = [:]

    public init() {}

    /// Seconds the caller must wait, or `nil` if it may attempt now.
    public func retryAfter(_ address: String, now: Date = Date()) -> TimeInterval? {
        guard let entry = entries[address], entry.blockedUntil > now else { return nil }
        return entry.blockedUntil.timeIntervalSince(now).rounded(.up)
    }

    public func recordFailure(_ address: String, now: Date = Date()) {
        var entry = entries[address] ?? Entry(failures: 0, blockedUntil: now)
        entry.failures += 1

        let delay = min(pow(2, Double(entry.failures - 1)), LoginThrottle.maximumDelay)
        entry.blockedUntil = now.addingTimeInterval(delay)
        entries[address] = entry
    }

    /// A correct password clears the record: the throttle exists to slow guessing,
    /// not to punish someone who mistyped before getting it right.
    public func recordSuccess(_ address: String) {
        entries[address] = nil
    }
}

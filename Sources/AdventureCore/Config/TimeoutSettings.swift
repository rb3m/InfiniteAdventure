import Foundation

/// The two deadlines, live.
///
/// Held in one box shared by every backend context and read at the top of each
/// turn, never mid-turn — a turn keeps the deadlines it started with, which is
/// the only behaviour that can be explained afterwards.
///
/// The reason they are not resolved once at boot: these are the settings you
/// reach for *because* something is going wrong, usually while it is still going
/// wrong. A value you have to rebuild and `launchctl kickstart` to try is a value
/// nobody tries.
public final class TimeoutSettings: Sendable {
    private let state: Locked<Configuration.Timeouts>

    /// Stores the values as given. Callers loading from `config.json` should pass
    /// `.clamped()`; `update` does that for them on the way in, because that is
    /// the path a browser can reach.
    public init(_ timeouts: Configuration.Timeouts = .init()) {
        state = Locked(timeouts)
    }

    public var current: Configuration.Timeouts { state.value }

    /// Replaces the values and answers with what was actually stored — which is
    /// not necessarily what was asked for. The caller needs the difference: it is
    /// what gets written to `config.json` and what the browser must be shown, or
    /// the Settings page keeps displaying a number the service is not running on.
    @discardableResult
    public func update(_ timeouts: Configuration.Timeouts) -> Configuration.Timeouts {
        let stored = timeouts.clamped()
        state.withLock { $0 = stored }
        return stored
    }

    public var ceiling: Duration { .seconds(current.agy) }
    public var idle: Duration { .seconds(current.idle) }

    /// A box holding one pair of fixed deadlines, for the CLI harness and the
    /// tests — neither has a Settings page to change them from.
    ///
    /// Deliberately unclamped: a test that wants a five-second ceiling to prove
    /// the watchdog fires is asking for exactly that, and holding it to the
    /// sixty-second floor meant for a human typing into a form would turn a
    /// one-second test into a minute of waiting.
    public static func fixed(timeout: Duration, idle: Duration) -> TimeoutSettings {
        var timeouts = Configuration.Timeouts()
        timeouts.agy = Int(timeout.components.seconds)
        timeouts.idle = Int(idle.components.seconds)
        return TimeoutSettings(timeouts)
    }
}

import Foundation

/// A wall-clock ceiling on how long anyone waits for a piece of work.
public enum Deadline {
    static let step: Duration = .milliseconds(20)

    /// Runs `body`, returning `true` if it finished inside `budget`.
    ///
    /// The work is **not** stopped when the budget runs out. A file copy blocked
    /// in the kernel cannot be interrupted, and racing it inside a task group
    /// cannot escape it either — a group awaits every child at scope exit, the
    /// same trap `CLIRunner.finishDrain` documents. What the budget bounds is the
    /// *waiting*.
    ///
    /// On shutdown that is exactly the right guarantee. launchd sends SIGKILL
    /// about twenty seconds after SIGTERM; returning at nineteen with one source
    /// uncopied beats being killed mid-write at twenty, and the caller still gets
    /// to say which happened.
    @discardableResult
    public static func run(
        within budget: Duration,
        _ body: @escaping @Sendable () async -> Void
    ) async -> Bool {
        let finished = Locked(false)

        Task {
            await body()
            finished.withLock { $0 = true }
        }

        var waited = Duration.zero
        while waited < budget {
            if finished.value { return true }
            try? await Task.sleep(for: step)
            waited += step
        }

        return finished.value
    }
}

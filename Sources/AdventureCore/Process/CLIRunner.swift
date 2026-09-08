import Darwin
import Foundation

/// What a finished subprocess reports back.
///
/// Note there is no `standardOutput` field, and that is deliberate. SleekBlade's
/// `run_cli` appended every stdout line to a list *while* the handler separately
/// parsed the same line, so a long agentic run was held in memory twice. Here the
/// caller receives lines as they arrive and keeps only what it actually needs.
/// See PRD.md §7 rule 2.
public struct CLIProcessOutcome: Sendable, Equatable {

    /// Why the subprocess stopped.
    ///
    /// A bare `timedOut` flag could not say *what kind* of timeout, and the two
    /// need different sentences: an agent that went silent is a different event
    /// from one that worked past the ceiling, and neither is a cancellation.
    public enum Termination: String, Sendable, Equatable {
        /// Exited on its own, for good or ill.
        case completed
        /// Produced nothing for `idleTimeout`. The heartbeat fired.
        case idle
        /// Still producing, but past the hard ceiling.
        case ceiling
        /// The turn was cancelled — by the user, or by shutdown.
        case cancelled
    }

    public let exitCode: Int32
    public let standardError: String
    public let termination: Termination

    /// Either flavour of timeout. Kept so existing call sites read unchanged.
    public var timedOut: Bool { termination == .idle || termination == .ceiling }

    public var wasCancelled: Bool { termination == .cancelled }

    public init(exitCode: Int32, standardError: String, termination: Termination) {
        self.exitCode = exitCode
        self.standardError = standardError
        self.termination = termination
    }

    public init(exitCode: Int32, standardError: String, timedOut: Bool) {
        self.init(
            exitCode: exitCode,
            standardError: standardError,
            termination: timedOut ? .ceiling : .completed
        )
    }
}

public enum CLIError: Error, Sendable, Equatable {
    case emptyCommand
    case launchFailed(executable: String, reason: String)
}

/// Shared plumbing for every CLI-backed model handler.
///
/// All three handlers need the same things: launch a subprocess, stream its stdout
/// line by line, and hand back the outcome. Keeping that in one place means a fix —
/// timeouts, huge lines, ANSI noise — lands for every backend at once.
public enum CLIRunner {

    /// stderr is diagnostic, never the answer. Cap it so a CLI that decides to
    /// scream cannot cost us memory.
    public static let standardErrorLimit = 64 * 1024

    /// How long a timed-out process gets to exit on SIGTERM before SIGKILL.
    /// SleekBlade went straight to SIGKILL; a grace period lets the CLI flush
    /// whatever it had already produced, which is the whole point of keeping
    /// partial output.
    public static let terminationGrace: Duration = .milliseconds(1500)

    /// After the process we launched has exited, how long to keep reading before
    /// closing our end of the pipe. See `drainStandardOutput` for why this exists.
    public static let orphanDrainGrace: Duration = .milliseconds(250)

    /// How often the watchdog re-checks the activity clock. Cheap: one wakeup a
    /// second against a subprocess that may run for a quarter of an hour.
    public static let watchdogInterval: Duration = .milliseconds(1000)

    /// Runs `command`, delivering stdout lines to `onStdoutLine` as they arrive.
    ///
    /// `onStdoutLine` is called sequentially and never concurrently, so a parser
    /// behind a `Locked` box or an actor needs no further serialisation.
    ///
    /// Two deadlines, and the distinction is the point. `timeout` is a hard
    /// ceiling on the whole run. `idleTimeout` bounds how long the process may
    /// produce **nothing at all** — measured on raw bytes from either pipe, so it
    /// works for prose backends like Copilot exactly as it does for the
    /// stream-json ones, and needs no knowledge of any JSON dialect.
    ///
    /// This exists because a wall clock cannot tell productive work from a hang.
    /// A real incident had an agent emit nothing for five minutes and be killed
    /// by a 300s clock that would equally have killed five minutes of useful
    /// work; the fix is not a longer clock but a clock measuring the right thing.
    ///
    /// On any of timeout, idle or cancellation the process is terminated, but
    /// everything captured beforehand has already been delivered — partial
    /// answers survive, matching SleekBlade.
    public static func run(
        command: [String],
        workingDirectory: String? = nil,
        timeout: Duration? = nil,
        idleTimeout: Duration? = nil,
        environment: [String: String]? = nil,
        onStdoutLine: @escaping @Sendable (String) async -> Void
    ) async throws -> CLIProcessOutcome {
        guard let executable = command.first else { throw CLIError.emptyCommand }

        let process = Process()
        process.executableURL = URL(fileURLWithPath: executable)
        process.arguments = Array(command.dropFirst())
        process.environment = environment ?? ProcessInfo.processInfo.environment

        if let workingDirectory {
            process.currentDirectoryURL = URL(fileURLWithPath: workingDirectory)
        }

        let stdoutPipe = Pipe()
        let stderrPipe = Pipe()
        process.standardOutput = stdoutPipe
        process.standardError = stderrPipe
        process.standardInput = FileHandle.nullDevice

        // Installed before `run()` so it can never miss a fast exit.
        let waiter = ExitWaiter()
        process.terminationHandler = { _ in waiter.signal() }

        do {
            try process.run()
        } catch {
            throw CLIError.launchFailed(
                executable: executable,
                reason: (error as NSError).localizedDescription
            )
        }

        let handle = ProcessBox(process)
        let reason = Locked<CLIProcessOutcome.Termination>(.completed)

        // Last time *any* byte arrived on either pipe. Written from both drains,
        // read by the watchdog, so it is the one piece of shared state here.
        let activity = Locked(ContinuousClock.now)

        let stdoutReader = HandleBox(stdoutPipe.fileHandleForReading)
        let stderrReader = HandleBox(stderrPipe.fileHandleForReading)

        // Both pipes are drained concurrently: an undrained pipe fills up and
        // blocks the child.
        let stdoutLatch = DrainLatch()
        let stderrLatch = DrainLatch()

        let stdoutTask = Task {
            await drainLines(stdoutReader, activity: activity, onLine: onStdoutLine)
            stdoutLatch.signal()
        }
        let stderrTask = Task {
            let captured = await drainAll(stderrReader, limit: standardErrorLimit, activity: activity)
            stderrLatch.signal()
            return captured
        }

        // One watchdog for both deadlines, so exactly one of them can win and
        // the recorded reason is never a race between two tasks.
        let watchdog = Task {
            let started = ContinuousClock.now

            while !Task.isCancelled {
                try? await Task.sleep(for: watchdogInterval)
                guard !Task.isCancelled else { return }

                let now = ContinuousClock.now

                if let idleTimeout, now - activity.value >= idleTimeout {
                    reason.withLock { $0 = .idle }
                } else if let timeout, now - started >= timeout {
                    reason.withLock { $0 = .ceiling }
                } else {
                    continue
                }

                handle.terminate()
                try? await Task.sleep(for: terminationGrace)
                handle.forceKill()
                return
            }
        }

        // Cancellation has to reach the subprocess, not just this task: a turn
        // the user stopped must not leave an agent running against their
        // working directory. `terminate()` snapshots the process tree first, so
        // the orphan sweep below still has something to match on.
        await withTaskCancellationHandler {
            await waiter.wait()
        } onCancel: {
            reason.withLock { $0 = .cancelled }

            // Two-stage, and detached on purpose: this task is already cancelled,
            // so a `Task.sleep` on it would return instantly and collapse the
            // escalation into an immediate kill. SIGINT gives the agent a chance
            // to exit tidily; SIGTERM and then SIGKILL make sure it exits at all.
            handle.interrupt()
            Task.detached {
                try? await Task.sleep(for: terminationGrace)
                handle.terminate()
                try? await Task.sleep(for: terminationGrace)
                handle.forceKill()
            }
        }

        watchdog.cancel()

        // Both pipes are inherited by any grandchild, so both need the bounded
        // wait — stopping only stdout leaves stderr pinned to the orphan and the
        // turn blocked just the same.
        await finishDrain(stdoutTask, reader: stdoutReader, latch: stdoutLatch)
        let standardError = await finishDrain(stderrTask, reader: stderrReader, latch: stderrLatch)

        // Only after a kill, and only after the drains have finished — a
        // grandchild still holding the pipe may have had output worth keeping,
        // and reaping it first would throw that away to save a few hundred
        // milliseconds.
        let termination = reason.value
        if termination != .completed {
            let reaped = await handle.reapOrphans()
            if reaped > 0 {
                FileHandle.standardError.write(
                    Data("swiftblade: reaped \(reaped) orphaned subprocess(es) after \(termination.rawValue)\n".utf8)
                )
            }
        }

        return CLIProcessOutcome(
            exitCode: handle.terminationStatus,
            standardError: standardError,
            termination: termination
        )
    }

    /// Waits for a pipe drain to finish, but not forever.
    ///
    /// The process *we* launched has exited by this point — but a grandchild it
    /// spawned inherited the same pipes, and while that grandchild lives the read
    /// never sees EOF. A killed agent that left a tool subprocess behind would
    /// otherwise block the turn until the orphan finished on its own, which is
    /// exactly the hang a timeout exists to prevent.
    ///
    /// So: give the reader a short grace to collect whatever is still buffered,
    /// then tell it to stop and let it wind down.
    @discardableResult
    private static func finishDrain<T: Sendable>(
        _ task: Task<T, Never>,
        reader: HandleBox,
        latch: DrainLatch
    ) async -> T {
        // Deliberately not a `withTaskGroup` race. A group awaits every child at
        // scope exit, and `Task.value` on a non-throwing task does not observe
        // cancellation — so racing the drain against a sleep inside a group
        // blocks on exactly the drain it was meant to escape.
        if await latch.wait(upTo: orphanDrainGrace) == false {
            reader.stop()
        }

        return await task.value
    }

    // MARK: - Reading

    /// Reads `handle` to EOF, emitting one call per newline-terminated line.
    ///
    /// Hand-rolled rather than `FileHandle.bytes.lines` for two reasons. First,
    /// there must be no line-length ceiling: Python's `StreamReader` caps a line at
    /// 64 KiB and raises past it, and CLI agents routinely print an entire markdown
    /// answer as a single line (PRD.md §4.8). Second, the scan is linear — the
    /// buffer is compacted once per chunk, and not at all while a single enormous
    /// line is still being assembled.
    private static func drainLines(
        _ handle: HandleBox,
        activity: Locked<ContinuousClock.Instant>,
        onLine: @Sendable (String) async -> Void
    ) async {
        var buffer: [UInt8] = []
        var scanned = 0

        while true {
            let chunk = await handle.readChunk()
            if chunk.isEmpty { break }

            // The heartbeat is fed here, on raw bytes, deliberately. Feeding it
            // from parsed events instead would tie it to each CLI's JSON dialect
            // and leave Copilot — which emits prose — with no heartbeat at all.
            activity.withLock { $0 = ContinuousClock.now }

            buffer.append(contentsOf: chunk)

            var lineStart = 0
            var index = scanned
            while index < buffer.count {
                if buffer[index] == UInt8(ascii: "\n") {
                    await onLine(decodeLine(buffer[lineStart..<index]))
                    lineStart = index + 1
                }
                index += 1
            }

            if lineStart > 0 { buffer.removeFirst(lineStart) }
            scanned = buffer.count
        }

        // A final line with no trailing newline is still a line.
        if !buffer.isEmpty {
            await onLine(decodeLine(buffer[buffer.startIndex..<buffer.endIndex]))
        }

        handle.close()
    }

    private static func decodeLine(_ bytes: ArraySlice<UInt8>) -> String {
        var slice = bytes
        if slice.last == UInt8(ascii: "\r") { slice = slice.dropLast() }
        return String(decoding: slice, as: UTF8.self)
    }

    private static func drainAll(
        _ handle: HandleBox,
        limit: Int,
        activity: Locked<ContinuousClock.Instant>
    ) async -> String {
        var buffer: [UInt8] = []

        while true {
            let chunk = await handle.readChunk()
            if chunk.isEmpty { break }

            // stderr counts as activity too: an agent logging progress there and
            // nothing to stdout is working, not hung.
            activity.withLock { $0 = ContinuousClock.now }

            // Keep draining past the cap so the child never blocks on a full
            // pipe — just stop retaining what we will not use.
            if buffer.count < limit {
                buffer.append(contentsOf: chunk.prefix(limit - buffer.count))
            }
        }

        handle.close()
        return String(decoding: buffer, as: UTF8.self)
    }
}

// MARK: - Concurrency shims

/// `Process` and `FileHandle` predate `Sendable`. Both are used here in a
/// deliberately narrow way — terminate, read, close — so the unchecked
/// conformance is confined to these wrappers rather than sprayed at call sites.
private final class ProcessBox: @unchecked Sendable {
    private let process: Process
    private let ownProcessGroup: Bool
    /// The agent's descendants as they were *before* it was signalled. See
    /// `terminate()`.
    private let condemned = Locked<[ProcessTree.Entry]>([])

    init(_ process: Process) {
        self.process = process

        // Best-effort: move the child into its own process group so signals can
        // reach the whole tree rather than just the binary we launched.
        //
        // This races with the child's own `execve` and will often lose (POSIX
        // returns EACCES once the child has exec'd), which is why nothing here
        // depends on it succeeding. Doing it reliably needs `posix_spawn` with
        // `POSIX_SPAWN_SETPGROUP`, which Foundation's `Process` does not expose —
        // and rewriting the launch path was judged too much risk to the CLI
        // contracts for an occasional leak, so the sweep below is the backstop.
        ownProcessGroup = setpgid(process.processIdentifier, process.processIdentifier) == 0
    }

    var terminationStatus: Int32 { process.terminationStatus }

    /// Records the process tree, then signals it. See `condemn()`.
    func terminate() {
        guard process.isRunning else { return }
        condemn()
        signalTree(SIGTERM)
        process.terminate()
    }

    /// SIGINT — what a CLI agent sees as Ctrl-C.
    ///
    /// Used as the first step when a *user* stops a turn, because an agent given
    /// SIGINT will often flush its own state and exit tidily where SIGTERM just
    /// stops it. It is a courtesy, not a guarantee: nothing here can undo a file
    /// the agent has already written, and the escalation follows regardless.
    func interrupt() {
        guard process.isRunning else { return }
        condemn()
        signalTree(SIGINT)
        kill(process.processIdentifier, SIGINT)
    }

    /// Snapshots the descendants once, on whichever signal lands first.
    ///
    /// **Must happen before the signal.** Once the agent dies its children are
    /// reparented to launchd and nothing connects them to this turn; a sweep
    /// afterwards would have nothing to match on. Re-snapshotting on the second
    /// signal of an escalation would capture a tree that is already dying, so the
    /// first snapshot is the one kept. See `ProcessTree`.
    private func condemn() {
        condemned.withLock {
            guard $0.isEmpty else { return }
            $0 = ProcessTree.descendants(of: process.processIdentifier)
        }
    }

    func forceKill() {
        guard process.isRunning else { return }
        signalTree(SIGKILL)
        kill(process.processIdentifier, SIGKILL)
    }

    /// Kills whatever the agent left behind. Returns how many were signalled.
    ///
    /// Only ever called after *we* killed the agent. A process that exited on its
    /// own is not swept: an agent asked to start a dev server may have backgrounded
    /// it deliberately, and reaping that would be destroying work the user asked
    /// for. If we terminated the agent, anything still running is collateral we
    /// created; if it finished by itself, its children are its business.
    func reapOrphans() async -> Int {
        await ProcessTree.reap(condemned.value)
    }

    /// Only ever called when the child leads its own group — never with our own
    /// process group id, which would signal the whole service.
    private func signalTree(_ signalNumber: Int32) {
        guard ownProcessGroup else { return }
        kill(-process.processIdentifier, signalNumber)
    }
}

/// Reads a pipe in a way that can actually be abandoned.
///
/// `FileHandle.read` and `FileHandle.bytes` both block until data or EOF, and
/// closing the descriptor from another thread does not wake them — POSIX makes no
/// such promise, and on Darwin it does not happen. A drain blocked on an orphaned
/// grandchild would therefore ignore every attempt to stop it.
///
/// `poll` with a short timeout gives the loop a chance to notice `stop()` between
/// waits, at the cost of one wakeup every 100 ms while the pipe is idle.
private final class HandleBox: @unchecked Sendable {
    private static let pollIntervalMilliseconds: Int32 = 100
    private static let chunkSize = 64 * 1024

    private let handle: FileHandle
    private let stopped = Locked(false)

    init(_ handle: FileHandle) { self.handle = handle }

    func readChunk() async -> [UInt8] {
        guard !stopped.value else { return [] }

        return await withCheckedContinuation { continuation in
            DispatchQueue.global(qos: .userInitiated).async { [self] in
                continuation.resume(returning: readAvailable())
            }
        }
    }

    private func readAvailable() -> [UInt8] {
        let descriptor = handle.fileDescriptor
        var buffer = [UInt8](repeating: 0, count: Self.chunkSize)

        while true {
            if stopped.value { return [] }

            var descriptors = pollfd(fd: descriptor, events: Int16(POLLIN), revents: 0)
            let ready = poll(&descriptors, 1, Self.pollIntervalMilliseconds)

            if ready < 0 {
                if errno == EINTR { continue }
                return []
            }
            if ready == 0 { continue }   // timed out — re-check `stopped`

            let count = buffer.withUnsafeMutableBytes { raw in
                read(descriptor, raw.baseAddress, Self.chunkSize)
            }

            if count < 0 {
                if errno == EINTR || errno == EAGAIN { continue }
                return []
            }
            if count == 0 { return [] }  // EOF

            return Array(buffer[0..<count])
        }
    }

    /// Asks the reader to give up at its next poll boundary.
    func stop() { stopped.withLock { $0 = true } }

    /// Closes the descriptor. Only called once the drain loop has finished, so it
    /// can never race a `poll` still using the same fd.
    func close() {
        stop()
        try? handle.close()
    }
}

/// One-shot latch signalling that a pipe drain has finished.
private final class DrainLatch: @unchecked Sendable {
    private static let step: Duration = .milliseconds(10)

    private let done = Locked(false)

    func signal() { done.withLock { $0 = true } }

    /// True if the drain finished inside `budget`. Polls rather than suspending
    /// on a continuation so the wait itself is always bounded.
    func wait(upTo budget: Duration) async -> Bool {
        var waited = Duration.zero

        while waited < budget {
            if done.value { return true }
            try? await Task.sleep(for: Self.step)
            waited += Self.step
        }

        return done.value
    }
}

/// Bridges `Process.terminationHandler` to `async`.
///
/// The handler is installed before `run()`, and the latch records an exit that
/// happens before anyone waits — so a process that finishes instantly cannot
/// strand the waiter.
private final class ExitWaiter: @unchecked Sendable {
    private let lock = NSLock()
    private var continuation: CheckedContinuation<Void, Never>?
    private var hasExited = false

    func signal() {
        lock.lock()
        let pending = continuation
        continuation = nil
        hasExited = true
        lock.unlock()
        pending?.resume()
    }

    func wait() async {
        await withCheckedContinuation { continuation in
            lock.lock()
            if hasExited {
                lock.unlock()
                continuation.resume()
                return
            }
            self.continuation = continuation
            lock.unlock()
        }
    }
}

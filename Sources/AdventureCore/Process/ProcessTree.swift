import Darwin
import Foundation

/// Who spawned whom, read straight from the kernel.
///
/// This exists for one job: when a timed-out agent is killed, the tool
/// subprocesses it spawned survive, and on an 8 GB machine a leaked 500 MB
/// process matters (PRD.md §11, Phase 7bis).
///
/// **The tree has to be read while the parent is still alive.** Once the agent
/// dies its children are reparented to launchd, and nothing links them to the turn
/// that started them — a sweep that looks for orphans afterwards has no way to
/// tell them from every other process on the machine. So the order is: snapshot,
/// then kill, then sweep what the snapshot named.
///
/// Reading `sysctl(KERN_PROC_ALL)` rather than shelling out to `ps`: this code
/// runs under launchd where `PATH` cannot be relied on, and spawning a process to
/// clean up processes is a poor trade.
public enum ProcessTree {

    /// One process, identified by more than its pid.
    ///
    /// The start time is not decoration. Pids are recycled, and the gap between
    /// snapshotting a tree and sweeping it is however long the agent took to die —
    /// ample time for a pid to be reused by something innocent. Killing on pid
    /// alone would eventually kill the wrong process, rarely and unreproducibly,
    /// which is the worst kind of bug to own.
    public struct Entry: Sendable, Equatable {
        public let pid: pid_t
        public let parent: pid_t
        public let startedAt: timeval

        public static func == (lhs: Entry, rhs: Entry) -> Bool {
            lhs.pid == rhs.pid
                && lhs.parent == rhs.parent
                && lhs.startedAt.tv_sec == rhs.startedAt.tv_sec
                && lhs.startedAt.tv_usec == rhs.startedAt.tv_usec
        }
    }

    /// Every process on the machine. Empty if the kernel will not say.
    public static func snapshot() -> [Entry] {
        var name: [Int32] = [CTL_KERN, KERN_PROC, KERN_PROC_ALL, 0]

        // Sized, then fetched — and the table can grow in between, so a short
        // retry loop rather than a single attempt that occasionally returns ENOMEM.
        for _ in 0..<3 {
            var size = 0
            guard sysctl(&name, 4, nil, &size, nil, 0) == 0, size > 0 else { return [] }

            let capacity = size / MemoryLayout<kinfo_proc>.stride
            var buffer = [kinfo_proc](repeating: kinfo_proc(), count: capacity)

            let status = buffer.withUnsafeMutableBytes { raw -> Int32 in
                var length = raw.count
                return sysctl(&name, 4, raw.baseAddress, &length, nil, 0)
            }

            guard status == 0 else { continue }

            return buffer.compactMap { entry in
                let pid = entry.kp_proc.p_pid
                guard pid > 0 else { return nil }

                return Entry(
                    pid: pid,
                    parent: entry.kp_eproc.e_ppid,
                    startedAt: entry.kp_proc.p_un.__p_starttime
                )
            }
        }

        return []
    }

    /// Everything descended from `root`, `root` itself excluded.
    ///
    /// Breadth-first over a snapshot taken once, so the whole walk sees a single
    /// consistent view of the process table rather than a moving one.
    public static func descendants(of root: pid_t, in table: [Entry] = snapshot()) -> [Entry] {
        var childrenByParent: [pid_t: [Entry]] = [:]
        for entry in table {
            childrenByParent[entry.parent, default: []].append(entry)
        }

        var found: [Entry] = []
        var seen: Set<pid_t> = [root]
        var frontier: [pid_t] = [root]

        while let parent = frontier.popLast() {
            for child in childrenByParent[parent] ?? [] where !seen.contains(child.pid) {
                seen.insert(child.pid)
                found.append(child)
                frontier.append(child.pid)
            }
        }

        return found
    }

    /// Whether the process at this pid is still the one that was snapshotted.
    ///
    /// The identity check that makes the sweep safe: same pid *and* same start
    /// time. A recycled pid fails it and is left alone.
    public static func isStillRunning(_ entry: Entry, in table: [Entry] = snapshot()) -> Bool {
        table.contains { $0.pid == entry.pid && $0.startedAt.tv_sec == entry.startedAt.tv_sec
            && $0.startedAt.tv_usec == entry.startedAt.tv_usec }
    }

    /// SIGTERMs the survivors, gives them a moment, then SIGKILLs whatever is left.
    ///
    /// Returns how many were actually signalled, which is what the caller logs —
    /// a sweep that reports zero every time is a sweep that is not working, and
    /// that is worth being able to see.
    @discardableResult
    public static func reap(_ entries: [Entry], grace: Duration = .milliseconds(500)) async -> Int {
        guard !entries.isEmpty else { return 0 }

        let ownPID = getpid()
        var signalled = 0

        var table = snapshot()
        let survivors = entries.filter { $0.pid != ownPID && $0.pid > 1 && isStillRunning($0, in: table) }
        guard !survivors.isEmpty else { return 0 }

        for entry in survivors {
            if kill(entry.pid, SIGTERM) == 0 { signalled += 1 }
        }

        try? await Task.sleep(for: grace)

        table = snapshot()
        for entry in survivors where isStillRunning(entry, in: table) {
            kill(entry.pid, SIGKILL)
        }

        return signalled
    }
}

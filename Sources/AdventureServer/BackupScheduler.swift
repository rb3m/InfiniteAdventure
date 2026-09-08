import AdventureCore
import Foundation
import Logging

/// Runs `BackupManager` on a loop for as long as the service is up.
/// Run beside the application in a task group rather than detached, so that when
/// the server stops this stops with it — a copy still writing while the process
/// exits leaves a half-written backup that looks exactly like a good one.
/// ServiceLifecycle's `Service` protocol would express this more directly, but
/// it is only a transitive dependency of Hummingbird here, and declaring a whole
/// package to conform one type is a poor trade against six lines of task group.
///
/// It wakes every `tick` and asks whether a backup is *due*, rather than sleeping
/// for the whole interval. Two reasons, and the second is the one that matters:
/// a long sleep cannot be interrupted politely, and whether a backup is due is a
/// question about the files on disk, so a service restarted every few hours —
/// deploys, reboots, a crash loop — still reaches its interval instead of
/// resetting a timer it never finishes.
public struct BackupScheduler: Sendable {
    let services: Services
    let logger: Logger

    /// How often to ask. Not how often a backup happens.
    static let tick: Duration = .seconds(600)

    public init(services: Services, logger: Logger) {
        self.services = services
        self.logger = logger
    }

    public func run() async throws {
        // The manager is rebuilt on every tick rather than held, so that turning
        // backups off or changing the interval from the Settings page takes
        // effect within ten minutes instead of at the next restart. A scheduler
        // that ignored its own setting until a restart would be a switch that
        // does nothing, which is worse than no switch at all.
        //
        // The first check is immediate: a service down longer than its interval
        // should back up when it comes back rather than wait to notice, and
        // coming back from being down is exactly when a disk is least trusted.
        while !Task.isCancelled {
            let manager = await services.backupManager()
            if manager.isDue() { take(with: manager) }

            do {
                try await Task.sleep(for: Self.tick)
            } catch {
                return  // Cancelled. Nothing in flight, because `take` is synchronous.
            }
        }
    }

    /// Never throws. A backup that fails is a line in the log; a backup that
    /// takes the service down with it has made the problem worse than the one it
    /// was insuring against.
    private func take(with manager: BackupManager) {
        do {
            let result = try manager.run()
            logger.info("Backup taken", metadata: [
                "into": .string(result.directory.lastPathComponent),
                "campaigns": .string("\(result.campaigns.count)"),
                "kilobytes": .string("\(result.bytes / 1024)"),
                "removed": .string("\(result.removed)"),
            ])

            for failure in result.failures {
                logger.warning("A campaign could not be backed up", metadata: ["detail": .string(failure)])
            }
        } catch {
            logger.error("Backup failed", metadata: ["error": .string("\(error)")])
        }
    }
}

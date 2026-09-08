import Foundation

/// Copies of every campaign, taken on a schedule and thinned out behind them.
///
/// Distinct from snapshots, which are a *game* mechanic — one campaign, one turn,
/// there so a scene can be taken back. A backup is an *operational* one: every
/// campaign at once, so a disk that dies or a migration that goes wrong is
/// survivable. They share `SQLiteDatabase.backup(to:)` and nothing else.
///
/// What is copied is the campaign databases and `config.json`, and deliberately
/// not the snapshots or the briefings. Snapshots are already copies — the §8.1
/// ladder keeps up to forty per campaign, so including them would multiply the
/// size of every backup by forty to protect data whose only purpose is to
/// protect other data. Briefings are diagnostic, they belong to turns that have
/// already happened, and losing them costs an investigation rather than a game.
public struct BackupManager: Sendable {
    let dataRoot: DataRoot
    let settings: Configuration.Backups

    public init(dataRoot: DataRoot, settings: Configuration.Backups) {
        self.dataRoot = dataRoot
        self.settings = settings
    }

    public struct Result: Sendable {
        public let directory: URL
        public let campaigns: [String]
        public let bytes: Int
        /// Campaigns that could not be copied, with why. A backup that skips one
        /// corrupt campaign and saves the other nine is worth having; one that
        /// refuses them all because of it is not.
        public let failures: [String]
        public let removed: Int
    }

    // MARK: - Taking one

    /// Copies everything into `backups/<stamp>/`, then applies retention.
    ///
    /// The copy goes through SQLite's backup API rather than the filesystem, for
    /// the same reason a snapshot does: the service holds these databases open in
    /// WAL mode, and copying those bytes while a write is in flight captures a
    /// torn page or a database whose committed data is still in a `-wal` nobody
    /// copied.
    @discardableResult
    public func run(now: Date = Date()) throws -> Result {
        let directory = dataRoot.backups.appendingPathComponent(Self.stamp.string(from: now), isDirectory: true)
        let campaigns = directory.appendingPathComponent("campaigns", isDirectory: true)
        try FileManager.default.createDirectory(at: campaigns, withIntermediateDirectories: true)

        var copied: [String] = []
        var failures: [String] = []

        for slug in dataRoot.campaignIDs() {
            let source = dataRoot.database(for: slug)
            guard FileManager.default.fileExists(atPath: source.path) else { continue }

            let target = campaigns.appendingPathComponent(slug, isDirectory: true)

            do {
                try FileManager.default.createDirectory(at: target, withIntermediateDirectories: true)
                try SQLiteDatabase.copy(from: source, to: target.appendingPathComponent("campaign.sqlite3"))
                copied.append(slug)
            } catch {
                failures.append("\(slug): \(error)")
            }
        }

        // The password hash lives here, so a restore without it is a service
        // that will not start until somebody sets a new one.
        if FileManager.default.fileExists(atPath: dataRoot.configFile.path) {
            try? FileManager.default.copyItem(
                at: dataRoot.configFile,
                to: directory.appendingPathComponent("config.json")
            )
        }

        return Result(
            directory: directory,
            campaigns: copied,
            bytes: Self.size(of: directory),
            failures: failures,
            removed: try prune()
        )
    }

    // MARK: - Listing and thinning

    public struct Entry: Sendable, Equatable {
        public let name: String
        public let takenAt: Date
        public let bytes: Int
        public let campaigns: Int
    }

    /// Newest first.
    public func list() -> [Entry] {
        let manager = FileManager.default
        let contents = (try? manager.contentsOfDirectory(
            at: dataRoot.backups, includingPropertiesForKeys: [.isDirectoryKey]
        )) ?? []

        return contents
            .filter { (try? $0.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) == true }
            .compactMap { url -> Entry? in
                // The directory name is the timestamp, so a listing needs no
                // index file and cannot fall out of step with one.
                guard let taken = Self.stamp.date(from: url.lastPathComponent) else { return nil }
                let campaigns = (try? manager.contentsOfDirectory(
                    atPath: url.appendingPathComponent("campaigns").path
                ))?.count ?? 0

                return Entry(
                    name: url.lastPathComponent,
                    takenAt: taken,
                    bytes: Self.size(of: url),
                    campaigns: campaigns
                )
            }
            .sorted { $0.takenAt > $1.takenAt }
    }

    /// Keeps the newest `settings.keep` and removes the rest.
    @discardableResult
    public func prune() throws -> Int {
        let doomed = list().dropFirst(max(settings.keep, 1))
        for entry in doomed {
            try? FileManager.default.removeItem(at: dataRoot.backups.appendingPathComponent(entry.name))
        }
        return doomed.count
    }

    // MARK: - Whether one is due

    /// True when the newest backup is older than the interval, or there is none.
    ///
    /// Asked of the *files* rather than tracked in memory, which is what makes
    /// the schedule survive a restart. A timer started at launch would mean a
    /// service restarted every few hours — a deploy, a reboot, a crash loop —
    /// never reaching its own interval and never backing anything up at all.
    public func isDue(now: Date = Date()) -> Bool {
        guard settings.enabled else { return false }
        guard let newest = list().first else { return true }
        return now.timeIntervalSince(newest.takenAt) >= Double(settings.intervalHours) * 3600
    }

    // MARK: - Helpers

    /// `20260908-1432`, which sorts lexically and parses back.
    static let stamp: DateFormatter = {
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyyMMdd-HHmm"
        formatter.timeZone = .current
        formatter.locale = Locale(identifier: "en_US_POSIX")
        return formatter
    }()

    static func size(of directory: URL) -> Int {
        let manager = FileManager.default
        guard let walker = manager.enumerator(at: directory, includingPropertiesForKeys: [.fileSizeKey]) else {
            return 0
        }

        var total = 0
        for case let url as URL in walker {
            total += (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
        }
        return total
    }
}

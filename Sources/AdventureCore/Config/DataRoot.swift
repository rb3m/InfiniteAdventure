import Foundation

/// Every path Infinite Adventure writes to, resolved from one configurable root.
///
/// Explicit rather than relative to the working directory, because a launchd
/// service has no meaningful cwd. Inherited wholesale from SwiftBlade, along with
/// the reason it must stay **outside iCloud Drive**: the first access to a synced
/// directory raises a macOS consent dialog, and on a headless server that dialog
/// waits forever for a click that is never coming. A hung syscall looks exactly
/// like a hung model.
public struct DataRoot: Sendable, Equatable {
    public let url: URL

    public static let defaultURL: URL = FileManager.default
        .homeDirectoryForCurrentUser
        .appendingPathComponent("Library/Application Support/InfiniteAdventure", isDirectory: true)

    public init(url: URL = DataRoot.defaultURL) {
        self.url = url
    }

    public init(path: String) {
        self.init(url: URL(fileURLWithPath: (path as NSString).expandingTildeInPath, isDirectory: true))
    }

    public var configFile: URL { url.appendingPathComponent("config.json") }

    /// One directory per campaign, holding its database and its snapshots.
    ///
    /// Per-campaign rather than one shared database, for three reasons that all
    /// matter: full-text search can never leak a fact from one world into
    /// another, deleting a campaign is deleting a directory, and a snapshot is a
    /// single-file copy. See PRD.md §6.1.
    public var campaigns: URL { url.appendingPathComponent("campaigns", isDirectory: true) }

    public func campaign(_ id: String) -> URL {
        campaigns.appendingPathComponent(id, isDirectory: true)
    }

    public func database(for id: String) -> URL {
        campaign(id).appendingPathComponent("campaign.sqlite3")
    }

    /// Rewind points. Retention is `SnapshotStore`'s business, not this file's.
    public func snapshots(for id: String) -> URL {
        campaign(id).appendingPathComponent("snapshots", isDirectory: true)
    }

    /// Every briefing sent to the game master, one file per turn.
    ///
    /// Kept on disk as well as on the turn row because the first question about a
    /// contradictory scene is always *what was the GM actually told*, and reading
    /// a file beats extracting a multi-kilobyte column from SQLite by hand.
    public func briefings(for id: String) -> URL {
        campaign(id).appendingPathComponent("briefings", isDirectory: true)
    }

    /// Creates the directories one campaign needs. Safe to call repeatedly.
    public func createCampaignDirectories(_ id: String) throws {
        for directory in [campaign(id), snapshots(for: id), briefings(for: id)] {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        }
    }

    /// Operational copies of everything, on a schedule. Distinct from a
    /// campaign's `snapshots`, which are a game mechanic — see `BackupManager`.
    public var backups: URL { url.appendingPathComponent("backups", isDirectory: true) }

    public func createDirectories() throws {
        for directory in [url, campaigns, backups] {
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        }
    }

    /// Campaign ids present on disk, sorted. The directory listing is the
    /// authority — there is no index file to fall out of step with it.
    public func campaignIDs() -> [String] {
        let contents = (try? FileManager.default.contentsOfDirectory(
            at: campaigns,
            includingPropertiesForKeys: [.isDirectoryKey]
        )) ?? []

        return contents
            .filter { (try? $0.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) == true }
            .map(\.lastPathComponent)
            .sorted()
    }
}

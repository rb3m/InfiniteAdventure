import Foundation
import Testing

@testable import AdventureCore

/// Scheduled copies of everything. `PRD.md` §10, Phase 7.
private struct Scratch: ~Copyable {
    let dataRoot: DataRoot

    init() {
        dataRoot = DataRoot(url: URL(fileURLWithPath: NSTemporaryDirectory())
            .appendingPathComponent("infinite-backups-\(UUID().uuidString)", isDirectory: true))
    }

    deinit {
        try? FileManager.default.removeItem(at: dataRoot.url)
    }
}

@Suite("Backups")
struct BackupTests {

    private func manager(_ root: DataRoot, keep: Int = 7, hours: Int = 24) -> BackupManager {
        var settings = Configuration.Backups()
        settings.keep = keep
        settings.intervalHours = hours
        return BackupManager(dataRoot: root, settings: settings)
    }

    @Test("A backup copies every campaign, and the config with them")
    func copiesEverything() async throws {
        let scratch = Scratch()
        try scratch.dataRoot.createDirectories()

        for slug in ["gilded", "piddlewick"] {
            let store = try await CampaignStore.open(slug: slug, dataRoot: scratch.dataRoot)
            var character = try await store.character()
            character.name = "someone in \(slug)"
            try await store.save(character)
        }
        try Configuration().save(to: scratch.dataRoot.configFile)

        let result = try manager(scratch.dataRoot).run()

        #expect(result.campaigns.sorted() == ["gilded", "piddlewick"])
        #expect(result.failures.isEmpty)
        #expect(result.bytes > 0)

        // The password hash lives in the config, so a restore without it is a
        // service that will not start until somebody sets a new one.
        #expect(FileManager.default.fileExists(
            atPath: result.directory.appendingPathComponent("config.json").path
        ))
    }

    @Test("A backed-up campaign opens and still knows who it was")
    func backupIsUsable() async throws {
        let scratch = Scratch()
        try scratch.dataRoot.createDirectories()

        let store = try await CampaignStore.open(slug: "gilded", dataRoot: scratch.dataRoot)
        var character = try await store.character()
        character.name = "Sal Vance"
        try await store.save(character)

        // Taken while the store is still open in WAL mode, which is the whole
        // reason this goes through the backup API rather than the filesystem.
        let result = try manager(scratch.dataRoot).run()

        let restoredRoot = DataRoot(url: result.directory)
        let restored = try await CampaignStore.open(slug: "gilded", dataRoot: restoredRoot)
        #expect(try await restored.character().name == "Sal Vance")
    }

    @Test("A backup leaves the snapshots and the briefings behind")
    func skipsSnapshotsAndBriefings() async throws {
        let scratch = Scratch()
        try scratch.dataRoot.createDirectories()

        let store = try await CampaignStore.open(slug: "gilded", dataRoot: scratch.dataRoot)
        for turn in 1...5 { try await store.takeSnapshot(turn: turn) }
        try "a briefing".write(
            to: scratch.dataRoot.briefings(for: "gilded").appendingPathComponent("0001.txt"),
            atomically: true, encoding: .utf8
        )

        let result = try manager(scratch.dataRoot).run()
        let campaign = result.directory
            .appendingPathComponent("campaigns", isDirectory: true)
            .appendingPathComponent("gilded", isDirectory: true)

        // Snapshots are already copies. The §8.1 ladder keeps up to forty per
        // campaign, so including them would multiply every backup by forty to
        // protect data whose only job is protecting other data.
        let contents = try FileManager.default.contentsOfDirectory(atPath: campaign.path)
        #expect(contents == ["campaign.sqlite3"])
    }

    @Test("Retention keeps the newest and removes the rest")
    func retention() throws {
        let scratch = Scratch()
        try scratch.dataRoot.createDirectories()

        // Written by hand so the timestamps are distinct — a real run inside one
        // minute would land them all in the same directory.
        for day in 1...10 {
            let stamp = BackupManager.stamp.string(
                from: Date(timeIntervalSince1970: Double(day) * 86_400)
            )
            try FileManager.default.createDirectory(
                at: scratch.dataRoot.backups.appendingPathComponent(stamp)
                    .appendingPathComponent("campaigns"),
                withIntermediateDirectories: true
            )
        }

        let backups = manager(scratch.dataRoot, keep: 3)
        #expect(backups.list().count == 10)
        #expect(try backups.prune() == 7)

        let left = backups.list()
        #expect(left.count == 3)
        // Newest first, and the newest three are the ones kept.
        #expect(left.first!.takenAt > left.last!.takenAt)
    }

    @Test("A directory that is not a timestamp is not a backup")
    func listIgnoresStrangers() throws {
        let scratch = Scratch()
        try scratch.dataRoot.createDirectories()
        try FileManager.default.createDirectory(
            at: scratch.dataRoot.backups.appendingPathComponent("notes"),
            withIntermediateDirectories: true
        )

        // The directory name *is* the record, so there is no index file to fall
        // out of step with — but that means anything else in there must be
        // ignored rather than counted and, worse, pruned.
        #expect(manager(scratch.dataRoot).list().isEmpty)
    }

    @Test("Whether a backup is due is asked of the disk, not of a timer")
    func dueness() throws {
        let scratch = Scratch()
        try scratch.dataRoot.createDirectories()

        let backups = manager(scratch.dataRoot, hours: 24)
        #expect(backups.isDue(), "with none at all, one is due")

        let now = Date(timeIntervalSince1970: 1_700_000_000)
        try FileManager.default.createDirectory(
            at: scratch.dataRoot.backups.appendingPathComponent(BackupManager.stamp.string(from: now)),
            withIntermediateDirectories: true
        )

        #expect(!backups.isDue(now: now.addingTimeInterval(3600)))
        #expect(backups.isDue(now: now.addingTimeInterval(25 * 3600)))

        // This is what makes the schedule survive a restart. A timer started at
        // launch would mean a service restarted every few hours — deploys,
        // reboots, a crash loop — never reaching its interval at all.
        var off = Configuration.Backups()
        off.enabled = false
        #expect(!BackupManager(dataRoot: scratch.dataRoot, settings: off).isDue())
    }

    @Test("An absurd interval or retention is clamped rather than obeyed")
    func clampsSettings() {
        var settings = Configuration.Backups()
        settings.intervalHours = 0
        settings.keep = 100_000

        let clamped = settings.clamped()
        #expect(clamped.intervalHours == 1, "an interval of zero is a backup every tick, forever")
        #expect(clamped.keep == 90)
    }
}

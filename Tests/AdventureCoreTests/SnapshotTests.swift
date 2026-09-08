import Foundation
import Testing

@testable import AdventureCore

/// Snapshots, the retention ladder, and rewind. `PRD.md` §8.1.
///
/// Every test here goes through real files, because a snapshot *is* a file and
/// the questions worth asking — does restoring reach a live connection, does a
/// prune take the bytes as well as the row — are not answerable in memory.
private struct Scratch: ~Copyable {
    let dataRoot: DataRoot

    init() {
        dataRoot = DataRoot(url: URL(fileURLWithPath: NSTemporaryDirectory())
            .appendingPathComponent("infinite-snapshots-\(UUID().uuidString)", isDirectory: true))
    }

    deinit {
        try? FileManager.default.removeItem(at: dataRoot.url)
    }
}

@Suite("Snapshots and rewind")
struct SnapshotTests {

    // MARK: - The ladder

    @Test("The retention ladder keeps what PRD.md 8.1 says it keeps")
    func ladder() {
        let retention = Configuration.Snapshots()   // 20 recent, every 10th, 200 strided
        let latest = 500

        func keeps(_ turn: Int, kind: String = "turn") -> Bool {
            retention.keeps(Snapshot(turn: turn, file: "", kind: kind), latestTurn: latest)
        }

        // Every turn for the last 20.
        #expect(keeps(500))
        #expect(keeps(481))
        // 480 is 20 back, which is outside "the last 20" — but it is a multiple
        // of 10 and inside 200, so the second rung catches it.
        #expect(keeps(480))
        #expect(!keeps(479))

        // Every 10th for the last 200.
        #expect(keeps(310))
        #expect(!keeps(311))

        // Beyond that, nothing — except a chapter, which outranks the whole ladder.
        #expect(!keeps(300))
        #expect(!keeps(10))
        #expect(keeps(10, kind: "chapter"))
        #expect(keeps(1, kind: "chapter"))
    }

    // MARK: - Taking and restoring

    @Test("Restoring puts back the world as it was, through the open connection")
    func restoreReachesLiveConnection() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "ravensmoor", dataRoot: scratch.dataRoot)

        var character = try await store.character()
        character.name = "Kestrel"
        character.hp = 44
        try await store.save(character)

        try await store.takeSnapshot(turn: 7)

        character.name = "Kestrel"
        character.hp = 3
        try await store.save(character)
        #expect(try await store.character().hp == 3)

        _ = try await store.rewind(to: 7)

        // The same actor, the same SQLite connection, opened before the restore.
        // If the restore had gone through the filesystem this would still read 3.
        #expect(try await store.character().hp == 44)
    }

    @Test("A rewind says what it discarded, and reports it from before the restore")
    func rewindReportsWhatItCost() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "ravensmoor", dataRoot: scratch.dataRoot)

        for n in 1...4 {
            var turn = Turn(n: n)
            turn.summary = "turn \(n) happened"
            try await store.record(turn)
        }
        try await store.takeSnapshot(turn: 3)
        // Turns 3 and 4 exist in the database but not in the snapshot, which was
        // taken as if before turn 3 — the shape a real rewind restores into.

        let rewound = try await store.rewind(to: 3)

        #expect(rewound.to == 3)
        #expect(rewound.discardedTurns == [3, 4])
        #expect(rewound.discardedSummaries.contains("turn 4 happened"))
    }

    @Test("Rewinding discards the snapshots after it, and keeps its own")
    func rewindClearsTheFuture() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "ravensmoor", dataRoot: scratch.dataRoot)

        for n in 1...5 { try await store.takeSnapshot(turn: n) }
        _ = try await store.rewind(to: 3)

        let left = try await store.snapshots().map(\.turn)
        // 4 and 5 described a future that no longer happened. 3 stays, because
        // it is the world the player has just landed in.
        #expect(left == [3, 2, 1])

        let files = try FileManager.default
            .contentsOfDirectory(atPath: scratch.dataRoot.snapshots(for: "ravensmoor").path)
            .sorted()
        #expect(files == ["0001.sqlite3", "0002.sqlite3", "0003.sqlite3"])
    }

    @Test("Re-taking a turn's snapshot replaces it rather than adding a second")
    func retakeIsAnUpsert() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "ravensmoor", dataRoot: scratch.dataRoot)

        try await store.takeSnapshot(turn: 12)
        try await store.takeSnapshot(turn: 12)

        #expect(try await store.snapshots().count == 1)
    }

    @Test("A chapter snapshot is a promotion, not a second copy")
    func chapterIsAPromotion() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "ravensmoor", dataRoot: scratch.dataRoot)

        try await store.takeSnapshot(turn: 48)
        try await store.markSnapshot(turn: 48, as: "chapter")

        let snapshots = try await store.snapshots()
        #expect(snapshots.count == 1)
        #expect(snapshots.first?.kind == "chapter")
    }

    // MARK: - Letting them go

    @Test("Pruning takes the file as well as the row")
    func pruneRemovesFiles() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "ravensmoor", dataRoot: scratch.dataRoot)

        for n in 1...30 { try await store.takeSnapshot(turn: n) }
        try await store.markSnapshot(turn: 1, as: "chapter")

        let removed = try await store.pruneSnapshots(Configuration.Snapshots(), latestTurn: 30)

        let kept = try await store.snapshots().map(\.turn).sorted()
        // The last 20 (11-30), every 10th inside 200 (10, 20, 30), and the
        // chapter at 1 whatever its age.
        #expect(kept == [1, 10] + Array(11...30))
        #expect(removed == 30 - kept.count)

        let files = try FileManager.default
            .contentsOfDirectory(atPath: scratch.dataRoot.snapshots(for: "ravensmoor").path)
        #expect(files.count == kept.count, "the bytes should go with the row")
    }

    @Test("A prune with nothing to remove is not a prune that removes everything")
    func pruneIsNotAWipe() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "ravensmoor", dataRoot: scratch.dataRoot)

        for n in 1...5 { try await store.takeSnapshot(turn: n) }

        #expect(try await store.pruneSnapshots(Configuration.Snapshots(), latestTurn: 5) == 0)
        #expect(try await store.snapshots().count == 5)
    }

    // MARK: - The one that would be catastrophic

    @Test("Restoring from a path that is not there is refused, not obeyed")
    func missingSnapshotDoesNotWipeTheCampaign() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "ravensmoor", dataRoot: scratch.dataRoot)

        var character = try await store.character()
        character.name = "Kestrel"
        try await store.save(character)

        // SQLITE_OPEN_CREATE is in the open flags, so without the existence check
        // this creates an empty database and copies it over a real campaign.
        let nowhere = scratch.dataRoot.snapshots(for: "ravensmoor").appendingPathComponent("9999.sqlite3")
        await #expect(throws: SQLiteError.self) {
            try await store.restore(from: nowhere)
        }

        #expect(try await store.character().name == "Kestrel", "the campaign must still be there")
    }

    @Test("Rewinding to a turn with no snapshot says so rather than doing something")
    func rewindWithoutASnapshot() async throws {
        let scratch = Scratch()
        let store = try await CampaignStore.open(slug: "ravensmoor", dataRoot: scratch.dataRoot)

        try await store.takeSnapshot(turn: 2)

        await #expect(throws: CampaignStore.RewindError.self) {
            _ = try await store.rewind(to: 40)
        }
        #expect(try await store.snapshots().count == 1, "a refused rewind changes nothing")
    }
}

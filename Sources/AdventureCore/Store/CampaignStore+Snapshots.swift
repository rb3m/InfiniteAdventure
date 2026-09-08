import Foundation

/// Rewind points: taking one, listing them, restoring one, and letting old ones
/// go. `PRD.md` §8.1.
///
/// A snapshot is a whole campaign database, so this file is deliberately the
/// only place that knows a campaign is a file at all — everything else in the
/// store speaks in rows.
extension CampaignStore {

    // MARK: - Taking one

    /// Copies the campaign as it stands into `snapshots/NNNN.sqlite3`.
    ///
    /// `turn` is the turn this is the world *before*, so restoring it takes that
    /// turn back. Re-taking a snapshot for the same turn overwrites it, which is
    /// what should happen when a turn is replayed after a rewind: the second
    /// attempt's starting point is the same world, and two rows claiming to be
    /// turn 12 would make the list a puzzle.
    @discardableResult
    public func takeSnapshot(turn: Int, kind: String = "turn") async throws -> Snapshot {
        let name = String(format: "%04d.sqlite3", turn)
        let file = "snapshots/\(name)"
        let url = dataRoot.snapshots(for: slug).appendingPathComponent(name)
        let now = Date()

        try await backup(to: url)

        try await write { database in
            try database.prepare("""
                INSERT INTO snapshots (turn, file, kind, created_at) VALUES (?, ?, ?, ?)
                ON CONFLICT (turn) DO UPDATE SET
                    file = excluded.file, kind = excluded.kind, created_at = excluded.created_at;
                """)
                .bind(turn, at: 1)
                .bind(file, at: 2)
                .bind(kind, at: 3)
                .bind(Self.timestamp(now), at: 4)
                .run()
        }

        return Snapshot(turn: turn, file: file, kind: kind, createdAt: now)
    }

    /// Promotes an existing snapshot to a kind retention will not thin out.
    ///
    /// Separate from taking one because a chapter boundary lands on a turn that
    /// already has a snapshot; copying the database a second time to change one
    /// word would be a waste of the largest write the turn makes.
    public func markSnapshot(turn: Int, as kind: String) async throws {
        try await write { database in
            try database.prepare("UPDATE snapshots SET kind = ? WHERE turn = ?;")
                .bind(kind, at: 1)
                .bind(turn, at: 2)
                .run()
        }
    }

    // MARK: - Reading them

    /// Newest first, which is the order a rewind control offers them.
    public func snapshots() async throws -> [Snapshot] {
        try await read { database in
            let statement = try database.prepare("""
                SELECT id, turn, file, kind, created_at FROM snapshots ORDER BY turn DESC;
                """)

            var results: [Snapshot] = []
            while try statement.step() { results.append(Self.snapshot(from: statement)) }
            return results
        }
    }

    public func snapshot(turn: Int) async throws -> Snapshot? {
        try await read { database in
            let statement = try database.prepare("""
                SELECT id, turn, file, kind, created_at FROM snapshots WHERE turn = ?;
                """)
                .bind(turn, at: 1)

            return try statement.step() ? Self.snapshot(from: statement) : nil
        }
    }

    // MARK: - Restoring one

    /// Puts the world back to how it was before `turn`, and returns what was
    /// thrown away.
    ///
    /// The order matters and is the opposite of the intuitive one: the summary of
    /// what is about to be discarded is read *first*, because after the restore
    /// those rows are gone and there would be nothing left to report. A rewind
    /// that cannot say what it cost is a rewind nobody will dare use.
    ///
    /// The snapshot file itself survives, along with every snapshot older than
    /// it. The newer ones do not: they describe a future that no longer happened,
    /// and leaving them in the list would offer the player a "forward" that
    /// restores rows the current database has never seen.
    public func rewind(to turn: Int) async throws -> Rewound {
        guard let snapshot = try await snapshot(turn: turn) else {
            throw RewindError.noSnapshot(turn)
        }

        let discarded = try await recentTurns(limit: 500).filter { $0.n >= turn }
        let known = try await snapshots()
        let url = dataRoot.campaign(slug).appendingPathComponent(snapshot.file)

        // Before the restore, while the rows naming these files are still there.
        // Everything after the restored point described a future that no longer
        // happened. The snapshot for `turn` itself stays: it is the world the
        // player has just landed in, and replaying the turn wants it.
        for stale in known where stale.turn > turn { removeFiles(of: stale) }

        try await restore(from: url)

        // The snapshots table is *inside* the database being restored, so the
        // restore rolls the list of rewind points back along with the world — and
        // further back than the truth, because a snapshot's row is written after
        // its file is copied and so is never present in its own file. Restoring
        // turn 3 landed in a world that had never heard of snapshot 3, which is
        // the one the player is standing in.
        //
        // So the list is rebuilt from what was known a moment ago rather than
        // read back from the restored rows. The files on disk are the real
        // record; this table is an index of them, and an index must not be
        // rewound by the thing it indexes.
        let surviving = known.filter { $0.turn <= turn }
        try await write { database in
            try database.execute("DELETE FROM snapshots;")

            for entry in surviving {
                try database
                    .prepare("INSERT INTO snapshots (turn, file, kind, created_at) VALUES (?, ?, ?, ?);")
                    .bind(entry.turn, at: 1)
                    .bind(entry.file, at: 2)
                    .bind(entry.kind, at: 3)
                    .bind(Self.timestamp(entry.createdAt), at: 4)
                    .run()
            }
        }

        return Rewound(
            to: turn,
            discardedTurns: discarded.map(\.n),
            discardedSummaries: discarded.map { $0.summary.isEmpty ? $0.playerInput : $0.summary }
        )
    }

    public struct Rewound: Sendable, Equatable {
        public let to: Int
        public let discardedTurns: [Int]
        public let discardedSummaries: [String]
    }

    public enum RewindError: Error, CustomStringConvertible {
        case noSnapshot(Int)

        public var description: String {
            switch self {
            case .noSnapshot(let turn):
                return "There is no snapshot for turn \(turn) — it has been thinned out, or that turn was never played."
            }
        }
    }

    // MARK: - Letting them go

    /// The §8.1 ladder: every turn for the last `recent`, every
    /// `strideInterval`th turn for the last `strided`, chapters forever.
    ///
    /// Returns how many were removed, because a retention pass that silently
    /// does nothing and a retention pass that silently deletes everything look
    /// identical from the outside.
    @discardableResult
    public func pruneSnapshots(_ retention: Configuration.Snapshots, latestTurn: Int) async throws -> Int {
        var removed = 0

        for snapshot in try await snapshots() where !retention.keeps(snapshot, latestTurn: latestTurn) {
            try await forgetSnapshot(turn: snapshot.turn)
            removed += 1
        }

        return removed
    }

    /// Deletes the file and the row, in that order and tolerantly.
    ///
    /// A missing file is not an error: the row is the record and the file is the
    /// payload, and a snapshot whose file somebody removed by hand should still
    /// disappear from the list rather than jamming every prune after it.
    private func forgetSnapshot(turn: Int) async throws {
        if let snapshot = try await snapshot(turn: turn) { removeFiles(of: snapshot) }

        try await write { database in
            try database.prepare("DELETE FROM snapshots WHERE turn = ?;").bind(turn, at: 1).run()
        }
    }

    /// The database and any side-cars.
    ///
    /// `backup(to:)` leaves a snapshot in rollback-journal mode precisely so
    /// there are none, but a file written by an older build or interrupted
    /// mid-write can still have them — and a `-wal` left beside a deleted
    /// database is worse than clutter, because the next file to take that name
    /// would be opened with it.
    private func removeFiles(of snapshot: Snapshot) {
        let base = dataRoot.campaign(slug).appendingPathComponent(snapshot.file).path
        for path in [base, base + "-wal", base + "-shm", base + "-journal"] {
            try? FileManager.default.removeItem(atPath: path)
        }
    }

    private static func snapshot(from statement: SQLiteStatement) -> Snapshot {
        Snapshot(
            id: statement.int(at: 0),
            turn: statement.int(at: 1),
            file: statement.text(at: 2),
            kind: statement.text(at: 3),
            createdAt: CampaignStore.date(statement.text(at: 4))
        )
    }
}

extension Configuration.Snapshots {
    /// Whether the ladder keeps this one, given where the campaign has got to.
    ///
    /// Stated as a predicate on one snapshot rather than as a query, so the rule
    /// can be read and tested without a database. The order is deliberate: a
    /// chapter is kept whatever else is true of it.
    public func keeps(_ snapshot: Snapshot, latestTurn: Int) -> Bool {
        if snapshot.kind == "chapter" { return true }

        let age = latestTurn - snapshot.turn
        if age < recent { return true }
        if age < strided && snapshot.turn % strideInterval == 0 { return true }
        return false
    }
}

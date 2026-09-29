import Foundation

/// Questions asked of the game master out of character, and its answers.
///
/// Every read here is ordered by `(after_turn, id)`, which is reading order
/// rather than insertion order — an aside belongs after the turn it followed,
/// and there can be several after the same one.
///
/// Nothing in this file touches `search`. That is the point of the table: see
/// `Aside` and the version 3 migration.
extension CampaignStore {

    public func record(_ aside: Aside) async throws {
        try await write { database in
            try database.prepare("""
                INSERT INTO asides (after_turn, question, answer, status, elapsed_ms, created_at, kind)
                VALUES (?, ?, ?, ?, ?, ?, ?);
                """)
                .bind(aside.afterTurn, at: 1)
                .bind(aside.question, at: 2)
                .bind(aside.answer, at: 3)
                .bind(aside.status, at: 4)
                .bind(aside.elapsedMilliseconds, at: 5)
                .bind(Self.timestamp(aside.createdAt), at: 6)
                .bind(aside.kind.rawValue, at: 7)
                .run()
        }
    }

    /// The asides still standing between the last turn and now.
    ///
    /// This is what the next briefing quotes back, and the reason it is bounded
    /// by turn rather than by count: once a real turn has been played, whatever
    /// was asked before it has either been overtaken by the scene or was never
    /// about the world at all. `limit` is the guard against a player who asks
    /// forty questions before moving — the newest are the ones kept, because
    /// those are the ones the game master would be caught contradicting.
    ///
    /// Narrowed to one kind, because the two go to different briefings. A question
    /// about particles quoted at the game master would arrive under a heading that
    /// means "you said this about the world a minute ago" — the same mistake the FTS
    /// exclusions exist to prevent, one layer up.
    public func pendingAsides(
        after turn: Int, kind: Aside.Kind = .world, limit: Int = 6
    ) async throws -> [Aside] {
        try await read { database in
            let statement = try database.prepare("""
                \(Self.asideColumns)
                 WHERE after_turn >= ? AND kind = ? ORDER BY after_turn DESC, id DESC LIMIT ?;
                """)
                .bind(turn, at: 1)
                .bind(kind.rawValue, at: 2)
                .bind(limit, at: 3)

            var results: [Aside] = []
            while try statement.step() { results.append(Self.aside(from: statement)) }
            return results.reversed()
        }
    }

    /// Asides from `turn` onwards, oldest first. What the history shows.
    public func asides(from turn: Int) async throws -> [Aside] {
        try await read { database in
            let statement = try database.prepare("""
                \(Self.asideColumns) WHERE after_turn >= ? ORDER BY after_turn, id;
                """)
                .bind(turn, at: 1)

            var results: [Aside] = []
            while try statement.step() { results.append(Self.aside(from: statement)) }
            return results
        }
    }

    /// Every aside there is, oldest first. For an export.
    public func allAsides() async throws -> [Aside] {
        try await read { database in
            let statement = try database.prepare("\(Self.asideColumns) ORDER BY after_turn, id;")

            var results: [Aside] = []
            while try statement.step() { results.append(Self.aside(from: statement)) }
            return results
        }
    }

    private static let asideColumns = """
        SELECT id, after_turn, question, answer, status, elapsed_ms, created_at, kind FROM asides
        """

    private static func aside(from statement: SQLiteStatement) -> Aside {
        var aside = Aside(afterTurn: statement.int(at: 1), question: statement.text(at: 2))
        aside.id = statement.int(at: 0)
        aside.answer = statement.text(at: 3)
        aside.status = statement.text(at: 4)
        aside.elapsedMilliseconds = statement.int(at: 5)
        aside.createdAt = date(statement.text(at: 6))
        // An unknown kind reads as `world`, which is the safe direction: a language
        // question briefed at the game master is noise, where a world question kept
        // *out* of its briefing is the contradiction the quoting exists to prevent.
        aside.kind = Aside.Kind(rawValue: statement.text(at: 7)) ?? .world
        return aside
    }
}

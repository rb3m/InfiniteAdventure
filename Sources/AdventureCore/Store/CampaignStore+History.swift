import Foundation

/// Turns, checks, events, recaps, and the recall query that reads them back.
extension CampaignStore {

    // MARK: - Turns

    public func record(_ turn: Turn) async throws {
        try await write { database in
            try database.prepare("""
                INSERT INTO turns (n, player_input, narration, summary, delta_json, briefing_file,
                                   status, warnings, chapter, elapsed_ms, created_at, corrections)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (n) DO UPDATE SET
                    player_input = excluded.player_input, narration = excluded.narration,
                    summary = excluded.summary, delta_json = excluded.delta_json,
                    briefing_file = excluded.briefing_file, status = excluded.status,
                    warnings = excluded.warnings, elapsed_ms = excluded.elapsed_ms,
                    corrections = excluded.corrections;
                """)
                .bind(turn.n, at: 1)
                .bind(turn.playerInput, at: 2)
                .bind(turn.narration, at: 3)
                .bind(turn.summary, at: 4)
                .bind(turn.deltaJSON, at: 5)
                .bind(turn.briefingFile, at: 6)
                .bind(turn.status, at: 7)
                .bind(Self.encode(turn.warnings), at: 8)
                .bind(turn.chapter, at: 9)
                .bind(turn.elapsedMilliseconds, at: 10)
                .bind(Self.timestamp(turn.createdAt), at: 11)
                .bind(Self.encodeJSON(turn.corrections), at: 12)
                .run()

            // Narration is indexed under the turn's own summary as its name, so a
            // hit can be shown as "turn 47: failed to pick the vault lock" without
            // a second lookup.
            try database.prepare("DELETE FROM search WHERE ref = ?;")
                .bind("turn:\(turn.n)", at: 1)
                .run()
            try database.prepare("INSERT INTO search (ref, kind, name, body) VALUES (?, 'turn', ?, ?);")
                .bind("turn:\(turn.n)", at: 1)
                .bind(turn.summary, at: 2)
                .bind(turn.narration, at: 3)
                .run()
        }
    }

    /// An inclusive range of turns, oldest first. What a recap is folded out of.
    public func turns(from: Int, to: Int) async throws -> [Turn] {
        try await read { database in
            let statement = try database.prepare("""
                SELECT n, player_input, narration, summary, delta_json, briefing_file,
                       status, warnings, chapter, elapsed_ms, created_at, corrections
                FROM turns WHERE n BETWEEN ? AND ? ORDER BY n;
                """)
                .bind(from, at: 1)
                .bind(to, at: 2)

            var results: [Turn] = []
            while try statement.step() { results.append(Self.turn(from: statement)) }
            return results
        }
    }

    /// The most recent turns, oldest first — the order they are quoted in.
    public func recentTurns(limit: Int) async throws -> [Turn] {
        try await read { database in
            let statement = try database.prepare("""
                SELECT n, player_input, narration, summary, delta_json, briefing_file,
                       status, warnings, chapter, elapsed_ms, created_at, corrections
                FROM turns ORDER BY n DESC LIMIT ?;
                """)
                .bind(limit, at: 1)

            var results: [Turn] = []
            while try statement.step() { results.append(Self.turn(from: statement)) }
            return results.reversed()
        }
    }

    public func turn(_ n: Int) async throws -> Turn? {
        try await read { database in
            let statement = try database.prepare("""
                SELECT n, player_input, narration, summary, delta_json, briefing_file,
                       status, warnings, chapter, elapsed_ms, created_at, corrections
                FROM turns WHERE n = ?;
                """)
                .bind(n, at: 1)

            guard try statement.step() else { return nil }
            return Self.turn(from: statement)
        }
    }

    // MARK: - Checks

    /// The audit trail. Every roll lands here with everything needed to recompute
    /// it, which is what makes "the server resolves, the GM narrates" a claim that
    /// can be checked rather than merely intended.
    public func record(_ check: CheckRecord) async throws {
        try await write { database in
            try database.prepare("""
                INSERT INTO checks (turn, slot, stat, tier, what, roll, modifier, dc, margin, succeeded)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                """)
                .bind(check.turn, at: 1)
                .bind(check.slot, at: 2)
                .bind(check.stat.rawValue, at: 3)
                .bind(check.tier.rawValue, at: 4)
                .bind(check.what, at: 5)
                .bind(check.roll, at: 6)
                .bind(check.modifier, at: 7)
                .bind(check.dc, at: 8)
                .bind(check.margin, at: 9)
                .bind(check.succeeded, at: 10)
                .run()
        }
    }

    public func checks(turn: Int) async throws -> [CheckRecord] {
        try await read { database in
            let statement = try database.prepare("""
                SELECT turn, slot, stat, tier, what, roll, modifier, dc, margin, succeeded
                FROM checks WHERE turn = ? ORDER BY slot;
                """)
                .bind(turn, at: 1)

            var results: [CheckRecord] = []
            while try statement.step() { results.append(Self.check(from: statement)) }
            return results
        }
    }

    private static func check(from statement: SQLiteStatement) -> CheckRecord {
        CheckRecord(
            turn: statement.int(at: 0),
            slot: statement.int(at: 1),
            stat: Stat(rawValue: statement.text(at: 2)) ?? .might,
            tier: Tier(rawValue: statement.text(at: 3)) ?? .standard,
            what: statement.text(at: 4),
            roll: statement.int(at: 5),
            modifier: statement.int(at: 6),
            dc: statement.int(at: 7),
            margin: statement.int(at: 8),
            succeeded: statement.bool(at: 9)
        )
    }

    // MARK: - Events

    public func record(_ event: WorldEvent) async throws {
        try await write { database in
            try database.prepare("""
                INSERT INTO events (turn, kind, description, location_id, participants)
                VALUES (?, ?, ?, ?, ?);
                """)
                .bind(event.turn, at: 1)
                .bind(event.kind, at: 2)
                .bind(event.description, at: 3)
                .bind(event.locationID, at: 4)
                .bind(Self.encode(event.participants), at: 5)
                .run()

            try database.prepare("INSERT INTO search (ref, kind, name, body) VALUES (?, 'event', ?, ?);")
                .bind("event:\(event.turn):\(event.kind)", at: 1)
                .bind(event.kind, at: 2)
                .bind(event.description, at: 3)
                .run()
        }
    }

    /// Every check there is, oldest first. For an export; the game itself only
    /// ever wants one turn's worth.
    public func allChecks() async throws -> [CheckRecord] {
        try await read { database in
            let statement = try database.prepare("""
                SELECT turn, slot, stat, tier, what, roll, modifier, dc, margin, succeeded
                FROM checks ORDER BY turn, slot;
                """)

            var results: [CheckRecord] = []
            while try statement.step() { results.append(Self.check(from: statement)) }
            return results
        }
    }

    public func events(limit: Int = 20) async throws -> [WorldEvent] {
        try await read { database in
            let statement = try database.prepare("""
                SELECT turn, kind, description, location_id, participants
                FROM events ORDER BY turn DESC LIMIT ?;
                """)
                .bind(limit, at: 1)

            var results: [WorldEvent] = []
            while try statement.step() {
                results.append(WorldEvent(
                    turn: statement.int(at: 0),
                    kind: statement.text(at: 1),
                    description: statement.text(at: 2),
                    locationID: statement.text(at: 3),
                    participants: Self.decodeStrings(statement.text(at: 4))
                ))
            }
            return results
        }
    }

    // MARK: - Recaps

    public func save(_ recap: Recap) async throws {
        try await write { database in
            try database.prepare("""
                INSERT INTO recaps (kind, from_turn, to_turn, text) VALUES (?, ?, ?, ?)
                ON CONFLICT (kind, from_turn, to_turn) DO UPDATE SET text = excluded.text;
                """)
                .bind(recap.kind, at: 1)
                .bind(recap.fromTurn, at: 2)
                .bind(recap.toTurn, at: 3)
                .bind(recap.text, at: 4)
                .run()
        }
    }

    /// Every recap there is, oldest first, chapters before windows. What the
    /// `Chronicler` reads to work out what it still owes.
    public func allRecaps() async throws -> [Recap] {
        try await read { database in
            let statement = try database.prepare("""
                SELECT kind, from_turn, to_turn, text FROM recaps
                ORDER BY CASE kind WHEN 'chapter' THEN 0 ELSE 1 END, from_turn;
                """)

            var results: [Recap] = []
            while try statement.step() { results.append(Self.recap(from: statement)) }
            return results
        }
    }

    /// Recaps worth showing when `firstVerbatimTurn` onwards is being quoted in
    /// full. Oldest first, chapters before windows — the long view before the
    /// near view, which is the order a briefing reads them.
    ///
    /// The test is on where a recap *starts*, not where it ends, and that
    /// distinction is load-bearing. A window covering turns 1–12 overlaps the
    /// three verbatim turns at 10–12 — but it also covers 1 to 9, and nothing
    /// else in the briefing does. Excluding it to avoid three lines of overlap
    /// silently drops nine turns of story, which was exactly the hole the first
    /// real fold fell into: the recap was written, the story dialog showed it,
    /// and the briefing for the next turn did not contain it.
    ///
    /// A window already folded into a chapter is left out. Both are kept in the
    /// table — the record is append-only and a rewind may want the finer grain
    /// back — but showing both to the game master would spend the budget saying
    /// the same thing twice, at two resolutions, which is the exact cost folding
    /// exists to avoid.
    public func recaps(before firstVerbatimTurn: Int) async throws -> [Recap] {
        try await read { database in
            let statement = try database.prepare("""
                SELECT kind, from_turn, to_turn, text FROM recaps
                WHERE from_turn < ?
                  AND (kind = 'chapter'
                       OR from_turn > COALESCE((SELECT MAX(to_turn) FROM recaps WHERE kind = 'chapter'), 0))
                ORDER BY CASE kind WHEN 'chapter' THEN 0 ELSE 1 END, from_turn;
                """)
                .bind(firstVerbatimTurn, at: 1)

            var results: [Recap] = []
            while try statement.step() { results.append(Self.recap(from: statement)) }
            return results
        }
    }

    private static func recap(from statement: SQLiteStatement) -> Recap {
        Recap(
            kind: statement.text(at: 0),
            fromTurn: statement.int(at: 1),
            toTurn: statement.int(at: 2),
            text: statement.text(at: 3)
        )
    }

    // MARK: - Recall

    public struct Hit: Sendable, Equatable {
        public let ref: String
        public let kind: String
        public let name: String
        public let body: String
    }

    /// Full-text recall over everything the world has written down.
    ///
    /// Keyword search rather than embeddings, and the reason it works better than
    /// it sounds: the game master *named* these things, then later asks about them
    /// by name. Where it fails is the "that old man in the swamp" case, when the
    /// player's words never match what was written — a real problem, and the one
    /// PRD.md §12 keeps embeddings in reserve for.
    ///
    /// Turn rows are excluded by default. Narration is indexed so an old scene can
    /// be found deliberately, but it would otherwise dominate every result set:
    /// prose is long and repeats every proper noun in the world.
    public func recall(_ text: String, limit: Int = 5, includeTurns: Bool = false) async throws -> [Hit] {
        let query = Self.ftsQuery(from: text)
        guard !query.isEmpty else { return [] }

        return try await read { database in
            let filter = includeTurns ? "" : "AND kind != 'turn'"
            let statement = try database.prepare("""
                SELECT ref, kind, name, body FROM search
                WHERE search MATCH ? \(filter)
                ORDER BY bm25(search, 0.0, 0.0, 4.0, 1.0)
                LIMIT ?;
                """)
                .bind(query, at: 1)
                .bind(limit, at: 2)

            var results: [Hit] = []
            while try statement.step() {
                results.append(Hit(
                    ref: statement.text(at: 0),
                    kind: statement.text(at: 1),
                    name: statement.text(at: 2),
                    body: statement.text(at: 3)
                ))
            }
            return results
        }
    }

    /// Turns free text into a safe FTS5 OR-query.
    ///
    /// Every term is quoted, which is not cosmetic: FTS5 treats bare `-`, `*`,
    /// `:`, `^`, `(` and `"` as operators, so an unquoted player sentence like
    /// `ask the half-elf about "the deal"` is a syntax error, and a syntax error
    /// here means recall silently returns nothing on exactly the turns where the
    /// player is being most specific.
    ///
    /// Short words are dropped — they match everything and rank nothing.
    static func ftsQuery(from text: String) -> String {
        let terms = text
            .lowercased()
            .split(whereSeparator: { !$0.isLetter && !$0.isNumber })
            .map(String.init)
            .filter { $0.count > 3 && !stopWords.contains($0) }

        var seen: Set<String> = []
        let unique = terms.filter { seen.insert($0).inserted }

        return unique.prefix(12).map { "\"\($0)\"" }.joined(separator: " OR ")
    }

    /// Common verbs and connectives that appear in nearly every player input and
    /// would otherwise match nearly every row.
    static let stopWords: Set<String> = [
        "that", "this", "with", "from", "into", "have", "they", "them", "then",
        "what", "when", "where", "will", "would", "could", "should", "about",
        "there", "their", "your", "just", "like", "look", "want", "make",
        "take", "goes", "going", "back", "down", "over", "some", "more",
    ]

    static func turn(from statement: SQLiteStatement) -> Turn {
        var turn = Turn(n: statement.int(at: 0))
        turn.playerInput = statement.text(at: 1)
        turn.narration = statement.text(at: 2)
        turn.summary = statement.text(at: 3)
        turn.deltaJSON = statement.text(at: 4)
        turn.briefingFile = statement.text(at: 5)
        turn.status = statement.text(at: 6)
        turn.warnings = decodeStrings(statement.text(at: 7))
        turn.chapter = statement.int(at: 8)
        turn.elapsedMilliseconds = statement.int(at: 9)
        turn.createdAt = date(statement.text(at: 10))
        turn.corrections = decodeJSON(statement.text(at: 11), as: [Delta.Language.Correction].self)
        return turn
    }
}

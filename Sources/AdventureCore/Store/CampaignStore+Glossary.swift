import Foundation

/// Every word a MugenMonogatari campaign has taught.
///
/// **There is no `turn_vocabulary` join table, and that is a decision rather than
/// an omission.** A word belongs to the glossary once and is met many times, so the
/// normalised shape would be a link row per appearance — and nothing asks the
/// question that shape exists to answer. The panel wants the words from the turn
/// just played, which is `last_turn = n`; the glossary dialog wants where a word was
/// first met, which is `first_turn`. Both are columns already here. What is given up
/// is "which words did turn 5 teach" *after* one of them reappears on turn 40, and
/// no screen in the design asks it.
///
/// Nothing in this file touches `search`. A hit on "to hide oneself" would put a
/// fact about Japanese into a briefing under a heading meaning "established earlier
/// in this world; keep it consistent with it". The same argument the `asides` table
/// makes, for the same reason.
extension CampaignStore {

    private static let glossaryColumns = """
        SELECT written, reading, meaning, kind, level, part_of_speech,
               times_seen, first_turn, last_turn
          FROM glossary
        """

    /// Files this turn's vocabulary, counting a word already known as met again.
    ///
    /// Upserted on `(written, reading)`, so the count is the number of turns that
    /// surfaced the word rather than the number of times the game master mentioned
    /// it — which is the number a player would recognise as "how often have I seen
    /// this".
    ///
    /// The meaning and the kind are **overwritten** by the newer arrival, because a
    /// second sighting is a second judgement and a later one is made with more of
    /// the story in view. `first_turn` is never moved: it is the only field here
    /// that records something that cannot happen twice.
    ///
    /// A word with nothing written, or with no meaning, is dropped rather than
    /// stored. An entry the player cannot read or cannot learn from is not a
    /// vocabulary item, and the glossary is a study aid before it is a log.
    @discardableResult
    public func record(vocabulary words: [Delta.Language.Word], turn: Int) async throws -> Int {
        let usable = words.compactMap { proposed -> GlossaryWord? in
            guard let written = proposed.written?.trimmingCharacters(in: .whitespacesAndNewlines),
                  !written.isEmpty,
                  let meaning = proposed.meaning?.trimmingCharacters(in: .whitespacesAndNewlines),
                  !meaning.isEmpty
            else { return nil }

            var word = GlossaryWord(written: written)
            // A word with no kanji has no separate reading to give, and the game
            // master routinely repeats it rather than leaving the field out. Storing
            // the written form is what keeps the unique index meaningful either way.
            word.reading = proposed.reading?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            if word.reading.isEmpty { word.reading = written }
            word.meaning = meaning
            word.kind = proposed.kind ?? .real
            word.level = proposed.level ?? ""
            word.partOfSpeech = proposed.partOfSpeech ?? ""
            word.firstTurn = turn
            word.lastTurn = turn
            return word
        }

        guard !usable.isEmpty else { return 0 }

        try await write { database in
            for word in usable {
                try database.prepare("""
                    INSERT INTO glossary
                        (written, reading, meaning, kind, level, part_of_speech,
                         times_seen, first_turn, last_turn)
                    VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
                    ON CONFLICT (written, reading) DO UPDATE SET
                        meaning        = excluded.meaning,
                        kind           = excluded.kind,
                        level          = excluded.level,
                        part_of_speech = excluded.part_of_speech,
                        times_seen     = times_seen + 1,
                        last_turn      = excluded.last_turn;
                    """)
                    .bind(word.written, at: 1)
                    .bind(word.reading, at: 2)
                    .bind(word.meaning, at: 3)
                    .bind(word.kind.rawValue, at: 4)
                    .bind(word.level, at: 5)
                    .bind(word.partOfSpeech, at: 6)
                    .bind(word.firstTurn, at: 7)
                    .bind(word.lastTurn, at: 8)
                    .run()
            }
        }

        return usable.count
    }

    /// The words the given turn surfaced, for the side panel.
    ///
    /// Ordered so coinages sink to the bottom: what the player is here to learn goes
    /// first, and what this world made up is worth knowing but not worth memorising.
    public func vocabulary(forTurn turn: Int) async throws -> [GlossaryWord] {
        try await read { database in
            let statement = try database.prepare("""
                \(Self.glossaryColumns)
                 WHERE last_turn = ?
                 ORDER BY CASE kind WHEN 'coined' THEN 1 ELSE 0 END, times_seen DESC, id;
                """).bind(turn, at: 1)
            return try Self.words(from: statement)
        }
    }

    /// The whole glossary, newest word first.
    ///
    /// `firstTurn` descending rather than `lastTurn`, so the list reads as the order
    /// the player met things. Sorting by the last sighting would reshuffle it every
    /// turn and make it impossible to find the word you saw yesterday.
    public func glossary(limit: Int = 500) async throws -> [GlossaryWord] {
        try await read { database in
            let statement = try database.prepare("""
                \(Self.glossaryColumns) ORDER BY first_turn DESC, id DESC LIMIT ?;
                """).bind(limit, at: 1)
            return try Self.words(from: statement)
        }
    }

    /// The words the player has met most often, for the briefing to ask the game
    /// master to reuse.
    ///
    /// Coinages are excluded. Telling the game master to reuse a word it invented
    /// would tighten the story around its own inventions, and the point of the line
    /// is to reuse *Japanese* the player has already met.
    public func mostSeenWords(limit: Int = 12) async throws -> [GlossaryWord] {
        try await read { database in
            let statement = try database.prepare("""
                \(Self.glossaryColumns)
                 WHERE kind != 'coined'
                 ORDER BY times_seen DESC, last_turn DESC LIMIT ?;
                """).bind(limit, at: 1)
            return try Self.words(from: statement)
        }
    }

    public func glossaryCount() async throws -> Int {
        try await read { database in
            let statement = try database.prepare("SELECT COUNT(*) FROM glossary;")
            _ = try statement.step()
            return statement.int(at: 0)
        }
    }

    private static func words(from statement: SQLiteStatement) throws -> [GlossaryWord] {
        var words: [GlossaryWord] = []
        while try statement.step() {
            var word = GlossaryWord(written: statement.text(at: 0))
            word.reading = statement.text(at: 1)
            word.meaning = statement.text(at: 2)
            // An unknown kind reads as `real` rather than being dropped: the word is
            // still a word, and the worst case is a coinage shown as ordinary
            // vocabulary, which is better than a row that vanishes.
            word.kind = Delta.WordKind(rawValue: statement.text(at: 3)) ?? .real
            word.level = statement.text(at: 4)
            word.partOfSpeech = statement.text(at: 5)
            word.timesSeen = statement.int(at: 6)
            word.firstTurn = statement.int(at: 7)
            word.lastTurn = statement.int(at: 8)
            words.append(word)
        }
        return words
    }
}

import Foundation

/// One campaign's database, and the only way to reach it.
///
/// An actor over a single connection, with every blocking call routed through a
/// serial `BlockingQueue`. That combination is inherited from SwiftBlade and both
/// halves are load-bearing: the queue keeps `sqlite3_step` off the cooperative
/// pool, and being *serial* preserves call order, so a store can hand off a write
/// without a later one overtaking it. Actor reentrancy at `await` allows exactly
/// that reordering, and it is silent when it happens.
///
/// The store is opened by an async factory and never lazy-loads. An actor
/// suspends at every `await`, so two callers can both find the database unopened
/// and both open it; reading before the actor exists removes the problem rather
/// than guarding it.
public actor CampaignStore {
    public let slug: String
    public let dataRoot: DataRoot

    private let database: SQLiteDatabase
    private let queue: BlockingQueue

    private init(slug: String, dataRoot: DataRoot, database: SQLiteDatabase) {
        self.slug = slug
        self.dataRoot = dataRoot
        self.database = database
        self.queue = BlockingQueue(label: "campaign.\(slug)")
    }

    /// Opens an existing campaign, or creates the database for a new one.
    public static func open(slug: String, dataRoot: DataRoot) async throws -> CampaignStore {
        try dataRoot.createDirectories()
        try dataRoot.createCampaignDirectories(slug)

        let url = dataRoot.database(for: slug)
        let isNew = !FileManager.default.fileExists(atPath: url.path)
        let database = try SQLiteDatabase(url: url)

        try database.execute("PRAGMA foreign_keys = ON;")
        try CampaignSchema.migrate(database)

        let store = CampaignStore(slug: slug, dataRoot: dataRoot, database: database)
        if isNew { try await store.seed() }
        return store
    }

    /// Every campaign gets its one `campaign` and one `character` row up front,
    /// so no read anywhere has to cope with their absence.
    private func seed() async throws {
        try await write { database in
            let now = ISO8601DateFormatter().string(from: Date())
            try database
                .prepare("INSERT INTO campaign (id, slug, created_at, played_at) VALUES (1, ?, ?, ?);")
                .bind(self.slug, at: 1).bind(now, at: 2).bind(now, at: 3)
                .run()
            try database.execute("INSERT INTO character (id) VALUES (1);")
        }
    }

    /// Copies this campaign's database out, and back in again.
    ///
    /// Both go through the same serial queue as every other statement rather
    /// than reaching for the file: a copy taken beside the queue could catch a
    /// half-finished transaction, and a restore run beside it would swap the
    /// database out from under a statement that is mid-step.
    func backup(to destination: URL) async throws {
        let database = self.database
        try await queue.run { try database.backup(to: destination) }
    }

    func restore(from source: URL) async throws {
        let database = self.database
        try await queue.run { try database.restore(from: source) }
    }

    // MARK: - Queue plumbing

    /// Runs blocking database work off the cooperative pool.
    ///
    /// The database handle is captured rather than passed through actor
    /// isolation because `SQLiteDatabase` is `@unchecked Sendable` on exactly one
    /// rule: it is only ever touched from the single serial queue of the store
    /// that owns it. Every call in this file honours that rule.
    func read<Value: Sendable>(_ body: @escaping @Sendable (SQLiteDatabase) throws -> Value) async throws -> Value {
        let database = self.database
        return try await queue.run { try body(database) }
    }

    func write(_ body: @escaping @Sendable (SQLiteDatabase) throws -> Void) async throws {
        let database = self.database
        try await queue.run { try database.transaction { try body(database) } }
    }

    /// A write that answers a question — "was anything actually removed?".
    ///
    /// Separate from `write` because it must not impose its own transaction: the
    /// callers that need a result also need to read and write inside one, and
    /// nesting `BEGIN` on the same connection is an error. They open their own.
    func writeReturning<Value: Sendable>(
        _ body: @escaping @Sendable (SQLiteDatabase) throws -> Value
    ) async throws -> Value {
        let database = self.database
        return try await queue.run { try body(database) }
    }

    // MARK: - The campaign row

    public func campaign() async throws -> Campaign {
        try await read { database in
            let statement = try database.prepare("""
                SELECT slug, title, genre, scale, difficulty, currency_name,
                       tone_humour, tone_grit, tone_darkness, tone_weirdness, tone_power, tone_combat,
                       wishes, stage, turn, chapter, created_at, played_at,
                       mode, jlpt_level
                  FROM campaign WHERE id = 1;
                """)

            guard try statement.step() else {
                throw SQLiteError(code: -1, message: "Campaign row missing")
            }

            var campaign = Campaign(slug: statement.text(at: 0))
            campaign.title = statement.text(at: 1)
            campaign.genre = statement.text(at: 2)
            campaign.scale = Scale(rawValue: statement.text(at: 3)) ?? .region
            campaign.difficulty = Difficulty(rawValue: statement.text(at: 4)) ?? .standard
            campaign.currencyName = statement.text(at: 5)
            campaign.tone = Tone(
                humour: statement.int(at: 6),
                grit: statement.int(at: 7),
                darkness: statement.int(at: 8),
                weirdness: statement.int(at: 9),
                power: statement.int(at: 10),
                combat: statement.int(at: 11)
            )
            campaign.wishes = statement.text(at: 12)
            campaign.stage = Stage(rawValue: statement.text(at: 13)) ?? .world
            campaign.turn = statement.int(at: 14)
            campaign.chapter = statement.int(at: 15)
            campaign.createdAt = Self.date(statement.text(at: 16))
            campaign.playedAt = Self.date(statement.text(at: 17))
            // Appended to the end of the SELECT rather than slotted in beside the
            // fields they belong with, so that every index above keeps meaning what
            // it meant. A positional read is a list of promises about order.
            campaign.mode = GameMode(rawValue: statement.text(at: 18)) ?? .standard
            campaign.jlptLevel = JapaneseLevel(rawValue: statement.text(at: 19)) ?? .n5
            return campaign
        }
    }

    public func save(_ campaign: Campaign) async throws {
        try await write { database in
            try database.prepare("""
                UPDATE campaign SET
                    title = ?, genre = ?, scale = ?, difficulty = ?, currency_name = ?,
                    tone_humour = ?, tone_grit = ?, tone_darkness = ?,
                    tone_weirdness = ?, tone_power = ?, tone_combat = ?,
                    wishes = ?, stage = ?, turn = ?, chapter = ?, played_at = ?,
                    mode = ?, jlpt_level = ?
                WHERE id = 1;
                """)
                .bind(campaign.title, at: 1)
                .bind(campaign.genre, at: 2)
                .bind(campaign.scale.rawValue, at: 3)
                .bind(campaign.difficulty.rawValue, at: 4)
                .bind(campaign.currencyName, at: 5)
                .bind(campaign.tone.humour, at: 6)
                .bind(campaign.tone.grit, at: 7)
                .bind(campaign.tone.darkness, at: 8)
                .bind(campaign.tone.weirdness, at: 9)
                .bind(campaign.tone.power, at: 10)
                .bind(campaign.tone.combat, at: 11)
                .bind(campaign.wishes, at: 12)
                .bind(campaign.stage.rawValue, at: 13)
                .bind(campaign.turn, at: 14)
                .bind(campaign.chapter, at: 15)
                .bind(ISO8601DateFormatter().string(from: Date()), at: 16)
                .bind(campaign.mode.rawValue, at: 17)
                .bind(campaign.jlptLevel.rawValue, at: 18)
                .run()
        }
    }

    // MARK: - The character sheet

    public func character() async throws -> Character {
        try await read { database in
            let statement = try database.prepare("""
                SELECT name, origin, profession, background, appearance, motivation, backstory,
                       might, wits, charm, guile, hp, hp_max, level, xp, currency,
                       location_id, conditions, deaths
                  FROM character WHERE id = 1;
                """)

            guard try statement.step() else {
                throw SQLiteError(code: -1, message: "Character row missing")
            }

            var character = Character()
            character.name = statement.text(at: 0)
            character.origin = statement.text(at: 1)
            character.profession = statement.text(at: 2)
            character.background = statement.text(at: 3)
            character.appearance = statement.text(at: 4)
            character.motivation = statement.text(at: 5)
            character.backstory = statement.text(at: 6)
            character.stats = Stats(
                might: statement.int(at: 7),
                wits: statement.int(at: 8),
                charm: statement.int(at: 9),
                guile: statement.int(at: 10)
            )
            character.hp = statement.int(at: 11)
            character.hpMax = statement.int(at: 12)
            character.level = statement.int(at: 13)
            character.xp = statement.int(at: 14)
            character.currency = statement.int(at: 15)
            character.locationID = statement.text(at: 16)
            character.conditions = Self.decodeStrings(statement.text(at: 17))
            character.deaths = statement.int(at: 18)
            return character
        }
    }

    public func save(_ character: Character) async throws {
        try await write { database in
            try database.prepare("""
                UPDATE character SET
                    name = ?, origin = ?, profession = ?, background = ?, appearance = ?,
                    motivation = ?, backstory = ?, might = ?, wits = ?, charm = ?, guile = ?,
                    hp = ?, hp_max = ?, level = ?, xp = ?, currency = ?, location_id = ?,
                    conditions = ?, deaths = ?
                WHERE id = 1;
                """)
                .bind(character.name, at: 1)
                .bind(character.origin, at: 2)
                .bind(character.profession, at: 3)
                .bind(character.background, at: 4)
                .bind(character.appearance, at: 5)
                .bind(character.motivation, at: 6)
                .bind(character.backstory, at: 7)
                .bind(character.stats.might, at: 8)
                .bind(character.stats.wits, at: 9)
                .bind(character.stats.charm, at: 10)
                .bind(character.stats.guile, at: 11)
                .bind(character.hp, at: 12)
                .bind(character.hpMax, at: 13)
                .bind(character.level, at: 14)
                .bind(character.xp, at: 15)
                .bind(character.currency, at: 16)
                .bind(character.locationID, at: 17)
                .bind(Self.encode(character.conditions), at: 18)
                .bind(character.deaths, at: 19)
                .run()
        }
    }

    // MARK: - The bible
    //
    // Stored one row per section so a refinement pass can revise "factions"
    // without rewriting the premise, and so a future `updated_turn` per section
    // can show what the world learned about itself and when. The round-trip goes
    // through a JSON dictionary rather than ten hand-written accessors, which
    // means a section added to `Bible` needs no change here at all.

    public func bible() async throws -> Bible {
        // The rows cross the queue boundary as JSON *text*, not parsed objects:
        // `[String: Any]` is not Sendable, and reassembling on this side costs one
        // parse of a document that is only read at creation time and once per
        // turn for its digest.
        let rows = try await read { database -> [String: String] in
            let statement = try database.prepare("SELECT section, content FROM bible;")
            var sections: [String: String] = [:]

            while try statement.step() {
                sections[statement.text(at: 0)] = statement.text(at: 1)
            }

            return sections
        }

        guard !rows.isEmpty else { return Bible() }

        var sections: [String: Any] = [:]
        for (key, raw) in rows {
            sections[key] = (try? JSONSerialization.jsonObject(
                with: Data(raw.utf8),
                options: [.fragmentsAllowed]
            )) ?? raw
        }

        let data = try JSONSerialization.data(withJSONObject: sections)
        return try JSONDecoder().decode(Bible.self, from: data)
    }

    public func save(_ bible: Bible, turn: Int = 0) async throws {
        let encoded = try JSONEncoder().encode(bible)
        guard let sections = try JSONSerialization.jsonObject(with: encoded) as? [String: Any] else {
            throw SQLiteError(code: -1, message: "Bible did not encode to an object")
        }

        let rows: [(String, String)] = try sections.map { key, value in
            let data = try JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed])
            return (key, String(decoding: data, as: UTF8.self))
        }

        try await write { database in
            let statement = try database.prepare("""
                INSERT INTO bible (section, content, updated_turn) VALUES (?, ?, ?)
                ON CONFLICT (section) DO UPDATE SET content = excluded.content,
                                                    updated_turn = excluded.updated_turn;
                """)

            for (section, content) in rows {
                try statement.bind(section, at: 1).bind(content, at: 2).bind(turn, at: 3).run()
                statement.reset()
            }
        }
    }

    // MARK: - Shared helpers

    static func encode(_ values: [String]) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: values) else { return "[]" }
        return String(decoding: data, as: UTF8.self)
    }

    static func decodeStrings(_ raw: String) -> [String] {
        (try? JSONSerialization.jsonObject(with: Data(raw.utf8)) as? [String]) as? [String] ?? []
    }

    /// Any `Codable` list, for a column that holds one.
    ///
    /// Separate from the `[String]` version rather than replacing it: that one goes
    /// through `JSONSerialization` and cannot fail on the shapes it is given, and
    /// rewriting a working path to share a line of code is how a warnings column
    /// starts silently coming back empty.
    static func encodeJSON<Value: Encodable>(_ values: [Value]) -> String {
        guard let data = try? JSONEncoder().encode(values) else { return "[]" }
        return String(decoding: data, as: UTF8.self)
    }

    static func decodeJSON<Value: Decodable>(_ raw: String, as type: [Value].Type) -> [Value] {
        (try? JSONDecoder().decode(type, from: Data(raw.utf8))) ?? []
    }

    static func encode(_ values: [String: String]) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: values) else { return "{}" }
        return String(decoding: data, as: UTF8.self)
    }

    static func decodeMap(_ raw: String) -> [String: String] {
        ((try? JSONSerialization.jsonObject(with: Data(raw.utf8))) as? [String: String]) ?? [:]
    }

    static func date(_ raw: String) -> Date {
        ISO8601DateFormatter().date(from: raw) ?? Date()
    }

    static func timestamp(_ date: Date = Date()) -> String {
        ISO8601DateFormatter().string(from: date)
    }
}

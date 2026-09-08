import Foundation

/// Entities, facts, relations, quests and inventory — everything the world is
/// made of between turns.
extension CampaignStore {

    // MARK: - Entities

    /// Inserts or updates an entity, and keeps the search index in step.
    ///
    /// Upsert rather than insert-or-fail because the game master reintroducing a
    /// character it already invented is the normal case, not an error. Matching is
    /// on `(kind, name)` case-insensitively, which is what stops "Kestrel" and
    /// "kestrel" becoming two people.
    ///
    /// `importance` only ever ratchets **up**. A character introduced as scenery
    /// and later revealed as central must not be demoted by a careless later
    /// upsert, and the GM has no way to know on turn 4 what will matter on turn 40.
    public func upsert(_ entity: Entity, turn: Int) async throws {
        try await write { database in
            let existing = try Self.findEntityID(database, kind: entity.kind, name: entity.name)
            let id = existing ?? entity.id

            try database.prepare("""
                INSERT INTO entities (id, kind, name, summary, status, importance, attributes,
                                      first_seen_turn, last_seen_turn)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (id) DO UPDATE SET
                    name       = excluded.name,
                    summary    = CASE WHEN excluded.summary = '' THEN entities.summary
                                      ELSE excluded.summary END,
                    status     = excluded.status,
                    importance = MAX(entities.importance, excluded.importance),
                    attributes = excluded.attributes,
                    last_seen_turn = excluded.last_seen_turn;
                """)
                .bind(id, at: 1)
                .bind(entity.kind.rawValue, at: 2)
                .bind(entity.name, at: 3)
                .bind(entity.summary, at: 4)
                .bind(entity.status, at: 5)
                .bind(entity.importance, at: 6)
                .bind(Self.encode(entity.attributes), at: 7)
                .bind(entity.firstSeenTurn == 0 ? turn : entity.firstSeenTurn, at: 8)
                .bind(turn, at: 9)
                .run()

            try Self.reindexEntity(database, id: id)
        }
    }

    public func entity(id: String) async throws -> Entity? {
        try await read { database in
            let statement = try database.prepare("\(Self.entityColumns) WHERE id = ?;")
                .bind(id, at: 1)
            guard try statement.step() else { return nil }
            return Self.entity(from: statement)
        }
    }

    /// Resolves a name to an existing entity, so a delta naming "Kestrel" reaches
    /// the Kestrel already on file rather than creating a second one.
    public func entity(named name: String, kind: EntityKind) async throws -> Entity? {
        try await read { database in
            let statement = try database.prepare(
                "\(Self.entityColumns) WHERE kind = ? AND name = ? COLLATE NOCASE;"
            )
            .bind(kind.rawValue, at: 1)
            .bind(name, at: 2)

            guard try statement.step() else { return nil }
            return Self.entity(from: statement)
        }
    }

    public func entities(kind: EntityKind? = nil, minimumImportance: Int = 1, limit: Int = 50) async throws -> [Entity] {
        try await read { database in
            let filter = kind.map { "AND kind = '\($0.rawValue)'" } ?? ""
            let statement = try database.prepare("""
                \(Self.entityColumns)
                WHERE importance >= ? \(filter)
                ORDER BY importance DESC, last_seen_turn DESC
                LIMIT ?;
                """)
                .bind(minimumImportance, at: 1)
                .bind(limit, at: 2)

            var results: [Entity] = []
            while try statement.step() { results.append(Self.entity(from: statement)) }
            return results
        }
    }

    /// Who is present at a location right now.
    ///
    /// Derived from the `is at` relation rather than a column on the entity,
    /// because presence is a fact about a moment and the relation table already
    /// records when it was established.
    public func entitiesPresent(at locationID: String) async throws -> [Entity] {
        try await read { database in
            let statement = try database.prepare("""
                \(Self.entityColumns)
                WHERE id IN (SELECT subject_id FROM relations
                             WHERE object_id = ? AND verb = 'is at' AND active = 1)
                ORDER BY importance DESC;
                """)
                .bind(locationID, at: 1)

            var results: [Entity] = []
            while try statement.step() { results.append(Self.entity(from: statement)) }
            return results
        }
    }

    // MARK: - Facts

    /// Facts are append-only and never edited. When the world contradicts itself
    /// the contradiction stays visible, which is the only way to find out how it
    /// happened — an edited fact leaves no trace that there was ever a conflict.
    public func addFact(_ fact: String, to entityID: String, turn: Int) async throws {
        try await write { database in
            try database.prepare("INSERT INTO entity_facts (entity_id, fact, turn) VALUES (?, ?, ?);")
                .bind(entityID, at: 1).bind(fact, at: 2).bind(turn, at: 3)
                .run()
            try Self.reindexEntity(database, id: entityID)
        }
    }

    public func facts(for entityID: String, limit: Int = 12) async throws -> [EntityFact] {
        try await read { database in
            let statement = try database.prepare("""
                SELECT id, entity_id, fact, turn FROM entity_facts
                WHERE entity_id = ? ORDER BY turn DESC, id DESC LIMIT ?;
                """)
                .bind(entityID, at: 1)
                .bind(limit, at: 2)

            var results: [EntityFact] = []
            while try statement.step() {
                results.append(EntityFact(
                    id: statement.int(at: 0),
                    entityID: statement.text(at: 1),
                    fact: statement.text(at: 2),
                    turn: statement.int(at: 3)
                ))
            }
            return results
        }
    }

    // MARK: - Relations

    public func upsert(_ relation: Relation) async throws {
        try await write { database in
            try database.prepare("""
                INSERT INTO relations (subject_id, verb, object_id, turn, active)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (subject_id, verb, object_id)
                DO UPDATE SET active = excluded.active, turn = excluded.turn;
                """)
                .bind(relation.subjectID, at: 1)
                .bind(relation.verb, at: 2)
                .bind(relation.objectID, at: 3)
                .bind(relation.turn, at: 4)
                .bind(relation.active, at: 5)
                .run()
        }
    }

    /// Moving something replaces its previous location rather than adding a
    /// second one. Without this the relation table accumulates every place a
    /// character has ever stood and "who is here" returns the whole cast.
    public func place(_ entityID: String, at locationID: String, turn: Int) async throws {
        try await write { database in
            try database.prepare("UPDATE relations SET active = 0 WHERE subject_id = ? AND verb = 'is at';")
                .bind(entityID, at: 1)
                .run()

            try database.prepare("""
                INSERT INTO relations (subject_id, verb, object_id, turn, active)
                VALUES (?, 'is at', ?, ?, 1)
                ON CONFLICT (subject_id, verb, object_id)
                DO UPDATE SET active = 1, turn = excluded.turn;
                """)
                .bind(entityID, at: 1).bind(locationID, at: 2).bind(turn, at: 3)
                .run()
        }
    }

    public func relations(for entityID: String) async throws -> [Relation] {
        try await read { database in
            let statement = try database.prepare("""
                SELECT subject_id, verb, object_id, turn, active FROM relations
                WHERE (subject_id = ? OR object_id = ?) AND active = 1 AND verb != 'is at'
                ORDER BY turn DESC LIMIT 12;
                """)
                .bind(entityID, at: 1)
                .bind(entityID, at: 2)

            var results: [Relation] = []
            while try statement.step() {
                results.append(Relation(
                    subjectID: statement.text(at: 0),
                    verb: statement.text(at: 1),
                    objectID: statement.text(at: 2),
                    turn: statement.int(at: 3),
                    active: statement.bool(at: 4)
                ))
            }
            return results
        }
    }

    // MARK: - Quests

    public func upsert(_ quest: Quest) async throws {
        try await write { database in
            try database.prepare("""
                INSERT INTO quests (id, title, giver_id, state, tier, notes, opened_turn, closed_turn)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (id) DO UPDATE SET
                    title = excluded.title, giver_id = excluded.giver_id,
                    state = excluded.state, tier = excluded.tier,
                    notes = excluded.notes, closed_turn = excluded.closed_turn;
                """)
                .bind(quest.id, at: 1)
                .bind(quest.title, at: 2)
                .bind(quest.giverID, at: 3)
                .bind(quest.state.rawValue, at: 4)
                .bind(quest.tier, at: 5)
                .bind(quest.notes, at: 6)
                .bind(quest.openedTurn, at: 7)
                .bind(quest.closedTurn, at: 8)
                .run()

            try database.prepare("""
                INSERT INTO search (ref, kind, name, body) VALUES (?, 'quest', ?, ?);
                """)
                .bind("quest:\(quest.id)", at: 1)
                .bind(quest.title, at: 2)
                .bind(quest.notes, at: 3)
                .run()
        }
    }

    public func quests(state: QuestState? = .open) async throws -> [Quest] {
        try await read { database in
            let filter = state.map { "WHERE state = '\($0.rawValue)'" } ?? ""
            let statement = try database.prepare("""
                SELECT id, title, giver_id, state, tier, notes, opened_turn, closed_turn
                FROM quests \(filter) ORDER BY opened_turn DESC;
                """)

            var results: [Quest] = []
            while try statement.step() {
                var quest = Quest(id: statement.text(at: 0), title: statement.text(at: 1))
                quest.giverID = statement.text(at: 2)
                quest.state = QuestState(rawValue: statement.text(at: 3)) ?? .open
                quest.tier = statement.int(at: 4)
                quest.notes = statement.text(at: 5)
                quest.openedTurn = statement.int(at: 6)
                quest.closedTurn = statement.int(at: 7)
                results.append(quest)
            }
            return results
        }
    }

    // MARK: - Inventory

    /// Adds to a stack, or starts one. Quantities accumulate rather than
    /// replacing, because "you find two more torches" is the common case and a
    /// delta that said `quantity: 2` meaning "two more" would otherwise silently
    /// destroy the eight you had.
    public func addItem(_ item: InventoryItem) async throws {
        try await write { database in
            try database.prepare("""
                INSERT INTO inventory (item, quantity, is_quest_item, notes, acquired_turn)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (item) DO UPDATE SET
                    quantity = inventory.quantity + excluded.quantity,
                    is_quest_item = MAX(inventory.is_quest_item, excluded.is_quest_item),
                    notes = CASE WHEN excluded.notes = '' THEN inventory.notes ELSE excluded.notes END;
                """)
                .bind(item.item, at: 1)
                .bind(item.quantity, at: 2)
                .bind(item.isQuestItem, at: 3)
                .bind(item.notes, at: 4)
                .bind(item.acquiredTurn, at: 5)
                .run()
        }
    }

    /// Removes a quantity, deleting the row when the stack empties. Returns
    /// whether anything was actually held — the caller records a warning rather
    /// than failing the turn, because a GM describing you dropping something you
    /// never had is a bookkeeping problem, not a reason to lose the scene.
    @discardableResult
    public func removeItem(_ name: String, quantity: Int = 1) async throws -> Bool {
        try await writeReturning { database in
            try database.transaction {
                let existing = try database.prepare("SELECT quantity FROM inventory WHERE item = ? COLLATE NOCASE;")
                    .bind(name, at: 1)
                guard try existing.step() else { return false }

                let remaining = existing.int(at: 0) - quantity
                if remaining > 0 {
                    try database.prepare("UPDATE inventory SET quantity = ? WHERE item = ? COLLATE NOCASE;")
                        .bind(remaining, at: 1).bind(name, at: 2)
                        .run()
                } else {
                    try database.prepare("DELETE FROM inventory WHERE item = ? COLLATE NOCASE;")
                        .bind(name, at: 1)
                        .run()
                }
                return true
            }
        }
    }

    public func inventory() async throws -> [InventoryItem] {
        try await read { database in
            let statement = try database.prepare("""
                SELECT item, quantity, is_quest_item, notes, acquired_turn
                FROM inventory ORDER BY is_quest_item DESC, item COLLATE NOCASE;
                """)

            var results: [InventoryItem] = []
            while try statement.step() {
                results.append(InventoryItem(
                    item: statement.text(at: 0),
                    quantity: statement.int(at: 1),
                    isQuestItem: statement.bool(at: 2),
                    notes: statement.text(at: 3),
                    acquiredTurn: statement.int(at: 4)
                ))
            }
            return results
        }
    }

    // MARK: - Row plumbing

    static let entityColumns = """
        SELECT id, kind, name, summary, status, importance, attributes, first_seen_turn, last_seen_turn
        FROM entities
        """

    static func entity(from statement: SQLiteStatement) -> Entity {
        var entity = Entity(
            id: statement.text(at: 0),
            kind: EntityKind(rawValue: statement.text(at: 1)) ?? .npc,
            name: statement.text(at: 2)
        )
        entity.summary = statement.text(at: 3)
        entity.status = statement.text(at: 4)
        entity.importance = statement.int(at: 5)
        entity.attributes = decodeMap(statement.text(at: 6))
        entity.firstSeenTurn = statement.int(at: 7)
        entity.lastSeenTurn = statement.int(at: 8)
        return entity
    }

    static func findEntityID(_ database: SQLiteDatabase, kind: EntityKind, name: String) throws -> String? {
        let statement = try database.prepare(
            "SELECT id FROM entities WHERE kind = ? AND name = ? COLLATE NOCASE;"
        )
        .bind(kind.rawValue, at: 1)
        .bind(name, at: 2)

        return try statement.step() ? statement.text(at: 0) : nil
    }

    /// Rewrites one entity's search row from the entity and all its facts.
    ///
    /// Delete-then-insert rather than an update: FTS5 rows have no stable rowid
    /// to update by name, and an entity's body changes shape every time a fact is
    /// added. Rebuilding one row is cheap; the alternative is a stale index, which
    /// is the failure that makes recall quietly stop finding things.
    static func reindexEntity(_ database: SQLiteDatabase, id: String) throws {
        try database.prepare("DELETE FROM search WHERE ref = ?;")
            .bind("entity:\(id)", at: 1)
            .run()

        let entity = try database.prepare("SELECT kind, name, summary FROM entities WHERE id = ?;")
            .bind(id, at: 1)
        guard try entity.step() else { return }

        let facts = try database.prepare("SELECT fact FROM entity_facts WHERE entity_id = ?;")
            .bind(id, at: 1)
        var body = [entity.text(at: 2)]
        while try facts.step() { body.append(facts.text(at: 0)) }

        try database.prepare("INSERT INTO search (ref, kind, name, body) VALUES (?, ?, ?, ?);")
            .bind("entity:\(id)", at: 1)
            .bind(entity.text(at: 0), at: 2)
            .bind(entity.text(at: 1), at: 3)
            .bind(body.joined(separator: " · "), at: 4)
            .run()
    }
}

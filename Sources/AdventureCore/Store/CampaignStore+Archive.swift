import Foundation

/// The unfiltered reads an export needs, and nothing else uses.
///
/// Kept apart from the game's own reads on purpose. Those are all *narrowed* —
/// `entities` caps at 50, `relations(for:)` drops `is at` and anything inactive,
/// `events` takes a limit — because a briefing has a budget and the narrowing is
/// the point of them. An export has the opposite requirement: it must not
/// silently leave anything behind, and quietly reusing a query tuned for a
/// briefing is exactly how it would.
extension CampaignStore {

    /// Every entity, in creation order.
    public func allEntities() async throws -> [Entity] {
        try await read { database in
            let statement = try database.prepare("\(Self.entityColumns) ORDER BY id;")

            var results: [Entity] = []
            while try statement.step() { results.append(Self.entity(from: statement)) }
            return results
        }
    }

    /// Every fact, in the order they were established.
    public func allFacts() async throws -> [EntityFact] {
        try await read { database in
            let statement = try database.prepare("""
                SELECT id, entity_id, fact, turn FROM entity_facts ORDER BY id;
                """)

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

    /// Every relation, including `is at` and the retired ones.
    ///
    /// Presence matters here where it does not in a briefing: without the `is at`
    /// edges an imported campaign resumes with an empty room, and the game master
    /// is told nobody is present in a scene the prose says three people are in.
    public func allRelations() async throws -> [Relation] {
        try await read { database in
            let statement = try database.prepare("""
                SELECT subject_id, verb, object_id, turn, active FROM relations ORDER BY rowid;
                """)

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

    /// Every event, oldest first.
    public func allEvents() async throws -> [WorldEvent] {
        try await read { database in
            let statement = try database.prepare("""
                SELECT turn, kind, description, location_id, participants FROM events ORDER BY id;
                """)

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

    /// Every turn, oldest first.
    public func allTurns() async throws -> [Turn] {
        try await turns(from: 1, to: Int.max)
    }
}

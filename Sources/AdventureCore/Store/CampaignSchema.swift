import Foundation

/// The whole shape of one campaign, in one place.
///
/// There is one database per campaign (see `DataRoot`), so every table here is
/// implicitly scoped to a single world and no row anywhere carries a campaign id.
/// That is what makes full-text search safe: a query cannot return a fact from a
/// world the player is not in.
///
/// Migrations are keyed on `user_version`, applied in order, in one transaction.
/// A campaign that fails to migrate is left untouched rather than half-upgraded.
enum CampaignSchema {

    /// Bump this and add a case to `migrations` for every change. Never edit an
    /// existing migration — a database out there has already run it.
    static let currentVersion: Int32 = 5

    static func migrate(_ database: SQLiteDatabase) throws {
        let from = database.userVersion
        guard from < currentVersion else { return }

        try database.transaction {
            for version in (from + 1)...currentVersion {
                guard let sql = migrations[version] else {
                    throw SQLiteError(code: -1, message: "No migration to schema version \(version)")
                }
                try database.execute(sql)
            }
        }

        database.userVersion = currentVersion
    }

    private static let migrations: [Int32: String] = [
        1: version1, 2: version2, 3: version3, 4: version4, 5: version5,
    ]

    // MARK: - Version 5

    /// Who an aside was addressed to.
    ///
    /// Stored rather than re-derived from the question's first word, because the
    /// rule that decides it lives in `Aside.addressed` and a second copy in a
    /// `WHERE` clause is a second copy. It would also be wrong the moment an
    /// address is added to that list, for every aside already on file.
    ///
    /// The column earns its place in one read: `pendingAsides` is what the *turn*
    /// briefing quotes back so the game master cannot contradict an answer it gave
    /// a minute ago — and a question about particles has no business there. It
    /// would arrive under a heading meaning "you said this about the world", which
    /// is the same mistake the FTS exclusions exist to prevent, one layer up.
    ///
    /// `world` is the default, so every aside already taken stays what it was.
    private static let version5 = """
    ALTER TABLE asides ADD COLUMN kind TEXT NOT NULL DEFAULT 'world';
    CREATE INDEX asides_kind ON asides (kind, after_turn, id);
    """

    // MARK: - Version 4

    /// MugenMonogatari: a game mode, a language level, and what the world taught.
    ///
    /// `mode` on the campaign rather than a separate table because it is one value
    /// read on every turn, exactly like the tone dial beside it, and because a
    /// campaign is in exactly one mode for its whole life. `standard` is the
    /// default, so every campaign already on disk is one and nothing has to be
    /// backfilled.
    ///
    /// `jlpt_level` is meaningless outside the Japanese mode and is stored anyway,
    /// at its default, rather than being made nullable. A nullable column asks
    /// every reader to decide what a null means; a default asks nobody anything,
    /// and `mode` is the field that says whether to look.
    ///
    /// `corrections` goes on `turns` rather than into a table of its own — the
    /// opposite of the choice version 3 made for asides, and for the same reason
    /// read the other way. An aside has no turn, so it needed somewhere else to
    /// live. A correction is *about* one particular turn's input and has no
    /// meaning apart from it, so the turn row is exactly where it belongs and a
    /// join would only be a way to lose it.
    ///
    /// `glossary` is pointedly **not** joined to `search`. Everything in the FTS
    /// index is something the world established and the game master must stay
    /// consistent with; "to hide oneself" is a fact about Japanese, not about
    /// anybody in the Basin. The same argument version 3 made for asides.
    private static let version4 = """
    ALTER TABLE campaign ADD COLUMN mode TEXT NOT NULL DEFAULT 'standard';
    ALTER TABLE campaign ADD COLUMN jlpt_level TEXT NOT NULL DEFAULT 'n5';
    ALTER TABLE turns ADD COLUMN corrections TEXT NOT NULL DEFAULT '[]';

    -- Every word this campaign has taught, once each.
    --
    -- Keyed on the pair, not on the writing alone: 開く is ひらく and あく and they
    -- are different words to learn. `kind` separates what is worth committing to
    -- memory from what this world invented -- see PRD-MugenMonogatari.md 6.4 --
    -- and is the reason a glossary can be a study aid rather than a list of
    -- things a model once said.
    CREATE TABLE glossary (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        written         TEXT    NOT NULL,
        reading         TEXT    NOT NULL,
        meaning         TEXT    NOT NULL DEFAULT '',
        -- real | loanword | coined
        kind            TEXT    NOT NULL DEFAULT 'real',
        -- The level the game master judged it at, which is a claim and not a fact.
        level           TEXT    NOT NULL DEFAULT '',
        part_of_speech  TEXT    NOT NULL DEFAULT '',
        times_seen      INTEGER NOT NULL DEFAULT 1,
        first_turn      INTEGER NOT NULL DEFAULT 0,
        last_turn       INTEGER NOT NULL DEFAULT 0
    );
    CREATE UNIQUE INDEX glossary_word ON glossary (written, reading);
    -- What the briefing asks for: the words this player has met most often.
    CREATE INDEX glossary_seen ON glossary (times_seen DESC, last_turn DESC);
    """

    // MARK: - Version 3

    /// Questions put to the game master out of character, and its answers.
    ///
    /// A separate table rather than a flag on `turns`, because an aside is not a
    /// turn in any sense the rest of the schema would survive: it has no number,
    /// no delta, no briefing of the kind `turns.briefing_file` names, and it must
    /// never be folded into a recap or counted by anything that asks how far the
    /// campaign has got. `after_turn` places it in the reading order without
    /// giving it a place in the sequence.
    ///
    /// Pointedly **not** joined to `search`. Everything else recorded here is
    /// recallable because it happened; an aside did not, and an FTS hit on one
    /// would put a sentence the game master said *about* the world into a later
    /// briefing as though the world contained it.
    private static let version3 = """
    CREATE TABLE asides (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        after_turn      INTEGER NOT NULL,
        question        TEXT    NOT NULL,
        answer          TEXT    NOT NULL DEFAULT '',
        -- ok | model_error
        status          TEXT    NOT NULL DEFAULT 'ok',
        elapsed_ms      INTEGER NOT NULL DEFAULT 0,
        created_at      TEXT    NOT NULL
    );
    CREATE INDEX asides_turn ON asides (after_turn, id);
    """

    // MARK: - Version 2

    /// One snapshot per turn.
    ///
    /// Phase 1 indexed `turn` without making it unique, which was right when
    /// nothing wrote the table. Phase 6 does, and it needs to *re*-take the
    /// snapshot for a turn that is replayed after a rewind — an upsert, which
    /// SQLite will only accept against a unique index. Without this the second
    /// attempt at turn 12 leaves two rows both claiming to be the world before
    /// it, and the rewind control offers the player a choice with no meaning.
    ///
    /// Duplicates are cleared out first, keeping the newest, because a database
    /// written by a build between these two versions could hold them.
    private static let version2 = """
    DELETE FROM snapshots WHERE id NOT IN (SELECT MAX(id) FROM snapshots GROUP BY turn);
    DROP INDEX IF EXISTS snapshots_turn;
    CREATE UNIQUE INDEX snapshots_turn ON snapshots (turn);
    """

    // MARK: - Version 1

    private static let version1 = """
    -- The campaign itself. One row, enforced by the CHECK: there is exactly one
    -- world per database and code should never have to ask which.
    CREATE TABLE campaign (
        id              INTEGER PRIMARY KEY CHECK (id = 1),
        slug            TEXT    NOT NULL,
        title           TEXT    NOT NULL DEFAULT '',
        genre           TEXT    NOT NULL DEFAULT '',
        scale           TEXT    NOT NULL DEFAULT 'region',
        difficulty      TEXT    NOT NULL DEFAULT 'standard',
        currency_name   TEXT    NOT NULL DEFAULT 'coins',
        -- The tone dial, 0-10 each, quoted verbatim into every briefing. Stored
        -- as columns rather than JSON because they are read on every single turn
        -- and they never change shape.
        tone_humour     INTEGER NOT NULL DEFAULT 5,
        tone_grit       INTEGER NOT NULL DEFAULT 5,
        tone_darkness   INTEGER NOT NULL DEFAULT 5,
        tone_weirdness  INTEGER NOT NULL DEFAULT 5,
        tone_power      INTEGER NOT NULL DEFAULT 5,
        tone_combat     INTEGER NOT NULL DEFAULT 5,
        wishes          TEXT    NOT NULL DEFAULT '',
        -- Where in the flow this campaign is: world -> character -> opening -> play.
        stage           TEXT    NOT NULL DEFAULT 'world',
        turn            INTEGER NOT NULL DEFAULT 0,
        chapter         INTEGER NOT NULL DEFAULT 1,
        created_at      TEXT    NOT NULL,
        played_at       TEXT    NOT NULL
    );

    -- The world bible, one row per section. Sections holding lists store JSON;
    -- `digest` is the <=120-word version that goes into every briefing and is the
    -- only section read on a hot path.
    CREATE TABLE bible (
        section         TEXT    PRIMARY KEY,
        content         TEXT    NOT NULL,
        updated_turn    INTEGER NOT NULL DEFAULT 0
    );

    -- The character sheet. One row, same reasoning as `campaign`.
    CREATE TABLE character (
        id              INTEGER PRIMARY KEY CHECK (id = 1),
        name            TEXT    NOT NULL DEFAULT '',
        origin          TEXT    NOT NULL DEFAULT '',
        profession      TEXT    NOT NULL DEFAULT '',
        background      TEXT    NOT NULL DEFAULT '',
        appearance      TEXT    NOT NULL DEFAULT '',
        motivation      TEXT    NOT NULL DEFAULT '',
        backstory       TEXT    NOT NULL DEFAULT '',
        might           INTEGER NOT NULL DEFAULT 1,
        wits            INTEGER NOT NULL DEFAULT 1,
        charm           INTEGER NOT NULL DEFAULT 1,
        guile           INTEGER NOT NULL DEFAULT 1,
        hp              INTEGER NOT NULL DEFAULT 20,
        hp_max          INTEGER NOT NULL DEFAULT 20,
        level           INTEGER NOT NULL DEFAULT 1,
        xp              INTEGER NOT NULL DEFAULT 0,
        currency        INTEGER NOT NULL DEFAULT 0,
        location_id     TEXT    NOT NULL DEFAULT '',
        conditions      TEXT    NOT NULL DEFAULT '[]',
        deaths          INTEGER NOT NULL DEFAULT 0
    );

    -- Every NPC, place, faction, item, creature and organisation the world has
    -- ever mentioned. The heart of the whole design: what is written here is what
    -- the game master knows, and nothing else is.
    CREATE TABLE entities (
        id              TEXT    PRIMARY KEY,
        kind            TEXT    NOT NULL,
        name            TEXT    NOT NULL,
        summary         TEXT    NOT NULL DEFAULT '',
        status          TEXT    NOT NULL DEFAULT 'active',
        -- 1 named once, 2 recurring, 3 always in scope. This is what keeps a
        -- briefing small at turn 300, so it is set on every upsert and promoted
        -- automatically when something reappears.
        importance      INTEGER NOT NULL DEFAULT 1,
        attributes      TEXT    NOT NULL DEFAULT '{}',
        first_seen_turn INTEGER NOT NULL DEFAULT 0,
        last_seen_turn  INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX entities_kind ON entities (kind, importance DESC, last_seen_turn DESC);
    CREATE UNIQUE INDEX entities_name ON entities (kind, name COLLATE NOCASE);

    -- Atomic facts, append-only and stamped with the turn that established them.
    -- Never edited: when the world contradicts itself the contradiction stays
    -- visible, which is the only way to find out how it happened.
    CREATE TABLE entity_facts (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        entity_id       TEXT    NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
        fact            TEXT    NOT NULL,
        turn            INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX entity_facts_entity ON entity_facts (entity_id, turn DESC);

    -- Directed edges: "Kestrel -- owes money to --> the Ivory Hand".
    CREATE TABLE relations (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        subject_id      TEXT    NOT NULL,
        verb            TEXT    NOT NULL,
        object_id       TEXT    NOT NULL,
        turn            INTEGER NOT NULL DEFAULT 0,
        active          INTEGER NOT NULL DEFAULT 1
    );
    CREATE UNIQUE INDEX relations_edge ON relations (subject_id, verb, object_id);
    CREATE INDEX relations_subject ON relations (subject_id) WHERE active = 1;
    CREATE INDEX relations_object ON relations (object_id) WHERE active = 1;

    CREATE TABLE quests (
        id              TEXT    PRIMARY KEY,
        title           TEXT    NOT NULL,
        giver_id        TEXT    NOT NULL DEFAULT '',
        state           TEXT    NOT NULL DEFAULT 'open',
        tier            INTEGER NOT NULL DEFAULT 1,
        notes           TEXT    NOT NULL DEFAULT '',
        opened_turn     INTEGER NOT NULL DEFAULT 0,
        closed_turn     INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX quests_state ON quests (state);

    CREATE TABLE inventory (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        item            TEXT    NOT NULL,
        quantity        INTEGER NOT NULL DEFAULT 1,
        -- Quest items survive death; ordinary ones can be dropped where you fell.
        is_quest_item   INTEGER NOT NULL DEFAULT 0,
        notes           TEXT    NOT NULL DEFAULT '',
        acquired_turn   INTEGER NOT NULL DEFAULT 0
    );
    CREATE UNIQUE INDEX inventory_item ON inventory (item COLLATE NOCASE);

    -- One row per turn, including the briefing that produced it. When the game
    -- master contradicts itself the first question is what it was actually told,
    -- and this is where the answer is.
    CREATE TABLE turns (
        n               INTEGER PRIMARY KEY,
        player_input    TEXT    NOT NULL DEFAULT '',
        narration       TEXT    NOT NULL DEFAULT '',
        summary         TEXT    NOT NULL DEFAULT '',
        delta_json      TEXT    NOT NULL DEFAULT '',
        briefing_file   TEXT    NOT NULL DEFAULT '',
        -- ok | delta_missing | delta_repaired | model_error | death
        status          TEXT    NOT NULL DEFAULT 'ok',
        warnings        TEXT    NOT NULL DEFAULT '[]',
        chapter         INTEGER NOT NULL DEFAULT 1,
        elapsed_ms      INTEGER NOT NULL DEFAULT 0,
        created_at      TEXT    NOT NULL
    );

    -- Every roll, with everything needed to recompute it. This is the audit trail
    -- that makes "the server resolves, the GM narrates" a checkable claim rather
    -- than an intention.
    CREATE TABLE checks (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        turn            INTEGER NOT NULL,
        slot            INTEGER NOT NULL,
        stat            TEXT    NOT NULL,
        tier            TEXT    NOT NULL,
        what            TEXT    NOT NULL DEFAULT '',
        roll            INTEGER NOT NULL,
        modifier        INTEGER NOT NULL,
        dc              INTEGER NOT NULL,
        margin          INTEGER NOT NULL,
        succeeded       INTEGER NOT NULL
    );
    CREATE INDEX checks_turn ON checks (turn);

    -- What the world remembers. Separate from `turns` because an event outlives
    -- the prose that described it and is retrieved on its own terms.
    CREATE TABLE events (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        turn            INTEGER NOT NULL,
        kind            TEXT    NOT NULL,
        description     TEXT    NOT NULL,
        location_id     TEXT    NOT NULL DEFAULT '',
        participants    TEXT    NOT NULL DEFAULT '[]'
    );
    CREATE INDEX events_turn ON events (turn DESC);

    -- Rolling summaries. 'window' folds a block of turns; 'chapter' folds a block
    -- of windows. Both are the game master's own account, taken from each turn's
    -- narration_summary, rather than a re-summarisation of its prose.
    CREATE TABLE recaps (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        kind            TEXT    NOT NULL,
        from_turn       INTEGER NOT NULL,
        to_turn         INTEGER NOT NULL,
        text            TEXT    NOT NULL
    );
    CREATE UNIQUE INDEX recaps_range ON recaps (kind, from_turn, to_turn);

    CREATE TABLE snapshots (
        id              INTEGER PRIMARY KEY AUTOINCREMENT,
        turn            INTEGER NOT NULL,
        file            TEXT    NOT NULL,
        kind            TEXT    NOT NULL DEFAULT 'turn',
        created_at      TEXT    NOT NULL
    );
    CREATE INDEX snapshots_turn ON snapshots (turn DESC);

    -- One standalone full-text index over everything worth recalling, rather than
    -- an external-content index per table: the recall query in PRD.md 6.2 asks one
    -- question of the whole world and wants one ranked answer. `ref` and `kind`
    -- are UNINDEXED so they are storage only and never match a search term.
    CREATE VIRTUAL TABLE search USING fts5 (
        ref UNINDEXED,
        kind UNINDEXED,
        name,
        body,
        tokenize = 'porter unicode61'
    );
    """
}

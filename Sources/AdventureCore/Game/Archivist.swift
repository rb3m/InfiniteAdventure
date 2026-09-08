import Foundation

/// Taking a campaign out of the machine, and putting one back in. `PRD.md` §8.2.
///
/// The two halves are deliberately asymmetric. Exporting is a straight read —
/// whatever is in the database is what the file says. Importing is not, because
/// **an import is a browser upload and nothing in it is trusted**: every number
/// goes through the same bounding as one arriving from the character wizard,
/// derived values are recomputed rather than read, and the slug in the file is a
/// suggestion that `Slug.unique` has the last word on.
///
/// An import can only ever *create* a campaign. It never writes into one that
/// already exists, so there is no merge to reason about and no way for a bad
/// file to damage a game in progress.
public struct Archivist: Sendable {
    let rules: Configuration.Game

    public init(rules: Configuration.Game) {
        self.rules = rules
    }

    // MARK: - Out

    public func export(_ scope: Archive.Scope, from store: CampaignStore) async throws -> Archive {
        let campaign = try await store.campaign()

        var archive = Archive(scope: scope)
        archive.slug = campaign.slug

        if scope == .character {
            // Only the person. A character export carrying its world would make
            // "the same character in a different world" impossible to express,
            // which is the entire reason the scope exists.
            let character = try await store.character()

            // Every campaign has a character *row* from the moment it is created,
            // so "there is a character" cannot be tested by its existence. An
            // export of the empty one would download, save, and then fail to
            // import for reasons that have nothing to do with the file.
            guard !character.name.isEmpty else { throw Archive.Problem.nothingToExport(scope) }

            archive.character = character
            return archive
        }

        // Lifted out of the guard: the right side of `||` is an autoclosure and
        // cannot suspend.
        let bible = try await store.bible()
        guard !bible.premise.isEmpty || !bible.digest.isEmpty else {
            throw Archive.Problem.nothingToExport(scope)
        }

        var settings = Archive.Settings()
        settings.title = campaign.title
        settings.genre = campaign.genre
        settings.scale = campaign.scale
        settings.difficulty = campaign.difficulty
        settings.currencyName = campaign.currencyName
        settings.tone = campaign.tone
        settings.wishes = campaign.wishes

        archive.campaign = settings
        archive.bible = bible

        var world = Archive.World()
        world.entities = try await store.allEntities()
        world.facts = try await store.allFacts()
        world.relations = try await store.allRelations()
        archive.world = world

        guard scope == .campaign else { return archive }

        archive.character = try await store.character()

        var play = Archive.Play()
        play.turns = try await store.allTurns()
        play.checks = try await store.allChecks()
        play.events = try await store.allEvents()
        play.recaps = try await store.allRecaps()
        play.quests = try await store.quests(state: nil)
        play.inventory = try await store.inventory()
        play.asides = try await store.allAsides()
        archive.play = play

        return archive
    }

    // MARK: - In

    /// What an import produced, so the caller knows where to send the browser.
    public struct Imported: Sendable {
        public let slug: String
        public let stage: Stage
        public let turns: Int
        /// Anything that had to be corrected on the way in. Reported rather than
        /// thrown: a file with one impossible number is still a world worth
        /// having, and refusing the lot over it helps nobody.
        public let warnings: [String]
    }

    /// Writes a `campaign` or `world` archive into a **new** store.
    ///
    /// The store must be freshly opened on a slug nothing has used. That is the
    /// caller's job because only the caller knows what slugs are taken, and it is
    /// checked here anyway — writing a world over a campaign in progress is the
    /// one genuinely destructive thing this file could do.
    public func restore(_ archive: Archive, into store: CampaignStore) async throws -> Imported {
        try archive.check(expecting: [.campaign, .world])

        let existing = try await store.campaign()
        guard existing.stage == .world, existing.turn == 0 else {
            throw Archive.Problem.occupied(existing.slug)
        }

        var warnings: [String] = []
        var campaign = existing

        if let settings = archive.campaign {
            campaign.title = settings.title
            campaign.genre = settings.genre
            campaign.scale = settings.scale
            campaign.difficulty = settings.difficulty
            campaign.currencyName = settings.currencyName
            campaign.wishes = settings.wishes
            campaign.tone = Self.clamped(settings.tone, warnings: &warnings)
        }

        if let bible = archive.bible {
            var bible = bible
            bible.normalise()
            try await store.save(bible)
        }

        if let world = archive.world {
            for entity in world.entities { try await store.upsert(entity, turn: entity.firstSeenTurn) }
            for fact in world.facts { try await store.addFact(fact.fact, to: fact.entityID, turn: fact.turn) }
            for relation in world.relations { try await store.upsert(relation) }
        }

        // A world archive stops here: it has no character and no story, and the
        // campaign is left exactly where creation leaves it after approval.
        guard archive.scope == .campaign else {
            campaign.stage = .character
            try await store.save(campaign)
            return Imported(slug: campaign.slug, stage: .character, turns: 0, warnings: warnings)
        }

        if let character = archive.character {
            try await store.save(Self.bounded(character, rules: rules, warnings: &warnings))
        }

        if let play = archive.play {
            for quest in play.quests { try await store.upsert(quest) }
            for item in play.inventory { try await store.addItem(item) }
            for turn in play.turns { try await store.record(turn) }
            for check in play.checks { try await store.record(check) }
            for event in play.events { try await store.record(event) }
            for recap in play.recaps { try await store.save(recap) }
            for aside in play.asides { try await store.record(aside) }
        }

        // Derived from what was actually written, never read from the file. A
        // `turn` count that disagreed with the turns present would have the next
        // briefing quote turns that are not there and the next snapshot claim a
        // number already used.
        let turns = archive.play?.turns.map(\.n).max() ?? 0
        campaign.turn = turns
        campaign.chapter = max(archive.play?.turns.map(\.chapter).max() ?? 1, 1)
        campaign.stage = turns > 0 ? .playing : (archive.character == nil ? .character : .opening)
        campaign.playedAt = Date()
        try await store.save(campaign)

        return Imported(slug: campaign.slug, stage: campaign.stage, turns: turns, warnings: warnings)
    }

    // MARK: - Bringing a character somewhere new

    /// An imported character, offered against the world it is arriving in.
    ///
    /// **The sharp edge of the whole feature.** The stat *keys* never change
    /// (§5.1), so the four numbers carry into any world cleanly. The prose does
    /// not: "Prohibition-era fixer" is not a profession the shire has heard of,
    /// and `character_options` being the only thing creation offers is the entire
    /// mechanism keeping a magic-wielding gnome out of 1920s Chicago.
    ///
    /// So this is a *prefill*, not an insert. The name, motivation, appearance
    /// and stat spread come across as typed; origin, profession and background
    /// arrive as what they *were*, for the player to reconcile against what this
    /// world offers. The invariant survives and the player still gets this
    /// person, here.
    public struct Prefill: Sendable, Codable {
        public let name: String
        public let motivation: String
        public let appearance: String
        public let stats: Stats
        /// What they were, wherever they came from. Shown beside this world's
        /// options rather than added to them.
        public let wasOrigin: String
        public let wasProfession: String
        public let wasBackground: String
        /// The world's own option nearest each of the above, when there is an
        /// obvious one. A suggestion the player can take or ignore.
        public let origin: String
        public let profession: String
        public let background: String
        public let warnings: [String]
    }

    public func prefill(from archive: Archive, for bible: Bible, pool: Int) throws -> Prefill {
        try archive.check(expecting: [.character, .campaign])

        guard let character = archive.character else { throw Archive.Problem.empty(archive.scope) }

        var warnings: [String] = []
        let options = bible.characterOptions

        // Spent against *this* world's pool, not the one they were built with. A
        // level 6 character carried into a fresh campaign would otherwise arrive
        // with six levels of stat points and no levels to justify them.
        let stats = Self.fitted(character.stats, to: pool, warnings: &warnings)

        return Prefill(
            name: character.name,
            motivation: character.motivation,
            appearance: character.appearance,
            stats: stats,
            wasOrigin: character.origin,
            wasProfession: character.profession,
            wasBackground: character.background,
            origin: Self.nearest(character.origin, in: options.origins),
            profession: Self.nearest(character.profession, in: options.professions),
            background: Self.nearest(character.background, in: options.backgrounds),
            warnings: warnings
        )
    }

    /// An exact match, or nothing.
    ///
    /// Deliberately not fuzzy. A near-miss suggestion that is wrong is worse than
    /// no suggestion at all: the player reads the wizard as offering a considered
    /// equivalent and takes it, and ends up a "canal-born" gnome because both
    /// worlds happened to have water in them. Re-importing into the *same* world
    /// is the case that matters and it matches exactly.
    static func nearest(_ value: String, in options: [String]) -> String {
        options.first { $0.caseInsensitiveCompare(value) == .orderedSame } ?? ""
    }

    // MARK: - Nothing in a file is trusted

    static func clamped(_ tone: Tone, warnings: inout [String]) -> Tone {
        var result = tone
        var corrected = false

        for path in [\Tone.humour, \Tone.grit, \Tone.darkness, \Tone.weirdness, \Tone.power, \Tone.combat] {
            let bounded = result[keyPath: path].clamped(to: 0...10)
            if bounded != result[keyPath: path] { corrected = true }
            result[keyPath: path] = bounded
        }

        if corrected { warnings.append("The tone dial held values outside 0-10 and was clamped.") }
        return result
    }

    /// Recomputes everything derived, and bounds everything that is not.
    ///
    /// HP maximum comes from the formula rather than the file, and the level
    /// comes from the XP rather than from a field claiming one — because those
    /// are the two numbers a hand-edited export would reach for first, and a
    /// character permanently and invisibly stronger than the rules allow is
    /// exactly the failure the wizard's own bounding exists to prevent.
    static func bounded(
        _ character: Character,
        rules: Configuration.Game,
        warnings: inout [String]
    ) -> Character {
        var result = character

        for stat in Stat.allCases {
            let bounded = result.stats[stat].clamped(to: 1...10)
            if bounded != result.stats[stat] {
                warnings.append("\(stat.rawValue) was outside 1-10 and was clamped.")
            }
            result.stats[stat] = bounded
        }

        result.xp = max(result.xp, 0)
        result.currency = max(result.currency, 0)
        result.deaths = max(result.deaths, 0)

        let level = Progression.level(forXP: result.xp, maximum: rules.maxLevel)
        if level != result.level {
            warnings.append("The level did not match the XP and was recomputed as \(level).")
        }
        result.level = level

        result.hpMax = Progression.hpMax(might: result.stats.might, level: level, rules: rules)
        result.hp = result.hp.clamped(to: 0...result.hpMax)

        return result
    }

    /// Holds a spread to the pool this world allows.
    ///
    /// Everything starts at 1, so the pool is what is spent *above* that. A
    /// spread that overshoots is scaled down proportionally rather than truncated
    /// from one end, which keeps the shape of the character — a Guile specialist
    /// arrives a weaker Guile specialist, not a generalist.
    static func fitted(_ stats: Stats, to pool: Int, warnings: inout [String]) -> Stats {
        let spent = stats.total - Stat.allCases.count
        guard spent > pool, spent > 0 else { return stats }

        warnings.append("The spread spent \(spent) points and this world allows \(pool); it was scaled to fit.")

        var result = Stats()
        var remaining = pool

        for stat in Stat.allCases {
            let share = Int((Double(stats[stat] - 1) / Double(spent) * Double(pool)).rounded(.down))
            result[stat] = 1 + min(share, remaining)
            remaining -= min(share, remaining)
        }

        // Rounding down leaves a point or two over. They go to whatever was
        // highest, which is the stat the player cared about.
        for stat in Stat.allCases.sorted(by: { stats[$0] > stats[$1] }) where remaining > 0 {
            let room = min(remaining, 10 - result[stat])
            result[stat] += room
            remaining -= room
        }

        return result
    }
}

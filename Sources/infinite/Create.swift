import AdventureCore
import Foundation

/// World creation, character creation, and the opening scene.
///
/// Resumable at every step, because it spans several model calls and a browser
/// closes. `campaign.stage` is the marker: a run that dies after the bible is
/// approved picks up at character creation rather than asking about genre again.
struct Create {
    let store: CampaignStore
    let smith: WorldSmith
    let narrator: Narrator
    let configuration: Configuration

    static func run(slug: String, dataRoot: DataRoot, verbose: Bool) async throws {
        let configuration = (try? Configuration.load(from: dataRoot.configFile)) ?? Configuration()
        let resolver = BinaryResolver(configured: ["agy": configuration.binaries.agy])
        let narrator = Narrator.build(configuration: configuration, resolver: resolver)

        guard narrator.isAvailable else {
            print("The game master is unreachable: `agy` was not found. Run `infinite doctor`.")
            exit(1)
        }

        let store = try await CampaignStore.open(slug: slug, dataRoot: dataRoot)
        let create = Create(
            store: store,
            smith: WorldSmith(narrator: narrator),
            narrator: narrator,
            configuration: configuration
        )

        var campaign = try await store.campaign()

        switch campaign.stage {
        case .world:
            campaign = try await create.buildWorld(campaign, verbose: verbose)
            fallthrough
        case .character:
            campaign = try await create.buildCharacter(campaign, verbose: verbose)
            fallthrough
        case .opening:
            try await create.open(campaign, verbose: verbose)
        case .playing:
            print("'\(slug)' is already underway. Play it with: infinite play \(slug)")
            return
        }

        print("\n\(Ink.dim)Play on with: infinite play \(slug)\(Ink.reset)\n")
    }

    // MARK: - The world

    private func buildWorld(_ campaign: Campaign, verbose: Bool) async throws -> Campaign {
        var campaign = campaign
        print("\n\(Ink.bold)── Building a world ─────────────────────────────\(Ink.reset)")

        // Asked first, because it is the only answer here that cannot be changed
        // later. The level below it can be changed at any point mid-campaign — that
        // is the whole point of the mode — but a world narrated in Japanese from
        // turn one cannot become an English one, and the reverse is worse.
        let mode = Ask.choice("Which game?", options: GameMode.allCases.map {
            "\($0.rawValue) — \($0.label). \($0.blurb)"
        }, allowOther: false)
        campaign.mode = GameMode(rawValue: String(mode.prefix(while: { $0 != " " }))) ?? .standard

        if campaign.mode.teachesLanguage {
            print("\n\(Ink.dim)You can change this whenever you like, mid-scene, without")
            print("rewriting anything already narrated.\(Ink.reset)")

            let level = Ask.choice("Starting level?", options: JapaneseLevel.allCases.map {
                "\($0.rawValue) — \($0.sentences)"
            }, allowOther: false)
            campaign.jlptLevel = JapaneseLevel(rawValue: String(level.prefix(while: { $0 != " " }))) ?? .n5
        }

        campaign.genre = Ask.choice("What kind of world?", options: [
            "medieval fantasy",
            "futuristic dystopia",
            "1920s gangsters",
            "space opera",
            "weird west",
            "cosmic horror",
            "post-apocalypse",
            "gaslamp fantasy",
        ])

        let scale = Ask.choice("How much of it are we in?", options: [
            "city — one place, known well",
            "region — a handful of towns and the road between",
            "continent — kingdoms, borders, long journeys",
            "planet — one world, many cultures",
            "system — planets and the ships between them",
            "galaxy — everything, and it is very large",
        ], allowOther: false)
        campaign.scale = Scale(rawValue: String(scale.prefix(while: { $0 != " " }))) ?? .region

        print("\n\(Ink.bold)Set the tone.\(Ink.reset) \(Ink.dim)0 is none of it, 10 is as much as it will take.")
        print("These numbers go into every single turn, forever — they are what stops")
        print("a funny world going grim by turn sixty.\(Ink.reset)")

        campaign.tone = Tone(
            humour: Ask.number("humour", range: 0...10, default: 4),
            grit: Ask.number("grit", range: 0...10, default: 5),
            darkness: Ask.number("darkness", range: 0...10, default: 5),
            weirdness: Ask.number("weirdness", range: 0...10, default: 5),
            power: Ask.number("magic or advanced tech", range: 0...10, default: 5),
            combat: Ask.number("how often trouble turns violent", range: 0...10, default: 4)
        )

        let difficulty = Ask.choice("How hard should it be?", options: [
            "forgiving — the dice are kind",
            "standard",
            "harsh — the dice are not kind",
        ], allowOther: false)
        campaign.difficulty = Difficulty(rawValue: String(difficulty.prefix(while: { $0 != " " }))) ?? .standard

        campaign.wishes = Ask.text(
            "Anything you particularly want? \(Ink.dim)(\"there should be a heist\", \"no dragons\")\(Ink.reset)"
        )

        // Saved before the first model call, so a failure there costs the call and
        // not the answers.
        try await store.save(campaign)

        var draft = try await spin("Inventing a world") {
            try await smith.draftWorld(for: campaign, onProgress: progress(verbose))
        }
        draft.bible.normalise()

        // The refinement loop. Unbounded on purpose: this is the one part of the
        // game the player is allowed to keep pushing on until it is right, and it
        // costs one call per pass.
        while true {
            show(draft)

            if Ask.confirm("Keep this world?") { break }

            let instruction = Ask.text("What should change?")
            guard !instruction.isEmpty else { continue }

            draft = try await spin("Revising") {
                try await smith.refineWorld(
                    draft, for: campaign, instruction: instruction,
                    onProgress: progress(verbose)
                )
            }
            draft.bible.normalise()
        }

        campaign.title = draft.title
        campaign.currencyName = draft.currencyName
        campaign.stage = .character
        try await store.save(campaign)
        try await store.save(draft.bible)

        // Regions and factions become entities immediately, so they are searchable
        // and briefable from turn one rather than being prose nobody can look up.
        for region in draft.bible.regions {
            var entity = Entity(id: DeltaApplier.slug(region.name, kind: .place), kind: .place, name: region.name)
            entity.summary = [region.feel, region.tension].filter { !$0.isEmpty }.joined(separator: ". ")
            entity.importance = 2
            try await store.upsert(entity, turn: 0)
        }
        for faction in draft.bible.factions {
            var entity = Entity(id: DeltaApplier.slug(faction.name, kind: .faction), kind: .faction, name: faction.name)
            entity.summary = "Wants \(faction.wants). Hates \(faction.hates)."
            entity.importance = 2
            try await store.upsert(entity, turn: 0)
            try await store.addFact("Wants \(faction.wants)", to: entity.id, turn: 0)
            try await store.addFact("Hates \(faction.hates)", to: entity.id, turn: 0)
        }
        for fact in draft.bible.lore {
            var entity = Entity(id: DeltaApplier.slug("history", kind: .organisation), kind: .organisation, name: "History")
            entity.summary = "What everyone here knows about the past."
            entity.importance = 1
            try await store.upsert(entity, turn: 0)
            try await store.addFact(fact, to: entity.id, turn: 0)
        }

        return campaign
    }

    private func show(_ draft: WorldSmith.Draft) {
        let bible = draft.bible
        print("\n\(Ink.bold)\(draft.title)\(Ink.reset)\n")
        print(wrap(bible.premise))
        print("\n\(Ink.dim)What the game master will see every turn:\(Ink.reset)")
        print(wrap(bible.digest))
        print("\n\(Ink.dim)What is possible here:\(Ink.reset) \(wrap(bible.rulesOfTheWorld))")

        print("\n\(Ink.bold)Places\(Ink.reset)")
        for region in bible.regions {
            print("  \(region.name) — \(region.feel)")
            print("    \(Ink.dim)\(region.tension)\(Ink.reset)")
        }

        print("\n\(Ink.bold)Powers\(Ink.reset)")
        for faction in bible.factions {
            print("  \(faction.name) — wants \(faction.wants); hates \(faction.hates)")
        }

        print("\n\(Ink.bold)History\(Ink.reset)")
        for fact in bible.lore { print("  · \(fact)") }

        print("\n\(Ink.bold)You could be\(Ink.reset)")
        print("  \(Ink.dim)origins:\(Ink.reset) \(bible.characterOptions.origins.joined(separator: ", "))")
        print("  \(Ink.dim)work:\(Ink.reset) \(bible.characterOptions.professions.joined(separator: ", "))")
        print("  \(Ink.dim)past:\(Ink.reset) \(bible.characterOptions.backgrounds.joined(separator: ", "))")
        print("\n  \(Ink.dim)money is called \(draft.currencyName) · "
            + "stats: \(Stat.allCases.map { bible.label(for: $0) }.joined(separator: ", "))\(Ink.reset)")
    }

    // MARK: - The character

    private func buildCharacter(_ campaign: Campaign, verbose: Bool) async throws -> Campaign {
        var campaign = campaign
        let bible = try await store.bible()
        var character = try await store.character()

        print("\n\(Ink.bold)── Building a character ─────────────────────────\(Ink.reset)")
        print("\(Ink.dim)Everything offered here comes from this world. That is the point.\(Ink.reset)")

        character.origin = Ask.choice("Where are you from?", options: bible.characterOptions.origins)
        character.profession = Ask.choice("What do you do?", options: bible.characterOptions.professions)
        character.background = Ask.choice("What happened before this?", options: bible.characterOptions.backgrounds)

        let suggestions = bible.namingStyle.people.isEmpty ? "" : " \(Ink.dim)(like \(bible.namingStyle.people.prefix(3).joined(separator: ", ")))\(Ink.reset)"
        character.name = Ask.text("What are you called?\(suggestions)", default: bible.namingStyle.people.first ?? "Wren")
        character.motivation = Ask.text("What do you want?")
        character.appearance = Ask.text("What do you look like? \(Ink.dim)(optional)\(Ink.reset)")

        try await store.save(character)

        // Outfitting runs before the points are spent, so its suggested spread can
        // be offered as the defaults. A safe-cracker who has to be told that Moxie
        // is the interesting stat has already had a worse time than they needed to.
        let outfit = try await spin("Furnishing a life") {
            try await smith.outfit(
                character, campaign: campaign, bible: bible,
                statTotal: configuration.game.startingStatPool + Stat.allCases.count,
                onProgress: progress(verbose)
            )
        }

        character.stats = allocate(
            pool: configuration.game.startingStatPool,
            bible: bible,
            suggestion: outfit.suggestedStats
        )

        character.backstory = outfit.backstory
        if character.appearance.isEmpty { character.appearance = outfit.appearance }
        character.currency = max(0, outfit.currency)
        character.level = 1
        character.xp = 0
        character.hpMax = Progression.hpMax(
            might: character.stats.might, level: 1, rules: configuration.game
        )
        character.hp = character.hpMax

        var start = Entity(
            id: outfit.location.id.isEmpty ? "loc_start" : outfit.location.id,
            kind: .place,
            name: outfit.location.name.isEmpty ? "Where it starts" : outfit.location.name
        )
        start.summary = outfit.location.summary
        start.importance = 3
        try await store.upsert(start, turn: 0)
        character.locationID = start.id

        for item in outfit.items where !item.item.isEmpty {
            try await store.addItem(InventoryItem(
                item: item.item,
                isQuestItem: item.isQuestItem,
                notes: item.notes,
                acquiredTurn: 0
            ))
        }

        try await store.save(character)

        print("\n\(Ink.bold)\(character.name)\(Ink.reset) — \(character.origin) \(character.profession)")
        print(wrap(character.backstory))
        print("\n\(Ink.dim)  \(Stat.allCases.map { "\(bible.label(for: $0)) \(character.stats[$0])" }.joined(separator: "  "))")
        print("  HP \(character.hp)/\(character.hpMax) · \(character.currency) \(campaign.currencyName)")
        for item in try await store.inventory() {
            print("  \(item.isQuestItem ? "★" : "·") \(item.item)")
        }
        print("  \(start.name) — \(start.summary)\(Ink.reset)")

        campaign.stage = .opening
        try await store.save(campaign)
        return campaign
    }

    /// Spends the stat pool.
    ///
    /// A floor of 1 in everything, then the pool on top, so nothing can be zeroed —
    /// a stat of 0 makes an entire kind of action impossible for the whole campaign,
    /// which is a decision nobody makes deliberately at character creation.
    private func allocate(pool: Int, bible: Bible, suggestion: Stats?) -> Stats {
        var stats = Stats(might: 1, wits: 1, charm: 1, guile: 1)
        var remaining = pool

        print("\n\(Ink.bold)Spend \(pool) points.\(Ink.reset) \(Ink.dim)Everything starts at 1, nothing goes above \(configuration.game.maxStat).\(Ink.reset)")
        for stat in Stat.allCases {
            print("  \(Ink.dim)\(bible.label(for: stat)) — \(stat.governs)\(Ink.reset)")
        }
        if suggestion != nil {
            print("  \(Ink.dim)The defaults are what this profession suggests. Press enter to take them.\(Ink.reset)")
        }

        for (index, stat) in Stat.allCases.enumerated() {
            let last = index == Stat.allCases.count - 1
            let ceiling = min(configuration.game.maxStat - 1, remaining)

            // The last stat takes whatever is left rather than asking, because
            // asking invites spending points that do not exist.
            guard !last else {
                stats[stat] += min(ceiling, remaining)
                remaining = 0
                continue
            }

            // The suggestion arrives as a finished sheet (floor included), so the
            // points *to spend* on this stat are one less than it proposes. It is
            // clamped because a model asked for a spread totalling N will
            // occasionally hand back one totalling N+3.
            let proposed = suggestion.map { max(0, $0[stat] - 1) }
                ?? remaining / (Stat.allCases.count - index)

            let spend = Ask.number(
                "\(bible.label(for: stat)) +\(Ink.dim) \(remaining) left\(Ink.reset)",
                range: 0...ceiling,
                default: min(proposed, ceiling)
            )

            stats[stat] += spend
            remaining -= spend
        }

        return stats
    }

    // MARK: - The opening

    private func open(_ campaign: Campaign, verbose: Bool) async throws {
        print("\n\(Ink.bold)── The beginning ───────────────────────────────\(Ink.reset)")

        // An ordinary turn with no input. Giving the opening its own path would
        // mean two places to keep the tone and the delta contract correct.
        let engine = TurnEngine(store: store, narrator: narrator, configuration: configuration)
        let outcome = try await spin("Opening the scene") {
            try await engine.play("", onProgress: progress(verbose))
        }

        print("\n\(outcome.turn.narration)\n")
        for warning in outcome.turn.warnings {
            print("\(Ink.dim)   ⚠ \(warning)\(Ink.reset)")
        }
    }

    // MARK: - Presentation

    /// The live monologue callback, or nothing when quiet.
    ///
    /// Built here with an explicit type rather than inline: a ternary choosing
    /// between a closure and `nil` gives the type checker nothing to infer from
    /// and it gives up outright.
    private func progress(_ verbose: Bool) -> (@Sendable (String) async -> Void)? {
        guard verbose else { return nil }
        return { message in await SharedSpinner.current?.note(message) }
    }

    private func spin<Value>(_ label: String, _ body: () async throws -> Value) async rethrows -> Value {
        let spinner = Spinner()
        SharedSpinner.current = spinner
        await spinner.note("\(label)…")
        await spinner.start()

        do {
            let value = try await body()
            await spinner.stop()
            SharedSpinner.current = nil
            return value
        } catch {
            await spinner.stop()
            SharedSpinner.current = nil
            throw error
        }
    }

    /// Wraps to the terminal width, one paragraph at a time.
    ///
    /// Paragraph-wise because splitting the whole text on spaces treats a blank
    /// line as part of a word, which reflowed a two-paragraph premise into one
    /// block with a stray break in the middle of a sentence.
    private func wrap(_ text: String, width: Int = 78) -> String {
        text
            .components(separatedBy: "\n\n")
            .map { paragraph -> String in
                var lines: [String] = []
                var line = ""

                for word in paragraph.split(whereSeparator: \.isWhitespace) {
                    if !line.isEmpty, line.count + word.count + 1 > width {
                        lines.append(line)
                        line = String(word)
                    } else {
                        line += line.isEmpty ? String(word) : " \(word)"
                    }
                }
                if !line.isEmpty { lines.append(line) }
                return lines.joined(separator: "\n")
            }
            .joined(separator: "\n\n")
    }
}

/// The spinner currently on screen, so a progress callback handed to the core can
/// reach it without every call site threading one through.
///
/// `nonisolated(unsafe)` is sound only because creation is strictly sequential:
/// one wizard, one call at a time, on one terminal. The browser in Phase 5 pushes
/// progress over SSE instead and this goes away.
enum SharedSpinner {
    nonisolated(unsafe) static var current: Spinner?
}

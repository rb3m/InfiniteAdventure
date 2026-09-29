import AdventureCore
import Foundation

/// The game, in a terminal.
///
/// Phase 5 puts this behind a browser, but the loop stays exactly this shape: read
/// a line, play a turn, show the scene and what it changed. Building it here first
/// is what lets the turn engine be judged on its own, before any HTTP exists to
/// blame. See PRD.md §10.
struct Play {
    let store: CampaignStore
    let engine: TurnEngine
    let bible: Bible
    let campaign: Campaign

    static func start(slug: String, dataRoot: DataRoot, verbose: Bool) async throws {
        let configuration = (try? Configuration.load(from: dataRoot.configFile)) ?? Configuration()
        let resolver = BinaryResolver(configured: ["agy": configuration.binaries.agy])
        let narrator = Narrator.build(configuration: configuration, resolver: resolver)

        guard narrator.isAvailable else {
            print("The game master is unreachable: `agy` was not found. Run `infinite doctor`.")
            exit(1)
        }

        let store = try await CampaignStore.open(slug: slug, dataRoot: dataRoot)
        let campaign = try await store.campaign()

        guard campaign.stage == .playing else {
            print("Campaign '\(slug)' has no world yet. Phase 3 adds creation; for now: infinite seed \(slug)")
            exit(1)
        }

        let play = Play(
            store: store,
            engine: TurnEngine(store: store, narrator: narrator, configuration: configuration),
            bible: try await store.bible(),
            campaign: campaign
        )
        try await play.loop(verbose: verbose)
    }

    private func loop(verbose: Bool) async throws {
        print("\n\(Ink.dim)── \(campaign.title) ──────────────────────────────\(Ink.reset)")
        try await showSheet()

        // Turn 0 means the scene has never been opened, so the first turn is the
        // opening rather than a response to anything.
        if campaign.turn == 0 {
            try await turn("", verbose: verbose)
        } else if let last = try await store.turn(campaign.turn) {
            print("\n\(last.narration)\n")
        }

        while let line = readLine(strippingNewline: true) {
            let input = line.trimmingCharacters(in: .whitespacesAndNewlines)

            switch input.lowercased() {
            case "": continue
            case "quit", "exit": return
            case "sheet": try await showSheet(); continue
            case "bag": try await showInventory(); continue
            case "log": try await showLog(); continue
            default: break
            }

            // The same rule the browser gets, from the same function. A terminal
            // that treated "Game Master, ..." as a move would be a second answer
            // to the one question this codebase decides in exactly one place.
            if let addressed = Aside.addressed(in: input) {
                let campaign = try await store.campaign()
                let kind = campaign.mode.teachesLanguage ? addressed.kind : .world
                try await ask(addressed.question, kind: kind, verbose: verbose)
                continue
            }

            // Same rule, same function, same reason. A terminal that played an
            // English turn where the browser refused one would be a second answer
            // to a question this codebase decides in exactly one place.
            if try await store.campaign().mode.teachesLanguage, JapaneseInput.refuses(input) {
                print("\n\(Ink.dim)\(JapaneseInput.refusal)\(Ink.reset)\n")
                continue
            }

            try await turn(input, verbose: verbose)
        }
    }

    private func ask(_ question: String, kind: Aside.Kind, verbose: Bool) async throws {
        let spinner = Spinner()
        await spinner.start()

        let aside = try await engine.ask(question, kind: kind) { message in
            guard verbose else { return }
            await spinner.note(message)
        }

        await spinner.stop()

        // Dimmed, and said out loud to be out of character. On screen it must not
        // look like a scene, because the one thing it promises is that no scene
        // happened.
        print("\n\(Ink.dim)── out of character ──\(Ink.reset)")
        print("\(Ink.dim)\(aside.answer)\(Ink.reset)")
        print("\(Ink.dim)── nothing moved ──\(Ink.reset)\n")
    }

    private func turn(_ input: String, verbose: Bool) async throws {
        let spinner = Spinner()
        await spinner.start()

        let outcome = try await engine.play(input) { message in
            guard verbose else { return }
            await spinner.note(message)
        }

        await spinner.stop()

        print("\n\(outcome.turn.narration)\n")

        if let check = outcome.applied.check {
            let verdict = check.succeeded ? "succeeded" : "failed"
            let sign = check.margin >= 0 ? "+" : ""
            print("\(Ink.dim)── \(bible.label(for: check.stat)) · \(check.tier.rawValue) · "
                + "\(verdict) by \(sign)\(check.margin) "
                + "(d20 \(check.roll) \(check.modifier >= 0 ? "+" : "")\(check.modifier) vs \(check.dc))\(Ink.reset)")
        }

        var notes: [String] = []
        if outcome.applied.damageDealt > 0 { notes.append("dealt \(outcome.applied.damageDealt)") }
        if outcome.applied.damageTaken > 0 { notes.append("took \(outcome.applied.damageTaken)") }
        if outcome.applied.xpAwarded > 0 { notes.append("+\(outcome.applied.xpAwarded) XP") }
        if outcome.applied.levelsGained > 0 { notes.append("LEVEL UP") }
        if !notes.isEmpty { print("\(Ink.dim)── \(notes.joined(separator: " · "))\(Ink.reset)") }

        if let toll = outcome.applied.toll {
            print("\n\(Ink.dim)── You died. Lost \(toll.currencyLost) \(campaign.currencyName)"
                + " and \(toll.xpLost) XP"
                + (toll.itemDropped.map { ", and dropped \($0) where you fell" } ?? "")
                + ". Woke at \(toll.healedTo) HP.\(Ink.reset)")
        }

        if !outcome.applied.suggestedActions.isEmpty {
            print("\(Ink.dim)   \(outcome.applied.suggestedActions.joined(separator: "  ·  "))\(Ink.reset)")
        }

        // Warnings are printed rather than swallowed. Most of them mean the game
        // master and the database disagree about something, which is exactly the
        // failure this design exists to make visible.
        for warning in outcome.turn.warnings {
            print("\(Ink.dim)   ⚠ \(warning)\(Ink.reset)")
        }

        if verbose {
            print("\(Ink.dim)   [briefing ≈\(outcome.briefingTokens) tokens · "
                + "\(outcome.turn.elapsedMilliseconds)ms · turn \(outcome.turn.n)]\(Ink.reset)")
        }

        print("")
    }

    private func showSheet() async throws {
        let character = try await store.character()
        let stats = Stat.allCases
            .map { "\(bible.label(for: $0)) \(character.stats[$0])" }
            .joined(separator: "  ")

        print("\(Ink.dim)\(character.name) — level \(character.level), \(character.xp) XP")
        print("   HP \(character.hp)/\(character.hpMax)   \(stats)")
        print("   \(character.currency) \(campaign.currencyName)"
            + (character.conditions.isEmpty ? "" : "   ⚑ " + character.conditions.joined(separator: ", ")))
        print("\(Ink.reset)")
    }

    private func showInventory() async throws {
        let bag = try await store.inventory()
        guard !bag.isEmpty else { return print("\(Ink.dim)   (carrying nothing)\(Ink.reset)\n") }

        print("\(Ink.dim)")
        for item in bag {
            let count = item.quantity > 1 ? " ×\(item.quantity)" : ""
            print("   \(item.isQuestItem ? "★" : "·") \(item.item)\(count)")
        }
        print("\(Ink.reset)")
    }

    private func showLog() async throws {
        let turns = try await store.recentTurns(limit: 8)
        print("\(Ink.dim)")
        for turn in turns {
            print("   [\(turn.n)] \(turn.summary.isEmpty ? "—" : turn.summary)")
        }
        print("\(Ink.reset)")
    }
}

/// A one-line progress indicator, so a 20-second turn does not read as a hang.
actor Spinner {
    private var task: Task<Void, Never>?
    private var lastNote = ""

    func start() {
        task = Task {
            let frames = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"]
            var index = 0
            while !Task.isCancelled {
                let note = await self.currentNote()
                FileHandle.standardError.write(Data("\r\(Ink.dim)\(frames[index % frames.count]) \(note)\(Ink.reset)   ".utf8))
                index += 1
                try? await Task.sleep(for: .milliseconds(90))
            }
        }
    }

    func note(_ message: String) {
        lastNote = String(message.prefix(70)).replacingOccurrences(of: "\n", with: " ")
    }

    private func currentNote() -> String {
        lastNote.isEmpty ? "the game master is writing…" : lastNote
    }

    func stop() {
        task?.cancel()
        task = nil
        FileHandle.standardError.write(Data("\r\u{1B}[2K".utf8))
    }
}

enum Ink {
    static let dim = "\u{1B}[2m"
    static let reset = "\u{1B}[0m"
}

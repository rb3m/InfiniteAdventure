import Foundation

/// Folding finished turns into the record.
///
/// This is what keeps a long campaign both affordable and coherent. Without it,
/// everything past the last three verbatim turns rests on FTS recall of entities
/// and facts — which retrieves *things* well and the shape of a story not at all.
/// A promise made on turn 9 is not an entity.
///
/// Two levels, both of them the game master's own account rather than a
/// re-summarisation of its prose: a **window** folds `recapWindow` finished turns
/// out of their `narration_summary` lines, and a **chapter** folds
/// `chapterWindows` finished windows out of their recaps. `PRD.md` §6.2 §7.
///
/// The folding happens at the *start* of a turn rather than at the end of the one
/// that completed a window, and that is the load-bearing decision here. It means
/// the work runs inside the turn gate, so it can never contend with a turn for
/// the one agy subprocess the Mini can afford; it means a service killed
/// mid-fold, or a rewind that rewrote history, is repaired by the next turn
/// rather than leaving a permanent hole; and it means the briefing being built
/// this turn already contains what was just folded. The cost is that one turn in
/// twelve carries two model calls, which is the same total work moved by one
/// turn — and it is announced through the monologue so it does not read as a hang.
public struct Chronicler: Sendable {
    let narrator: Narrator
    let configuration: Configuration.Briefing

    public init(narrator: Narrator, configuration: Configuration.Briefing) {
        self.narrator = narrator
        self.configuration = configuration
    }

    // MARK: - What is owed

    /// A fold that has not been done yet.
    public struct Job: Sendable, Equatable {
        public enum Kind: String, Sendable { case window, chapter }

        public let kind: Kind
        public let from: Int
        public let to: Int
    }

    /// Everything outstanding, oldest first — a pure function of the turn count
    /// and the recaps already stored.
    ///
    /// Separate from the work of doing it so the rule can be tested without a
    /// model, a database or a clock. It is also the reason a rewind needs no
    /// special handling anywhere: after one, this simply reports fewer jobs, and
    /// recaps covering turns that no longer exist are the caller's to clear.
    public static func outstanding(
        latestTurn: Int,
        existing: [Recap],
        window: Int,
        chapterWindows: Int
    ) -> [Job] {
        guard window > 0, chapterWindows > 0 else { return [] }

        let done = Set(existing.map { "\($0.kind):\($0.fromTurn):\($0.toTurn)" })
        func isDone(_ job: Job) -> Bool { done.contains("\(job.kind.rawValue):\(job.from):\(job.to)") }

        var jobs: [Job] = []

        // A window is folded only once it is complete. A half-finished window is
        // still inside the verbatim turns, so nothing is lost by waiting.
        let completeWindows = latestTurn / window
        for index in 0..<max(completeWindows, 0) {
            let job = Job(kind: .window, from: index * window + 1, to: (index + 1) * window)
            if !isDone(job) { jobs.append(job) }
        }

        // And a chapter only once every window inside it is folded — including
        // the ones this same pass is about to write, which is why the check is
        // arithmetic rather than a lookup.
        let completeChapters = completeWindows / chapterWindows
        let turnsPerChapter = window * chapterWindows
        for index in 0..<max(completeChapters, 0) {
            let job = Job(kind: .chapter, from: index * turnsPerChapter + 1, to: (index + 1) * turnsPerChapter)
            if !isDone(job) { jobs.append(job) }
        }

        return jobs
    }

    // MARK: - Doing it

    /// Writes every outstanding recap, and returns what it wrote.
    ///
    /// Never throws on the model's account. A recap that cannot be generated
    /// falls back to the turn summaries joined end to end — worse prose, the same
    /// facts — because the alternative is a permanent gap in the record that
    /// nothing will ever come back to fill. This is the same instinct as "nothing
    /// fails a turn", applied to the thing a turn is eventually made of.
    @discardableResult
    public func catchUp(
        store: CampaignStore,
        campaign: Campaign,
        bible: Bible,
        onProgress: (@Sendable (String) async -> Void)? = nil
    ) async throws -> [Recap] {
        let jobs = Self.outstanding(
            latestTurn: campaign.turn,
            existing: try await store.allRecaps(),
            window: configuration.recapWindow,
            chapterWindows: configuration.chapterWindows
        )

        guard !jobs.isEmpty else { return [] }

        var written: [Recap] = []

        for job in jobs {
            await onProgress?("Folding turns \(job.from)–\(job.to) into the record…")

            let material = try await material(for: job, store: store)
            guard !material.isEmpty else { continue }

            let recap = Recap(
                kind: job.kind.rawValue,
                fromTurn: job.from,
                toTurn: job.to,
                text: await fold(material, job: job, campaign: campaign, bible: bible)
            )

            try await store.save(recap)
            written.append(recap)
        }

        return written
    }

    /// What goes into the fold: turn summaries for a window, the window recaps
    /// themselves for a chapter. A chapter never re-reads the turns — it is a
    /// fold of folds, which is what keeps its cost flat as the campaign grows.
    private func material(for job: Job, store: CampaignStore) async throws -> [String] {
        switch job.kind {
        case .window:
            return try await store.turns(from: job.from, to: job.to)
                .map { $0.summary.isEmpty ? Self.condensedNarration($0) : $0.summary }
                .filter { !$0.isEmpty }
        case .chapter:
            return try await store.allRecaps()
                .filter { $0.kind == "window" && $0.fromTurn >= job.from && $0.toTurn <= job.to }
                .map(\.text)
        }
    }

    private static func condensedNarration(_ turn: Turn) -> String {
        BriefingBuilder.condense(turn.narration, to: 160)
    }

    private func fold(_ material: [String], job: Job, campaign: Campaign, bible: Bible) async -> String {
        let response = await narrator.execute(TurnRequest(
            prompt: prompt(material, job: job, campaign: campaign, bible: bible),
            isNewSession: true,
            onMonologue: nil
        ))

        guard !response.isError,
              let folded = try? JSONBlock.decode(Folded.self, from: response.response),
              !folded.recap.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        else {
            return Self.mechanical(material, limit: job.kind == .chapter ? 1200 : 900)
        }

        return folded.recap.trimmingCharacters(in: .whitespacesAndNewlines)
    }

    private struct Folded: Codable, Sendable {
        var recap: String = ""
    }

    /// The fallback. Not good prose, and it does not have to be: it holds the
    /// names, the debts and the promises, which is the whole job of a recap in a
    /// briefing. A gap here would be silent and permanent.
    static func mechanical(_ material: [String], limit: Int) -> String {
        BriefingBuilder.condense(material.joined(separator: " "), to: limit)
    }

    // MARK: - The prompt

    private func prompt(_ material: [String], job: Job, campaign: Campaign, bible: Bible) -> String {
        let isChapter = job.kind == .chapter
        let words = isChapter ? 150 : 120
        let source = isChapter ? "chapter summaries of a longer stretch" : "one-line summaries of consecutive turns"

        return """
        You are keeping the record for an ongoing tabletop campaign. This is not a
        scene and there is no player to address — it is the note your future self
        reads to remember what happened.

        THE WORLD
        \(bible.digest)

        WHAT TO FOLD (turns \(job.from)–\(job.to), in order — \(source))
        \(material.map { "  · \($0)" }.joined(separator: "\n"))

        Write one paragraph of at most \(words) words that a game master could read
        cold and still run the next scene without contradicting any of it.

        Keep, in this order of priority:
          · proper names — people, places, factions — exactly as spelled above
          · anything owed, promised, threatened or still unresolved
          · what changed about the character's standing, allegiances or reputation
          · where things were left

        Drop: atmosphere, description, dice, and anything the next scene does not
        need in order to stay consistent. Do not invent a single fact that is not
        above. Do not editorialise and do not address the player. Past tense.

        Reply with this JSON object and nothing else:

        {"recap": "…"}
        """
    }
}

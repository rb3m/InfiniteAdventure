import Foundation
import Testing

@testable import AdventureCore

/// Rolling recaps and chapter summaries. `PRD.md` §6.2 §7.
///
/// The scheduling rule is a pure function of the turn count and what is already
/// stored, so most of what matters here is testable without a model, a database
/// or a clock — which is why it was written as one.
@Suite("The chronicler")
struct ChroniclerTests {

    private func outstanding(turn: Int, existing: [Recap] = [], window: Int = 12, chapterWindows: Int = 4) -> [Chronicler.Job] {
        Chronicler.outstanding(
            latestTurn: turn, existing: existing, window: window, chapterWindows: chapterWindows
        )
    }

    private func window(_ from: Int, _ to: Int) -> Recap {
        Recap(kind: "window", fromTurn: from, toTurn: to, text: "…")
    }

    // MARK: - When a fold is owed

    @Test("Nothing is owed until a window is complete")
    func nothingBeforeTheFirstWindow() {
        #expect(outstanding(turn: 0).isEmpty)
        #expect(outstanding(turn: 11).isEmpty)

        // A half-finished window is still inside the verbatim turns, so waiting
        // costs nothing and folding early would fold turns twice.
        let due = outstanding(turn: 12)
        #expect(due.count == 1)
        #expect(due.first == Chronicler.Job(kind: .window, from: 1, to: 12))
    }

    @Test("A window already folded is not folded again")
    func foldingIsIdempotent() {
        #expect(outstanding(turn: 12, existing: [window(1, 12)]).isEmpty)
        #expect(outstanding(turn: 20, existing: [window(1, 12)]).isEmpty)

        let due = outstanding(turn: 24, existing: [window(1, 12)])
        #expect(due == [Chronicler.Job(kind: .window, from: 13, to: 24)])
    }

    @Test("A service that died mid-campaign catches up rather than skipping")
    func catchesUpOnEveryMissedWindow() {
        // Turn 40 with nothing folded: three complete windows are all owed, and
        // they come back oldest first so the chapter can be folded out of them.
        let due = outstanding(turn: 40)
        #expect(due == [
            Chronicler.Job(kind: .window, from: 1, to: 12),
            Chronicler.Job(kind: .window, from: 13, to: 24),
            Chronicler.Job(kind: .window, from: 25, to: 36),
        ])
    }

    @Test("A chapter closes when its windows do, and only then")
    func chaptersFoldFoldedWindows() {
        // Four windows is a chapter, so nothing at 36 and a chapter at 48.
        #expect(!outstanding(turn: 36).contains { $0.kind == .chapter })

        let due = outstanding(turn: 48)
        #expect(due.last == Chronicler.Job(kind: .chapter, from: 1, to: 48))
        // The chapter comes after the windows it is made of, in the same pass.
        #expect(due.filter { $0.kind == .window }.count == 4)
        #expect(due.firstIndex(where: { $0.kind == .chapter }) == due.count - 1)
    }

    @Test("A second chapter is owed at ninety-six turns and not before")
    func secondChapter() {
        let stored = (0..<8).map { window($0 * 12 + 1, ($0 + 1) * 12) }
            + [Recap(kind: "chapter", fromTurn: 1, toTurn: 48, text: "…")]

        #expect(outstanding(turn: 95, existing: stored).isEmpty)
        #expect(outstanding(turn: 96, existing: stored)
            == [Chronicler.Job(kind: .chapter, from: 49, to: 96)])
    }

    @Test("After a rewind the record simply owes less, with nothing to undo")
    func rewindNeedsNoSpecialCase() {
        // The player took back to turn 20. The window covering 13-24 was never
        // written, and asking again at turn 19 reports nothing outstanding.
        #expect(outstanding(turn: 19, existing: [window(1, 12)]).isEmpty)
    }

    @Test("A nonsense window is refused rather than looping forever")
    func degenerateConfiguration() {
        #expect(outstanding(turn: 50, window: 0).isEmpty)
        #expect(outstanding(turn: 50, chapterWindows: 0).isEmpty)
    }

    // MARK: - What is folded

    @Test("A recap that cannot be generated falls back rather than leaving a hole")
    func mechanicalFallback() {
        let summaries = [
            "Kestrel picked the cellar lock and woke the house.",
            "Halvard Mire called in the debt; Kestrel promised the ledger by Friday.",
        ]

        let folded = Chronicler.mechanical(summaries, limit: 900)

        // Worse prose, the same facts — which is the whole job of a recap in a
        // briefing. A gap here would be silent and permanent.
        #expect(folded.contains("Halvard Mire"))
        #expect(folded.contains("ledger"))
    }

    // MARK: - What the briefing is shown

    @Test("A window folded into a chapter is not also shown beside it")
    func foldedWindowsAreHidden() async throws {
        let root = DataRoot(url: URL(fileURLWithPath: NSTemporaryDirectory())
            .appendingPathComponent("infinite-chronicler-\(UUID().uuidString)", isDirectory: true))
        defer { try? FileManager.default.removeItem(at: root.url) }

        let store = try await CampaignStore.open(slug: "ravensmoor", dataRoot: root)

        for index in 0..<4 {
            try await store.save(Recap(
                kind: "window", fromTurn: index * 12 + 1, toTurn: (index + 1) * 12,
                text: "window \(index + 1)"
            ))
        }
        try await store.save(Recap(kind: "chapter", fromTurn: 1, toTurn: 48, text: "chapter 1"))
        try await store.save(Recap(kind: "window", fromTurn: 49, toTurn: 60, text: "window 5"))

        // Everything is still in the table — the record is append-only, and a
        // rewind may want the finer grain back.
        #expect(try await store.allRecaps().count == 6)

        // But the briefing sees the chapter, and only the window after it.
        let shown = try await store.recaps(before: 100)
        #expect(shown.map(\.text) == ["chapter 1", "window 5"])
    }

    @Test("A recap reaching into the verbatim turns is still shown")
    func recapOverlappingVerbatimIsKept() async throws {
        let root = DataRoot(url: URL(fileURLWithPath: NSTemporaryDirectory())
            .appendingPathComponent("infinite-chronicler-\(UUID().uuidString)", isDirectory: true))
        defer { try? FileManager.default.removeItem(at: root.url) }

        let store = try await CampaignStore.open(slug: "ravensmoor", dataRoot: root)
        try await store.save(Recap(kind: "window", fromTurn: 1, toTurn: 12, text: "the first twelve"))

        // Turn 13 is about to be briefed, quoting turns 10-12 verbatim. The
        // window covering 1-12 overlaps those three — and also covers 1 to 9,
        // which nothing else in the briefing does.
        //
        // Found by playing turn 13 for real: the fold ran, the story dialog
        // showed the recap, and the briefing on disk went straight from the
        // rules to three verbatim turns with nine turns of story missing.
        let shown = try await store.recaps(before: 10)
        #expect(shown.map(\.text) == ["the first twelve"])

        // And it is still excluded once it is genuinely all in the past — which
        // cannot happen for a window, but keeps the rule honest.
        #expect(try await store.recaps(before: 1).isEmpty)
    }

    @Test("Turns come back as an inclusive range, in order")
    func turnRange() async throws {
        let root = DataRoot(url: URL(fileURLWithPath: NSTemporaryDirectory())
            .appendingPathComponent("infinite-chronicler-\(UUID().uuidString)", isDirectory: true))
        defer { try? FileManager.default.removeItem(at: root.url) }

        let store = try await CampaignStore.open(slug: "ravensmoor", dataRoot: root)
        for n in 1...20 {
            var turn = Turn(n: n)
            turn.summary = "turn \(n)"
            try await store.record(turn)
        }

        let folded = try await store.turns(from: 5, to: 8)
        #expect(folded.map(\.n) == [5, 6, 7, 8])
    }
}

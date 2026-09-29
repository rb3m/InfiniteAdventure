import Foundation

/// Every check the game master could call for this turn, resolved in advance.
///
/// This is the mechanism that makes "the server resolves, the GM narrates" work in
/// a single model call. The problem it solves: only the GM can judge that "I vault
/// the fence and run" is a hard Guile check, but if the server is to own the
/// outcome it must know that *before* any prose exists. Asking first and narrating
/// second would cost two calls per turn.
///
/// So the server rolls the deck, computes what those dice already decided for
/// every stat at every tier, and hands the GM a menu. It picks the row the fiction
/// demands and writes prose that agrees with the verdict. It never adds, never
/// compares, never decides.
///
/// Two properties follow, and both matter:
///
/// - The dice were cast **before** the GM saw the player's input, so it cannot
///   choose an outcome and reverse-engineer a check that yields it.
/// - Everything is re-checked on the way back. A delta claiming damage the ledger
///   did not authorise is overridden, and the discrepancy recorded.
public struct OutcomeLedger: Sendable {

    /// One pre-resolved cell: what happens if the GM calls for this stat at this
    /// tier, using this slot's die.
    public struct Outcome: Sendable, Equatable {
        public let stat: Stat
        public let tier: Tier
        public let slot: Int
        public let roll: Int
        public let modifier: Int
        public let dc: Int

        public var total: Int { roll + modifier }
        public var margin: Int { total - dc }
        public var succeeded: Bool { margin >= 0 }

        /// Damage dealt on a success, by how comfortably it landed. Bands rather
        /// than a formula so the GM can be told the number in words it can
        /// narrate — "heavy", "solid", "glancing" — and still have the server own
        /// the arithmetic.
        public var damageDealt: Int {
            guard succeeded else { return 0 }
            if margin >= 8 { return 14 }
            if margin >= 4 { return 9 }
            return 5
        }

        public var band: String {
            guard succeeded else { return margin <= -6 ? "disaster" : "failure" }
            if margin >= 8 { return "triumph" }
            if margin >= 4 { return "success" }
            return "narrow success"
        }
    }

    public let slots: [Int]
    public let ladder: DifficultyLadder
    public let outcomes: [Outcome]
    /// What a failed check costs against each hostile present, precomputed so the
    /// GM never has to work out a damage number.
    public let hostiles: [Hostile]

    public struct Hostile: Sendable, Equatable {
        public let id: String
        public let name: String
        public let threat: Int
        public let hp: Int

        /// What it costs the player to fail against this thing. Scaled by threat,
        /// and by *how badly* the check failed — a near miss should sting, not
        /// maim.
        public func damage(margin: Int) -> Int {
            let base = 3 + threat * 2
            return margin <= -3 ? base + threat * 2 : base
        }
    }

    public init(
        character: Character,
        difficulty: Difficulty,
        hostiles: [Entity],
        deck: [Int]
    ) {
        self.slots = deck
        self.ladder = DifficultyLadder(difficulty: difficulty)

        var resolved: [Outcome] = []
        for (index, roll) in deck.enumerated() {
            for stat in Stat.allCases {
                let modifier = Modifiers.total(stat: stat, character: character)
                for tier in Tier.allCases {
                    resolved.append(Outcome(
                        stat: stat,
                        tier: tier,
                        slot: index + 1,
                        roll: roll,
                        modifier: modifier,
                        dc: ladder.dc(for: tier)
                    ))
                }
            }
        }
        self.outcomes = resolved

        self.hostiles = hostiles.map {
            Hostile(id: $0.id, name: $0.name, threat: $0.threat, hp: $0.hp ?? (10 + $0.threat * 6))
        }
    }

    public func outcome(slot: Int, stat: Stat, tier: Tier) -> Outcome? {
        outcomes.first { $0.slot == slot && $0.stat == stat && $0.tier == tier }
    }

    public func hostile(id: String) -> Hostile? {
        hostiles.first { $0.id == id }
    }

    /// The ledger as the game master reads it.
    ///
    /// Written as a table because the GM's job here is lookup, not reasoning, and
    /// a table is the format hardest to misread. Margins are included so narration
    /// can tell a hair's-breadth success from a crushing one — which is where the
    /// good scenes come from, and costs nothing to supply.
    public func render(labels: (Stat) -> String) -> String {
        var lines: [String] = []
        lines.append("=== OUTCOME LEDGER ===")
        lines.append("These dice are already cast. Choose the stat and difficulty the action")
        lines.append("deserves, then read the verdict and narrate it. Do not compute anything.")
        lines.append("")
        lines.append("Difficulty ladder: " + Tier.allCases
            .map { "\($0.rawValue) \(ladder.dc(for: $0))" }
            .joined(separator: " · "))
        lines.append("")

        for slot in 1...max(slots.count, 1) {
            lines.append("SLOT \(slot)\(slot == 1 ? "  (use for the first check this turn)" : "")")
            lines.append("  " + "stat".padded(Self.statColumn) + Tier.allCases.map { $0.rawValue.padded(16) }.joined())

            for stat in Stat.allCases {
                var row = "  " + Self.heading(stat, labels: labels).padded(Self.statColumn)
                for tier in Tier.allCases {
                    guard let outcome = outcome(slot: slot, stat: stat, tier: tier) else { continue }
                    let verdict = outcome.succeeded ? "SUCCESS" : "FAIL"
                    let sign = outcome.margin >= 0 ? "+" : ""
                    row += "\(verdict) \(sign)\(outcome.margin)".padded(16)
                }
                lines.append(row)
            }
            lines.append("")
        }

        guard !hostiles.isEmpty else { return lines.joined(separator: "\n") }

        lines.append("IF IT COMES TO A FIGHT (only when intent is \"attack\")")
        for hostile in hostiles {
            lines.append("  \(hostile.name) — threat \(hostile.threat), \(hostile.hp) HP left.")
            lines.append("    Losing an exchange with them costs you \(hostile.damage(margin: -1))"
                + " HP, or \(hostile.damage(margin: -3)) HP if you failed by 3 or more.")
        }
        lines.append("  A landed blow deals: narrow 5 · solid 9 · triumph 14.")
        lines.append("  These people are not necessarily hostile. This is only what fighting them costs.")

        return lines.joined(separator: "\n")
    }

    /// Wide enough for the longest label a bible is likely to coin, plus its key.
    private static let statColumn = 22

    /// A row's label with the key the contract wants written beside it.
    ///
    /// The bible renames the stats for flavour, and for eighteen turns this table
    /// showed **only** the new name — so the game master read `Sinew` and declared
    /// `"stat": "sinew"`, which is not a `Stat`, so every check it called for was
    /// silently discarded and the `checks` table stayed empty. The fix is not to
    /// take the flavour away: the renamed word is what makes the right stat obvious
    /// in a world that calls it that. It is to print the word the world uses and
    /// the word the wire uses together, so reading the row and obeying the contract
    /// are the same act.
    private static func heading(_ stat: Stat, labels: (Stat) -> String) -> String {
        let label = labels(stat)
        return label.lowercased() == stat.rawValue ? stat.rawValue : "\(label) (\(stat.rawValue))"
    }
}

extension String {
    func padded(_ width: Int) -> String {
        count >= width ? self + " " : padding(toLength: width, withPad: " ", startingAt: 0)
    }
}

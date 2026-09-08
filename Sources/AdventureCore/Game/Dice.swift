import Foundation

/// The dice, and the one place a random number enters the game.
///
/// Seedable on purpose. A test that wants to prove the ledger resolves a hard
/// Guile check as a failure needs the roll to be known, and a bug report about a
/// turn that went strangely is answerable only if the roll can be reproduced from
/// what the `checks` table recorded.
public struct Dice: Sendable {
    private var generator: SplitMix64

    public init(seed: UInt64? = nil) {
        generator = SplitMix64(seed: seed ?? UInt64.random(in: .min ... .max))
    }

    public mutating func d20() -> Int { roll(sides: 20) }

    public mutating func roll(sides: Int) -> Int {
        Int(generator.next() % UInt64(sides)) + 1
    }

    /// The turn's deck: one roll per slot, drawn before the game master sees the
    /// player's input.
    ///
    /// The ordering is the whole safeguard. Because the dice are already cast, the
    /// GM cannot decide an outcome it likes and then reverse-engineer a check that
    /// produces it — it can only choose which pre-resolved outcome the fiction
    /// calls for. See PRD.md §5.2.
    public mutating func deck(slots: Int) -> [Int] {
        (0..<slots).map { _ in d20() }
    }
}

/// A small, fast, seedable generator.
///
/// Foundation's `SystemRandomNumberGenerator` cannot be seeded, and pulling in a
/// dependency for this would be absurd. SplitMix64 is a dozen lines and its
/// statistical quality is far beyond what a d20 needs.
struct SplitMix64: RandomNumberGenerator {
    private var state: UInt64

    init(seed: UInt64) {
        state = seed
    }

    mutating func next() -> UInt64 {
        state &+= 0x9E3779B97F4A7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58476D1CE4E5B9
        z = (z ^ (z >> 27)) &* 0x94D049BB133111EB
        return z ^ (z >> 31)
    }
}

/// What each difficulty tier is worth, shifted by the campaign's difficulty.
public struct DifficultyLadder: Sendable, Equatable {
    public let shift: Int

    public init(difficulty: Difficulty) {
        switch difficulty {
        case .forgiving: shift = -2
        case .standard: shift = 0
        case .harsh: shift = 2
        }
    }

    /// The base ladder. Spaced four apart, which given a d20 and a stat of 1-10
    /// means a competent character (stat 6) succeeds at standard about 60% of the
    /// time and at extreme about 25% — the spread that makes a tier choice
    /// actually mean something.
    public func dc(for tier: Tier) -> Int {
        let base: Int
        switch tier {
        case .trivial: base = 6
        case .easy: base = 10
        case .standard: base = 14
        case .hard: base = 18
        case .extreme: base = 22
        }
        return base + shift
    }
}

/// Modifiers that are not the stat itself.
///
/// Most conditions are flavour and carry no weight — the game master invents them
/// freely ("soaked", "blessed by the river"), and a system that assigned mechanics
/// to every invented word would be unpredictable in exactly the way this design
/// avoids. Only the ones listed here move a number, and being wounded or nearly
/// dead is the part a player would notice its absence in.
public enum Modifiers {

    /// Conditions with mechanical weight, and what they change.
    public static let known: [String: [Stat: Int]] = [
        "wounded": [.might: -2, .guile: -2],
        "exhausted": [.might: -1, .wits: -1, .charm: -1, .guile: -1],
        "drunk": [.wits: -2, .guile: -1, .charm: 1],
        "poisoned": [.might: -2, .wits: -1],
        "inspired": [.might: 1, .wits: 1, .charm: 1, .guile: 1],
        "hidden": [.guile: 2],
        "armed": [.might: 1],
        "disarmed": [.might: -2],
        "bound": [.might: -3, .guile: -3],
    ]

    /// The total modifier for one stat: the stat itself, plus conditions, plus the
    /// penalty for being nearly dead.
    public static func total(
        stat: Stat,
        character: Character
    ) -> Int {
        var total = character.stats[stat]

        for condition in character.conditions {
            total += known[condition.lowercased()]?[stat] ?? 0
        }

        // Below a quarter health, the body stops cooperating. Applied here rather
        // than as a condition so it cannot be cleared by a GM that forgets it.
        if character.hpMax > 0, character.hp * 4 <= character.hpMax {
            total += (stat == .might || stat == .guile) ? -2 : -1
        }

        return total
    }
}

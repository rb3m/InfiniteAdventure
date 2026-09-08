import Foundation

/// Levels, experience, health and death. Every number the player cares about is
/// computed here, and nowhere else.
///
/// The game master never sees these functions and never supplies their results —
/// it declares that something *happened* (`xp_flags`, a check, a hostile) and the
/// server decides what that is worth. A GM that could award its own XP would
/// inflate it, not from malice but because generosity reads as good narration.
public enum Progression {

    // MARK: - Experience

    /// What each flag is worth. Quest completion scales with tier and a survived
    /// encounter with threat, so the reward tracks the risk rather than the
    /// enthusiasm of the prose.
    public static func xp(for flags: [String], questTier: Int = 1, threat: Int = 1) -> Int {
        flags.reduce(0) { total, flag in
            switch flag {
            case "problem_solved": return total + 25
            case "discovery": return total + 15
            case "survived_encounter": return total + 10 * max(threat, 1)
            case "quest_completed": return total + 50 * max(questTier, 1)
            case "new_region": return total + 20
            default: return total
            }
        }
    }

    /// XP needed to *reach* a level: level² × 100. Level 2 at 400, level 5 at
    /// 2,500, level 10 at 10,000 — a curve that slows without ever stopping.
    public static func threshold(for level: Int) -> Int {
        level * level * 100
    }

    public static func level(forXP xp: Int, maximum: Int) -> Int {
        var level = 1
        while level < maximum, xp >= threshold(for: level + 1) { level += 1 }
        return level
    }

    public static func hpMax(might: Int, level: Int, rules: Configuration.Game) -> Int {
        rules.hpBase + rules.hpPerMight * might + rules.hpPerLevel * level
    }

    /// Applies experience and levels up as far as the new total allows.
    ///
    /// Returns the levels gained so the caller can tell the player. Each one
    /// grants a stat point, which is deliberately *not* auto-assigned: choosing
    /// where it goes is one of the few decisions the system has, and spending it
    /// silently would waste it.
    @discardableResult
    public static func award(
        xp amount: Int,
        to character: inout Character,
        rules: Configuration.Game
    ) -> Int {
        guard amount > 0 else { return 0 }

        let before = character.level
        character.xp += amount
        character.level = level(forXP: character.xp, maximum: rules.maxLevel)

        let gained = character.level - before
        guard gained > 0 else { return 0 }

        // A level-up restores the character to full, which is the traditional
        // reward and also the only healing the system guarantees.
        character.hpMax = hpMax(might: character.stats.might, level: character.level, rules: rules)
        character.hp = character.hpMax
        return gained
    }

    // MARK: - Damage

    public static func apply(damage: Int, to character: inout Character) {
        guard damage > 0 else { return }
        character.hp = max(0, character.hp - damage)
    }

    public static func heal(_ amount: Int, _ character: inout Character) {
        character.hp = min(character.hpMax, character.hp + amount)
    }

    // MARK: - Death

    /// What dying costs, and where it leaves you.
    ///
    /// No game over. The character wakes somewhere safe, poorer and a little less
    /// experienced — the GTA arrangement, which keeps a bad decision expensive
    /// without ending the story. Every number is computed here; the game master
    /// only narrates waking up.
    public struct DeathToll: Sendable, Equatable {
        public let currencyLost: Int
        public let xpLost: Int
        public let itemDropped: String?
        public let healedTo: Int
    }

    public static func die(
        _ character: inout Character,
        inventory: [InventoryItem],
        rules: Configuration.Game,
        randomiser: inout Dice
    ) -> DeathToll {
        let currencyLost = Int(Double(character.currency) * rules.deathCurrencyLoss)
        character.currency -= currencyLost

        // XP never falls below the current level's floor: you can be set back,
        // but you cannot be demoted. Losing a level to bad luck would undo an
        // hour of play and is the kind of punishment that stops people playing.
        let floor = threshold(for: character.level)
        let proposed = character.xp - Int(Double(character.xp) * rules.deathXPLoss)
        let xpLost = character.xp - max(proposed, floor)
        character.xp -= xpLost

        // Quest items always survive. Losing the thing the story is about would
        // strand the campaign, and no amount of consequence is worth that.
        let droppable = inventory.filter { !$0.isQuestItem }
        let dropped = droppable.isEmpty
            ? nil
            : droppable[randomiser.roll(sides: droppable.count) - 1].item

        character.conditions = []
        character.hpMax = hpMax(might: character.stats.might, level: character.level, rules: rules)
        character.hp = max(1, Int(Double(character.hpMax) * rules.deathHealthRestored))
        character.deaths += 1

        return DeathToll(
            currencyLost: currencyLost,
            xpLost: xpLost,
            itemDropped: dropped,
            healedTo: character.hp
        )
    }
}

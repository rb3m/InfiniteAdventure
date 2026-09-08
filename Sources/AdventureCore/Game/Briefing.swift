import Foundation

/// Everything the game master is told, on one turn.
///
/// The whole design rests on this file. Each turn is a fresh `agy` invocation
/// with no CLI thread (PRD.md §3), so what is assembled here is *all* the GM
/// knows — turn 200 is briefed exactly as firmly as turn 5, which is what stops
/// tone and continuity drifting.
///
/// Sections are ordered by how load-bearing they are, and dropped from the bottom
/// when the budget is tight. The rules and the output contract are never dropped:
/// a GM that has forgotten how to reply produces a turn that cannot be applied at
/// all, which is worse than one missing an old fact.
public struct Briefing: Sendable {
    public let text: String
    public let ledger: OutcomeLedger
    public let estimatedTokens: Int
    /// Sections the budget forced out, named.
    ///
    /// Reported rather than silent, and that is not a nicety: a briefing quietly
    /// missing its recap looks exactly like a game master with a poor memory, and
    /// the difference is only visible if the trimmer says so. It surfaces as a
    /// turn warning.
    public let dropped: [String]

    /// The rough token count. Four characters per token is crude, but it is
    /// counting the *budget*, not billing anybody, and it never underestimates
    /// English prose by enough to matter.
    static func estimateTokens(_ text: String) -> Int {
        text.count / 4
    }
}

/// Assembles the briefing from the database.
public struct BriefingBuilder: Sendable {
    let configuration: Configuration.Briefing

    public init(configuration: Configuration.Briefing = .init()) {
        self.configuration = configuration
    }

    public struct Inputs: Sendable {
        public var campaign: Campaign
        public var bible: Bible
        public var character: Character
        public var location: Entity?
        public var present: [Entity]
        public var quests: [Quest]
        public var inventory: [InventoryItem]
        public var recentTurns: [Turn]
        public var recaps: [Recap]
        public var recalled: [(Entity, [EntityFact])]
        public var playerInput: String
        public var ledger: OutcomeLedger

        public init(
            campaign: Campaign, bible: Bible, character: Character,
            location: Entity?, present: [Entity], quests: [Quest],
            inventory: [InventoryItem], recentTurns: [Turn], recaps: [Recap],
            recalled: [(Entity, [EntityFact])], playerInput: String, ledger: OutcomeLedger
        ) {
            self.campaign = campaign
            self.bible = bible
            self.character = character
            self.location = location
            self.present = present
            self.quests = quests
            self.inventory = inventory
            self.recentTurns = recentTurns
            self.recaps = recaps
            self.recalled = recalled
            self.playerInput = playerInput
            self.ledger = ledger
        }
    }

    public func build(_ inputs: Inputs) -> Briefing {
        // Assembled as (section, droppable) so trimming is one pass over a list
        // rather than a chain of conditionals that has to be re-read to work out
        // what actually survives.
        var sections: [Section] = [
            Section("rules", rules(inputs)),
            Section("tone", tone(inputs)),
            Section("world", world(inputs)),
            Section("sheet", sheet(inputs)),
            Section("here", here(inputs)),
            // Quests go first: the world restates them, and they are on the
            // character sheet's own screen anyway. Recalled facts go next — a fact
            // is retrievable again next turn. The recap goes last, because a
            // stretch of story never shown is simply forgotten.
            Section("quests", onTheTable(inputs), dropOrder: 1),
            Section("recalled facts", recalled(inputs), dropOrder: 2),
            Section("the story so far", story(inputs), dropOrder: 3),
            Section("ledger", inputs.ledger.render { inputs.bible.label(for: $0) }),
            Section("contract", contract()),
            Section("prompt", prompt(inputs)),
        ]

        var text = assemble(sections)
        var dropped: [String] = []
        let budget = configuration.tokenBudget

        while Briefing.estimateTokens(text) > budget,
              let index = sections.indices
                .filter({ sections[$0].isDroppable && !sections[$0].text.isEmpty })
                .min(by: { sections[$0].dropOrder! < sections[$1].dropOrder! }) {
            dropped.append(sections[index].name)
            sections[index].text = ""
            text = assemble(sections)
        }

        return Briefing(
            text: text,
            ledger: inputs.ledger,
            estimatedTokens: Briefing.estimateTokens(text),
            dropped: dropped
        )
    }

    struct Section {
        let name: String
        var text: String
        /// When the budget bites, sections go in ascending order of this number.
        /// `nil` means never — the rules, the contract, the ledger and the prompt.
        ///
        /// Explicit rather than positional. It was positional first, and the
        /// trimmer dropped from the end of the array, which meant the section
        /// listed last went *first* — the exact opposite of the comment sitting
        /// above it. Reading order and sacrifice order are two different things
        /// and conflating them was silently wrong.
        let dropOrder: Int?

        var isDroppable: Bool { dropOrder != nil }

        init(_ name: String, _ text: String, dropOrder: Int? = nil) {
            self.name = name
            self.text = text
            self.dropOrder = dropOrder
        }
    }

    private func assemble(_ sections: [Section]) -> String {
        sections.map(\.text).filter { !$0.isEmpty }.joined(separator: "\n\n")
    }

    // MARK: - Sections

    private func rules(_ inputs: Inputs) -> String {
        """
        SYSTEM PROMPT:
        You are the game master of a text role-playing game. You narrate; you do not
        decide outcomes. Everything you need is in this briefing — you have no memory
        of previous turns beyond what is written here, and nothing you remember from
        elsewhere applies to this world.

        HOW TO WRITE
        - Second person, present tense. 150-350 words.
        - End on something the player can react to. Never ask "what do you do?".
        - Never speak for the player, decide what they feel, or narrate their choices.
        - Never plan the campaign, reveal a destined ending, or foreshadow a villain
          the player has not met. The story grows from play.
        - Honour the tone dial below exactly. It is not a suggestion and it does not
          drift as the story darkens or lightens.
        - Invent freely: new people, places and trouble are welcome. Anything you
          invent, declare in the JSON block so the world remembers it.

        HOW OUTCOMES WORK
        - When the player attempts something uncertain, choose the stat and difficulty
          the action deserves and read the verdict from the OUTCOME LEDGER below.
        - The dice were already rolled, before you saw what the player typed. You
          cannot influence them and you must not contradict them.
        - Do not add, compare or compute anything. Read the verdict and narrate it.
        - Most turns need no check at all. Walking into a room is not a check.
        - Declare the check you used in the JSON block, or omit it if you used none.
        - Set "intent": "attack" ONLY when the player is actually striking someone,
          and name them in "target". Everything else — sneaking after somebody,
          lying to them, picking their pocket — is "intent": "skill", even when it
          names a person. Only an attack costs anybody health.
        """
    }

    private func tone(_ inputs: Inputs) -> String {
        let tone = inputs.campaign.tone
        return """
        TONE DIAL (0 = none, 10 = maximum). Hold these exactly.
          humour \(tone.humour)/10 · grit \(tone.grit)/10 · darkness \(tone.darkness)/10
          weirdness \(tone.weirdness)/10 · magic-or-tech \(tone.power)/10 · violence \(tone.combat)/10
        """
    }

    private func world(_ inputs: Inputs) -> String {
        var lines = ["WORLD: \(inputs.campaign.title.isEmpty ? inputs.campaign.genre : inputs.campaign.title)"]
        if !inputs.bible.digest.isEmpty { lines.append(inputs.bible.digest) }
        if !inputs.bible.rulesOfTheWorld.isEmpty {
            lines.append("What is possible here: \(inputs.bible.rulesOfTheWorld)")
        }
        if !inputs.bible.namingStyle.people.isEmpty {
            lines.append("Names sound like: " + inputs.bible.namingStyle.people.prefix(4).joined(separator: ", "))
        }
        return lines.joined(separator: "\n")
    }

    private func sheet(_ inputs: Inputs) -> String {
        let character = inputs.character
        let bible = inputs.bible
        let stats = Stat.allCases
            .map { "\(bible.label(for: $0)) \(character.stats[$0])" }
            .joined(separator: " · ")

        var lines = [
            "THE PLAYER'S CHARACTER",
            "\(character.name) — \(character.origin) \(character.profession), level \(character.level)",
            "  \(stats)",
            "  HP \(character.hp)/\(character.hpMax) · \(character.currency) \(inputs.campaign.currencyName) · \(character.xp) XP",
        ]

        if !character.conditions.isEmpty {
            lines.append("  Conditions: " + character.conditions.joined(separator: ", "))
        }
        if !character.motivation.isEmpty {
            lines.append("  Wants: \(character.motivation)")
        }
        if !inputs.inventory.isEmpty {
            let carried = inputs.inventory
                .prefix(12)
                .map { $0.quantity > 1 ? "\($0.item) ×\($0.quantity)" : $0.item }
                .joined(separator: ", ")
            lines.append("  Carrying: \(carried)")
        }
        return lines.joined(separator: "\n")
    }

    private func here(_ inputs: Inputs) -> String {
        var lines = ["WHERE WE ARE"]

        if let location = inputs.location {
            lines.append("\(location.name) [\(location.id)] — \(location.summary)")
        } else {
            lines.append("Nowhere established yet. Name the place and declare it in the JSON block.")
        }

        for entity in inputs.present {
            var line = "  \(entity.name) [\(entity.id)] (\(entity.kind.rawValue)) — \(entity.summary)"
            if let hp = entity.hp { line += " · \(hp) HP, threat \(entity.threat)" }
            lines.append(line)
        }

        return lines.joined(separator: "\n")
    }

    private func onTheTable(_ inputs: Inputs) -> String {
        guard !inputs.quests.isEmpty else { return "" }
        let quests = inputs.quests.prefix(6).map { quest -> String in
            let note = quest.notes.isEmpty ? "" : " — \(quest.notes)"
            return "  \(quest.title) [\(quest.id)]\(note)"
        }
        return (["ON THE TABLE"] + quests).joined(separator: "\n")
    }

    private func story(_ inputs: Inputs) -> String {
        var lines = ["THE STORY SO FAR"]

        for recap in inputs.recaps.suffix(4) {
            lines.append("  (turns \(recap.fromTurn)-\(recap.toTurn)) \(recap.text)")
        }

        for turn in inputs.recentTurns {
            if !turn.playerInput.isEmpty {
                lines.append("  [\(turn.n)] Player: \(turn.playerInput)")
            }
            lines.append("  [\(turn.n)] You wrote: \(Self.condense(turn.narration, to: 600))")
        }

        return lines.count > 1 ? lines.joined(separator: "\n") : ""
    }

    private func recalled(_ inputs: Inputs) -> String {
        guard !inputs.recalled.isEmpty else { return "" }
        var lines = ["FROM THE RECORDS (established earlier; keep it consistent)"]

        for (entity, facts) in inputs.recalled {
            lines.append("  \(entity.name) [\(entity.id)] (\(entity.kind.rawValue)) — \(entity.summary)")
            for fact in facts.prefix(4) {
                lines.append("      · \(fact.fact)")
            }
        }

        return lines.joined(separator: "\n")
    }

    /// The output contract, stated in full every turn.
    ///
    /// Repeating it on every turn rather than relying on the model remembering it
    /// is the direct consequence of the stateless design — there is no thread for
    /// it to be remembered in. It is also the cheapest insurance in the file: a
    /// turn whose block cannot be parsed costs a whole extra call to repair.
    private func contract() -> String {
        """
        HOW TO REPLY
        Write the scene. Then, after it, one fenced JSON block and nothing after that.
        Every field is optional — include only what actually changed this turn. Use the
        [bracketed ids] from this briefing when referring to something that already
        exists; invent a new snake_case id for anything new.

        ```json
        {
          "check": {"slot": 1, "stat": "guile", "tier": "hard", "what": "picking the lock",
                    "target": "npc_kestrel", "intent": "skill"},
          "narration_summary": "One sentence, past tense, for the record.",
          "location": {"id": "loc_cellar", "name": "The cellar", "summary": "...", "moved": true},
          "entities": [{"op": "upsert", "kind": "npc", "id": "npc_kestrel", "name": "Kestrel",
                        "summary": "House guard, insomniac", "importance": 2, "present": true,
                        "attributes": {"threat": "2", "hp": "18"},
                        "facts": ["Recognised the player from the docks"]}],
          "relations": [{"subject": "npc_kestrel", "verb": "suspects", "object": "player"}],
          "inventory": [{"op": "remove", "item": "brass picks", "qty": 1}],
          "quests": [{"op": "add", "id": "q_ledger", "title": "The Ivory Ledger", "tier": 2,
                      "note": "The vault is not the way in"}],
          "conditions": {"add": ["hunted"], "remove": []},
          "xp_flags": ["problem_solved"],
          "currency_change": -15,
          "suggested_actions": ["Talk fast", "Go out the window", "Fight"],
          "scene_tags": ["night", "indoors", "alarm raised"]
        }
        ```

        Set "present": true for anyone standing in the scene with the player, and
        "present": false for anyone who leaves it. Someone merely mentioned is neither.
        Getting this right is what lets the next turn know who you are talking to.

        xp_flags may include: problem_solved · discovery · survived_encounter ·
        quest_completed · new_region. Award nothing yourself; the flag is enough.
        Never write HP, damage or XP numbers into the JSON — those are computed for you.
        """
    }

    private func prompt(_ inputs: Inputs) -> String {
        guard !inputs.playerInput.isEmpty else {
            return "THE PLAYER'S TURN\nOpen the scene."
        }
        return "THE PLAYER'S TURN\n\(inputs.playerInput)"
    }

    /// Trims a long narration to its opening and closing, which is where the facts
    /// and the hook live. The middle of a scene is atmosphere, and atmosphere is
    /// the cheapest thing in the briefing to lose.
    static func condense(_ text: String, to limit: Int) -> String {
        guard text.count > limit else { return text }
        let head = text.prefix(limit * 2 / 3)
        let tail = text.suffix(limit / 3)
        return "\(head)… […] …\(tail)"
    }
}

extension Briefing {
    /// What to tell the player when the budget cost them context.
    var droppedWarnings: [String] {
        guard !dropped.isEmpty else { return [] }
        return ["The briefing exceeded its budget, so the game master was not shown: "
            + dropped.joined(separator: ", ") + "."]
    }
}

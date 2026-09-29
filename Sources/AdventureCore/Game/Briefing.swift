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

/// Everything the game master is told when it is answering rather than
/// narrating.
///
/// Its own type rather than a `Briefing` with an empty ledger, because the
/// difference between the two is exactly the ledger: a turn is briefed on dice
/// that have already been rolled, and an aside is briefed on nothing of the
/// kind because no outcome is available to it. A type that could hold one and
/// does not is a type somebody will eventually read one out of.
public struct AsideBriefing: Sendable {
    public let text: String
    public let estimatedTokens: Int
    public let dropped: [String]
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
        /// Out-of-character questions answered since the last turn. Quoted back
        /// so the game master cannot contradict an answer it gave a minute ago —
        /// and framed, in the section itself, as things it *said* rather than
        /// things that happened. See `Aside`.
        public var asides: [Aside]
        /// Words this campaign has already taught, most-met first.
        ///
        /// Written forms only. The briefing asks the game master to reuse them, and
        /// it does not need the readings or the glosses to do that — it knows what
        /// the words mean. Sending them would be the same budget spent to tell the
        /// game master something it told the server.
        public var taughtWords: [String]
        /// What the player typed. The question, on the aside path.
        public var playerInput: String

        public init(
            campaign: Campaign, bible: Bible, character: Character,
            location: Entity?, present: [Entity], quests: [Quest],
            inventory: [InventoryItem], recentTurns: [Turn], recaps: [Recap],
            recalled: [(Entity, [EntityFact])], asides: [Aside] = [],
            taughtWords: [String] = [],
            playerInput: String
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
            self.asides = asides
            self.taughtWords = taughtWords
            self.playerInput = playerInput
        }
    }

    public func build(_ inputs: Inputs, ledger: OutcomeLedger) -> Briefing {
        // Assembled as (section, droppable) so trimming is one pass over a list
        // rather than a chain of conditionals that has to be re-read to work out
        // what actually survives.
        var sections: [Section] = [
            Section("rules", rules(inputs)),
            Section("tone", tone(inputs.campaign)),
            Section("world", world(inputs.bible, campaign: inputs.campaign)),
            Section("sheet", sheet(
                inputs.character, bible: inputs.bible,
                campaign: inputs.campaign, inventory: inputs.inventory
            )),
            Section("here", here(inputs.location, present: inputs.present, mayInvent: true)),
            // Quests go first: the world restates them, and they are on the
            // character sheet's own screen anyway. Recalled facts go next — a fact
            // is retrievable again next turn. Then the asides, which the player
            // can simply ask again. The recap goes last, because a stretch of
            // story never shown is simply forgotten.
            Section("quests", onTheTable(inputs.quests), dropOrder: 1),
            Section("recalled facts", recalled(inputs.recalled), dropOrder: 2),
            Section("asides", asides(inputs.asides), dropOrder: 3),
            Section("the story so far", story(inputs.recaps, recentTurns: inputs.recentTurns), dropOrder: 4),
            Section("ledger", ledger.render { inputs.bible.label(for: $0) }),
            Section("contract", contract(inputs.campaign.mode)),
            Section("prompt", prompt(inputs)),
        ]

        // Beside the tone dial, because it is the same kind of instruction: a
        // constraint on the prose, stated before the prose is described. Inserted
        // by name rather than at an index, so adding a section above it later
        // cannot move it somewhere that changes its meaning.
        //
        // It carries **no `dropOrder`**, so the trimmer can never take it. That is
        // not a preference. A briefing that loses this section produces a scene in
        // English, which is not a thinner turn but a different game — so it belongs
        // with the rules, the ledger and the contract, whose absence breaks a turn
        // rather than degrading it. What that costs against the budget floor §6.2
        // records is measured in `MugenMonogatariTests`, not assumed.
        if inputs.campaign.mode.teachesLanguage,
           let afterTone = sections.firstIndex(where: { $0.name == "tone" }) {
            sections.insert(
                Section("language", language(
                    inputs.campaign,
                    taught: inputs.taughtWords,
                    // The opening scene is `TurnEngine.play("")`, so there is no
                    // player Japanese in existence yet. Without being told, the game
                    // master corrected the *prompt* — it returned a note on "Open
                    // the scene." with severity "fine", which is a correction of the
                    // server's own words offered to the player as their own.
                    hasPlayerInput: !inputs.playerInput.isEmpty
                )),
                at: afterTone + 1
            )
        }

        let trimmed = trim(sections)

        return Briefing(
            text: trimmed.text,
            ledger: ledger,
            estimatedTokens: Briefing.estimateTokens(trimmed.text),
            dropped: trimmed.dropped
        )
    }

    /// The briefing behind a question put to the sensei.
    ///
    /// **Almost nothing about the world is in it, and that is the design.** The
    /// player is asking how to say something; the hostiles in the room, the bag,
    /// the quests and the recalled facts are all irrelevant to that and all of them
    /// are scene material. `PRD-MugenMonogatari.md` §8.3: a briefing that carries
    /// world state in front of a model that has spent the campaign writing scenes
    /// will eventually be narrated at. The same argument the aside briefing makes
    /// about the ledger, pushed one step further.
    ///
    /// What it does carry is the level — so the answer is pitched where the player
    /// is — the last scene for context, and the words already taught, so the sensei
    /// answers in vocabulary the player has met rather than reaching past it.
    public func buildSensei(_ inputs: Inputs) -> AsideBriefing {
        let sections: [Section] = [
            Section("rules", senseiRules()),
            Section("language", language(inputs.campaign, taught: inputs.taughtWords, hasPlayerInput: false)),
            // One scene, not three, and only for context: "how do I say that" usually
            // means "that thing in front of me". Dropped first when the budget bites,
            // because the question is nearly always answerable without it.
            Section("scene", lastScene(inputs.recentTurns), dropOrder: 1),
            Section("asides", senseiAsides(inputs.asides), dropOrder: 2),
            Section("question", askedPrompt(inputs.playerInput)),
        ]

        let trimmed = trim(sections)

        return AsideBriefing(
            text: trimmed.text,
            estimatedTokens: Briefing.estimateTokens(trimmed.text),
            dropped: trimmed.dropped
        )
    }

    /// The rules for answering a question about the language.
    ///
    /// Short, and every line of it is about *not* writing a scene, for the reason
    /// `asideRules` gives: the failure to guard against is not misunderstanding, it
    /// is the model doing what it has done on every other call in this campaign.
    private func senseiRules() -> String {
        """
        SYSTEM PROMPT:
        You are a Japanese teacher. The student is playing a text adventure in
        Japanese and has stopped to ask you something. You are not the game master
        and you are not narrating.

        HOW TO ANSWER
        - Answer the question and nothing else. Do not describe the scene, do not
          continue the story, do not invent anything about the world.
        - Nothing you say happens. Time does not pass. Nobody in the story hears it.
        - Give the Japanese, the reading, and what each part is doing — which
          particle, which form, why that verb and not its pair. A translation on its
          own teaches the sentence; the structure teaches the next one too.
        - English is welcome in your explanation. It is faster, and the student is
          here to read Japanese in the story, not in the footnotes.
        - If the student asks for a sentence, give it to them ready to type.
        - Be brief. Two or three sentences of explanation, not a lesson.
        - No JSON. No fenced block. Prose only.
        """
    }

    /// The last scene, for a question that means "that thing in front of me".
    private func lastScene(_ turns: [Turn]) -> String {
        guard let last = turns.last, !last.narration.isEmpty else { return "" }
        return """
        THE SCENE THE STUDENT IS LOOKING AT
        \(Self.condense(last.narration, to: 700))
        """
    }

    /// What the sensei has already been asked since the last turn.
    ///
    /// Its own renderer rather than `asides`, because that one frames them as things
    /// the game master *said about the world* — which is exactly the wrong heading
    /// for a question about a particle.
    private func senseiAsides(_ asides: [Aside]) -> String {
        guard !asides.isEmpty else { return "" }

        var lines = ["ALREADY ASKED, THIS SITTING"]
        for aside in asides {
            lines.append("- They asked: \(Self.condense(aside.question, to: 200))")
            lines.append("  You answered: \(Self.condense(aside.answer, to: 400))")
        }
        return lines.joined(separator: "\n")
    }

    /// The briefing behind an out-of-character answer.
    ///
    /// The same world, described the same way, with three things deliberately
    /// absent: the outcome ledger, the delta contract, and any invitation to
    /// invent. Nothing an aside produces is applied to anything, so a ledger
    /// would be dice rolled for a check that cannot happen and a contract would
    /// be a JSON block nobody reads — and either one, sitting in front of a model
    /// that has just been told to answer a question, is an invitation to play a
    /// turn instead. The absence *is* the instruction. See `Aside`.
    public func buildAside(_ inputs: Inputs) -> AsideBriefing {
        let sections: [Section] = [
            Section("rules", asideRules()),
            Section("world", world(inputs.bible, campaign: inputs.campaign)),
            Section("sheet", sheet(
                inputs.character, bible: inputs.bible,
                campaign: inputs.campaign, inventory: inputs.inventory
            )),
            Section("here", here(inputs.location, present: inputs.present, mayInvent: false)),
            Section("quests", onTheTable(inputs.quests), dropOrder: 1),
            Section("recalled facts", recalled(inputs.recalled), dropOrder: 2),
            Section("asides", asides(inputs.asides), dropOrder: 3),
            Section("the story so far", story(inputs.recaps, recentTurns: inputs.recentTurns), dropOrder: 4),
            Section("question", askedPrompt(inputs.playerInput)),
        ]

        let trimmed = trim(sections)

        return AsideBriefing(
            text: trimmed.text,
            estimatedTokens: Briefing.estimateTokens(trimmed.text),
            dropped: trimmed.dropped
        )
    }

    /// Empties droppable sections, cheapest first, until the budget is met.
    ///
    /// Shared by the turn briefing and the aside briefing, which have different
    /// sections but the same rule: a section is surrendered by `dropOrder`, and
    /// what went is reported rather than left silent.
    private func trim(_ sections: [Section]) -> (text: String, dropped: [String]) {
        var sections = sections
        var text = assemble(sections)
        var dropped: [String] = []

        while Briefing.estimateTokens(text) > configuration.tokenBudget,
              let index = sections.indices
                .filter({ sections[$0].isDroppable && !sections[$0].text.isEmpty })
                .min(by: { sections[$0].dropOrder! < sections[$1].dropOrder! }) {
            dropped.append(sections[index].name)
            sections[index].text = ""
            text = assemble(sections)
        }

        return (text, dropped)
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
        \(inputs.campaign.mode.teachesLanguage
            // A word count does not transfer. Japanese has no spaces, and "250
            // words" asked of a Japanese scene produces either a fragment or an
            // essay depending on how the model decides to count. Characters are
            // the unit the language actually has, and the range narrows at the low
            // levels because a scene of one-clause sentences takes fewer of them
            // to do the same work.
            ? "- Second person, present tense. \(inputs.campaign.jlptLevel.sceneLength)."
            : "- Second person, present tense. 150-350 words.")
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
        - The ledger's rows are labelled with this world's name for each stat and,
          in brackets, the key to declare it by. Write the key: "stat" must be one
          of might, wits, charm or guile, whatever this world calls them.
        - Set "intent": "attack" ONLY when the player is actually striking someone,
          and name them in "target". Everything else — sneaking after somebody,
          lying to them, picking their pocket — is "intent": "skill", even when it
          names a person. Only an attack costs anybody health.
        """
    }

    /// Everything about the language, in the one section that can never be dropped.
    ///
    /// The level itself comes from `JapaneseLevel`, which holds the whole of what a
    /// level means. What is added here is what the *level* cannot know: the script
    /// convention for coined words, and the two things the game master is being
    /// asked to produce beyond a scene.
    private func language(_ campaign: Campaign, taught: [String], hasPlayerInput: Bool) -> String {
        """
        \(campaign.jlptLevel.briefingBlock())

        SCRIPT
        - Real Japanese words are written as Japanese writes them: 漢字 and かな.
        - Anything THIS WORLD invented — a creature, a sect, an ore, a place that
          does not exist — is written in カタカナ, as Japanese already does for what
          comes from outside it. Do this even when the word sounds Japanese.
        - A foreign name in a foreign setting is カタカナ too, which is ordinary.
        - Loanwords that are genuinely in the language (ベッド, コーヒー) stay as they
          are. They are real words and are not marked as inventions.

        WHAT ELSE TO RETURN
        Beyond the scene and the usual JSON, a "language" block with two things:
        - "vocabulary": \(campaign.jlptLevel.vocabularyCount.lowerBound)-\
        \(campaign.jlptLevel.vocabularyCount.upperBound) words from THIS scene worth \
        stopping on. Each with its
          reading, a short English meaning, and "kind": "real" for ordinary
          Japanese, "loanword" for one already in the language, or "coined" for one
          this world made up. Getting "kind" right is what lets the player tell
          which words are worth remembering.
        \(hasPlayerInput
            ? """
            - "corrections": what was wrong with the Japanese the player wrote.
              **One entry per problem.** If three things are wrong, that is three
              entries, each taking one of them — not one entry explaining three. A
              learner fixes one thing at a time, and a note that runs "1) … 2) … 3) …"
              is three lessons with one heading.
              - "wrote" is **copied exactly** from what the player typed, character for
                character — just the fragment this one entry is about, not the whole
                sentence. Never re-type it from memory and never tidy it while quoting:
                a correction of words they did not write teaches a mistake they did not
                make, and the server drops it.
              - "should_be" is that same fragment, corrected. It is short, because the
                entry is about one thing: 支払ういます becomes 支払います, お金が becomes
                お金を. Leave it out only when two different corrections would both be
                right and choosing one would be guessing at what they meant — then give
                both in the note.
              - "note" explains what the parts are doing: which particle, which
                transitivity, which form. Not merely what it should say.
              - If what they wrote was correct, say so with "severity": "fine" and a
                one-line note, and leave "should_be" out.
            """
            : """
            - "corrections": omit it entirely. The player has not written anything yet
              — this is the opening scene. The instruction above this block is the
              server's, not theirs, and is not Japanese to be corrected.
            """)

        \(taught.isEmpty ? "" : """
        ALREADY TAUGHT
        The player has met these words in this campaign; prefer them over synonyms
        they have not seen: \(taught.joined(separator: "・"))

        """)SUGGESTED ACTIONS ARE IN JAPANESE
        The three or four "suggested_actions" are written **in Japanese, at this
        level**, and are ready to be typed as a turn exactly as they stand. They fill
        the player's input box when tapped, and a turn that is not in Japanese is
        refused — so an English suggestion is a button that hands the player something
        the game will not accept. Keep them short, in the plain or ます form, the way a
        player would type them.

        THE TWO VOICES ARE SEPARATE
        - The scene is the world talking. It never mentions grammar, never praises
          or corrects the player's Japanese, and never breaks to teach.
        - The "language" block is you talking to the student, in English where
          English explains it faster.
        - The player acts on what they MEANT. A sentence with a wrong particle in it
          still does the thing they were trying to do. Never make the story punish a
          mistake, and never have a character misunderstand them because of one.
        """
    }

    /// The rules for answering a question rather than playing a turn.
    ///
    /// Every line of it is one sentence long and says the same thing from a
    /// different angle, because the failure this is guarding against is not the
    /// model misunderstanding — it is the model doing what it has done on every
    /// other call it has ever received in this campaign, which is write a scene.
    private func asideRules() -> String {
        """
        SYSTEM PROMPT:
        You are the game master of a text role-playing game. The player has stepped
        out of the story to ask you a question. Answer it. Nothing you write now
        happens in the world.

        THE ONE RULE
        Time does not pass. Nobody acts, nobody speaks, nobody moves, nothing is
        decided. Whoever was about to strike is still about to strike. Whoever was
        waiting for an answer is still waiting for it, and this is not that answer.
        The scene is exactly as the player left it and will still be there when they
        take their turn.

        HOW TO ANSWER
        - Speak plainly, to the player, as the game master. Not in scene, not in
          second person, not in the present tense of the story.
        - Begin with the answer itself. No greeting, no name, no form of address
          of any kind — any name you think you have for the player came from
          outside this world and does not belong in it.
        - Answer from this briefing. Where it is silent, say the smallest thing that
          is consistent with it — the size of a box already found, the state of a
          door already described.
        - Do not introduce a person, a place, an item, a complication or a threat
          that is not already here. Nothing you say is being recorded, so anything
          you invent is forgotten and will contradict the world later.
        - If the answer genuinely is not established, say so. "Nothing you have
          found so far is a bolt-hole" is a real answer and a useful one.
        - Do not describe the room again, do not raise the stakes, and do not end on
          a hook. There is nothing to react to.
        - 20-120 words. Prose only. No JSON block, and nothing after the answer.
        """
    }

    private func tone(_ campaign: Campaign) -> String {
        let tone = campaign.tone
        return """
        TONE DIAL (0 = none, 10 = maximum). Hold these exactly.
          humour \(tone.humour)/10 · grit \(tone.grit)/10 · darkness \(tone.darkness)/10
          weirdness \(tone.weirdness)/10 · magic-or-tech \(tone.power)/10 · violence \(tone.combat)/10
        """
    }

    private func world(_ bible: Bible, campaign: Campaign) -> String {
        var lines = ["WORLD: \(campaign.title.isEmpty ? campaign.genre : campaign.title)"]
        if !bible.digest.isEmpty { lines.append(bible.digest) }
        if !bible.rulesOfTheWorld.isEmpty {
            lines.append("What is possible here: \(bible.rulesOfTheWorld)")
        }
        if !bible.namingStyle.people.isEmpty {
            lines.append("Names sound like: " + bible.namingStyle.people.prefix(4).joined(separator: ", "))
        }
        return lines.joined(separator: "\n")
    }

    private func sheet(
        _ character: Character, bible: Bible, campaign: Campaign, inventory: [InventoryItem]
    ) -> String {
        let stats = Stat.allCases
            .map { "\(bible.label(for: $0)) \(character.stats[$0])" }
            .joined(separator: " · ")

        var lines = [
            "THE PLAYER'S CHARACTER",
            "\(character.name) — \(character.origin) \(character.profession), level \(character.level)",
            "  \(stats)",
            "  HP \(character.hp)/\(character.hpMax) · \(character.currency) \(campaign.currencyName) · \(character.xp) XP",
        ]

        if !character.conditions.isEmpty {
            lines.append("  Conditions: " + character.conditions.joined(separator: ", "))
        }
        if !character.motivation.isEmpty {
            lines.append("  Wants: \(character.motivation)")
        }
        if !inventory.isEmpty {
            let carried = inventory
                .prefix(12)
                .map { $0.quantity > 1 ? "\($0.item) ×\($0.quantity)" : $0.item }
                .joined(separator: ", ")
            lines.append("  Carrying: \(carried)")
        }
        return lines.joined(separator: "\n")
    }

    private func here(_ location: Entity?, present: [Entity], mayInvent: Bool) -> String {
        var lines = ["WHERE WE ARE"]

        if let location {
            lines.append("\(location.name) [\(location.id)] — \(location.summary)")
        } else if mayInvent {
            lines.append("Nowhere established yet. Name the place and declare it in the JSON block.")
        } else {
            // An aside declares nothing, so telling it to name the place would be
            // asking for a fact it has no way to record.
            lines.append("Nowhere established yet.")
        }

        for entity in present {
            var line = "  \(entity.name) [\(entity.id)] (\(entity.kind.rawValue)) — \(entity.summary)"
            if let hp = entity.hp { line += " · \(hp) HP, threat \(entity.threat)" }
            lines.append(line)
        }

        return lines.joined(separator: "\n")
    }

    private func onTheTable(_ quests: [Quest]) -> String {
        guard !quests.isEmpty else { return "" }
        let quests = quests.prefix(6).map { quest -> String in
            let note = quest.notes.isEmpty ? "" : " — \(quest.notes)"
            return "  \(quest.title) [\(quest.id)]\(note)"
        }
        return (["ON THE TABLE"] + quests).joined(separator: "\n")
    }

    private func story(_ recaps: [Recap], recentTurns: [Turn]) -> String {
        var lines = ["THE STORY SO FAR"]

        for recap in recaps.suffix(4) {
            lines.append("  (turns \(recap.fromTurn)-\(recap.toTurn)) \(recap.text)")
        }

        for turn in recentTurns {
            if !turn.playerInput.isEmpty {
                lines.append("  [\(turn.n)] Player: \(turn.playerInput)")
            }
            lines.append("  [\(turn.n)] You wrote: \(Self.condense(turn.narration, to: 600))")
        }

        return lines.count > 1 ? lines.joined(separator: "\n") : ""
    }

    private func recalled(_ recalled: [(Entity, [EntityFact])]) -> String {
        guard !recalled.isEmpty else { return "" }
        var lines = ["FROM THE RECORDS (established earlier; keep it consistent)"]

        for (entity, facts) in recalled {
            lines.append("  \(entity.name) [\(entity.id)] (\(entity.kind.rawValue)) — \(entity.summary)")
            for fact in facts.prefix(4) {
                lines.append("      · \(fact.fact)")
            }
        }

        return lines.joined(separator: "\n")
    }

    /// What the game master has already told the player, out of character.
    ///
    /// Every line here is labelled as something *said*, not something that
    /// happened, and the heading says so twice — because this is the one place in
    /// the briefing holding text that the world does not contain, and a game
    /// master that reads it as history will narrate a scene the database has no
    /// record of.
    private func asides(_ asides: [Aside]) -> String {
        let answered = asides.filter { !$0.answer.isEmpty }
        guard !answered.isEmpty else { return "" }

        var lines = [
            "ASIDES SINCE THE LAST TURN",
            "The player stepped out of the story and you answered. None of this happened:",
            "nobody moved, nobody spoke, no time passed. Do not narrate any of it as an",
            "event. It is here only so you do not contradict what you already said.",
        ]

        for aside in answered {
            lines.append("  They asked: \(Self.condense(aside.question, to: 200))")
            lines.append("  You answered: \(Self.condense(aside.answer, to: 400))")
        }

        return lines.joined(separator: "\n")
    }

    /// The output contract, stated in full every turn.
    ///
    /// Repeating it on every turn rather than relying on the model remembering it
    /// is the direct consequence of the stateless design — there is no thread for
    /// it to be remembered in. It is also the cheapest insurance in the file: a
    /// turn whose block cannot be parsed costs a whole extra call to repair.
    private func contract(_ mode: GameMode) -> String {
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
                        "attributes": {"threat": "2"},
                        "facts": ["Recognised the player from the docks"]}],
          "relations": [{"subject": "npc_kestrel", "verb": "suspects", "object": "player"}],
          "inventory": [{"op": "remove", "item": "brass picks", "qty": 1}],
          "quests": [{"op": "add", "id": "q_ledger", "title": "The Ivory Ledger", "tier": 2,
                      "note": "The vault is not the way in"}],
          "conditions": {"add": ["hunted"], "remove": []},
          "xp_flags": ["problem_solved"],
          "currency_change": -15,
          "suggested_actions": ["Talk fast", "Go out the window", "Fight"],
          "scene_tags": ["night", "indoors", "alarm raised"]\(mode.teachesLanguage ? languageExample : "")
        }
        ```

        Set "present": true for anyone standing in the scene with the player, and
        "present": false for anyone who leaves it. Someone merely mentioned is neither.
        Getting this right is what lets the next turn know who you are talking to.

        xp_flags may include: problem_solved · discovery · survived_encounter ·
        quest_completed · new_region. Award nothing yourself; the flag is enough.
        Never write HP, damage or XP numbers into the JSON — those are computed for you.
        That includes an entity's "hp": say how dangerous somebody is with "threat"
        (1-5) and their health is worked out and tracked from it. An "hp" you write
        is discarded, and writing one on somebody already wounded would heal them.
        """
    }

    /// The `language` block, as it appears in the contract's example.
    ///
    /// Held here rather than inline so the example above stays one readable object
    /// for the mode that is not being taught a language — a standard campaign's
    /// game master should not be reading around a block it will never produce.
    ///
    /// The leading comma matters: it closes the line before it, which is the last
    /// entry of the shared example.
    private var languageExample: String {
        """
        ,
          "language": {
            "vocabulary": [
              {"written": "門", "reading": "とう", "meaning": "gate", "kind": "real",
               "level": "n5", "part_of_speech": "noun"},
              {"written": "ヌリガネ", "reading": "ヌリガネ", "kind": "coined",
               "meaning": "lacquer-iron, an alloy found only in this world"}
            ],
            "corrections": [
              {"wrote": "門を開きます", "should_be": "門を開けます", "severity": "grammar",
               "note": "開く is intransitive — the gate opens by itself. You are the one \
        opening it, so it takes 開ける with を."},
              {"wrote": "払ういます", "should_be": "払います", "severity": "grammar",
               "note": "払う is godan: the stem is 払い, so the polite form is 払います. \
        ういます attaches ます to the dictionary form, which no verb does."},
              {"wrote": "けど", "should_be": "が", "severity": "nuance",
               "note": "けど is casual and the rest of your sentence is polite. が joins \
        two halves in the same register."}
            ]
          }
        """
    }

    private func prompt(_ inputs: Inputs) -> String {
        guard !inputs.playerInput.isEmpty else {
            return "THE PLAYER'S TURN\nOpen the scene."
        }
        return "THE PLAYER'S TURN\n\(inputs.playerInput)"
    }

    private func askedPrompt(_ question: String) -> String {
        "THE PLAYER'S QUESTION (out of character — answer it, do not play a turn)\n\(question)"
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

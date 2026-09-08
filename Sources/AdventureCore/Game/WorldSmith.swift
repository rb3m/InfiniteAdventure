import Foundation

/// Building a world and a character out of a handful of answers.
///
/// Three calls, and only three: draft the bible, refine it as many times as the
/// player wants, then outfit the character. The opening scene is not here — it is
/// an ordinary turn, played by `TurnEngine` with an empty input, because a scene
/// is a scene and giving it its own path would mean two places to keep the tone
/// and the delta contract right.
///
/// The wizard that collects the answers is deliberately *not* here. It is fixed
/// screens with no model calls, so it belongs to whatever is presenting it — a
/// terminal now, a browser in Phase 5 — while everything that has to talk to agy
/// lives in one place.
public struct WorldSmith: Sendable {
    let narrator: Narrator

    public init(narrator: Narrator) {
        self.narrator = narrator
    }

    /// A world, as agy hands it back. `title` and `currencyName` belong to the
    /// campaign rather than the bible, so they arrive alongside it.
    public struct Draft: Codable, Sendable {
        public var title: String = ""
        public var currencyName: String = "coins"
        public var bible: Bible = Bible()

        public init(title: String = "", currencyName: String = "coins", bible: Bible = Bible()) {
            self.title = title
            self.currencyName = currencyName
            self.bible = bible
        }
    }

    /// What the character starts with.
    public struct Outfit: Codable, Sendable {
        public var backstory: String = ""
        public var appearance: String = ""
        public var currency: Int = 0
        public var items: [Item] = []
        public var location: Place = Place()
        /// A spread the profession suggests. Offered, never imposed — spending the
        /// points is one of the few real decisions the system has.
        public var suggestedStats: Stats?

        public struct Item: Codable, Sendable {
            public var item: String = ""
            public var notes: String = ""
            public var isQuestItem: Bool = false
        }

        public struct Place: Codable, Sendable {
            public var id: String = ""
            public var name: String = ""
            public var summary: String = ""
        }
    }

    // MARK: - The world

    public func draftWorld(
        for campaign: Campaign,
        onProgress: (@Sendable (String) async -> Void)? = nil
    ) async throws -> Draft {
        try await ask(worldPrompt(campaign), as: Draft.self, onProgress: onProgress)
    }

    /// One refinement pass: the whole bible back, with the instruction applied.
    ///
    /// The current draft is sent in full rather than a diff being requested,
    /// because a model asked for a patch will happily produce one that does not
    /// apply, and reconciling that is more work than regenerating. It also lets a
    /// broad instruction — "less cartoonish" — touch every section at once.
    public func refineWorld(
        _ draft: Draft,
        for campaign: Campaign,
        instruction: String,
        onProgress: (@Sendable (String) async -> Void)? = nil
    ) async throws -> Draft {
        try await ask(refinementPrompt(draft, campaign: campaign, instruction: instruction),
                      as: Draft.self, onProgress: onProgress)
    }

    // MARK: - The character

    /// `statTotal` is passed rather than read off the character because this call
    /// happens *before* the points are spent — the whole reason it runs first is
    /// so its suggested spread can be offered as the defaults.
    public func outfit(
        _ character: Character,
        campaign: Campaign,
        bible: Bible,
        statTotal: Int,
        onProgress: (@Sendable (String) async -> Void)? = nil
    ) async throws -> Outfit {
        try await ask(outfitPrompt(character, campaign: campaign, bible: bible, statTotal: statTotal),
                      as: Outfit.self, onProgress: onProgress)
    }

    // MARK: - Calling

    /// One call, with one retry when the block will not decode.
    ///
    /// Worth retrying here where it is not worth it for a turn: a turn that loses
    /// its delta still shows the player a scene, but a world that will not
    /// generate leaves them looking at nothing. The retry says what was wrong,
    /// which is usually enough.
    private func ask<Value: Decodable & Sendable>(
        _ prompt: String,
        as type: Value.Type,
        onProgress: (@Sendable (String) async -> Void)?
    ) async throws -> Value {
        let first = await call(prompt, onProgress: onProgress)

        do {
            return try JSONBlock.decode(type, from: first)
        } catch {
            let retry = await call(
                """
                \(prompt)

                A previous attempt failed to parse: \(error)
                Reply again. Output the JSON object and nothing else — no prose, no
                commentary, no explanation. Every field in the shape above, spelled exactly.
                """,
                onProgress: onProgress
            )

            do {
                return try JSONBlock.decode(type, from: retry)
            } catch let second {
                throw CreationError.malformed("\(second)")
            }
        }
    }

    private func call(_ prompt: String, onProgress: (@Sendable (String) async -> Void)?) async -> String {
        let response = await narrator.execute(TurnRequest(
            prompt: prompt,
            isNewSession: true,
            onMonologue: onProgress
        ))
        return response.response
    }

    // MARK: - Prompts

    private func worldPrompt(_ campaign: Campaign) -> String {
        """
        SYSTEM PROMPT:
        You are building the setting for a text role-playing game. Invent a world from
        the brief below and return it as JSON.

        THE BRIEF
          Genre: \(campaign.genre)
          Scale: \(campaign.scale.rawValue) — the story stays within this
          Tone (0 = none, 10 = maximum):
            humour \(campaign.tone.humour) · grit \(campaign.tone.grit) · darkness \(campaign.tone.darkness)
            weirdness \(campaign.tone.weirdness) · magic-or-tech \(campaign.tone.power) · violence \(campaign.tone.combat)
        \(campaign.wishes.isEmpty ? "" : "  The player asked for: \(campaign.wishes)\n")
        WHAT MAKES THIS GOOD
        - Specific beats grand. One named canal that drowns people is worth more than
          a continent of vague kingdoms.
        - Every region needs a tension — something wrong that a visitor could get
          caught in. A region without one is scenery, not a place to have an adventure.
        - Every faction needs to want something and hate something, and those should
          collide with each other.
        - The tone numbers are instructions, not flavour. Humour 2 means it is not funny.
        - Do not write a plot, a chosen one, or an ending. The story comes from play.
        - `character_options` must contain only things that belong in THIS world. This
          is what stops a wizard turning up in 1920s Chicago, so be strict about it.
          Each one is **at most four words** and carries no explanation in brackets —
          they are printed on buttons, not read as prose. "Galvanic Plumber", not
          "Galvanic Plumber (brazes weeping pipe joints under low pressure)".
        - `digest` is the hardest and most important field. It is the only description
          of this world the game master will see on every single turn, forever. 120
          words maximum, and it must carry the feel, not just the facts.

        Reply with this JSON object and nothing else.

        ```json
        {
          "title": "The world's name, two or three words",
          "currency_name": "what money is called here",
          "bible": {
            "premise": "Two paragraphs on what this world is.",
            "digest": "<=120 words. Every turn sees this. Make it carry the feel.",
            "rules_of_the_world": "<=80 words: what is possible here — magic, tech, the dead.",
            "regions": [{"name": "", "feel": "", "tension": ""}],
            "factions": [{"name": "", "wants": "", "hates": ""}],
            "lore": ["A fact of history that explains the present."],
            "character_options": {
              "origins": [], "professions": [], "backgrounds": []
            },
            "naming_style": {"people": [], "places": []},
            "hooks": ["A way in. The player never sees these."],
            "stat_labels": {"might": "", "wits": "", "charm": "", "guile": ""}
          }
        }
        ```

        Give 3-6 regions, 3-5 factions, 3-5 lore facts, 4-6 of each character option,
        4 example names of each kind, and 3 hooks. `stat_labels` renames the four stats
        to suit the genre — Might/Wits/Charm/Guile become Muscle/Smarts/Charisma/Moxie
        in 1920s Chicago. Keep them if nothing better fits.
        """
    }

    private func refinementPrompt(_ draft: Draft, campaign: Campaign, instruction: String) -> String {
        let encoder = JSONEncoder()
        encoder.keyEncodingStrategy = .convertToSnakeCase
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        let current = (try? encoder.encode(draft)).map { String(decoding: $0, as: UTF8.self) } ?? "{}"

        return """
        SYSTEM PROMPT:
        You are revising the setting of a text role-playing game. Here is the current
        world. Apply the change the player asked for and return the WHOLE object again,
        in the same shape, with everything they did not ask you to change left alone.

        THE PLAYER ASKS: \(instruction)

        Keep honouring the tone dial: humour \(campaign.tone.humour) · grit \(campaign.tone.grit) ·
        darkness \(campaign.tone.darkness) · weirdness \(campaign.tone.weirdness) ·
        magic-or-tech \(campaign.tone.power) · violence \(campaign.tone.combat).

        Keep `digest` under 120 words. Keep `character_options` strictly to things that
        belong in this world. Do not write a plot.

        THE CURRENT WORLD
        ```json
        \(current)
        ```

        Reply with the revised object and nothing else.
        """
    }

    private func outfitPrompt(_ character: Character, campaign: Campaign, bible: Bible, statTotal: Int) -> String {
        """
        SYSTEM PROMPT:
        You are finishing a character for a text role-playing game. Give them a past, a
        few possessions and somewhere to be standing when the story starts.

        THE WORLD
        \(bible.digest)
        What is possible here: \(bible.rulesOfTheWorld)
        Places: \(bible.regions.map(\.name).joined(separator: ", "))
        Powers: \(bible.factions.map(\.name).joined(separator: ", "))
        Money is called: \(campaign.currencyName)

        THE CHARACTER
          \(character.name) — \(character.origin) \(character.profession)
          Background: \(character.background)
          Wants: \(character.motivation)
        \(character.appearance.isEmpty ? "" : "  Looks like: \(character.appearance)\n")
        WHAT MAKES THIS GOOD
        - The backstory is 60 words and ends *before* the adventure does. No prophecy,
          no destiny, no villain. Something they did, and what it cost.
        - 3-5 possessions, all of them ordinary for this world and this profession. One
          may matter later; mark it `is_quest_item` only if losing it would end a story.
        - Starting money should feel like this person's actual circumstances.
        - The starting place is somewhere specific and small — a room, a corner, a
          doorway — not a whole region.
        - `suggested_stats` spreads exactly \(statTotal) points across four
          stats, each between 1 and 10, to suit the profession. The player may ignore it.

        Reply with this JSON object and nothing else.

        ```json
        {
          "backstory": "60 words.",
          "appearance": "One line, if none was given.",
          "currency": 40,
          "items": [{"item": "", "notes": "", "is_quest_item": false}],
          "location": {"id": "loc_snake_case", "name": "", "summary": "One line."},
          "suggested_stats": {"might": 4, "wits": 7, "charm": 6, "guile": 8}
        }
        ```
        """
    }
}

extension Bible {
    /// Tidies what a model handed back.
    ///
    /// Two things go wrong reliably. `stat_labels` comes back capitalised or with
    /// stray keys, and a lookup on `might` then misses — so keys are lowercased
    /// and anything that is not one of the four is dropped. And `digest` runs long
    /// no matter how firmly the cap is stated, which matters more than it sounds:
    /// it is in *every* briefing forever, so an overrun is a permanent tax on the
    /// budget the actual scene needs.
    public mutating func normalise() {
        var labels: [String: String] = [:]
        for stat in Stat.allCases {
            let match = statLabels.first { $0.key.lowercased() == stat.rawValue }
            let value = (match?.value ?? "").trimmingCharacters(in: .whitespaces)
            if !value.isEmpty { labels[stat.rawValue] = value }
        }
        statLabels = labels

        digest = Bible.clampWords(digest, to: 130)

        // Character options are printed on buttons. Asking for four words is not
        // enough on its own — a model handed back "Galvanic Plumber (brazes
        // weeping pipe joints under low pressure using lead solder, zinc rods,
        // and whispered apologies)", which is a paragraph wearing a chip.
        characterOptions.origins = characterOptions.origins.map(Bible.asLabel)
        characterOptions.professions = characterOptions.professions.map(Bible.asLabel)
        characterOptions.backgrounds = characterOptions.backgrounds.map(Bible.asLabel)
    }

    /// Trims one option down to something that fits on a button.
    ///
    /// The parenthetical goes first, because that is where the explanation always
    /// ends up, and dropping it usually leaves exactly the name that was wanted.
    static func asLabel(_ raw: String) -> String {
        var text = raw
        if let open = text.firstIndex(of: "(") {
            text = String(text[text.startIndex..<open])
        }
        text = text
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .trimmingCharacters(in: CharacterSet(charactersIn: "—-–,;:"))
            .trimmingCharacters(in: .whitespaces)

        return clampWords(text, to: 5)
    }

    /// Trims to a whole-word boundary. A digest cut mid-word reads as damage and
    /// the game master imitates what it is shown.
    static func clampWords(_ text: String, to limit: Int) -> String {
        let words = text.split(separator: " ", omittingEmptySubsequences: true)
        guard words.count > limit else { return text }
        return words.prefix(limit).joined(separator: " ") + "…"
    }
}

import Foundation

/// Which game a campaign is playing.
///
/// A mode is not a campaign type: `standard` and `japanese` share the schema, the
/// store, the turn engine, the ledger, rewind and export. What a mode changes is
/// what goes into a briefing and what comes back in the delta — see
/// `PRD-MugenMonogatari.md` §9 for the list of things it deliberately leaves
/// alone, which is almost everything.
public enum GameMode: String, Codable, Sendable, CaseIterable {
    /// `PRD.md` as written. Every campaign that existed before this type did.
    case standard
    /// 無限物語. Narration in Japanese at a level the player sets and can change.
    case japanese

    /// What the creation screen offers.
    public var label: String {
        switch self {
        case .standard: return "Infinite Adventure"
        case .japanese: return "MugenMonogatari 無限物語"
        }
    }

    public var blurb: String {
        switch self {
        case .standard:
            return "Free-text adventure in a world you invent. English."
        case .japanese:
            return "The same game in Japanese, at a JLPT level you set and raise as you improve."
        }
    }

    /// Whether the language half of a turn means anything here.
    ///
    /// A property rather than `== .japanese` scattered through the code, because
    /// the question every caller is actually asking is "should I brief for
    /// language", and a third mode would otherwise mean finding every comparison.
    public var teachesLanguage: Bool { self == .japanese }
}

/// How hard the Japanese may be.
///
/// The JLPT's five levels, counting *down* in difficulty as the number falls, plus
/// `free` for a player who wants no ceiling. `n5` is the default because it is the
/// only safe default: briefing above someone's level produces prose they cannot
/// read, and briefing below it produces prose they find dull. The first is a
/// campaign they abandon and the second is a level they raise in one click.
///
/// **This file is the whole of the level.** Every constraint the game master is
/// given lives in the tables below rather than in prose inside a prompt, for the
/// reason `PRD.md` gives about the tone dial: a value that shapes every single
/// turn has to be inspectable in one place, or the first time the output drifts
/// there is nowhere to look.
public enum JapaneseLevel: String, Codable, Sendable, CaseIterable {
    case n5, n4, n3, n2, n1
    /// No ceiling stated. For a reader who has stopped needing one.
    case free

    /// What it is called on screen and in a briefing.
    public var label: String {
        self == .free ? "Free" : rawValue.uppercased()
    }

    // MARK: - What the game master may use

    /// The grammar ceiling, stated as what is allowed and what is not.
    ///
    /// Both halves matter. "Basic particles" alone leaves the model to decide
    /// whether a causative-passive is basic, and it will decide generously — so
    /// every level below N1 names what it must *not* reach for.
    public var grammar: String {
        switch self {
        case .n5:
            return "ます/です forms, past, negative, て-form, and the basic particles "
                + "(は・が・を・に・で・と・も・の). No passive, no causative, no keigo, "
                + "and no conditional beyond ～たら."
        case .n4:
            return "Plain form, potential, volitional, ～なら/～ば, ～ている, ～てしまう, "
                + "and short relative clauses. No causative-passive, no written-only "
                + "registers, keigo only in set phrases."
        case .n3:
            return "Passive, causative, ～けれど/～のに/～ばかり/～ところ, light keigo. "
                + "Avoid literary and archaic forms."
        case .n2:
            return "Causative-passive, ～ざるを得ない, ～つつ, ～に違いない, and written "
                + "registers. Archaic forms only where the scene earns them."
        case .n1:
            return "Anything, including literary, technical and archaic registers."
        case .free:
            return "No restriction."
        }
    }

    /// How much kanji, and how much of it gets a reading.
    public var kanji: String {
        switch self {
        case .n5: return "About the commonest 100 kanji."
        case .n4: return "About the commonest 300 kanji."
        case .n3: return "About the commonest 650 kanji."
        case .n2: return "About the commonest 1,000 kanji."
        case .n1, .free: return "Unrestricted."
        }
    }

    /// Sentence length, which is the single biggest lever on readability and the
    /// one a model most reliably ignores unless it is given a number.
    public var sentences: String {
        switch self {
        case .n5: return "One clause per sentence, about 15 characters. No subordination."
        case .n4: return "One or two clauses per sentence."
        case .n3: return "Two or three clauses per sentence."
        case .n2, .n1, .free: return "Unrestricted."
        }
    }

    /// Which kanji get furigana. See `PRD-MugenMonogatari.md` §5.
    public var furigana: Furigana {
        switch self {
        case .n5, .n4: return .everyKanji
        case .n3, .free: return .uncommonOnly
        case .n2: return .rareOnly
        case .n1: return .none
        }
    }

    public enum Furigana: String, Sendable {
        case everyKanji, uncommonOnly, rareOnly, none

        /// The instruction, in the imperative, because that is how it is used.
        ///
        /// `everyKanji` is deliberately absolute. "The commonest hundred" is a
        /// claim a beginner cannot check halfway through a sentence, so at N5 and
        /// N4 there is no judgement to make and therefore nothing to get wrong.
        public var instruction: String {
            switch self {
            case .everyKanji:
                return "Put a reading on EVERY kanji word, with no exceptions, using [漢字|かんじ]."
            case .uncommonOnly:
                return "Put a reading on kanji outside the commonest 1,000, using [漢字|かんじ]."
            case .rareOnly:
                return "Put a reading on rare or unusual kanji only, using [漢字|かんじ]."
            case .none:
                return "Do not add readings."
            }
        }
    }

    /// How long a scene should be, in the unit the language actually has.
    ///
    /// Characters, not words. Japanese does not put spaces between words, so a word
    /// count asked of a Japanese scene is a number the model has to invent a way to
    /// measure — and it will, differently each turn. The range is narrower at the
    /// low levels because a scene built from one-clause sentences says as much in
    /// fewer characters, and because 400 characters of N5 is a wall.
    public var sceneLength: String {
        switch self {
        case .n5: return "About 150-250 characters"
        case .n4: return "About 200-350 characters"
        case .n3: return "About 300-450 characters"
        case .n2, .n1, .free: return "About 400-600 characters"
        }
    }

    /// How many words to pull out for the player each turn.
    ///
    /// Fewer at the low levels, not more: a beginner's sentence holds fewer words
    /// worth stopping on, and a panel listing eight of them after a fifteen-
    /// character scene is listing the whole scene.
    public var vocabularyCount: ClosedRange<Int> {
        switch self {
        case .n5, .n4: return 3...5
        case .n3: return 4...6
        case .n2, .n1, .free: return 5...8
        }
    }

    // MARK: - The briefing

    /// The level, as the game master is told it.
    ///
    /// Quoted verbatim into every briefing, like the tone dial and for the same
    /// reason — a stateless game master gets no benefit from having been told once,
    /// and turn 60 must be constrained exactly as firmly as turn 5.
    public func briefingBlock() -> String {
        guard self != .free else {
            return """
            LANGUAGE
            Write the scene in natural Japanese. No level ceiling.
            \(Furigana.uncommonOnly.instruction)
            """
        }

        return """
        LANGUAGE: JLPT \(label)
        Write the scene in Japanese a \(label) learner can read. This is a ceiling, not
        a target — simpler is always safe, harder is never.
        - Grammar: \(grammar)
        - Kanji: \(kanji)
        - Sentences: \(sentences)
        - \(furigana.instruction)
        """
    }
}

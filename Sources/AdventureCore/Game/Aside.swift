import Foundation

/// A question put to the game master out of character, and its answer.
///
/// The player steps out of the story — *"Game Master, how big is the box?"* —
/// and the game master answers without anything happening. Nobody acts, no time
/// passes, no dice are rolled, the turn counter does not move. If three men were
/// about to draw on you, they are still about to draw on you.
///
/// The distinction this file exists to hold is between **what was said** and
/// **what happened**. An aside is recorded because the game master must not
/// contradict an answer it gave a minute ago, and it is recorded *here* rather
/// than in `turns` because nothing in it is world state: no entity is created,
/// no fact is established, no relation is drawn, and it is deliberately kept out
/// of the FTS index so it can never be recalled as though it were something the
/// world remembers. An aside is testimony about the record, never part of it.
///
/// `afterTurn` is the turn it followed, which is what makes an aside disposable:
/// the briefing shows only those since the last real turn, and everything older
/// stays readable in the history without ever being quoted at the game master
/// again.
public struct Aside: Codable, Sendable, Equatable {
    public var id: Int = 0
    /// The turn this followed. Asides taken before the first turn are 0.
    public var afterTurn: Int
    /// What the player typed, address and all. Shown back to them verbatim.
    public var question: String
    public var answer: String = ""
    /// ok | model_error
    public var status: String = "ok"
    public var elapsedMilliseconds: Int = 0
    public var createdAt: Date = Date()

    public init(afterTurn: Int, question: String) {
        self.afterTurn = afterTurn
        self.question = question
    }

    // MARK: - Recognising one

    /// Who is being addressed, which decides what gets briefed rather than
    /// whether anything happens — nothing happens either way.
    ///
    /// Two kinds rather than one because the two questions want opposite
    /// briefings. "How big is the box" needs the world and no ledger; "how do I
    /// say I hide under the bed" needs the language and **no world state at
    /// all** — a briefing that carries the scene's hostiles in front of a model
    /// that has spent the campaign writing scenes is an invitation to write
    /// another. See `PRD-MugenMonogatari.md` §8.3.
    ///
    /// It is also what keeps the two out of each other's briefings. A world
    /// aside is quoted back at the game master so it cannot contradict itself;
    /// a question about particles quoted there would be a sentence about
    /// Japanese sitting under a heading that means "you said this about the
    /// world a minute ago".
    public enum Kind: String, Codable, Sendable, CaseIterable {
        /// Addressed to the referee, about the world.
        case world
        /// Addressed to the sensei, about the language. MugenMonogatari only.
        case sensei
    }

    public var kind: Kind = .world

    /// The forms of address that mean "this is a question, not a move".
    ///
    /// Deliberately short, and deliberately not `narrator` or `storyteller`:
    /// both are ordinary nouns that a scene can contain, and a player writing
    /// *"the storyteller in the market looks up"* must not have their turn
    /// silently refused. Everything on this list is a name for the referee that
    /// no character in a world would answer to.
    static let addresses = [
        "game master", "gamemaster", "game-master",
        "gm", "dm", "ooc", "out of character",
    ]

    /// The forms of address that reach the sensei instead.
    ///
    /// `先生` needs no boundary rule written for it — the existing one already
    /// works, and that is worth recording because it was not designed to. The
    /// address must be followed by something that is not a letter, so `先生、どう
    /// やって…` is a question and `先生は市場で本を読んでいる` is an ordinary turn
    /// about a teacher in a market, because `は` is a letter. Japanese has no
    /// spaces and the rule never needed them.
    ///
    /// `sensei` in Latin is here for a real state: on day one the player may not
    /// yet be able to type kana at all, and the first thing they will want to ask
    /// is how.
    static let senseiAddresses = ["先生", "せんせい", "sensei"]

    /// The question inside an out-of-character address, or `nil` for an ordinary
    /// turn.
    ///
    /// This is the whole rule, in one place and on the server, because whether a
    /// turn advances the story is a mechanical decision and this codebase does
    /// not let the model make those (`PRD.md` §5). The browser is told the
    /// answer; it never works it out.
    ///
    /// The address must be *leading* and must be followed by punctuation or a
    /// space — so "GM, is the door locked?" is a question and "gmork the troll
    /// laughs" is a turn. A bare address with nothing after it is not a
    /// question either; there is nothing to answer.
    public static func question(in input: String) -> String? {
        addressed(in: input)?.question
    }

    /// The question and who it is for, or `nil` for an ordinary turn.
    ///
    /// The sensei list is checked first. Nothing on the two lists collides today,
    /// and ordering it this way means that if something ever does, the language
    /// reading wins in the one mode where both are live — which is the mode whose
    /// player is most likely to have meant it.
    public static func addressed(in input: String) -> (kind: Kind, question: String)? {
        if let question = question(in: input, addresses: senseiAddresses) {
            return (.sensei, question)
        }
        if let question = question(in: input, addresses: addresses) {
            return (.world, question)
        }
        return nil
    }

    private static func question(in input: String, addresses: [String]) -> String? {
        let trimmed = input.trimmingCharacters(in: .whitespacesAndNewlines)
        let lowered = trimmed.lowercased()

        for address in addresses where lowered.hasPrefix(address) {
            let rest = trimmed.dropFirst(address.count)

            // "gmork" starts with "gm" and is not an address. Requiring a
            // boundary is what separates the two, and it is the only thing that
            // does.
            guard let boundary = rest.first, !boundary.isLetter, !boundary.isNumber else { continue }

            let question = rest
                .drop { !$0.isLetter && !$0.isNumber && $0 != "\"" && $0 != "'" }
                .trimmingCharacters(in: .whitespacesAndNewlines)

            return question.isEmpty ? nil : question
        }

        return nil
    }
}

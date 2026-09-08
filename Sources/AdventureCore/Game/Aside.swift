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

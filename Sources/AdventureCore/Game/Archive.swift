import Foundation

/// A campaign, a world or a character, in a file. `PRD.md` §8.2.
///
/// **A JSON envelope rather than the SQLite file**, which would have been one
/// line and the wrong artefact: it is opaque to the player, it version-locks the
/// import to the exact migration that wrote it, and it cannot express a partial
/// scope at all — a world export is a *subset*, which a file copy has no way to
/// be.
///
/// Every section is optional and every field has a default, for the same reason
/// `Configuration` merges over defaults rather than decoding strictly: a file
/// written by a build that did not yet have a field must still import, and one
/// written by a build that has a field this one does not must not fail on it.
/// What cannot be shrugged off is the *version* — see `check()`.
public struct Archive: Codable, Sendable {

    /// What is in the file, and therefore what importing it can produce.
    public enum Scope: String, Codable, Sendable, CaseIterable {
        /// Everything. A save file: the world, the character and the whole log.
        case campaign
        /// The bible, the dial and the entities seeded at approval. No
        /// character, no turns — for playing the same world as somebody else.
        case world
        /// The sheet and the prose. For playing the same person somewhere else.
        case character
    }

    public static let format = "infinite-adventure"

    /// Bumped when a *reader* of an older file would get it wrong. Adding an
    /// optional field is not that; changing what an existing field means is.
    public static let currentVersion = 1

    public var format: String = Archive.format
    public var version: Int = Archive.currentVersion
    public var scope: Scope
    public var exportedAt: Date = Date()

    /// The slug it came from. A **suggestion only** — the importer runs it
    /// through `Slug.unique`, exactly as a derived name is, so importing a
    /// campaign twice cannot land the second one on top of the first.
    public var slug: String = ""

    public var campaign: Settings?
    public var bible: Bible?
    public var character: Character?
    public var world: World?
    public var play: Play?

    public init(scope: Scope) {
        self.scope = scope
    }

    /// The campaign row, minus everything that is progress rather than setup.
    ///
    /// `turn`, `chapter`, `stage` and the timestamps are deliberately absent:
    /// they describe how far a game got, and an import decides that for itself
    /// from what it actually wrote.
    public struct Settings: Codable, Sendable {
        public var title: String = ""
        public var genre: String = ""
        public var scale: Scale = .region
        public var difficulty: Difficulty = .standard
        public var currencyName: String = "coins"
        public var tone: Tone = Tone()
        public var wishes: String = ""

        public init() {}
    }

    /// Everything that is the world rather than the story: the entities seeded
    /// when the bible was approved, and anything the game master has invented
    /// since, with their facts and relations.
    public struct World: Codable, Sendable {
        public var entities: [Entity] = []
        public var facts: [EntityFact] = []
        public var relations: [Relation] = []

        public init() {}
    }

    /// The log. Only ever present in a `campaign` archive.
    public struct Play: Codable, Sendable {
        public var turns: [Turn] = []
        public var checks: [CheckRecord] = []
        public var events: [WorldEvent] = []
        public var recaps: [Recap] = []
        public var quests: [Quest] = []
        public var inventory: [InventoryItem] = []
        /// Out-of-character questions and the answers given. Carried because a
        /// campaign that arrives on another machine having forgotten what the
        /// game master already told the player would contradict itself on the
        /// first turn after the move.
        public var asides: [Aside] = []

        public init() {}
    }

    // MARK: - Reading one

    public enum Problem: Error, CustomStringConvertible {
        case notAnArchive
        case tooNew(Int)
        case wrongScope(expected: [Scope], found: Scope)
        case empty(Scope)
        /// An import was pointed at a campaign that already has something in it.
        /// Importing only ever creates, so this is a bug in the caller rather
        /// than a bad file — but it is the one thing here that could destroy a
        /// game, so it is checked at the point of writing and not only above it.
        case occupied(String)
        /// A world with nothing for the character wizard to offer.
        case noOptions
        /// Asked to export something this campaign has not got yet.
        case nothingToExport(Scope)

        public var description: String {
            switch self {
            case .notAnArchive:
                return "That is not an Infinite Adventure export."
            case .tooNew(let version):
                return """
                    That file was written by a newer version of Infinite Adventure \
                    (format \(version); this one reads up to \(Archive.currentVersion)).
                    """
            case .wrongScope(let expected, let found):
                let names = expected.map(\.rawValue).joined(separator: " or ")
                return "That is a \(found.rawValue) export, and a \(names) export is needed here."
            case .empty(let scope):
                return "That \(scope.rawValue) export has nothing in it."
            case .occupied(let slug):
                return "'\(slug)' already has a world. An import always creates a new campaign."
            case .nothingToExport(let scope):
                return "This campaign has no \(scope.rawValue) yet — there would be nothing in the file."
            case .noOptions:
                return """
                    That world has no character options in it, so there would be nothing \
                    to build a character from. Export it again from a build that has them.
                    """
            }
        }
    }

    /// Refuses a file this build cannot read correctly, and says why.
    ///
    /// A *newer* version is refused outright rather than read optimistically:
    /// the version only moves when an existing field changed meaning, so reading
    /// it anyway would import a world subtly wrong and never say so. An older
    /// version is fine by construction — every field has a default.
    public func check(expecting scopes: [Scope] = Scope.allCases) throws {
        guard format == Archive.format else { throw Problem.notAnArchive }
        guard version <= Archive.currentVersion else { throw Problem.tooNew(version) }
        guard scopes.contains(scope) else { throw Problem.wrongScope(expected: scopes, found: scope) }

        switch scope {
        case .campaign:
            guard bible != nil else { throw Problem.empty(scope) }
        case .world:
            guard let bible else { throw Problem.empty(scope) }
            // A world is imported in order to make a character in it, and
            // `character_options` is the only thing creation offers — that is the
            // whole mechanism keeping a magic-wielding gnome out of 1920s
            // Chicago. A world without them imports fine and then strands the
            // player on a wizard with nothing on it, which is a worse failure
            // than a refusal here because it happens later and says less.
            guard !bible.characterOptions.professions.isEmpty else {
                throw Problem.noOptions
            }
        case .character:
            guard character != nil else { throw Problem.empty(scope) }
        }
    }

    // MARK: - On the wire

    /// Pretty-printed with sorted keys, because a player may well open this in a
    /// text editor and a diff of two exports should be readable.
    public func encoded() throws -> Data {
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        encoder.dateEncodingStrategy = .iso8601
        return try encoder.encode(self)
    }

    public static func decode(_ data: Data) throws -> Archive {
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601

        do {
            return try decoder.decode(Archive.self, from: data)
        } catch {
            // A file that will not decode at all is far more likely to be the
            // wrong file than a corrupt one, and "not an Infinite Adventure
            // export" is a more useful thing to be told than a key path.
            throw Problem.notAnArchive
        }
    }

    /// What to call the file. Dated, because a player exporting the same
    /// campaign weekly wants the copies to sort and not to collide.
    public var suggestedFilename: String {
        let title = campaign?.title ?? ""
        let name = Slug.make(title.isEmpty ? slug : title)
        return "\(name)-\(scope.rawValue)-\(Archive.stamp.string(from: exportedAt)).json"
    }

    /// `20260908-1432`. Sorts, and has nothing in it a filesystem dislikes.
    private static let stamp: DateFormatter = {
        let formatter = DateFormatter()
        formatter.dateFormat = "yyyyMMdd-HHmm"
        formatter.timeZone = .current
        return formatter
    }()
}

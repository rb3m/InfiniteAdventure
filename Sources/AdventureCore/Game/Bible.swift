import Foundation

/// The world bible: everything agy invented at creation time, and the only
/// description of the world the game master ever gets.
///
/// `digest` is the load-bearing field. It is capped at ~120 words because it goes
/// into *every* briefing, on every turn, forever — everything else here is read
/// only when it is relevant. A bible whose digest sprawls is a bible that eats the
/// token budget the actual scene needs.
public struct Bible: Codable, Sendable, Equatable {
    public var premise: String = ""
    public var digest: String = ""
    public var rulesOfTheWorld: String = ""
    public var regions: [Region] = []
    public var factions: [Faction] = []
    public var lore: [String] = []
    public var characterOptions: CharacterOptions = CharacterOptions()
    public var namingStyle: NamingStyle = NamingStyle()
    /// Possible openings. The player never sees these; the GM picks one.
    public var hooks: [String] = []
    /// What the four stats are called in this world. Empty means use the defaults.
    public var statLabels: [String: String] = [:]

    public struct Region: Codable, Sendable, Equatable {
        public var name: String
        public var feel: String = ""
        /// What is wrong here. A region without a tension is scenery, not a place
        /// to have an adventure in, so the GM is asked for one explicitly.
        public var tension: String = ""

        public init(name: String, feel: String = "", tension: String = "") {
            self.name = name
            self.feel = feel
            self.tension = tension
        }
    }

    public struct Faction: Codable, Sendable, Equatable {
        public var name: String
        public var wants: String = ""
        public var hates: String = ""

        public init(name: String, wants: String = "", hates: String = "") {
            self.name = name
            self.wants = wants
            self.hates = hates
        }
    }

    /// What character creation is allowed to offer.
    ///
    /// This is the mechanism that keeps the magic-wielding gnome out of 1920s
    /// Chicago: the wizard can only present what the bible generated for *this*
    /// world, so an option that does not fit was never on the list to begin with.
    public struct CharacterOptions: Codable, Sendable, Equatable {
        public var origins: [String] = []
        public var professions: [String] = []
        public var backgrounds: [String] = []

        public init() {}
    }

    /// Example names, so NPCs invented on turn 90 still sound like they come from
    /// the same world as the ones invented on turn 2.
    public struct NamingStyle: Codable, Sendable, Equatable {
        public var people: [String] = []
        public var places: [String] = []

        public init() {}
    }

    public init() {}

    /// The label this world uses for a stat, falling back to the default.
    public func label(for stat: Stat) -> String {
        let custom = statLabels[stat.rawValue] ?? ""
        return custom.isEmpty ? stat.defaultLabel : custom
    }
}

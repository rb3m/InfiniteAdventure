import Foundation

/// The whole service configuration, as written to `config.json` in the data root.
///
/// Every field has a default, so a missing or partial file is not an error — it is
/// filled in and rewritten. Loading deep-merges over encoded defaults rather than
/// using hand-written `init(from:)` decoders: merging is structural, so a section
/// added later inherits the leniency for free instead of needing another ten lines
/// of boilerplate that turn a missing key into a service that will not start.
public struct Configuration: Codable, Sendable, Equatable {
    public var server: Server
    public var paths: Paths
    public var binaries: Binaries
    public var timeouts: Timeouts
    public var game: Game
    public var briefing: Briefing
    public var snapshots: Snapshots
    public var backups: Backups

    public struct Server: Codable, Sendable, Equatable {
        /// SwiftBlade holds 6767. The two services share code, never state.
        public var port: Int = 6868
        /// The LAN only. This is a game, but it drives a CLI agent
        /// on the owner's account; it must never be port-forwarded to the internet.
        public var bindAddress: String = "0.0.0.0"
        public var passwordHash: String = ""
        public var passwordSalt: String = ""

        public init() {}
    }

    public struct Paths: Codable, Sendable, Equatable {
        public var dataRoot: String = DataRoot.defaultURL.path

        public init() {}
    }

    public struct Binaries: Codable, Sendable, Equatable {
        public var agy: String = ""

        public init() {}
    }

    public struct Timeouts: Codable, Sendable, Equatable {
        /// The **hard ceiling** for one turn, not the working deadline.
        ///
        /// Lower than SwiftBlade's 900 s, and deliberately: a coding agent may
        /// legitimately grind for ten minutes, but a game master composing 300
        /// words from a 2,000-token briefing has nothing to grind on. A turn
        /// still running at four minutes is a turn that has gone wrong, and the
        /// player is sitting there watching it.
        public var agy: Int = 240

        /// How long the CLI may emit **nothing at all** before it is treated as
        /// hung. Also lower than SwiftBlade's 180 s, for the same reason: the GM
        /// makes no tool calls, so there is no legitimate reason for a long
        /// silence. SwiftBlade needed 180 s because a real transcript showed
        /// 119.8 s of wire silence during a genuine `Bash` call. Nothing here
        /// does that.
        public var idle: Int = 60

        public var shutdown: Int = 20

        public init() {}

        /// What a value arriving from the Settings page is held to. A ceiling
        /// under a minute is not a ceiling — agy's own `--print-timeout` is
        /// derived from it with a 30 s floor, so below that the CLI reports every
        /// expiry before this clock could enforce one.
        public static let ceilingBounds = 60...3600
        public static let idleBounds = 20...1800
        public static let shutdownBounds = 5...120

        /// Holds every value inside its bounds, and `idle` under the ceiling.
        ///
        /// The second half is the one that matters. `idle` is the working
        /// deadline and the ceiling is only the backstop; an idle deadline at or
        /// above the ceiling can never fire, which silently returns the service
        /// to a single wall clock — and one clock cannot tell productive work
        /// from a hang.
        public func clamped() -> Timeouts {
            var result = self
            result.agy = agy.clamped(to: Timeouts.ceilingBounds)
            result.shutdown = shutdown.clamped(to: Timeouts.shutdownBounds)
            result.idle = Swift.min(idle.clamped(to: Timeouts.idleBounds), result.agy)
            return result
        }
    }

    /// Rules constants. On the config rather than hardcoded because they are
    /// exactly the numbers the Commander will want to tune after a few hours of
    /// play, and a number you must rebuild to change is a number nobody tunes.
    public struct Game: Codable, Sendable, Equatable {
        /// Starting points to spread across the four stats, on top of a floor
        /// of 1 each.
        public var startingStatPool: Int = 14
        public var maxStat: Int = 10
        public var maxLevel: Int = 10

        /// HP = base + (perMight × might) + (perLevel × level). See PRD.md §5.1.
        public var hpBase: Int = 20
        public var hpPerMight: Int = 3
        public var hpPerLevel: Int = 2

        /// Death costs, as fractions. XP never falls below the current level's
        /// floor — you cannot be demoted. See PRD.md §5.4.
        public var deathCurrencyLoss: Double = 0.25
        public var deathXPLoss: Double = 0.10
        public var deathHealthRestored: Double = 0.5

        public init() {}
    }

    public struct Briefing: Codable, Sendable, Equatable {
        /// Target size for the assembled briefing, in tokens, estimated at four
        /// characters per token. Sections are dropped from the bottom of the
        /// PRD.md §6.2 list when this is exceeded.
        ///
        /// **Measured, not guessed.** The PRD's original 2,000 turned out to be
        /// below the floor: the sections that can never be dropped — the rules
        /// (~960), the output contract (~495) and the Outcome Ledger (~570, and it
        /// grows with every person in the room) — come to roughly 2,025 on their
        /// own. At 2,000 the trimmer therefore threw away the story recap on turn
        /// two of a real game and would have thrown away every recalled fact after
        /// it, which is precisely the continuity the whole design exists to keep.
        /// Whether it happened at all depended on how many NPCs were present.
        ///
        /// 4,500 leaves roughly 2,400 for the world, the scene and the past. Since
        /// agy is a subscription CLI rather than a metered API, the cost of the
        /// extra tokens is a little latency, not money.
        public var tokenBudget: Int = 4500
        /// Recent turns quoted verbatim before the rolling recap takes over.
        public var verbatimTurns: Int = 3
        /// Turns folded into one rolling recap.
        public var recapWindow: Int = 12
        /// Rolling recaps folded into one chapter — so a chapter is 48 turns.
        ///
        /// Chosen against the briefing rather than against the story: `story`
        /// renders the last four recaps, so four windows is exactly the point at
        /// which the oldest one would otherwise start falling off the bottom
        /// unread. Folding them a window earlier would throw away detail nothing
        /// was short of; a window later and a stretch of the story would go
        /// silently unmentioned.
        public var chapterWindows: Int = 4
        /// Hard cap on FTS5-recalled entities, regardless of how many match.
        /// A world 500 turns old has a large candidate set and an unbounded
        /// recall would quietly eat the whole budget.
        public var recallLimit: Int = 5

        public init() {}

        /// Held to what the briefing can actually survive.
        ///
        /// The floor on the budget is not arbitrary: the sections that can never
        /// be dropped come to roughly 2,025 tokens on their own, so anything
        /// below that is a trimmer discarding the story recap on turn two — the
        /// exact failure the budget was raised from 2,000 to fix. A Settings page
        /// that let it back down there would reintroduce it silently.
        ///
        /// **Raised from 2,500 to 3,500 for MugenMonogatari, and measured again to
        /// find out that it had to be.** A campaign in that mode carries a language
        /// section that can never be dropped either — a briefing that loses it
        /// produces a scene in English, which is a different game rather than a
        /// thinner turn — and it costs about 700 tokens. Measured against a
        /// realistic world, the never-droppable floor is **2,001 tokens for a
        /// standard campaign and 2,703 for a Japanese one**, so a floor of 2,500
        /// was below what one of the two modes cannot drop. Exactly the old bug,
        /// arriving through a new door eight phases later.
        ///
        /// One number for both modes rather than a floor per mode, because the
        /// budget is global configuration and the mode is per campaign: a setting
        /// validated when it is written cannot know which campaigns it will meet.
        /// So the floor covers the hungrier mode. A standard campaign loses the
        /// ability to be told 2,500, which costs nothing real — its briefings
        /// measure ~3,260 at turn 20, so 2,500 was already a setting that dropped
        /// the recap every turn without being able to say it was the floor's fault.
        ///
        /// `MugenMonogatariTests` measures both floors and asserts they sit under
        /// this number, so the next section added to the never-dropped set cannot
        /// reintroduce this quietly for a third time.
        public static let budgetBounds = 3500...20000
        public static let verbatimBounds = 1...10
        public static let windowBounds = 4...50
        public static let chapterBounds = 2...20
        public static let recallBounds = 0...20

        public func clamped() -> Briefing {
            var result = self
            result.tokenBudget = tokenBudget.clamped(to: Briefing.budgetBounds)
            result.verbatimTurns = verbatimTurns.clamped(to: Briefing.verbatimBounds)
            result.recapWindow = recapWindow.clamped(to: Briefing.windowBounds)
            result.chapterWindows = chapterWindows.clamped(to: Briefing.chapterBounds)
            result.recallLimit = recallLimit.clamped(to: Briefing.recallBounds)
            return result
        }
    }

    public struct Snapshots: Codable, Sendable, Equatable {
        /// Retention, as PRD.md §8: every turn for the last `recent`, every
        /// `strideInterval`th turn for the last `strided`, chapters forever.
        public var recent: Int = 20
        public var strideInterval: Int = 10
        public var strided: Int = 200

        public init() {}

        public static let recentBounds = 1...200
        public static let strideBounds = 2...100
        public static let stridedBounds = 0...5000

        /// A stride window shorter than the recent one is not wrong so much as
        /// meaningless — the recent rung already keeps everything inside it — so
        /// it is widened rather than left to look like a setting that does
        /// nothing.
        public func clamped() -> Snapshots {
            var result = self
            result.recent = recent.clamped(to: Snapshots.recentBounds)
            result.strideInterval = strideInterval.clamped(to: Snapshots.strideBounds)
            result.strided = Swift.max(strided.clamped(to: Snapshots.stridedBounds), result.recent)
            return result
        }
    }

    public struct Backups: Codable, Sendable, Equatable {
        public var enabled: Bool = true
        /// How often one is due. Checked against the newest backup on disk
        /// rather than against a timer, so the schedule survives a restart.
        public var intervalHours: Int = 24
        /// How many to keep. A week of daily copies of a few hundred kilobytes
        /// each — the whole point is that this is cheap enough not to think
        /// about.
        public var keep: Int = 7

        public init() {}

        public static let intervalBounds = 1...168
        public static let keepBounds = 1...90

        public func clamped() -> Backups {
            var result = self
            result.intervalHours = intervalHours.clamped(to: Backups.intervalBounds)
            result.keep = keep.clamped(to: Backups.keepBounds)
            return result
        }
    }

    public init(
        server: Server = .init(),
        paths: Paths = .init(),
        binaries: Binaries = .init(),
        timeouts: Timeouts = .init(),
        game: Game = .init(),
        briefing: Briefing = .init(),
        snapshots: Snapshots = .init(),
        backups: Backups = .init()
    ) {
        self.server = server
        self.paths = paths
        self.binaries = binaries
        self.timeouts = timeouts
        self.game = game
        self.briefing = briefing
        self.snapshots = snapshots
        self.backups = backups
    }
}

extension Configuration {

    /// Reads `config.json`, filling in anything absent from the defaults.
    ///
    /// A missing file is not an error; a corrupt one is reported rather than
    /// silently replaced, because the alternative — carrying on with defaults —
    /// is how a service quietly comes up without the password it was configured
    /// with.
    public static func load(from url: URL) throws -> Configuration {
        guard let data = try? Data(contentsOf: url) else { return Configuration() }
        return try merged(over: Configuration(), with: data)
    }

    public func save(to url: URL) throws {
        try JSONFile.write(self, to: url)
    }

    /// Deep-merges a partial JSON document over an encoded default.
    static func merged(over defaults: Configuration, with data: Data) throws -> Configuration {
        let encoder = JSONEncoder()
        let base = try JSONSerialization.jsonObject(with: encoder.encode(defaults))

        guard
            let baseObject = base as? [String: Any],
            let overlay = try JSONSerialization.jsonObject(with: data) as? [String: Any]
        else {
            return defaults
        }

        let merged = deepMerge(baseObject, overlay)
        let mergedData = try JSONSerialization.data(withJSONObject: merged)
        return try JSONDecoder().decode(Configuration.self, from: mergedData)
    }

    private static func deepMerge(_ base: [String: Any], _ overlay: [String: Any]) -> [String: Any] {
        var result = base

        for (key, value) in overlay {
            if let nestedOverlay = value as? [String: Any], let nestedBase = result[key] as? [String: Any] {
                result[key] = deepMerge(nestedBase, nestedOverlay)
            } else {
                result[key] = value
            }
        }

        return result
    }
}

extension Comparable {
    /// Public because the HTTP layer needs it: every number arriving from a
    /// browser is bounded before it reaches the game.
    public func clamped(to range: ClosedRange<Self>) -> Self {
        Swift.min(Swift.max(self, range.lowerBound), range.upperBound)
    }
}

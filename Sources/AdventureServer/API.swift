import AdventureCore
import Foundation
import Hummingbird

/// The wire shapes.
///
/// Deliberately *not* the model types. A `Character` gains a column and the
/// browser breaks; worse, a model type carries fields the client has no business
/// seeing. Translating once here costs a few structs and means the API and the
/// schema can move independently.
public enum API {

    public struct Health: ResponseEncodable {
        public let ok = true
        /// The build, not the phase.
        ///
        /// It was a hardcoded phase number and went stale within one phase, which
        /// is what a number nobody has a reason to update always does. Reading it
        /// from the one constant that a release actually changes means it cannot
        /// drift again.
        public let version = AdventureServer.version
    }

    // MARK: - Campaigns

    public struct CampaignSummary: ResponseEncodable, Codable {
        public let slug: String
        public let title: String
        public let genre: String
        public let stage: String
        public let turn: Int
        public let characterName: String
        public let level: Int
        public let playedAt: String
    }

    public struct CampaignList: ResponseEncodable {
        public let campaigns: [CampaignSummary]
    }

    // MARK: - The live game

    /// Everything the side panel shows. One shape, pushed on every change, so the
    /// browser never has to work out which of six endpoints to re-fetch.
    public struct Sheet: ResponseEncodable, Codable {
        public let name: String
        public let origin: String
        public let profession: String
        public let level: Int
        public let xp: Int
        public let xpForNextLevel: Int
        public let hp: Int
        public let hpMax: Int
        public let currency: Int
        public let currencyName: String
        public let conditions: [String]
        /// Label and value together, because the label is per-world and the
        /// browser must never hardcode "Might".
        public let stats: [StatValue]
        public let inventory: [Item]
        public let location: String
        public let locationSummary: String
        public let present: [Present]
        public let quests: [QuestSummary]
        public let deaths: Int
        /// The mode, so the browser knows whether to show a vocabulary block at
        /// all rather than inferring it from the block being empty — which is also
        /// what a Japanese turn that taught nothing new looks like.
        public let mode: String
        /// Empty outside a Japanese campaign.
        public let jlptLevel: String
        /// The words the last turn surfaced. Replaced wholesale each turn, and
        /// carried on the sheet rather than on an event of its own because it
        /// changes exactly when the sheet changes — a second event would be a
        /// second thing to keep in step.
        public let vocabulary: [Word]
        /// How many words this campaign has taught in total, for the glossary
        /// control's count. The list itself is a separate read; the panel is a
        /// glance and five hundred words is not one.
        public let glossaryCount: Int

        public struct Word: Codable, Sendable {
            public let written: String
            public let reading: String
            public let meaning: String
            /// real | loanword | coined. The browser styles a coinage differently,
            /// because a word this world invented is worth reading and not worth
            /// memorising.
            public let kind: String
            public let timesSeen: Int
        }

        public struct StatValue: Codable, Sendable {
            public let key: String
            public let label: String
            public let value: Int
        }

        public struct Item: Codable, Sendable {
            public let item: String
            public let quantity: Int
            public let isQuestItem: Bool
            public let notes: String
        }

        public struct Present: Codable, Sendable {
            public let id: String
            public let name: String
            public let summary: String
        }

        public struct QuestSummary: Codable, Sendable {
            public let id: String
            public let title: String
            public let notes: String
        }
    }

    /// A finished turn, as the browser renders it.
    public struct Scene: ResponseEncodable, Codable {
        public let turn: Int
        public let playerInput: String
        public let narration: String
        public let summary: String
        public let status: String
        public let warnings: [String]
        public let suggestedActions: [String]
        public let check: CheckResult?
        public let damageDealt: Int
        public let damageTaken: Int
        public let xpAwarded: Int
        public let levelsGained: Int
        public let death: Death?
        public let elapsedMilliseconds: Int
        public let briefingTokens: Int
        /// What the sensei made of the Japanese the player wrote. Empty outside
        /// MugenMonogatari, and empty on a turn there was nothing to say about.
        ///
        /// Travels on the scene rather than on an event of its own because it
        /// belongs under the player's own line, which the browser draws when it
        /// draws the scene — a second event would arrive after the prose and have
        /// to find its way back up to it.
        public let corrections: [Correction]

        public struct Correction: Codable, Sendable {
            public let wrote: String
            public let shouldBe: String
            public let note: String
            /// fine | nuance | grammar | wrong. `fine` is what lets the interface
            /// be quiet: a sentence written correctly gets a mark, not a lecture.
            public let severity: String
        }

        public struct CheckResult: Codable, Sendable {
            public let stat: String
            public let statLabel: String
            public let tier: String
            public let what: String
            public let roll: Int
            public let modifier: Int
            public let dc: Int
            public let margin: Int
            public let succeeded: Bool
        }

        public struct Death: Codable, Sendable {
            public let currencyLost: Int
            public let xpLost: Int
            public let itemDropped: String?
            public let healedTo: Int
        }
    }

    /// A question put to the game master out of character, and its answer.
    ///
    /// No sheet travels with it, and that absence is the whole point: an aside
    /// changes nothing, so a client that painted a sheet beside one would be
    /// redrawing identical numbers and implying something moved.
    public struct AsideView: ResponseEncodable, Codable {
        /// The turn it followed, so the browser can place it in the column.
        public let afterTurn: Int
        public let question: String
        public let answer: String
        public let status: String
        public let elapsedMilliseconds: Int
    }

    /// What `POST /turn` returns: a turn that was played, or a question that was
    /// answered instead.
    ///
    /// `kind` rather than leaving the client to infer it from which field came
    /// back null. Whether the story advanced is the single most important thing
    /// this response says, and a reader should not have to deduce it.
    public struct TurnOutcome: ResponseEncodable {
        /// "turn", "aside" or "refused".
        public let kind: String
        public let scene: Scene?
        public let sheet: Sheet?
        public let aside: AsideView?
        public let refusal: RefusalView?

        public static func played(scene: Scene, sheet: Sheet) -> TurnOutcome {
            TurnOutcome(kind: "turn", scene: scene, sheet: sheet, aside: nil, refusal: nil)
        }

        public static func answered(_ aside: AsideView) -> TurnOutcome {
            TurnOutcome(kind: "aside", scene: nil, sheet: nil, aside: aside, refusal: nil)
        }

        /// The line was not Japanese, so no turn was played and nothing was spent.
        ///
        /// A 200 rather than a 4xx on purpose. Nothing failed: the player wrote in
        /// the wrong language and is being told how to write in the right one. An
        /// error status would file it in the browser beside "the turn failed",
        /// which is where the things nobody chose go.
        public static func refused(_ refusal: RefusalView) -> TurnOutcome {
            TurnOutcome(kind: "refused", scene: nil, sheet: nil, aside: nil, refusal: refusal)
        }
    }

    /// What the player wrote, and why it was handed back.
    public struct RefusalView: Codable, Sendable {
        /// Quoted so the composer can be cleared without the words being lost.
        public let input: String
        public let message: String
    }

    /// A turn and the sheet it produced, together.
    ///
    /// One response rather than two round-trips, because the browser needs both
    /// to paint a turn and fetching them separately would show a scene next to a
    /// character sheet that has not caught up with it.
    public struct TurnResult: ResponseEncodable {
        public let scene: Scene
        public let sheet: Sheet
    }

    public struct History: ResponseEncodable {
        public let turns: [Scene]
        /// The out-of-character exchanges that fall inside the same stretch,
        /// each carrying the turn it followed. Sent alongside rather than woven
        /// into `turns`, because they are not turns and a client that treated
        /// them as such would number them.
        public let asides: [AsideView]
    }

    /// Every word this campaign has taught.
    ///
    /// Its own route rather than riding the sheet, because the sheet is pushed on
    /// every turn and this is five hundred words nobody is looking at most of the
    /// time. The panel carries the count; the list is fetched when it is opened.
    public struct GlossaryView: ResponseEncodable, Codable {
        public let words: [Word]
        /// Grouped counts, so the dialog can say what it holds without counting in
        /// the browser — and so "worth learning" and "this world made it up" are
        /// separable at a glance, which is the whole point of `kind`.
        public let realCount: Int
        public let loanwordCount: Int
        public let coinedCount: Int

        public struct Word: Codable, Sendable {
            public let written: String
            public let reading: String
            public let meaning: String
            public let kind: String
            public let level: String
            public let partOfSpeech: String
            public let timesSeen: Int
            public let firstTurn: Int
        }
    }

    public struct LevelRequest: Decodable {
        public let level: String
    }

    public struct BibleView: ResponseEncodable, Codable {
        public let title: String
        public let premise: String
        public let digest: String
        public let rulesOfTheWorld: String
        public let regions: [Bible.Region]
        public let factions: [Bible.Faction]
        public let lore: [String]
        public let tone: [String: Int]
        public let difficulty: String
        public let wishes: String
    }

    /// Who this person is, as opposed to what they are carrying.
    ///
    /// Separate from `Sheet` deliberately. The panel is a glance and is read on
    /// every turn; this is read when a player comes back after a month and needs
    /// to remember who they were playing. Folding it into `Sheet` would push six
    /// paragraphs of backstory over the wire on every single turn to be shown on
    /// almost none of them.
    public struct CharacterView: ResponseEncodable, Codable {
        public let name: String
        public let origin: String
        public let profession: String
        public let background: String
        public let appearance: String
        public let motivation: String
        public let backstory: String
        public let level: Int
        public let xp: Int
        public let xpForNextLevel: Int
        public let stats: [Sheet.StatValue]
        public let hp: Int
        public let hpMax: Int
        public let currency: Int
        public let currencyName: String
        public let conditions: [String]
        public let deaths: Int
        public let turnsPlayed: Int
    }

    /// The story so far, as the game master remembers it.
    ///
    /// This is the briefing's own recap read back to the player rather than a
    /// fresh summary — the same rows, in the same order. A second account would
    /// be a second thing that could be wrong, and the player would have no way to
    /// tell which one the game master is actually working from.
    public struct StoryView: ResponseEncodable, Codable {
        public let title: String
        public let turnsPlayed: Int
        public let chapters: [Passage]
        public let recent: [Passage]
        /// Turns since the last fold, still verbatim in every briefing. Named
        /// rather than numbered, because "the last few turns" is what a player
        /// means when they ask where they were.
        public let sinceLastFold: [String]
        /// True when nothing has been folded yet, so the interface can say why
        /// instead of showing an empty page that looks broken.
        public let isEarly: Bool

        public struct Passage: Codable, Sendable {
            public let fromTurn: Int
            public let toTurn: Int
            public let text: String
        }
    }

    /// Where a rewind could go back to.
    public struct RewindPoints: ResponseEncodable, Codable {
        public let points: [Point]

        public struct Point: Codable, Sendable {
            /// The turn this is the world *before*. Rewinding here takes it back.
            public let turn: Int
            public let kind: String
            /// What happened on that turn, so the list reads as a story rather
            /// than as a column of numbers.
            public let summary: String
            /// How many turns would be discarded by choosing this one.
            public let discards: Int
        }
    }

    /// What a rewind cost, reported after the fact.
    public struct RewindResult: ResponseEncodable, Codable {
        public let to: Int
        public let discardedTurns: [Int]
        public let discardedSummaries: [String]
    }

    // MARK: - Settings, backups and archives

    /// The tunable half of the configuration.
    ///
    /// A flat mirror of `Services.Settings` rather than the type itself, so the
    /// wire shape stays a decision of this file — the same reason every other
    /// view here is not just the model. The port, the bind address, the data root
    /// and the password are all absent by design: three cannot change without a
    /// restart, and the fourth must never leave the machine.
    public struct SettingsView: ResponseEncodable, Codable {
        public let agyTimeout: Int
        public let idleTimeout: Int
        public let shutdownTimeout: Int
        public let tokenBudget: Int
        public let verbatimTurns: Int
        public let recapWindow: Int
        public let chapterWindows: Int
        public let recallLimit: Int
        public let snapshotsRecent: Int
        public let snapshotStride: Int
        public let snapshotsStrided: Int
        public let backupsEnabled: Bool
        public let backupIntervalHours: Int
        public let backupsKept: Int

        public var settings: Services.Settings {
            var timeouts = Configuration.Timeouts()
            timeouts.agy = agyTimeout
            timeouts.idle = idleTimeout
            timeouts.shutdown = shutdownTimeout

            var briefing = Configuration.Briefing()
            briefing.tokenBudget = tokenBudget
            briefing.verbatimTurns = verbatimTurns
            briefing.recapWindow = recapWindow
            briefing.chapterWindows = chapterWindows
            briefing.recallLimit = recallLimit

            var snapshots = Configuration.Snapshots()
            snapshots.recent = snapshotsRecent
            snapshots.strideInterval = snapshotStride
            snapshots.strided = snapshotsStrided

            var backups = Configuration.Backups()
            backups.enabled = backupsEnabled
            backups.intervalHours = backupIntervalHours
            backups.keep = backupsKept

            return Services.Settings(
                timeouts: timeouts, briefing: briefing, snapshots: snapshots, backups: backups
            )
        }
    }

    public struct BackupList: ResponseEncodable, Codable {
        public let backups: [Backup]

        public struct Backup: Codable, Sendable {
            public let name: String
            public let takenAt: String
            public let kilobytes: Int
            public let campaigns: Int
        }
    }

    public struct ImportResult: ResponseEncodable, Codable {
        public let slug: String
        public let stage: String
        public let turns: Int
        public let warnings: [String]
    }

    /// An imported character, offered against the world it is arriving in.
    ///
    /// Carries this world's own options alongside the prefill so the wizard can
    /// be rebuilt from one response — and, more to the point, so the browser is
    /// never in a position to offer an option this world did not name.
    public struct PrefillView: ResponseEncodable, Codable {
        public let name: String
        public let motivation: String
        public let appearance: String
        public let stats: [Sheet.StatValue]
        /// What they were, wherever they came from. Shown, never offered.
        public let wasOrigin: String
        public let wasProfession: String
        public let wasBackground: String
        /// This world's nearest option, or empty when it has none.
        public let origin: String
        public let profession: String
        public let background: String
        public let warnings: [String]
    }

    // MARK: - Requests

    public struct RewindRequest: Decodable {
        public let turn: Int
    }

    public struct PlayRequest: Decodable {
        public let input: String
    }

    public struct CreateRequest: Decodable {
        public let slug: String?
        public let genre: String
        public let scale: String
        public let difficulty: String
        public let tone: ToneRequest
        public let wishes: String?
        /// Optional so that every client written before the mode existed — and
        /// every `curl` in `AGENTS.md` — still creates a standard campaign rather
        /// than failing to decode.
        public let mode: String?
        /// Ignored unless the mode teaches a language. Clamped on arrival like
        /// every other number and name a browser sends.
        public let jlptLevel: String?

        public struct ToneRequest: Decodable {
            public let humour: Int
            public let grit: Int
            public let darkness: Int
            public let weirdness: Int
            public let power: Int
            public let combat: Int
        }
    }

    public struct RefineRequest: Decodable {
        public let instruction: String
    }

    public struct CharacterRequest: Decodable {
        public let name: String
        public let origin: String
        public let profession: String
        public let background: String
        public let motivation: String?
        public let appearance: String?
        public let stats: StatsRequest?

        public struct StatsRequest: Decodable {
            public let might: Int
            public let wits: Int
            public let charm: Int
            public let guile: Int
        }
    }

    /// The world as offered for approval, plus what character creation may choose
    /// from. Sent together because the browser shows them on one screen.
    public struct DraftView: ResponseEncodable, Codable {
        /// Where to send the next request.
        ///
        /// Returned rather than left for the client to re-derive from the title.
        /// The browser had its own copy of the slug rule for exactly one commit,
        /// which is one rule in two places and the kind that drifts silently the
        /// first time the server's version changes.
        public let slug: String
        public let title: String
        public let currencyName: String
        public let premise: String
        public let digest: String
        public let rulesOfTheWorld: String
        public let regions: [Bible.Region]
        public let factions: [Bible.Faction]
        public let lore: [String]
        public let origins: [String]
        public let professions: [String]
        public let backgrounds: [String]
        public let nameExamples: [String]
        public let statLabels: [Sheet.StatValue]
        public let statPool: Int
    }
}

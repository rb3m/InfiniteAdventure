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

    // MARK: - Requests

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

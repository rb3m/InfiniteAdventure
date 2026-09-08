import AdventureCore
import Foundation
import Logging

/// Everything the routes need, assembled once at startup.
///
/// Campaign stores are opened lazily and then **kept**, because opening one means
/// a SQLite connection and a migration check, and the alternative — opening per
/// request — would do that on every keystroke of a turn. One player at a time
/// means the cache stays small on its own; there is no eviction policy because
/// there is nothing to evict.
public actor Services {
    public let configuration: Configuration
    public let dataRoot: DataRoot
    public let webRoot: URL
    public let narrator: Narrator
    public let timeouts: TimeoutSettings
    public let events: EventHub
    public let throttle: LoginThrottle
    public let token: SessionToken

    private var stores: [String: CampaignStore] = [:]
    private var engines: [String: TurnEngine] = [:]
    /// Drafts awaiting approval, per campaign. Held in memory rather than on disk
    /// because an unapproved world is not yet a world — abandoning creation
    /// halfway should leave nothing behind but an empty campaign row.
    private var drafts: [String: WorldSmith.Draft] = [:]

    public init(configuration: Configuration, dataRoot: DataRoot, webRoot: URL) {
        self.configuration = configuration
        self.dataRoot = dataRoot
        self.webRoot = webRoot
        self.timeouts = TimeoutSettings(configuration.timeouts.clamped())

        let resolver = BinaryResolver(configured: ["agy": configuration.binaries.agy])
        self.narrator = Narrator.build(
            configuration: configuration, resolver: resolver, timeouts: timeouts
        )

        self.events = EventHub()
        self.throttle = LoginThrottle()
        self.token = SessionToken(server: configuration.server)
    }

    public func store(for slug: String) async throws -> CampaignStore {
        if let existing = stores[slug] { return existing }
        let store = try await CampaignStore.open(slug: slug, dataRoot: dataRoot)
        stores[slug] = store
        return store
    }

    /// The engine for a campaign, kept so its dice sequence and its turn gate
    /// survive between requests. A fresh engine per request would reseed the
    /// generator every turn and, worse, give each request its own gate — which is
    /// the same as having no gate at all.
    public func engine(for slug: String) async throws -> TurnEngine {
        if let existing = engines[slug] { return existing }

        let engine = TurnEngine(
            store: try await store(for: slug),
            narrator: narrator,
            configuration: configuration
        )
        engines[slug] = engine
        return engine
    }

    public func smith() -> WorldSmith {
        WorldSmith(narrator: narrator)
    }

    public func draft(for slug: String) -> WorldSmith.Draft? { drafts[slug] }
    public func setDraft(_ draft: WorldSmith.Draft?, for slug: String) { drafts[slug] = draft }

    /// Drops only the engine, keeping the open store.
    ///
    /// For a rewind. The engine holds no view of the world — that is all in
    /// SQLite — but it does hold the dice sequence, and replaying a rewound turn
    /// against the same sequence would deal the same roll again. That is not a
    /// rewind; it is a slower way to lose the same way twice.
    public func forgetEngine(_ slug: String) {
        engines[slug] = nil
    }

    /// Forgets a campaign entirely, so a delete is not shadowed by a live
    /// connection to a file that no longer exists.
    public func forget(_ slug: String) {
        stores[slug] = nil
        engines[slug] = nil
        drafts[slug] = nil
    }
}

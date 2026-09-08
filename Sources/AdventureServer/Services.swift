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
    /// Mutable, because the Settings page changes it while the service is up.
    ///
    /// What reads it and when is the whole difficulty: `timeouts` is a live box
    /// by design (see `TimeoutSettings`), the briefing and snapshot settings are
    /// read when a `TurnEngine` is *built*, and the backup settings are read by
    /// the scheduler on its own tick. `updateSettings` deals with all three.
    public private(set) var configuration: Configuration

    /// The credentials, held outside the actor.
    ///
    /// Two reasons. They are checked on **every request**, and hopping onto an
    /// actor for a value that cannot change is a cost paid for nothing. And they
    /// genuinely cannot change: the Settings page has no access to them by
    /// design, and `set-password` is a CLI command against a stopped service.
    /// Splitting them out is what lets the rest of the configuration be mutable
    /// without the one part that must not be also becoming so.
    public nonisolated let credentials: Configuration.Server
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
        self.credentials = configuration.server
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

    /// Both are values built from the *current* configuration on every call
    /// rather than cached, because both are cheap to make and the settings under
    /// them can change while the service is up. A cached archivist would go on
    /// bounding an imported character against the rules the service started with.
    public func archivist() -> Archivist {
        Archivist(rules: configuration.game)
    }

    public func backupManager() -> BackupManager {
        BackupManager(dataRoot: dataRoot, settings: configuration.backups.clamped())
    }

    public func draft(for slug: String) -> WorldSmith.Draft? { drafts[slug] }
    public func setDraft(_ draft: WorldSmith.Draft?, for slug: String) { drafts[slug] = draft }

    /// Applies a settings change to the running service, and returns what was
    /// actually stored — which is not necessarily what was asked for.
    ///
    /// The caller needs the difference. Values are clamped on the way in, and a
    /// Settings page that kept displaying the number it sent rather than the one
    /// the service is running on would be lying about the state of the game.
    ///
    /// Cached engines are dropped, because an engine is built with the briefing
    /// budget and snapshot retention it will use for its whole life. Keeping them
    /// would mean a settings change that appears to work, is written to
    /// `config.json`, and does nothing at all until the next restart — which is
    /// the worst of the three possible behaviours.
    @discardableResult
    public func updateSettings(_ incoming: Settings) throws -> Settings {
        var updated = configuration
        updated.timeouts = timeouts.update(incoming.timeouts)
        updated.briefing = incoming.briefing.clamped()
        updated.snapshots = incoming.snapshots.clamped()
        updated.backups = incoming.backups.clamped()

        configuration = updated
        engines.removeAll()

        try updated.save(to: dataRoot.configFile)

        return Settings(
            timeouts: updated.timeouts,
            briefing: updated.briefing,
            snapshots: updated.snapshots,
            backups: updated.backups
        )
    }

    /// The tunable half of the configuration, and only that half.
    ///
    /// The port, the bind address, the data root and the password hash are all
    /// deliberately outside it: the first three cannot change without a restart,
    /// and the fourth must never leave the machine or arrive from a browser.
    public struct Settings: Codable, Sendable {
        public var timeouts: Configuration.Timeouts
        public var briefing: Configuration.Briefing
        public var snapshots: Configuration.Snapshots
        public var backups: Configuration.Backups

        public init(
            timeouts: Configuration.Timeouts,
            briefing: Configuration.Briefing,
            snapshots: Configuration.Snapshots,
            backups: Configuration.Backups
        ) {
            self.timeouts = timeouts
            self.briefing = briefing
            self.snapshots = snapshots
            self.backups = backups
        }
    }

    public var settings: Settings {
        Settings(
            timeouts: timeouts.current,
            briefing: configuration.briefing,
            snapshots: configuration.snapshots,
            backups: configuration.backups
        )
    }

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

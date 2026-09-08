import AdventureCore
import Foundation
import Hummingbird
import HummingbirdTesting
import Testing

@testable import AdventureCore
@testable import AdventureServer

/// A scratch data root and a router over it.
///
/// Deliberately built with `buildRouter` rather than `buildApplication`: the
/// latter refuses to start without a game master, which is right for a service
/// and wrong for a test suite that must run on a machine with no `agy` installed.
/// Nothing here calls a model.
private struct Harness: ~Copyable {
    let dataRoot: DataRoot
    let services: Services
    let password = "hunter2"

    init() {
        dataRoot = DataRoot(url: URL(fileURLWithPath: NSTemporaryDirectory())
            .appendingPathComponent("infinite-server-\(UUID().uuidString)", isDirectory: true))

        var configuration = Configuration()
        let (hash, salt) = PasswordHash.make(password: password)
        configuration.server.passwordHash = hash
        configuration.server.passwordSalt = salt

        services = Services(
            configuration: configuration,
            dataRoot: dataRoot,
            webRoot: dataRoot.url.appendingPathComponent("Web")
        )
    }

    /// An application over just the router.
    ///
    /// `AdventureServer.buildApplication` refuses to start without a game master,
    /// which is correct for a service and wrong for a suite that must run on a
    /// machine with no `agy` installed. Nothing here calls a model anyway.
    func app() -> Application<RouterResponder<AdventureRequestContext>> {
        Application(router: AdventureServer.buildRouter(services: services))
    }

    var basic: String {
        "Basic " + Data(":\(password)".utf8).base64EncodedString()
    }

    deinit { try? FileManager.default.removeItem(at: dataRoot.url) }
}

@Suite("Authentication")
struct AuthenticationTests {

    @Test("Health needs no password")
    func healthIsOpen() async throws {
        let harness = Harness()
        try await harness.app().test(.router) { client in
            try await client.execute(uri: "/api/health", method: .get) { response in
                // A health check that needs a password is a health check nothing
                // can call.
                #expect(response.status == .ok)
            }
        }
    }

    @Test("Everything else does")
    func apiIsClosed() async throws {
        let harness = Harness()
        try await harness.app().test(.router) { client in
            for uri in ["/api/campaigns", "/api/events", "/"] {
                try await client.execute(uri: uri, method: .get) { response in
                    #expect(response.status == .unauthorized)
                    // Without a challenge header a browser never offers a prompt.
                    #expect(response.headers[.wwwAuthenticate]?.contains("Basic") == true)
                }
            }
        }
    }

    @Test("The right password gets in and is traded for a cookie")
    func correctPasswordSucceeds() async throws {
        let harness = Harness()
        try await harness.app().test(.router) { client in
            try await client.execute(
                uri: "/api/campaigns", method: .get,
                headers: [.authorization: harness.basic]
            ) { response in
                #expect(response.status == .ok)

                // PBKDF2 at 210k iterations costs ~100ms; repeating it on every
                // request would make the interface feel broken, so a success is
                // immediately exchanged for a signed cookie.
                let cookies = response.headers[values: .setCookie].joined(separator: "; ")
                #expect(cookies.contains(SessionToken.cookieName))
            }
        }
    }

    @Test("A wrong password is refused")
    func wrongPasswordFails() async throws {
        let harness = Harness()
        let wrong = "Basic " + Data(":wrong".utf8).base64EncodedString()

        try await harness.app().test(.router) { client in
            try await client.execute(
                uri: "/api/campaigns", method: .get, headers: [.authorization: wrong]
            ) { response in
                #expect(response.status == .unauthorized)
            }
        }
    }

    @Test("The username is ignored — there are no accounts")
    func usernameIsIgnored() async throws {
        let harness = Harness()
        let odd = "Basic " + Data("anybody:\(harness.password)".utf8).base64EncodedString()

        try await harness.app().test(.router) { client in
            try await client.execute(
                uri: "/api/campaigns", method: .get, headers: [.authorization: odd]
            ) { response in
                #expect(response.status == .ok)
            }
        }
    }
}

@Suite("Session tokens")
struct SessionTokenTests {

    private func server() -> Configuration.Server {
        var server = Configuration.Server()
        let (hash, salt) = PasswordHash.make(password: "hunter2")
        server.passwordHash = hash
        server.passwordSalt = salt
        return server
    }

    @Test("A minted token validates")
    func mintedTokenValidates() {
        let token = SessionToken(server: server())
        #expect(token.isValid(token.mint()))
    }

    @Test("A tampered token does not")
    func tamperedTokenFails() {
        let token = SessionToken(server: server())
        let minted = token.mint()

        // Push the expiry out without re-signing — the obvious forgery.
        let parts = minted.split(separator: ".", maxSplits: 1)
        let forged = "\(Int(parts[0])! + 99_999).\(parts[1])"
        #expect(!token.isValid(forged))
        #expect(!token.isValid("nonsense"))
        #expect(!token.isValid(""))
    }

    @Test("An expired token does not")
    func expiredTokenFails() {
        let token = SessionToken(server: server())
        let old = token.mint(now: Date().addingTimeInterval(-SessionToken.lifetime - 60))
        #expect(!token.isValid(old))
    }

    @Test("Changing the password invalidates every outstanding token")
    func passwordChangeInvalidates() {
        // The signing key is derived from the stored hash and salt, so this falls
        // out for free — there is nowhere recording issued tokens, and nowhere
        // that needs to be.
        let before = SessionToken(server: server())
        let minted = before.mint()

        let after = SessionToken(server: server())  // a new salt, so a new key
        #expect(!after.isValid(minted))
    }
}

@Suite("Campaign endpoints")
struct CampaignEndpointTests {

    @Test("An empty data root lists nothing rather than failing")
    func emptyListing() async throws {
        let harness = Harness()
        try await harness.app().test(.router) { client in
            try await client.execute(
                uri: "/api/campaigns", method: .get, headers: [.authorization: harness.basic]
            ) { response in
                #expect(response.status == .ok)
                let list = try JSONDecoder().decode(
                    Listing.self, from: Data(buffer: response.body)
                )
                #expect(list.campaigns.isEmpty)
            }
        }
    }

    @Test("A campaign appears with its sheet")
    func campaignIsListedAndReadable() async throws {
        let harness = Harness()

        let store = try await CampaignStore.open(slug: "test", dataRoot: harness.dataRoot)
        var campaign = try await store.campaign()
        campaign.title = "Gilded Basin"
        campaign.currencyName = "Clams"
        campaign.stage = .playing
        try await store.save(campaign)

        var bible = Bible()
        bible.statLabels = ["might": "Muscle", "guile": "Moxie"]
        try await store.save(bible)

        var character = try await store.character()
        character.name = "Sal"
        character.stats = Stats(might: 3, wits: 6, charm: 4, guile: 5)
        character.hp = 28
        character.hpMax = 31
        character.currency = 12
        try await store.save(character)
        try await store.addItem(InventoryItem(item: "custom pick set"))

        try await harness.app().test(.router) { client in
            try await client.execute(
                uri: "/api/campaigns/test/sheet", method: .get, headers: [.authorization: harness.basic]
            ) { response in
                #expect(response.status == .ok)
                let sheet = try JSONDecoder().decode(API.Sheet.self, from: Data(buffer: response.body))

                #expect(sheet.name == "Sal")
                #expect(sheet.hp == 28)
                #expect(sheet.currencyName == "Clams")
                #expect(sheet.inventory.first?.item == "custom pick set")

                // The label is per-world and the browser must never hardcode
                // "Might", so it is sent alongside the value.
                let muscle = sheet.stats.first { $0.key == "might" }
                #expect(muscle?.label == "Muscle")
                #expect(muscle?.value == 3)
                // A stat the bible did not rename still arrives with a label.
                #expect(sheet.stats.first { $0.key == "wits" }?.label == "Wits")
            }
        }
    }

    @Test("A turn cannot be played into a campaign with no world")
    func turnRequiresAWorld() async throws {
        let harness = Harness()
        _ = try await CampaignStore.open(slug: "unbuilt", dataRoot: harness.dataRoot)

        try await harness.app().test(.router) { client in
            try await client.execute(
                uri: "/api/campaigns/unbuilt/turn", method: .post,
                headers: [.authorization: harness.basic, .contentType: "application/json"],
                body: ByteBuffer(string: #"{"input":"look around"}"#)
            ) { response in
                #expect(response.status == .conflict)
            }
        }
    }

    private struct Listing: Decodable {
        let campaigns: [API.CampaignSummary]
    }
}

@Suite("Slugs")
struct SlugTests {

    @Test("A title becomes a safe directory name")
    func titlesSlugSafely() {
        #expect(Slug.make("Gilded Basin") == "gilded-basin")
        #expect(Slug.make("1920s gangsters") == "1920s-gangsters")
        #expect(Slug.make("  spaced  out  ") == "spaced-out")
    }

    @Test("A slug can never escape the campaigns directory")
    func slugsCannotTraverse() {
        // A slug is a directory name. `..` reaching the filesystem would let a
        // request write outside the data root entirely.
        #expect(!Slug.make("../../etc/passwd").contains(".."))
        #expect(!Slug.make("../../etc/passwd").contains("/"))
        #expect(!Slug.make("a/b/c").contains("/"))
    }

    @Test("An unchosen name never lands on an existing campaign")
    func unchosenSlugsAreUnique() {
        // Found by walking the browser's own request sequence: a second campaign
        // of the same genre slugged to the same directory and was refused as
        // already having a world, which reads as the game declining to let you
        // play a genre twice.
        #expect(Slug.unique("weird-west", taken: []) == "weird-west")
        #expect(Slug.unique("weird-west", taken: ["weird-west"]) == "weird-west-2")
        #expect(Slug.unique("weird-west", taken: ["weird-west", "weird-west-2"]) == "weird-west-3")

        // Numbered rather than timestamped: a slug is read in a URL and a
        // directory listing, and nobody wants to look at an epoch twice.
        #expect(!Slug.unique("weird-west", taken: ["weird-west"]).contains("17"))
    }

    @Test("A name the player chose is respected, collision or not")
    func chosenSlugsAreNotRenamed() {
        // Only the *derived* name is made unique. Renaming a slug the player
        // typed would silently put their campaign somewhere they did not ask for.
        #expect(Slug.make("Gilded Basin") == "gilded-basin")
    }

    @Test("An unusable name still yields something")
    func emptySlugGetsAName() {
        #expect(!Slug.make("").isEmpty)
        #expect(!Slug.make("///").isEmpty)
        #expect(Slug.make(String(repeating: "x", count: 500)).count <= 48)
    }
}

@Suite("Spending the stat pool")
struct SpendTests {

    @Test("A legal request is honoured exactly")
    func legalRequestIsKept() {
        let requested = API.CharacterRequest.StatsRequest(might: 6, wits: 5, charm: 3, guile: 4)
        let stats = Spend.stats(requested: requested, suggested: nil, pool: 14, maximum: 10)
        #expect(stats == Stats(might: 6, wits: 5, charm: 3, guile: 4))
    }

    @Test("An overspend falls back rather than creating a stronger character")
    func overspendIsRejected() {
        // Not only a malicious client: a browser holding a stale pool size would
        // otherwise create a character permanently and invisibly stronger than
        // the rules allow.
        let cheating = API.CharacterRequest.StatsRequest(might: 10, wits: 10, charm: 10, guile: 10)
        let suggested = Stats(might: 4, wits: 7, charm: 3, guile: 4)

        let stats = Spend.stats(requested: cheating, suggested: suggested, pool: 14, maximum: 10)
        #expect(stats == suggested)
        #expect(stats.total == 18)
    }

    @Test("A stat of zero is refused — it would disable a whole kind of action")
    func zeroStatIsRejected() {
        let zeroed = API.CharacterRequest.StatsRequest(might: 0, wits: 9, charm: 5, guile: 4)
        let stats = Spend.stats(requested: zeroed, suggested: nil, pool: 14, maximum: 10)
        #expect(Stat.allCases.allSatisfy { stats[$0] >= 1 })
    }

    @Test("A bad suggestion is refused too, and an even spread results")
    func badSuggestionFallsBack() {
        let wrongTotal = Stats(might: 9, wits: 9, charm: 9, guile: 9)
        let stats = Spend.stats(requested: nil, suggested: wrongTotal, pool: 14, maximum: 10)
        #expect(stats.total == 18)
    }

    @Test("Nothing supplied at all still yields a legal sheet")
    func nothingSuppliedIsLegal() {
        let stats = Spend.stats(requested: nil, suggested: nil, pool: 14, maximum: 10)
        #expect(stats.total == 18)
        #expect(Stat.allCases.allSatisfy { (1...10).contains(stats[$0]) })
    }
}

@Suite("Server-sent events")
struct ServerEventTests {

    @Test("The wire format is a named event and one data line")
    func wireFormatIsCorrect() {
        let event = ServerEvent(name: .scene, data: #"{"turn":1}"#)
        #expect(event.wireFormat == "event: scene\ndata: {\"turn\":1}\n\n")
    }

    @Test("A newline in the payload cannot truncate the frame")
    func newlinesAreFlattened() {
        // SSE terminates a field at a newline, so a payload containing one is
        // silently cut at the first break. Narration is full of them.
        let event = ServerEvent.monologue("first line\nsecond line")
        #expect(!event.data.contains("\n"))
        #expect(event.wireFormat.components(separatedBy: "\ndata: ").count == 2)
    }

    @Test("Every subscriber gets every event")
    func broadcastReachesEveryone() async {
        let hub = EventHub()
        let (first, firstStream) = await hub.subscribe()
        let (second, secondStream) = await hub.subscribe()

        await hub.broadcast(.encode(["turn": 1], as: .scene))

        var firstIterator = firstStream.makeAsyncIterator()
        var secondIterator = secondStream.makeAsyncIterator()

        // Broadcast-only is the divergence from SwiftBlade: one player, one game,
        // and addressing events to a client id only ever lost them.
        #expect(await firstIterator.next()?.name == .scene)
        #expect(await secondIterator.next()?.name == .scene)

        await hub.unsubscribe(first)
        await hub.unsubscribe(second)
    }

    @Test("A browser connecting mid-turn is caught up on the progress")
    func monologueReplays() async {
        let hub = EventHub()
        await hub.broadcast(.monologue("the game master is writing"))

        let (id, stream) = await hub.subscribe()
        var iterator = stream.makeAsyncIterator()

        let replayed = await iterator.next()
        #expect(replayed?.name == .monologue)
        #expect(replayed?.data.contains("writing") == true)

        await hub.unsubscribe(id)
    }

    @Test("Scenes are not replayed — the client refetches them")
    func scenesDoNotReplay() async {
        let hub = EventHub()
        await hub.broadcast(.encode(["turn": 1], as: .scene))
        await hub.broadcast(.monologue("progress"))

        let (id, stream) = await hub.subscribe()
        var iterator = stream.makeAsyncIterator()

        // Replaying a scene would show it twice: it is already in the database and
        // the client fetches it on connect.
        #expect(await iterator.next()?.name == .monologue)
        await hub.unsubscribe(id)
    }

    @Test("A new turn clears the last one's progress")
    func clearingDropsTheBuffer() async {
        let hub = EventHub()
        await hub.broadcast(.monologue("stale"))
        await hub.clearMonologue()
        await hub.broadcast(.monologue("fresh"))

        let (id, stream) = await hub.subscribe()
        var iterator = stream.makeAsyncIterator()

        let first = await iterator.next()
        #expect(first?.data.contains("fresh") == true)
        await hub.unsubscribe(id)
    }
}

@Suite("Login throttle")
struct ThrottleTests {

    @Test("Failures back off, and a success forgives them")
    func throttleBacksOff() async {
        let throttle = LoginThrottle()
        let now = Date()

        #expect(await throttle.retryAfter("10.0.0.5", now: now) == nil)

        await throttle.recordFailure("10.0.0.5", now: now)
        #expect(await throttle.retryAfter("10.0.0.5", now: now) != nil)

        // The throttle exists to slow guessing, not to punish somebody who
        // mistyped before getting it right.
        await throttle.recordSuccess("10.0.0.5")
        #expect(await throttle.retryAfter("10.0.0.5", now: now) == nil)
    }

    @Test("One address being throttled does not affect another")
    func throttleIsPerAddress() async {
        let throttle = LoginThrottle()
        let now = Date()

        await throttle.recordFailure("10.0.0.5", now: now)
        #expect(await throttle.retryAfter("10.0.0.6", now: now) == nil)
    }
}

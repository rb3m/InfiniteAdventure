import AdventureCore
import Foundation

/// The CLI harness.
///
/// Phase 2 makes `infinite play` a complete game in the terminal, before a line
/// of HTTP is written. That order is deliberate: the turn loop is the part most
/// likely to be subtly wrong, and it can be exercised against a hand-written
/// campaign fixture in minutes. See PRD.md §10.

let arguments = Arguments(CommandLine.arguments)
let dataRoot = DataRoot(path: arguments.dataRootPath ?? DataRoot.defaultURL.path)

switch arguments.command {
case "doctor", nil:
    await Doctor(dataRoot: dataRoot).run()

case "create", "new":
    let slug = arguments.positional.first ?? "campaign-\(Int(Date().timeIntervalSince1970))"
    try await Create.run(slug: slug, dataRoot: dataRoot, verbose: arguments.verbose)

case "seed":
    let slug = arguments.positional.first ?? "ravensmoor"
    _ = try await Fixture.build(slug: slug, dataRoot: dataRoot)
    print("Seeded campaign '\(slug)'. Play it with: infinite play \(slug)")

case "play":
    guard let slug = arguments.positional.first else {
        print("Usage: infinite play <campaign>")
        exit(2)
    }
    try await Play.start(slug: slug, dataRoot: dataRoot, verbose: arguments.verbose)

case "serve":
    try await Serve.run(dataRoot: dataRoot, webRoot: arguments.webRoot, port: arguments.port)

case "set-password":
    try Serve.setPassword(dataRoot: dataRoot)

case "campaigns":
    let ids = dataRoot.campaignIDs()
    if ids.isEmpty {
        print("No campaigns yet.")
    } else {
        // Opens each campaign to read its row, which also migrates it. That is a
        // side effect worth having: `campaigns` is the cheapest command that
        // touches every database, so it is the cheapest place to find out that a
        // migration fails — and finding out here costs a listing rather than a
        // turn. A campaign that cannot be opened is *said* rather than skipped.
        // `AdventureCore` has a `padded`, and it is internal to it. Widening a
        // helper so a listing can use it would be the tail wagging the dog.
        func column(_ text: String, _ width: Int) -> String {
            text.count >= width ? text + " " : text.padding(toLength: width, withPad: " ", startingAt: 0)
        }

        for id in ids {
            do {
                let campaign = try await CampaignStore.open(slug: id, dataRoot: dataRoot).campaign()
                let level = campaign.mode.teachesLanguage ? campaign.jlptLevel.label : ""
                print(column(id, 20) + column(campaign.mode.rawValue, 10) + column(level, 6)
                    + "turn \(campaign.turn), \(campaign.stage.rawValue)")
            } catch {
                print(column(id, 20) + "! could not be opened: \(error)")
            }
        }
    }

// The service takes one on a schedule; this is for taking one *now*, which is
// what somebody wants immediately before doing something they are unsure about.
case "backup":
    let configuration = (try? Configuration.load(from: dataRoot.configFile)) ?? Configuration()
    try dataRoot.createDirectories()

    let manager = BackupManager(dataRoot: dataRoot, settings: configuration.backups.clamped())
    let result = try manager.run()

    print("Backed up \(result.campaigns.count) campaign(s) into \(result.directory.lastPathComponent)"
        + " (\(result.bytes / 1024) KB).")
    if result.removed > 0 { print("Removed \(result.removed) older backup(s).") }
    for failure in result.failures { print("  ! \(failure)") }

case "backups":
    let configuration = (try? Configuration.load(from: dataRoot.configFile)) ?? Configuration()
    let entries = BackupManager(dataRoot: dataRoot, settings: configuration.backups).list()

    if entries.isEmpty {
        print("No backups yet.")
    } else {
        for entry in entries {
            print("\(entry.name)  \(entry.campaigns) campaign(s)  \(entry.bytes / 1024) KB")
        }
    }

case "version":
    print("Infinite Adventure — Phase 7")

default:
    FileHandle.standardError.write(Data("Unknown command: \(arguments.command ?? "")\n".utf8))
    print(Arguments.usage)
    exit(2)
}

/// Minimal argv parsing. Every command takes `--data-root <dir>`, which is the
/// safe way to try something against a throwaway copy rather than live campaigns.
struct Arguments {
    let command: String?
    let dataRootPath: String?
    let positional: [String]
    /// Shows the game master's live monologue, the briefing size and the turn
    /// timing. The three things worth knowing when a turn goes wrong.
    let verbose: Bool
    let port: Int?
    let webRoot: String?

    static let usage = """
    Usage: infinite <command> [--data-root <dir>] [--verbose]
                              [--port <n>] [--web-root <dir>]

      doctor              Check the agy binary, the data root, and what exists
      create [<campaign>] Build a world and a character, then open the scene
      seed [<campaign>]   Build the hand-written fixture campaign instead
      play <campaign>     Play, in the terminal
      campaigns           List what is on disk
      backup              Take a backup of every campaign now
      backups             List the backups taken so far
      set-password        Set the one password the service needs
      serve               Start the HTTP service on the LAN
      version             Print the build phase

    While playing: `sheet`, `bag`, `log`, `quit`.
    """

    init(_ argv: [String]) {
        var rest = Array(argv.dropFirst())
        var root: String?
        var words: [String] = []
        var wantsVerbose = false
        var chosenPort: Int?
        var web: String?

        while !rest.isEmpty {
            let token = rest.removeFirst()
            switch token {
            case "--data-root" where !rest.isEmpty:
                root = rest.removeFirst()
            case "--verbose", "-v":
                wantsVerbose = true
            case "--port" where !rest.isEmpty:
                chosenPort = Int(rest.removeFirst())
            case "--web-root" where !rest.isEmpty:
                web = rest.removeFirst()
            default:
                words.append(token)
            }
        }

        command = words.first
        positional = Array(words.dropFirst())
        dataRootPath = root
        verbose = wantsVerbose
        port = chosenPort
        webRoot = web
    }
}

/// Startup honesty: what is installed, what is configured, what is on disk.
///
/// Worth its own command because the failure most likely to greet a first boot on
/// the server is a binary that cannot be found — launchd hands a process a minimal
/// PATH containing neither `/opt/homebrew/bin` nor `~/.local/bin`.
struct Doctor {
    let dataRoot: DataRoot

    func run() async {
        print("Infinite Adventure — doctor\n")

        let configuration = (try? Configuration.load(from: dataRoot.configFile)) ?? Configuration()

        // A data root that does not exist yet is a first run, not a fault. Only
        // one that cannot be created is worth a cross — everything else here
        // reports real problems, and a checklist that cries wolf on line one
        // teaches people to skim the rest.
        let root = exists(dataRoot.url)
            ? dataRoot.url.path
            : "\(dataRoot.url.path)  (will be created on first use)"
        report("data root", root, ok: true)
        report("config.json", exists(dataRoot.configFile) ? "present" : "absent (defaults in use)", ok: true)

        let hasPassword = !configuration.server.passwordHash.isEmpty
        report(
            "password",
            hasPassword ? "set" : "NOT SET — run `infinite set-password` before `serve`",
            ok: hasPassword
        )

        // The one check that catches the launchd PATH problem before it becomes a
        // mysteriously silent game master.
        let resolver = BinaryResolver(configured: ["agy": configuration.binaries.agy])
        let narrator = Narrator.build(configuration: configuration, resolver: resolver)
        report("game master", narrator.path ?? "NOT FOUND — install agy or set binaries.agy", ok: narrator.isAvailable)

        let timeouts = configuration.timeouts.clamped()
        report("deadlines", "ceiling \(timeouts.agy)s · idle \(timeouts.idle)s", ok: true)
        report("port", "\(configuration.server.port)", ok: true)

        let campaigns = dataRoot.campaignIDs()
        report("campaigns", campaigns.isEmpty ? "none yet" : campaigns.joined(separator: ", "), ok: true)

        if !narrator.isAvailable {
            print("""

                The game master is unreachable. Nothing else will work until that is fixed.
                Under launchd the PATH contains neither /opt/homebrew/bin nor ~/.local/bin,
                which is the usual cause — set `binaries.agy` in config.json to an absolute path.
                """)
        }
    }

    private func exists(_ url: URL) -> Bool {
        FileManager.default.fileExists(atPath: url.path)
    }

    private func report(_ label: String, _ value: String, ok: Bool) {
        print("  \(ok ? "✓" : "✗")  \(label.padding(toLength: 14, withPad: " ", startingAt: 0)) \(value)")
    }
}

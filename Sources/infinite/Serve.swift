import AdventureCore
import AdventureServer
import Foundation
import Hummingbird
import Logging

/// Starting the service, and setting the one password that guards it.
enum Serve {

    static func run(dataRoot: DataRoot, webRoot: String?, port: Int?) async throws {
        var configuration = (try? Configuration.load(from: dataRoot.configFile)) ?? Configuration()
        if let port { configuration.server.port = port }
        try dataRoot.createDirectories()

        let root = webRoot.map { URL(fileURLWithPath: ($0 as NSString).expandingTildeInPath) }
            ?? defaultWebRoot()

        var logger = Logger(label: "infinite")
        logger.logLevel = .info

        let services = Services(configuration: configuration, dataRoot: dataRoot, webRoot: root)

        do {
            let application = try await AdventureServer.buildApplication(services: services, logger: logger)

            logger.info("Infinite Adventure listening", metadata: [
                "port": .string("\(configuration.server.port)"),
                "dataRoot": .string(dataRoot.url.path),
                "webRoot": .string(root.path),
                "campaigns": .string("\(dataRoot.campaignIDs().count)"),
            ])

            // The scheduler runs beside the server rather than inside it, and
            // in a group rather than detached, so that whichever stops first
            // takes the other with it. A backup half-written by a process on its
            // way out looks exactly like a good one.
            let scheduler = BackupScheduler(
                dataRoot: dataRoot,
                settings: configuration.backups,
                logger: logger
            )

            try await withThrowingTaskGroup(of: Void.self) { group in
                group.addTask { try await application.runService() }
                group.addTask { try await scheduler.run() }

                try await group.next()
                group.cancelAll()
            }
        } catch let error as AdventureServer.StartupError {
            // Printed rather than logged: these two are instructions for a human
            // who is standing at the terminal, and a log line formats them into
            // one unreadable field.
            FileHandle.standardError.write(Data("\n\(error.description)\n\n".utf8))
            exit(1)
        }
    }

    /// `Web/` beside the binary, then beside the package. The second is what makes
    /// `swift run infinite serve` work from a checkout without any flags.
    private static func defaultWebRoot() -> URL {
        let binary = URL(fileURLWithPath: CommandLine.arguments[0])
            .deletingLastPathComponent()

        let candidates = [
            binary.appendingPathComponent("Web"),
            binary.deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("Web"),
            URL(fileURLWithPath: FileManager.default.currentDirectoryPath).appendingPathComponent("Web"),
        ]

        return candidates.first { FileManager.default.fileExists(atPath: $0.path) } ?? candidates[0]
    }

    /// Sets the one password.
    ///
    /// Read without echo, and asked for twice. The service will not start without
    /// one — it drives a CLI agent with skip-permissions against the filesystem,
    /// so listening on the LAN unauthenticated is not a trade worth offering, even
    /// for a game.
    static func setPassword(dataRoot: DataRoot) throws {
        var configuration = (try? Configuration.load(from: dataRoot.configFile)) ?? Configuration()

        guard let first = prompt("Password: "), !first.isEmpty else {
            print("Nothing entered; password unchanged.")
            return
        }
        guard let second = prompt("Again: "), first == second else {
            print("They did not match; password unchanged.")
            return
        }

        let (hash, salt) = PasswordHash.make(password: first)
        configuration.server.passwordHash = hash
        configuration.server.passwordSalt = salt

        try dataRoot.createDirectories()
        try configuration.save(to: dataRoot.configFile)

        // Every outstanding session cookie is signed with a key derived from the
        // hash and the salt, so changing the password silently invalidates them
        // all. Worth saying, because otherwise it looks like a bug on the phone.
        print("Password set. Any browser already signed in will be asked again.")
    }

    private static func prompt(_ label: String) -> String? {
        FileHandle.standardError.write(Data(label.utf8))
        guard let raw = readpassphrase() else { return nil }
        FileHandle.standardError.write(Data("\n".utf8))
        return raw
    }

    /// Reads a line with echo turned off.
    ///
    /// `getpass` is the obvious call and is deprecated with a hard 128-byte
    /// limit; turning off `ECHO` directly has neither problem. The original
    /// terminal settings are restored on every path out, including the one where
    /// the user presses ctrl-D, or the shell is left with echo off.
    private static func readpassphrase() -> String? {
        var original = termios()
        let isTerminal = tcgetattr(STDIN_FILENO, &original) == 0

        if isTerminal {
            var quiet = original
            quiet.c_lflag &= ~tcflag_t(ECHO)
            tcsetattr(STDIN_FILENO, TCSAFLUSH, &quiet)
        }

        defer {
            if isTerminal {
                var restore = original
                tcsetattr(STDIN_FILENO, TCSAFLUSH, &restore)
            }
        }

        return readLine(strippingNewline: true)
    }
}

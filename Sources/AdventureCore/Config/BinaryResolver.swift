import Foundation

/// Finds the CLI agent binaries.
///
/// This is not incidental plumbing — it is the failure most likely to greet the
/// first boot on the server. launchd hands a process a minimal `PATH` containing
/// neither `/opt/homebrew/bin` nor `~/.local/bin`, which is where all three CLIs
/// actually live. Resolution order is therefore: configured absolute path first,
/// then `PATH`, then the well-known install locations launchd omits.
///
/// See PRD.md §9 and the first row of the risk table in §12.
public struct BinaryResolver: Sendable {

    /// Locations Homebrew and the CLI installers use that a launchd `PATH` will
    /// not contain.
    public static let fallbackDirectories: [String] = [
        "/opt/homebrew/bin",
        "/usr/local/bin",
        "\(NSHomeDirectory())/.local/bin",
        "\(NSHomeDirectory())/.bun/bin",
        "/usr/bin",
        "/bin",
    ]

    private let configured: [String: String]
    private let searchPath: [String]

    public init(configured: [String: String] = [:], searchPath: [String]? = nil) {
        self.configured = configured
        self.searchPath = searchPath ?? BinaryResolver.environmentPath()
    }

    private static func environmentPath() -> [String] {
        let raw = ProcessInfo.processInfo.environment["PATH"] ?? ""
        return raw.split(separator: ":").map(String.init)
    }

    /// Absolute path to `name`, or nil when it is not installed.
    public func resolve(_ name: String) -> String? {
        if let explicit = configured[name], !explicit.isEmpty {
            let expanded = (explicit as NSString).expandingTildeInPath
            return isExecutable(expanded) ? expanded : nil
        }

        for directory in searchPath + BinaryResolver.fallbackDirectories {
            let candidate = (directory as NSString).appendingPathComponent(name)
            if isExecutable(candidate) { return candidate }
        }

        return nil
    }

    private func isExecutable(_ path: String) -> Bool {
        var isDirectory: ObjCBool = false
        guard FileManager.default.fileExists(atPath: path, isDirectory: &isDirectory) else { return false }
        return !isDirectory.boolValue && FileManager.default.isExecutableFile(atPath: path)
    }

    /// The environment handed to child processes.
    ///
    /// The CLI agents shell out themselves — to `node`, to `git`, to whatever a
    /// tool call needs — so it is not enough for *us* to find them by absolute
    /// path. Their own `PATH` has to be usable too, or tools fail in ways that
    /// look like model errors.
    public func childEnvironment() -> [String: String] {
        var environment = ProcessInfo.processInfo.environment
        let existing = (environment["PATH"] ?? "").split(separator: ":").map(String.init)

        var ordered: [String] = []
        for directory in existing + BinaryResolver.fallbackDirectories where !ordered.contains(directory) {
            ordered.append(directory)
        }

        environment["PATH"] = ordered.joined(separator: ":")
        return environment
    }
}

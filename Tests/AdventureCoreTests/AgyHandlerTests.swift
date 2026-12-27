import Foundation
import Testing
@testable import AdventureCore

@Suite("How agy is called")
struct AgyHandlerTests {
    private func command() -> [String] {
        let context = BackendContext(executable: "agy", timeout: .seconds(240), environment: [:])
        return AgyHandler(context: context).buildCommand(TurnRequest(prompt: "SYSTEM PROMPT: tell the turn"))
    }

    private func value(after flag: String, in command: [String]) -> String? {
        command.firstIndex(of: flag).map { command[$0 + 1] }
    }

    @Test("It is sandboxed, in auto mode, and never told to skip permissions")
    func sandboxed() {
        let command = command()
        #expect(command.contains("--sandbox"))
        #expect(value(after: "--mode", in: command) == "auto")
        #expect(!command.contains { $0.contains("skip-permissions") })
    }

    @Test("Every tool that has a permission is refused, so none can stop to ask")
    func refusesTools() throws {
        struct Settings: Decodable {
            struct Permissions: Decodable { let deny: [String] }
            let allowNonWorkspaceAccess: Bool
            let permissions: Permissions
        }
        let json = try #require(value(after: "--settings", in: command()))
        let settings = try JSONDecoder().decode(Settings.self, from: Data(json.utf8))
        #expect(!settings.allowNonWorkspaceAccess)
        for tool in ["command", "write_file", "read_file", "read_url", "execute_url", "download_url", "mcp"] {
            #expect(settings.permissions.deny.contains("\(tool)(*)"))
        }
    }
}

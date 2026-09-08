import AdventureCore
import Foundation
import Hummingbird
import Logging

public enum AdventureServer {

    public static let version = "0.4.0"

    public enum StartupError: Error, CustomStringConvertible {
        case noPassword
        case noNarrator

        public var description: String {
            switch self {
            case .noPassword:
                """
                No password is set. Run `infinite set-password` first.

                The service is refusing to start rather than listening without \
                authentication: it drives a CLI agent with skip-permissions \
                against your filesystem.
                """
            case .noNarrator:
                """
                The `agy` binary was not found, so there is no game master.

                Run `infinite doctor` to see where it was looked for. Under launchd \
                the PATH contains neither /opt/homebrew/bin nor ~/.local/bin, which \
                is the usual cause — set `binaries.agy` in config.json to an \
                absolute path.
                """
            }
        }
    }

    /// Everything except health sits behind authentication, static assets
    /// included: an unauthenticated SPA shell is just a login form for a service
    /// that has no accounts.
    public static func buildRouter(services: Services) -> Router<AdventureRequestContext> {
        let router = Router(context: AdventureRequestContext.self)

        // Liveness only, and deliberately outside the auth middleware — a health
        // check that needs a password is a health check nothing can call.
        router.get("/api/health") { _, _ in API.Health() }

        let authenticated = router.group()
        authenticated.add(middleware: AuthenticationMiddleware(services: services))

        addCampaignRoutes(to: authenticated, services: services)
        addPlayRoutes(to: authenticated, services: services)
        addCreationRoutes(to: authenticated, services: services)
        addSettingsRoutes(to: authenticated, services: services)
        addStaticRoutes(to: authenticated, services: services)

        return router
    }

    public static func buildApplication(
        services: Services,
        logger: Logger? = nil
    ) async throws -> some ApplicationProtocol {
        let configuration = await services.configuration

        guard !configuration.server.passwordHash.isEmpty else {
            throw StartupError.noPassword
        }

        // Refusing to start beats starting and failing every turn: a service that
        // answers on the LAN but cannot narrate looks like a game that is broken,
        // rather than an install that is not finished.
        guard await services.narrator.isAvailable else {
            throw StartupError.noNarrator
        }

        return Application(
            router: buildRouter(services: services),
            configuration: .init(
                address: .hostname(
                    configuration.server.bindAddress,
                    port: configuration.server.port
                ),
                serverName: "InfiniteAdventure/\(version)"
            ),
            logger: logger
        )
    }
}

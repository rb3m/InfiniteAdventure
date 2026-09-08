import Foundation
import Hummingbird
import AdventureCore

/// HTTP Basic on the way in, a signed cookie thereafter, and a per-IP throttle
/// around both.
///
/// Basic auth over plain HTTP sends the password base64-encoded, not encrypted.
/// On a single-user LAN that is the accepted trade — which is exactly why **6868
/// must never be port-forwarded**: the service drives a CLI agent with
/// skip-permissions against the filesystem.
public struct AuthenticationMiddleware: RouterMiddleware {
    public typealias Context = AdventureRequestContext

    /// Identifies the browser, so a turn's progress reaches the tab that asked
    /// for it. Separate from the auth cookie on purpose: signing out or a
    /// password change must not change which stream a tab is listening on.
    public static let clientCookieName = "ia_client"

    private let services: Services

    public init(services: Services) {
        self.services = services
    }

    public func handle(
        _ request: Request,
        context: Context,
        next: (Request, Context) async throws -> Response
    ) async throws -> Response {
        var context = context

        if let seconds = await services.throttle.retryAfter(context.remoteAddress) {
            return Response(
                status: .tooManyRequests,
                headers: [.retryAfter: String(Int(seconds))]
            )
        }

        let cookies = request.cookies
        var issueSessionCookie = false

        if let token = cookies[SessionToken.cookieName]?.value, services.token.isValid(token) {
            // Already signed in.
        } else if let password = Self.basicPassword(request) {
            guard PasswordHash.verify(
                password: password,
                hash: services.configuration.server.passwordHash,
                salt: services.configuration.server.passwordSalt
            ) else {
                await services.throttle.recordFailure(context.remoteAddress)
                return Self.challenge()
            }

            await services.throttle.recordSuccess(context.remoteAddress)
            issueSessionCookie = true
        } else {
            return Self.challenge()
        }

        let clientID = cookies[Self.clientCookieName]?.value ?? UUID().uuidString
        context.clientID = clientID

        var response = try await next(request, context)

        if issueSessionCookie {
            response.setCookie(Cookie(
                name: SessionToken.cookieName,
                value: services.token.mint(),
                maxAge: Int(SessionToken.lifetime),
                path: "/",
                httpOnly: true,
                sameSite: .lax
            ))
        }

        if cookies[Self.clientCookieName] == nil {
            response.setCookie(Cookie(
                name: Self.clientCookieName,
                value: clientID,
                maxAge: Int(SessionToken.lifetime),
                path: "/",
                httpOnly: true,
                sameSite: .lax
            ))
        }

        return response
    }

    /// The username is ignored: there is one password and no accounts. Accepting
    /// any username means `curl -u :secret` and a browser prompt both work.
    static func basicPassword(_ request: Request) -> String? {
        guard let header = request.headers[.authorization],
              header.hasPrefix("Basic "),
              let decoded = Data(base64Encoded: String(header.dropFirst("Basic ".count))),
              let pair = String(data: decoded, encoding: .utf8),
              let separator = pair.firstIndex(of: ":")
        else { return nil }

        return String(pair[pair.index(after: separator)...])
    }

    static func challenge() -> Response {
        Response(
            status: .unauthorized,
            headers: [.wwwAuthenticate: #"Basic realm="Infinite Adventure", charset="UTF-8""#]
        )
    }
}

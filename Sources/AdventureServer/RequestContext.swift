import Hummingbird
import Logging
import NIOCore

/// Per-request state: which browser is asking, and from where.
///
/// `remoteAddress` is captured at construction because the channel is no longer
/// reachable once a middleware has the request, and the login throttle is keyed
/// on it. `clientID` is filled in by `AuthenticationMiddleware` and is empty
/// before it has run.
public struct AdventureRequestContext: RequestContext {
    public var coreContext: CoreRequestContextStorage
    public var clientID: String = ""
    public let remoteAddress: String

    public init(source: Source) {
        coreContext = .init(source: source)
        remoteAddress = source.channel.remoteAddress?.ipAddress ?? "unknown"
    }
}

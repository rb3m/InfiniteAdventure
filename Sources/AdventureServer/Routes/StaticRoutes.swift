import Foundation
import Hummingbird
import AdventureCore

/// The SPA shell and its assets.
///
/// Files stream from disk through NIO's thread pool rather than being read into a
/// `Data` and handed over, so the service's resident size does not move when
/// somebody loads a page.
func addStaticRoutes(to router: some RouterMethods<AdventureRequestContext>, services: Services) {
    let fileIO = FileIO()

    router.get("/") { request, context in
        let index = services.webRoot.appendingPathComponent("index.html")

        guard FileManager.default.fileExists(atPath: index.path) else {
            // A missing `Web/` is a deploy that did not finish, not a missing
            // feature — say so plainly rather than returning a 404, which reads
            // like the service itself is broken.
            return Response(
                status: .ok,
                headers: [.contentType: "text/html; charset=utf-8"],
                body: ResponseBody(byteBuffer: .init(string: Self_placeholder))
            )
        }

        return try await file(at: index, request: request, context: context, fileIO: fileIO)
    }

    router.get("/assets/**") { request, context in
        let path = context.parameters.getCatchAll().joined(separator: "/")
        guard let url = safeURL(path, under: services.webRoot.appendingPathComponent("assets")) else {
            throw HTTPError(.notFound)
        }
        return try await file(at: url, request: request, context: context, fileIO: fileIO, caching: .revalidate)
    }

}

/// Resolves a request path inside a directory, or `nil` if it escapes.
///
/// The check is on the *resolved* path, not the raw one: `%2e%2e` and a symlink
/// both get past a string comparison against "..".
func safeURL(_ relativePath: String, under root: URL) -> URL? {
    guard !relativePath.isEmpty else { return nil }

    let base = root.standardizedFileURL.resolvingSymlinksInPath()
    let candidate = base.appendingPathComponent(relativePath).standardizedFileURL.resolvingSymlinksInPath()

    guard candidate.path.hasPrefix(base.path + "/") else { return nil }
    return candidate
}

/// How long a served file may be reused.
///
/// The split matters more than it looks. `app.js` and `app.css` keep the *same*
/// URL across deploys, so caching them hands every browser a stale copy of the
/// interface — in SwiftBlade this was found by a fix that simply never arrived.
/// They revalidate instead; only content-addressed files may be cached forever.
private enum Caching: String {
    case noStore = "no-store"
    case revalidate = "no-cache"
    /// For content-addressed files only. Nothing uses it yet; kept because the
    /// day something does, the reasoning above is what matters.
    case immutable = "public, max-age=31536000, immutable"
}

private func file(
    at url: URL,
    request: Request,
    context: AdventureRequestContext,
    fileIO: FileIO,
    caching: Caching = .revalidate
) async throws -> Response {
    guard FileManager.default.fileExists(atPath: url.path) else { throw HTTPError(.notFound) }

    let body = try await fileIO.loadFile(path: url.path, context: context)
    // `MediaType(from:)` parses a Content-Type *header*; the extension lookup is
    // a different call, and getting it wrong silently serves every avatar as an
    // octet-stream.
    let mediaType = MediaType.getMediaType(forExtension: url.pathExtension) ?? .applicationBinary

    return Response(
        status: .ok,
        headers: [
            .contentType: mediaType.description,
            .cacheControl: (url.pathExtension == "html" ? Caching.noStore : caching).rawValue,
        ],
        body: body
    )
}

private let Self_placeholder = """
<!doctype html><meta charset="utf-8"><title>Infinite Adventure</title>
<style>body{font:16px/1.5 -apple-system,system-ui,sans-serif;max-width:34rem;margin:12vh auto;padding:0 1.5rem}
code{background:#8881;padding:.1em .35em;border-radius:.25em}</style>
<h1>Infinite Adventure</h1>
<p>The server is running, but its web interface is not here yet.</p>
<p><code>Web/</code> was not found next to the binary. Phase 5 builds it; until
then point <code>--web-root</code> at it, or play through the API.</p>
<p>The API is unaffected — try <code>GET /api/campaigns</code>, or
<code>GET /api/events</code> for the event stream.</p>
"""

import AdventureCore
import Foundation
import Hummingbird

/// Playing a turn, and the event stream that narrates it.
func addPlayRoutes(to router: some RouterMethods<AdventureRequestContext>, services: Services) {

    router.post("/api/campaigns/:slug/turn") { request, context -> API.TurnResult in
        let slug = try context.parameters.require("slug")
        let body = try await request.decode(as: API.PlayRequest.self, context: context)
        let store = try await services.store(for: slug)
        let campaign = try await store.campaign()

        guard campaign.stage == .playing || campaign.stage == .opening else {
            throw HTTPError(.conflict, message: "This campaign has no world yet. Finish creating it first.")
        }

        let engine = try await services.engine(for: slug)
        let events = await services.events

        await events.clearMonologue()
        await events.broadcast(.busy(true))

        // Written out rather than deferred. A `defer` here could only spawn a
        // detached task, which may land after the response — and on the failure
        // path it would leave every other tab showing a spinner with nothing to
        // explain it, since the error only ever reaches the browser that posted.
        let outcome: TurnEngine.Outcome
        do {
            outcome = try await engine.play(body.input) { message in
                await events.broadcast(.monologue(message))
            }
        } catch {
            await events.broadcast(.problem("The turn failed: \(error)"))
            await events.broadcast(.busy(false))
            throw error
        }

        await events.broadcast(.busy(false))

        let bible = try await store.bible()
        let scene = Present.scene(
            turn: outcome.turn,
            applied: outcome.applied,
            bible: bible,
            briefingTokens: outcome.briefingTokens
        )
        let sheet = try await Routes.sheet(store: store)

        await events.broadcast(.encode(scene, as: .scene))
        await events.broadcast(.encode(sheet, as: .sheet))

        return API.TurnResult(scene: scene, sheet: sheet)
    }

    /// The event stream.
    ///
    /// Kept open for the life of the tab. The response body is written as the
    /// stream yields, so a turn's progress lines reach the browser while the CLI
    /// is still running rather than all at once when it finishes.
    router.get("/api/events") { _, _ -> Response in
        let events = await services.events
        let (id, stream) = await events.subscribe()

        return Response(
            status: .ok,
            headers: [
                .contentType: "text/event-stream",
                .cacheControl: "no-cache",
                // Without this an intermediary may buffer the whole stream and
                // deliver it when the connection closes, which for an event
                // stream means never.
                .init("X-Accel-Buffering")!: "no",
            ],
            body: ResponseBody { writer in
                defer { Task { await events.unsubscribe(id) } }

                // An immediate frame so the browser's `onopen` fires now rather
                // than whenever the first real event happens to arrive.
                try await writer.write(ByteBuffer(string: ServerEvent.ping.wireFormat))

                for await event in stream {
                    try await writer.write(ByteBuffer(string: event.wireFormat))
                }

                try await writer.finish(nil)
            }
        )
    }
}

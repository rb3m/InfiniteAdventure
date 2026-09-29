import AdventureCore
import Foundation
import Hummingbird

/// Playing a turn, and the event stream that narrates it.
func addPlayRoutes(to router: some RouterMethods<AdventureRequestContext>, services: Services) {

    /// Play, or ask.
    ///
    /// One route rather than two, because whether the story advances is decided
    /// by `Aside.question` and must be decided in exactly one place. A second
    /// endpoint would be a way to play a turn that begins "Game Master," — and,
    /// worse, a way for a client to insist that a question was a move.
    router.post("/api/campaigns/:slug/turn") { request, context -> API.TurnOutcome in
        let slug = try context.parameters.require("slug")
        let body = try await request.decode(as: API.PlayRequest.self, context: context)
        let store = try await services.store(for: slug)
        let campaign = try await store.campaign()

        guard campaign.stage == .playing || campaign.stage == .opening else {
            throw HTTPError(.conflict, message: "This campaign has no world yet. Finish creating it first.")
        }

        let engine = try await services.engine(for: slug)
        let events = await services.events

        // A question before the scene has ever been opened has nothing to be
        // asked about, and answering it would brief the game master on a world
        // the player has not yet seen a word of.
        if let addressed = Aside.addressed(in: body.input) {
            guard campaign.turn > 0 else {
                throw HTTPError(.conflict, message: "The story has not started yet. Say what you do first.")
            }
            // The sensei has nothing to say in a campaign that is not being played
            // in a language. Falling back to the game master is right rather than
            // refusing: "先生、" in an English campaign is somebody addressing a
            // character, and the referee is who answers about characters.
            let kind = campaign.mode.teachesLanguage ? addressed.kind : .world
            return try await answer(addressed.question, kind: kind, engine: engine, events: events)
        }

        // Refused rather than played, and refused *here* — one place, on the server,
        // exactly as the aside rule is. Whether a line advances the story is
        // mechanical, and this codebase does not let the model decide those.
        //
        // It is not an error: the player has done nothing wrong, they have written
        // the wrong language, and the reply tells them the way through. A 4xx would
        // put it in the browser's failure path beside "the turn failed", which is
        // where the things that are nobody's fault go.
        if campaign.mode.teachesLanguage, JapaneseInput.refuses(body.input) {
            return API.TurnOutcome.refused(
                API.RefusalView(input: body.input, message: JapaneseInput.refusal)
            )
        }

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

        return API.TurnOutcome.played(scene: scene, sheet: sheet)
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

/// Answers a question out of character, and tells every tab about it.
///
/// Broken out of the route because the failure handling is the same shape as a
/// turn's and would otherwise sit as a second `do`/`catch` in the middle of one,
/// obscuring which of the two paths a reader was following.
///
/// Note what is *not* broadcast here: no `sheet`. Nothing on it changed, and
/// pushing an identical one would make every open tab pulse its values as though
/// something had.
private func answer(
    _ question: String,
    kind: Aside.Kind,
    engine: TurnEngine,
    events: EventHub
) async throws -> API.TurnOutcome {
    await events.clearMonologue()
    await events.broadcast(.busy(true))

    let aside: Aside
    do {
        aside = try await engine.ask(question, kind: kind) { message in
            await events.broadcast(.monologue(message))
        }
    } catch {
        await events.broadcast(.problem("The question could not be answered: \(error)"))
        await events.broadcast(.busy(false))
        throw error
    }

    await events.broadcast(.busy(false))

    let view = Present.aside(aside)
    await events.broadcast(.encode(view, as: .aside))
    return API.TurnOutcome.answered(view)
}

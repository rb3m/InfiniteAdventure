import AdventureCore
import Foundation
import Hummingbird

/// The Settings page, backups, and taking a campaign in or out. `PRD.md` §8.2.
func addSettingsRoutes(to router: some RouterMethods<AdventureRequestContext>, services: Services) {

    // MARK: - Settings

    router.get("/api/settings") { _, _ -> API.SettingsView in
        Present.settings(await services.settings)
    }

    /// Applies a change and answers with what was **stored**, not what was sent.
    ///
    /// The difference matters: values are clamped on the way in, and a page that
    /// went on displaying the number it submitted rather than the one the service
    /// is running on would be lying about the state of the game.
    router.put("/api/settings") { request, context -> API.SettingsView in
        let body = try await request.decode(as: API.SettingsView.self, context: context)
        return Present.settings(try await services.updateSettings(body.settings))
    }

    // MARK: - Backups

    router.get("/api/backups") { _, _ -> API.BackupList in
        Present.backups(await services.backupManager().list())
    }

    /// Takes one now.
    ///
    /// Synchronous, and deliberately: a backup of a few hundred kilobytes takes
    /// milliseconds, and a player who pressed the button wants to be told it
    /// happened rather than to be told it has been scheduled.
    router.post("/api/backups") { _, _ -> API.BackupList in
        let manager = await services.backupManager()
        _ = try manager.run()
        return Present.backups(manager.list())
    }

    // MARK: - Export

    /// The file itself, named and ready to save.
    ///
    /// Returned as a download rather than as JSON in the page, because the point
    /// of the thing is a file on the player's disk and `Content-Disposition` is
    /// what makes the browser put it there without any script at all.
    router.get("/api/campaigns/:slug/export") { request, context -> Response in
        let slug = try context.parameters.require("slug")
        let raw = request.uri.queryParameters.get("scope") ?? Archive.Scope.campaign.rawValue

        guard let scope = Archive.Scope(rawValue: raw) else {
            throw HTTPError(.badRequest, message: "Unknown export scope '\(raw)'.")
        }

        let store = try await services.store(for: slug)
        let archive = try await services.archivist().export(scope, from: store)
        let data = try archive.encoded()

        return Response(
            status: .ok,
            headers: [
                .contentType: "application/json; charset=utf-8",
                .contentDisposition: "attachment; filename=\"\(archive.suggestedFilename)\"",
                // A save file must never come from a cache: the player exports
                // again precisely because the campaign has moved on.
                .cacheControl: "no-store",
            ],
            body: .init(byteBuffer: ByteBuffer(bytes: data))
        )
    }

    // MARK: - Import

    /// A campaign or a world archive, in — as a **new** campaign, always.
    ///
    /// The slug inside the file is a suggestion. `Slug.unique` decides what it
    /// actually lands on, exactly as a derived name does, so importing the same
    /// file twice gives two campaigns rather than one overwritten one.
    router.post("/api/import") { request, context -> API.ImportResult in
        let archive = try await readArchive(from: request)

        do {
            try archive.check(expecting: [.campaign, .world])
        } catch {
            throw HTTPError(.badRequest, message: "\(error)")
        }

        let base = Slug.make(archive.campaign?.title.isEmpty == false
            ? archive.campaign!.title
            : (archive.slug.isEmpty ? "imported" : archive.slug))
        let slug = Slug.unique(base, taken: await services.dataRoot.campaignIDs())

        let store = try await services.store(for: slug)

        do {
            let imported = try await services.archivist().restore(archive, into: store)
            return API.ImportResult(
                slug: imported.slug,
                stage: imported.stage.rawValue,
                turns: imported.turns,
                warnings: imported.warnings
            )
        } catch {
            // A half-written campaign is worse than none: it appears in the list,
            // opens, and is missing whatever the import had not reached. The
            // directory goes, and with it every trace of the attempt.
            await services.forget(slug)
            try? FileManager.default.removeItem(at: await services.dataRoot.campaign(slug))
            throw HTTPError(.badRequest, message: "\(error)")
        }
    }

    /// A character archive, offered against a world that already exists.
    ///
    /// Never an insert. `character_options` is generated per world and creation
    /// offers nothing else — that is the whole mechanism keeping a magic-wielding
    /// gnome out of 1920s Chicago — so an imported character arrives as a
    /// **prefill** for the wizard and the player reconciles it.
    router.post("/api/campaigns/:slug/import-character") { request, context -> API.PrefillView in
        let slug = try context.parameters.require("slug")
        let archive = try await readArchive(from: request)

        let store = try await services.store(for: slug)
        let bible = try await store.bible()
        let rules = await services.configuration.game

        do {
            return Present.prefill(
                try await services.archivist().prefill(from: archive, for: bible, pool: rules.startingStatPool),
                bible: bible
            )
        } catch {
            throw HTTPError(.badRequest, message: "\(error)")
        }
    }
}

/// Reading an uploaded archive.
///
/// Decoded from the raw body rather than through `request.decode`, because the
/// body is a file the player chose and may be anything at all — and
/// `Archive.decode` turns "anything at all" into one sentence a person can act
/// on, where a decoder's key path is a sentence only a programmer can.
private func readArchive(from request: Request) async throws -> Archive {
    // A campaign with 500 turns of narration is a few megabytes. 32 is far above
    // anything real and far below anything that would hurt.
    let body = try await request.body.collect(upTo: 32 * 1024 * 1024)

    do {
        return try Archive.decode(Data(buffer: body))
    } catch {
        throw HTTPError(.badRequest, message: "\(error)")
    }
}

import AdventureCore
import Foundation

/// Model types on one side, wire shapes on the other.
///
/// All in one file so that adding a column and forgetting to expose it is a
/// single place to look, rather than a hunt through the routes.
enum Present {

    static func sheet(
        character: Character,
        campaign: Campaign,
        bible: Bible,
        inventory: [InventoryItem],
        location: Entity?,
        present: [Entity],
        quests: [Quest],
        vocabulary: [GlossaryWord] = [],
        glossaryCount: Int = 0
    ) -> API.Sheet {
        API.Sheet(
            name: character.name,
            origin: character.origin,
            profession: character.profession,
            level: character.level,
            xp: character.xp,
            xpForNextLevel: Progression.threshold(for: character.level + 1),
            hp: character.hp,
            hpMax: character.hpMax,
            currency: character.currency,
            currencyName: campaign.currencyName,
            conditions: character.conditions,
            stats: Stat.allCases.map {
                API.Sheet.StatValue(key: $0.rawValue, label: bible.label(for: $0), value: character.stats[$0])
            },
            inventory: inventory.map {
                API.Sheet.Item(
                    item: $0.item, quantity: $0.quantity,
                    isQuestItem: $0.isQuestItem, notes: $0.notes
                )
            },
            location: location?.name ?? "",
            locationSummary: location?.summary ?? "",
            present: present.map { API.Sheet.Present(id: $0.id, name: $0.name, summary: $0.summary) },
            quests: quests.map { API.Sheet.QuestSummary(id: $0.id, title: $0.title, notes: $0.notes) },
            deaths: character.deaths,
            mode: campaign.mode.rawValue,
            // Empty rather than "n5" outside the mode, so nothing downstream can
            // read a level off a campaign that has not got one.
            jlptLevel: campaign.mode.teachesLanguage ? campaign.jlptLevel.rawValue : "",
            vocabulary: vocabulary.map {
                API.Sheet.Word(
                    written: $0.written, reading: $0.reading, meaning: $0.meaning,
                    kind: $0.kind.rawValue, timesSeen: $0.timesSeen
                )
            },
            glossaryCount: glossaryCount
        )
    }

    static func aside(_ aside: Aside) -> API.AsideView {
        API.AsideView(
            afterTurn: aside.afterTurn,
            question: aside.question,
            answer: aside.answer,
            status: aside.status,
            elapsedMilliseconds: aside.elapsedMilliseconds
        )
    }

    static func settings(_ settings: Services.Settings) -> API.SettingsView {
        API.SettingsView(
            agyTimeout: settings.timeouts.agy,
            idleTimeout: settings.timeouts.idle,
            shutdownTimeout: settings.timeouts.shutdown,
            tokenBudget: settings.briefing.tokenBudget,
            verbatimTurns: settings.briefing.verbatimTurns,
            recapWindow: settings.briefing.recapWindow,
            chapterWindows: settings.briefing.chapterWindows,
            recallLimit: settings.briefing.recallLimit,
            snapshotsRecent: settings.snapshots.recent,
            snapshotStride: settings.snapshots.strideInterval,
            snapshotsStrided: settings.snapshots.strided,
            backupsEnabled: settings.backups.enabled,
            backupIntervalHours: settings.backups.intervalHours,
            backupsKept: settings.backups.keep
        )
    }

    static func backups(_ entries: [BackupManager.Entry]) -> API.BackupList {
        API.BackupList(backups: entries.map {
            API.BackupList.Backup(
                name: $0.name,
                takenAt: ISO8601DateFormatter().string(from: $0.takenAt),
                kilobytes: $0.bytes / 1024,
                campaigns: $0.campaigns
            )
        })
    }

    static func prefill(_ prefill: Archivist.Prefill, bible: Bible) -> API.PrefillView {
        API.PrefillView(
            name: prefill.name,
            motivation: prefill.motivation,
            appearance: prefill.appearance,
            stats: Stat.allCases.map {
                API.Sheet.StatValue(key: $0.rawValue, label: bible.label(for: $0), value: prefill.stats[$0])
            },
            wasOrigin: prefill.wasOrigin,
            wasProfession: prefill.wasProfession,
            wasBackground: prefill.wasBackground,
            origin: prefill.origin,
            profession: prefill.profession,
            background: prefill.background,
            warnings: prefill.warnings
        )
    }

    static func character(
        _ character: Character,
        campaign: Campaign,
        bible: Bible
    ) -> API.CharacterView {
        API.CharacterView(
            name: character.name,
            origin: character.origin,
            profession: character.profession,
            background: character.background,
            appearance: character.appearance,
            motivation: character.motivation,
            backstory: character.backstory,
            level: character.level,
            xp: character.xp,
            xpForNextLevel: Progression.threshold(for: character.level + 1),
            stats: Stat.allCases.map {
                API.Sheet.StatValue(key: $0.rawValue, label: bible.label(for: $0), value: character.stats[$0])
            },
            hp: character.hp,
            hpMax: character.hpMax,
            currency: character.currency,
            currencyName: campaign.currencyName,
            conditions: character.conditions,
            deaths: character.deaths,
            turnsPlayed: campaign.turn
        )
    }

    /// The story so far, out of the same rows the briefing reads.
    ///
    /// `recaps` are already ordered chapters-then-windows and already exclude a
    /// window a chapter has swallowed, so this splits that one list rather than
    /// asking two questions and risking two different answers.
    static func story(
        campaign: Campaign,
        recaps: [Recap],
        sinceLastFold: [Turn]
    ) -> API.StoryView {
        func passage(_ recap: Recap) -> API.StoryView.Passage {
            API.StoryView.Passage(fromTurn: recap.fromTurn, toTurn: recap.toTurn, text: recap.text)
        }

        return API.StoryView(
            title: campaign.title,
            turnsPlayed: campaign.turn,
            chapters: recaps.filter { $0.kind == "chapter" }.map(passage),
            recent: recaps.filter { $0.kind != "chapter" }.map(passage),
            sinceLastFold: sinceLastFold.map { $0.summary.isEmpty ? $0.playerInput : $0.summary }
                .filter { !$0.isEmpty },
            isEarly: recaps.isEmpty
        )
    }

    /// Rewind points, each labelled with the turn it would take back and how
    /// much would go with it.
    ///
    /// `summaries` is keyed by turn number rather than passed as an array,
    /// because retention leaves gaps — turn 310 can have a snapshot when 311 does
    /// not, and an array would quietly pair a label with the wrong turn.
    static func rewindPoints(
        _ snapshots: [Snapshot],
        summaries: [Int: String],
        latestTurn: Int
    ) -> API.RewindPoints {
        API.RewindPoints(points: snapshots.map { snapshot in
            API.RewindPoints.Point(
                turn: snapshot.turn,
                kind: snapshot.kind,
                summary: summaries[snapshot.turn] ?? "",
                discards: max(latestTurn - snapshot.turn + 1, 0)
            )
        })
    }

    /// A campaign with no turn to show yet — freshly created, or rewound past
    /// its own opening. One definition, because two drifted the moment a field
    /// was added to `Scene`.
    static func emptyScene() -> API.Scene {
        API.Scene(
            turn: 0, playerInput: "", narration: "", summary: "", status: "new",
            warnings: [], suggestedActions: [], check: nil,
            damageDealt: 0, damageTaken: 0, xpAwarded: 0, levelsGained: 0,
            death: nil, elapsedMilliseconds: 0, briefingTokens: 0, corrections: []
        )
    }

    static func scene(
        turn: Turn,
        applied: DeltaApplier.Applied,
        bible: Bible,
        briefingTokens: Int
    ) -> API.Scene {
        API.Scene(
            turn: turn.n,
            playerInput: turn.playerInput,
            narration: turn.narration,
            summary: turn.summary,
            status: turn.status,
            warnings: turn.warnings,
            suggestedActions: applied.suggestedActions,
            check: applied.check.map {
                API.Scene.CheckResult(
                    stat: $0.stat.rawValue,
                    statLabel: bible.label(for: $0.stat),
                    tier: $0.tier.rawValue,
                    what: $0.what,
                    roll: $0.roll,
                    modifier: $0.modifier,
                    dc: $0.dc,
                    margin: $0.margin,
                    succeeded: $0.succeeded
                )
            },
            damageDealt: applied.damageDealt,
            damageTaken: applied.damageTaken,
            xpAwarded: applied.xpAwarded,
            levelsGained: applied.levelsGained,
            death: applied.toll.map {
                API.Scene.Death(
                    currencyLost: $0.currencyLost,
                    xpLost: $0.xpLost,
                    itemDropped: $0.itemDropped,
                    healedTo: $0.healedTo
                )
            },
            elapsedMilliseconds: turn.elapsedMilliseconds,
            briefingTokens: briefingTokens,
            // A correction with nothing to show is dropped here rather than in the
            // browser. `wrote` is the player's own words quoted back and the note is
            // the whole of the teaching, so an entry missing either is a rule with
            // no subject — and the interface would render an empty line for it.
            corrections: turn.corrections.compactMap { correction in
                guard let wrote = correction.wrote, !wrote.isEmpty,
                      let note = correction.note, !note.isEmpty
                else { return nil }

                return API.Scene.Correction(
                    wrote: wrote,
                    // Absent means "no change needed", which is what `fine` says.
                    shouldBe: correction.shouldBe ?? "",
                    note: note,
                    // **Never `fine`.** A severity this build cannot read means the
                    // game master used a word we do not know — and `fine` is the one
                    // value that tells the player they were *right*, which is the one
                    // claim that must never be guessed. Found when a game master
                    // returned "spelling": the entry rendered with a green tick over
                    // a misspelling. `spelling` is in the enum now; the fallback is
                    // what protects the next word nobody anticipated.
                    severity: (correction.severity ?? .grammar).rawValue
                )
            }
        )
    }

    /// A turn read back from history, where the applier's result is long gone.
    ///
    /// The check is re-read from the `checks` table rather than reconstructed from
    /// the delta, because the table is what actually happened — the delta is only
    /// what was proposed.
    static func scene(turn: Turn, checks: [CheckRecord], bible: Bible) -> API.Scene {
        var applied = DeltaApplier.Applied()
        applied.check = checks.first
        applied.suggestedActions = suggestedActions(from: turn.deltaJSON)

        return scene(turn: turn, applied: applied, bible: bible, briefingTokens: 0)
    }

    /// Digs the suggestions back out of the stored delta.
    ///
    /// They are not a column of their own because they are worth nothing after the
    /// turn they belong to — except on the *last* turn, which is exactly what a
    /// reconnecting browser needs to redraw its buttons.
    private static func suggestedActions(from json: String) -> [String] {
        guard !json.isEmpty,
              let data = json.data(using: .utf8),
              let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let actions = object["suggested_actions"] as? [String]
        else { return [] }

        return Array(actions.prefix(4))
    }

    static func glossary(_ words: [GlossaryWord]) -> API.GlossaryView {
        API.GlossaryView(
            words: words.map {
                API.GlossaryView.Word(
                    written: $0.written, reading: $0.reading, meaning: $0.meaning,
                    kind: $0.kind.rawValue, level: $0.level, partOfSpeech: $0.partOfSpeech,
                    timesSeen: $0.timesSeen, firstTurn: $0.firstTurn
                )
            },
            realCount: words.filter { $0.kind == .real }.count,
            loanwordCount: words.filter { $0.kind == .loanword }.count,
            coinedCount: words.filter { $0.kind == .coined }.count
        )
    }

    static func campaign(_ campaign: Campaign, character: Character) -> API.CampaignSummary {
        API.CampaignSummary(
            slug: campaign.slug,
            title: campaign.title.isEmpty ? campaign.slug : campaign.title,
            genre: campaign.genre,
            stage: campaign.stage.rawValue,
            turn: campaign.turn,
            characterName: character.name,
            level: character.level,
            playedAt: ISO8601DateFormatter().string(from: campaign.playedAt)
        )
    }

    static func bible(_ bible: Bible, campaign: Campaign) -> API.BibleView {
        API.BibleView(
            title: campaign.title,
            premise: bible.premise,
            digest: bible.digest,
            rulesOfTheWorld: bible.rulesOfTheWorld,
            regions: bible.regions,
            factions: bible.factions,
            lore: bible.lore,
            tone: [
                "humour": campaign.tone.humour,
                "grit": campaign.tone.grit,
                "darkness": campaign.tone.darkness,
                "weirdness": campaign.tone.weirdness,
                "power": campaign.tone.power,
                "combat": campaign.tone.combat,
            ],
            difficulty: campaign.difficulty.rawValue,
            wishes: campaign.wishes
        )
    }

    static func draft(_ draft: WorldSmith.Draft, slug: String, statPool: Int) -> API.DraftView {
        API.DraftView(
            slug: slug,
            title: draft.title,
            currencyName: draft.currencyName,
            premise: draft.bible.premise,
            digest: draft.bible.digest,
            rulesOfTheWorld: draft.bible.rulesOfTheWorld,
            regions: draft.bible.regions,
            factions: draft.bible.factions,
            lore: draft.bible.lore,
            origins: draft.bible.characterOptions.origins,
            professions: draft.bible.characterOptions.professions,
            backgrounds: draft.bible.characterOptions.backgrounds,
            nameExamples: draft.bible.namingStyle.people,
            statLabels: Stat.allCases.map {
                API.Sheet.StatValue(key: $0.rawValue, label: draft.bible.label(for: $0), value: 1)
            },
            statPool: statPool
        )
    }
}

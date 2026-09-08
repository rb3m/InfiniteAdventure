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
        quests: [Quest]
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
            deaths: character.deaths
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
            briefingTokens: briefingTokens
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

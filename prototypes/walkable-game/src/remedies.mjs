// What makes people well again, besides a night's sleep: bandages, salves, pills, a surgeon's things, and potions where magic is
// real. They are laid over a world when it is loaded, whatever world it is, so that older ones have them too and nothing that was
// saved is touched. `data/remedies.json` says what there is, by the kit its goods are of; no name of a thing is known to the code.
//
// There are three strengths. A simple remedy heals one step, takes ten quiet minutes, and helps once until one has rested. A good
// one heals a step at once, also in a fight, where it costs the turn. A strong one makes whole.
import { shareWounds } from "./natures.mjs";
import { can } from "./peoples.mjs";
import { hasPower } from "./hoard.mjs";
import { readFileSync } from "node:fs";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { nameIn, plainly, qualityOf } from "../eye/bag.js";
import { levelsOf } from "./delve.mjs";
import { DEFAULT } from "./words.mjs";

const DATA = JSON.parse(readFileSync(new URL("../data/remedies.json", import.meta.url), "utf8"));
const SIMPLE = 1, STRONG = 3, RESTED = 12 * 60, LUCK = 0.5, DAY = 1440;
/** Words by which somebody's own skill is one at healing, whatever they call it. */
const HEALS = /\b(heal|medic|nurs|first aid|wound|surge|doctor|physic|curar|curand|enfermer|m[eé]dic|herida|primeros auxilios|cirug)/i;
const bare = (kind) => kind.replace(/^(an?|the|some) /i, ""), anyOf = (list) => (list.length === 1 ? list[0] : list);

// --- What a world has of them ---

/** Whether something is to be had in a world with such settings. */
const isFor = ({ isReal, isBelieved }) => (t) => (t.isMagic ? isReal : t.isSham ? isBelieved && !isReal : true);
/**
 * Lays the remedies over what a world is made of. Gives { content, names, remedies }: the names are what they are called in the
 * world's language, and `remedies` says what each really does, which the page is never told.
 */
export function withRemedies(content, limits) {
  const goods = content.made?.mix?.goods ?? content.made?.kit ?? "old-country", own = DATA.kits[goods] ?? DATA.kits["old-country"], code = content.language?.code ?? DEFAULT;
  const wanted = [...own, "poultice", "leaves", "draught", "potion", "miracle", "moss"], here = Object.fromEntries(wanted.map((k) => [k, DATA.things[k]]).filter(([, t]) => isFor(limits)(t))), all = Object.values(here), told = code !== DEFAULT;
  const remedies = Object.fromEntries([...Object.entries(DATA.known), ...all.filter((t) => t.strength).map((t) => [bare(t.en), t.strength, t.isSham])].map(([name, strength, isSham]) => [name, { strength, ...(isSham ? { isSham } : {}) }]));
  const things = { ...content.things, sorts: [{ name: "Remedies", words: Object.keys(remedies).join("|") }, ...(content.things?.sorts ?? [])], things: { ...content.things?.things } };
  for (const t of Object.values(DATA.things)) things.things[bare(t.en)] = { recipe: t.recipe, look: told ? t[`look_${code}`] ?? t.look : t.look, ...(t.strength ? { heals: t.strength } : {}) };
  for (const [name, heals] of Object.entries(DATA.known)) if (things.things[name]) things.things[name] = { ...things.things[name], heals };
  const names = told ? Object.fromEntries(Object.values(DATA.things).flatMap((t) => (t[code] ? [[bare(t.en), t[code]]] : []))) : {}, [simple, good, strong] = own.map((k) => here[k]), healers = healersIn(content), out = { ...content, things };
  const skill = Object.entries(content.skills?.taught ?? {}).find(([role]) => healers.includes(role))?.[1].name ?? null;
  if (content.trade) out.trade = tradeWith(content.trade, { here, simple, good, strong, healers });
  if (content.making) out.making = { ...content.making, recipes: [...content.making.recipes, ...recipesFor(content, out.trade, { here, simple, good, strong, skill })] };
  return { content: out, names, remedies };
}
/** Whose trade it is to heal, wherever the world has any. */
const healersIn = ({ folk }) => [...new Set(Object.values({ ...folk?.trades, ...folk?.outlying }).filter((w) => w.calling === "healer").map((w) => w.role))];

/** Healers sell all of them. Whoever sells the most kinds of other things has the simple ones, and the good ones too where there is no healer. */
function tradeWith(trade, { here, simple, good, strong, healers }) {
  const list = (...rows) => Object.fromEntries(rows.filter(([t]) => t).map(([t, n]) => [t.en, n])), fresh = ["leaves", "poultice"].map((k) => here[k]), traders = { ...trade.traders }, buys = Object.values(DATA.things).map((t) => bare(t.en)).join("|"), add = (role, sells) => { const was = traders[role]; traders[role] = { ...(was ?? { till: 40 }), sells: { ...was?.sells, ...sells }, buys: [was?.buys, buys].filter(Boolean).join("|") }; };
  for (const role of healers) add(role, list([simple, 5], [fresh[1], 4], [fresh[0], 6], [good, 3], [strong, 1], [here.draught, 2], [here.potion, 1], [here.miracle, 3]));
  const store = Object.entries(trade.traders).filter(([role]) => !healers.includes(role)).sort((a, b) => Object.keys(b[1].sells).length - Object.keys(a[1].sells).length)[0]?.[0];
  if (store) add(store, list([simple, 4], [fresh[0], 4], ...(healers.length ? [] : [[good, 2], [strong, 1], [here.draught, 1]]), [here.miracle, 1]));
  return { ...trade, prices: { ...trade.prices, ...Object.fromEntries(Object.values(DATA.things).map((t) => [bare(t.en), t.price])) }, traders };
}

/** What can be made of what. What a thing is torn up for is worth at least what comes of it, or there would be money in bandages. */
function recipesFor(content, trade, { here, simple, good, strong, skill }) {
  const worth = (k) => trade?.prices[bare(k)] ?? 0, isHad = foundIn(content), sorted = (list) => [...list.filter((k) => isHad(k)), ...list.filter((k) => !isHad(k))].filter((k) => content.things?.things?.[bare(k)] && k !== content.story?.money && !content.trade?.coin?.things?.[bare(k)]), cloth = sorted(DATA.from.cloth), dear = cloth.filter((k) => worth(k) >= simple.price * 3), cheap = cloth.filter((k) => !dear.includes(k)), fat = sorted(DATA.from.fat), leaf = here.leaves.en;
  // What only somebody with a hand for it can make says so, also where nobody is there to teach it.
  const by = { stat: "wits", isHealing: true, ...(skill ? { skill } : {}) }, skilled = { ...by, needsHealer: true };
  return [
    ...(dear.length ? [{ gives: simple.en, n: 3, from: [anyOf(dear)], stat: "wits", hard: "easy", minutes: 10 }] : []), ...(cheap.length ? [{ gives: simple.en, from: [anyOf(cheap)], stat: "wits", hard: "easy", minutes: 10 }] : []),
    { gives: here.poultice.en, from: [leaf, leaf], stat: "wits", hard: "easy", minutes: 15, isHealing: true },
    ...(fat.length ? [{ gives: good.en, from: [leaf, leaf, anyOf(fat)], ...by, hard: skill ? "normal" : "hard", minutes: 40, ...(skill ? { isTrade: true } : {}) }] : []),
    { gives: strong.en, from: [good.en, good.en, simple.en, simple.en], ...skilled, hard: "hard", minutes: 90, ...(skill ? { isTrade: true } : {}) },
    ...(here.draught ? [{ gives: here.draught.en, from: [here.moss.en, leaf, leaf], ...skilled, hard: "normal", minutes: 40 }, { gives: here.potion.en, from: [here.draught.en, here.draught.en, here.moss.en], ...skilled, hard: "hard", minutes: 90 }] : []),
  ];
}
/** Whether a thing can be come by in a world at all, so that what is named as lacking is something one might find. */
function foundIn({ life, holding, trade }) { const all = new Set([life?.loose?.indoors, life?.loose?.outdoors, Object.values(holding?.stores ?? {}).flat(), Object.values(trade?.traders ?? {}).flatMap((t) => Object.keys(t.sells))].flat().filter(Boolean)); return (k) => all.has(k); }
/** Whether a skill of the player's own is one at healing. */
export const isHealing = (s) => HEALS.test(`${s.name} ${s.what}`);

// --- Where they lie ---

/** What of the kind lies in a place from the start: leaves out in the country, and in dungeons what others brought and never used. */
export function remediesAt(g, node, key) {
  const { S, ground, remedies } = g; if (!remedies || ground.isWide) return [];
  const called = (id) => (g.parts.things?.things?.[bare(DATA.things[id].en)] && (!DATA.things[id].strength || remedies[bare(DATA.things[id].en)]) ? [DATA.things[id].en] : []), limits = g.wonders, own = DATA.kits[g.goodsKit] ?? DATA.kits["old-country"];
  if (node.at) return ["heath", "forest", "farmland"].includes(ground.hexAt(node.at)?.kind) && random(S.seed, "leaves", key)() < 0.07 ? called("leaves") : [];
  const b = node.room && ground.building(node.room); if (!b?.isDelve) return [];
  const r = ground.room(node.room), rng = random(b.seed, "remedy", r.id), rooms = ground.rooms(b).filter((x) => !x.isWay && !x.isLit), sure = random(b.seed, "remedy", b.id).pick(rooms), far = r.deep + (r.level - 1) * 4, violence = g.made?.draft?.dials?.violence ?? 0;
  if (r.isLit || (r.isWay && rng() < 0.8)) return [];
  const out = []; if (limits.isReal && rng() < 0.18) out.push(...called("moss"));
  // A harsher world has more of them, for more is needed; and the better ones lie further in.
  if (r.id === sure?.id || rng() < 0.1 + violence * 0.025) { const roll = rng() + far * 0.035 + (levelsOf(b) > 1 ? 0.05 : 0), n = roll > 1.12 ? 2 : roll > 0.6 ? 1 : 0, isPotion = limits.isReal && n && rng() < 0.4; out.push(...called(isPotion ? ["", "draught", "potion"][n] : !n && rng() < 0.4 ? "poultice" : own[n])); }
  return out;
}

// --- Using them ---

/** What a thing does for whoever is hurt, or null if it is no remedy: { strength, isSham }. How well it was made counts. */
export function remedyOf(g, kind) { const r = g.remedies?.[nameIn(g.things, plainly(kind))]; return r ? { ...r, strength: r.isSham ? r.strength : Math.min(STRONG, r.strength + qualityOf(kind)), isSlow: r.strength + qualityOf(kind) <= SIMPLE && !r.isSham } : null; }
/** Whether a thing is one of the better remedies of any land, which nobody gives away. */
export function isDear(g, kind) {
  const plain = bare(plainly(kind)).toLowerCase(), one = Object.values(DATA.things).find((t) => [t.en, t.es].some((n) => bare(n).toLowerCase().replace(/^una? /, "") === plain.replace(/^una? /, "")));
  return Math.max(remedyOf(g, kind)?.strength ?? 0, (one?.strength ?? DATA.known[plain] ?? 0) + qualityOf(kind)) > SIMPLE;
}
/** Remedies are for flesh and blood. */
const isFlesh = (p) => !p.isMachine && !p.beast?.isDrone && !p.beast?.isWisp && !p.beast?.isMachine;
/** From senseless, badly hurt or hurt, one step up. Whoever is senseless gets on their feet, with a bandage. */
const NEXT = [0, 0, 1, 1];

/**
 * What would come of using a remedy now, on the player or on somebody here: { no } with the name of a refusal, or { to, isVain },
 * the state they would be in and whether it does nothing. `isBeset` is whether anybody means the player harm this minute.
 */
export function wouldHeal(g, kind, name, isBeset) {
  const { S } = g, r = remedyOf(g, kind), one = name ? S.people[name] : null, was = one ? one.hurt : S.wounds;
  if (!r) return { no: "no.no-remedy" };
  if (name && (!one || one.hurt >= 4 || !isFlesh(g.person(name)))) return { no: "no.heal-not-them" };
  if (!was) return { no: name ? "no.not-hurt-them" : "no.not-hurt" };
  if (name && S.foe?.who === name) return { no: "no.heal-foe" };
  if (r.isSlow && isBeset) return { no: "no.heal-in-fight" };
  const last = one ? one.tended : S.tended; if (r.isSlow && last !== undefined && last !== null && S.min - last < (one ? DAY : RESTED)) return { no: name ? "no.tended-them" : "no.tended" };
  const isVain = Boolean(r.isSham) || (r.strength < SIMPLE && random(S.seed, "remedy", S.turn, kind)() < LUCK);
  return { to: isVain ? was : r.strength >= STRONG ? 0 : one ? NEXT[was] : was - 1, was, isVain, isSlow: r.isSlow };
}
/** Rest clears a dressing even on the nights a wound has not yet mended. */
export function restWounds(g) {
  const { S } = g;
  S.tended = null;
  if (can(g, "heals-slowly")) {
    S.restedWounds = Boolean(S.wounds && !S.restedWounds);
    if (S.restedWounds) return;
  }
  S.wounds = Math.max(0, S.wounds - (hasPower(g, "mends") ? 2 : 1));
}

/** Uses it, once it is known that it can be. Gives what there is to tell, by the name of the sentence. */
export function heal(g, kind, name, { to, isVain, isSlow }) {
  const { S } = g, i = S.carried.indexOf(kind); S.carried.splice(i, 1); if (S.held === kind && !S.carried.includes(kind)) S.held = null;
  if (S.given.filter((k) => k === kind).length > S.carried.filter((k) => k === kind).length) S.given.splice(S.given.indexOf(kind), 1);
  if (name) { const one = S.people[name]; one.hurt = to; shareWounds(g, name); if (isSlow) one.tended = S.min; } else { S.wounds = to; if (!to && S.restedWounds) S.restedWounds = false; if (isSlow) S.tended = S.min; }
  return `heal.${name ? "them" : "you"}-${isVain ? "vain" : to ? "better" : "well"}`;
}

/** What the game master is told of each remedy the player carries, for whoever here is hurt. */
export function remedyLines(g, s, isBeset) {
  const kinds = new Set(), hurt = [[null, "the player"], ...s.people.filter((id) => { const { hurt: h } = g.S.people[s.ids[id].name]; return h > 0 && h < 4; }).map((id) => [s.ids[id].name, id])].filter(([n]) => n || g.S.wounds);
  if (!hurt.length) return [];
  for (const id of s.carried) if (remedyOf(g, s.ids[id].kind)?.isSham) s.keeps.push(`${id} is only water. Nobody can tell until it is used, so say nothing of it before; whoever sold it may believe in it, or may not`);
  // What will not work is found out by using it, so only the secrets say so.
  const untold = (id, who) => { s.keeps.push(`${id} does nothing at all if it is used now on ${who}: tell so only once it has been used`); return "it can be tried, and what comes of it is among the secrets"; };
  return s.carried.filter((id) => remedyOf(g, s.ids[id].kind) && !kinds.has(s.ids[id].kind) && kinds.add(s.ids[id].kind)).map((id) => {
    const { kind } = s.ids[id], r = remedyOf(g, kind);
    return `${id} (${kind}), used on ${hurt.map(([name, who]) => { const w = wouldHeal(g, kind, name, isBeset); return `${who}: ${w.no ? `it cannot be done now, since ${WHY[w.no] ?? "it would not help"}` : w.isVain ? untold(id, who) : w.to ? "they are better, though still hurt" : "they are well again"}`; }).join("; on ")}`;
  });
}
const WHY = { "no.heal-in-fight": "it takes ten quiet minutes, and somebody is at the player's throat", "no.tended": "the wound has been dressed already and now wants rest, or something stronger", "no.tended-them": "their wound has been dressed today already and now wants rest, or something stronger", "no.heal-foe": "they are fighting the player", "no.heal-not-them": "it is no help to the likes of them" };

/** The remedy one would reach for first: the least that does any good, of those carried. */
export function atHand(g, name, isBeset) {
  return [...new Set(g.S.carried)].map((kind) => ({ kind, r: remedyOf(g, kind) })).filter(({ kind, r }) => r && !wouldHeal(g, kind, name, isBeset).no).sort((a, b) => a.r.strength - b.r.strength)[0]?.kind ?? null;
}

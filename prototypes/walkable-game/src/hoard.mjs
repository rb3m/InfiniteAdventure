// What there is to be had under the ground: money, things worth money, things there is only one of and that somebody above would
// know again, things with powers where such things are real, and papers that say what somebody would sooner have kept quiet. They
// are laid over a world when it is loaded, as the remedies are, and put into a dungeon when the player first comes into it.
// `data/hoard.json` says what there is. No name of a thing is known to the code.
import { readFileSync } from "node:fs";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { nameIn } from "../eye/bag.js";
import { castsOf } from "./casts.mjs";
import { far } from "./ground.mjs";
import { FLOOR, spotIn } from "./holding.mjs";
import { DEFAULT } from "./words.mjs";

const DATA = JSON.parse(readFileSync(new URL("../data/hoard.json", import.meta.url), "utf8"));
const RELIC = 0.65, POWER = 0.4, PLAN = 0.45, LETTER = 0.6, HIDDEN = 0.4, SHOPS = 2, THANKS = 1;
const bare = (kind) => kind.replace(/^(an?|the|some) /i, ""), ids = (test) => Object.keys(DATA.things).filter((id) => test(DATA.things[id]));
const RELICS = ids((t) => t.isRelic), POWERS = ids((t) => t.power), PAPERS = ids((t) => t.paper), MONEY = ids((t) => t.coins), byName = new Map(Object.entries(DATA.things).map(([id, t]) => [bare(t.en), { id, ...t }]));

/** What is sold at a stand, and what whoever sells it is called. */
export const SOUVENIRS = { kinds: ids((t) => t.isSouvenir).map((id) => DATA.things[id].en), role: DATA.role.en };
/** The sorts of goods that turn up under the ground in this land. */
export const goodsOf = (g) => (DATA.kits[g.goodsKit] ?? DATA.kits["old-country"]).map((id) => DATA.things[id].en);

// --- What a world has of them ---

/** Lays the treasure over what a world is made of. Gives { content, names }: what things are called in the world's language. */
export function withHoard(content) {
  const code = content.language?.code ?? DEFAULT, told = code !== DEFAULT, all = Object.values(DATA.things), here = (t, k) => (told ? t[`${k}_${code}`] ?? t[k] : t[k]);
  const things = { ...content.things, sorts: [{ name: "Treasures", words: all.filter((t) => !t.paper).map((t) => bare(t.en)).join("|") }, { name: "Letters and papers", words: all.filter((t) => t.paper).map((t) => bare(t.en)).join("|") }, ...(content.things?.sorts ?? [])], things: { ...content.things?.things, ...Object.fromEntries(all.map((t) => [bare(t.en), { recipe: t.recipe, look: here(t, "look") }])) } };
  // Two sorts of one name are one.
  things.sorts = things.sorts.filter((s, i, list) => list.findIndex((x) => x.name === s.name) === i).map((s) => ({ ...s, words: things.sorts.filter((x) => x.name === s.name).map((x) => x.words).join("|") }));
  const out = { ...content, things }, priced = all.filter((t) => t.price), dear = priced.filter((t) => !t.isSouvenir);
  if (content.trade) {
    const buys = dear.map((t) => bare(t.en)).join("|"), traders = { ...content.trade.traders };
    for (const [role, t] of Object.entries(traders).sort((a, b) => Object.keys(b[1].sells).length - Object.keys(a[1].sells).length).slice(0, SHOPS)) traders[role] = { ...t, buys: [t.buys, buys].filter(Boolean).join("|") };
    out.trade = { ...content.trade, traders, prices: { ...content.trade.prices, ...Object.fromEntries(priced.map((t) => [bare(t.en), t.price])) }, coin: { ...content.trade.coin, things: { ...content.trade.coin.things, ...Object.fromEntries(all.filter((t) => t.coins).map((t) => [bare(t.en), t.coins])) } } };
  }
  return { content: out, names: told ? Object.fromEntries([...all.map((t) => [bare(t.en), t[code] ?? bare(t.en)]), [DATA.role.en, DATA.role[code] ?? DATA.role.en]]) : {} };
}
const zoneOf = (S) => S.zone ?? "home", treasure = (kind) => byName.get(bare(kind)) ?? null;
/** Whether a thing is worth too much, or too particular, to be handed over just so. */
export const isTreasure = (g, kind) => { const plain = nameIn(g.things, kind).toLowerCase(); return byName.has(plain) || [...byName.values()].some((t) => bare(t.es).replace(/^una? /, "") === plain.replace(/^una? /, "")); };

// --- Powers ---

/** Whether the player carries something with such a power. In a world where nothing of the kind is real, a ring is a ring. */
export const hasPower = (g, name) => Boolean(g.wonders?.isReal) && POWERS.some((id) => DATA.things[id].power[name] && g.S.carried.includes(DATA.things[id].en));
/** What is added to one of the player's four strengths by what they carry. */
export const lift = (g, stat) => (g.wonders?.isReal && POWERS.some((id) => DATA.things[id].power.stat === stat && g.S.carried.includes(DATA.things[id].en)) ? 1 : 0);

// --- Where they lie ---

/**
 * `hoards` are the dungeons that have been filled, and `buried` what lies hidden there: both belong to the place the player is in. `relics` say whose each
 * such thing was, and `papers` what is written in each: those are carried about, so they go along, and know what place they are of.
 */
export function newHoard(S) { S.hoards ??= []; S.buried ??= []; S.relics ??= {}; S.papers ??= {}; S.powers ??= []; }
export const buriedIn = (S, room) => (S.buried ?? []).filter((h) => h.room === room);

/** Puts into a dungeon what there is to find in it. It is done once, before the player has looked at anything there. */
export function fill(g, b) {
  const { S, ground } = g; newHoard(S); if (S.hoards.includes(b.id)) return; S.hoards.push(b.id);
  const rng = random(b.seed, "hoard", b.id), { violence = 0, isReal = false } = g.wonders ?? {}, rooms = ground.rooms(b).filter((r) => !r.isLit), depth = (id) => { const r = ground.room(id); return r.level * 4 + r.deep; }, levels = Math.max(...rooms.map((r) => r.level));
  const all = g.holding.of(b).pieces.filter((p) => rooms.some((r) => r.id === p.room) && !S.searched[p.id]).sort((x, y) => depth(y.room) - depth(x.room)), boxes = all.filter((p) => p.rule && !S.boxes[p.id] && !S.open.includes(p.id)), plain = all.filter((p) => !p.rule && spotIn(g, p.room, ` the ${p.kind}`) === p.id), deepest = [...rooms].sort((x, y) => depth(y.id) - depth(x.id));
  // The best of it lies among the deepest third, and the rest anywhere.
  const unsearched = deepest.filter((r) => !S.searched[`${r.id}#${FLOOR}`]);
  const from = (list, isBest) => rng.pick(isBest ? list.slice(0, Math.max(1, Math.ceil(list.length / 3))) : list);
  const put = (id, isBest = false) => {
    const kind = DATA.things[id].en;
    if (boxes.length && rng() > HIDDEN) { const p = from(boxes, isBest); (S.boxes[p.id] ??= { things: [...p.things], mine: [] }).things.push(kind); return; }
    const p = plain.length ? from(plain, isBest) : null, room = p?.room ?? (unsearched.length ? from(unsearched, isBest).id : null);
    // Where everything has been looked through already, it lies there for whoever comes.
    if (!room) { const { id: at } = from(deepest, isBest); (S.loose[at] ??= g.lyingAt({ room: at }, at)).push(kind); return; }
    if (S.buried.some((h) => h.room === room && h.kind === kind)) return;
    // Which piece it is by is known by its name, so the first of that name in the room is meant.
    S.buried.push({ room, kind, how: p ? `in or under the ${p.kind}` : "behind a loose stone", hard: rng.whole(1, isBest ? 3 : 2), by: p?.kind ?? null });
  };
  const goods = DATA.kits[g.goodsKit] ?? DATA.kits["old-country"], many = 1 + levels + (violence >= 6 ? 1 : 0);
  for (let i = 0; i < many; i++) { const best = rng() + levels * 0.08 + violence * 0.02 > 0.85; put(best ? goods[2] : rng.pick(goods.slice(0, 2)), best); }
  put(MONEY[0]); if (rng() < 0.6 || levels > 1) put(rng() < 0.25 + violence * 0.02 ? MONEY[2] : MONEY[1], true);
  const zone = zoneOf(S), relic = rng() < RELIC ? rng.shuffle(RELICS).find((id) => !S.relics[DATA.things[id].en]) : null, owner = relic ? whoseIs(g, b, rng) : null;
  if (owner) { S.relics[DATA.things[relic].en] = { who: owner, why: rng.pick(DATA.why), place: b.id, zone }; put(relic, true); }
  const power = isReal && rng() < POWER ? rng.shuffle(POWERS).find((id) => !S.powers.includes(id)) : null; if (power) { S.powers.push(power); put(power, true); }
  // Of each sort of paper there is one at a time in the whole story, wherever it has been left, so that nobody confuses what is written in them.
  const isFree = (id) => !isAbout(S, DATA.things[id].en), paper = (list) => { const id = rng.shuffle(list).find(isFree); if (id) { S.papers[DATA.things[id].en] = { place: b.id, zone, text: null }; put(id); } };
  if (rng() < PLAN) paper(PAPERS.filter((id) => DATA.things[id].paper === "plan")); if (rng() < LETTER) paper(PAPERS.filter((id) => DATA.things[id].paper === "letter"));
}
/** Whether a thing of that name is anywhere at all: with the player, lying about, put away, still hidden, or with whoever robbed them, in any place of the story. */
const isAbout = (S, kind) => S.carried.includes(kind) || [S, ...Object.values(S.away ?? {})].some((x) => [...Object.values(x.loose ?? {}), ...Object.values(x.boxes ?? {}).map((b) => b.things), ...Object.values(x.loot ?? {}).map((l) => l.things)].some((list) => list.includes(kind)) || (x.buried ?? []).some((h) => h.kind === kind && !x.found.includes(`${h.room}:${h.kind}`)));
/** The nearest town that has people of its own. */
const nearestCast = (g, at) => castsOf(g).all.filter((c) => c.people.length).reduce((a, c) => (!a || far(c.centre, at) < far(a.centre, at) ? c : a), null);
function whoseIs(g, b, rng) { const folk = (nearestCast(g, b.at)?.people ?? []).filter((p) => !p.beast && g.S.people[p.name]?.hurt < 4 && !Object.values(g.S.relics).some((r) => r.who === p.name)); return folk.length ? rng.pick(folk).name : null; }

// --- What comes of finding them ---

/**
 * The player has taken something into their hands. The first time, code tells what they notice: a name on it, what it does, or what
 * is written there. `reveal` is what a letter gives away, and is asked for only then, so that it is news.
 */
export function takenUp(g, kind, reveal) {
  const { S } = g, t = treasure(kind); if (!t) return;
  const relic = S.relics?.[kind], paper = S.papers?.[kind];
  if (relic && !relic.isKnown) { relic.isKnown = true; const text = g.say("hoard.named", { thing: g.named(kind), name: relic.who.split(" ").at(-1) }); g.note("seen", text); g.asides.push(`${text}.`); }
  if (t.power && g.wonders?.isReal && !S.felt?.includes(t.id)) { (S.felt ??= []).push(t.id); g.asides.push(g.say.code === DEFAULT ? t.feel : t[`feel_${g.say.code}`] ?? t.feel); }
  if (!paper || paper.text !== null) return;
  // Far from where it was written, it says nothing to anybody.
  if ((paper.zone ?? zoneOf(S)) !== zoneOf(S)) { paper.text = g.say("hoard.blurred"); g.asides.push(g.say("hoard.read", { thing: g.named(kind), text: paper.text })); return; }
  if (t.paper === "plan") {
    const b = g.ground.building(paper.place); for (const r of g.ground.rooms(b)) if (!S.seen.rooms.includes(r.id)) S.seen.rooms.push(r.id);
    paper.text = g.say("hoard.plan", { place: g.named(g.ground.nameOf(b)) }); g.note("seen", paper.text);
  } else paper.text = reveal(nearestCast(g, g.ground.building(paper.place).at)) ?? whereHidden(g, paper.place) ?? g.say("hoard.blurred");
  g.asides.push(g.say("hoard.read", { thing: g.named(kind), text: paper.text }));
}
/** Where nobody has a secret to give away, a letter says where its writer hid something in the same place, the dearest first. */
function whereHidden(g, place) {
  const { S } = g, worth = (h) => { const t = treasure(h.kind); return t?.coins ?? t?.price ?? 0; }, [h] = S.buried.filter((x) => x.room.startsWith(`${place}/`) && worth(x) && !S.found.includes(`${x.room}:${x.kind}`)).sort((a, b) => worth(b) - worth(a)); if (!h) return null;
  const text = g.say(h.by ? "hoard.hid-by" : "hoard.hid", { thing: g.named(h.kind), room: g.named(g.ground.room(h.room).kind), piece: h.by ? g.named(h.by) : "" }); g.note("seen", text); return text;
}
/** What is written in something carried, for the game master, who may let people read it. */
export const paperWords = (g, kind) => { const p = g.S.papers?.[kind]; return p?.text ? ` (the player has read it. It says: ${p.text})` : ""; };

/** What somebody will give to have back what was theirs. */
export const thanksFor = (g, kind) => (g.trade ? Math.max(1, Math.round(treasure(kind).price * THANKS)) : 0);
/** Whether a thing given to somebody is what they had lost. */
export function giveBack(g, kind, name) { const one = g.S.relics?.[kind]; if (!one || one.who !== name || one.isBack || (one.zone ?? zoneOf(g.S)) !== zoneOf(g.S)) return null; one.isBack = true; return { sum: thanksFor(g, kind) }; }
/** What is told of whoever lost something that lies below, or lay there. */
export function relicLines(g, name) {
  return Object.entries(g.S.relics ?? {}).filter(([, r]) => r.who === name && !r.isBack && (r.zone ?? zoneOf(g.S)) === zoneOf(g.S)).map(([kind, r]) => `lost ${kind} long ago, with their family's name on it: ${r.why}. ${g.S.carried.includes(kind) ? `The player carries it. If they are shown it or hear of it, they want it back with all their heart${g.trade ? `, and code pays ${thanksFor(g, kind)} for it when it is given to them (give)` : ""}` : "They speak of it only if talk turns to such things, and do not know where it is"}`);
}
/** What is wrong with the list, in words its writer can act on. */
export function hoardFaults(kits) {
  const out = []; for (const [id, t] of Object.entries(DATA.things)) { for (const k of ["en", "es", "look", "look_es", ...(t.power ? ["feel", "feel_es"] : [])]) if (!t[k]?.trim()) out.push(`${id} has no ${k}`); if (!t.recipe) out.push(`${id} has no shape`); if (!t.price && !t.coins && !t.paper) out.push(`${id} is worth nothing`); }
  for (const k of kits) if (DATA.kits[k]?.length !== 3 || DATA.kits[k].some((id) => !DATA.things[id])) out.push(`${k} needs three sorts of goods`);
  return out;
}

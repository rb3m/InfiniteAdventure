// A world told in another language. Its kits are written in English, and so is every fixed name by which things are drawn,
// sorted and weighed; `lang/<code>/world/` says how each is told in that language. This lays the one over the other: what is only
// read is put in its place, and what is a name goes on a list beside the English one (see `namer` in lang/words.js).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { peopleWord } from "./peoples.mjs";
import { DEFAULT } from "./words.mjs";

/** What the player can see of somebody, in the words of this story. */
/** Some peoples have a word of their own for a man and for a woman, which needs no other beside it. */
export const isGendered = (g, p) => peopleWord({ ...p, sex: "man" }, g.peoples, g.say.code) !== peopleWord({ ...p, sex: "woman" }, g.peoples, g.say.code);
export const visiblePeople = (g, p) => peopleWord(p, g.peoples, g.say.code);

const at = (code, file = "") => new URL(`../lang/${code}/world/${file}`, import.meta.url), kept = new Map();
/** Every box of words of one language, by the name of its kit. `common` is what belongs to none. */
export function boxesOf(code) {
  if (!kept.has(code)) kept.set(code, existsSync(at(code)) ? Object.fromEntries(readdirSync(at(code)).filter((f) => f.endsWith(".json")).map((f) => [f.slice(0, -5), JSON.parse(readFileSync(at(code, f), "utf8"))])) : {});
  return kept.get(code);
}
const isObject = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x), bare = (kind) => kind.replace(/^(an?|the|some) /i, "");
/** Every word in a thing, the names of its parts too. */
const wordsIn = (x, out = new Set()) => { if (typeof x === "string") out.add(bare(x)); else if (Array.isArray(x)) for (const y of x) wordsIn(y, out); else if (isObject(x)) for (const [k, v] of Object.entries(x)) { out.add(bare(k)); wordsIn(v, out); } return out; };
const laid = (under, over) => (over === undefined ? under : isObject(under) && isObject(over) ? Object.fromEntries([...new Set([...Object.keys(under), ...Object.keys(over)])].map((k) => [k, laid(under[k], over[k])])) : over);
/** Gives a thing with `put` done to every line that goes by one of these names, however deep it is. */
const each = (x, keys, put) => (Array.isArray(x) ? x.map((y) => each(y, keys, put)) : isObject(x) ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === "string" && keys.includes(k) ? put(v) : each(v, keys, put)])) : x);

/**
 * A world put together out of kits, told in `code`. `made` says which kits: the money goes by the kit the goods are of, and
 * people and towns by the one that names them. A line nobody has translated stays in English, and is put in `left`, if given.
 */
export function toldIn(code, parts, made, left = null) {
  if (code === DEFAULT) return parts;
  const boxes = boxesOf(code), all = Object.values(boxes), { common } = boxes, from = (part) => boxes[made.mix?.[part] ?? made.kit] ?? {}, goods = from("goods"), called = from("names");
  const texts = Object.assign({}, ...all.flatMap((b) => Object.values(b.texts ?? {}))), tell = (line) => texts[line] ?? (left?.add(line), line), list = (lines) => lines.map(tell);
  const patterns = Object.fromEntries(all.flatMap((b) => b.secret ?? []).map((s) => [s.name, s.words])), skill = (s) => { const name = tell(s.name); return { ...s, name, what: tell(s.what), ...(s.words ? { words: patterns[name] ?? s.words } : {}) }; };
  const { recipe, life, story, skills, making, wild, folk, trade, things } = parts;
  const names = { ...common.names }, women = Object.assign({}, ...all.map((b) => b.women)), used = wordsIn([recipe, life, story, parts.holding, making, trade, folk, skills, parts.road, parts.passage, parts.wideWords, Object.keys(things.things)]);
  for (const b of all) for (const [group, words] of Object.entries(b.names ?? {})) {
    if (group === "colours" || b === common) continue;
    // Clothes come in every colour these people wear, and each is a name of its own.
    for (const [k, v] of Object.entries(words)) if (used.has(k) && !Object.hasOwn(names, k)) { if (!k.includes("{colour}")) names[k] = v; else for (const c of Object.keys(folk.colours)) names[k.replace("{colour}", c)] = v.replace("{colour}", colourIn(all, c) ?? (left?.add(c), c)); }
  }
  if (left) for (const k of namesOf(parts)) if (!Object.hasOwn(names, bare(k)) && !k.includes("{")) left.add(k);
  return {
    ...parts, ...(parts.road ? { road: each(parts.road, ["doing"], tell) } : {}), ...(parts.wideWords ? { wideWords: { ...each(parts.wideWords, ["doing"], tell), weather: parts.wideWords.weather.map(list) } } : {}), recipe: each(recipe, ["look"], tell), life: { ...life, weather: each(life.weather, ["sky", "feel"], tell) },
    story: { ...drawnAs(story, laid(story, common.story)), stats: each(story.stats, ["name", "what"], tell), sounds: each(story.sounds, ["text"], tell) },
    skills: { ...skills, own: skills.own.map(skill), taught: Object.fromEntries(Object.entries(skills.taught).map(([k, s]) => [k, skill(s)])), secret: skills.secret.map(skill) },
    making: { ...making, recipes: making.recipes.map((r) => (r.skill ? { ...r, skill: tell(r.skill) } : r)) },
    wild: { ...wild, ground: each(wild.ground ?? {}, ["name", "look"], tell), water: Object.fromEntries(Object.entries(wild.water ?? {}).map(([k, v]) => [k, tell(v)])), towns: called.towns ?? wild.towns },
    folk: { ...folk, ...called.people, houses: called.houses ?? folk.houses, manners: list(folk.manners), wants: list(folk.wants), gaits: list(folk.gaits) },
    trade: { ...trade, coin: { ...trade.coin, ...goods.coin } }, things: { ...things, things: each(things.things, ["look"], tell) },
    language: { code, names, women: Object.fromEntries(Object.entries(women).filter(([k]) => used.has(k))) },
  };
}
/** What a deed leaves at a door is drawn by the English words for it, so they are kept beside the others. */
const drawnAs = (was, now) => ({ ...now, moves: Object.fromEntries(Object.entries(now.moves).map(([goal, steps]) => [goal, steps.map((s, i) => (was.moves[goal][i].mark ? { ...s, markAs: was.moves[goal][i].mark.replace(/\{\w+\}/g, "a sign") } : s))])), events: { ...now.events, brawlMarkAs: was.events.brawlMark } });
const colourIn = (boxes, colour) => boxes.map((b) => b.names?.colours?.[colour]).find(Boolean);
/** Every fixed name a world has that somebody may read. */
export function namesOf({ road, passage, wideWords, recipe: r, life, story, holding, making, trade, folk, skills, things }) {
  const kinds = Object.values(r.kinds), work = Object.values({ ...folk.trades, ...folk.outlying }), flat = (x) => [x ?? []].flat(3);
  return new Set([
    ...(passage ? [passage.by] : []), ...(wideWords ? [...wideWords.means.map((m) => m.name), ...wideWords.folk.flatMap((x) => [x.role, ...x.wears, ...flat(x.arms)]), ...wideWords.beasts.map((x) => x.name)] : []),
    ...(road ? [...road.folk.flatMap((x) => [x.role, ...x.wears, ...flat(x.arms)]), ...road.beasts.map((x) => x.name)] : []),
    ...["road", "path", "bridge", "footbridge"].map((k) => r.region[k].kind), ...kinds.flatMap((k) => [...k.buildings.flatMap((b) => [b.kind, ...b.rooms, ...flat(b.upper)]), ...k.open.flatMap((o) => [o.kind, ...o.holds])]), ...Object.keys(r.furniture), ...flat(Object.values(r.furniture)),
    ...r.cellar_rooms.flatMap((c) => [c.kind, ...c.furniture]), ...r.stairs, ...r.cellar_stairs, ...flat(Object.values(r.doors)), r.tunnel.kind, ...r.tunnel.mouth, ...r.hidden.map((h) => h.kind),
    ...life.loose.indoors, ...life.loose.outdoors, ...flat(Object.values(holding.stores)), ...flat(holding.arms?.things), ...Object.values(trade.traders).flatMap((t) => Object.keys(t.sells)), ...flat(trade.bank?.what), ...flat(story.money), ...Object.values(story.folk.arms), ...flat(story.folk.sent),
    ...making.recipes.flatMap((x) => flat([x.gives, x.improves, x.from, x.tools].map((y) => y ?? []))), ...Object.keys(making.places), ...[...Object.values(skills.taught), ...skills.secret].flatMap((s) => flat(s.gives)), ...work.flatMap((w) => [w.role, ...w.wears]), ...Object.keys(things.things),
  ]);
}

/**
 * The names a piece of a briefing speaks of, in both languages: the game master is told everything in English, and tells it in the
 * story's own words. The longest are looked for first, so that a part of one is not taken for another.
 */
export function glossary(g, text) {
  const { names = {}, women = {} } = g.language ?? {}, all = { ...names, ...g.S.names }, n = Object.keys(all).length;
  if (g.glossed?.n !== n) { const known = Object.keys(all).filter((k) => !k.includes("{")).sort((a, b) => b.length - a.length); g.glossed = { n, seek: known.length ? new RegExp(`(?<![\\p{L}-])(?:${known.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})(?![\\p{L}-])`, "gu") : null }; }
  if (!g.glossed.seek) return [];
  return [...new Set(text.match(g.glossed.seek))].map((k) => `${k} = ${all[k]}${women[k] && women[k] !== all[k] ? ` (a woman: ${women[k]})` : ""}`);
}

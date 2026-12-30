// Great empty crossings: a sea, a desert, the ice, or the unlit galleries under the ground. Another place of the world lies on the
// far side, and one may get there on one's own, by whatever means can be had. It is played day by day. Each day the player says
// how hard to go and how much to eat; code counts food, water, weather and health. When somebody or something turns up, the
// player stands there and plays it like anything else.
//
// Nobody ever dies of it. Whoever can go no further is found, or washed ashore, with less than they had, and perhaps somewhere
// they never meant to go.
import { crossingMoon, seesDark, warnBefore } from "./own-nature.mjs";
import { advance } from "./factions.mjs";
import { readFileSync } from "node:fs";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { sortOf } from "../eye/bag.js";
import { DAY } from "./people.mjs";
import { kit } from "./kits.mjs";
import { headsOf, mates, minds, packUp, unpack } from "./party.mjs";
import { appear } from "./road.mjs";
import { isKept } from "./trade.mjs";
import { cross, docksOf, HOME_ZONE, zoneOf } from "./zones.mjs";
import { can } from "./peoples.mjs";

export const WIDES = JSON.parse(readFileSync(new URL("../data/wides.json", import.meta.url), "utf8"));
/** The name of the empty stretch as a place of its own. */
export const WIDE = "wide";
export const PACES = { easy: 0.75, steady: 1, hard: 1.3 }, RATIONS = { full: 1, half: 0.5, none: 0 };
const DAYS = [6, 12], FOOD = 2, WELL = 100, MORNING = 8 * 60, FOUL = 0.22, FAIR = 0.45, NEAR = 90, FOUND_THERE = 0.35, WANTED = "Food and herbs";
/** What it is worth to have somebody along: a little more ground each day, and a good deal less harm. */
const HELPS = { speed: 1.1, health: 0.85 };
/** What a day costs or gives, in health. */
const COST = { hard: 7, half: 5, none: 13, dry: 24, foul: 20, sick: 6 }, REST = 7;

/** The crossing a world has, if any: { kind, name, to, days, seed }. The far side is a place that a passage goes to as well, and is no closed one unless this is. */
export function wideOf(made, zones, seed, language) {
  const kind = kit(made.mix?.houses ?? made.kit).passage?.wide; if (!kind || !zones.length) return null;
  const rng = random(seed, "wide"), to = zones.find((z) => z.kit === made.kit) ?? zones.find((z) => !kit(z.kit).land.region.closed) ?? zones[0], names = WIDES[kind].names;
  return { kind, name: rng.pick(names[language] ?? names.en), to: to.id, days: rng.whole(...DAYS), seed: 1 + Math.floor(rng() * 999_999) };
}
const EMPTY = { sea: { trees: 0, thickets: 0, rocks: 0 }, desert: { trees: 0.03, thickets: 0.03, rocks: 0.22 }, ice: { trees: 0, thickets: 0, rocks: 0.2 }, dark: { trees: 0, thickets: 0, rocks: 0.3 } };
const LOOKS = {
  sea: {}, desert: { ground: "#cfa874", leaves: "#9b9c6b", plants: "cactus", isDrifted: 62 }, ice: { ground: "#dfe9f2", leaves: "#dfe7ec", isDrifted: 104 },
  dark: { ground: "#8a8378", leaves: "#77736a", closed: { wall: "ashlar", wallTint: "#6f6a62", roof: "ashlar", roofTint: "#5d5850", floor: "cobble", floorTint: "#6f6a62", light: "#c9a878", air: "#0b0a0a", isUnlit: true, grows: "nowhere" } },
};
const CLOSED = { sea: { rough: 0, ceiling: 0, isAfloat: true }, dark: { rough: 2.4, ceiling: 13 } };
const each = (o, make) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, make(v, k)]));

/** The empty stretch as a whole world of its own, out of the one it belongs to: the same goods and language, and nobody in it. */
export function wideParts(parts) {
  const { wide, wideWords, recipe, story, look } = parts, own = LOOKS[wide.kind], { robbery, choice, great, ...calm } = story;
  return {
    ...parts, passages: [], passage: undefined, wide: null,
    recipe: { ...recipe, region: { ...recipe.region, name: wide.name, sentence: wideWords.weather[0][0], closed: CLOSED[wide.kind], isWide: true }, kinds: each(recipe.kinds, (k) => ({ ...k, ...EMPTY[wide.kind], name: wide.name, look: wideWords.weather[0][0], buildings: [], open: [] })), hidden: [] },
    life: { ...parts.life, weather: wideWords.weather.map(([sky, feel]) => ({ sky, feel })), loose: { indoors: parts.life.loose.indoors, outdoors: [] } }, story: { ...calm, sounds: [] },
    road: { folk: wideWords.folk, beasts: wideWords.beasts }, data: { people: [], factions: [] },
    look: { ...look, ...(own.ground ? { ground: each(look.ground, () => own.ground), leaves: each(look.leaves, () => own.leaves), plants: own.plants ? each(look.ground, () => own.plants) : {} } : {}), ...(own.closed ? { closed: own.closed } : {}), isDrifted: own.isDrifted, stones: undefined },
  };
}

const eaters = (g) => headsOf(g.S) + Number(can(g, "eats-double"));
const foodRoom = (g, means) => can(g, "eats-double") ? Math.floor(means.carries * headsOf(g.S) / eaters(g)) : means.carries;
// A larger appetite counts individual portions, so a change of company also changes how long they last.
const foodDays = (g, t) => t.foodCapacity === undefined ? t.food : Number((t.food / eaters(g)).toFixed(2));
const rolled = (g, what) => random(g.S.seed, "trek", what, g.S.turn, Math.floor(g.S.min / 60));
export const meansOf = (g, id) => g.homeWords?.means.find((m) => m.id === id) ?? null;
/** What there is to go with. Food is counted in days for everybody who goes along now, so it lasts less long once there are more. */
const gearNow = (g) => { const { means = null, food = 0, heads = 1 } = g.S.gear ?? {}, now = eaters(g); return { means, food: heads === now ? food : Math.floor((food * heads) / now), heads: now }; };
/** Where the crossing leads from here, or null if there is none from this place. */
const farSide = (g) => { const here = zoneOf(g.S); return !g.homeWide ? null : here === HOME_ZONE ? g.homeWide.to : here === g.homeWide.to ? HOME_ZONE : null; };
const nameOf = (g, id) => (id === HOME_ZONE ? g.homeName : g.zones.find((z) => z.id === id)?.name);
/**
 * Whether one could make ready here and set out: in the house that journeys leave from, or out of doors where a road leaves the
 * land; and for a sea, wherever one stands beside it.
 */
export function crossingHere(g, building) {
  const to = farSide(g), { S, ground } = g; if (!to || S.trek) return null;
  const at = S.node.at, isEdge = at && !ground.closed && (ground.world.sketch.exits.some((e) => Math.hypot(e.at[0] - at[0], e.at[1] - at[1]) < NEAR) || (g.homeWide.kind === "sea" && ground.nearestWater(at).kind === "sea" && ground.nearestWater(at).away < 30));
  if (!isEdge && !(building && docksOf(g).includes(building) && ground.room(S.node.room).floor === "g")) return null;
  const gear = gearNow(g);
  return { to, name: g.homeWide.name, kind: g.homeWide.kind, place: nameOf(g, to), days: g.homeWide.days, gear, foodPrice: Math.round(FOOD * eaters(g)), means: g.homeWords.means, room: foodRoom(g, meansOf(g, gear.means) ?? g.homeWords.means.find((m) => m.isBare)) - gear.food };
}

/** Gets hold of something to cross by. Buying is plain; the dice have said whether it can be begged, built or stolen. Gives a reason if it cannot be done. */
export function fit(g, id, how, limit = Infinity) {
  const m = meansOf(g, id), { S } = g; if (!m || m.isBare) return "there is no such thing to be had";
  if (how === "buy" && m.isBuilt) return "nobody sells that; it can be built";
  if (how === "build" && !m.isBuilt) return "that cannot be built out of what lies about";
  if (how === "buy") { const price = Math.min(m.price, limit); if (price < m.price || S.coins < m.price) return "the player has not the money for that"; S.coins -= m.price; }
  if (how === "build") {
    if (!S.ownNature) S.min += DAY / 2;
    else {
      const end = S.min + DAY / 2, { changed, warned } = S.ownNature;
      advance(g, DAY / 2, false, true);
      if (S.min < end || S.ownNature.warned !== warned || S.ownNature.changed !== changed) return null;
    }
  }
  S.gear = { ...gearNow(g), means: id }; return null;
}
/** Buys food for so many days, as much as there is room for. */
export function stock(g, days) {
  const { S } = g, here = crossingHere(g, S.node.room ? g.ground.building(S.node.room) : null);
  if (!here) return "no.trek-here"; if (!Number.isInteger(days) || days < 1 || days > here.room) return "no.trek-room"; if (S.coins < days * here.foodPrice) return "no.money-for-that";
  S.coins -= days * here.foodPrice; const gear = gearNow(g); S.gear = { ...gear, food: gear.food + days }; return null;
}

/** Things to eat among what is carried: each is a day's food for one when nothing else is left. */
const larder = (g) => g.S.carried.filter((k) => sortOf(g.things, k) === WANTED && !isKept(g, k));

/** The first morning out. */
export function setOut(g) {
  const { S } = g, here = crossingHere(g, S.node.room ? g.ground.building(S.node.room) : null); if (!here) return "no.trek-here";
  const means = meansOf(g, here.gear.means) ?? g.homeWords.means.find((m) => m.isBare), from = zoneOf(S), trek = { from, to: here.to, means: means.id, days: here.days, day: 0, gone: 0, food: Math.min(here.gear.food, foodRoom(g, means)), water: means.carries, health: WELL, dry: 0, lines: [], isBack: false };
  if (can(g, "eats-double")) {
    trek.food *= eaters(g);
    trek.foodCapacity = means.carries * headsOf(S);
  }
  if (S.ownNature) {
    const morning = Math.floor(S.min / DAY) * DAY + MORNING + (S.min % DAY > MORNING ? DAY : 0);
    const warning = warnBefore(g, morning);
    if (warning !== undefined) { advance(g, warning - S.min); return null; }
    crossingMoon(g, morning, () => {});
  }
  cross(g, WIDE, { hours: 0 });
  // Whoever is met on one crossing is not who was met on the last.
  Object.assign(g.S, { trek, gear: null, tales: null, road: { last: g.S.min, now: null, people: [], n: g.S.turn * 20 } });
  camp(g); g.note("done", g.say("trek.journal-out", { name: g.homeWide.name })); g.asides.push(g.say(`trek.out-${g.homeWide.kind}`, { name: g.homeWide.name, by: g.named(means.name), place: nameOf(g, here.to) }));
  return null;
}
/** Puts the player somewhere new in the emptiness, in the morning, with nobody about. */
function camp(g) {
  packUp(g); const { S, ground } = g, rng = random(S.seed, "camp", S.trek.day, S.turn); S.min = Math.floor(S.min / DAY) * DAY + MORNING + (S.trek.day ? 0 : S.min % DAY > MORNING ? DAY : 0);
  const [x, y] = ground.closed?.isAfloat ? [0, 0] : ground.closed ? rng.pick(ground.hexes).hub : [rng.between(-700, 700), rng.between(-700, 700)];
  Object.assign(S, { loose: {}, foe: null, coming: null, road: { ...(S.road ?? { last: S.min, people: [], n: 0 }), now: null, people: [] } });
  // Nobody met out here is met again, and nothing that passed with them hangs on anything.
  Object.assign(S, { people: {}, masks: {}, met: [], events: [], marks: [], deals: [], dealings: [], lies: [], tame: [], loot: {}, purses: {}, trade: {}, letters: [], offers: {}, sent: null, pending: [], known: { ...S.known, people: [], members: [], hearts: [], quarrels: [] } });
  unpack(g); g.arrive({ at: ground.settle([x, y]) }, 0);
}

function sickness(g, day, ate, bag) {
  // It passes, and is no shield against what anybody may come down with on a long way.
  if (g.homeWide.kind === "sea" && can(g, "sick-at-sea") && day >= 2 && day < 6) return "seasick";
  return day > g.homeWords.sick && ate > 0 && !bag.length ? "sick" : null;
}

function eatOnTheWay(g, t, bag, ration, say, told, heads = eaters(g)) {
  const hasPortions = t.foodCapacity !== undefined, rate = hasPortions ? heads : 1;
  const want = ration * rate, packed = Math.min(want, t.food), left = want - packed;
  t.food = hasPortions ? t.food - packed : Math.round((t.food - packed) * 2) / 2;
  if (!left || !bag.length) return packed / rate;
  const meals = bag.slice(0, Math.ceil(hasPortions ? left : heads));
  for (const m of meals) g.S.carried.splice(g.S.carried.indexOf(m), 1);
  told.push(say("ate", { thing: g.say.list(meals.map((m) => g.named(m))) }));
  return hasPortions ? (packed + Math.min(left, meals.length)) / rate : Math.max(packed, (ration * meals.length) / Math.ceil(heads));
}

/** One day further, or back. Gives the name of a refusal, or null. */
export function trekOn(g, { pace = "steady", ration = "full", isBack = false } = {}) {
  const { S } = g; if (!S.trek) return "no.trek-none";
  if (!Object.hasOwn(PACES, pace) || !Object.hasOwn(RATIONS, ration) || typeof isBack !== "boolean") return "no.trek-how"; if (S.foe) return "no.foe-here";
  const kind = g.homeWide.kind, words = g.homeWords, means = meansOf(g, S.trek.means), t = structuredClone(S.trek), rng = random(S.seed, "day", t.day, S.turn), say = (name, values = {}) => g.say(`trek.${name}`, { name: g.homeWide.name, ...values }), told = [], hasCompany = mates(S).some((c) => !c.isBeast);
  if (isBack !== t.isBack) { t.isBack = isBack; t.gone = 1 - t.gone; [t.from, t.to] = [t.to, t.from]; told.push(say(isBack ? "back" : "forth")); }
  t.day++;
  const roll = rng(), sky = roll < FOUL ? "foul" : roll < FOUL + FAIR ? "fair" : "dull"; t.sky = sky;
  // How far it goes. Whoever has nothing under them but the water may even be carried back.
  const drift = sky === "foul" ? (kind === "sea" ? rng.between(-0.3, 0.35) : 0.3) : 1; t.gone = Math.max(0, t.gone + (means.speed * (hasCompany ? HELPS.speed : 1) * PACES[pace] * drift * rng.between(0.85, 1.15)) / t.days);
  let health = t.health;
  // Food: out of the stores first, then out of the bag.
  const dark = seesDark(g), heads = dark ? headsOf(S) - 1 : eaters(g), bag = larder(g);
  const ate = heads ? eatOnTheWay(g, t, bag, RATIONS[ration], say, told, heads) : 1;
  if (ate <= 0) { health -= COST.none; told.push(say("hungry")); } else if (ate < 1) health -= COST.half;
  // Water: rain fills what is carried at sea, and snow melts.
  const thirst = (heads ? words.thirst : 0) * (pace === "hard" ? 1.3 : 1); if (sky === "foul" && kind === "sea") t.water = Math.min(means.carries, t.water + 3); t.water = Math.max(0, Math.round((t.water - thirst) * 10) / 10);
  if (heads && t.water <= 0) { health -= COST.dry; told.push(say("thirsty")); }
  if (pace === "hard") health -= COST.hard;
  if (sky === "foul") { health -= COST.foul * (1 - means.sturdy); told.push(say(`foul-${kind}`)); } else told.push(say(`${sky}-${kind}-${1 + Math.floor(rng() * 3)}`));
  const sick = !heads ? null : sickness(g, t.day, ate, bag);
  if (sick) { health -= COST.sick; told.push(say(sick)); }
  if (pace === "easy" && ate >= 1 && t.water > 0 && sky !== "foul") health += REST;
  // Two get through what one would not.
  if (hasCompany && health < t.health) health = t.health - (t.health - health) * HELPS.health;
  if (ate <= 0) minds(g, "hunger", "there was nothing to eat, and the player had not seen to it");
  t.health = Math.max(0, Math.min(WELL, Math.round(health)));
  crossingMoon(g, S.min + DAY, () => {});
  S.min += DAY; Object.assign(S, { trek: t });
  if (t.health > 60 && S.wounds && rng() < (can(g, "heals-slowly") ? 0.2 : 0.4)) S.wounds--;
  if (t.gone >= 1) { arrive(g, told); return null; }
  if (t.health <= 0) { rescue(g, told); return null; }
  camp(g);
  // One thing a day at most, and many days nothing at all.
  const what = rng(), dial = g.made?.draft?.dials?.violence ?? 0;
  if (what < 0.12) { const food = rng.whole(1, 3), water = rng.whole(2, 5); t.food = Math.min(t.foodCapacity ?? means.carries, t.food + food); t.water = Math.min(means.carries, t.water + water); told.push(say(`find-${kind}`)); }
  else if (what < 0.2) told.push(say(`sight-${kind}`));
  g.asides.push(told.join(" "));
  if (what >= 0.2 && what < 0.38 + dial * 0.015) appear(g, S.node.at);
  return null;
}

/** The far side, or the near one again. They come in where the road does. */
function land(g, to) {
  const { trek } = g.S; g.S.trek = null; cross(g, to, { hours: 0 }); const { S, ground } = g; delete S.away[WIDE]; S.gear = null;
  const ends = ground.world.sketch.exits, at = ends.length ? random(S.seed, "landing", trek.day).pick(ends).at : S.node.at ?? ground.hexes[0].hub; g.arrive({ at: ground.settle(at) }, 0); return trek;
}
function arrive(g, told) { const { to, day } = g.S.trek; land(g, to); g.note("done", g.say("trek.journal-in", { name: g.homeWide.name, n: day, place: nameOf(g, to) })); g.asides.push([...told, g.say("trek.arrived", { name: g.homeWide.name, n: day, place: nameOf(g, to) })].join(" ")); }
/** They can go no further, and somebody or something sees to it that this is not the end: with less than they had, and wherever it happens to be. */
export function rescue(g, told = []) {
  const { S } = g, { from, to, day } = S.trek, rng = random(S.seed, "rescue", day, S.turn), end = rng() < FOUND_THERE ? to : from, kept = S.carried.filter((k) => k === g.story.money || isKept(g, k) || rng() < 0.5), lost = S.carried.length - kept.length;
  // A gift that is gone is no longer one: another like it may be bought and sold.
  const count = (list, k) => list.filter((x) => x === k).length; S.given = (S.given ?? []).filter((k, i, all) => count(all.slice(0, i + 1), k) <= count(kept, k));
  S.carried = kept; S.held = null; S.coins = Math.round((S.coins ?? 0) * 0.5); S.wounds = 2; S.foe = null; S.min += DAY * rng.whole(1, 3); const { kind } = g.homeWide;
  land(g, end); g.note("done", g.say("trek.journal-lost", { name: g.homeWide.name, place: nameOf(g, end) })); g.asides.push([...told, g.say(`trek.rescue-${kind}`, { name: g.homeWide.name, place: nameOf(g, end) }), g.say(lost ? "trek.lost-some" : "trek.lost-none")].join(" "));
}

/** What the page shows of a crossing under way. */
export function trekView(g) {
  const { trek: t } = g.S; if (!t) return null;
  const means = meansOf(g, t.means), state = (n) => (n > 75 ? "well" : n > 50 ? "tired" : n > 25 ? "weak" : "failing");
  return { name: g.homeWide.name, kind: g.homeWide.kind, to: nameOf(g, t.to), by: g.shown(means.name), day: t.day, food: foodDays(g, t), water: Math.floor(t.water), room: means.carries, health: state(t.health), gone: Math.min(99, Math.round(t.gone * 100)), isBack: t.isBack, paces: Object.keys(PACES), rations: Object.keys(RATIONS), means: t.means };
}
/** What the game master is told while the player is out there. */
export function trekLines(g) {
  const { trek: t } = g.S; if (!t) return [];
  const means = meansOf(g, t.means), kind = { sea: "at sea, out of sight of any land, aboard", desert: "in a desert, with", ice: "out on the ice, with", dark: "in unlit galleries far under the ground, with" }[g.homeWide.kind];
  return [`The player is ${kind} ${means.name}, crossing ${g.homeWide.name} to ${nameOf(g, t.to)}: day ${t.day}, about ${Math.round(t.gone * 100)}% of the way. They are ${trekView(g).health}. Food for ${foodDays(g, t)} days, water for ${Math.floor(t.water / g.homeWords.thirst)}${mates(g.S).length ? ", for everybody along" : ""}`, "Nobody lives here and there is no other place to go to from here. Going on or turning back is done on the page, a day at a time: tell of neither, and list no travel"];
}

export function wideFaults(parts, hasShape = () => true) {
  if (!parts.wide) return []; const w = parts.wideWords, out = [];
  if (!WIDES[parts.wide.kind]) return ["there is no such crossing"]; if (!w?.means?.some((m) => m.isBare)) out.push("one must be able to set out with nothing");
  for (const f of w?.folk ?? []) if (f.arms && !hasShape(f.arms)) out.push(`${f.arms} has no shape`); return out;
}

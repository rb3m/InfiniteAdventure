// Danger on the way. How often there is any follows from the violence the world was asked for, and there is always a stretch of
// quiet after each. Whoever or whatever it is can be seen from some way off, standing there: the player may go up to them, go
// round, or turn back. Most of them only want something. What a world has on its roads comes from its kits.
import { seesDark } from "./own-nature.mjs";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { castsOf, IN_TOWN } from "./casts.mjs";
import { squareUp } from "./fight.mjs";
import { far, PACE } from "./ground.mjs";
import { onItsRoad } from "./great.mjs";
import { isAlong, mates } from "./party.mjs";
import { can, travellingPerson } from "./peoples.mjs";
import { strangerWords } from "./scene.mjs";
import { isDark, isLate } from "./sky.mjs";
import { presentAt, whereIs } from "./people.mjs";

const HOUR = 60;
/** By the dial: how many minutes on foot between one trouble and the next, on average, and the fewest there may be. At 0 there is none. */
const OFTEN = [[1, 40 * HOUR, 12 * HOUR], [2, 20 * HOUR, 8 * HOUR], [5, 5 * HOUR, 2 * HOUR], [8, 2 * HOUR, 40], [10, 45, 10]];
/** How much likelier it is by night and off the road, and how much less on it. */
const NIGHT = 1.6, ROAD = 0.8, WILDS = 1.25;
/** Dice are thrown once for every so many minutes of walking. */
const SLOT = 5;
/** How far off somebody stands when they are first seen, by day, by night and between walls; how near is near enough for them to speak, or to come over if they mean harm. */
const SEEN = { light: [95, 80, 65, 50], dark: [32, 26], halls: [45, 32, 24, 17] }, SPEAKS = 12, COMES = { light: 26, dark: 14 };
/** How far off they are out of mind, how long they stay about, and how long after it is over they still stand there. */
const GONE = 170, STAYS = 90, LINGERS = 12;
const NUMBERS = 50_000_000;

export const dialOf = (g) => (g.road ? g.made?.draft?.dials?.violence ?? 0 : 0);
/** { mean, gap } in minutes for a setting of the dial, or null for never. Between two rows it is read along a curve. */
export function oftenFor(dial) {
  if (!(dial > 0)) return null;
  const i = Math.max(1, OFTEN.findIndex(([d]) => d >= dial)), [a, b] = [OFTEN[i - 1], OFTEN[i]], t = Math.max(0, Math.min(1, (dial - a[0]) / (b[0] - a[0]))), between = (n) => Math.exp(Math.log(a[n]) * (1 - t) + Math.log(b[n]) * t);
  return { mean: between(1), gap: between(2) };
}
/** How many of those met would come to blows over it. The rest only want something, however they ask. */
export const fightShare = (dial) => 0.1 + 0.04 * dial;

const roadOf = (S) => (S.road ??= { last: S.min, now: null, people: [], n: 0 });
/** How likely a spot makes trouble. Never in a town, nor on its doorstep. */
function riskAt(g, at) {
  const { ground } = g;
  if (ground.hexAt(at).kind === "town" || castsOf(g).all.some((c) => far(c.centre, at) < IN_TOWN) || ground.around(at).buildings.some((b) => far(b.at, at) < 40)) return 0;
  const isOnRoad = ground.waysOn(at).length > 0;
  return (isOnRoad ? ROAD : WILDS) * (isLate(g.S.min) && isDark(g) ? NIGHT : 1);
}
const isBusy = ({ foe, coming, sent, road, wounds }) => Boolean(foe || (coming && !coming.hushed) || sent || road?.now || wounds >= 2);

/** Whether trouble falls in the stretch of time that ends at `slot`, somewhere. */
function falls(g, slot, at) {
  const { S } = g, often = oftenFor(dialOf(g)), min = slot * SLOT;
  if (!often || min - roadOf(S).last < often.gap) return false;
  return random(S.seed, "road", slot)() < 1 - Math.exp((-SLOT / (often.mean - often.gap)) * riskAt(g, at));
}
/**
 * For a walk of some minutes in one go: how far the player gets before there is trouble, as { at, minutes }, or null if they get
 * there. A walk is a walk, however it was asked for.
 */
export function stopOnTheWay(g, from, to, minutes) {
  const { S } = g;
  if (!dialOf(g) || isBusy(S) || !S.isPlaying) return null;
  for (let slot = Math.floor(S.min / SLOT) + 1; slot * SLOT <= S.min + minutes; slot++) {
    const t = (slot * SLOT - S.min) / minutes, at = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
    // The straight line is not the way they really go, so where it runs through water or a wall there is nobody to be met.
    if (g.ground.isInRegion(at) && g.ground.isClear(at) && falls(g, slot, at) && placeFor(g, at, [at[0] + to[0] - from[0], at[1] + to[1] - from[1]])) return { at, minutes: slot * SLOT - S.min };
  }
  return null;
}
/** After some steps of the player's own: something may be there ahead of them now. `was` is the minute before those steps. */
export function lookAhead(g, was, before) {
  const { S } = g, at = S.node.at;
  if (!at || !dialOf(g) || isBusy(S)) return;
  for (let slot = Math.floor(was / SLOT) + 1; slot * SLOT <= S.min; slot++) if (falls(g, slot, at)) { appear(g, before); return; }
}

function sightDistances(g) {
  const seen = g.ground.closed ? SEEN.halls : SEEN[isDark(g) && !seesDark(g) ? "dark" : "light"];
  return can(g, "sees-far") ? [...new Set([...seen.map((d) => d * 1.5), ...seen])].sort((a, b) => b - a) : seen;
}

/** A clear spot in sight, more or less ahead of somebody who is going from `from` to `to`. */
function placeFor(g, from, to) {
  const { ground } = g, head = Math.atan2(to[1] - from[1], to[0] - from[0]);
  // There is only so much deck.
  if (ground.closed?.isAfloat) for (let k = 0; k < 16; k++) { const q = [from[0] + Math.cos(head + k * 0.4) * 2.4, from[1] + Math.sin(head + k * 0.4) * 2.4]; if (ground.isClear(q)) return q; }
  for (const d of sightDistances(g)) for (const off of [0, 0.14, -0.14, 0.32, -0.32, 0.6, -0.6]) {
    const q = [from[0] + Math.cos(head + off) * d, from[1] + Math.sin(head + off) * d];
    if (ground.isInRegion(q) && ground.isClear(q) && !ground.isApart(from, q) && ground.heights.sees(from, q, 1.6)) return q;
  }
  return null;
}

/** Who or what it is, by the seed: somebody with a trade, or a beast. */
function madeUp(g, n) {
  const { S, road, folk } = g, dial = dialOf(g), rng = random(S.seed, "road folk", n), hour = isDark(g) ? "dark" : "light", fit = (list) => list.filter((x) => !x.when || x.when === hour), isHostile = rng() < fightShare(dial) && dial > 0;
  const beasts = fit(road.beasts), people = fit(road.folk).filter((x) => isHostile || x.takes !== "all"), isBeast = beasts.length && (!people.length || rng() < 0.3), own = rng.pick(isBeast ? beasts : people), no = NUMBERS + n, great = onItsRoad(g, random(S.seed, "road great", n)), one = great ? { ...rng.pick(road.folk.filter((x) => x.takes !== "all")), takes: undefined, arms: undefined, ...great } : own;
  if (isBeast && !great) return { isHostile, p: { name: g.say.form("the", g.named(one.name)), beast: one.shape, kind: one.name, role: one.name, mettle: one.mettle, doing: one.doing, sex: "man", age: "middle", wears: [], manner: "", wants: "", gait: "", isRoad: true, no } };
  const sex = rng.pick(["man", "woman"]), free = (list) => { const l = rng.shuffle(list); return l; }, colour = rng.pick(Object.keys(folk.colours)), taken = new Set([...Object.keys(S.people), S.self.name].map((x) => x.toLowerCase())), last = free(folk.surnames);
  const name = free(folk[sex === "woman" ? "women" : "men"]).flatMap((a) => last.slice(0, 6).map((b) => `${a} ${b}`)).find((x) => !taken.has(x.toLowerCase()));
  // Of those who are out because of something great, only its own people may mean harm.
  return { isHostile: isHostile && (!great || great.isIts), takes: one.takes ?? null, p: travellingPerson(g, { ...(great?.isIts ? { isIts: true } : {}), name, sex, age: rng.pick(["young", "middle", "middle", "old"]), role: one.role, mettle: one.mettle, arms: one.arms ?? null, doing: one.doing, asks: one.wants, wears: one.wears.map((w) => w.replace("{colour}", colour)), coat: folk.colours[colour], hat: one.hat ?? null, manner: rng.pick(folk.manners), wants: rng.pick(folk.wants), gait: rng.pick(folk.gaits), isRoad: true, no }, "road", n) };
}

/** Beasts have no names to be remembered by: once one is out of sight, there may be another like it. */
function sweep(g) {
  const { S } = g, gone = S.road.people.filter((p) => p.beast && S.road.now?.who !== p.name && !whereIs(g, p.name)).map((p) => p.name);
  if (gone.length) { for (const n of gone) forget(S, n); S.road = { ...S.road, people: S.road.people.filter((p) => !gone.includes(p.name)) }; }
}
const forget = (S, name) => { delete S.people[name]; delete S.masks[name]; delete S.loot[name]; S.met = S.met.filter((x) => x !== name); S.dealings = S.dealings.filter((d) => d.who !== name); };

/** Puts them there, and says what the player sees. */
export function appear(g, before) {
  const { S } = g, here = S.node.at, road = roadOf(S), ahead = far(before, here) > 0.5 ? [here[0] * 2 - before[0], here[1] * 2 - before[1]] : [here[0] + 1, here[1]], at = placeFor(g, here, ahead);
  if (!at) return false;
  sweep(g);
  const n = road.n + 1, { p, isHostile, takes } = madeUp(g, n);
  // Whoever it would have been is about already, so the next throw is for somebody else.
  S.road = { ...S.road, n };
  if (!p.name || S.people[p.name]) return false;
  S.people[p.name] = { home: null, work: null, hurt: 0, healsAt: 0, post: { node: { at }, until: S.min + STAYS }, owns: null, no: p.no, roams: true };
  S.masks[p.name] = { nature: "plain", heart: null };
  S.road = { ...S.road, people: [...S.road.people, p], now: { who: p.name, at, isHostile, takes, isMet: false } };
  g.asides.push(g.say(p.beast ? "road.seen-beast" : "road.seen", { where: { label: ["where", `to the ${g.bearingTo(here, at)}`] }, n: far(here, at) < 8 ? Math.round(far(here, at)) : Math.round(far(here, at) / 5) * 5, who: strangerWords(g, p), doing: p.doing }));
  // An animal knows trouble when it smells it, and shows it.
  const wary = isHostile && mates(S).find((c) => c.isBeast && g.person(c.name).warns); if (wary) g.asides.push(g.say("along.warns", { who: wary.name }));
  return true;
}

/** Whatever has become of it as the player goes on: they come near, or leave it behind, or it is over. */
export function tend(g) {
  const { S } = g, road = S.road, now = road?.now;
  if (!now) return;
  const one = S.people[now.who], w = whereIs(g, now.who), at = g.spot(), gap = w ? far(w.at ?? at, at) : Infinity, isOver = isAlong(S, now.who) || (now.isMet && S.foe?.who !== now.who && S.coming?.who !== now.who);
  if (!w || one.hurt >= 3 || gap > GONE || (isOver && (isAlong(S, now.who) || gap > SPEAKS * 2 || !presentAt(g, S.node).includes(now.who)))) { end(g); return; }
  if (now.isMet || !S.node.at || S.foe || S.coming) return;
  const isBeast = Boolean(g.person(now.who).beast);
  if (gap > (now.isHostile ? COMES[isDark(g) ? "dark" : "light"] : SPEAKS) || !g.ground.heights.sees(at, w.at, 1.6)) return;
  // Whoever means harm comes the rest of the way. A beast that means none is let be, or not, as the player likes.
  const near = now.isHostile && gap > 3 ? g.ground.settle([at[0] + ((w.at[0] - at[0]) / gap) * 2.5, at[1] + ((w.at[1] - at[1]) / gap) * 2.5]) : w.at;
  one.post = { node: { at: near }, until: S.min + HOUR };
  S.road = { ...road, now: { ...now, at: near, isMet: true } };
  if (isBeast && !now.isHostile) return;
  S.coming = { stage: 1, who: now.who, faction: null, ask: { kind: isBeast ? "beast" : now.isHostile ? "holdup" : "road", text: g.person(now.who).asks ?? "" }, isQuiet: false, from: null };
}
/** They have said their piece, or shown their teeth. */
export function faced(g, { who, ask }) {
  const { S } = g, takes = S.road?.now?.takes;
  if (ask.kind === "road") return;
  squareUp(g, who, takes === "all" && S.coins > 0);
  if (S.foe) S.foe.isRoad = true;
}
/** It is over: the quiet begins, and nobody is kept in mind with whom nothing passed. */
function end(g) {
  const { S } = g, { who } = S.road.now, isKept = isAlong(S, who) || S.met.includes(who) || S.known.people.includes(who) || S.people[who].hurt || S.loot[who] || S.purses[who] || S.dealings.some((d) => d.who === who);
  S.road = { ...S.road, last: S.min, now: null, people: isKept ? S.road.people : S.road.people.filter((p) => p.name !== who) };
  if (S.coming?.who === who) S.coming = null;
  if (!isKept) forget(S, who);
  else if (S.people[who].hurt < 3 && S.people[who].post && !isAlong(S, who)) S.people[who].post = { ...S.people[who].post, until: Math.min(S.people[who].post.until, S.min + LINGERS) };
}
export { LINGERS, PACE };

/** What is wrong with what a world has on its roads, in words its writer can act on. It may have nothing. */
export function roadFaults(road, hasShape = () => true) {
  if (road === undefined) return [];
  const isText = (x) => typeof x === "string" && Boolean(x.trim()), out = [];
  if (!Array.isArray(road?.folk) || !Array.isArray(road.beasts)) return ["the road file needs folk and beasts, either of which may be empty"];
  for (const [what, list, keys] of [["folk", road.folk, ["role", "doing", "wants"]], ["beasts", road.beasts, ["name", "doing"]]]) list.forEach((x, i) => {
    for (const k of keys) if (!isText(x?.[k])) out.push(`${what}[${i}] of the road needs a ${k}, in words`);
    if (!["weak", "able", "dangerous"].includes(x?.mettle)) out.push(`${what}[${i}] of the road must be weak, able or dangerous`);
    if (x?.when !== undefined && !["dark", "light"].includes(x.when)) out.push(`${what}[${i}] of the road comes in the dark, in the light, or at any time`);
  });
  road.folk.forEach((x) => { if (!Array.isArray(x?.wears) || !x.wears.length || !x.wears.every(isText)) out.push(`the ${x?.role} needs clothes`); if (x?.arms !== undefined && !hasShape(x.arms)) out.push(`${x.arms} has no shape or description`); if (![undefined, "all", "toll"].includes(x?.takes)) out.push(`the ${x?.role} takes all, a toll, or nothing`); });
  for (const x of road.beasts) if (!["long", "high", "thick"].every((k) => x?.shape?.[k] > 0) || !/^#[0-9a-f]{6}$/i.test(x.shape.colour)) out.push(`the ${x?.name} needs a shape: long, high, thick and a colour`);
  if (!road.folk.some((x) => !x.when && x.takes !== "all")) out.push("somebody on the road has to be harmless, and about at any hour");
  return out;
}

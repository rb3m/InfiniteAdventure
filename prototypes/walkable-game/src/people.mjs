// Who is where, and what they know. Positions come from the clock, unless something has moved somebody.
import { hasNatureNews, isUnfree, naturePlace } from "./natures.mjs";
import { DAY } from "./day.mjs";
import { hearsSuspicion } from "./unseen.mjs";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { far, PACE } from "./ground.mjs";
import { folkNear } from "./casts.mjs";
import { hasSpyIn } from "./masks.mjs";
import { alongOf, besideYou } from "./party.mjs";

export { DAY };
export const hourOf = (min) => (min % DAY) / 60;
export const firstName = (name) => name.replace(/^(Old|Sister|Reverend) /, "").split(" ")[0];
const EARSHOT = 30, PASSING = 8, LATE = 20, LOOK_BACK = 180;
/** The hours at which somebody's place may change. */
const TURNS = [0, 7, 8, 10, 12, 14, 16, 18, 20, 22];

/** Gives everybody a home and a workplace that exist in this world. */
export function settlePeople(data, ground, seed) {
  const rng = random(seed, "homes"), taken = {};
  const find = (kind, near) => {
    const same = ground.ofKind(kind), list = same.length ? same : ground.buildings.filter((b) => b.ground === near);
    const n = taken[kind] ??= rng.whole(0, 99);
    taken[kind]++;
    return list[n % list.length].id;
  };
  return Object.fromEntries(data.people.map((p) => {
    const work = find(p.work, p.ground), home = p.home === p.work ? work : find(p.home, p.ground);
    return [p.name, { home, work, hurt: 0, healsAt: 0, post: null, owns: null }];
  }));
}

/** Where the clock wants somebody at a given minute, leaving out the walk there. */
export function placeAt(g, name, min) {
  const { S, ground } = g, one = S.people[name], hour = hourOf(min);
  const inside = (id) => ({ room: ground.hall(ground.building(id)).id });
  const keeps = Object.entries(S.holders).find(([, h]) => h.keeper === name)?.[0];
  if (keeps && hour >= 8 && hour < 20) return { at: ground.door(ground.building(keeps)) };
  if (hour < 7 || hour >= 22) return inside(one.home);
  const { inn } = g.castOf(name);
  if (hour >= 18) return inside(inn && g.person(name).evenings_at_inn ? inn.id : one.home);
  const isOut = random(S.seed, "out", name, Math.floor(min / 120))() < 0.4;
  return isOut ? { at: ground.door(ground.building(one.work)) } : inside(one.work);
}

/**
 * A person's spot now: { room } or { at }. The dead have none. Between two places they are on the road, by
 * the way they would really go, with { isWalking, to }. Nothing is stored: it all follows from the clock.
 */
export function whereIs(g, name) {
  const { S, ground } = g, one = S.people[name];
  if (one.hurt >= 4) return null;
  if (g.natures && g.S.night) { const w = naturePlace(g, name); if (w !== undefined) return w; }
  // Whoever goes along is with the player, or where they were told to wait. Whoever is away with them, or on the way home, is not here.
  const beside = besideYou(S, name); if (beside) return beside;
  if (one.isAway || one.awayUntil > S.min) return null;
  // Somebody met on the way is where they were met, and then gone.
  if (one.roams) return one.post && one.post.until > S.min ? one.post.node : null;
  if (one.hurt < 2 && one.errand) { const e = one.errand, { routes } = g.castOf(name), gone = (S.min + (S.paces ?? 0) / PACE - e.left) * PACE; return gone < e.long ? { at: routes.along(routes.between(e.from, e.to), gone), isWalking: true, to: null } : { at: e.to }; }
  if (one.post && one.post.until > S.min) return one.post.node;
  if (one.hurt >= 2) return { room: ground.hall(ground.building(one.home)).id };
  // The player's own paces count, so that somebody walking beside them keeps moving.
  const now = S.min + (S.paces ?? 0) / PACE, late = random(S.seed, "late", name)() * LATE;
  // Followed forward from their last errand, or from long enough ago that every walk since has ended. Being
  // sent elsewhere on the way means turning round from there, not starting again from the last door.
  const isFresh = one.post && one.post.until > now - LOOK_BACK;
  let at = isFresh ? one.post.until : now - LOOK_BACK, spot = isFresh ? one.post.node : placeAt(g, name, at - late);
  for (;;) {
    const next = nextTurn(at - late) + late, end = Math.min(next, now), to = placeAt(g, name, at - late);
    spot = walk(g, g.castOf(name), spot, to, (end - at) * PACE) ?? to;
    if (next >= now) return spot;
    at = next;
  }
}
/** The next minute at which somebody's place may change. */
function nextTurn(min) { const day = Math.floor(min / DAY) * DAY, h = TURNS.find((x) => day + x * 60 > min); return h === undefined ? day + DAY : day + h * 60; }
/** Out of doors, a spot that belongs to a node: its own, or the front door. */
const stepOut = (g, node) => node.at ?? g.ground.door(g.ground.building(node.room ?? node.yard));
function walk(g, cast, from, to, metres) {
  const a = stepOut(g, from), b = stepOut(g, to);
  if (far(a, b) < 3) return null;
  const route = cast.routes.between(a, b);
  return metres < route.long ? { at: cast.routes.along(route, metres), isWalking: true, to: to.room ? g.ground.building(to.room).id : cast.buildings.reduce((x, y) => (far(g.ground.door(x), b) <= far(g.ground.door(y), b) ? x : y)).id } : null;
}

export const spotOf = (g, node) => (node.room ? g.ground.building(node.room).at : node.yard ? g.ground.yard(node.yard).at : node.at);

/** In the same room, or near enough in the open. Somebody on their way elsewhere is here only as they pass. */
export function isWith(g, w, node) {
  if (!w) return false;
  if (node.room) return w.room === node.room;
  if (node.yard) return w.yard === node.yard;
  const gap = node.at && w.at ? far(w.at, node.at) : Infinity;
  return gap < PASSING || (!w.isWalking && gap < EARSHOT && g.ground.heights.sees(node.at, w.at, 1.7));
}

/** Sends somebody off on foot to a spot, by the ways there are. Gives the minutes it takes them. */
export function setOut(g, name, to) {
  if (isUnfree(g, name)) return Infinity;
  const w = whereIs(g, name); if (!w) return Infinity;
  const from = w.at ?? g.ground.door(g.ground.building(w.room ?? w.yard)), { long } = g.castOf(name).routes.between(from, to);
  Object.assign(g.S.people[name], { post: null, errand: { from, to, left: g.S.min, long } });
  return long / PACE;
}
/** They have got there, or given it up, and stay a little before going about their day. */
export function stopThere(g, name, minutes = 20) { const one = g.S.people[name], w = whereIs(g, name); one.errand = null; if (w) one.post = { node: w.at ? { at: w.at } : w, until: g.S.min + minutes }; }

/** Everybody the player could speak to. */
export function presentAt(g, node) {
  return folkNear(g, spotOf(g, node)).map((p) => p.name).filter((name) => isWith(g, whereIs(g, name), node));
}

/** Sends somebody somewhere for a while. */
export const send = (g, name, node, minutes) => { if (!isUnfree(g, name)) g.S.people[name].post = { node, until: g.S.min + minutes }; };

/** Minutes before word of something loud is about, and how many more for every minute on foot from there: it is told, not run with. */
const TOLD = 30, SPREADS = 8, NEVER = 40_000;

const hasSpread = (age, gap) => gap < NEVER && age >= TOLD + (gap / PACE) * SPREADS;

/** Word of a deed goes from where it happened, to where somebody would hear it. */
export function hasWordFrom(g, name, at, from, min) {
  const { S, ground } = g, one = S.people[name];
  if (!one.home || one.roams || alongOf(S, name)?.since < min) return false;
  const home = ground.building(one.home);
  return Boolean(home) && hasSpread(S.min - from, far(ground.door(home), at));
}

/** Whether this person would know of an event by now: they did it, it was done to them, or word has reached them. */
export function knowsOf(g, name, e) {
  if (e.who === name || e.about === name || e.witness === name) return true;
  if (e.secret || !g.S.people[name] || g.S.people[name].roams) return false;
  if (e.kind === "found-dead") return hasWordFrom(g, name, e.at, e.min, e.min);
  // What went on at home since they left, nobody has told them.
  if (alongOf(g.S, name)?.since < e.min) return false;
  if (g.factionOf(name) && g.factionOf(name) === e.faction) return true;
  if (!e.loud) return Boolean(e.faction) && g.S.min - e.min >= 120 && hasSpyIn(g, name, e.faction);
  const age = g.S.min - e.min, gap = far(g.ground.door(g.ground.building(g.S.people[name].home)), g.ground.door(g.ground.building(e.building)));
  return hasSpread(age, gap);
}

/** News this person could pass on, newest first. A member does not give away their own side's quiet work. */
export const newsFrom = (g, name) => g.S.events.filter((e) => e.heard === null && e.who !== "you" && (e.kind === "nature-sign" ? hasNatureNews(g, e, name) : knowsOf(g, name, e) && (e.loud || e.about === name || e.witness === name) && !(e.secret && e.witness !== name))).sort((a, b) => b.min - a.min);

const isDeedHere = (g, d) => d.zone === (g.S.zone ?? "home");
export function hasHeardDeed(g, name, d) {
  const { S } = g, one = S.people[name];
  if (!one || one.hurt >= 4 || !isDeedHere(g, d) || S.min < d.min) return false;
  if (d.what === "suspected" && d.case) return hearsSuspicion(g, name, d.case);
  if (d.saw.includes(name) || name === d.about) return true;
  if (d.knownFrom === null || !hasWordFrom(g, name, d.at, d.knownFrom, d.min)) return false;
  return true;
}

export const deedOfEvent = (g, e) => g.peoples && g.S.wrongs?.find((d) => d.event === e.n && isDeedHere(g, d));
export function knowsDeed(g, name, e) {
  const d = deedOfEvent(g, e);
  return d ? hasHeardDeed(g, name, d) : knowsOf(g, name, e);
}

/** What this person has heard about the player. */
export const talkOfYou = (g, name) => g.S.events.filter((e) => e.who === "you" && knowsDeed(g, name, e)).slice(-2);

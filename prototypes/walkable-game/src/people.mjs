// Who is where, and what they know. Positions come from the clock, unless something has moved somebody.
import { random } from "../../walkable-tests/world/src/geometry.js";
import { far, PACE } from "./ground.mjs";
import { hasSpyIn } from "./masks.mjs";

export const DAY = 1440;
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
function placeAt(g, name, min) {
  const { S, ground } = g, one = S.people[name], hour = hourOf(min);
  const inside = (id) => ({ room: ground.hall(ground.building(id)).id });
  const keeps = Object.entries(S.holders).find(([, h]) => h.keeper === name)?.[0];
  if (keeps && hour >= 8 && hour < 20) return { at: ground.door(ground.building(keeps)) };
  if (hour < 7 || hour >= 22) return inside(one.home);
  const inn = ground.ofKind(g.story.gather)[0];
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
    spot = walk(g, spot, to, (end - at) * PACE) ?? to;
    if (next >= now) return spot;
    at = next;
  }
}
/** The next minute at which somebody's place may change. */
function nextTurn(min) { const day = Math.floor(min / DAY) * DAY, h = TURNS.find((x) => day + x * 60 > min); return h === undefined ? day + DAY : day + h * 60; }
/** Out of doors, a spot that belongs to a node: its own, or the front door. */
const stepOut = (g, node) => node.at ?? g.ground.door(g.ground.building(node.room ?? node.yard));
function walk(g, from, to, metres) {
  const a = stepOut(g, from), b = stepOut(g, to);
  if (far(a, b) < 3) return null;
  const route = g.ground.routes.between(a, b);
  return metres < route.long ? { at: g.ground.routes.along(route, metres), isWalking: true, to: to.room ? g.ground.building(to.room).id : g.ground.buildings.reduce((x, y) => (far(g.ground.door(x), b) <= far(g.ground.door(y), b) ? x : y)).id } : null;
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

/** Everybody the player could speak to. */
export function presentAt(g, node) {
  return g.data.people.map((p) => p.name).filter((name) => isWith(g, whereIs(g, name), node));
}

/** Sends somebody somewhere for a while. */
export const send = (g, name, node, minutes) => { g.S.people[name].post = { node, until: g.S.min + minutes }; };

const isTownsfolk = (g, name) => g.ground.building(g.S.people[name].work).ground;

/** Whether this person would know of an event by now: they did it, it was done to them, or word has reached them. */
export function knowsOf(g, name, e) {
  if (e.who === name || e.about === name || e.witness === name) return true;
  if (e.secret) return false;
  if (g.factionOf(name) && g.factionOf(name) === e.faction) return true;
  if (!e.loud) return Boolean(e.faction) && g.S.min - e.min >= 120 && hasSpyIn(g, name, e.faction);
  const age = g.S.min - e.min;
  const place = g.ground.building(e.building);
  return !place.isWild && isTownsfolk(g, name) === place.ground ? age >= 30 : age >= 480;
}

/** News this person could pass on, newest first. A member does not give away their own side's quiet work. */
export const newsFrom = (g, name) => g.S.events.filter((e) => e.heard === null && e.who !== "you" && knowsOf(g, name, e) && (e.loud || e.about === name || e.witness === name) && !(e.secret && e.witness !== name)).sort((a, b) => b.min - a.min);

/** What this person has heard about the player. */
export const talkOfYou = (g, name) => g.S.events.filter((e) => e.who === "you" && knowsOf(g, name, e)).slice(-2);

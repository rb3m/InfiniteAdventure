// Who is where, and what they know. Positions come from the clock, unless something has moved somebody.
import { random } from "../../walkable-tests/world/src/geometry.js";
import { far } from "./ground.mjs";

export const DAY = 1440;
export const hourOf = (min) => (min % DAY) / 60;
export const firstName = (name) => name.replace(/^(Old|Sister|Reverend) /, "").split(" ")[0];
const EARSHOT = 30;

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

/** A person's spot now: { room } or { at }. The dead have none. */
export function whereIs(g, name) {
  const { S, ground } = g, one = S.people[name], hour = hourOf(S.min);
  if (one.hurt >= 4) return null;
  if (one.post && one.post.until > S.min) return one.post.node;
  const inside = (id) => ({ room: ground.hall(ground.building(id)).id });
  if (one.hurt >= 2) return inside(one.home);
  const keeps = Object.entries(S.holders).find(([, h]) => h.keeper === name)?.[0];
  if (keeps && hour >= 8 && hour < 20) return { at: ground.door(ground.building(keeps)) };
  if (hour < 7 || hour >= 22) return inside(one.home);
  const inn = ground.ofKind("inn")[0];
  if (hour >= 18) return inside(inn && g.person(name).evenings_at_inn ? inn.id : one.home);
  const isOut = random(S.seed, "out", name, Math.floor(S.min / 120))() < 0.4;
  return isOut ? { at: ground.door(ground.building(one.work)) } : inside(one.work);
}

export const spotOf = (g, node) => (node.room ? g.ground.building(node.room).at : node.yard ? g.ground.yard(node.yard).at : node.at);

/** Everybody in the same room, or within earshot in the open. */
export function presentAt(g, node) {
  return g.data.people.map((p) => p.name).filter((name) => {
    const w = whereIs(g, name);
    if (!w) return false;
    if (node.room) return w.room === node.room;
    if (node.yard) return w.yard === node.yard;
    return Boolean(node.at && w.at) && far(w.at, node.at) < EARSHOT;
  });
}

/** Sends somebody somewhere for a while. */
export const send = (g, name, node, minutes) => { g.S.people[name].post = { node, until: g.S.min + minutes }; };

const isTownsfolk = (g, name) => g.ground.building(g.S.people[name].work).ground;

/** Whether this person would know of an event by now: they did it, it was done to them, or word has reached them. */
export function knowsOf(g, name, e) {
  if (e.who === name || e.about === name) return true;
  if (g.factionOf(name) && g.factionOf(name) === e.faction) return true;
  if (!e.loud) return false;
  const age = g.S.min - e.min;
  return isTownsfolk(g, name) === g.ground.building(e.building).ground ? age >= 30 : age >= 480;
}

/** News this person could pass on, newest first. A member does not give away their own side's quiet work. */
export const newsFrom = (g, name) => g.S.events.filter((e) => e.heard === null && e.who !== "you" && knowsOf(g, name, e) && (e.loud || e.about === name)).sort((a, b) => b.min - a.min);

/** What this person has heard about the player. */
export const talkOfYou = (g, name) => g.S.events.filter((e) => e.who === "you" && knowsOf(g, name, e)).slice(-2);

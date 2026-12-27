// What furniture holds, which of it is locked and where the key is. All of it comes from the seed, so it is
// there before anybody looks. The state only keeps what has been opened, moved or searched.
import { folkNear } from "./casts.mjs";
import { random } from "../../walkable-tests/world/src/geometry.js";

const FAR = 60;

export class Holding {
  /** `rules` is the world's own list of what opens, and what is kept in it. */
  constructor(ground, rules, seed) { Object.assign(this, { ground, rules, seed, made: new Map() }); }

  ruleOf(kind) { return this.rules.holds.find((h) => new RegExp(h.words, "i").test(kind)) ?? null; }

  /** Every piece of furniture in a building, in order. `rule` is null for a piece that does not open. */
  of(b) {
    if (this.made.has(b.id)) return this.made.get(b.id);
    const made = this.fill(b); this.made.set(b.id, made);
    // What is in a house follows from the seed, so those out in the wild can be forgotten.
    if (b.isWild) { this.far = [...(this.far ?? []), b.id]; if (this.far.length > FAR) this.made.delete(this.far.shift()); }
    return made;
  }
  /** The pieces of one room, in the order the room lists its furniture. */
  inRoom(id) { return this.of(this.ground.building(id)).pieces.filter((p) => p.room === id); }
  piece(id) { return this.inRoom(id.split("#")[0]).find((p) => p.id === id) ?? null; }
  /** Keys that lie hidden in a room, by a piece that does not open. */
  hiddenIn(id) { return this.of(this.ground.building(id)).hidden.filter((h) => h.room === id); }

  fill(b) {
    const { rules } = this, rng = random(this.seed, "holding", b.id), hidden = [], used = new Set();
    const pieces = this.ground.rooms(b).flatMap((r) => r.furniture.map((f, i) => ({ id: `${r.id}#${i}`, room: r.id, kind: f.kind, rule: this.ruleOf(f.kind), key: null, things: [] })));
    for (const p of pieces) if (p.rule) {
      p.things = rng.shuffle(rules.stores[p.rule.store].filter((t) => !used.has(t))).slice(0, rng.pick(rules.how_many));
      for (const t of p.things) used.add(t);
    }
    // Something to fight with, in some houses. It has dice of its own, so that everything else lies where it always did.
    const lot = random(this.seed, "arms", b.id), chests = pieces.filter((p) => p.rule?.hasLid);
    if (rules.arms && chests.length && lot() < rules.arms.chance) lot.pick(chests).things.push(lot.pick(rules.arms.things));
    // One lock for each name in the whole land, so that a key opens one thing and nothing else.
    // Out in the wild a house has no name of its own to tell its keys by, unless it stands in a town.
    const rivals = !b.isWild ? this.ground.buildings : b.town ? this.ground.hex(b.id.split(":")[1]).built.buildings : null;
    const isTaken = (kind) => !rivals || rivals.some((o) => o.kind === b.kind && o.id < b.id && this.ground.rooms(o).some((r) => r.furniture.some((f) => f.kind === kind))), locked = [];
    for (const p of pieces) if (p.rule && rng() < p.rule.locks && !locked.some((q) => q.kind === p.kind) && !isTaken(p.kind)) locked.push(p);
    // A key never lies in anything that is locked, so none can be shut in with its own lock.
    const open = pieces.filter((p) => !locked.includes(p));
    for (const p of locked) {
      if (!open.length) break;
      const by = rng.pick(open);
      p.key = `the key of the ${p.kind} at the ${this.ground.nameOf(b)}`;
      if (by.rule) by.things.push(p.key); else hidden.push({ room: by.room, kind: p.key, how: `in or under the ${by.kind}`, hard: rng.whole(1, 2) });
    }
    return { pieces, hidden };
  }
}

/** What is in a piece now: what the player has made of it, or else what was there from the start. */
export const inside = (g, p) => g.S.boxes[p.id]?.things ?? p.things;
export const isLocked = (g, p) => Boolean(p.key) && !g.S.unlocked.includes(p.id);
export const isOpen = (g, p) => g.S.open.includes(p.id);

/** Those who live or work in a building, and so would call what is in it theirs. */
export const ownersOf = (g, b) => folkNear(g, b.at).map((p) => p.name).filter((n) => { const one = g.S.people[n]; return one.hurt < 4 && [one.home, one.work].includes(b.id); });
/**
 * Everything in a piece, one by one, and whether taking it would be taking what is somebody else's. What the
 * player put in is their own, even beside another just like it that is not.
 */
export function contents(g, p) {
  const mine = [...(g.S.boxes[p.id]?.mine ?? [])], isOwned = ownersOf(g, g.ground.building(p.id)).length > 0;
  return inside(g, p).map((kind) => { const i = mine.indexOf(kind); if (i >= 0) mine.splice(i, 1); return { kind, isTheirs: i < 0 && isOwned }; });
}

/** Where in a room a hidden thing lies: at one of its pieces, or else in its floor or walls. */
export const FLOOR = "floor";
export function spotIn(g, room, how) { return g.holding.inRoom(room).find((p) => how?.endsWith(` the ${p.kind}`))?.id ?? `${room}#${FLOOR}`; }

/** What is wrong with a world's list, in words its writer can act on. */
export function holdingFaults(rules, hasShape) {
  const out = [], isNames = (list) => Array.isArray(list) && list.length > 0 && list.every((t) => typeof t === "string" && t.trim());
  if (!Array.isArray(rules?.holds) || !rules.stores || typeof rules.stores !== "object") return ["the holding file needs holds and stores"];
  for (const [name, list] of Object.entries(rules.stores)) if (!isNames(list)) return [`the store ${name} must be a list of names of things`];
  for (const h of rules.holds) {
    if (typeof h?.words !== "string" || !h.words) { out.push("every entry in holds needs words to look for"); continue; }
    try { new RegExp(h.words); } catch { out.push(`"${h.words}" cannot be read as words to look for`); }
    if (!rules.stores[h.store]?.length) out.push(`${h.words} keeps its things in ${h.store}, and there is no such store`);
    if (!(h.locks >= 0 && h.locks <= 1)) out.push(`${h.words} needs locks between 0 and 1`);
  }
  if (!Array.isArray(rules.how_many) || !rules.how_many.length || !rules.how_many.every((n) => Number.isInteger(n) && n >= 0)) out.push("how_many must be a list of whole numbers");
  if (!Array.isArray(rules.looking) || rules.looking.length !== 3 || !rules.looking.every((n) => n > 0)) out.push("looking must be three lengths of time in minutes");
  if (rules.arms !== undefined && (!isNames(rules.arms?.things) || !(rules.arms.chance >= 0 && rules.arms.chance <= 1))) return [...out, "arms needs a list of things and a chance between 0 and 1"];
  for (const t of new Set([...Object.values(rules.stores).flat(), ...(rules.arms?.things ?? [])])) if (!hasShape(t)) out.push(`${t} has no shape or description`);
  return out;
}

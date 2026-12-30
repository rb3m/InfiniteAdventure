// Traps under the ground. They lie on the floor where anybody who looks can see them; whoever has their wits about them is warned.
// One can walk round every one of them, jam it, set it off from a safe distance, or tread on it. `data/traps.json` says what there
// is, by the kit the land is of. Where they are follows from the seed; the state keeps only what has become of them.
import { readFileSync } from "node:fs";
import { cm, random } from "../../walkable-tests/world/src/geometry.js";
import { clip, ends, overlap, passable, step, swing, within } from "../../walkable-tests/world/src/inside.js";
import { delvedIn, isBlind } from "./delve.mjs";
import { rouse } from "./dwellers.mjs";
import { passes, statOf } from "./fight.mjs";
import { hasPower } from "./hoard.mjs";
import { can } from "./peoples.mjs";
import { practise } from "./skills.mjs";

const DATA = JSON.parse(readFileSync(new URL("../data/traps.json", import.meta.url), "utf8"));
/** How much floor each form takes up, along the way through and across it. */
const SIZES = { plate: [1, 1], holes: [1, 1], pit: [1.25, 1.25], wire: [0.5, 1.5], cans: [0.5, 1.5], beam: [0.5, 1.5], loop: [1, 1], vent: [0.75, 0.75], glyph: [1.5, 1.5] };
/** What each does. Whatever hurts is only laid where there is violence at all. */
const HURTS = new Set(["hurt", "pit"]), MINUTES = { pit: 15, held: 20 }, JAMMING = 10, SPOTTING = 12, ROUND = 0.25, OFF_STAIR = 1.1;
/** Words by which somebody's own skill is one with such things, whatever they call it. */
const HANDY = /\b(trap|snare|lock|mechan|clockwork|engineer|tinker|sapper|trampa|cerradur|cerrajer|mec[aá]nic|relojer|ingenier)/i;

const violenceOf = (g) => g.wonders?.violence ?? 0;
/** What may be laid in this land, with how likely each is. A gentle world only makes a noise, or makes a fool of one. */
function sortsOf(g) {
  const v = violenceOf(g), ids = [...new Set([...DATA.anywhere, ...(DATA.kits[g.landKit] ?? [])])];
  return ids.map((id) => ({ id, ...DATA.traps[id] })).filter((t) => (!t.isMagic || g.wonders?.isReal) && (v > 0 || !HURTS.has(t.effect))).map((t) => ({ ...t, weight: (HURTS.has(t.effect) ? v / 5 : 1) * (DATA.kits[g.landKit]?.includes(t.id) ? 2 : 1) }));
}
const drawn = (rng, list) => { let at = rng() * list.reduce((n, t) => n + t.weight, 0); return list.find((t) => (at -= t.weight) < 0) ?? list.at(-1); };

const laid = new WeakMap();
/** Every trap of a dungeon: [{ id, room, rect, sort }]. */
export function trapsIn(g, b) {
  const rooms = g.ground.rooms(b); if (laid.has(rooms)) return laid.get(rooms);
  const sorts = sortsOf(g), v = violenceOf(g), out = [], open = rooms.filter((r) => !r.isLit), sure = random(b.seed, "trap", b.id).pick(open);
  for (const r of open) {
    const rng = random(b.seed, "trap", r.id); if (rng() > (r.id === sure.id ? 1 : 0.15 + v * 0.03)) continue;
    const sort = drawn(rng, sorts), rect = sort && spotFor(g, b, r, SIZES[sort.form], rng); if (rect) out.push({ id: `${r.id}#trap`, room: r.id, rect, sort: sort.id });
  }
  laid.set(rooms, out); return out;
}
/** A piece of floor on somebody's likeliest way through, with space to walk round it. Null if the room has none. */
function spotFor(g, b, r, [along, across], rng) {
  const room = r.rect, mine = g.ground.links(b).filter((l) => l.ends.includes(r.id)), doors = mine.filter((l) => l.at).map((l) => ({ x: l.at[0], y: l.at[1], upright: l.upright })), stairs = mine.filter((l) => l.rect), stands = stairs.map((l) => l.stand[r.id] ?? ends(l.rect)[0]);
  const targets = [...doors.map(step), ...stands].map((t) => clip(t, room)), solids = [...stairs.map((l) => l.rect), ...r.furniture], taken = [...solids, ...doors.map(swing), ...stands, ...stairs.map(({ rect: s }) => ({ x: s.x - OFF_STAIR, y: s.y - OFF_STAIR, w: s.w + 2 * OFF_STAIR, d: s.d + 2 * OFF_STAIR }))], mid = (t) => [t.x + t.w / 2, t.y + t.d / 2], [from, to] = [mid(targets[0]), targets[1] ? mid(targets[1]) : [room.x + room.w / 2, room.y + room.d / 2]];
  const isX = Math.abs(to[0] - from[0]) > Math.abs(to[1] - from[1]), [w, d] = isX ? [along, across] : [across, along], long = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1, spots = [];
  for (let y = room.y; y <= room.y + room.d - d; y += 0.25) for (let x = room.x; x <= room.x + room.w - w; x += 0.25) {
    const rect = { x, y, w, d }; if (taken.some((t) => overlap(rect, t, 0.2))) continue;
    const t = Math.max(0, Math.min(1, ((x + w / 2 - from[0]) * (to[0] - from[0]) + (y + d / 2 - from[1]) * (to[1] - from[1])) / long ** 2)), off = Math.hypot(from[0] + (to[0] - from[0]) * t - x - w / 2, from[1] + (to[1] - from[1]) * t - y - d / 2);
    spots.push({ rect, off: off + rng() * 0.8 });
  }
  // As broad as a pair of shoulders is left free on one side of it.
  for (const { rect } of spots.sort((p, q) => p.off - q.off).slice(0, 60)) { const broad = clip({ x: rect.x - ROUND, y: rect.y - ROUND, w: rect.w + 2 * ROUND, d: rect.d + 2 * ROUND }, room); if (within(rect, room) && passable(room, [...solids, broad], targets)) return { x: cm(rect.x), y: cm(rect.y), w, d }; }
  return null;
}

// --- What has become of them ---

export function newTraps(S) { S.traps ??= {}; }
/** The traps of the room the player is in: { id, rect, sort, en, form, effect, state }, where state is set, seen, jammed or sprung. */
export function trapsHere(g) { const r = delvedIn(g); return r ? trapsIn(g, g.ground.building(r.id)).filter((t) => t.room === r.id).map((t) => ({ ...DATA.traps[t.sort], ...t, state: g.S.traps?.[t.id] ?? "set" })) : []; }
export const isLive = (t) => t.state === "set" || t.state === "seen";
const told = (g, t, key) => t[g.say.code === "en" ? key : `${key}_${g.say.code}`] ?? t[key];

/** Coming into a room, whoever is quick to notice things is warned, if there is any light. Each trap gives one chance. */
export function lookOut(g) {
  const { S } = g; if (!S.isPlaying) return; newTraps(S); if (isBlind(g) && !hasPower(g, "warns") && !can(g, "wary-in-the-dark")) return;
  for (const t of trapsHere(g)) if (t.state === "set" && (hasPower(g, "warns") || passes(random(S.seed, "wary", t.id).whole(1, 20), statOf(g, "wits"), SPOTTING))) { S.traps[t.id] = "seen"; g.asides.push(g.say("trap.warned", { trap: g.named(t.en) })); }
}

/** Whether the player would manage to jam one this turn: by quiet hands, and more easily for whoever knows about such things. */
function jamming(g, s) { const skill = g.S.skills.find((x) => HANDY.test(`${x.name} ${x.what}`)); return { works: s.rolls.guile[skill ? "easy" : "normal"], skill: skill?.name ?? null }; }

/** Jams a trap, sets it off from a safe distance, or treads on it: `how` is jam, far or step. Gives a reason why not, or undefined. */
export function handle(g, s, id, how) {
  const { S } = g, t = trapsHere(g).find((x) => x.id === id); if (!t || !isLive(t)) return "there is no such trap here, or it is harmless already";
  if (!["jam", "far", "step"].includes(how)) return '"how" must be jam, far or step';
  if (how !== "step" && S.foe) return "nobody sees to a trap with somebody at their throat";
  if (how !== "step" && s.isBlind) return "it is too dark to see what one is doing";
  const thing = g.named(t.en), here = S.node;
  if (how === "jam") {
    const { works, skill } = jamming(g, s); if (skill) practise(g, skill);
    if (works) { S.traps[id] = "jammed"; g.asides.push(g.say("trap.jammed", { trap: thing })); g.arrive(here, JAMMING); return undefined; }
    g.asides.push(g.say("trap.slipped", { trap: thing }));
  }
  S.traps[id] = "sprung";
  if (how === "far") { g.asides.push(g.say("trap.far", { trap: thing })); hear(g); g.arrive(here, 2); return undefined; }
  g.asides.push(told(g, t, "hit"));
  if (HURTS.has(t.effect)) { if (s.rolls.guile.hard) g.asides.push(g.say("trap.dodged")); else { S.wounds++; g.asides.push(g.say(S.wounds >= 3 ? "trap.felled" : "trap.hurt")); } }
  if (["alarm", "held"].includes(t.effect)) hear(g);
  const mouth = t.effect === "fling" ? g.ground.rooms(g.ground.building(id)).find((r) => r.isLit) : null;
  g.arrive(mouth ? { room: mouth.id } : here, S.wounds >= 3 ? 0 : MINUTES[t.effect] ?? 1);
  return undefined;
}
/** A noise like that is heard by whoever lives there. */
function hear(g) { if (rouse(g)) g.asides.push(g.say("trap.heard")); }

// --- What is told of them ---

/** As the game master is told it. A trap the player has not been warned of is a secret, though they may have seen it for themselves. */
export function trapLines(g, s) {
  for (const t of trapsHere(g)) {
    const name = t.en.replace(/^an? /, "");
    if (!isLive(t)) { s.things.push(`${s.put("f", { cls: "fixture", kind: name })}: ${name} (a trap, ${t.state === "jammed" ? "jammed, so that it does nothing" : "gone off already"})`); continue; }
    const id = s.put("x", { cls: "trap", trap: t.id, kind: name, isUnseen: t.state !== "seen" }), judged = `If they try to jam it: ${jamming(g, s).works ? "it works" : "their hand slips, and it goes off"} (trap, with "how": "jam", either way). They may set it off from a safe distance ("far"), which is heard all round, or tread on it ("step"). Code tells what comes of it`;
    if (t.state === "seen") s.things.push(`${id}: ${name}, on the floor: a trap, which the player has noticed, and can walk round. ${judged}`);
    else s.secrets.push(`${id}: ${name}, on the floor, is a trap${s.isBlind ? ", which cannot be seen in the dark" : ". It is in plain sight, but nobody has pointed it out"}. Say nothing of it unless the player's own words speak of it. If they run or blunder about in here, they tread on it (trap, "how": "step"). ${judged}`);
  }
}
/** What the page has to draw. In the dark it only knows where the floor is not to be trusted, and shows nothing. */
export const trapsView = (g) => trapsHere(g).map((t) => ({ id: t.id, rect: t.rect, ...(isBlind(g) && t.state === "set" ? { state: "set", isHid: true } : { form: t.form, state: t.state, kind: t.en.replace(/^an? /, ""), look: told(g, t, "look") }) }));

/** What the names of traps are in a world's language. */
export const trapNames = (code) => (code && code !== "en" ? Object.fromEntries(Object.values(DATA.traps).map((t) => [t.en.replace(/^an? /, ""), t[code]])) : {});
/** What is wrong with the list, in words its writer can act on. */
export function trapFaults(kits) {
  const out = []; for (const [id, t] of Object.entries(DATA.traps)) { if (!SIZES[t.form]) out.push(`${id} has no such form as ${t.form}`); for (const k of ["en", "es", "look", "look_es", "hit", "hit_es"]) if (!t[k]?.trim()) out.push(`${id} has no ${k}`); if (!["hurt", "pit", "alarm", "held", "fling"].includes(t.effect)) out.push(`${id} does nothing known`); }
  for (const k of kits) if (!DATA.kits[k]) out.push(`${k} has no traps of its own`); for (const id of [...DATA.anywhere, ...Object.values(DATA.kits).flat()]) if (!DATA.traps[id]) out.push(`there is no trap called ${id}`);
  return out;
}

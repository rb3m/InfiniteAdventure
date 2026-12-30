// Dungeons: places under the ground, or behind a door in a bank, whose inside is a maze that need not fit the land above. To the
// rest of the game one is a building: it has a front door, rooms, links between them, furniture and locks, so whatever holds of a
// house holds of it. But it is kept apart from the houses, for nobody lives there, works there or quarrels over it.
//
// Where they are, and all that is in them, follows from the seed. `data/delves.json` says what sorts there are, by the kit the
// land is of. How many there are is a dial of the world's own, from 0 to 10.
import { isAnimal, seesDark } from "./own-nature.mjs";
import { readFileSync } from "node:fs";
import { cm, distance as far, point, random, segments, segmentsCross, toBox, toSegment } from "../../walkable-tests/world/src/geometry.js";
import { clip, ends, foot, furnish, lock, overlap, passable, sharedWall, step, swing, within } from "../../walkable-tests/world/src/inside.js";
import { insideHex } from "../../walkable-tests/world/src/sketch.js";
import { isDark } from "./sky.mjs";
import { beside, Memo } from "./wild.mjs";

const DATA = JSON.parse(readFileSync(new URL("../data/delves.json", import.meta.url), "utf8"));
/** The dial of a world that says nothing of it. Such a world is an older one, and has none in the land its story began in. */
export const USUAL = 3;
/** How likely one is near each town, and in the first land, by the dial. */
export const nearTown = (dial) => (dial <= 0 ? 0 : Math.min(1, (dial / 10) ** 1.5)), nearHome = (dial) => Math.min(1, Math.max(0, dial) * 0.17);

/** What dungeons a land has: { light, sorts, names }. The names are what its fixed English words are called in the world's language. */
export function delvesOf(kit, code) {
  const own = DATA.kits[kit], { names = {}, texts = {} } = DATA[code] ?? {}; if (!own) return null;
  return { light: own.light, names, sorts: [...own.sorts, ...own.sorts, ...DATA.anywhere].map((s) => ({ ...s, look: texts[s.look] ?? s.look })) };
}
/** Whether something carried gives light to see by. */
export const isLight = (kind) => /\b(lantern|torch|torches|candle|lamp)s?\b/i.test(kind) && !/\b(oil|fat|clip|wick)\b/i.test(kind);
export const hasLight = (S) => S.carried.some(isLight);
/** The room the player is in if it is under the ground in a dungeon, or null. */
export const delvedIn = ({ S, ground }) => { const r = S.node.room && ground.building(S.node.room)?.isDelve ? ground.room(S.node.room) : null; return r; };
/** Whether the player is somewhere so dark that they see no more than a few steps. */
export const isBlind = (g) => { const r = delvedIn(g); return Boolean(r) && !seesDark(g) && !isDaylit(g, r) && !isLamplit(g, r) && (isAnimal(g) || !hasLight(g.S)); };
/** By day a little light comes in at the entrance. */
export const isDaylit = (g, r) => r.isLit && !isDark(g);
/** Whether whoever is meeting in a room has brought lamps. */
export const isLamplit = ({ S }, r) => Boolean(S.council) && S.council.room === r.id && S.min < S.council.until;

// --- Where they are ---

const FEW = 3000, REACH = 3, SIZES = { cave: [9, 8], adit: [7, 6], crypt: [6, 5], temple: [9, 8], wreck: [8, 9] }, TRIES = 140, OFF = [14, 75];
const ring = (a, b) => { const [q, r] = a.split(",").map(Number), [i, j] = b.split(",").map(Number); return (Math.abs(q - i) + Math.abs(r - j) + Math.abs(q + r - i - j)) / 2; };
/** Every hex within so many steps of one. */
function around(id, steps) { const all = new Set([id]); for (let n = 0; n < steps; n++) for (const x of [...all]) for (const y of beside(x)) all.add(y); all.delete(id); return [...all]; }

export class Delves {
  constructor(ground, data) { Object.assign(this, { ground, data, spared: new Set(), known: new Memo(FEW) }); }
  get dial() { return this.ground.recipe.region.delves ?? USUAL; }

  /** Those of the first land. An older world has none there: its story is under way. */
  home() {
    const { ground, data } = this, own = ground.recipe.region.delves; if (!data || own === undefined) return [];
    const rng = random(ground.wild.seed, "delve", "home"); if (rng() >= nearHome(own)) return [];
    for (const h of rng.shuffle(ground.hexes.filter((x) => x.kind !== "town"))) { const b = this.dig(h, [...ground.world.sketch.paths, ...h.built.tracks], ground.creek); if (b) return [b]; }
    return [];
  }

  /** The dungeon in a hex beyond the first land, or null. `spared` are hexes the player knew before there were any. */
  at(id) {
    const { ground: { wild }, data, known } = this; if (!data || !this.dial || wild.isShut) return null;
    if (this.spared.has(id)) return null;
    return known.get(id, () => this.#find(id));
  }
  #find(id) {
    const { wild } = this.ground, [ci, cj] = wild.cellOf(id); let found = null;
    for (let i = -1; i <= 1 && !found; i++) for (let j = -1; j <= 1 && !found; j++) { const site = wild.site(ci + i, cj + j); if (site && ring(site, id) <= REACH) { const b = this.near(site); if (b?.hex === id) found = b.building; } }
    return found;
  }
  /** The one near a town, if there is one: { hex, building }. It is in the same place for everybody who plays in this world, whatever they knew of it before. */
  near(site) { return this.known.get(`town ${site}`, () => this.#near(site)); }
  #near(site) {
    const { wild } = this.ground, rng = random(wild.seed, "delve", site);
    if (rng() < nearTown(this.dial)) for (const id of rng.shuffle(around(site, REACH).sort())) {
      if (wild.isHome(id) || ring(id, site) < 2 || !["heath", "forest", "farmland", "mountain"].includes(wild.kind(id)) || wild.high(id).rise > 95 || !wild.plan(id).paths.length) continue;
      const hex = wild.hex(id), water = [...hex.creek.flatMap((c) => segments(c.points).map(([a, b]) => ({ a, b, width: c.width }))), ...hex.wetlands.map(({ a, b, half }) => ({ a, b, width: half * 2 }))], b = this.dig(hex, [...hex.paths, ...hex.built.tracks], water);
      if (b) return { hex: id, building: b };
    }
    return null;
  }
  spare(list) { this.spared = new Set(list); }

  /** Finds a spot for an entrance, off a way and facing it, with nothing in between. */
  dig(hex, ways, water) {
    const { ground: { wild }, data } = this, home = [...hex.centre], rng = random(wild.seed, "delve at", hex.id), sort = rng.pick(data.sorts), [w, d] = SIZES[sort.form], half = Math.hypot(w, d) / 2, { built } = hex;
    const lines = ways.flatMap((x) => segments(x.points).map(([a, b]) => ({ a, b, half: x.width / 2 }))), solid = [...built.buildings, ...built.yards, ...built.places];
    for (let n = 0; n < TRIES; n++) {
      const at = [home[0] + rng.between(-210, 210), home[1] + rng.between(-210, 210)]; if (insideHex(home, at) < 35) continue;
      const near = lines.reduce((best, l) => { const t = toSegment(at, l.a, l.b); return t.away < best.away ? { away: t.away, to: [l.a[0] + (l.b[0] - l.a[0]) * t.t, l.a[1] + (l.b[1] - l.a[1]) * t.t] } : best; }, { away: Infinity });
      if (near.away < half + OFF[0] || near.away > OFF[1]) continue;
      const v = [(near.to[0] - at[0]) / near.away, (near.to[1] - at[1]) / near.away], b = { at: point(at), dir: [-v[1], v[0]], w, d }, end = [at[0] + v[0] * (near.away - 1), at[1] + v[1] * (near.away - 1)];
      if (solid.some((o) => toBox(o, at) < half + 6 || [0.25, 0.5, 0.75, 1].some((k) => toBox(o, [at[0] + (end[0] - at[0]) * k, at[1] + (end[1] - at[1]) * k]) < 1.5))) continue;
      if (water.some((c) => toSegment(at, c.a, c.b).away < c.width / 2 + half + 6 || segmentsCross(at, end, c.a, c.b))) continue;
      const isWild = !wild.isHome(hex.id), id = `building:${hex.id}:delve`;
      return { ...b, id, cls: "building", kind: sort.kind, ground: hex.kind, look: sort.look, upper: false, cellar: null, back: null, front: { x: w / 2, y: 0, kind: sort.front, to: `ground:${hex.id}` }, isDelve: true, isWild, town: null, own: wild.houseName(hex.id, 0), seed: wild.seed, form: sort.form, sort };
    }
    return null;
  }
}

// --- What is inside ---

const LARGE = 0.25, ROOMS = { small: [6, 10], large: [7, 11] }, LOOP = 0.3, SALTS = 80;
const half = (v) => Math.round(v * 2) / 2, quarter = (v) => Math.round(v * 4) / 4;
/** How many levels a dungeon goes down. */
export function levelsOf(b) { const rng = random(b.seed, b.id, "levels"); return rng() < LARGE ? rng.whole(2, 3) : 1; }

/** Rooms, links, furniture and locks, in the shape a house has them. Levels are called d1, d2 and d3. */
export function delveInside(b) {
  for (let salt = 0; salt < SALTS; salt++) { const made = dugOut(b, salt); if (made) return made; }
  throw new Error(`no inside fits ${b.id}`);
}

/** A room put against a wall of another, with a door where they meet; or null if there is no space for it there. */
function against(rng, from, others, taken, isWay, isBig, floor) {
  const side = rng.whole(0, 3), upright = side % 2 === 1, long = upright ? from.d : from.w;
  // A passage runs away from the wall it begins at.
  const [deep, wide] = isWay ? [half(rng.between(5, 13)), rng.pick([2.5, 2.5, 3])] : isBig ? [half(rng.between(8, 12)), half(rng.between(7, 11))] : [half(rng.between(4, 7)), half(rng.between(4, 7))];
  const t = quarter(rng.between(1, long - 1)), slide = quarter(rng.between(1, wide - 1)), w = upright ? deep : wide, d = upright ? wide : deep;
  const door = upright ? { x: side === 1 ? from.x + from.w : from.x, y: from.y + t, upright } : { x: from.x + t, y: side === 0 ? from.y : from.y + from.d, upright };
  const r = upright ? { x: side === 1 ? door.x : door.x - w, y: door.y - slide, w, d } : { x: door.x - slide, y: side === 0 ? door.y - d : door.y, w, d };
  if (r.y < floor || others.some((o) => overlap(r, o)) || taken.some((s) => overlap(swing(door), s))) return null;
  return { r, door };
}

function grow(rng, first, wanted, taken, floor) {
  const list = [{ ...first, deep: 0 }], doors = [];
  for (let tries = 0; list.length < wanted && tries < 500; tries++) {
    // Mostly on from where the digging was last, so that it leads somewhere, and now and then from further back.
    const i = rng() < 0.6 ? list.length - 1 : rng.whole(0, list.length - 1), from = list[i], isWay = !from.isWay && rng() < 0.55 && list.length < wanted - 1, isBig = !isWay && rng() < 0.3;
    const found = against(rng, from, list, [...taken, ...doors.map(swing)], isWay, isBig, floor); if (!found) continue;
    list.push({ ...found.r, isWay, isBig, deep: from.deep + 1 }); doors.push({ ...found.door, a: i, b: list.length - 1 });
  }
  if (list.length < wanted) return null;
  // A way round here and there, or every step would have to be taken twice.
  list.forEach((a, i) => list.slice(i + 1).forEach((c, k) => {
    const j = i + 1 + k, wall = sharedWall(a, c); if (!wall || doors.some((d) => (d.a === i && d.b === j) || (d.a === j && d.b === i)) || rng() > LOOP) return;
    const at = quarter(rng.between(wall.low + 0.75, wall.high - 0.75)), door = wall.upright ? { x: wall.x, y: at, upright: true } : { x: at, y: wall.y, upright: false };
    if (![...taken, ...doors.map(swing)].some((s) => overlap(swing(door), s))) doors.push({ ...door, a: i, b: j });
  }));
  return { list, doors };
}

/** Where a stair goes down from a room: along a wall, with its foot and head clear. The room below lies under the same walls. */
function stairIn(rng, room, taken) {
  const spots = [];
  for (const [w, d] of [[1, 2.5], [2.5, 1]]) for (let y = room.y; y <= room.y + room.d - d; y += 0.5) for (let x = room.x; x <= room.x + room.w - w; x += 0.5) {
    const s = { x, y, w, d }; if (!(x === room.x || y === room.y || x + w === room.x + room.w || y + d === room.y + room.d) || taken.some((t) => overlap(s, t))) continue;
    for (const end of [0, 1]) if ([foot(s, end), foot(s, 1 - end)].every((f) => within(f, room) && !taken.some((t) => overlap(f, t)))) spots.push({ ...s, end });
  }
  return spots.length ? rng.pick(spots) : null;
}

function dugOut(b, salt) {
  const { sort } = b, rng = random(b.seed, b.id, "delve", salt), levels = levelsOf(b), out = { id: b.id, rooms: [], links: [] }, front = { ...b.front, upright: false }, plan = [], stairs = [];
  let first = { w: half(rng.between(5, 7)), d: half(rng.between(4.5, 6)), y: 0 }, held = [swing(front)]; first = { ...first, x: half(front.x - first.w / 2) };
  for (let n = 1; n <= levels; n++) {
    const made = grow(rng, first, rng.whole(...ROOMS[levels > 1 ? "large" : "small"]), held, n === 1 ? 0 : -Infinity); if (!made) return null;
    plan.push({ code: `d${n}`, n, ...made, held });
    if (n === levels) break;
    // The way on lies far in, and never in the room one came into.
    const deepest = made.list.map((r, i) => ({ r, i })).filter(({ r, i }) => i && !r.isWay && Math.min(r.w, r.d) >= 4).sort((x, y) => y.r.deep - x.r.deep);
    let down = null; for (const { r, i } of deepest) { const s = stairIn(rng, r, made.doors.filter((d) => d.a === i || d.b === i).map(swing)); if (s) { down = { ...s, a: i, n, kind: rng.pick(sort.stairs) }; first = { x: r.x, y: r.y, w: r.w, d: r.d }; break; } }
    if (!down) return null;
    stairs.push(down); held = [down, foot(down, 0), foot(down, 1)];
  }
  const roomId = (n, i) => `${b.id}/d${n}-${i}`;
  for (const f of plan) for (const d of f.doors) { const isGap = !sort.doors.length || rng() < 0.45 || f.list[d.a].isWay; out.links.push({ id: "", cls: "door", kind: isGap ? sort.gap : rng.pick(sort.doors), ...(isGap ? { isGap } : {}), ends: [roomId(f.n, d.a), roomId(f.n, d.b)], at: [d.x, d.y], upright: d.upright, floor: f.code, lock: null }); }
  for (const s of stairs) { const [a, z] = [roomId(s.n, s.a), roomId(s.n + 1, 0)]; out.links.push({ id: "", cls: "stair", kind: s.kind, ends: [a, z], rect: { x: s.x, y: s.y, w: s.w, d: s.d }, stand: { [a]: ends(s)[s.end], [z]: ends(s)[1 - s.end] }, lock: null }); }
  out.links.push({ id: "front", cls: "door", kind: b.front.kind, ...(sort.isOpen ? { isGap: true } : {}), ends: [roomId(1, 0), b.front.to], at: [b.front.x, 0], upright: false, floor: "d1", outside: true, lock: null });
  out.links.forEach((l, i) => { l.id = `${b.id}/${l.id || `way${i}`}`; });

  const reach = {};
  for (const f of plan) {
    const kinds = { big: rng.shuffle(sort.rooms.filter((r) => r.isBig)), small: rng.shuffle(sort.rooms.filter((r) => !r.isBig)) }, count = { big: 0, small: 0 };
    for (const [i, r] of f.list.entries()) {
      const size = r.isBig ? "big" : "small", spec = f.n === 1 && !i ? sort.mouth : r.isWay ? sort.way : kinds[size][count[size]++ % kinds[size].length], id = roomId(f.n, i), mine = out.links.filter((l) => l.ends.includes(id));
      const flights = mine.filter((l) => l.rect).map((l) => l.rect), stand = mine.filter((l) => l.rect).map((l) => l.stand[id]), doors = mine.filter((l) => l.at).map((l) => ({ x: l.at[0], y: l.at[1], upright: l.upright })), targets = [...doors.map(step), ...stand].map((t) => clip(t, r));
      if (!passable(r, flights, targets)) return null;
      const furniture = furnish(rng, r, spec.furniture, [...flights.map((s) => ({ ...s, solid: true })), ...doors.map(swing), ...stand], targets);
      reach[id] = (p) => passable(r, [...flights, ...furniture], targets, [{ x: p[0], y: p[1], w: 0, d: 0 }], 0.4);
      out.rooms.push({ id, cls: "room", kind: spec.kind, floor: f.code, level: f.n, deep: r.deep, isDug: true, isLit: f.n === 1 && !i, isWay: Boolean(r.isWay), isGreat: Boolean(r.isBig), rect: { x: cm(r.x), y: cm(r.y), w: r.w, d: r.d }, furniture, ways: mine.map((l) => l.id), hidden: [] });
    }
  }
  lock(rng, out, b, reach, [sort.gap, b.front.kind]);
  // A key goes by the door it is for, so no two locked doors here are of one kind.
  const locked = new Set(); for (const l of out.links) if (l.lock) { if (locked.has(l.kind)) l.lock = null; locked.add(l.kind); }
  return out;
}

/** What is wrong with the list of dungeons, in words its writer can act on. */
export function delveFaults(hasDrawing = () => true) {
  const out = [];
  for (const s of [...DATA.anywhere, ...Object.values(DATA.kits).flatMap((k) => k.sorts)]) {
    if (!SIZES[s.form]) out.push(`${s.kind} has no such form as ${s.form}`);
    if (s.rooms.filter((r) => r.isBig).length < 1 || s.rooms.filter((r) => !r.isBig).length < 2) out.push(`${s.kind} needs big rooms and small ones`);
    for (const f of [s.mouth, s.way, ...s.rooms].flatMap((r) => r.furniture)) if (!hasDrawing(f)) out.push(`${f}, in the ${s.kind}, is drawn as a crate`);
  }
  return out;
}

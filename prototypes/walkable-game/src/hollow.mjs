// A closed place: a station, or halls under the ground. It is laid out as any region is, and then everything that is not a way, a
// hall, a house or its yard is solid. So whatever holds of a region holds of it as well, and its walls are real: nothing lies
// beyond them, and there is no other way out than a passage.
import { hash, noise, segments, toBox, toSegment, walkAlong } from "../../walkable-tests/world/src/geometry.js";
import { centre as middle, insideHex } from "../../walkable-tests/world/src/sketch.js";
import { beside } from "./wild.mjs";

/** Metres to a square of the plan, how near a wall one may stand, and how much solid there is at the outer edge. */
const CELL = 1.5, SPACE = 0.55, HULL = 4, SOLID = 9;
/** Half the width of each kind of way beyond the way itself, and how far a house, a yard and an open place clear the ground round them. */
const WAYS = { road: 3.4, path: 1.9, track: 1.4 }, ROUND = { building: 2.2, yard: 1.6, place: 3 }, DOOR = 3.2;
/** The hall in the middle of each kind of ground, in metres across its half. */
const HALLS = { town: 0, farmland: 46, forest: 30, heath: 22 };
const WATER = 1.4, LEVEL = -0.35;

export class Hollow {
  /** `rough` is how many metres the walls wander from a smooth line: none in what was built, a good deal in what was dug. */
  constructor(ground, { rough = 0 } = {}) {
    const { sketch } = ground.world, reach = Math.max(...ground.hexes.flatMap((h) => h.centre.map(Math.abs))) + 300, n = Math.ceil((reach * 2) / CELL) + 1;
    Object.assign(this, { ground, rough, reach, n, seed: hash(sketch.seed, "hollow"), field: new Float32Array(n * n).fill(SOLID), reached: new Uint8Array(n * n) });
    for (const w of ground.halls ?? ground.ways) for (const [a, b] of segments(w.points)) this.#carve([a, b], w.width / 2 + WAYS[w.cls], (p) => toSegment(p, a, b).away);
    for (const [cls, list] of [["building", ground.buildings], ["yard", ground.yards], ["place", ground.places]]) for (const b of list) this.#carve([b.at], ROUND[cls], (p) => toBox(b, p), Math.hypot(b.w, b.d) / 2);
    for (const b of ground.buildings) { const at = ground.door(b); this.#carve([at], DOOR, (p) => Math.hypot(p[0] - at[0], p[1] - at[1])); }
    // A tunnel comes up somewhere, and that has to be a place as well.
    for (const t of ground.tunnels) { const at = t.points.at(-1); this.#carve([at], DOOR, (p) => Math.hypot(p[0] - at[0], p[1] - at[1])); this.#joined(at); }
    for (const h of ground.hexes) if (HALLS[h.kind]) this.#carve([h.hub], HALLS[h.kind], (p) => Math.hypot(p[0] - h.hub[0], p[1] - h.hub[1]));
    this.#shape(); this.#flood();
    // Between houses that stand close there may be a gap finer than the squares of the plan. If there is none at all, a way is cut.
    const stuck = () => ground.buildings.map((b) => ground.door(b)).filter((at) => !this.isIn(at)), left = stuck().filter((at) => !this.#squeezed(at));
    if (left.length) { for (const at of left) this.#joined(at); this.#flood(); for (const at of stuck()) this.#squeezed(at); }
  }
  /** A straight way from a spot to the nearest road or track that neither water nor a house lies across. */
  #joined(at) {
    const ends = this.ground.ways.flatMap((w) => walkAlong(w.points, 3).map((x) => x.at)).map((to) => ({ to, away: Math.hypot(to[0] - at[0], to[1] - at[1]) })).filter((e) => e.away < 160).sort((a, b) => a.away - b.away);
    const isFree = (p) => this.#isDry(p) && !this.ground.buildings.some((b) => Math.abs(b.at[0] - p[0]) < 25 && Math.abs(b.at[1] - p[1]) < 25 && toBox(b, p) < 1) && !this.ground.yards.some((y) => Math.abs(y.at[0] - p[0]) < 25 && Math.abs(y.at[1] - p[1]) < 25 && toBox(y, p) < 0.6);
    const best = ends.find(({ to, away }) => { for (let k = 1; k < away; k++) if (!isFree([at[0] + ((to[0] - at[0]) * k) / away, at[1] + ((to[1] - at[1]) * k) / away])) return false; return true; });
    if (best) this.#carve([at, best.to], WAYS.track + 1, (p) => toSegment(p, at, best.to).away);
  }

  #place(i, j) { return [i * CELL - this.reach, j * CELL - this.reach]; }
  /** Opens everything nearer than `half` to a shape: `away` measures it, and `points` with `more` say where it is. */
  #carve(points, half, away, more = 0) {
    const pad = half + more + this.rough + SOLID, lo = [0, 1].map((k) => Math.max(0, Math.floor((Math.min(...points.map((p) => p[k])) - pad + this.reach) / CELL))), hi = [0, 1].map((k) => Math.min(this.n - 1, Math.ceil((Math.max(...points.map((p) => p[k])) + pad + this.reach) / CELL)));
    for (let j = lo[1]; j <= hi[1]; j++) for (let i = lo[0]; i <= hi[0]; i++) {
      const p = this.#place(i, j), d = away(p) - half, k = j * this.n + i;
      if (d < this.field[k]) this.field[k] = d;
    }
  }
  /** The rough of the rock, and the outer hull. */
  #shape() {
    const { field, n, seed, rough } = this, { wild } = this.ground;
    // Only where the last hex ends is there a hull. Between two hexes of the place there is nothing: a way goes straight on.
    const beyond = [...new Set(this.ground.hexes.flatMap((h) => beside(h.id)))].filter((id) => !wild.isHome(id)).map((id) => middle(...id.split(",").map(Number)));
    const outBy = (p) => { const out = wild.outBy(p); return out > 0 ? out : Math.max(...beyond.map((c) => insideHex(c, p))); };
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i; if (field[k] >= SOLID) continue;
      const p = this.#place(i, j);
      // Only ever wider, so that nothing is walled up by it.
      if (rough) field[k] -= rough * noise(seed, p[0] / 7, p[1] / 7) + rough * 0.8 * noise(seed + 1, p[0] / 23, p[1] / 23);
      field[k] = Math.max(field[k], outBy(p) + HULL);
    }
  }
  /** Everything one can walk to from the town. */
  #flood() {
    const { field, reached, n, ground } = this;
    const at = ground.hexes.find((h) => h.kind === "town").hub, k0 = this.#index(at), open = [k0], isOpen = (k) => { const p = this.#place(k % n, Math.floor(k / n)); return field[k] < -SPACE && this.#isDry(p) && !ground.buildings.some((b) => Math.abs(b.at[0] - p[0]) < 25 && Math.abs(b.at[1] - p[1]) < 25 && toBox(b, p) < 0.5); };
    const spread = () => { while (open.length) { const k = open.pop(); for (const q of [k - 1, k + 1, k - n, k + n]) if (!reached[q] && isOpen(q)) { reached[q] = 1; open.push(q); } } };
    reached[k0] = 1; spread();
    // A narrow bridge may fall between the squares of the plan. A way can be walked from one end to the other, whatever they say.
    const lines = (ground.halls ?? ground.ways).map((w) => walkAlong(w.points, 1).map((x) => this.#index(x.at)));
    for (let grew = true; grew;) { grew = false; for (const line of lines) if (line.some((k) => reached[k])) for (const k of line) if (!reached[k] && field[k] < -SPACE) { reached[k] = 1; open.push(k); grew = true; } spread(); }
  }
  #isFree(p) { return this.at(p) < -SPACE && this.#isDry(p) && !this.ground.buildings.some((b) => Math.abs(b.at[0] - p[0]) < 25 && Math.abs(b.at[1] - p[1]) < 25 && toBox(b, p) < 0.5); }
  /** Looks for a way out of a corner by half paces, and marks it as one that can be walked. Gives whether there was one. */
  #squeezed(at) {
    const STEP = 0.4, MOST = 40, from = new Map([["0,0", null]]), open = [[0, 0]];
    for (let k = 0; k < open.length; k++) {
      const [i, j] = open[k], p = [at[0] + i * STEP, at[1] + j * STEP], q = this.#index(p);
      if (k && this.reached[q] && this.isIn(p)) { for (let key = `${i},${j}`; key; key = from.get(key)) { const [a, b] = key.split(",").map(Number); this.reached[this.#index([at[0] + a * STEP, at[1] + b * STEP])] = 1; } return true; }
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const key = `${i + a},${j + b}`; if (from.has(key) || Math.hypot(i + a, j + b) * STEP > MOST || !this.#isFree([p[0] + a * STEP, p[1] + b * STEP])) continue; from.set(key, `${i},${j}`); open.push([i + a, j + b]); }
    }
    return false;
  }
  #isDry(p) {
    const near = (this.wet ??= this.ground.creek.map((c) => ({ ...c, x: [Math.min(c.a[0], c.b[0]) - 12, Math.max(c.a[0], c.b[0]) + 12], y: [Math.min(c.a[1], c.b[1]) - 12, Math.max(c.a[1], c.b[1]) + 12] }))).filter((c) => p[0] > c.x[0] && p[0] < c.x[1] && p[1] > c.y[0] && p[1] < c.y[1]);
    return !near.some((c) => toSegment(p, c.a, c.b).away - c.width / 2 <= WATER) || this.ground.isOnBridge(p);
  }
  #index([x, y]) { return Math.round((y + this.reach) / CELL) * this.n + Math.round((x + this.reach) / CELL); }

  /** Metres from a spot to the wall, below nought inside the place. */
  at([x, y]) {
    const u = (x + this.reach) / CELL, v = (y + this.reach) / CELL, i = Math.floor(u), j = Math.floor(v), { field, n } = this;
    if (!(i >= 0 && j >= 0 && i < n - 1 && j < n - 1)) return SOLID;
    const s = u - i, t = v - j, k = j * n + i; return (field[k] * (1 - s) + field[k + 1] * s) * (1 - t) + (field[k + n] * (1 - s) + field[k + n + 1] * s) * t;
  }
  /** Whether somebody may stand at a spot: clear of the walls, and where one can walk to. */
  isIn(p) { if (this.at(p) > -SPACE + 0.05) return false; const u = Math.floor((p[0] + this.reach) / CELL), v = Math.floor((p[1] + this.reach) / CELL); return [[0, 0], [1, 0], [0, 1], [1, 1]].some(([a, b]) => this.reached[(v + b) * this.n + u + a]); }
  /** Whether nothing solid stands between two spots. */
  sees(a, b) { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])); for (let k = 1; k < n; k++) if (this.at([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]) > 0) return false; return true; }

  /** The walls of one hex as short lines, each with the open side on its left, in whole centimetres. */
  walls(centre) {
    const { n, field } = this, out = [], half = 292, from = centre.map((c) => Math.max(0, Math.floor((c - half + this.reach) / CELL))), to = centre.map((c) => Math.min(n - 2, Math.ceil((c + half + this.reach) / CELL)));
    for (let j = from[1]; j <= to[1]; j++) for (let i = from[0]; i <= to[0]; i++) {
      const k = j * n + i, f = [field[k], field[k + 1], field[k + n + 1], field[k + n]]; let bits = 0; f.forEach((v, q) => { if (v < 0) bits |= 1 << q; });
      if (!bits || bits === 15 || insideHex(centre, this.#place(i + 0.5, j + 0.5)) < 0) continue;
      const spots = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], cut = (a) => { const b = (a + 1) % 4, t = f[a] / (f[a] - f[b]); return this.#place(spots[a][0] + (spots[b][0] - spots[a][0]) * t, spots[a][1] + (spots[b][1] - spots[a][1]) * t).map((v) => Math.round(v * 100)); };
      // Along each side that goes from open to solid the line begins, and it ends where one goes back.
      const leave = [0, 1, 2, 3].filter((a) => f[a] < 0 && f[(a + 1) % 4] >= 0), enter = [0, 1, 2, 3].filter((a) => f[a] >= 0 && f[(a + 1) % 4] < 0);
      for (const a of leave) { const b = enter.length === 1 ? enter[0] : enter.find((e) => e === (a + 1) % 4) ?? enter[0]; out.push([...cut(a), ...cut(b)]); }
    }
    return out;
  }
}
export const CHANNEL = LEVEL;

/** All there is to stand on at sea: a deck, eleven metres by four and a half, with water all round. It answers as a closed place does. */
const LONG = 11, WIDTH = 4.5;
export class Deck {
  constructor() { Object.assign(this, { long: LONG, width: WIDTH }); }
  at([x, y]) { return Math.max(Math.abs(x) - LONG / 2, Math.abs(y) - WIDTH / 2); }
  isIn(p) { return this.at(p) < -SPACE + 0.05; }
  /** The spot on deck closest to anywhere. */
  nearest([x, y]) { const [i, j] = [LONG / 2 - SPACE - 0.1, WIDTH / 2 - SPACE - 0.1]; return [Math.max(-i, Math.min(i, x)), Math.max(-j, Math.min(j, y))]; }
  sees() { return true; }
  walls([cx, cy]) { const [x, y] = [LONG * 50, WIDTH * 50]; return cx || cy ? [] : [[-x, -y, x, -y], [x, -y, x, y], [x, y, -x, y], [-x, y, -x, -y]]; }
}

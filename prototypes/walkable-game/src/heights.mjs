// The lie of the land: the builder's own heights on a grid, with level ground made for houses, yards and
// bridges. Whatever stands out of doors stands on this, on the page and in the game alike.
import { clamp, cm, distance as far, toBox, toSegment } from "../../walkable-tests/world/src/geometry.js";
import { groundAt } from "../../walkable-tests/world/src/sketch.js";

export const CELL = 5;
const MOST = 400_000;
const FLAT = 4, BLEND = 14, BANK = 0.3, EYE = 1.6;

export class Heights {
  constructor(ground) {
    Object.assign(this, { ground, grid: new Map() });
    const sk = ground.world.sketch;
    this.pads = this.level([...ground.buildings, ...ground.delves], ground.yards, ground.ways, (p) => groundAt(sk, p));
    this.outer = new WeakMap();
  }

  /** Level places for houses, yards and the ends of bridges. `h` is the natural height. */
  level(buildings, yards, ways, h) {
    const { ground } = this, mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
    // A house and its yard share one level, so that the back door opens onto the yard.
    const pads = buildings.map((b) => {
      const yard = yards.find((y) => y.id.split("/")[0] === b.id), boxes = yard ? [b, yard] : [b], step = ground.door(b);
      return { at: b.at, reach: Math.max(b.w, b.d) + (yard ? yard.w + yard.d : 0) + BLEND, level: mean([h(b.at), h(ground.door(b))]), away: (p) => Math.min(far(p, step) - 1, ...boxes.map((x) => toBox(x, p))) };
    });
    for (const w of ways) for (const b of w.bridges) pads.push({ at: b.from, reach: 40, level: Math.max(h(b.from), h(b.to)), away: (p) => toSegment(p, b.from, b.to).away });
    return pads;
  }

  /** The natural height of a spot and the level places near it: the first region's own inside it, and those of the hexes round it beyond. */
  lie(p) {
    const { ground } = this, { wild } = ground;
    if (wild.outBy(p) <= 0) return { natural: groundAt(ground.world.sketch, p), pads: this.pads };
    const near = ground.around(p), natural = (q) => wild.height(q, near.plans);
    const of = (hex) => { if (!this.outer.has(hex)) { const plans = ground.around(hex.centre).plans; this.outer.set(hex, this.level([...hex.built.buildings, ...(hex.built.delves ?? [])], hex.built.yards, [...hex.paths, ...hex.built.tracks], (q) => wild.height(q, plans))); } return this.outer.get(hex); };
    return { natural: natural(p), pads: near.plans.flatMap(of) };
  }

  /** The height at a crossing of the grid. */
  node(i, j) {
    if (this.ground.closed) return 0;
    const key = i * 4_000_037 + j, known = this.grid.get(key);
    if (known !== undefined) return known;
    if (this.grid.size > MOST) this.grid.clear();
    const p = [i * CELL, j * CELL], { natural, pads } = this.lie(p);
    let most = 0, sum = 0, weight = 0;
    for (const pad of pads) {
      if (Math.abs(pad.at[0] - p[0]) > pad.reach || Math.abs(pad.at[1] - p[1]) > pad.reach) continue;
      const away = Math.max(0, pad.away(p));
      if (away >= BLEND) continue;
      const t = 1 - clamp((away - FLAT) / (BLEND - FLAT), 0, 1), w = 1 / (away + 0.3) ** 3;
      most = Math.max(most, t * t * (3 - 2 * t)); sum += w * pad.level; weight += w;
    }
    const height = cm(Math.max(this.bank(p), weight ? natural + (sum / weight - natural) * most : natural));
    this.grid.set(key, height);
    return height;
  }

  /** Beside water the ground always stands above it, whatever has been levelled there. */
  bank(p) {
    // Beside a fall it is the water right there that counts, and not what stands higher up the slope.
    let least = -Infinity, near = Infinity; const isSteep = this.ground.isSteepCountry(p);
    for (const c of this.ground.around(p).creek) {
      if (Math.abs(c.a[0] - p[0]) > 40 || Math.abs(c.a[1] - p[1]) > 40) continue;
      const { t, away } = toSegment(p, c.a, c.b);
      if (away >= c.width / 2 + CELL * 2 || (isSteep && away >= near)) continue;
      const over = c.a[2] + (c.b[2] - c.a[2]) * t + BANK; near = away; least = isSteep ? over : Math.max(least, over);
    }
    return least;
  }

  /** The height anywhere. Each square is two flat triangles, just as the page draws it. */
  at([x, y]) {
    const i = Math.floor(x / CELL), j = Math.floor(y / CELL), u = x / CELL - i, v = y / CELL - j, b = this.node(i + 1, j), c = this.node(i, j + 1);
    if (u + v <= 1) { const a = this.node(i, j); return a + (b - a) * u + (c - a) * v; }
    const d = this.node(i + 1, j + 1);
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }

  /** How steep the ground is there: metres up for each metre along, the steepest way. The same on the page, triangle by triangle. */
  slope([x, y]) {
    const i = Math.floor(x / CELL), j = Math.floor(y / CELL), b = this.node(i + 1, j), c = this.node(i, j + 1);
    if (x / CELL - i + y / CELL - j <= 1) { const a = this.node(i, j); return Math.hypot(b - a, c - a) / CELL; }
    const d = this.node(i + 1, j + 1); return Math.hypot(d - c, d - b) / CELL;
  }

  /** Whether somebody standing at a could see something so high at b, or a hill is in the way. */
  sees(a, b, high) {
    if (this.ground.hollow && !this.ground.hollow.sees(a, b)) return false;
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.ceil(long / CELL), from = this.at(a) + EYE, to = this.at(b) + high;
    for (let k = 1; k < n; k++) { const t = k / n; if (this.at([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]) > from + (to - from) * t) return false; }
    return true;
  }

  /** The grid round one hex, a little over its edges, in centimetres. */
  sheet([cx, cy]) {
    const i0 = Math.floor((cx - 300) / CELL), j0 = Math.floor((cy - 300) / CELL), n = Math.ceil(600 / CELL) + 1, h = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h.push(Math.round(this.node(i0 + i, j0 + j) * 100));
    return { cell: CELL, i0, j0, n, h };
  }
}

// The land beyond the first region, which never ends. It is worked out one hex at a time, when somebody comes near, and
// forgotten again when they have gone: every hex follows from the seed and from where it is, never from the way one came,
// so it is the same whenever it is seen. Water, roads and heights are agreed at the edges that hexes share.
import { Grid, clamp, cm, direction, distance as far, hash, lerp, noise, point, random, round, route, segments, simplify, toSegment } from "../../walkable-tests/world/src/geometry.js";
import { build } from "../../walkable-tests/world/src/hex.js";
import { ACROSS, box, bridge, centre, groundAt, hexName, insideHex } from "../../walkable-tests/world/src/sketch.js";

const STEPS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]], ROWS = ACROSS * 0.8660254037844386;
const smooth = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
/** How far out the first region still shapes the land, and how many hexes there are to a town. */
const DAY_WALK = 60;
const BLEND = 700, CELL = 9, CLEAR = 5, KEPT = 90;
const WATER = 1, BANK = 2, PATH = 4, SHORE = 0.6, SPOT = 16, LONGEST_BRIDGE = 30;
const edgeName = (a, b) => [a, b].sort().join("|"), parse = (id) => id.split(",").map(Number);
/** One name to a hex: "0,1", and never "00,01". */
export const isHexName = (id) => /^(0|-?[1-9]\d{0,4}),(0|-?[1-9]\d{0,4})$/.test(id);
/** How far from the middle of a lake its water may reach. */
export const reachOf = (pool) => Math.round(pool.r * 1.32 + 12);

/** The hex a point lies in, as [q, r]. */
export function hexOf([x, y]) {
  const r = y / ROWS, q = x / ACROSS - r / 2, s = -q - r; let [i, j, k] = [q, r, s].map(Math.round);
  const [di, dj, dk] = [Math.abs(i - q), Math.abs(j - r), Math.abs(k - s)];
  if (di > dj && di > dk) i = -j - k; else if (dj > dk) j = -i - k;
  return [i + 0, j + 0];
}
export const beside = (id) => { const [q, r] = parse(id); return STEPS.map(([a, b]) => hexName(q + a, r + b)); };
const ring = ([q, r], [i, j]) => (Math.abs(q - i) + Math.abs(r - j) + Math.abs(q + r - i - j)) / 2;

/** Names for the towns of a world that has not said how its own sound. */
const PLAIN_HOUSES = { starts: ["Bird", "Bush", "Clay", "Fern", "Hare", "Hedge", "Pine", "Sand", "Reed", "Stone"], ends: ["brook", "corner", "end", "foot", "gap", "hollow", "ridge", "rise", "side", "top"] }, HOUSES_BY = ["", "Upper ", "Nether ", "Little ", "Old ", "Far "];
const PLAIN_NAMES = { starts: ["Far", "High", "Low", "New", "Old", "East", "West", "North", "South", "Broad", "Clear", "Green", "White", "Red", "Good", "Long"], ends: ["ford", "ton", "bridge", "stead", "field", "wood", "hill", "water", "gate", "well", "moor", "church"] }, FEWEST = 100;

/** A share of a long list for each place, by where it is, so that no two places anywhere near each other have the same. */
export function unique(list, [i, j], n = 1) {
  const shares = Math.max(1, Math.floor(list.length / n)), wide = Math.max(1, Math.floor(Math.sqrt(shares))), high = Math.max(1, Math.floor(shares / wide)), mod = (a, by) => ((a % by) + by) % by, k = mod(i, wide) + mod(j, high) * wide;
  return list.slice(k * n, k * n + n);
}

/** Keeps the last few things worked out, by name. Whatever is dropped comes out the same when it is asked for again. */
export class Memo {
  constructor(most) { Object.assign(this, { most, map: new Map() }); }
  get(key, make) {
    if (this.map.has(key)) return this.map.get(key);
    const made = make(); this.map.set(key, made);
    if (this.map.size > this.most) this.map.delete(this.map.keys().next().value);
    return made;
  }
}

export class Wild {
  /** `home` is the sketch of the first region, and `words` what the world calls things out here. */
  constructor(recipe, home, words = {}, spared = null) {
    /** Kinds of house that somebody at home lives by or quarrels over. None like them stands within a day's walk. */
    this.spared = spared ?? new Set();
    // A story from before lone houses had names keeps them as they were, keys and all.
    this.isNamed = spared !== null;
    Object.assign(this, { recipe, home, words, seed: home.seed, homes: new Set(home.hexes.map((h) => h.id)), levels: new Memo(20_000), plans: new Memo(600), hexes: new Memo(KEPT), roads: new Memo(200), sites: new Memo(400), flows: new Memo(20_000) });
    const end = home.creek[0].points.at(-1), before = home.creek[0].points.at(-2), run = far(end, before) || 1, on = [end[0] + (end[0] - before[0]) / run, end[1] + (end[1] - before[1]) / run];
    /** Where the first region's creek leaves it, which is fixed: the hex it runs into, and how high the water stands there. */
    this.outlet = { at: end.slice(0, 2), water: end[2], width: home.creek[0].width, hex: this.outside(on) };
    this.gates = home.exits.map((e) => ({ at: e.at, cls: e.cls, to: e.to, hex: beside(e.hex)[e.step] })).filter((e) => !this.homes.has(e.hex));
    this.near = this.neighbours();
  }
  outside(p) { const ids = [hexName(...hexOf(p)), ...beside(hexName(...hexOf(p)))]; return ids.filter((id) => !this.homes.has(id)).sort((a, b) => far(centre(...parse(a)), p) - far(centre(...parse(b)), p))[0]; }
  isHome(id) { return this.homes.has(id); }

  // --- The lie of the land ---

  /** Metres outside the first region; 0 or less within it. */
  outBy(p) { const c = far(p, [0, 0]); return c > 2200 ? c : -Math.max(...this.home.hexes.map((h) => insideHex(h.centre, p))); }
  /** The height of the land before any water has cut into it. Below nought it is under the sea. */
  land(p) {
    const s = this.seed, out = this.outBy(p), n = (name, wide) => noise(hash(s, name), p[0] / wide, p[1] / wide) - 0.5, away = far(p, [0, 0]);
    // The first region stands well inland; from some way out, the sea may be anywhere.
    const inland = 34 * (1 - smooth((away - 2500) / 5000)), own = 16 + inland + 130 * n("continent", 9000) + 44 * n("country", 2300) + 9 * (noise(hash(s, "hills"), p[0] / 160, p[1] / 160) - 0.35);
    if (out >= BLEND) return own;
    const inner = groundAt(this.home, p);
    return out <= 0 ? inner : inner + (own - inner) * smooth(out / BLEND);
  }

  // --- Water ---

  heart(id) { const rng = random(this.seed, "heart", id), [ux, uy] = direction(rng), r = rng.between(10, 60), c = centre(...parse(id)); return [c[0] + ux * r, c[1] + uy * r]; }
  /** How high water stands in the middle of a hex, if there is any. It is nought where the sea is. */
  level(id) {
    return this.levels.get(id, () => { const own = Math.max(0, this.land(this.heart(id)) - 2.2); return cm(id === this.outlet.hex ? Math.min(own, Math.max(0, this.outlet.water - 1.5)) : own); });
  }
  isSea(id) { return this.land(this.heart(id)) < 0.5 && !this.homes.has(id); }
  /** The neighbour that a hex drains into, or null at the bottom of a hollow and at sea. */
  drains(id) {
    if (this.isSea(id)) return null;
    const low = beside(id).filter((n) => !this.homes.has(n)).sort((a, b) => this.level(a) - this.level(b) || (a < b ? -1 : 1))[0];
    return this.level(low) < this.level(id) - 0.2 || (this.isSea(low) && this.level(id) >= 0) ? low : null;
  }
  /** How many springs feed the water that leaves a hex. Every hex drains into a lower one, so this always ends. */
  flow(id) {
    return this.flows.get(id, () => {
      const own = random(this.seed, "spring", id)() < 0.1 && this.level(id) > 4 ? 1 : 0, from = id === this.outlet.hex ? 2 : 0;
      return own + from + this.feeders(id).reduce((n, x) => n + this.flow(x), 0);
    });
  }
  feeders(id) { return beside(id).filter((n) => !this.homes.has(n) && this.drains(n) === id); }
  widthOf(flow) { return cm(Math.min(9, 2.6 + 0.9 * flow)); }

  /** A point on the edge two hexes share, the same from either side. Water takes one half of it and roads the other. */
  crossing(a, b, isWay) {
    const [first, last] = [a, b].sort(), rng = random(this.seed, "edge", first, last), side = rng() < 0.5 ? -1 : 1, wet = rng.between(15, 70), dry = rng.between(45, 90), [p, q] = [centre(...parse(first)), centre(...parse(last))], [ux, uy] = [(q[0] - p[0]) / ACROSS, (q[1] - p[1]) / ACROSS], shift = isWay ? -side * dry : side * wet;
    return [(p[0] + q[0]) / 2 - uy * shift, (p[1] + q[1]) / 2 + ux * shift];
  }
  /** How high the water stands where it passes from one hex to a lower one. */
  passing(a, b) { const at = this.crossing(a, b, false), [hi, lo] = [this.level(a), this.level(b)]; return cm(Math.max(lo, Math.min((hi + lo) / 2, this.land(at) - 0.5))); }

  /** The water of one hex: its stretches of creek, and the lake at the bottom of a hollow. */
  water(id) {
    const out = { creek: [], pool: null }, flow = this.flow(id), heart = this.heart(id), mid = this.level(id), to = this.drains(id), isSea = this.isSea(id);
    if (!flow) return out;
    const lay = (from, end, width, name) => {
      const run = far(from, end), n = Math.max(2, Math.round(run / 14)), [ux, uy] = [(end[0] - from[0]) / run, (end[1] - from[1]) / run], bent = [];
      for (let k = 0; k <= n; k++) { const t = k / n, off = (noise(hash(this.seed, "bend", id, name), t * 3.5, 0.5) - 0.5) * 2 * t * (1 - t) * run * 0.55; bent.push([from[0] + (end[0] - from[0]) * t - uy * off, from[1] + (end[1] - from[1]) * t + ux * off, from[2] + (end[2] - from[2]) * t]); }
      let points = bent.map((p) => p.map(cm));
      // A creek ends where the sea or a lake begins.
      const wet = !isSea && !out.pool ? -1 : points.findIndex((p) => this.land(p) < 0.3 || (out.pool && far(p, out.pool.at) < this.rim(out.pool, p) - 6));
      if (wet >= 0) points = points.slice(0, wet + 1);
      if (points.length > 1) out.creek.push({ id: `creek:${id}:${name}`, width, points });
    };
    if (!to && !isSea) out.pool = { at: point(heart), level: mid, r: cm(random(this.seed, "pool", id).between(60, 125)), id };
    for (const f of this.feeders(id)) lay([...this.crossing(f, id, false), this.passing(f, id)], [...heart, mid], this.widthOf(this.flow(f)), f);
    if (id === this.outlet.hex) lay([...this.outlet.at, this.outlet.water], [...heart, mid], this.outlet.width, "home");
    if (to) lay([...heart, mid], [...this.crossing(id, to, false), this.passing(id, to)], this.widthOf(flow), "on");
    return out;
  }
  /** How far a lake reaches in the direction of a point. Its shore wanders in and out. */
  rim(pool, p) { const d = far(p, pool.at) || 1, u = (p[0] - pool.at[0]) / d, v = (p[1] - pool.at[1]) / d; return pool.r * (0.72 + 0.6 * noise(hash(this.seed, "shore", pool.id), 5 + u * 1.7, 5 + v * 1.7)); }

  // --- What the land is, and where people settled ---

  /** One town to every so many hexes, on dry land and never close to the first region. Null where there is nowhere for one. */
  site(ci, cj) {
    return this.sites.get(`${ci},${cj}`, () => {
      if (!ci && !cj) return null;
      const rng = random(this.seed, "town", ci, cj);
      for (let n = 0; n < 8; n++) {
        const q = ci * CELL + rng.whole(-3, 3), r = cj * CELL + rng.whole(-3, 3), id = hexName(q, r);
        if (ring([q, r], [0, 0]) > CLEAR + 1 && this.land(centre(q, r)) > 5 && !beside(id).some((x) => this.isSea(x)) && this.drains(id)) return id;
      }
      return null;
    });
  }
  /** Towns that a road out of the first region leads to keep the names that its people know them by. */
  neighbours() {
    const out = new Map(), names = new Map(), around = STEPS.map(([a, b]) => this.site(a, b)).filter(Boolean), turn = (p) => (g) => (g.at[0] * p[0] + g.at[1] * p[1]) / (far(g.at, [0, 0]) * far(p, [0, 0]) || 1);
    for (const g of this.gates) {
      const towns = around.filter((id) => !names.has(id)).sort((a, b) => turn(centre(...parse(b)))(g) - turn(centre(...parse(a)))(g));
      for (const id of towns) { const way = this.find(g.hex, id); if (way) { names.set(id, g.to); out.set(g, way); break; } }
    }
    return { ways: out, names };
  }
  townName(id) {
    if (this.near.names.has(id)) return this.near.names.get(id);
    // Every name is used once before any is used again, so that no two towns within some days' walk share one, or the keys to it.
    const { starts, ends } = this.words.towns ?? PLAIN_NAMES, taken = new Set(this.near.names.values());
    this.names ??= random(this.seed, "town names").shuffle(starts.flatMap((a) => ends.map((b) => `${a}${b}`))).filter((n) => !taken.has(n));
    return unique(this.names, this.cellOf(id))[0];
  }
  /** A lone house goes by the name of the place it stands at. */
  houseName(id, n) {
    const { starts, ends } = this.words.houses ?? PLAIN_HOUSES;
    this.houses ??= random(this.seed, "house names").shuffle(starts.flatMap((a) => ends.map((b) => `${a}${b}`)));
    return `${HOUSES_BY[Math.min(n, HOUSES_BY.length - 1)]}${unique(this.houses, parse(id))[0]}`;
  }
  cellOf(id) { const [q, r] = parse(id); return [Math.round(q / CELL), Math.round(r / CELL)]; }
  isTown(id) { return !this.isShut && this.site(...this.cellOf(id)) === id; }
  kind(id) {
    if (this.isSea(id)) return "sea";
    if (this.isTown(id)) return "town";
    const [x, y] = centre(...parse(id)), rng = random(this.seed, "kind", id);
    if (beside(id).some((n) => this.isTown(n)) && rng() < 0.7) return "farmland";
    const wet = noise(hash(this.seed, "wet"), x / 2600, y / 2600), high = this.land([x, y]);
    if (wet > 0.42 && wet < 0.5 && high < 45 && rng() < 0.6) return "farmland";
    return wet + (high > 50 ? -0.2 : 0) < 0.42 ? "heath" : "forest";
  }

  // --- Roads and paths ---

  /** The way a road takes from hex to hex, over dry land and round the first region. */
  find(from, to) {
    const goal = parse(to), best = new Map([[from, 0]]), back = new Map(), open = [[0, from]], done = new Set();
    while (open.length && done.size < 900) {
      open.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : 1));
      const [, id] = open.shift();
      if (done.has(id)) continue;
      if (id === to) { const way = [id]; while (back.has(way[0])) way.unshift(back.get(way[0])); return way; }
      done.add(id);
      for (const n of beside(id)) {
        if (this.homes.has(n) || done.has(n) || (n !== to && (this.land(centre(...parse(n))) < 3 || this.isSea(n)))) continue;
        const cost = best.get(id) + 1 + Math.abs(this.level(n) - this.level(id)) / 12 + 0.5 * random(this.seed, "going", n)();
        if (cost < (best.get(n) ?? Infinity)) { best.set(n, cost); back.set(n, id); open.push([cost + ring(parse(n), goal) * 0.9, n]); }
      }
    }
    return null;
  }
  /** Every pair of hexes that a road joins, among the towns round one of them. */
  joined([ci, cj]) {
    return this.roads.get(`${ci},${cj}`, () => {
      const out = new Set(), from = this.site(ci, cj);
      for (const [a, b] of STEPS.slice(0, 3)) {
        const to = this.site(ci + a, cj + b);
        // Not every town is joined to every other, or the land would be all roads.
        if (from && to && random(this.seed, "road", ci, cj, a, b)() < 0.75) (this.find(from, to) ?? []).forEach((id, i, way) => { if (i) out.add(edgeName(way[i - 1], id)); });
      }
      return out;
    });
  }
  /** Whether a road or a path passes between two neighbours: "road", "path" or null. */
  way(a, b) {
    const name = edgeName(a, b), [ci, cj] = this.cellOf(a);
    for (const w of this.near.ways) if (w[1].some((id, i, way) => i && edgeName(way[i - 1], id) === name)) return w[0].cls;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) if (this.joined([ci + i, cj + j]).has(name)) return "road";
    return random(this.seed, "path", name)() < 0.26 && ![a, b].some((id) => this.isSea(id) || this.land(centre(...parse(id))) < 2) ? "path" : null;
  }

  /** What everybody must agree on about a hex before anything is built in it: its kind, water and ways. */
  plan(id) {
    return this.plans.get(id, () => {
      const [q, r] = parse(id), c = centre(q, r), { creek, pool } = this.water(id), out = { id, q, r, centre: point(c), kind: this.kind(id), only: [], hub: null, creek, pool, paths: [] };
      if (out.kind === "sea") return out;
      const wetlands = this.wetlands(out), all = [...creek.flatMap((x) => segments(x.points).map(([a, b]) => ({ a, b, half: x.width / 2 }))), ...wetlands], grid = new Grid(box(c, 18), 6), rng = random(this.seed, "ways", id);
      for (const { a, b, half } of all) { grid.stroke([a, b], half + 16, BANK); grid.stroke([a, b], half + 4, WATER); }
      out.wetlands = wetlands;
      for (let i = 0; i < 180 && !out.hub; i++) { const [ux, uy] = direction(rng), d = rng.between(0, 60 + i), p = [c[0] + ux * d, c[1] + uy * d]; if (!(grid.at(...p) & BANK)) out.hub = point(p); }
      if (!out.hub) return out;
      const ends = [...beside(id).flatMap((n) => { const cls = this.homes.has(n) ? null : this.way(id, n); return cls ? [{ name: n, cls, at: this.crossing(id, n, true) }] : []; }), ...this.gates.filter((g) => g.hex === id && this.near.ways.has(g)).map((g) => ({ name: "home", cls: g.cls, at: g.at }))].sort((a, b) => (a.cls === b.cls ? (a.name < b.name ? -1 : 1) : a.cls === "road" ? -1 : 1));
      const bumps = hash(this.seed, "bumps", id), goal = grid.index(...out.hub);
      for (const e of ends) for (let attempt = 0; attempt < 8; attempt++) {
        const found = route(grid, e.at, (k) => {
          const f = grid.cells[k], p = grid.place(k), inBy = insideHex(c, p);
          if (inBy < -12) return 0;
          return (1 + 1.6 * noise(bumps, p[0] / 70 + attempt * 31, p[1] / 70) + (inBy < 12 ? 6 : 0)) * (f & WATER ? 14 + attempt * 14 : f & BANK ? 3 : f & PATH ? 0.55 : 1);
        }, (k) => k === goal), raw = found && [e.at, ...found.slice(1, -1), out.hub], wide = e.cls === "road" ? 5 : 2.5, line = raw && bridge(round(simplify(raw, 4), 2).map(point), wide, all);
        if (!line || line.bridges.some((b) => far(b.from, b.to) > LONGEST_BRIDGE)) continue;
        out.paths.push({ id: `${e.cls}:${id}>${e.name}`, cls: e.cls, width: wide, ends: [id, e.name], points: line.points, bridges: line.bridges });
        grid.stroke(line.points, 4, PATH);
        break;
      }
      return out;
    });
  }
  /** Lakes and shallows as spots of water a few paces across, for whatever has to keep out of them. */
  wetlands({ centre: c, pool }) {
    const out = [], [x0, y0, x1, y1] = box(c, 10), isWet = (p) => this.land(p) < SHORE + 1 || (pool && far(p, pool.at) < this.rim(pool, p) + 4);
    // Each row of spots that lie side by side is one stretch.
    for (let y = y0; y <= y1; y += SPOT) { let from = null; for (let x = x0; x <= x1 + SPOT; x += SPOT) { const is = x <= x1 && isWet([x, y]); if (is) from ??= x; else if (from !== null) { out.push({ a: [from, y], b: [x - SPOT + 0.1, y], half: SPOT * 0.75 }); from = null; } } }
    return out;
  }

  /** Everything in a hex. It is only made when somebody is near enough to need it. */
  hex(id) {
    return this.hexes.get(id, () => {
      const plan = this.plan(id), { spec, only } = this.built(plan), none = { id, kind: plan.kind, ground: `ground:${id}`, buildings: [], yards: [], places: [], tracks: [], tunnels: [], links: [], scatter: [], hidden: [], ways: [] };
      if (plan.kind === "sea" || !spec) return { ...plan, built: none };
      const wet = plan.wetlands.map(({ a, b, half }) => ({ width: half * 2, points: [a, b] })), hub = plan.hub ?? plan.centre;
      // Nobody lives where no way leads, and looking for one would take for ever.
      const recipe = plan.paths.length ? this.recipe : { ...this.recipe, kinds: { ...this.recipe.kinds, [plan.kind]: { ...spec, buildings: [], open: [] } } };
      let made = none;
      // Now and then a track would cross a lake by a bridge nobody could have built. Then the hex is drawn again.
      for (let salt = 0; salt < 6; salt++) {
        const seed = salt ? `${this.seed}/${salt}` : this.seed;
        made = build(recipe, { seed, hexes: [{ ...plan, hub, only: plan.paths.length ? only : [] }], creek: [...plan.creek, ...wet], paths: plan.paths }, id); made.seed = seed;
        if (!made.tracks.some((t) => t.bridges.some((b) => far(b.from, b.to) > LONGEST_BRIDGE))) break;
      }
      const town = plan.kind === "town" ? this.townName(id) : null;
      for (const b of made.buildings) Object.assign(b, { isWild: true, town, seed: made.seed, own: town || !this.isNamed ? null : this.houseName(id, made.buildings.indexOf(b)) });
      return { ...plan, built: made };
    });
  }
  /** A single house of a rarer sort stands here and there in the wild, as it does in the first region. */
  built({ id, kind }) {
    const spec = this.recipe.kinds[kind], rng = random(this.seed, "only", id), ones = (spec?.buildings ?? []).map((b, i) => (b.how_many === "one" ? i : -1)).filter((i) => i >= 0 && !(this.spared.has(spec.buildings[i].kind) && ring(parse(id), [0, 0]) < DAY_WALK));
    return { spec, only: kind !== "town" && ones.length && rng() < 0.12 ? [rng.pick(ones)] : [] };
  }

  // --- The ground as it is walked on ---

  /** The height out here, with banks beside the water and the beds of lakes. `plans` are those of the hexes round the point. */
  height(p, plans) {
    const land = this.land(p), dry = smooth((this.outBy(p) - 2) / 40) * smooth((land - 0.3) / 2.5);
    let sum = 0, weight = 0, near = Infinity, floor = -Infinity, bed = null;
    for (const { creek, pool } of plans) {
      for (const c of creek) for (let i = 1; i < c.points.length; i++) {
        const a = c.points[i - 1], b = c.points[i];
        if (Math.abs(a[0] - p[0]) > 190 || Math.abs(a[1] - p[1]) > 190) continue;
        const { t, away } = toSegment(p, a, b), d = Math.max(0, away - c.width / 2), water = a[2] + (b[2] - a[2]) * t, w = 1 / ((d * d + 9) * (d * d + 9));
        near = Math.min(near, d); sum += w * water; weight += w; floor = Math.max(floor, water + 0.8 - Math.max(0, d - 40) * 0.12);
      }
      if (pool) {
        const d = far(p, pool.at) - this.rim(pool, p);
        if (d < 190) { const e = Math.max(0, d), w = 1 / ((e * e + 9) * (e * e + 9)); near = Math.min(near, e); sum += w * pool.level; weight += w; floor = Math.max(floor, pool.level + 0.8 - Math.max(0, d - 40) * 0.12); if (d < 8) bed = pool.level + 0.7 - Math.min(5, (8 - d) * 0.14); }
      }
    }
    if (bed !== null) return bed;
    if (!weight) return land;
    const raised = Math.max(land, floor), cut = sum / weight + 0.7 + (raised - sum / weight - 0.7) * smooth(near / 110);
    return land + (cut - land) * dry;
  }
  /** The surface of whatever still water lies over a point, or null. */
  still(p, { pool }) { return pool && far(p, pool.at) < this.rim(pool, p) + 12 ? pool.level : 0; }
}

/** What is wrong with what a world says of the land beyond its first region, in words its writer can act on. It may say nothing. */
export function wildFaults(words) {
  if (words === undefined) return [];
  const isList = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x), isText = (x) => typeof x === "string" && Boolean(x.trim()), out = [];
  if (!isList(words)) return ["the wild file needs ground, water and towns, or any of them"];
  for (const [kind, said] of Object.entries(words.ground ?? {})) if (!isList(said) || !Object.values(said).every(isText)) out.push(`ground.${kind} needs a name or a look, in words`);
  for (const [kind, said] of Object.entries(words.water ?? {})) if (!isText(said)) out.push(`water.${kind} needs a name`);
  for (const part of ["starts", "ends"]) if (words.towns !== undefined && !(Array.isArray(words.towns?.[part]) && words.towns[part].length && words.towns[part].every(isText))) out.push(`towns.${part} must be a list of parts of names`);
  if (!out.length && words.towns && new Set(words.towns.starts.flatMap((a) => words.towns.ends.map((b) => a + b))).size < FEWEST) out.push(`towns must make at least ${FEWEST} names, or two of them would share one`);
  return out;
}

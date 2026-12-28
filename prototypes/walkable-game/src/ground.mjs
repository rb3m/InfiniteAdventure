// The fixed world, from test E's builder, and questions about it. Nothing here changes during play.
import { distance, segments, segmentsCross, toBox, toSegment, walkAlong } from "../../walkable-tests/world/src/geometry.js";
import { Heights } from "./heights.mjs";
import { CLIFF } from "./peaks.mjs";
import { CHANNEL, Deck, Hollow } from "./hollow.mjs";
import { inside } from "../../walkable-tests/world/src/inside.js";
import { World } from "../../walkable-tests/world/src/world.js";

import { delveInside, Delves } from "./delve.mjs";
import { beside, hexOf, isHexName, Memo, reachOf, Wild } from "./wild.mjs";

const COMPASS = ["east", "south-east", "south", "south-west", "west", "north-west", "north", "north-east"];
export const bearing = ([x0, y0], [x1, y1]) => COMPASS[(Math.round(Math.atan2(y1 - y0, x1 - x0) / (Math.PI / 4)) + 8) % 8];
export const far = distance;
/** From a building's own axes to the map's. */
export const worldOf = (b, [x, y]) => { const [ux, uy] = b.dir, i = x - b.w / 2, j = y - b.d / 2; return [b.at[0] + ux * i - uy * j, b.at[1] + uy * i + ux * j]; };
/** Metres a minute, on foot. */
export const PACE = 75;
/** How near a door is near enough to have been there, or to go through it on a word. */
export const REACH = 6;
/** A metre up takes as long as so many along. */
const UPHILL = 7.5;
const WINDING = 1.25, SIXTEEN = Array.from({ length: 16 }, (_, k) => [Math.cos((k * Math.PI) / 8), Math.sin((k * Math.PI) / 8)]);

/** Beyond this the numbers themselves grow coarse. It is a walk of some weeks. */
const WORLD = 2_000_000, KEPT = 90, NEARBY = 60, SHORE = 0.12;

export class Ground {
  /** `words` is what the world calls the land beyond its first region, and `delves` what dungeons there are in such a land, if any. */
  constructor(recipe, seed, words = {}, spared = null, delves = null) {
    this.recipe = recipe;
    this.world = new World(recipe, seed);
    /** What a closed place is like, or nothing for open land: { rough, ceiling, ... }. */
    this.closed = recipe.region.closed ?? null;
    // Under a roof the floor is level, and water runs in a channel in it.
    if (this.closed) for (const c of this.world.sketch.creek) for (const p of c.points) p[2] = CHANNEL;
    this.hexes = this.world.sketch.hexes.map((h) => ({ ...h, built: this.world.hex(h.id) }));
    const all = (what) => this.hexes.flatMap((h) => h.built[what]);
    this.buildings = all("buildings");
    this.places = all("places");
    this.yards = all("yards");
    this.tunnels = all("tunnels");
    this.ways = [...this.world.sketch.paths, ...all("tracks")];
    this.creek = this.world.sketch.creek.flatMap((c) => segments(c.points).map(([a, b]) => ({ a, b, width: c.width })));
    this.streams = this.world.sketch.creek;
    this.words = words;
    this.wild = new Wild(recipe, this.world.sketch, words, spared);
    /** Dungeons, which are entered like houses but are none: whoever asks for `buildings` does not get them. */
    this.under = new Delves(this, this.closed || recipe.region.isWide ? null : delves);
    this.delves = this.under.home(); for (const b of this.delves) { const { built } = this.hexes.find((h) => h.id === b.id.split(":")[1]); Object.assign(built, this.#cleared(built, b)); }
    this.delved = new Memo(KEPT);
    this.heights = new Heights(this);
    this.byId = new Map([...this.buildings, ...this.delves].map((b) => [b.id, b]));
    this.insides = new Map(); this.surroundings = new Map();
    // Where nobody lives there is neither road nor brook, and no way on but a day at a time.
    this.isWide = Boolean(recipe.region.isWide);
    if (this.isWide) { this.wild.isShut = true; this.creek = []; this.streams = []; this.halls = this.ways; this.ways = []; }
    if (this.closed?.isAfloat) { this.hollow = new Deck(); for (const h of this.hexes) h.built.scatter = []; } else if (this.closed) {
      this.wild.isShut = true; this.hollow = new Hollow(this, this.closed);
      for (const h of this.hexes) h.built.scatter = h.built.scatter.filter((x) => this.hollow.at(x.at) < -x.r - 0.8);
    }
  }

  // `buildings`, `ways` and the rest are the first region's, where the story begins and its people live. The land has no end,
  // so whatever is asked about a spot is asked of the hex it is in and those beside it, which are made when they are needed.

  /** One hex, by its name, wherever it is. */
  hex(id) { return this.hexes.find((h) => h.id === id) ?? (isHexName(id) ? this.#wildHex(id) : null); }
  /** A hex out there with its dungeon, if it has one, laid over what the wild makes of it. */
  #wildHex(id) { return this.delved.get(id, () => { const hex = this.wild.hex(id), b = this.under.at(id); return { ...hex, built: { ...hex.built, ...this.#cleared(hex.built, b) } }; }); }
  /** Nothing grows where an entrance is, or in the way to it. */
  #cleared({ scatter }, b) { if (!b) return { delves: [] }; const door = this.door(b); return { delves: [b], scatter: scatter.filter((x) => toBox(b, x.at) > x.r + 2.5 && far(x.at, door) > x.r + 5) }; }
  /** Hexes in which there is no dungeon, whatever the seed says: those the player knew before there were any. */
  spare(list) { if (list.length === this.under.spared.size && list.every((x) => this.under.spared.has(x))) return; this.under.spare(list); this.delved = new Memo(KEPT); this.surroundings.clear(); this.insides.clear(); this.heights = new Heights(this); }
  /** A world from before there were mountains goes without them, for whoever had already gone as far as they begin. */
  flatten() { if (!this.wild.peaks.isOld || this.wild.peaks.isNone) return; this.wild.flatten(); this.under.known.map.clear(); this.delved = new Memo(KEPT); this.surroundings.clear(); this.insides.clear(); this.heights = new Heights(this); }
  /** What everybody agrees on about a hex, without building anything in it. */
  plan(id) { return this.hexes.find((h) => h.id === id) ?? this.wild.plan(id); }
  /** The hex a spot is in and the six beside it. */
  hexesAround(p) { const id = hexOf(p).join(); return [id, ...beside(id)].filter((x) => !this.closed || this.wild.isHome(x)).map((x) => this.hex(x)); }
  /** Everything near a spot. Well inside the first region that is simply all there is in it. */
  around(p) {
    const id = hexOf(p).join(), known = this.surroundings.get(id);
    if (known) return known;
    const ids = this.closed ? [] : [id, ...beside(id)], out = ids.filter((x) => !this.wild.isHome(x)), isMixed = out.length < ids.length, hexes = out.map((x) => this.#wildHex(x));
    const all = (what) => [...(isMixed ? this[what] : []), ...hexes.flatMap((h) => h.built[what])], streams = [...(isMixed ? this.streams : []), ...hexes.flatMap((h) => h.creek)];
    const made = !out.length ? { ...this, buildings: this.delves.length ? [...this.buildings, ...this.delves] : this.buildings, plans: [] } : { buildings: [...all("buildings"), ...all("delves")], places: all("places"), yards: all("yards"), tunnels: all("tunnels"), ways: [...(isMixed ? this.ways : []), ...hexes.flatMap((h) => [...h.paths, ...h.built.tracks])], streams, creek: streams.flatMap((c) => segments(c.points).map(([a, b]) => ({ a, b, width: c.width }))), plans: hexes };
    this.surroundings.set(id, made);
    if (this.surroundings.size > NEARBY) this.surroundings.delete(this.surroundings.keys().next().value);
    return made;
  }
  /** What a hex is called, and how it looks to somebody passing through. */
  kindOf(hex) {
    const own = this.wild.recipe.kinds[hex.kind], isHome = this.wild.isHome(hex.id), said = this.words.ground?.[hex.kind];
    if (isHome) return own;
    return { ...own, look: said?.look ?? own?.look ?? "Open water.", name: hex.kind === "town" ? this.wild.townName(hex.id) : said?.name ?? "the wild country" };
  }

  building(id) { const own = id.split("/")[0], home = this.byId.get(own); if (home) return home; const at = own.split(":")[1] ?? ""; return isHexName(at) && !this.wild.isHome(at) ? [...this.#wildHex(at).built.buildings, ...this.#wildHex(at).built.delves].find((b) => b.id === own) : undefined; }
  /** Rooms and doors. Out in the wild they are worked out from the house itself, and the last few are kept. */
  insideOf(b) {
    if (!b.isWild && !b.isDelve) return this.world.inside(b.id);
    if (!this.insides.has(b.id)) { this.insides.set(b.id, b.isDelve ? delveInside(b) : inside(this.recipe, b.seed, b)); if (this.insides.size > NEARBY) this.insides.delete(this.insides.keys().next().value); }
    return this.insides.get(b.id);
  }
  links(b) { return this.insideOf(b).links; }
  rooms(b) { return this.insideOf(b).rooms; }
  /** What a house goes by where there may be another like it in the next town. */
  nameOf(b) { return b.town ? `${b.kind} in ${b.town}` : b.own ? `${b.own} ${b.kind}` : b.kind; }
  room(id) { return this.rooms(this.building(id)).find((r) => r.id === id); }
  yard(id) { return this.yards.find((y) => y.id === id) ?? this.hex(id.split(":")[1]).built.yards.find((y) => y.id === id); }
  /** The way into a yard from the open. */
  gate(y) { return this.hex(y.id.split(":")[1]).built.links.find((l) => l.id === `${y.id.split("/")[0]}/gate`); }
  ofKind(kind) { return this.buildings.filter((b) => b.kind === kind); }
  /** The room behind the front door. */
  hall(b) { const front = this.links(b).find((l) => l.id === `${b.id}/front`); return this.rooms(b).find((r) => front.ends.includes(r.id)); }
  /** Just outside the front door. */
  door(b) { return worldOf(b, [b.front.x, -2.5]); }
  hexAt(p) { return this.hex(hexOf(p).join()); }
  /** There is land or water everywhere. This only keeps out what is no place at all. */
  isInRegion(p) { return p.every((v) => Math.abs(v) < WORLD) && (!this.hollow || this.hollow.at(p) < 0) && (!this.isWide || this.closed || this.wild.outBy(p) < 0); }

  /** Everywhere indoors that something is, or could be, hidden. */
  hidingPlaces() { return this.buildings.flatMap((b) => this.rooms(b).flatMap((r) => r.hidden.map((h) => ({ room: r.id, building: b.id, ...h })))); }

  /** The nearest stretch of creek: how far off its edge is, and where. */
  nearestWater(p) {
    if (this.closed?.isAfloat) return { away: Math.max(0, -this.hollow.at(p)), width: Infinity, at: p, kind: "sea" };
    const { creek, plans } = this.around(p);
    let best = null;
    for (const c of creek) {
      const t = toSegment(p, c.a, c.b);
      if (!best || t.away - c.width / 2 < best.away) best = { away: t.away - c.width / 2, width: c.width, at: [c.a[0] + (c.b[0] - c.a[0]) * t.t, c.a[1] + (c.b[1] - c.a[1]) * t.t] };
    }
    for (const { pool } of plans) if (pool) { const away = Math.max(0, far(p, pool.at) - this.wild.rim(pool, p)); if (away < (best?.away ?? Infinity)) best = { away, width: pool.r * 2, at: pool.at, kind: "lake" }; }
    if (plans.length && this.wild.land(p) < 12) for (const r of [2, 15, 30, 45]) for (const b of SIXTEEN) { const q = [p[0] + b[0] * r, p[1] + b[1] * r]; if (r < (best?.away ?? Infinity) && this.wild.outBy(q) > 0 && this.heights.at(q) < 0) best = { away: r, width: Infinity, at: q, kind: "sea" }; }
    return best ?? { away: Infinity, width: 0, at: p };
  }
  /** Whether a spot lies under a lake or the sea. */
  isUnder(p) {
    if (this.closed || this.wild.outBy(p) <= 0) return false;
    const pool = this.around(p).plans.map((h) => h.pool).find((l) => l && far(p, l.at) < reachOf(l));
    return this.heights.at(p) < (pool ? pool.level : 0) + SHORE;
  }

  /** Whether a spot is on the face of a cliff. There are none but in the mountains, and no bridge or building stands on one. */
  isCliff(p) { return this.isSteepCountry(p) && this.heights.slope(p) > CLIFF && !this.isOnBridge(p) && !this.isOnWay(p); }
  /** On a road, a path or a track. Whoever made it could walk there. */
  isOnWay(p) { return this.around(p).ways.some((w) => w.points.some((b, i) => i && toSegment(p, w.points[i - 1], b).away <= w.width / 2)); }
  /** Whether a cliff lies across a straight line. */
  isWalled(a, b) { if (![a, b].some((p) => this.isSteepCountry(p))) return false; const n = Math.ceil(far(a, b) / 1.5); for (let i = 1; i < n; i++) if (this.isCliff([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])) return true; return false; }

  /** Whether a lake or the sea lies across a straight line. Whoever goes round has to find the way for themselves. */
  isCutOff(a, b) { if (this.hollow) return !this.hollow.sees(a, b); const n = Math.ceil(far(a, b) / 2); for (let i = 1; i < n; i++) if (this.isUnder([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n])) return true; return false; }

  /** Whether water or a cliff lies between two spots, so that nobody steps, is thrown or steals up from one to the other. */
  isApart(a, b) { return this.isCutOff(a, b) || this.isWalled(a, b); }

  /** On the deck of a bridge, which is the one place to stand over water. */
  isOnBridge(p) { const near = this.around(p), decks = (near.decks ??= near.ways.flatMap((w) => w.bridges.map((b) => ({ ...b, half: Math.max(b.width, 1.4) / 2 })))); return decks.some((b) => toSegment(p, b.from, b.to).away < b.half); }

  isClear(p) { return this.isPassable(p) && (!this.hollow || this.hollow.isIn(p)); }
  /**
   * Whether somebody who walks there step by step may be there. Under a roof that is anywhere on the open side of the walls, as
   * the page draws them: closer to one than anybody is ever put, or whoever brushes along it would be sent back.
   */
  isPassable(p) { const { creek, buildings } = this.around(p); return !this.isCliff(p) && (!creek.some((c) => toSegment(p, c.a, c.b).away - c.width / 2 <= 1) || this.isOnBridge(p)) && !buildings.some((x) => toBox(x, p) < 0.5) && !this.isUnder(p) && (!this.hollow || this.hollow.at(p) < 0); }

  /** Where somebody who heads for a point ends up: the nearest spot that is not in a wall or the creek. */
  settle(p) {
    if (this.isClear(p) && this.isInRegion(p)) return p;
    if (this.closed?.isAfloat) return this.hollow.nearest(p);
    const within = this.around(p).buildings.find((x) => toBox(x, p) < 0.5);
    if (within && this.isClear(this.door(within))) return this.door(within);
    for (let r = 1; r < (this.closed ? 400 : 80); r += 1.5) for (let k = 0; k < 16; k++) {
      const q = [p[0] + r * Math.cos((k * Math.PI) / 8), p[1] + r * Math.sin((k * Math.PI) / 8)];
      if (this.isClear(q) && this.isInRegion(q)) return q;
    }
    throw new Error("there is nowhere to stand");
  }

  /** Minutes on foot. Water in the way means going round by a bridge. */
  minutes(from, to) {
    const isAcross = [...this.creek, ...(this.wild.outBy(from) > 0 ? this.around(from).creek : [])].some((c) => segmentsCross(from, to, c.a, c.b));
    return Math.max(1, Math.round((far(from, to) * WINDING + (isAcross ? 150 : 0) + this.climb(from, to)) / PACE));
  }

  /** What going up from one spot to another costs, as metres on the level. Only in the mountains does anybody count it. */
  climb(from, to) { return this.isSteepCountry(from) || this.isSteepCountry(to) ? Math.max(0, this.heights.at(to) - this.heights.at(from)) * UPHILL : 0; }
  isSteepCountry(p) { return !this.closed && !this.isWide && this.wild.outBy(p) > 0 && this.wild.high(hexOf(p).join()).rise > 0; }

  /** Roads and paths underfoot, in the directions they really run. */
  waysOn(at) {
    const runs = new Map(), { road, path } = this.recipe.region;
    for (const w of this.around(at).ways) {
      const steps = walkAlong(w.points, 4).map((x) => x.at), i = steps.reduce((best, p, k) => (far(p, at) < far(steps[best], at) ? k : best), 0);
      if (far(steps[i], at) > 22) continue;
      for (const j of [i + 25, i - 25]) {
        const end = steps[Math.max(0, Math.min(steps.length - 1, j))], dir = bearing(at, end), rank = w.cls === "road" ? 1 : 0;
        if (far(end, at) >= 14 && !(runs.get(dir)?.rank >= rank)) runs.set(dir, { rank, end: this.settle(end), kind: rank ? road.kind : path.kind });
      }
    }
    return [...runs].map(([dir, r]) => ({ dir, ...r }));
  }
}

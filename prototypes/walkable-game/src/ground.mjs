// The fixed world, from test E's builder, and questions about it. Nothing here changes during play.
import { distance, segments, segmentsCross, toBox, toSegment, walkAlong } from "../../walkable-tests/world/src/geometry.js";
import { Heights } from "./heights.mjs";
import { World } from "../../walkable-tests/world/src/world.js";

const COMPASS = ["east", "south-east", "south", "south-west", "west", "north-west", "north", "north-east"];
export const bearing = ([x0, y0], [x1, y1]) => COMPASS[(Math.round(Math.atan2(y1 - y0, x1 - x0) / (Math.PI / 4)) + 8) % 8];
export const far = distance;
/** From a building's own axes to the map's. */
export const worldOf = (b, [x, y]) => { const [ux, uy] = b.dir, i = x - b.w / 2, j = y - b.d / 2; return [b.at[0] + ux * i - uy * j, b.at[1] + uy * i + ux * j]; };
/** Metres a minute, on foot. */
export const PACE = 75;
/** How near a door is near enough to have been there, or to go through it on a word. */
export const REACH = 6;
const WINDING = 1.25;

/** Which side of a hex's six edges a point lies: the most it reaches towards any of them, in metres from the centre. */
const SLANT = Math.sqrt(3) / 2, EDGE = 250;
export const reachIn = ([cx, cy], [x, y]) => { const i = x - cx, j = y - cy; return Math.max(Math.abs(i), Math.abs(i / 2 + j * SLANT), Math.abs(i / 2 - j * SLANT)); };

export class Ground {
  constructor(recipe, seed) {
    this.recipe = recipe;
    this.world = new World(recipe, seed);
    this.hexes = this.world.sketch.hexes.map((h) => ({ ...h, built: this.world.hex(h.id) }));
    const all = (what) => this.hexes.flatMap((h) => h.built[what]);
    this.buildings = all("buildings");
    this.places = all("places");
    this.yards = all("yards");
    this.tunnels = all("tunnels");
    this.ways = [...this.world.sketch.paths, ...all("tracks")];
    this.creek = this.world.sketch.creek.flatMap((c) => segments(c.points).map(([a, b]) => ({ a, b, width: c.width })));
    this.heights = new Heights(this);
    this.byId = new Map(this.buildings.map((b) => [b.id, b]));
  }

  building(id) { return this.byId.get(id.split("/")[0]); }
  links(b) { return this.world.inside(b.id).links; }
  rooms(b) { return this.world.inside(b.id).rooms; }
  room(id) { return this.rooms(this.building(id)).find((r) => r.id === id); }
  yard(id) { return this.yards.find((y) => y.id === id); }
  /** The way into a yard from the open. */
  gate(y) { return this.world.hex(y.id.split(":")[1]).links.find((l) => l.id === `${y.id.split("/")[0]}/gate`); }
  ofKind(kind) { return this.buildings.filter((b) => b.kind === kind); }
  /** The room behind the front door. */
  hall(b) { const front = this.links(b).find((l) => l.id === `${b.id}/front`); return this.rooms(b).find((r) => front.ends.includes(r.id)); }
  /** Just outside the front door. */
  door(b) { return worldOf(b, [b.front.x, -2.5]); }
  hexAt(p) { return this.hexes.reduce((a, b) => (far(a.centre, p) < far(b.centre, p) ? a : b)); }
  /** Inside a hex, right into its corners. A circle would leave a hole wherever three hexes meet. */
  isInRegion(p) { return reachIn(this.hexAt(p).centre, p) < EDGE + 0.6; }

  /** Everywhere indoors that something is, or could be, hidden. */
  hidingPlaces() { return this.buildings.flatMap((b) => this.rooms(b).flatMap((r) => r.hidden.map((h) => ({ room: r.id, building: b.id, ...h })))); }

  /** The nearest stretch of creek: how far off its edge is, and where. */
  nearestWater(p) {
    let best = null;
    for (const c of this.creek) {
      const t = toSegment(p, c.a, c.b);
      if (!best || t.away - c.width / 2 < best.away) best = { away: t.away - c.width / 2, width: c.width, at: [c.a[0] + (c.b[0] - c.a[0]) * t.t, c.a[1] + (c.b[1] - c.a[1]) * t.t] };
    }
    return best;
  }

  /** On the deck of a bridge, which is the one place to stand over water. */
  isOnBridge(p) { this.decks ??= this.ways.flatMap((w) => w.bridges.map((b) => ({ ...b, half: Math.max(b.width, 1.4) / 2 }))); return this.decks.some((b) => toSegment(p, b.from, b.to).away < b.half); }

  isClear(p) { return (this.nearestWater(p).away > 1 || this.isOnBridge(p)) && !this.buildings.some((x) => toBox(x, p) < 0.5); }

  /** Where somebody who heads for a point ends up: the nearest spot that is not in a wall or the creek. */
  settle(p) {
    if (this.isClear(p) && this.isInRegion(p)) return p;
    const inside = this.buildings.find((x) => toBox(x, p) < 0.5);
    if (inside && this.isClear(this.door(inside))) return this.door(inside);
    for (let r = 1; r < 80; r += 1.5) for (let k = 0; k < 16; k++) {
      const q = [p[0] + r * Math.cos((k * Math.PI) / 8), p[1] + r * Math.sin((k * Math.PI) / 8)];
      if (this.isClear(q) && this.isInRegion(q)) return q;
    }
    throw new Error("there is nowhere to stand");
  }

  /** Minutes on foot. Water in the way means going round by a bridge. */
  minutes(from, to) {
    const isAcross = this.creek.some((c) => segmentsCross(from, to, c.a, c.b));
    return Math.max(1, Math.round((far(from, to) * WINDING + (isAcross ? 150 : 0)) / PACE));
  }

  /** Roads and paths underfoot, in the directions they really run. */
  waysOn(at) {
    const runs = new Map(), { road, path } = this.recipe.region;
    for (const w of this.ways) {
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

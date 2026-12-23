// world.json in, coordinates out. No rendering and no browser: in the real game
// this is the half that would live in Swift. Metres; x is east, z is south, y is up.

import { BORES, cityBase } from "./city.js";
import {
  BODY_RADIUS, box, centreX, centreZ, distanceTo, inside, MAX_SLOPE, OPPOSITE, overlaps, runsEastWest, SIDES, solidRuns,
} from "./plan.js";
import { clamp, fbm, hash, mix, random, smoothstep } from "./random.js";

export const WATER = -1.4;
export const BED = -1.7;
export const LEDGE = -1.25;
export const ROOM_HEIGHT = 3;
export const TUNNEL = { half: 1.5, spring: -1.0, deck: 0.9, bodyHalf: 5 };
const DOOR = 1.4;
const GAP = 4;
const WALL = 0.3;
const DOORSTEP = 2.2; // kept clear of anything solid, either side of an exit
const CELL = 0.25;

// half: footprint half-extents [across, deep] facing south. `solid` blocks walking.
// mount: wall = flush against a wall when the place has them; hang = overhead;
// float = sits on water. flat = may overlap other things.
const KINDS = {
  barrel: { half: [0.36, 0.36], solid: true, cluster: true },
  crate: { half: [0.4, 0.4], solid: true, cluster: true },
  cart: { half: [0.8, 1.4], solid: true },
  wheelbarrow: { half: [0.45, 0.8], solid: true },
  bucket: { half: [0.2, 0.2], solid: false },
  trough: { half: [0.8, 0.3], solid: true },
  table: { half: [1.5, 0.5], solid: true },
  bench: { half: [0.75, 0.2], solid: true },
  stool: { half: [0.2, 0.2], solid: true },
  counter: { half: [1.7, 0.35], solid: true, off: 0.9 },
  hearth: { half: [1.1, 0.45], solid: true, mount: "wall" },
  shelf: { half: [0.8, 0.15], solid: false, mount: "wall" },
  lamp: { half: [0.15, 0.15], solid: false, mount: "lamp" },
  sign: { half: [0.45, 0.1], solid: false, mount: "wall" },
  fence: { half: [1, 0.1], solid: true },
  sty: { half: [1.6, 1.2], solid: true },
  willow: { half: [0.4, 0.4], solid: true },
  stump: { half: [0.35, 0.35], solid: true },
  reeds: { half: [0.5, 0.5], solid: false, flat: true },
  rock: { half: [0.25, 0.25], solid: false },
  pipe: { half: [0.2, 0.3], solid: false, mount: "wall" },
  ladder: { half: [0.3, 0.15], solid: false, mount: "wall" },
  rope: { half: [0.25, 0.25], solid: false },
  heap: { half: [0.7, 0.7], solid: false },
  puddle: { half: [0.8, 0.8], solid: false, flat: true },
  icicles: { half: [0.5, 0.1], solid: false, flat: true, mount: "hang" },
  punt: { half: [0.6, 2], solid: true, mount: "float" },
  eel_trap: { half: [0.3, 0.5], solid: false },
  grate: { half: [0.4, 0.1], solid: false },
  pig: { half: [0.35, 0.6], solid: true },
  duck: { half: [0.2, 0.2], solid: false, mount: "float" },
  rat: { half: [0.12, 0.2], solid: false },
  // City. mount: run = overhead, the length of the place; span = overhead, across it;
  // rail = along the water where there is any.
  kiosk: { half: [0.75, 0.75], solid: true, off: 0.5 },
  steam_main: { half: [0.2, 0.2], solid: false, mount: "run" },
  catwalk: { half: [0.5, 0.5], solid: false, mount: "span" },
  washing_line: { half: [0.5, 0.5], solid: false, mount: "span" },
  damper_gate: { half: [0.75, 0.12], solid: false, mount: "wall" },
  valve: { half: [0.28, 0.12], solid: false, mount: "wall" },
  railing: { half: [1, 0.06], solid: false, mount: "rail", off: 0.9 },
};
export const KIND_NAMES = Object.keys(KINDS);

// Marshes are large and agy counts clumps as if it could see them all at once.
const DENSITY = { marsh: { reeds: 14, willow: 3, duck: 2 }, waterway: { reeds: 5 } };

const isChannel = (place) => place.archetype === "waterway" || place.archetype === "tunnel";
const isWet = (place) => isChannel(place) || place.archetype === "marsh";

// --- Where places go -------------------------------------------------------

function placeRects(world) {
  const byId = new Map(world.places.map((p) => [p.id, { ...p, exits: [] }]));
  const first = byId.get(world.places[0].id);
  first.rect = box(-first.size[0] / 2, -first.size[1] / 2, first.size[0] / 2, first.size[1] / 2);

  for (const edge of world.edges) {
    const from = byId.get(edge.from), to = byId.get(edge.to);
    if (!from?.rect || !to || to.rect) throw new Error(`Edge ${edge.from} -> ${edge.to} does not extend the map`);
    to.rect = beside(from.rect, edge.side, to);
    const clash = [...byId.values()].find((p) => p !== to && p.rect && overlaps(p.rect, to.rect, -0.01));
    if (clash) throw new Error(`${to.id} would overlap ${clash.id}`);

    const at = sharedPoint(from.rect, to.rect, edge.side);
    from.exits.push({ ...at, side: edge.side, via: edge.via, to: to.id });
    to.exits.push({ ...at, side: OPPOSITE[edge.side], via: edge.via, to: from.id });
  }
  return [...byId.values()];
}

function beside(rect, side, place) {
  const [w, d] = place.size, { dx, dz } = SIDES[side];
  // A channel met on its long side runs onward from there; anything else is centred.
  const runsOn = isChannel(place) && (dz ? w > d : d > w);
  if (dz) {
    const x0 = runsOn ? rect.x0 : centreX(rect) - w / 2;
    return dz > 0 ? box(x0, rect.z1, x0 + w, rect.z1 + d) : box(x0, rect.z0 - d, x0 + w, rect.z0);
  }
  const z0 = runsOn ? rect.z0 : centreZ(rect) - d / 2;
  return dx > 0 ? box(rect.x1, z0, rect.x1 + w, z0 + d) : box(rect.x0 - w, z0, rect.x0, z0 + d);
}

function sharedPoint(a, b, side) {
  if (SIDES[side].dz) {
    return { x: (Math.max(a.x0, b.x0) + Math.min(a.x1, b.x1)) / 2, z: side === "S" ? a.z1 : a.z0 };
  }
  return { x: side === "E" ? a.x1 : a.x0, z: (Math.max(a.z0, b.z0) + Math.min(a.z1, b.z1)) / 2 };
}

// --- The ground ------------------------------------------------------------

function makeTerrain(places, seed) {
  const noise = hash(seed, "terrain");
  const tunnels = places.filter((p) => p.archetype === "tunnel");
  const channels = places.filter(isChannel).map((p) => ({ line: spine(p.rect) }));
  const marshes = places.filter((p) => p.archetype === "marsh");
  const rooms = places.filter((p) => p.archetype === "room");
  const yards = places.filter((p) => p.archetype === "yard");

  return (x, z) => {
    const rough = fbm(noise, x * 0.12, z * 0.12) - 0.5;
    const settled = Math.min(...[...rooms, ...yards].map((p) => distanceTo(p.rect, x, z)));
    let height = mix((fbm(noise + 7, x * 0.6, z * 0.6, 3) - 0.6) * 0.16, rough * 0.9, smoothstep(0, 10, settled));
    if (rooms.some((p) => inside(p.rect, x, z, 0.6))) height = Math.min(height, -0.06);
    const bank = height;

    const nearTunnel = Math.min(9, ...tunnels.map((p) => distanceTo(p.rect, x, z)));
    const bedHalf = mix(1.65, 1.2, smoothstep(0.5, 3, nearTunnel));
    for (const { line } of channels) {
      const t = smoothstep(bedHalf, bedHalf + 2.3, distanceTo(line, x, z));
      height = Math.min(height, mix(BED + (rough + 0.2) * 0.12, bank, t));
    }
    for (const marsh of marshes) {
      const mouth = Math.min(...marsh.exits.map((e) => Math.hypot(e.x - x, e.z - z)));
      const hummocks = -2.05 + fbm(noise + 99, x * 0.16, z * 0.16) * 1.35;
      const floor = mix(BED, hummocks, smoothstep(2, 7, mouth));
      height = Math.min(height, mix(floor, bank, smoothstep(0, 5, distanceTo(marsh.rect, x, z))));
    }
    return height;
  };
}

/** The centre line of a channel, as a rectangle of no width. */
function spine(r) {
  return r.x1 - r.x0 >= r.z1 - r.z0
    ? box(r.x0 + 1.5, centreZ(r), r.x1, centreZ(r))
    : box(centreX(r), r.z0 + 1.5, centreX(r), r.z1);
}

// --- Walls -----------------------------------------------------------------

/** Runs along each side of a place, broken where there is an exit. */
function makeWalls(place, others) {
  if (place.archetype !== "room" && place.archetype !== "yard") return [];
  const r = place.rect, isRoom = place.archetype === "room";
  const half = isRoom ? WALL / 2 : 0.06;
  const walls = [];

  for (const side of Object.keys(SIDES)) {
    const along = SIDES[side].dz ? "x" : "z";
    const fixed = { N: r.z0, S: r.z1, E: r.x1, W: r.x0 }[side];
    const holes = place.exits.filter((e) => e.side === side)
      .map((e) => [e[along] - (e.via === "door" ? DOOR : GAP) / 2, e[along] + (e.via === "door" ? DOOR : GAP) / 2]);
    // A yard does not build a fence across the building it backs onto.
    if (!isRoom) {
      for (const other of others) {
        if (other.archetype === "room" && overlaps(other.rect, r, 0.1)) {
          const span = [other.rect[`${along}0`], other.rect[`${along}1`]];
          const touching = Math.min(Math.abs(other.rect[along === "x" ? "z1" : "x1"] - fixed),
            Math.abs(other.rect[along === "x" ? "z0" : "x0"] - fixed)) < 0.1;
          if (touching) holes.push(span);
        }
      }
    }
    for (const [from, to] of solidRuns(r[`${along}0`] - half, r[`${along}1`] + half, holes)) {
      walls.push({
        ...(along === "x" ? box(from, fixed - half, to, fixed + half) : box(fixed - half, from, fixed + half, to)),
        y0: isRoom ? -0.4 : 0, y1: isRoom ? ROOM_HEIGHT : 1.3, along, side, place: place.id,
        material: place.walls, style: isRoom ? "wall" : "palings",
      });
    }
  }
  return walls;
}

// --- Walking ---------------------------------------------------------------

function makeWalking(places, terrainAt, colliders) {
  const rooms = places.filter((p) => p.archetype === "room");
  const tunnels = places.filter((p) => p.archetype === "tunnel");
  const bounds = places.map((p) => p.rect).reduce((a, r) => box(
    Math.min(a.x0, r.x0), Math.min(a.z0, r.z0), Math.max(a.x1, r.x1), Math.max(a.z1, r.z1)));
  const limit = box(bounds.x0 - 6, bounds.z0 - 6, bounds.x1 + 1, bounds.z1 + 1);

  const groundAt = (x, z) => (rooms.some((p) => inside(p.rect, x, z, WALL)) ? 0 : terrainAt(x, z));

  const isClear = (x, z, list = colliders) => {
    if (!inside(limit, x, z)) return false;
    for (const t of tunnels) {
      const off = Math.abs(z - centreZ(t.rect));
      const within = x > t.rect.x0 - BODY_RADIUS && x < t.rect.x1 + BODY_RADIUS;
      if (within && off < TUNNEL.bodyHalf + BODY_RADIUS && off > TUNNEL.half - 0.4 - BODY_RADIUS / 2) return false;
    }
    return !list.some((c) => inside(c, x, z, BODY_RADIUS));
  };
  const canStep = (x0, z0, x1, z1) => {
    const run = Math.hypot(x1 - x0, z1 - z0);
    return isClear(x1, z1) && Math.abs(groundAt(x1, z1) - groundAt(x0, z0)) <= run * MAX_SLOPE + 0.12;
  };
  return { bounds, limit, groundAt, isClear, canStep };
}

/** Shortest walk on a coarse grid, or null. Plain breadth-first: the maps are small. */
export function findPath(from, to, area, isOpen) {
  const cols = Math.ceil((area.x1 - area.x0) / CELL), rows = Math.ceil((area.z1 - area.z0) / CELL);
  const cell = (p) => clamp(Math.floor((p.z - area.z0) / CELL), 0, rows - 1) * cols
    + clamp(Math.floor((p.x - area.x0) / CELL), 0, cols - 1);
  const point = (c) => ({ x: area.x0 + ((c % cols) + 0.5) * CELL, z: area.z0 + (Math.floor(c / cols) + 0.5) * CELL });
  const start = cell(from), goal = cell(to);
  const came = new Int32Array(cols * rows).fill(-1);
  const queue = [start];
  came[start] = start;
  for (let head = 0; head < queue.length && came[goal] < 0; head++) {
    const c = queue[head], col = c % cols, here = point(c);
    for (const [step, allowed] of [[1, col < cols - 1], [-1, col > 0], [cols, true], [-cols, true]]) {
      const n = c + step;
      if (!allowed || n < 0 || n >= came.length || came[n] >= 0) continue;
      const there = point(n);
      if (!isOpen(here.x, here.z, there.x, there.z)) continue;
      came[n] = c;
      queue.push(n);
    }
  }
  if (came[goal] < 0) return null;
  const path = [];
  for (let c = goal; c !== start; c = came[c]) path.push(point(c));
  return path.reverse();
}

// --- Dressing --------------------------------------------------------------

function footprint(kind, x, z, turn) {
  const [a, b] = KINDS[kind].half, [hx, hz] = turn % 2 ? [b, a] : [a, b];
  return box(x - hx, z - hz, x + hx, z + hz);
}

/** One guess at a position for a prop, following the zone agy asked for. */
function propose(place, prop, rng, anchor) {
  const r = place.rect, kind = KINDS[prop.kind];
  if (anchor && kind.cluster) {
    return { x: anchor.x + rng.between(-1.3, 1.3), z: anchor.z + rng.between(-1.3, 1.3), turn: anchor.turn, side: anchor.side };
  }
  if (isChannel(place)) return proposeInChannel(place, prop, rng);

  const wallBound = kind.mount === "wall" || kind.off || (place.built && kind.mount === "lamp");
  const zone = wallBound && prop.zone !== "entrance" ? "edge" : prop.zone;
  if (kind.mount === "rail" && place.open) return againstSide(r, prop.kind, place.open, rng(), -WALL / 2);
  const sides = Object.keys(SIDES).filter((side) => side !== place.open);
  if (zone === "edge") return againstSide(r, prop.kind, rng.pick(sides), rng());
  if (zone === "corner") {
    const side = rng.pick(sides.filter((s) => SIDES[s].dz));
    return againstSide(r, prop.kind, side, rng() < 0.5 ? rng.between(0, 0.15) : rng.between(0.85, 1));
  }
  if (zone === "entrance") {
    const exit = rng.pick(place.exits);
    if (kind.mount && place.archetype !== "marsh") {
      const span = SIDES[exit.side].dz ? r.x1 - r.x0 : r.z1 - r.z0;
      const along = SIDES[exit.side].dz ? exit.x - r.x0 : exit.z - r.z0;
      return againstSide(r, prop.kind, exit.side, (along + rng.pick([-1, 1]) * rng.between(1.2, 2)) / span);
    }
    return { x: exit.x + rng.between(-4, 4), z: exit.z + rng.between(-4, 4), turn: rng.pick([0, 1, 2, 3]) };
  }
  const reach = zone === "centre" ? 0.22 : 0.46;
  return {
    x: centreX(r) + rng.between(-reach, reach) * (r.x1 - r.x0),
    z: centreZ(r) + rng.between(-reach, reach) * (r.z1 - r.z0),
    turn: prop.kind === "table" ? (r.x1 - r.x0 > r.z1 - r.z0 ? 0 : 1) : rng.pick([0, 1, 2, 3]),
  };
}

function againstSide(r, kind, side, t, off = KINDS[kind].off ?? 0) {
  const { half } = KINDS[kind], { turn } = SIDES[side];
  const inset = half[1] + WALL / 2 + 0.02 + off, x = mix(r.x0 + half[0] + 0.2, r.x1 - half[0] - 0.2, t);
  const z = mix(r.z0 + half[0] + 0.2, r.z1 - half[0] - 0.2, t);
  const at = { N: [x, r.z0 + inset], S: [x, r.z1 - inset], E: [r.x1 - inset, z], W: [r.x0 + inset, z] }[side];
  return { x: at[0], z: at[1], turn, side };
}

function proposeInChannel(place, prop, rng) {
  const r = place.rect, isTunnel = place.archetype === "tunnel";
  const x = prop.zone === "entrance"
    ? rng.pick(place.exits).x + rng.between(-3, 3)
    : mix(r.x0 + 0.6, r.x1 - 0.6, prop.zone === "centre" ? rng.between(0.2, 0.8) : rng());
  const bank = rng.pick([-1, 1]);
  const needsBank = ["willow", "sign", "lamp", "barrel", "heap", "stump", "pipe", "bucket", "rat", "rope", "grate"];
  const onBank = isTunnel ? !["heap", "puddle", "rock"].includes(prop.kind)
    : prop.zone === "edge" || prop.zone === "corner" || needsBank.includes(prop.kind);
  const offset = isTunnel
    ? (onBank ? 1.3 : rng.between(0, 0.8))
    : (onBank ? rng.between(prop.kind === "willow" ? 3.3 : 2, 3.9) : rng.between(0, 1.1));
  return { x, z: centreZ(r) + bank * offset, turn: bank > 0 ? 2 : 0, side: bank > 0 ? "S" : "N", bank };
}

function heightFor(place, kind, x, z, groundAt) {
  const ground = groundAt(x, z);
  if (place.archetype === "tunnel" && Math.abs(z - centreZ(place.rect)) > 1.1) return LEDGE;
  if (isWet(place) && ["duck", "punt", "rat"].includes(kind)) return Math.max(ground, WATER);
  return ground;
}

/**
 * The rule that lets a model dress the set: nothing it asks for may shut the way through.
 * Returns a check for whether every way in and out still connects with `blocking` in place.
 */
function routeGuard(place, { landmarks, limit, canStep }) {
  const doors = [...place.exits, ...landmarks.filter((p) => inside(place.rect, p.x, p.z))];
  // Cut from the same grid walkRoute uses, so "open here" means open there too.
  const snap = (v, origin) => origin + Math.floor((v - origin) / CELL) * CELL;
  const area = box(snap(place.rect.x0 - 1, limit.x0), snap(place.rect.z0 - 1, limit.z0),
    Math.min(place.rect.x1 + 1, limit.x1), Math.min(place.rect.z1 + 1, limit.z1));
  const steps = new Map();
  const canStepBefore = (x0, z0, x1, z1) => {
    const key = `${x0},${z0},${x1},${z1}`;
    if (!steps.has(key)) steps.set(key, canStep(x0, z0, x1, z1));
    return steps.get(key);
  };
  const staysOpen = (blocking) => {
    const open = (x0, z0, x1, z1) =>
      canStepBefore(x0, z0, x1, z1) && !blocking.some((c) => inside(c, x1, z1, BODY_RADIUS));
    return doors.slice(1).every((door) => findPath(doors[0], door, area, open));
  };
  return { doors, area, staysOpen };
}

function dressPlace(place, context, { near = null, existing = [] } = {}) {
  const { seed, groundAt, colliders, props, dropped } = context;
  const added = [];
  const elsewhere = context.places.filter((p) => p.id !== place.id).map((p) => p.rect);
  const { doors, area, staysOpen } = routeGuard(place, context);
  // Things fixed to a city wall leave the floor beneath them free.
  const layer = (kind) => (place.built && kind.mount ? "wall" : "floor");

  const taken = existing.map((p) => ({ ...p.foot, layer: layer(KINDS[p.kind]) }));

  const accept = (prop, at, rng) => {
    const kind = KINDS[prop.kind];
    const solid = kind.solid && !(place.archetype === "tunnel");
    const foot = footprint(prop.kind, at.x, at.z, at.turn);
    if (!inside(area, at.x, at.z) || elsewhere.some((rect) => overlaps(rect, foot))) return false;
    if (place.walls && (place.built || ["room", "yard"].includes(place.archetype)) && kind.mount !== "rail"
      && (foot.x0 < place.rect.x0 + 0.1 || foot.x1 > place.rect.x1 - 0.1
        || foot.z0 < place.rect.z0 + 0.1 || foot.z1 > place.rect.z1 - 0.1)) return false;
    // Something put down in play may stand nearer a door, but not on the person who put it there.
    if (solid && doors.some((d) => distanceTo(foot, d.x, d.z) < (near ? 0.4 : DOORSTEP))) return false;
    if (near && distanceTo(foot, near.x, near.z) < BODY_RADIUS + 0.15) return false;
    if (place.built && kind.mount && place.exits.some((e) => distanceTo(foot, e.x, e.z) < e.width / 2 + 0.1)) return false;
    if (!kind.flat && taken.some((t) => t.layer === layer(kind) && overlaps(t, foot, 0.04))) return false;
    if (solid && !staysOpen([...added, foot])) return false;
    if (solid) added.push(foot);
    if (!kind.flat) taken.push({ ...foot, layer: layer(kind) });
    props.push({
      place: place.id, archetype: place.archetype, kind: prop.kind, material: prop.material, note: prop.note,
      x: at.x, z: at.z, y: heightFor(place, prop.kind, at.x, at.z, groundAt),
      yaw: (at.turn * Math.PI) / 2 + (kind.mount === "wall" || kind.half[0] > 1 ? 0 : rng.between(-0.25, 0.25)),
      size: rng.between(0.88, 1.12), seed: hash(seed, place.id, prop.kind, props.length), foot,
    });
    return true;
  };

  // Big things first, so a rat never takes the spot a counter needs.
  const order = place.props.map((prop, index) => ({ prop, index }))
    .sort((a, b) => KINDS[b.prop.kind].half[0] * KINDS[b.prop.kind].half[1]
      - KINDS[a.prop.kind].half[0] * KINDS[a.prop.kind].half[1] || a.index - b.index);

  for (const { prop, index } of order) {
    if (["run", "span"].includes(KINDS[prop.kind].mount) || (prop.kind === "damper_gate" && place.archetype === "flue")) {
      stringUp(place, prop, index, context);
      continue;
    }
    if (KINDS[prop.kind].mount === "hang") { hang(place, prop, index, context); continue; }
    if (prop.kind === "grate" && place.archetype === "tunnel") {
      props.push({ place: place.id, archetype: "tunnel", kind: "grate", material: prop.material, note: prop.note,
        x: centreX(place.rect), z: centreZ(place.rect), y: BED, yaw: 0, size: 1, seed: hash(seed, "grate"), foot: null });
      continue;
    }
    let anchor = null;
    // The gate or door itself is part of the way through, and is drawn there.
    const isTheWay = prop.kind === "damper_gate" && place.exits.some((e) => e.via === "hatch");
    const total = (prop.count - (isTheWay ? 1 : 0)) * (DENSITY[place.archetype]?.[prop.kind] ?? 1);
    for (let i = 0; i < total; i++) {
      const rng = random(seed, place.id, prop.kind, index, i);
      let placed = prop.kind === "bench" && seatAtTable(place, prop, i, props, accept, rng);
      for (let attempt = 0; attempt < 80 && !placed; attempt++) {
        const isLate = attempt >= 40;
        // A city doorway or corner may have no wall to spare; anywhere along the wall will do.
        const wanted = isLate && place.built ? { ...prop, zone: "edge" } : prop;
        const at = near
          ? { x: near.x + rng.between(-1, 1) * (isLate ? 3 : 1.5), z: near.z + rng.between(-1, 1) * (isLate ? 3 : 1.5), turn: rng.pick([0, 1, 2, 3]) }
          : propose(place, wanted, rng, isLate ? null : anchor);
        placed = accept(prop, at, rng);
        if (placed) anchor ??= at;
      }
      if (!placed) dropped.push(`${place.id}: ${prop.kind}`);
    }
  }
  colliders.push(...added);
}

/** Things fixed overhead from wall to wall, or running the length of a place. */
function stringUp(place, prop, index, { seed, props }) {
  const s = place.shell, eastWest = runsEastWest(s), isStreet = place.archetype === "street";
  const [length, width] = eastWest ? [s.x1 - s.x0, s.z1 - s.z0] : [s.z1 - s.z0, s.x1 - s.x0];
  const isRun = KINDS[prop.kind].mount === "run";
  for (let i = 0; i < prop.count; i++) {
    const rng = random(seed, place.id, prop.kind, index, i);
    const along = isRun ? 0 : (((i + rng.between(0.25, 0.75)) / prop.count) - 0.5) * length;
    const across = isRun ? (i % 2 ? -1 : 1) * (width / 2 - 0.32) : 0;
    const up = prop.kind === "damper_gate" ? 0
      : isRun ? (isStreet ? 4.3 + i * 0.35 : { quay: 2.45, alcove: 2.35, flue: 1.25 }[place.archetype])
        : (isStreet ? rng.between(5, 6.4) : 2.9);
    props.push({
      place: place.id, archetype: place.archetype, kind: prop.kind, material: prop.material, note: prop.note,
      x: centreX(s) + (eastWest ? along : across), z: centreZ(s) + (eastWest ? across : along), y: place.floor + up,
      yaw: eastWest === (isRun || prop.kind === "damper_gate") ? Math.PI / 2 : 0, reach: isRun ? length : width,
      size: 1, seed: hash(seed, place.id, prop.kind, index, i), foot: null,
    });
  }
}

function seatAtTable(place, prop, i, props, accept, rng) {
  const table = props.find((p) => p.place === place.id && p.kind === "table");
  if (!table || i > 3) return false;
  const long = table.foot.x1 - table.foot.x0 > table.foot.z1 - table.foot.z0;
  const side = i % 2 ? 1 : -1, along = i < 2 ? -0.8 : 0.8;
  const at = long
    ? { x: table.x + along, z: table.z + side * 0.85, turn: 0 }
    : { x: table.x + side * 0.85, z: table.z + along, turn: 1 };
  return accept(prop, at, rng);
}

/** Icicles need something to hang from, and what that is depends on the place. */
function hang(place, prop, index, { seed, props, places }) {
  const willows = props.filter((p) => p.place === place.id && p.kind === "willow");
  const room = places.find((p) => p.archetype === "room" && overlaps(p.rect, place.rect, 0.1));
  for (let i = 0; i < prop.count; i++) {
    const rng = random(seed, place.id, "icicles", index, i);
    let at = null;
    if (place.archetype === "tunnel") {
      const off = rng.between(-1.1, 1.1);
      at = { x: mix(place.rect.x0 + 0.5, place.rect.x1 - 0.5, rng()), z: centreZ(place.rect) + off,
        y: TUNNEL.spring + Math.sqrt(TUNNEL.half ** 2 - off * off) };
    } else if (willows.length) {
      const tree = willows[i % willows.length];
      at = { x: tree.x + rng.between(-0.9, 0.9), z: tree.z + rng.between(-0.9, 0.9), y: tree.y + 2.3 };
    } else if (room) {
      at = { x: mix(room.rect.x0, room.rect.x1, (i + rng()) / prop.count), z: room.rect.z1 + 0.62, y: ROOM_HEIGHT - 0.36 };
    }
    if (at) {
      props.push({ place: place.id, archetype: place.archetype, kind: "icicles", material: prop.material,
        note: prop.note, ...at, yaw: 0, size: 1, seed: hash(seed, place.id, "ice", i), foot: null });
    }
  }
}

function seatPeople(place, context, newcomers = place.people) {
  const { seed, groundAt, colliders, isClear, people } = context;
  const { staysOpen } = routeGuard(place, context);
  const standing = [];
  newcomers.forEach((person, i) => {
    const rng = random(seed, place.id, person.name);
    for (let attempt = 0; attempt < 200; attempt++) {
      const at = propose(place, { kind: "stool", zone: isChannel(place) ? "edge" : "scattered" }, rng);
      const nearDoor = place.exits.some((e) => Math.hypot(e.x - at.x, e.z - at.z) < 2);
      if (nearDoor || !isClear(at.x, at.z) || people.some((p) => Math.hypot(p.x - at.x, p.z - at.z) < 2)) continue;
      const foot = box(at.x - 0.25, at.z - 0.25, at.x + 0.25, at.z + 0.25);
      if (!staysOpen([...standing, foot])) continue;
      standing.push(foot);
      people.push({ ...person, foot, place: place.id, x: at.x, z: at.z, y: groundAt(at.x, at.z), seed: hash(seed, person.name, i) });
      return;
    }
  });
  // Only once everyone is standing, so nobody is placed around a collider they made.
  colliders.push(...standing);
}

// --- Seeing ----------------------------------------------------------------

/** Whether anything solid enough to matter stands between two points. Props do not count. */
function makeSight(places, walls, terrainAt) {
  const tunnels = places.filter((p) => p.archetype === "tunnel");
  const inMasonry = (x, y, z) => tunnels.some(({ rect }) => {
    const off = Math.abs(z - centreZ(rect));
    if (x < rect.x0 || x > rect.x1 || off > TUNNEL.bodyHalf || y > TUNNEL.deck) return false;
    return off > TUNNEL.half || y > TUNNEL.spring + Math.sqrt(TUNNEL.half ** 2 - off * off);
  });
  const roofs = places.filter((p) => p.archetype === "room").map((p) => p.rect);
  return (from, to) => {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const steps = Math.ceil(Math.hypot(dx, dy, dz) / 0.12);
    for (let i = 1; i < steps - 2; i++) {
      const x = from.x + (dx * i) / steps, y = from.y + (dy * i) / steps, z = from.z + (dz * i) / steps;
      if (walls.some((w) => y < w.y1 && inside(w, x, z)) || inMasonry(x, y, z)) return false;
      if (roofs.some((r) => inside(r, x, z) && y > ROOM_HEIGHT)) return false;
      if (y < terrainAt(x, z) - 0.1 && !roofs.some((r) => inside(r, x, z))) return false;
    }
    return true;
  };
}

// --- Doors -----------------------------------------------------------------

/** Every way through that can be shut. A shut one stops feet and eyes alike. */
function makeDoors(world, places, ways) {
  return world.edges.filter((e) => e.via === "door" || e.via === "hatch").map((edge, i) => {
    const from = places.find((p) => p.id === edge.from), exit = from.exits.find((e) => e.to === edge.to);
    const kind = edge.via === "hatch" ? "gate" : "door", isNorthSouth = Boolean(SIDES[exit.side].dz);
    const width = exit.width ?? DOOR, dressed = from.props.find((p) => p.kind === "damper_gate");
    const rect = ways?.find((w) => w.from === edge.from && w.to === edge.to).rect
      ?? (isNorthSouth ? box(exit.x - width / 2, exit.z - WALL / 2, exit.x + width / 2, exit.z + WALL / 2)
        : box(exit.x - WALL / 2, exit.z - width / 2, exit.x + WALL / 2, exit.z + width / 2));
    return {
      id: `${kind}_${i + 1}`, kind, from: edge.from, to: edge.to, side: exit.side, x: exit.x, z: exit.z, y: from.floor ?? 0,
      width, height: from.built ? BORES[from.archetype]?.opening ?? 2.1 : 2.1, rect, isShut: Boolean(edge.shut),
      material: kind === "gate" ? dressed?.material ?? "iron" : "timber", opensInto: from.built ? "from" : "to",
      note: (kind === "gate" && dressed?.note) || `The way to ${places.find((p) => p.id === edge.to).name}`,
    };
  });
}

function hangDoors(layout) {
  const { colliders, canSee } = layout;
  layout.setDoor = (door, isShut) => {
    door.isShut = isShut;
    const at = colliders.indexOf(door.rect);
    if (isShut && at < 0) colliders.push(door.rect);
    if (!isShut && at >= 0) colliders.splice(at, 1);
  };
  for (const door of layout.doors) layout.setDoor(door, door.isShut);
  layout.canSee = (from, to) => {
    if (!canSee(from, to)) return false;
    const shut = layout.doors.filter((d) => d.isShut), steps = Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / 0.1);
    for (let i = 1; shut.length && i < steps; i++) {
      const x = mix(from.x, to.x, i / steps), z = mix(from.z, to.z, i / steps), y = mix(from.y, to.y, i / steps);
      if (shut.some((d) => inside(d.rect, x, z) && y < d.y + d.height)) return false;
    }
    return true;
  };
}

// --- All of it -------------------------------------------------------------

function countryBase(world) {
  const { seed } = world;
  const places = placeRects(world);
  const terrainAt = makeTerrain(places, seed);
  const walls = places.flatMap((p) => makeWalls(p, places.filter((o) => o !== p)));
  const colliders = walls.map(({ x0, z0, x1, z1 }) => box(x0, z0, x1, z1));
  return {
    places, walls, colliders, terrainAt, water: WATER,
    canSee: makeSight(places, walls, terrainAt), ...makeWalking(places, terrainAt, colliders),
  };
}

export function buildLayout(world) {
  const { seed } = world;
  const base = world.setting === "city" ? cityBase(world) : countryBase(world);
  const { places } = base;

  const door = places[0].exits[0], first = places[0].rect;
  const spawn = SIDES[door.side].dz
    ? { x: door.x, z: mix(door.z, door.z > centreZ(first) ? first.z0 : first.z1, 0.2) }
    : { x: mix(door.x, door.x > centreX(first) ? first.x0 : first.x1, 0.2), z: door.z };

  const last = places.at(-1).rect;
  const end = { x: mix(last.x0, last.x1, 0.6), z: centreZ(last) };

  const props = [], dropped = [], people = [];
  const context = { seed, places, props, dropped, people, landmarks: [spawn, end], ...base };
  for (const place of places) dressPlace(place, context);
  for (const place of places) seatPeople(place, context);

  const placeAt = (x, z) => places.reduce((best, p) =>
    (distanceTo(p.rect, x, z) < distanceTo(best.rect, x, z) ? p : best));
  const route = [spawn, ...world.edges.map((e) => places.find((p) => p.id === e.from).exits.find((x) => x.to === e.to))];
  route.push(end);

  // Names the story can use. Counted before anything changes, so a name always means the same thing.
  const count = {};
  for (const prop of props) prop.id = `${prop.kind}_${count[prop.kind] = (count[prop.kind] ?? 0) + 1}`;

  const layout = { ...base, seed, props, people, dropped, spawn, route, placeAt, doors: makeDoors(world, places, base.ways), changes: [] };
  hangDoors(layout);

  // Later arrivals go through the same rules as everything else, judged as if every door stood open.
  const withDoorsOpen = (work) => {
    const shut = layout.doors.filter((d) => d.isShut);
    for (const door of shut) layout.setDoor(door, false);
    try { return work(); } finally { for (const door of shut) layout.setDoor(door, true); }
  };
  layout.addProp = (prop, near, id) => withDoorsOpen(() => {
    const place = places.find((p) => p.id === near.place), before = props.length;
    const existing = props.filter((p) => p.place === place.id && p.foot);
    existing.push(...people.map(({ foot }) => ({ kind: "stool", foot })));
    dressPlace({ ...place, props: [{ ...prop, count: 1, zone: "scattered" }] }, context, { near, existing });
    if (props.length === before) return false;
    props.at(-1).id = id;
    return true;
  });
  layout.addPerson = (person, placeId) => withDoorsOpen(() => {
    const before = people.length;
    seatPeople(places.find((p) => p.id === placeId), context, [person]);
    return people.length > before;
  });
  layout.remove = (list, thing) => {
    list.splice(list.indexOf(thing), 1);
    const at = base.colliders.indexOf(thing.foot);
    if (at >= 0) base.colliders.splice(at, 1);
  };
  return layout;
}

/** The walk from the first place towards the last, as far as open doors allow. */
export function walkAsFar(layout) {
  const path = [];
  for (let i = 1; i < layout.route.length; i++) {
    const leg = findPath(layout.route[i - 1], layout.route[i], layout.limit, layout.canStep);
    if (!leg) return { path, isWhole: false };
    path.push(...leg);
  }
  return { path, isWhole: true };
}

/** The whole walk, or null if any of it is shut. */
export function walkRoute(layout) {
  const { path, isWhole } = walkAsFar(layout);
  return isWhole ? path : null;
}

/** A short code for "is this the same world?". */
export function fingerprint(layout) {
  const mm = (v) => Math.round(v * 1000);
  const ground = [];
  for (let x = layout.limit.x0; x < layout.limit.x1; x += 5) {
    for (let z = layout.limit.z0; z < layout.limit.z1; z += 5) ground.push(mm(layout.terrainAt(x, z)));
  }
  const things = [...layout.props, ...layout.people].map((p) => [p.kind ?? p.name, mm(p.x), mm(p.y), mm(p.z)].join());
  const story = layout.changes.length ? [JSON.stringify(layout.changes)] : [];
  return hash(layout.walls.length, ground.join(), things.join("|"), ...story).toString(16).padStart(8, "0");
}

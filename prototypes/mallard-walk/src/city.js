// The city: everything is solid masonry except the places, and the ways between them.
// Upper places are streets under the sky; lower ones are passages cut through brick.

import { clamp, mix } from "./random.js";
import {
  BODY_RADIUS, box, centreX, centreZ, distanceTo, inside, MAX_SLOPE, OPPOSITE, overlaps, runsEastWest, SIDES,
} from "./plan.js";

const LEVEL = { upper: 0, lower: -3.4 };
export const SKYLINE = 8;
const EXTENSION = 35;
const WIDTHS = { door: 1.4, hatch: 1.2, gap: 3, steps: 2.4, water: 2.4 };
// wall: height of the straight part. rise: how far the vault climbs above it. opening: doorway height.
export const BORES = {
  quay: { wall: 2.7, rise: 1.2, opening: 2.2 },
  alcove: { wall: 2.6, rise: 0.9, opening: 2.1 },
  flue: { wall: 1.35, rise: 0.4, opening: 1.55 },
};
export const QUAY_WATER = -0.55; // below the walkway

export function cityBase(world) {
  const places = world.places.map((p) => ({ ...p, built: true, exits: [], floor: LEVEL[p.level] }));
  const byId = new Map(places.map((p) => [p.id, p]));
  const sidesOf = (id) => world.edges.flatMap((e) => [e.from === id && e.side, e.to === id && OPPOSITE[e.side]]).filter(Boolean);
  const ways = [];

  const settle = (place, shell) => {
    place.shell = shell;
    Object.assign(place, walkwayOf(place, sidesOf(place.id)));
  };
  settle(places[0], box(-places[0].size[0] / 2, -places[0].size[1] / 2, places[0].size[0] / 2, places[0].size[1] / 2));

  for (const edge of world.edges) {
    const from = byId.get(edge.from), to = byId.get(edge.to), { dx, dz } = SIDES[edge.side];
    const length = from.floor !== to.floor ? 6.5 : from.level === "upper" ? 6 : 0.9;
    const [w, d] = to.size;
    // Lined up on the part of `from` you can stand on, then nudged so both walkways meet.
    const place = (cx, cz) => settle(to, box(cx - w / 2, cz - d / 2, cx + w / 2, cz + d / 2));
    const s = from.shell, r = from.rect;
    const cx = dx ? (dx > 0 ? s.x1 + length + w / 2 : s.x0 - length - w / 2) : centreX(r);
    const cz = dz ? (dz > 0 ? s.z1 + length + d / 2 : s.z0 - length - d / 2) : centreZ(r);
    place(cx, cz);
    place(cx + (dx ? 0 : centreX(r) - centreX(to.rect)), cz + (dz ? 0 : centreZ(r) - centreZ(to.rect)));

    const way = connect(from, to, edge);
    const clash = [...places.filter((p) => p !== to && p !== from && p.shell).map((p) => [p.id, p.shell]), ...ways.map((v) => ["a passage", v.rect])]
      .find(([, rect]) => overlaps(rect, to.shell) || overlaps(rect, way.rect));
    if (clash) throw new Error(`${to.id} would run into ${clash[0]}`);
    ways.push(way);
  }

  for (const place of places.filter((p) => p.archetype === "street")) place.runsOn = extension(place, places, ways);
  const all = [...places.map((p) => p.shell), ...ways.map((w) => w.rect)];
  const limit = all.reduce((a, r) => box(Math.min(a.x0, r.x0 - 1), Math.min(a.z0, r.z0 - 1), Math.max(a.x1, r.x1 + 1), Math.max(a.z1, r.z1 + 1)));

  const groundAt = (x, z) => {
    if (places.some((p) => inside(p.rect, x, z))) return places.find((p) => inside(p.rect, x, z)).floor;
    const way = ways.find((w) => inside(w.rect, x, z, 0.01));
    if (way) return heightOn(way, x, z);
    return places.reduce((a, p) => (distanceTo(p.shell, x, z) < distanceTo(a.shell, x, z) ? p : a)).floor;
  };
  const onFloor = (x, z) => places.some((p) => inside(p.rect, x, z)) || ways.some((w) => inside(w.rect, x, z, 0.01));
  const colliders = [];
  const isClear = (x, z, list = colliders) => {
    const r = BODY_RADIUS;
    return onFloor(x, z) && onFloor(x - r, z) && onFloor(x + r, z) && onFloor(x, z - r) && onFloor(x, z + r)
      && !list.some((c) => inside(c, x, z, r));
  };
  const canStep = (x0, z0, x1, z1) => isClear(x1, z1)
    && Math.abs(groundAt(x1, z1) - groundAt(x0, z0)) <= Math.hypot(x1 - x0, z1 - z0) * MAX_SLOPE + 0.12;

  return {
    places, ways, walls: [], colliders, limit, bounds: limit, water: LEVEL.lower + QUAY_WATER,
    terrainAt: groundAt, groundAt, isClear, canStep, canSee: makeSight(places, ways),
  };
}

/** Where you can stand: all of a place, except that a quay gives up a strip to the water. */
function walkwayOf(place, sides) {
  const s = place.shell;
  if (place.archetype !== "quay") return { rect: s, open: null };
  const eastWest = runsEastWest(s), across = eastWest ? s.z1 - s.z0 : s.x1 - s.x0, keep = Math.max(2.3, across * 0.6);
  const against = (eastWest ? ["N", "S"] : ["E", "W"]).find((side) => sides.includes(side)) ?? (eastWest ? "S" : "E");
  const rect = {
    N: box(s.x0, s.z0, s.x1, s.z0 + keep), S: box(s.x0, s.z1 - keep, s.x1, s.z1),
    E: box(s.x1 - keep, s.z0, s.x1, s.z1), W: box(s.x0, s.z0, s.x0 + keep, s.z1),
  }[against];
  return { rect, open: OPPOSITE[against] };
}

function connect(from, to, edge) {
  const { dx, dz } = SIDES[edge.side], a = from.rect, b = to.rect;
  const low = dz ? Math.max(a.x0, b.x0) : Math.max(a.z0, b.z0), high = dz ? Math.min(a.x1, b.x1) : Math.min(a.z1, b.z1);
  const middle = (low + high) / 2, width = Math.min(WIDTHS[edge.via], high - low - 0.1);
  if (width < 0.9) throw new Error(`No room for a way from ${from.id} to ${to.id}`);
  const near = { N: from.shell.z0, S: from.shell.z1, E: from.shell.x1, W: from.shell.x0 }[edge.side];
  const far = { N: to.shell.z1, S: to.shell.z0, E: to.shell.x0, W: to.shell.x1 }[edge.side];
  const [lo, hi] = [Math.min(near, far), Math.max(near, far)];
  const rect = dz ? box(middle - width / 2, lo, middle + width / 2, hi) : box(lo, middle - width / 2, hi, middle + width / 2);
  const exit = (at) => (dz ? { x: middle, z: at } : { x: at, z: middle });
  from.exits.push({ ...exit(near), side: edge.side, via: edge.via, to: to.id, width });
  to.exits.push({ ...exit(far), side: OPPOSITE[edge.side], via: edge.via, to: from.id, width });
  return { rect, side: edge.side, via: edge.via, near, far, y0: from.floor, y1: to.floor, width, from: from.id, to: to.id, lengthwise: dx ? "x" : "z" };
}

const heightOn = (way, x, z) =>
  mix(way.y0, way.y1, clamp(((way.lengthwise === "x" ? x : z) - way.near) / (way.far - way.near), 0, 1));

/** A street with nothing at its end carries on into the fog, as streets do. Nobody can walk there. */
function extension(place, places, ways) {
  const s = place.shell;
  return (runsEastWest(s) ? ["E", "W"] : ["N", "S"]).filter((side) => {
    if (place.exits.some((e) => e.side === side)) return false;
    const strip = extensionRect(s, side);
    return ![...places.filter((p) => p !== place).map((p) => p.shell), ...ways.map((w) => w.rect)].some((r) => overlaps(r, strip, 3));
  });
}
export const extensionRect = (s, side) => ({
  N: box(s.x0, s.z0 - EXTENSION, s.x1, s.z0), S: box(s.x0, s.z1, s.x1, s.z1 + EXTENSION),
  E: box(s.x1, s.z0, s.x1 + EXTENSION, s.z1), W: box(s.x0 - EXTENSION, s.z0, s.x0, s.z1),
})[side];

/** Sight stays inside what has been hollowed out, under each ceiling and doorway. */
function makeSight(places, ways) {
  const isOpen = (x, y, z) => {
    for (const p of places) {
      const bore = BORES[p.archetype];
      if (inside(p.shell, x, z) && (!bore || y < p.floor + bore.wall + bore.rise)) return true;
    }
    return ways.some((w) => inside(w.rect, x, z, 0.01) && y > heightOn(w, x, z) - 0.05
      && (Math.max(w.y0, w.y1) === LEVEL.upper || y < w.y0 + 2.2));
  };
  return (from, to) => {
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z, steps = Math.ceil(Math.hypot(dx, dy, dz) / 0.12);
    for (let i = 1; i < steps - 4; i++) {
      if (!isOpen(from.x + (dx * i) / steps, from.y + (dy * i) / steps, from.z + (dz * i) / steps)) return false;
    }
    return true;
  };
}

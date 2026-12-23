// What the city's places look like from inside: facades, vaults, and the ways between.

import * as THREE from "three";
import { BORES, extensionRect, QUAY_WATER, SKYLINE } from "./city.js";
import { centreX, centreZ, runsEastWest, SIDES, solidRuns } from "./plan.js";
import { random } from "./random.js";

const tint = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const FACES = [["brick", "#ffffff"], ["brick", "#c9b8b0"], ["brick", "#a59a98"], ["plaster", "#8f8a7c"], ["ashlar", "#a9a59c"]];

/** A box given by its plan rectangle and its bottom and top. */
function slab(batch, surface, r, y0, y1, options = {}) {
  batch.box(surface, r.x1 - r.x0, y1 - y0, r.z1 - r.z0, { x: centreX(r), y: (y0 + y1) / 2, z: centreZ(r), ...options });
}

/** One side of a rectangle: where it lies, which way it runs, and a frame facing inward. */
function sideOf(rect, side) {
  const alongX = Boolean(SIDES[side].dz);
  const fixed = { N: rect.z0, S: rect.z1, E: rect.x1, W: rect.x0 }[side];
  return {
    start: alongX ? rect.x0 : rect.z0, end: alongX ? rect.x1 : rect.z1, yaw: (SIDES[side].turn * Math.PI) / 2,
    at: (along) => (alongX ? { x: along, z: fixed } : { x: fixed, z: along }),
  };
}
const openings = (place, side) => place.exits.filter((e) => e.side === side).map((e) => {
  const along = SIDES[side].dz ? e.x : e.z;
  return [along - e.width / 2, along + e.width / 2];
});

// --- Streets ---------------------------------------------------------------

export function street(place, layout, batch) {
  const rng = random(layout.seed, place.id, "facades");
  const pave = (r) => { batch.at(0, 0, 0); slab(batch, place.ground, r, place.floor - 0.3, place.floor); };
  pave(place.shell);
  for (const side of Object.keys(SIDES)) {
    if (place.runsOn.includes(side)) continue;
    const line = sideOf(place.shell, side);
    for (const run of solidRuns(line.start, line.end, openings(place, side))) terrace(batch, line, run, place, rng);
  }
  for (const end of place.runsOn) {
    const beyond = extensionRect(place.shell, end);
    pave(beyond);
    for (const side of Object.keys(SIDES).filter((s) => Boolean(SIDES[s].dz) !== Boolean(SIDES[end].dz))) {
      const line = sideOf(beyond, side);
      terrace(batch, line, [line.start, line.end], place, rng);
    }
    barrier(batch, sideOf(place.shell, end));
  }
}

function terrace(batch, line, [from, to], place, rng) {
  const count = Math.max(1, Math.round((to - from) / 5.5)), width = (to - from) / count;
  for (let i = 0; i < count; i++) {
    const { x, z } = line.at(from + (i + 0.5) * width);
    batch.at(x, place.floor, z, line.yaw);
    house(batch, width, place, rng);
  }
}

function house(batch, w, place, rng) {
  const floors = Math.floor(rng.between(2, 4.99)), storey = rng.between(2.7, 3.1), h = Math.max(SKYLINE - 0.5, floors * storey + 1.2);
  const [surface, colour] = rng() < 0.6 ? [place.walls, "#d8ccc6"] : rng.pick(FACES), depth = 3;
  batch.box(surface, w, h + 0.3, depth, { y: h / 2 - 0.15, z: -depth / 2, tint: tint(colour) });
  batch.box("ashlar", w, 0.7, 0.1, { y: 0.35, z: 0.02 }).box("ashlar", w, 0.22, 0.35, { y: h, z: 0.08 });
  batch.box("slate", w, 0.15, depth + 0.6, { y: h + 0.95, z: -depth / 2, rx: 0.55 });
  if (rng() < 0.6) batch.box("brick", 0.7, 2.6, 0.6, { x: rng.between(-w / 3, w / 3), y: h + 1.6, z: -2 });
  if (w < 1.4) return;

  const bays = Math.max(1, Math.floor(w / 1.7)), door = Math.floor(rng() * bays);
  for (let bay = 0; bay < bays; bay++) {
    const x = ((bay + 0.5) / bays - 0.5) * w;
    for (let floor = 0; floor * storey + 2.6 < h; floor++) {
      if (floor === 0 && bay === door) doorway(batch, x);
      else sash(batch, x, floor * storey + 1.65, rng() < (floor ? 0.24 : 0.12));
    }
  }
}

function sash(batch, x, y, isLit) {
  batch.box("ashlar", 1.05, 0.12, 0.2, { x, y: y - 0.72, z: 0.04 }).box("ashlar", 1.05, 0.2, 0.12, { x, y: y + 0.74, z: 0.02 });
  batch.box(isLit ? "lit" : "glass", 0.8, 1.3, 0.04, { x, y, z: 0.01 });
  for (const dx of [-0.4, 0, 0.4]) batch.box("timber", 0.05, 1.32, 0.07, { x: x + dx, y, z: 0.02 });
  for (const dy of [-0.64, 0, 0.64]) batch.box("timber", 0.84, 0.05, 0.07, { x, y: y + dy, z: 0.02 });
}

function doorway(batch, x) {
  batch.box("ashlar", 1.4, 2.6, 0.12, { x, y: 1.3, z: 0.02 }).box("timber", 0.95, 2.15, 0.1, { x, y: 1.1, z: 0.07, tint: tint("#5f6a68") });
  batch.box("ashlar", 1.5, 0.14, 0.5, { x, y: 0.07, z: 0.2 }).ball("copper", 0.04, { x: x + 0.34, y: 1.05, z: 0.15 });
}

function barrier(batch, line) {
  const middle = (line.start + line.end) / 2, half = (line.end - line.start) / 2, { x, z } = line.at(middle);
  batch.at(x, 0, z, line.yaw);
  for (let at = -half + 0.6; at <= half - 0.5; at += 2) {
    for (const lean of [-0.25, 0.25]) batch.box("timber", 0.09, 1.15, 0.09, { x: at, y: 0.55, z: lean, rx: -lean * 1.3 });
  }
  for (const y of [0.55, 0.98]) batch.box("timber", half * 2 - 0.6, 0.18, 0.05, { y, tint: tint("#c9b79a") });
}

// --- Passages cut through brick --------------------------------------------

export function bore(place, layout, batch, group, water) {
  const s = place.shell, f = place.floor, { wall, rise, opening } = BORES[place.archetype], eastWest = runsEastWest(s);
  batch.at(0, 0, 0);
  slab(batch, place.ground, place.rect, f - 0.25, f);
  if (place.open) quayside(place, batch, group, water);

  for (const side of Object.keys(SIDES)) {
    const line = sideOf(s, side), isEnd = Boolean(SIDES[side].dz) !== eastWest, top = wall + (isEnd ? rise : 0), holes = openings(place, side);
    const piece = (from, to, y0, y1, surface = place.walls) => {
      const { x, z } = line.at((from + to) / 2);
      batch.at(x, f, z, line.yaw).box(surface, to - from, y1 - y0, 0.4, { y: (y0 + y1) / 2, z: -0.2 });
    };
    for (const [from, to] of solidRuns(line.start - 0.4, line.end + 0.4, holes)) piece(from, to, -1.2, top);
    for (const [from, to] of holes) {
      piece(from, to, opening, top);
      const { x, z } = line.at((from + to) / 2);
      batch.at(x, f, z, line.yaw).box("ashlar", to - from + 0.5, 0.28, 0.5, { y: opening + 0.1, z: -0.2 });
      for (const edge of [-1, 1]) batch.box("ashlar", 0.24, opening, 0.5, { x: edge * ((to - from) / 2 + 0.12), y: opening / 2, z: -0.2 });
    }
  }

  // Everything below is measured with the passage running along z.
  const across = eastWest ? s.z1 - s.z0 : s.x1 - s.x0, length = eastWest ? s.x1 - s.x0 : s.z1 - s.z0;
  batch.at(centreX(s), f + wall, centreZ(s), eastWest ? Math.PI / 2 : 0);
  const half = across / 2 + 0.02;
  batch.add(new THREE.CylinderGeometry(half, half, length, 28, 1, true, Math.PI / 2, Math.PI), place.walls, { sz: rise / half, rx: Math.PI / 2 });
  const ribs = Math.max(1, Math.round(length / 4));
  for (let i = 0; i <= ribs; i++) {
    const z = (i / ribs - 0.5) * (length - 0.3);
    batch.add(new THREE.TorusGeometry(half - 0.02, 0.1, 6, 24, Math.PI), "ashlar", { z, sy: rise / half });
    for (const x of [-1, 1]) batch.box("ashlar", 0.16, wall, 0.3, { x: x * (across / 2 - 0.04), y: -wall / 2, z });
  }
}

/** The drop, the water, and the grating it leaves by. */
function quayside(place, batch, group, water) {
  const s = place.shell, f = place.floor, level = f + QUAY_WATER;
  const line = sideOf(place.rect, place.open), { x, z } = line.at((line.start + line.end) / 2);
  batch.at(x, f, z, line.yaw).box("ashlar", line.end - line.start, 1.3, 0.3, { y: -0.63, z: 0.13 });

  const eastWest = runsEastWest(s), w = s.x1 - s.x0, d = s.z1 - s.z0;
  const surface = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), { uv } = surface.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * 0.35, uv.getY(i) * d * 0.35);
  const mesh = new THREE.Mesh(surface, water);
  mesh.position.set(centreX(s), level, centreZ(s));
  group.add(mesh);

  const span = (eastWest ? d : w) - (eastWest ? place.rect.z1 - place.rect.z0 : place.rect.x1 - place.rect.x0);
  for (const end of eastWest ? ["E", "W"] : ["N", "S"]) {
    const wall = sideOf(s, end), away = SIDES[place.open], middle = wall.at(0);
    const at = eastWest ? { x: middle.x, z: (away.dz > 0 ? s.z1 : s.z0) - away.dz * span / 2 } : { x: (away.dx > 0 ? s.x1 : s.x0) - away.dx * span / 2, z: middle.z };
    batch.at(at.x, level, at.z, wall.yaw).box("soot", span * 0.7, 1.3, 0.06, { y: 0.4, z: 0.01 });
    for (let i = -2; i <= 2; i++) batch.box("iron", 0.05, 1.35, 0.05, { x: i * span * 0.14, y: 0.42, z: 0.09 });
    batch.box("ashlar", span * 0.8, 0.18, 0.2, { y: 1.12, z: 0.05 });
  }
}

// --- The ways between ------------------------------------------------------

export function passage(way, layout, batch) {
  const { rect, near, far, y0, y1, width, lengthwise } = way, length = Math.abs(far - near);
  const isUnderSky = Math.max(y0, y1) === 0, top = isUnderSky ? SKYLINE : y0 + 2.6, base = Math.min(y0, y1) - 0.3;
  batch.at(0, 0, 0);
  for (const edge of [-1, 1]) {
    const off = edge * (width / 2 + 0.2);
    const wall = lengthwise === "x" ? { x: centreX(rect), z: centreZ(rect) + off } : { x: centreX(rect) + off, z: centreZ(rect) };
    batch.box("brick", lengthwise === "x" ? length : 0.4, top - base, lengthwise === "x" ? 0.4 : length, { ...wall, y: (top + base) / 2 });
  }
  if (!isUnderSky) slab(batch, "brick", rect, way.via === "hatch" ? y0 + 1.6 : y0 + 2.25, top);
  if (y0 === y1) { slab(batch, isUnderSky ? "cobble" : "ashlar", rect, y0 - 0.25, y0); return; }

  // Steps, with the wall above the lower doorway closed up to the rooftops.
  const forward = Math.sign(far - near), count = Math.ceil(Math.abs(y1 - y0) / 0.19), tread = length / count;
  const turn = lengthwise === "x" ? (forward > 0 ? Math.PI / 2 : -Math.PI / 2) : (forward > 0 ? 0 : Math.PI);
  const start = lengthwise === "x" ? { x: near, z: centreZ(rect) } : { x: centreX(rect), z: near };
  batch.at(start.x, 0, start.z, turn);
  for (let i = 0; i < count; i++) {
    const y = y0 + ((y1 - y0) * (i + 0.5)) / count;
    batch.box("ashlar", width, 0.5, tread + 0.05, { y: y - 0.25, z: (i + 0.5) * tread, tint: tint("#ffffff", 0.9 + (i % 3) * 0.08) });
  }
  const slope = Math.atan2(y1 - y0, length), run = Math.hypot(length, y1 - y0);
  for (const x of [-1, 1]) batch.tube("iron", 0.03, 0.03, run, { x: x * (width / 2 - 0.1), y: (y0 + y1) / 2 + 0.95, z: length / 2, rx: Math.PI / 2 - slope, sides: 6 });
  const lower = y0 < y1 ? 0.2 : length - 0.2, floor = Math.min(y0, y1);
  batch.box("brick", width + 0.1, SKYLINE - floor - 2.4, 0.3, { y: (SKYLINE + floor + 2.4) / 2, z: lower });
}

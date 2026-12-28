// The ways into the ground, seen from outside, and what the walls down there are like. Measured as a house is: x along the front, z
// inwards, the door in the middle of the front at -z.
import * as THREE from "three";
import { tint } from "./houses.js";
import { boulder } from "./stones.js";

const { PI } = Math, OAK = tint("#8a6a4a", 1.1), IRON = tint("#ffffff", 1.4), PALE = tint("#cfc8b8", 1.2), TURF = tint("#a4b070", 1.9);

/** Grown-over ground heaped on whatever lies below, but for the front. */
function mound(b, w, d, high, rng, surface = "grass", shade = TURF) {
  b.ball(surface, 1, { y: 0.1, z: d * 0.14, sx: w * 0.62, sy: high, sz: d * 0.52, detail: 3, tint: shade });
  for (let i = 0; i < 7; i++) { const a = rng.between(0.1, 0.9) * PI; b.ball(surface, 1, { x: Math.cos(a) * w * 0.52, y: 0, z: d * 0.1 + Math.sin(a) * d * 0.4, sx: rng.between(0.9, 1.6), sy: rng.between(0.5, 1.1), sz: rng.between(0.9, 1.5), detail: 2, tint: shade }); }
}
/** The dark inside a doorway, or a door that shuts it. */
function doorway(b, z, wide, high, isOpen, kind, [post, shade]) {
  b.box("soot", wide, high, 0.06, { y: high / 2, z });
  for (const x of [-1, 1]) b.box(post, 0.3, high + 0.15, 0.45, { x: x * (wide / 2 + 0.13), y: high / 2, z: z - 0.1, tint: shade });
  b.box(post, wide + 0.95, 0.34, 0.5, { y: high + 0.14, z: z - 0.1, tint: shade });
  if (isOpen) return;
  const isMetal = /iron|hatch/.test(kind); b.box(isMetal ? "metal" : "timber", wide * 0.96, high * 0.97, 0.09, { y: high * 0.49, z: z - 0.07, tint: isMetal ? tint("#6f6a62") : tint("#8a6a4c", 1.15) });
  for (const y of [0.25, 0.75]) b.box("iron", wide * 0.9, 0.08, 0.11, { y: high * y, z: z - 0.09, tint: IRON });
}
const rocks = (b, rng, n, w, z, big = 1) => { for (let i = 0; i < n; i++) { const r = rng.between(0.3, 0.75) * big; b.add(boulder(rng, { tall: 1 }), "rock", { x: rng.pick([-1, 1]) * rng.between(w * 0.32, w * 0.62), y: r * 0.15, z: z + rng.between(-1, 0.8), ry: rng() * 6, sx: r, sy: r, sz: r }); } };

const FORMS = {
  cave(b, w, d, rng) {
    // Great stones leaning together, and the gap that was left between them.
    for (const [x, y, z, r, k] of [[-w * 0.3, 0.4, 0, 2.9, 1.1], [w * 0.31, 0.3, 0.2, 2.8, 1.2], [0, 2.9, 0.5, 2.7, 0.75], [-w * 0.1, 1, d * 0.3, 3.4, 1], [w * 0.16, 0.8, d * 0.32, 3.1, 1.1]]) b.add(boulder(rng, { tall: k }), "rock", { x, y, z, ry: rng() * 6, sx: r, sy: r, sz: r });
    b.ball("soot", 1, { y: 0.75, z: -d * 0.27, sx: 1.05, sy: 1.75, sz: 0.5, detail: 3, tint: tint("#000000") }); for (const [x, y, r] of [[-1.35, 0.5, 0.95], [1.4, 0.45, 0.9], [-0.75, 2.35, 0.9], [0.8, 2.4, 0.95]]) b.add(boulder(rng, { tall: 1.1 }), "rock", { x, y, z: -d * 0.3, ry: rng() * 6, sx: r, sy: r, sz: r }); rocks(b, rng, 7, w, -d / 2 + 0.6, 1.1);
  },
  mound(b, w, d, rng) {
    // Ground heaped up too evenly, brush that has been laid and not grown, and a stone or two that are squarer than they ought to be.
    mound(b, w, d, 2.5, rng); b.box("ashlar", 1.5, 0.34, 0.5, { x: 0.4, y: 0.95, z: -d * 0.36, rz: 0.12, tint: PALE }); rocks(b, rng, 4, w, -d / 2 + 0.9, 0.7);
    // It lies on the slope, thickest where the way in is.
    const on = (x, y) => d * 0.14 - d * 0.52 * Math.sqrt(Math.max(0.05, 1 - (x / (w * 0.62)) ** 2 - ((y - 0.1) / 2.5) ** 2)), spot = () => { const x = (rng() + rng() - 1) * 2, y = rng.between(0.1, 1.75); return { x, y, z: on(x, y) }; };
    for (let i = 0; i < 70; i++) { const r = rng.between(0.1, 0.26); b.ball("grass", 1, { ...spot(), sx: r * 1.5, sy: r * 0.8, sz: r, detail: 1, tint: tint(rng.pick(["#8f8a52", "#7f7a48", "#94754a", "#6f7d45", "#a08a5a"]), 1.9) }); }
    for (let i = 0; i < 14; i++) { const p = spot(); b.tube("timber", 0.012, 0.028, rng.between(0.7, 1.5), { ...p, z: p.z - 0.06, rx: -0.5 - p.y * 0.25, rz: rng.between(0.7, 2.4), sides: 4, tint: tint("#8a7458", 1.3) }); }
  },
  adit(b, w, d, rng, isOpen, kind) {
    mound(b, w, d, 3.4, rng, "grass", tint("#c9ae7c", 1.9)); const z = -d / 2 + 0.5;
    b.box("ashlar", w * 0.6, 2.9, 1.2, { y: 1.3, z: z + 0.75, tint: tint("#a8906f", 1.05) }); doorway(b, z, 1.7, 2.1, isOpen, kind, ["timber", OAK]);
    for (const x of [-0.4, 0.4]) b.box("iron", 0.07, 0.07, 2.6, { x, y: 0.05, z: z - 1.1, tint: IRON }); for (let i = 0; i < 5; i++) b.box("timber", 1.25, 0.06, 0.18, { y: 0.02, z: z - 0.2 - i * 0.5, tint: OAK });
    rocks(b, rng, 5, w, z, 0.7);
  },
  crypt(b, w, d, rng, isOpen, kind, walls) {
    mound(b, w, d, 2.9, rng); const z = -d / 2 + 0.45, wall = { tint: tint(walls.wallTint, 1.15) };
    b.box(walls.wall, 3.6, 2.7, 1.5, { y: 1.25, z: z + 0.75, ...wall }).box("ashlar", 4, 0.26, 1.9, { y: 2.7, z: z + 0.7, tint: PALE }).box("ashlar", 2, 0.16, 0.8, { y: 0.06, z: z - 0.5, tint: PALE });
    const gable = new THREE.CylinderGeometry(1, 1, 1, 3).rotateX(PI / 2).rotateZ(PI); b.add(gable, walls.wall, { y: 3.05, z: z + 0.5, sx: 1.9, sy: 0.75, sz: 1, ...wall }); doorway(b, z, 1.25, 2.05, isOpen, kind, ["ashlar", PALE]);
  },
  temple(b, w, d, rng, isOpen, kind, walls) {
    const wall = { tint: tint(walls.wallTint, 1.15) }; mound(b, w * 1.05, d, 1.7, rng);
    for (const [k, y, h] of [[1, 0.5, 1.6], [0.78, 1.8, 1.3], [0.56, 3, 1.2]]) b.box("ashlar", w * k, h, d * k * 0.9, { y, z: d * 0.05, tint: tint("#b8aa92", 1.1) }).box("ashlar", w * k + 0.25, 0.16, d * k * 0.9 + 0.25, { y: y + h / 2, z: d * 0.05, tint: PALE });
    b.box(walls.wall, 3.1, 2.7, 1.4, { y: 1.35, z: -d / 2 + 1, ...wall }).box("ashlar", 3.5, 0.24, 1.7, { y: 2.78, z: -d / 2 + 1, tint: PALE }); doorway(b, -d / 2 + 0.3, 1.4, 2.1, isOpen, kind, ["ashlar", tint("#c98a62", 1.1)]);
    for (const x of [-1, 1]) b.tube("ashlar", 0.24, 0.3, 2.3, { x: x * 2.1, y: 1.15, z: -d / 2 + 0.1, sides: 8, tint: tint("#c9b79a", 1.1) }).ball("ashlar", 0.36, { x: x * 2.1, y: 2.45, z: -d / 2 + 0.1, detail: 1, tint: tint("#c9b79a", 1.1) });
    b.tube("timber", 0.12, 0.2, 2.6, { x: w * 0.2, y: 4.6, z: d * 0.1, tint: OAK }); for (const [x, y, z] of [[0, 0, 0], [0.7, -0.3, 0.3], [-0.6, -0.2, -0.4]]) b.ball("grass", 0.95, { x: w * 0.2 + x, y: 6 + y, z: d * 0.1 + z, detail: 2, tint: tint("#7a9a52", 1.2) });
  },
  wreck(b, w, d, rng, isOpen, kind, walls) {
    // A length of hull, sunk at the far end, with its ribs showing where the plates have gone.
    const wall = { tint: tint(walls.wallTint, 1.1) }, r = w * 0.44;
    b.add(new THREE.CylinderGeometry(r * 0.8, r, d * 1.25, 14, 1).rotateX(PI / 2), "metal", { y: 1.1, z: d * 0.14, rx: 0.12, ...wall }); for (let i = 0; i < 5; i++) b.add(new THREE.TorusGeometry(r * (1 - i * 0.045) + 0.02, 0.09, 5, 22), "iron", { y: 1.35 - i * 0.2, z: -d * 0.4 + i * d * 0.22, tint: IRON });
    b.box("metal", 2.3, 2.6, 0.7, { y: 1.25, z: -d / 2 + 0.6, tint: tint("#7d868b") }); doorway(b, -d / 2 + 0.24, 1.3, 2, isOpen, kind, ["metal", tint("#b5793e", 1.1)]);
    b.box("metal", 0.16, 3.4, 1.9, { x: r * 0.5, y: r + 1.6, z: d * 0.2, rz: -0.2, ...wall }).box("glow", 0.3, 0.07, 0.06, { y: 2.32, z: -d / 2 - 0.05, tint: tint("#e0503a", 1.4) }); mound(b, w * 0.9, d * 0.8, 1.3, rng, "grass", tint("#c7a67c", 1.9));
  },
};
/** A table under a striped awning, with things on it that nobody needs. */
export function stand(b, { w, d, front }) {
  const x = front.x - w / 2 + 3.6, z = -d / 2 - 4.2, WOOD = tint("#b08c60", 1.2);
  b.box("timber", 2.4, 0.07, 0.95, { x, y: 0.86, z, tint: WOOD }).box("cloth", 2.44, 0.62, 0.04, { x, y: 0.55, z: z - 0.48, tint: tint("#a8452f", 1.4) });
  for (const s of [-1, 1]) for (const t of [-1, 1]) b.tube("timber", 0.045, 0.05, t < 0 ? 2.05 : 2.5, { x: x + s * 1.15, y: t < 0 ? 1.02 : 1.25, z: z + t * 0.42, sides: 6, tint: OAK });
  for (let i = 0; i < 6; i++) b.box("cloth", 0.45, 0.03, 1.5, { x: x - 1.12 + i * 0.45, y: 2.32, z, rx: -0.4, tint: tint(i % 2 ? "#e8dcc0" : "#a8452f", 1.35) });
  for (let i = 0; i < 9; i++) { const at = { x: x - 0.95 + i * 0.24, z: z + ((i * 7) % 5) * 0.1 - 0.2 }; if (i % 3 === 0) b.tube("pane", 0.06, 0.06, 0.16, { ...at, y: 0.98, sides: 10 }); else if (i % 3 === 1) b.ball("mud", 0.08, { ...at, y: 0.97, detail: 1, tint: tint("#b0683e", 1.5) }); else b.tube("copper", 0.07, 0.07, 0.02, { ...at, y: 0.94, sides: 12 }); }
}
/** Adds the way into a dungeon to a batch already placed at its centre, front to -z. */
export function entrance(b, h, rng) { FORMS[h.form](b, h.w, h.d, rng, h.isOpen, h.front.kind, h.walls); }

/** A bumpy sheet of rock over a wall or a roof: `put` gives a spot on it from how far along and across, and how far it stands out. */
function sheet(b, surface, long, high, shade, put, isRoof = false, isCut = () => false) {
  const nx = Math.max(2, Math.round(long / 0.45)), ny = Math.max(2, Math.round(high / 0.45)), at = [], p = (i, j) => put((i / nx) * long, (j / ny) * high);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const [q, r, s, t] = [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)]; if (isCut([q, r, s, t])) continue; at.push(...(isRoof ? [q, r, s, q, s, t] : [q, s, r, q, t, s]).flat()); }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.computeVertexNormals(); b.add(g, surface, { tint: shade });
}
/** Rock that nobody cut straight. No wall stands out so far that one could walk into it, and round a way through there is none of it. */
export function rough(b, { id, rect, dug, ways }, high, rng) {
  const shade = tint(dug.wallTint, 1.25), seed = rng() * 100, wave = (u, v) => 0.5 + 0.25 * Math.sin(u * 1.7 + seed) + 0.17 * Math.sin(u * 3.9 + v * 2.3 + seed * 2) + 0.12 * Math.sin(v * 4.1 - u * 2.2 + seed * 3);
  const calm = (x, z) => Math.min(1, ...ways.map((w) => (w.at ? Math.max(0, (Math.hypot(w.at[0] - x, w.at[1] - z) - 0.75) / 0.7) : 1))), out = (x, z, u, v) => 0.02 + 0.3 * wave(u, v) * calm(x, z), { x: x0, y: z0, w, d } = rect, x1 = x0 + w, z1 = z0 + d;
  // Where there is a way through, there is a hole in it.
  const isCut = (spots) => ways.some((q) => q.at && spots.some(([x, y, z]) => y < 1.9 && Math.hypot(q.at[0] - x, q.at[1] - z) < 0.62));
  // Each is wound so that its face looks into the room.
  sheet(b, dug.wall, w, high, shade, (t, y) => [x1 - t, y, z0 + out(x1 - t, z0, t, y)], false, isCut); sheet(b, dug.wall, w, high, shade, (t, y) => [x0 + t, y, z1 - out(x0 + t, z1, t + 40, y)], false, isCut);
  sheet(b, dug.wall, d, high, shade, (t, y) => [x0 + out(x0, z0 + t, t + 80, y), y, z0 + t], false, isCut); sheet(b, dug.wall, d, high, shade, (t, y) => [x1 - out(x1, z1 - t, t + 120, y), y, z1 - t], false, isCut);
  if (dug.hasProps) return;
  sheet(b, dug.wall, w, d, tint(dug.roofTint, 1.2), (s, t) => [x0 + s, high - 0.55 * wave(s + 7, t * 0.8), z0 + t], true);
  // Stone that has dripped for longer than anybody has been here.
  for (let i = 0; i < (w * d) / 5; i++) { const x = x0 + rng.between(0.5, w - 0.5), z = z0 + rng.between(0.5, d - 0.5), h = rng.between(0.25, 0.8); b.add(new THREE.ConeGeometry(rng.between(0.06, 0.15), h, 7).rotateX(PI), dug.wall, { x, y: high - 0.2 - h / 2, z, tint: shade }); }
}
/** Pillars down a great hall, wherever they stand in nobody's way. Gives the ground they take up. */
export function pillars(b, { rect: { x, y, w, d }, dug, ways, furniture }, high) {
  if (dug.wall === "metal") return [];
  const out = [], n = Math.max(2, Math.round((w - 3) / 3) + 1), m = Math.max(2, Math.round((d - 3) / 3) + 1), shade = tint(dug.wallTint, 1.2);
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    if (n > 2 && m > 2 && i && j && i < n - 1 && j < m - 1) continue;
    const px = x + 2 + ((w - 4) * i) / (n - 1), pz = y + 2 + ((d - 4) * j) / (m - 1);
    if (ways.some((q) => (q.at && Math.hypot(q.at[0] - px, q.at[1] - pz) < 2.1) || (q.rect && px > q.rect.x - 1.3 && px < q.rect.x + q.rect.w + 1.3 && pz > q.rect.y - 1.3 && pz < q.rect.y + q.rect.d + 1.3)) || furniture.some((f) => px > f.x - 1.1 && px < f.x + f.w + 1.1 && pz > f.y - 1.1 && pz < f.y + f.d + 1.1)) continue;
    b.tube(dug.wall, 0.3, 0.33, high, { x: px, y: high / 2, z: pz, sides: 10, tint: shade }); for (const [at, k] of [[0.14, 0.95], [high - 0.16, 1]]) b.box(dug.wall, k, 0.3, k, { x: px, y: at, z: pz, tint: shade });
    out.push([px - 0.5, pz - 0.5, px + 0.5, pz + 0.5]);
  }
  return out;
}
/** Timbers that hold a digging up. */
export function props(b, { rect }, high) {
  const isWide = rect.w >= rect.d, span = isWide ? rect.w : rect.d, wide = isWide ? rect.d : rect.w, cx = rect.x + rect.w / 2, cz = rect.y + rect.d / 2;
  for (let t = -span / 2 + 0.9; t < span / 2 - 0.5; t += 2.1) { const at = (s) => (isWide ? { x: cx + t, z: cz + s } : { x: cx + s, z: cz + t }); b.box("timber", isWide ? 0.2 : wide, 0.2, isWide ? wide : 0.2, { ...at(0), y: high - 0.12, tint: OAK }); for (const s of [-1, 1]) b.box("timber", 0.18, high - 0.2, 0.18, { ...at(s * (wide / 2 - 0.1)), y: (high - 0.2) / 2, tint: OAK }); }
}

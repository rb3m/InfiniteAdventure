// Buildings from outside, made of boxes and slabs in the materials the recipe names. Measured in the
// building's own axes: x along the front, z inwards, the front door facing -z.
import * as THREE from "three";

const { PI } = Math;
export const tint = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
/** The turn that lines a building's front up with its direction on the map. */
export const yawOf = (dir) => -Math.atan2(dir[1], dir[0]);
export const WALL = { one: 2.9, two: 5.1 };
const OAK = tint("#8a6a4a", 1.1), IRON = tint("#ffffff", 1.4);

function prism(w, rise, d) {
  // A gable end to end: a triangle across z, drawn out along x.
  const a = [-w / 2, 0, -d / 2], b = [-w / 2, 0, d / 2], c = [-w / 2, rise, 0], [p, q, r] = [a, b, c].map(([, y, z]) => [w / 2, y, z]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([a, b, c, p, r, q].flat(), 3));
  g.computeVertexNormals();
  return g;
}

function windows(b, style, w, d, high, doorX, storeys, backX) {
  const isTall = style.windows === "tall", [ww, wh] = isTall ? [0.55, 1.7] : [0.75, 0.8];
  const pane = (x, y, z, ry) => {
    const s = Math.sin(ry), c = Math.cos(ry), put = (dx, dz) => ({ x: x + dx * c + dz * s, y, z: z - dx * s + dz * c, ry });
    b.box("pane", ww, wh, 0.05, put(0, 0));
    for (const dx of [-1, 1]) b.box("timber", 0.09, wh + 0.18, 0.12, { ...put(dx * (ww / 2 + 0.03), 0), tint: OAK });
    for (const dy of [-1, 1]) b.box("timber", ww + 0.2, 0.09, 0.14, { ...put(0, 0), y: y + dy * (wh / 2 + 0.04), tint: OAK });
    b.box("timber", 0.045, wh, 0.09, { ...put(0, 0), tint: OAK });
  };
  for (let s = 0; s < storeys; s++) {
    const y = (isTall ? 1.75 : 1.6) + s * 2.25;
    if (y + wh / 2 > high) break;
    const n = Math.max(1, Math.floor(w / 3.4));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + ((i + 0.5) * w) / n;
      if (s > 0 || Math.abs(x - doorX) > 1.25) pane(x, y, -d / 2 - 0.02, 0);
      if (i % 2 === 0 && (s > 0 || backX === null || Math.abs(x - backX) > 1.2)) pane(x, y, d / 2 + 0.02, PI);
    }
    pane(w / 2 + 0.02, y, d * 0.12, PI / 2);
    if (s) pane(-w / 2 - 0.02, y, -d * 0.12, -PI / 2);
  }
}

function frame(b, w, d, high) {
  const post = (x, z) => b.box("timber", 0.2, high, 0.2, { x, y: high / 2, z, tint: OAK });
  for (const x of [-w / 2, w / 2]) for (const z of [-d / 2, d / 2]) post(x, z);
  for (const z of [-d / 2 - 0.01, d / 2 + 0.01]) {
    for (const y of [0.42, high / 2 + 0.35, high - 0.08]) b.box("timber", w, 0.17, 0.12, { y, z, tint: OAK });
    for (let x = -w / 2 + 2.4; x < w / 2 - 1; x += 2.4) b.box("timber", 0.15, high, 0.1, { x, y: high / 2, z, tint: OAK });
  }
  for (const x of [-w / 2 - 0.01, w / 2 + 0.01]) {
    for (const y of [0.42, high / 2 + 0.35, high - 0.08]) b.box("timber", 0.12, 0.17, d, { x, y, tint: OAK });
    b.box("timber", 0.1, high * 0.7, 0.15, { x, y: high * 0.5, z: d * 0.27, rx: 0.5, tint: OAK });
  }
}

/** Posts, a deck and a slanting roof along the front. */
function porch(b, w, d, high, doorX) {
  const z = -d / 2 - 1.05, wood = { tint: tint("#b59a78", 1.2) };
  b.box("timber", w + 0.1, 0.12, 2.1, { y: 0.06, z, ...wood }).box("timber", w + 0.5, 0.08, 2.35, { y: 2.62, z: z - 0.05, rx: -0.14, tint: tint("#8a7762", 1.15) });
  const n = Math.max(2, Math.round(w / 2.6)); for (let i = 0; i <= n; i++) { const x = -w / 2 + 0.12 + (i * (w - 0.24)) / n; if (Math.abs(x - doorX) > 0.75) b.box("timber", 0.12, 2.5, 0.12, { x, y: 1.25, z: z - 0.95, tint: OAK }); }
}

const EXTRAS = {
  porch,
  /** A board front taller than the house behind it, with a porch below. */
  front(b, w, d, high, doorX, rise) {
    porch(b, w, d, high, doorX);
    const tall = Math.min(rise + 0.75, 2.3), z = -d / 2 - 0.09, wood = tint("#cdb48c", 1.2);
    b.box("timber", w + 0.24, tall, 0.14, { y: high + tall / 2 - 0.05, z, tint: wood }).box("timber", w + 0.5, 0.16, 0.34, { y: high + tall, z, tint: OAK }).box("timber", w * 0.62, 0.8, 0.06, { y: high + tall * 0.5, z: z - 0.1, tint: tint("#8c3b2c", 1.3), scale: 1 });
  },
  headframe(b, w, d, high, doorX, rise) {
    const x = w / 2 + 1.7, top = high + rise + 2.4;
    for (const dx of [-1.1, 1.1]) for (const dz of [-1.1, 1.1]) b.box("timber", 0.2, top, 0.2, { x: x + dx * 0.72, y: top / 2, z: dz * 0.72, rz: dx * 0.09, rx: -dz * 0.09, tint: OAK });
    for (const y of [1.6, 3.4, top - 0.3]) b.box("timber", 2, 0.16, 2, { x, y, tint: tint("#8a7660", 1.1) });
    b.add(new THREE.TorusGeometry(0.75, 0.07, 6, 22), "iron", { x, y: top + 0.6, tint: IRON }); for (let i = 0; i < 4; i++) b.box("iron", 0.05, 1.45, 0.05, { x, y: top + 0.6, rz: (i * PI) / 4, tint: IRON });
    b.box("iron", 0.03, top, 0.03, { x, y: top / 2, tint: IRON });
  },
  sign(b, w, d, high, doorX) { b.box("iron", 0.05, 0.05, 1, { x: doorX + 1, y: 2.75, z: -d / 2 - 0.5 }).box("timber", 0.06, 0.55, 0.75, { x: doorX + 1, y: 2.35, z: -d / 2 - 0.6, tint: tint("#e9c98a", 1.3), scale: 1 }); },
  wheel(b, w, d) {
    const x = w / 2 + 0.75;
    for (const dx of [-0.38, 0.38]) b.add(new THREE.TorusGeometry(2.1, 0.09, 6, 28), "timber", { x: x + dx, y: 1.55, ry: PI / 2, tint: OAK });
    for (let i = 0; i < 12; i++) { const a = (i * PI) / 6; b.box("timber", 0.85, 0.05, 0.5, { x, y: 1.55 + Math.sin(a) * 2.05, z: Math.cos(a) * 2.05, rx: -a, tint: tint("#7c8a5c") }); }
    for (let i = 0; i < 4; i++) for (const dx of [-0.38, 0.38]) b.box("timber", 0.08, 4.1, 0.1, { x: x + dx, y: 1.55, rx: (i * PI) / 4, tint: OAK });
    b.tube("timber", 0.16, 0.16, 1.7, { x: x - 0.3, y: 1.55, rz: PI / 2 });
  },
  bell(b, w, d, high, doorX, rise) {
    const x = -w / 2 + 0.9, y = high + rise;
    for (const dx of [-0.45, 0.45]) for (const z of [-0.45, 0.45]) b.box("timber", 0.13, 1.5, 0.13, { x: x + dx, y: y + 0.5, z, tint: OAK });
    b.add(new THREE.ConeGeometry(0.95, 1.1, 4), "slate", { x, y: y + 1.75, ry: PI / 4 }).tube("copper", 0.12, 0.27, 0.4, { x, y: y + 0.75, sides: 12 });
    EXTRAS.cross(b, w, d, high, doorX, rise, x, y + 2.3);
  },
  cross(b, w, d, high, doorX, rise, x = -w / 2 + 0.1, y = high + rise) { b.box("iron", 0.08, 0.95, 0.08, { x, y: y + 0.45, tint: IRON }).box("iron", 0.08, 0.08, 0.55, { x, y: y + 0.6, tint: IRON }); },
  anvil(b, w, d, high, doorX) {
    const x = doorX + (doorX > 0 ? -2.6 : 2.6), z = -d / 2 - 1.3;
    b.tube("timber", 0.28, 0.32, 0.55, { x, y: 0.27, z, tint: OAK }).box("iron", 0.6, 0.18, 0.2, { x, y: 0.7, z, tint: IRON }).add(new THREE.ConeGeometry(0.09, 0.32, 8), "iron", { x: x + 0.44, y: 0.72, z, rz: -PI / 2, tint: IRON });
  },
  logs(b, w, d) { for (let r = 0; r < 3; r++) for (let i = 0; i < 6 - r; i++) b.tube("timber", 0.15, 0.15, 1.7, { x: -w / 2 - 0.95, y: 0.15 + r * 0.26, z: -0.8 + i * 0.31 + r * 0.155, rz: PI / 2, sides: 8, tint: tint("#a88460", 0.8 + ((i * 7 + r) % 5) * 0.1) }); },
  hides(b, w, d) {
    for (let i = 0; i < 3; i++) {
      const x = w / 2 + 1.1, z = -d / 2 + 1 + i * 1.9;
      for (const dz of [-0.7, 0.7]) b.box("timber", 0.08, 1.9, 0.08, { x, y: 0.95, z: z + dz, tint: OAK });
      b.box("timber", 0.08, 0.08, 1.6, { x, y: 1.85, z, tint: OAK }).box("cloth", 0.03, 1.2, 1.1, { x, y: 1.15, z, tint: tint(["#9c6a44", "#c39a6c", "#7a4c30"][i], 1.3) });
    }
  },
  hay(b, w, d) { for (const [x, z, r] of [[-w / 2 - 1.2, 0.4, 0.95], [-w / 2 - 1.1, -1.4, 0.7]]) b.ball("thatch", r, { x, y: r * 0.55, z, sy: 0.85, detail: 2, tint: tint("#ffe6a0", 1.4) }); },
  peat(b, w, d) { for (let r = 0; r < 4; r++) for (let i = 0; i < 7; i++) b.box("peat", 0.55, 0.16, 0.24, { x: w / 2 + 0.7, y: 0.08 + r * 0.17, z: -1 + i * 0.28 + (r % 2) * 0.12, tint: tint("#c0a890", 1.3) }); },
};

function round(b, style, w) {
  const r = w / 2, wall = { tint: tint(style.wallTint, 1.15) };
  b.tube(style.wall, r * 0.94, r, 5, { y: 2.5, sides: 26, ...wall }).add(new THREE.ConeGeometry(r * 1.12, 2.5, 26), style.roof, { y: 6.2, tint: tint(style.roofTint, 1.2) });
  b.tube("timber", 0.5, 0.55, 0.7, { y: 7.6, sides: 10, tint: OAK }).add(new THREE.ConeGeometry(0.8, 0.7, 10), style.roof, { y: 8.3 });
  for (let i = 0; i < 9; i++) { const a = (i / 9) * PI * 2; b.box("soot", 0.2, 0.25, 0.1, { x: Math.sin(a) * r * 0.96, y: 4, z: Math.cos(a) * r * 0.96, ry: a }); }
}

function tower(b, style, w, d, rng) {
  const wall = { tint: tint(style.wallTint, 1.1) }, high = 9;
  for (const [x, z, bw, bd] of [[0, -d / 2 + 0.4, w, 0.8], [0, d / 2 - 0.4, w, 0.8], [-w / 2 + 0.4, 0, 0.8, d], [w / 2 - 0.4, 0, 0.8, d]]) b.box(style.wall, bw, high * 0.72, bd, { x, y: high * 0.36, z, ...wall });
  // The top has come down unevenly.
  for (let i = 0; i < 22; i++) { const t = i / 22, side = Math.floor(t * 4), k = (t * 4 - side - 0.5) * w, h = rng.between(0.3, side < 2 ? 3 : 1.3), [x, z] = [[k, -d / 2 + 0.4], [k, d / 2 - 0.4], [-w / 2 + 0.4, k], [w / 2 - 0.4, k]][side]; b.box(style.wall, side < 2 ? 1.5 : 0.78, h, side < 2 ? 0.78 : 1.5, { x, y: high * 0.72 + h / 2, z, ...wall }); }
  for (let i = 0; i < 16; i++) b.ball(style.wall, rng.between(0.2, 0.55), { x: rng.between(-w, w), y: 0.1, z: rng.pick([-1, 1]) * rng.between(d / 2 + 0.3, d / 2 + 2), sy: 0.7, flat: true, ...wall });
}

/** A room boarded in between four legs, and a tank on top of them. */
function tank(b, style, w, d) {
  const wall = { tint: tint(style.wallTint, 1.15) }, r = Math.min(w, d) * 0.46;
  b.box(style.wall, w, 3, d, { y: 1.5, ...wall }).box("timber", w + 0.4, 0.2, d + 0.4, { y: 3.1, tint: OAK });
  for (const x of [-1, 1]) for (const z of [-1, 1]) b.box("timber", 0.3, 5.2, 0.3, { x: x * (w / 2 - 0.1), y: 2.6, z: z * (d / 2 - 0.1), tint: OAK });
  b.box("timber", w + 0.2, 0.24, d + 0.2, { y: 5.2, tint: OAK }).tube(style.wall, r, r * 0.96, 3, { y: 6.8, sides: 22, tint: tint(style.wallTint, 1.3) });
  for (const y of [5.7, 6.8, 7.9]) b.tube("iron", r + 0.03, r + 0.03, 0.09, { y, sides: 22, tint: IRON });
  b.add(new THREE.ConeGeometry(r * 1.12, 1.3, 22), style.roof, { y: 8.9, tint: tint(style.roofTint, 1.2) });
}

/** Adds one building to a batch already placed at its centre, front to -z. */
export function house(b, h, style, rng) {
  const { w, d } = h, doorX = h.front.x - w / 2, high = h.upper ? WALL.two : WALL.one, rise = Math.min(d, w) * (style.roof === "thatch" ? 0.56 : 0.46);
  // The base goes down into the ground, which may fall away from a house that stands level.
  if (style.shape === "round") { round(b, style, w); b.tube("ashlar", w / 2, w / 2 + 0.1, 1.5, { y: -0.76, sides: 18, tint: tint("#9c9686") }); }
  else if (style.shape === "tank") { tank(b, style, w, d); b.box("ashlar", w + 0.1, 1.5, d + 0.1, { y: -0.76, tint: tint("#9c9686") }); }
  else if (style.shape === "tower") { tower(b, style, w, d, rng); b.box("ashlar", w + 0.1, 1.5, d + 0.1, { y: -0.76, tint: tint("#9c9686") }); }
  else {
    const wall = { tint: tint(style.wallTint, 1.15 * rng.between(0.9, 1.08)) }, roof = { tint: tint(style.roofTint, 1.2 * rng.between(0.9, 1.1)) };
    b.box(style.wall, w, high, d, { y: high / 2, ...wall }).box("ashlar", w + 0.16, 1.9, d + 0.16, { y: -0.55, tint: tint("#9c9686") });
    b.add(prism(w - 0.04, rise, d), style.wall, { y: high, ...wall });
    const over = 0.5, slope = Math.hypot(rise, d / 2), angle = Math.atan2(rise, d / 2), long = slope + over, thick = style.roof === "thatch" ? 0.34 : 0.13;
    for (const side of [-1, 1]) {
      const mid = (slope - long / 2) / slope; // how far down the slope its middle lies, from the eaves
      b.box(style.roof, w + 0.9, thick, long, { y: high + rise * mid + thick * 0.45, z: side * (d / 2) * (1 - mid), rx: side * angle, ...roof });
    }
    b.box(style.roof === "thatch" ? "thatch" : "slate", w + 0.95, 0.2, 0.42, { y: high + rise + thick * 0.75, ...roof });
    if (style.frame) frame(b, w, d, high);
    if (style.windows !== "none") windows(b, style, w, d, high, doorX, h.upper ? 2 : 1, h.back ? h.back.x - w / 2 : null);
    for (let i = 0; i < (style.chimneys ?? 0); i++) { const x = (i ? 1 : -1) * (w / 2 - 0.65); b.box(style.wall === "brick" ? "brick" : "ashlar", 0.8, rise + 1.5, 0.8, { x, y: high + (rise + 1.5) / 2 - 0.1, z: 0.25, tint: tint("#a59a88") }).box("soot", 0.5, 0.05, 0.5, { x, y: high + rise + 1.42, z: 0.25 }); }
    EXTRAS[style.extra]?.(b, w, d, high, doorX, rise);
  }
  // A round house needs a porch to bring its curve out to a flat door.
  if (style.shape === "round") { const r = w / 2, deep = r - Math.sqrt(Math.max(0, r * r - doorX * doorX)) + 0.5; b.box(style.wall, 1.6, 2.3, deep, { x: doorX, y: 1.15, z: -d / 2 + deep / 2, tint: tint(style.wallTint, 1.15) }).box(style.roof, 1.9, 0.14, deep + 0.3, { x: doorX, y: 2.36, z: -d / 2 + deep / 2, tint: tint(style.roofTint, 1.2) }); }
  // The front door.
  const z = -d / 2 - (style.shape === "round" ? -0.02 : 0.04), isHalf = /half/.test(h.front.kind), wood = { tint: tint(isHalf ? "#7f8f6a" : /iron/.test(h.front.kind) ? "#7a5a3e" : "#a07a50", 1.25) };
  b.box("timber", 1.02, 1.95, 0.09, { x: doorX, y: 1.0, z, ...wood }).box("timber", 1.34, 0.17, 0.2, { x: doorX, y: 2.07, z, tint: OAK }).box("ashlar", 1.4, 0.14, 0.6, { x: doorX, y: 0.07, z: z - 0.25 });
  for (const dx of [-0.6, 0.6]) b.box("timber", 0.15, 2.05, 0.18, { x: doorX + dx, y: 1.02, z, tint: OAK });
  if (isHalf) b.box("soot", 1.02, 0.04, 0.11, { x: doorX, y: 1.05, z });
  else for (const y of [0.45, 1.55]) b.box("iron", 0.85, 0.07, 0.11, { x: doorX, y, z, tint: IRON });
  b.ball("iron", 0.045, { x: doorX + 0.36, y: 1.02, z: z - 0.08, tint: IRON });
  if (h.back) { const x = h.back.x - w / 2, zb = d / 2 + 0.04; b.box("timber", 0.95, 1.9, 0.08, { x, y: 0.97, z: zb, tint: tint("#9a7650", 1.2) }).box("timber", 1.25, 0.15, 0.16, { x, y: 2.0, z: zb, tint: OAK }); for (const dx of [-0.55, 0.55]) b.box("timber", 0.14, 1.98, 0.15, { x: x + dx, y: 0.99, z: zb, tint: OAK }); }
}

/** What factions have left at a door, made from the words that record it. */
const MARKS = [
  [/\bOUT\b/, (b, x, z) => b.box("out", 1.1, 0.7, 0.02, { x: x - 1.35, y: 1.45, z: z - 0.03 })],
  [/shutters/, (b, x, z, rng) => { for (let i = 0; i < 9; i++) b.box("timber", 0.09, 0.03, rng.between(0.3, 0.8), { x: x + rng.between(-1.8, 1.8), y: 0.03, z: z - rng.between(0.3, 1.5), ry: rng() * 3, tint: tint("#d8b078", 1.3) }); }],
  [/stone lies/, (b, x, z, rng) => { for (let i = 0; i < 14; i++) b.box("ashlar", 0.5, 0.28, 0.32, { x: x + 2.2 + rng.between(-0.7, 0.7), y: 0.14 + (i % 3) * 0.26, z: z - 1 + rng.between(-0.5, 0.5), ry: rng() * 0.6 }); }],
  [/chain now/, (b, x, z) => { for (const dx of [-1.6, 1.6]) b.box("timber", 0.14, 1.1, 0.14, { x: x + dx, y: 0.55, z: z - 1.6 }); for (let i = 0; i < 16; i++) { const t = i / 15; b.box("iron", 0.16, 0.05, 0.05, { x: x - 1.55 + t * 3.1, y: 0.95 - Math.sin(t * PI) * 0.35, z: z - 1.6, tint: IRON }); } }],
  [/pegs/, (b, x, z) => { for (const [dx, dz] of [[2, -1], [4, -1], [4, -2.6], [2, -2.6]]) b.box("timber", 0.06, 0.4, 0.06, { x: x + dx, y: 0.2, z: z + dz }); for (const [dx, dz, w, d] of [[3, -1, 2, 0.02], [3, -2.6, 2, 0.02], [2, -1.8, 0.02, 1.6], [4, -1.8, 0.02, 1.6]]) b.box("cloth", w, 0.02, d, { x: x + dx, y: 0.33, z: z + dz, tint: tint("#e8d5a4", 1.4) }); }],
  [/scuffed|blood/, (b, x, z, rng) => { for (let i = 0; i < 7; i++) b.tube("cloth", rng.between(0.05, 0.16), 0.1, 0.012, { x: x + rng.between(-1, 1), y: 0.02, z: z - rng.between(0.7, 2), sides: 9, tint: tint("#5c1410") }); }],
  [/charges/, (b, x, z) => b.box("timber", 0.12, 1.7, 0.12, { x: x + 1.6, y: 0.85, z: z - 0.9 }).box("timber", 0.9, 0.7, 0.06, { x: x + 1.6, y: 1.5, z: z - 0.98, tint: tint("#efe0b8", 1.5) })],
  [/strange chest|cleared out/, (b, x, z) => b.box("timber", 0.85, 0.45, 0.45, { x: x - 1.3, y: 0.23, z: z - 0.5, tint: OAK })],
  [/hangs|hasp|kept/, (b, x, z) => b.box("cloth", 0.09, 0.3, 0.06, { x, y: 1.55, z: z - 0.1, tint: tint("#e2c04c", 1.6) })],
];
export function marks(b, h, texts, rng) { for (const text of texts) MARKS.find(([test]) => test.test(text))?.[1](b, h.front.x - h.w / 2, -h.d / 2, rng); }

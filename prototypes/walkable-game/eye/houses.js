// Buildings from outside, made of boxes and slabs in the materials the recipe names. Measured in the
// building's own axes: x along the front, z inwards, the front door facing -z.
import * as THREE from "three";

const { PI } = Math;
export const tint = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
/** The turn that lines a building's front up with its direction on the map. */
export const yawOf = (dir) => -Math.atan2(dir[1], dir[0]);
export const WALL = { one: 2.9, two: 5.1 };
const OAK = tint("#8a6a4a", 1.1), IRON = tint("#ffffff", 1.4), PALE = tint("#cfc8b8", 1.2);
/** What windows and doors are framed in, where it is not wood. */
const TRIM = { iron: ["iron", IRON], stone: ["ashlar", PALE], white: ["timber", tint("#ffffff", 1.5)] };

function prism(w, rise, d) {
  // A gable end to end: a triangle across z, drawn out along x.
  const a = [-w / 2, 0, -d / 2], b = [-w / 2, 0, d / 2], c = [-w / 2, rise, 0], [p, q, r] = [a, b, c].map(([, y, z]) => [w / 2, y, z]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([a, b, c, p, r, q].flat(), 3));
  g.computeVertexNormals();
  return g;
}

function windows(b, style, w, d, high, doorX, storeys, backX) {
  const [trim, shade] = TRIM[style.trim] ?? ["timber", OAK], isFrontOnly = style.shape === "vault";
  const isTall = style.windows === "tall", [ww, wh] = isTall ? [0.55, 1.7] : [0.75, 0.8];
  const pane = (x, y, z, ry) => {
    const s = Math.sin(ry), c = Math.cos(ry), put = (dx, dz) => ({ x: x + dx * c + dz * s, y, z: z - dx * s + dz * c, ry });
    b.box("pane", ww, wh, 0.05, put(0, 0));
    for (const dx of [-1, 1]) b.box(trim, 0.09, wh + 0.18, 0.12, { ...put(dx * (ww / 2 + 0.03), 0), tint: shade });
    for (const dy of [-1, 1]) b.box(trim, ww + 0.2, 0.09, 0.14, { ...put(0, 0), y: y + dy * (wh / 2 + 0.04), tint: shade });
    b.box(trim, 0.045, wh, 0.09, { ...put(0, 0), tint: shade });
  };
  for (let s = 0; s < storeys; s++) {
    const y = (isTall ? 1.75 : 1.6) + s * 2.25;
    if (y + wh / 2 > high) break;
    const n = Math.max(1, Math.floor(w / 3.4));
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + ((i + 0.5) * w) / n;
      if (s > 0 || Math.abs(x - doorX) > 1.25) pane(x, y, -d / 2 - 0.02, 0);
      if (!isFrontOnly && i % 2 === 0 && (s > 0 || backX === null || Math.abs(x - backX) > 1.2)) pane(x, y, d / 2 + 0.02, PI);
    }
    if (isFrontOnly) continue;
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
  /** A gas lamp on a post beside the door. Its glass is lit when it is dark. */
  lamp(b, w, d, high, doorX) { const x = doorX + (doorX > 0 ? -1.9 : 1.9), z = -d / 2 - 1.5; b.tube("iron", 0.05, 0.09, 2.7, { x, y: 1.35, z, sides: 8, tint: IRON }).tube("iron", 0.14, 0.18, 0.3, { x, y: 0.15, z, sides: 8, tint: IRON }).box("iron", 0.6, 0.04, 0.04, { x, y: 2.45, z, tint: IRON }).tube("lamp", 0.17, 0.1, 0.36, { x, y: 2.9, z, sides: 6 }).add(new THREE.ConeGeometry(0.23, 0.2, 6), "iron", { x, y: 3.18, z, tint: IRON }); },
  neon(b, w, d, high, doorX, rise, style) { const c = tint(style.glow ?? "#ff4f8a", 1.7), x = doorX + (doorX > 0 ? -2.6 : 2.6), y = high + 0.95, z = -d / 2 + 0.1; for (const dx of [-0.8, 0.8]) b.box("iron", 0.06, 0.9, 0.06, { x: x + dx, y: y - 0.55, z: z + 0.08, tint: IRON });
    b.box("soot", 2.3, 0.8, 0.1, { x, y, z }); for (const [dx, dy, l, h] of [[0, 0.33, 2.16, 0.05], [0, -0.33, 2.16, 0.05], [-1.05, 0, 0.05, 0.66], [1.05, 0, 0.05, 0.66]]) b.box("glow", l, h, 0.05, { x: x + dx, y: y + dy, z: z - 0.08, tint: c }); for (let i = 0; i < 5; i++) b.box("glow", 0.06, 0.34, 0.04, { x: x - 0.7 + i * 0.35, y, z: z - 0.08, rz: [0.5, -0.5, 0, 0.6, -0.3][i], tint: tint("#ffe9c0", 1.6) }); },
  dish(b, w, d, high, doorX, rise) { const x = w * 0.28, y = high + rise * 0.6; b.tube("iron", 0.05, 0.07, 2.4, { x, y: y + 0.9, z: 0, tint: IRON }).add(new THREE.SphereGeometry(0.85, 16, 6, 0, PI * 2, 0, 0.95), "metal", { x, y: y + 2.1, z: -0.5, rx: 1.9, tint: tint("#d8d8d0", 1.2) }).tube("iron", 0.02, 0.02, 2.2, { x: -x, y: y + 1, z: 0.2, sides: 5, tint: IRON }); },
  pipes(b, w, d, high) { for (const [i, z] of [-0.25, 0.05, 0.3].entries()) { const x = w / 2 + 0.22, zz = z * d; b.tube(i === 1 ? "copper" : "iron", 0.12, 0.12, high * 0.95, { x, y: high * 0.48, z: zz, tint: IRON }).tube("iron", 0.17, 0.17, 0.1, { x, y: high * (0.35 + i * 0.15), z: zz, tint: IRON }); } b.box("iron", 0.18, 0.18, d * 0.56, { x: w / 2 + 0.22, y: high * 0.93, z: d * 0.02, tint: IRON }).tube("iron", 0.36, 0.36, 1.3, { x: w / 2 + 0.6, y: 0.65, z: d * 0.38, sides: 14, tint: IRON }); },
  awning(b, w, d, high, doorX, rise, style) { const z = -d / 2 - 0.8, c = tint(style.glow ?? "#b4553c", 1.3); for (let i = 0; i < 8; i++) b.box("cloth", (w * 0.8) / 8, 0.05, 1.7, { x: -w * 0.35 + (i * w * 0.8) / 8, y: 2.45, z, rx: -0.2, tint: i % 2 ? tint("#efe6d0", 1.3) : c }); for (const x of [-w * 0.39, w * 0.39]) b.tube("timber", 0.04, 0.05, 2.25, { x, y: 1.12, z: z - 0.75, tint: OAK }); },
  bay(b, w, d, high, doorX, rise, style) { const x = doorX + (doorX > 0 ? -1 : 1) * Math.min(2.9, w * 0.32), z = -d / 2 - 0.35, wall = { tint: tint(style.wallTint, 1.15) }; b.box(style.wall, 2, 0.8, 0.8, { x, y: 0.4, z, ...wall }).box("pane", 1.7, 1.35, 0.62, { x, y: 1.5, z }).box("slate", 2.2, 0.2, 1, { x, y: 2.28, z, tint: tint("#8a8a8c", 1.2) }); for (const dx of [-0.92, -0.3, 0.3, 0.92]) b.box("timber", 0.09, 1.4, 0.72, { x: x + dx, y: 1.5, z, tint: tint("#ffffff", 1.4) }); },
  steps(b, w, d, high, doorX) { for (let i = 0; i < 3; i++) b.box("ashlar", 2.8 - i * 0.4, 0.06 + i * 0.05, 1.5 - i * 0.42, { x: doorX, y: 0.03 + i * 0.025, z: -d / 2 - 0.75 + i * 0.2, tint: PALE }); },
  banner(b, w, d, high, doorX, rise, style) { for (const s of [-1, 1]) { const x = doorX + s * 1.25; b.box("timber", 0.7, 0.06, 0.06, { x, y: high - 0.35, z: -d / 2 - 0.12, tint: OAK }).box("cloth", 0.56, 1.7, 0.03, { x, y: high - 1.25, z: -d / 2 - 0.12, tint: tint(style.glow ?? "#8c2f2c", 1.4) }).box("cloth", 0.16, 1.1, 0.04, { x, y: high - 1.2, z: -d / 2 - 0.14, tint: tint("#e6c66a", 1.4) }); } },
  buttress(b, w, d, high, doorX, rise, style) { const wall = { tint: tint(style.wallTint, 1.05) }, n = Math.max(2, Math.round(w / 3)); for (const s of [-1, 1]) for (let i = 0; i <= n; i++) { const x = -w / 2 + 0.3 + (i * (w - 0.6)) / n; if (s < 0 && Math.abs(x - doorX) < 1.1) continue; b.box(style.wall, 0.55, high * 0.8, 0.7, { x, y: high * 0.4, z: s * (d / 2 + 0.3), ...wall }).box(style.wall, 0.55, 0.12, 0.95, { x, y: high * 0.83, z: s * (d / 2 + 0.25), rx: s * 0.7, ...wall }); } },
  palisade(b, w, d) { for (let i = 0; i < 22; i++) { const x = -w / 2 - 0.6 + (i * (w + 1.2)) / 21; b.tube("timber", 0.09, 0.12, 1.7 + ((i * 7) % 5) * 0.08, { x, y: 0.85, z: d / 2 + 2.2, sides: 6, tint: OAK }).add(new THREE.ConeGeometry(0.1, 0.25, 6), "timber", { x, y: 1.82 + ((i * 7) % 5) * 0.08, z: d / 2 + 2.2, tint: OAK }); } },
  garden(b, w, d) { for (let r = 0; r < 3; r++) { const x = -w / 2 - 1.1 - r * 1; b.box("mud", 0.75, 0.22, d * 0.7, { x, y: 0.11, tint: tint("#9a7a5a", 1.1) }); for (let i = 0; i < 7; i++) b.ball("grass", 0.17 + ((i * 3 + r) % 4) * 0.03, { x, y: 0.32, z: (i / 6 - 0.5) * d * 0.62, sy: 0.9, tint: tint(["#a8c86a", "#86ac58", "#c2b45a"][r], 1.5) }); } },
  jars(b, w, d) { for (const [i, [dx, dz, r]] of [[0.5, -0.8, 0.32], [0.6, 0, 0.42], [1.25, -0.4, 0.27], [0.55, 0.9, 0.3]].entries()) b.add(new THREE.LatheGeometry([[0, 0], [0.5, 0], [1, 0.8], [0.9, 1.4], [0.42, 1.8], [0.55, 2]].map(([p, q]) => new THREE.Vector2(p * r, q * r)), 14), "plaster", { x: w / 2 + dx, z: dz, tint: tint(["#c07a4e", "#a8643e", "#d39468", "#b5714a"][i], 1.2) }); },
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
    EXTRAS.cross(b, w, d, high, doorX, rise, null, x, y + 2.3);
  },
  cross(b, w, d, high, doorX, rise, style, x = -w / 2 + 0.1, y = high + rise) { b.box("iron", 0.08, 0.95, 0.08, { x, y: y + 0.45, tint: IRON }).box("iron", 0.08, 0.08, 0.55, { x, y: y + 0.6, tint: IRON }); },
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

/** Roofs and forms other than a plain gable. Each stands on the same floor as the house it is, with the door in the front at -z. */
const FORMS = {
  flat(b, style, w, d, high, wall, roof) { b.box(style.roof, w - 0.1, 0.12, d - 0.1, { y: high + 0.06, ...roof }); for (const s of [-1, 1]) b.box(style.wall, w + 0.1, 0.5, 0.24, { y: high + 0.2, z: s * (d / 2 - 0.08), ...wall }).box(style.wall, 0.24, 0.5, d + 0.1, { x: s * (w / 2 - 0.08), y: high + 0.2, ...wall }); if (/plaster|stucco|mud/.test(style.wall)) for (let x = -w / 2 + 0.7; x < w / 2; x += 1.3) b.tube("timber", 0.07, 0.07, 0.4, { x, y: high - 0.35, z: -d / 2 - 0.15, rx: PI / 2, sides: 7, tint: OAK }); },
  hip(b, style, w, d, high, wall, roof) { const up = Math.min(w, d) * (style.roof === "thatch" ? 0.75 : 0.5); b.add(four(0.12), style.roof, { y: high - 0.15 + up / 2, sx: w + 1.2, sy: up, sz: d + 1.2, ...roof }).box(style.roof, w + 1.1, 0.16, d + 1.1, { y: high - 0.12, ...roof }); },
  dome(b, style, w, d, high, wall, roof) { b.add(new THREE.SphereGeometry(1, 24, 9, 0, PI * 2, 0, PI / 2), style.roof, { y: high, sx: w / 2 + 0.05, sy: Math.min(w, d) * 0.36, sz: d / 2 + 0.05, ...roof }).box(style.wall, w + 0.16, 0.18, d + 0.16, { y: high, ...wall }); },
  terrace(b, style, w, d, high, wall, roof) { b.box("ashlar", w + 0.4, 0.26, d + 0.4, { y: high + 0.1, tint: PALE }).box("ashlar", w + 0.12, 0.12, d + 0.12, { y: 2.55, tint: PALE }).add(four(0.72), style.roof, { y: high + 1.1, sx: w + 0.1, sy: 1.8, sz: d + 0.1, ...roof }); for (const x of [-w * 0.24, w * 0.24]) b.box(style.wall, 0.95, 1.2, 0.7, { x, y: high + 0.8, z: -d / 2 + 0.32, ...wall }).box("pane", 0.6, 0.75, 0.04, { x, y: high + 0.85, z: -d / 2 - 0.04 }).box("slate", 1.15, 0.1, 0.9, { x, y: high + 1.44, z: -d / 2 + 0.3 }); },
  keep(b, style, w, d, high, wall) { const more = 4.2, up = high + more; b.box(style.wall, w, more, d, { y: high + more / 2, ...wall }).box(style.wall, w + 0.5, 0.35, d + 0.5, { y: up, ...wall }); for (const s of [-1, 1]) { for (let x = -w / 2; x <= w / 2 + 0.01; x += w / Math.round(w / 1.5)) b.box(style.wall, 0.75, 0.8, 0.4, { x, y: up + 0.5, z: s * (d / 2 + 0.05), ...wall }); for (let z = -d / 2 + 1.4; z < d / 2 - 1; z += 1.5) b.box(style.wall, 0.4, 0.8, 0.75, { x: s * (w / 2 + 0.05), y: up + 0.5, z, ...wall }); } for (const x of [-w * 0.25, w * 0.25]) b.box("soot", 0.18, 1.1, 0.06, { x, y: high + 1.8, z: -d / 2 - 0.02 }); b.tube("timber", 0.05, 0.06, 3, { x: w * 0.3, y: up + 1.6, z: 0, tint: OAK }).box("cloth", 1.4, 0.75, 0.03, { x: w * 0.3 + 0.75, y: up + 2.6, z: 0, tint: tint(style.glow ?? "#8c2f2c", 1.4) }); },
  stepped(b, style, w, d, high, wall, roof) { const t = [[0.78, 1.5], [0.56, 1.5]]; let y = high; for (const [k, h] of t) { b.box(style.wall, w * k, h, d * k, { y: y + h / 2, ...wall }).box(style.wall, w * k + 0.2, 0.18, d * k + 0.2, { y: y + h, tint: tint(style.roofTint, 1.2) }); y += h; } b.box(style.wall, w * 0.34, 2, d * 0.34, { y: y + 1, ...wall }).box("soot", 0.8, 1.4, 0.05, { y: y + 0.75, z: -d * 0.17 - 0.02 }).add(four(0.5), style.roof, { y: y + 2.7, sx: w * 0.42, sy: 1.5, sz: d * 0.42, ...roof }); /* The stair climbs one side of the front, clear of the door. */ const n = 18; for (let i = 0; i < n; i++) { const h = ((i + 1) * y) / n; b.box(style.wall, 1.9, h, 0.3, { x: w / 2 + 1, y: h / 2, z: -d / 2 + 0.2 + i * 0.27, ...wall }); } },
};
/** A form with four sloping sides, 1 by 1 by 1, whose top is `k` as wide as its foot. */
const four = (k) => new THREE.CylinderGeometry(Math.SQRT1_2 * k, Math.SQRT1_2, 1, 4, 1).rotateY(PI / 4);
/** Half a cylinder lying down, with its flat ends to the front and the back. */
function vault(b, style, w, d, high, wall) { const up = high + 0.7; b.add(new THREE.CylinderGeometry(1, 1, 1, 24, 1, false, -PI / 2, PI).rotateX(-PI / 2), style.wall, { sx: w / 2, sy: up, sz: d, ...wall }); for (let z = -d / 2; z <= d / 2 + 0.01; z += d / 5) b.add(new THREE.TorusGeometry(1, 0.012, 4, 24, PI), "iron", { sx: w / 2 + 0.04, sy: up + 0.04, sz: 8, z, tint: IRON }); }

/** What a kit may ask for by name. */
export const FORM_NAMES = ["round", "tower", "tank", "vault", ...Object.keys(FORMS)], EXTRA_NAMES = Object.keys(EXTRAS);
/** Adds one building to a batch already placed at its centre, front to -z. */
export function house(b, h, style, rng) {
  const { w, d } = h, doorX = h.front.x - w / 2, high = h.upper ? WALL.two : WALL.one, rise = Math.min(d, w) * (style.roof === "thatch" ? 0.56 : 0.46), isThick = /thatch|grass/.test(style.roof);
  // The base goes down into the ground, which may fall away from a house that stands level.
  if (style.shape === "round") { round(b, style, w); b.tube("ashlar", w / 2, w / 2 + 0.1, 1.5, { y: -0.76, sides: 18, tint: tint("#9c9686") }); }
  else if (style.shape === "tank") { tank(b, style, w, d); b.box("ashlar", w + 0.1, 1.5, d + 0.1, { y: -0.76, tint: tint("#9c9686") }); }
  else if (style.shape === "tower") { tower(b, style, w, d, rng); b.box("ashlar", w + 0.1, 1.5, d + 0.1, { y: -0.76, tint: tint("#9c9686") }); }
  else {
    const wall = { tint: tint(style.wallTint, 1.15 * rng.between(0.9, 1.08)) }, roof = { tint: tint(style.roofTint, 1.2 * rng.between(0.9, 1.1)) };
    b.box("ashlar", w + 0.16, 1.9, d + 0.16, { y: -0.55, tint: tint("#9c9686") });
    if (style.shape === "vault") vault(b, style, w, d, high, wall); else b.box(style.wall, w, high, d, { y: high / 2, ...wall });
    if (FORMS[style.shape]) FORMS[style.shape](b, style, w, d, high, wall, roof);
    else if (style.shape !== "vault") {
      b.add(prism(w - 0.04, rise, d), style.wall, { y: high, ...wall });
      const over = 0.5, slope = Math.hypot(rise, d / 2), angle = Math.atan2(rise, d / 2), long = slope + over, thick = isThick ? 0.34 : 0.13;
      for (const side of [-1, 1]) {
        const mid = (slope - long / 2) / slope; // how far down the slope its middle lies, from the eaves
        b.box(style.roof, w + 0.9, thick, long, { y: high + rise * mid + thick * 0.45, z: side * (d / 2) * (1 - mid), rx: side * angle, ...roof });
      }
      b.box(isThick || /iron|metal|plastic|copper/.test(style.roof) ? style.roof : "slate", w + 0.95, 0.2, 0.42, { y: high + rise + thick * 0.75, ...roof });
    }
    if (style.frame) frame(b, w, d, high);
    if (style.windows !== "none") windows(b, style, w, d, high, doorX, h.upper ? 2 : 1, h.back ? h.back.x - w / 2 : null);
    for (let i = 0; i < (style.chimneys ?? 0); i++) { const x = (i ? 1 : -1) * (w / 2 - 0.65); b.box(style.wall === "brick" ? "brick" : "ashlar", 0.8, rise + 1.5, 0.8, { x, y: high + (rise + 1.5) / 2 - 0.1, z: 0.25, tint: tint("#a59a88") }).box("soot", 0.5, 0.05, 0.5, { x, y: high + rise + 1.42, z: 0.25 }); }
    for (const one of [style.extra ?? []].flat()) EXTRAS[one]?.(b, w, d, high, doorX, rise, style);
  }
  // A round house needs a porch to bring its curve out to a flat door.
  if (style.shape === "round") { const r = w / 2, deep = r - Math.sqrt(Math.max(0, r * r - doorX * doorX)) + 0.5; b.box(style.wall, 1.6, 2.3, deep, { x: doorX, y: 1.15, z: -d / 2 + deep / 2, tint: tint(style.wallTint, 1.15) }).box(style.roof, 1.9, 0.14, deep + 0.3, { x: doorX, y: 2.36, z: -d / 2 + deep / 2, tint: tint(style.roofTint, 1.2) }); }
  // The front door.
  const z = -d / 2 - (style.shape === "round" ? -0.02 : 0.04), isHalf = /half/.test(h.front.kind), wood = { tint: tint(isHalf ? "#7f8f6a" : /iron/.test(h.front.kind) ? "#7a5a3e" : "#a07a50", 1.25) };
  if (style.door === "metal") {
    b.box("metal", 1.06, 1.98, 0.1, { x: doorX, y: 1.0, z, tint: tint(style.roofTint, 1.1) }).box("iron", 1.4, 0.2, 0.24, { x: doorX, y: 2.09, z, tint: IRON }).box("glow", 0.3, 0.06, 0.05, { x: doorX, y: 2.09, z: z - 0.13, tint: tint(style.glow ?? "#7fe0d0", 1.5) }).box("ashlar", 1.4, 0.14, 0.6, { x: doorX, y: 0.07, z: z - 0.25 }).box("soot", 0.02, 1.9, 0.12, { x: doorX, y: 1, z });
    for (const dx of [-0.62, 0.62]) b.box("iron", 0.18, 2.08, 0.22, { x: doorX + dx, y: 1.04, z, tint: IRON });
    if (h.back) b.box("metal", 0.98, 1.9, 0.1, { x: h.back.x - w / 2, y: 0.97, z: d / 2 + 0.03, tint: tint(style.roofTint, 1.1) });
    return;
  }
  b.box("timber", 1.02, 1.95, 0.09, { x: doorX, y: 1.0, z, ...wood }).box("timber", 1.34, 0.17, 0.2, { x: doorX, y: 2.07, z, tint: OAK }).box("ashlar", 1.4, 0.14, 0.6, { x: doorX, y: 0.07, z: z - 0.25 });
  for (const dx of [-0.6, 0.6]) b.box("timber", 0.15, 2.05, 0.18, { x: doorX + dx, y: 1.02, z, tint: OAK });
  if (isHalf) b.box("soot", 1.02, 0.04, 0.11, { x: doorX, y: 1.05, z });
  else if (style.door !== "plain") for (const y of [0.45, 1.55]) b.box("iron", 0.85, 0.07, 0.11, { x: doorX, y, z, tint: IRON });
  if (style.door !== "plain") b.ball("iron", 0.045, { x: doorX + 0.36, y: 1.02, z: z - 0.08, tint: IRON });
  if (h.back) { const x = h.back.x - w / 2, zb = d / 2 + 0.04; b.box("timber", 0.95, 1.9, 0.08, { x, y: 0.97, z: zb, tint: tint("#9a7650", 1.2) }).box("timber", 1.25, 0.15, 0.16, { x, y: 2.0, z: zb, tint: OAK }); for (const dx of [-0.55, 0.55]) b.box("timber", 0.14, 1.98, 0.15, { x: x + dx, y: 0.99, z: zb, tint: OAK }); }
}

/** What factions have left at a door, made from the words that record it. */
export const MARKS = [
  [/\bOUT\b/, (b, x, z) => b.box("out", 1.1, 0.7, 0.02, { x: x - 1.35, y: 1.45, z: z - 0.03 })],
  [/shutters/, (b, x, z, rng) => { for (let i = 0; i < 9; i++) b.box("timber", 0.09, 0.03, rng.between(0.3, 0.8), { x: x + rng.between(-1.8, 1.8), y: 0.03, z: z - rng.between(0.3, 1.5), ry: rng() * 3, tint: tint("#d8b078", 1.3) }); }],
  [/stone lies/, (b, x, z, rng) => { for (let i = 0; i < 14; i++) b.box("ashlar", 0.5, 0.28, 0.32, { x: x + 2.2 + rng.between(-0.7, 0.7), y: 0.14 + (i % 3) * 0.26, z: z - 1 + rng.between(-0.5, 0.5), ry: rng() * 0.6 }); }],
  [/chain now/, (b, x, z) => { for (const dx of [-1.6, 1.6]) b.box("timber", 0.14, 1.1, 0.14, { x: x + dx, y: 0.55, z: z - 1.6 }); for (let i = 0; i < 16; i++) { const t = i / 15; b.box("iron", 0.16, 0.05, 0.05, { x: x - 1.55 + t * 3.1, y: 0.95 - Math.sin(t * PI) * 0.35, z: z - 1.6, tint: IRON }); } }],
  [/pegs/, (b, x, z) => { for (const [dx, dz] of [[2, -1], [4, -1], [4, -2.6], [2, -2.6]]) b.box("timber", 0.06, 0.4, 0.06, { x: x + dx, y: 0.2, z: z + dz }); for (const [dx, dz, w, d] of [[3, -1, 2, 0.02], [3, -2.6, 2, 0.02], [2, -1.8, 0.02, 1.6], [4, -1.8, 0.02, 1.6]]) b.box("cloth", w, 0.02, d, { x: x + dx, y: 0.33, z: z + dz, tint: tint("#e8d5a4", 1.4) }); }],
  [/scuffed|blood/, (b, x, z, rng) => { for (let i = 0; i < 7; i++) b.tube("cloth", rng.between(0.05, 0.16), 0.1, 0.012, { x: x + rng.between(-1, 1), y: 0.02, z: z - rng.between(0.7, 2), sides: 9, tint: tint("#5c1410") }); }],
  [/charges/, (b, x, z) => b.box("timber", 0.12, 1.7, 0.12, { x: x + 1.6, y: 0.85, z: z - 0.9 }).box("timber", 0.9, 0.7, 0.06, { x: x + 1.6, y: 1.5, z: z - 0.98, tint: tint("#efe0b8", 1.5) })],
  [/strange chest|cleared out/, (b, x, z) => b.box("timber", 0.85, 0.45, 0.45, { x: x - 1.3, y: 0.23, z: z - 0.5, tint: OAK })],
  // What an army, a fire or something enormous leaves of a front, and how high the water stood.
  [/burnt out/, (b, x, z, rng) => { for (let i = 0; i < 9; i++) b.box("timber", rng.between(1.2, 2.8), 0.16, 0.18, { x: x + rng.between(-2.6, 2.6), y: rng.between(0.12, 1.3), z: z - rng.between(0.35, 1.5), ry: rng.between(-0.9, 0.9), rz: rng.between(-0.7, 0.7), tint: tint("#1f1a17", 0.9) }); for (const dx of [-2.1, 2]) b.box("soot", 1.5, 2.4, 0.03, { x: x + dx, y: 1.3, z: z - 0.02 }); for (let i = 0; i < 12; i++) b.box("ashlar", rng.between(0.2, 0.55), 0.24, 0.3, { x: x + rng.between(-3, 3), y: 0.1, z: z - rng.between(0.6, 2.4), ry: rng() * 3, tint: tint("#57524c") }); }],
  [/flooded/, (b, x, z, rng) => { b.box("mud", 5.4, 0.75, 0.03, { x, y: 0.4, z: z - 0.015, tint: tint("#7d6a50") }); for (let i = 0; i < 16; i++) b.box("timber", rng.between(0.2, 0.7), 0.03, 0.05, { x: x + rng.between(-2.6, 2.6), y: 0.78, z: z - 0.05, ry: rng.between(-0.2, 0.2), tint: tint("#8f7c5d") }); }],
  [/hangs|hasp|kept/, (b, x, z) => b.box("cloth", 0.09, 0.3, 0.06, { x, y: 1.55, z: z - 0.1, tint: tint("#e2c04c", 1.6) })],
];
export function marks(b, h, texts, rng) { for (const text of texts) MARKS.find(([test]) => test.test(text))?.[1](b, h.front.x - h.w / 2, -h.d / 2, rng); }

// How each kind of prop is made from primitives. Models face +z. To teach the
// world a new thing: add it here, in layout.js KINDS, and in vocab.json.

import * as THREE from "three";
import { random } from "./random.js";
import { BED, LEDGE, ROOM_HEIGHT, TUNNEL, WATER } from "./layout.js";

const { PI } = Math;
const isBuilt = (p) => p.archetype in { street: 1, quay: 1, alcove: 1, flue: 1 };
const tint = (hex, k = 1) => new THREE.Color(hex).multiplyScalar(k);
const ICE = tint("#c8dcec", 1.4), BRIGHT = tint("#ffffff", 1.6);

function legs(b, m, w, d, h, thick) {
  for (const x of [-w, w]) for (const z of [-d, d]) b.box(m, thick, h, thick, { x, y: h / 2, z });
}
function wheel(b, m, r, options) {
  b.add(new THREE.TorusGeometry(r, 0.05, 5, 14), m, options);
  for (const a of [0, PI / 3, (2 * PI) / 3]) b.box(m, r * 2, 0.05, 0.05, { ...options, rz: a });
}
function lantern(b, lights, p, y, z = 0, power = 1) {
  b.box("iron", 0.2, 0.03, 0.2, { y: y + 0.15, z }).box("iron", 0.18, 0.03, 0.18, { y: y - 0.13, z });
  for (const x of [-0.08, 0.08]) for (const dz of [-0.08, 0.08]) b.box("iron", 0.015, 0.28, 0.015, { x, y, z: z + dz });
  const at = new THREE.Vector3(0, y, z).applyMatrix4(b.origin);
  lights.push({ x: at.x, y: at.y, z: at.z, colour: "#ffb163", power: 9 * power, reach: 11, flame: 0.05 });
}

export const PROPS = {
  barrel(b, p, rng) {
    const profile = [[0, 0], [0.27, 0], [0.33, 0.2], [0.355, 0.44], [0.33, 0.68], [0.27, 0.88], [0.25, 0.84], [0, 0.84]];
    b.add(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 14), p.material, { scale: 0.9, tint: tint("#ffffff", rng.between(0.8, 1.3)) });
    for (const [y, r] of [[0.16, 0.325], [0.72, 0.325]]) b.tube("iron", r + 0.008, r + 0.008, 0.045, { y, sides: 14 });
  },
  crate(b, p) {
    b.box(p.material, 0.72, 0.6, 0.72, { y: 0.3, scale: 1 });
    for (const y of [0.06, 0.54]) for (const z of [-0.37, 0.37]) b.box(p.material, 0.8, 0.09, 0.04, { y, z, scale: 1 });
  },
  cart(b, p) {
    b.box(p.material, 1.2, 0.08, 1.9, { y: 0.75 });
    for (const x of [-0.6, 0.6]) {
      b.box(p.material, 0.05, 0.4, 1.9, { x, y: 0.95 });
      wheel(b, p.material, 0.6, { x: x * 1.18, y: 0.6, ry: PI / 2 });
      b.box(p.material, 0.07, 0.07, 1.4, { x: x * 0.7, y: 0.7, z: 1.6 });
    }
  },
  wheelbarrow(b, p) {
    b.box(p.material, 0.6, 0.06, 0.8, { y: 0.42, rz: 0.35 });
    for (const x of [-0.3, 0.3]) {
      b.box(p.material, 0.05, 0.28, 0.8, { x, y: 0.52 + x * 0.35, rz: 0.35 });
      b.box(p.material, 0.05, 0.05, 1.5, { x: x * 0.8, y: 0.38 + x * 0.3, z: -0.25 });
    }
    wheel(b, p.material, 0.24, { y: 0.24, z: 0.6, ry: PI / 2 });
  },
  bucket(b, p) {
    b.add(new THREE.CylinderGeometry(0.18, 0.13, 0.32, 12, 1, true), p.material, { y: 0.16, scale: 1 });
    b.tube("mud", 0.16, 0.16, 0.01, { y: 0.24 });
    b.add(new THREE.TorusGeometry(0.18, 0.01, 4, 12, PI), "iron", { y: 0.32 });
  },
  trough(b, p) {
    b.box(p.material, 1.5, 0.05, 0.4, { y: 0.15 });
    for (const z of [-1, 1]) b.box(p.material, 1.5, 0.35, 0.05, { y: 0.3, z: z * 0.24, rx: z * 0.25 });
    for (const x of [-0.75, 0.75]) b.box(p.material, 0.06, 0.45, 0.55, { x, y: 0.25 });
    b.box("mud", 1.42, 0.02, 0.44, { y: 0.36 });
  },
  table(b, p, rng) {
    b.box(p.material, 3, 0.08, 0.95, { y: 0.78 });
    legs(b, p.material, 1.3, 0.35, 0.76, 0.1);
    for (let i = 0; i < 6; i++) b.tube("iron", 0.05, 0.045, 0.13, { x: rng.between(-1.3, 1.3), y: 0.885, z: rng.between(-0.35, 0.35), tint: BRIGHT });
    b.box("cloth", 0.5, 0.012, 0.32, { x: rng.between(-0.7, 0.7), y: 0.83, ry: 0.3, tint: tint("#e8d5a4") });
  },
  bench(b, p) { b.box(p.material, 1.5, 0.07, 0.32, { y: 0.45 }); legs(b, p.material, 0.62, 0.1, 0.43, 0.07); },
  stool(b, p) {
    b.tube(p.material, 0.19, 0.19, 0.06, { y: 0.46, scale: 1 });
    for (const a of [0, 2.1, 4.2]) b.tube(p.material, 0.025, 0.03, 0.46, { x: Math.cos(a) * 0.12, y: 0.22, z: Math.sin(a) * 0.12, rx: Math.sin(a) * 0.15, rz: -Math.cos(a) * 0.15, sides: 5 });
  },
  counter(b, p, rng) {
    b.box(p.material, 3.4, 1, 0.55, { y: 0.5 }).box(p.material, 3.6, 0.08, 0.75, { y: 1.04, tint: tint("#ffffff", 1.3) });
    for (let i = 0; i < 5; i++) b.tube("iron", 0.05, 0.045, 0.14, { x: rng.between(-1.5, 1.5), y: 1.15, z: rng.between(-0.2, 0.2), tint: BRIGHT });
  },
  hearth(b, p, rng, { lights }) {
    for (const x of [-0.9, 0.9]) b.box(p.material, 0.4, 1.5, 0.8, { x, y: 0.75 });
    b.box(p.material, 2.2, 0.5, 0.85, { y: 1.65 }).box(p.material, 1.5, ROOM_HEIGHT - 1.9, 0.7, { y: (ROOM_HEIGHT + 1.9) / 2, z: -0.05 });
    b.box("timber", 2.4, 0.12, 0.3, { y: 1.95, z: 0.4 }).box("peat", 1.5, 0.12, 0.8, { y: 0.06 });
    for (let i = 0; i < 7; i++) b.box("peat", 0.34, 0.12, 0.16, { x: rng.between(-0.4, 0.4), y: 0.16 + 0.05 * i, z: rng.between(-0.15, 0.15), ry: rng.between(0, 3) });
    const at = new THREE.Vector3(0, 0.6, 0.35).applyMatrix4(b.origin);
    lights.push({ x: at.x, y: at.y, z: at.z, colour: "#ff8f45", power: 26, reach: 14, flame: 0.28 });
  },
  shelf(b, p, rng) {
    for (const y of [1.3, 1.75]) {
      b.box(p.material, 1.6, 0.05, 0.26, { y });
      for (let i = 0; i < 6; i++) {
        const h = rng.between(0.12, 0.24), jug = rng() < 0.5;
        b.tube(jug ? "brick" : "iron", 0.045, 0.06, h, { x: -0.65 + i * 0.26, y: y + 0.025 + h / 2, tint: jug ? undefined : BRIGHT });
      }
    }
    for (const x of [-0.7, 0.7]) b.box(p.material, 0.05, 0.6, 0.2, { x, y: 1.5 });
  },
  lamp(b, p, rng, { lights }) {
    if (p.archetype === "street") {
      b.tube("iron", 0.05, 0.08, 2.9, { y: 1.45, sides: 8 }).tube("iron", 0.12, 0.16, 0.4, { y: 0.2, sides: 8 }).box("iron", 0.6, 0.04, 0.04, { y: 2.65 });
      lantern(b, lights, p, 3.05, 0, 3.4);
      return;
    }
    if (isBuilt(p)) {
      const y = p.archetype === "flue" ? 1.15 : 2;
      b.box("iron", 0.05, 0.05, 0.3, { y: y + 0.18, z: 0 });
      lantern(b, lights, p, y, 0.12, p.archetype === "flue" ? 0.45 : 1.3);
      return;
    }
    if (p.archetype === "room") {
      b.box("iron", 0.012, 0.75, 0.012, { y: ROOM_HEIGHT - 0.37 });
      lantern(b, lights, p, ROOM_HEIGHT - 0.9, 0, 0.6);
      return;
    }
    b.box("timber", 0.11, 2.3, 0.11, { y: 1.15 }).box("timber", 0.07, 0.07, 0.6, { y: 2.2, z: 0.25 });
    lantern(b, lights, p, 1.98, 0.45, 1.6);
  },
  sign(b, p, rng) {
    const onWall = p.archetype === "room" || p.archetype === "tunnel" || isBuilt(p), y = { tunnel: 0.75, flue: 0.9 }[p.archetype] ?? 1.5;
    if (isBuilt(p)) {
      b.box("iron", 0.85, 0.6, 0.03, { y, z: -0.02, rz: 0.03 }).box("plaster", 0.76, 0.5, 0.02, { y, z: 0.005, rz: 0.03 });
      for (let i = 0; i < 4; i++) b.box("soot", rng.between(0.3, 0.62), 0.045, 0.01, { y: y + 0.16 - i * 0.1, z: 0.02, rz: 0.03 });
      return;
    }
    if (!onWall) for (const x of [-0.35, 0.35]) b.box("timber", 0.08, 1.8, 0.08, { x, y: 0.9, rz: 0.04 });
    b.box(p.material, 0.95, 0.65, 0.05, { y, z: 0.04, rz: 0.06, scale: 1 });
    for (let i = 0; i < 3; i++) b.box("cloth", 0.22, 0.3, 0.01, { x: -0.28 + i * 0.28, y: y + rng.between(-0.08, 0.08), z: 0.075, rz: rng.between(-0.15, 0.15), tint: tint("#e8d9b0", 1.2) });
  },
  fence(b, p) {
    for (const y of [0.45, 0.95]) b.box(p.material, 2, 0.1, 0.05, { y });
    for (const x of [-0.95, 0, 0.95]) b.box(p.material, 0.1, 1.2, 0.1, { x, y: 0.6 });
  },
  sty(b, p) {
    for (const [w, d, x, z] of [[3.1, 0.12, 0, -1.1], [0.12, 2.2, -1.5, 0], [0.12, 2.2, 1.5, 0]]) b.box(p.material, w, 1.3, d, { x, y: 0.65, z });
    b.box(p.material, 1.2, 0.8, 0.1, { x: -0.9, y: 0.4, z: 1.1 });
    b.box("thatch", 3.5, 0.24, 2.7, { y: 1.55, rx: 0.2 });
  },
  willow(b, p, rng) {
    const lean = rng.between(-0.12, 0.12), h = rng.between(1.9, 2.5);
    b.tube("timber", 0.24, 0.4, h, { y: h / 2 - 0.2, rz: lean, sides: 7, flat: true, scale: 1, tint: tint("#8a8272") });
    const top = [-lean * h * 0.5, h - 0.2, 0];
    b.ball("timber", 0.42, { x: top[0], y: top[1], sy: 0.8, flat: true, scale: 1, tint: tint("#8a8272") });
    const whips = [];
    for (let i = 0; i < 90; i++) {
      const a = rng.between(0, 2 * PI), out = rng.between(0.7, 2.1), up = rng.between(0.6, 1.7), drop = rng.between(0.6, 2.2);
      const [cx, cz] = [Math.cos(a), Math.sin(a)];
      const bend = [top[0] + cx * out * 0.75, top[1] + up, cz * out * 0.75];
      whips.push([[top[0] + cx * 0.2, top[1] + 0.1, cz * 0.2], [top[0] + cx * out * 0.35, top[1] + up * 0.8, cz * out * 0.35], bend, 0.022]);
      whips.push([bend, [top[0] + cx * out * 0.97, top[1] + up - drop * 0.4, cz * out * 0.97], [top[0] + cx * out * 1.05, Math.max(0.3, top[1] + up - drop * 1.3), cz * out * 1.05], 0.018]);
    }
    b.blades("timber", whips, tint("#a08a5a", 1.2));
  },
  stump(b, p, rng) {
    const h = rng.between(0.35, 0.7);
    b.tube(p.material, 0.26, 0.38, h, { y: h / 2 - 0.05, sides: 8, flat: true, scale: 1, tint: tint("#94907c") });
  },
  reeds(b, p, rng) {
    const blades = [];
    for (let i = 0; i < 34; i++) {
      const x = rng.between(-0.5, 0.5), z = rng.between(-0.5, 0.5), h = rng.between(0.8, 1.9), a = rng.between(0, 2 * PI), lean = rng.between(0.1, 0.6);
      const [dx, dz] = [Math.cos(a) * lean, Math.sin(a) * lean];
      blades.push([[x, -0.1, z], [x + dx * 0.3, h * 0.6, z + dz * 0.3], [x + dx, h, z + dz], 0.014]);
    }
    b.blades("thatch", blades, tint("#ffe9b0", rng.between(1, 1.7)));
  },
  rock(b, p, rng) { b.ball(p.material, 0.24, { y: 0.06, sx: rng.between(0.7, 1.3), sy: 0.6, sz: rng.between(0.7, 1.3), ry: rng() * 3, flat: true }); },
  pipe(b, p) {
    if (isBuilt(p)) {
      const h = { street: 6.5, quay: 2.8, alcove: 2.8, flue: 1.4 }[p.archetype];
      b.tube(p.material, 0.075, 0.075, h, { y: h / 2, z: -0.15, sides: 10 });
      for (let y = 0.25; y < h; y += 1.1) b.tube(p.material, 0.11, 0.11, 0.08, { y, z: -0.15, sides: 10 }).box("iron", 0.3, 0.05, 0.12, { y: y + 0.12, z: -0.22 });
      return;
    }
    const y = p.archetype === "tunnel" ? 0.75 : -0.1;
    b.add(new THREE.CylinderGeometry(0.13, 0.13, 0.9, 12, 1, true), "iron", { y, z: 0.1, rx: PI / 2 });
    b.add(new THREE.TorusGeometry(0.135, 0.025, 5, 14), "iron", { y, z: 0.54 });
  },
  ladder(b, p) {
    for (const x of [-0.22, 0.22]) b.box(p.material, 0.06, 2.6, 0.06, { x, y: 1.3 });
    for (let y = 0.3; y < 2.5; y += 0.32) b.box(p.material, 0.44, 0.04, 0.04, { x: 0, y });
  },
  rope(b, p) { for (let i = 0; i < 4; i++) b.add(new THREE.TorusGeometry(0.2 - i * 0.015, 0.025, 5, 16), "cloth", { y: 0.03 + i * 0.045, rx: PI / 2, tint: tint("#b39a66") }); },
  heap(b, p, rng) {
    b.ball(p.material, 0.6, { y: 0, sy: 0.6, sx: rng.between(0.85, 1.2), ry: rng() * 3, detail: 2, tint: tint("#ffffff", 1.3) });
    for (let i = 0; i < 9; i++) b.ball(p.material, rng.between(0.08, 0.2), { x: rng.between(-0.6, 0.6), y: rng.between(0, 0.22), z: rng.between(-0.6, 0.6), flat: true });
  },
  icicles(b, p, rng) {
    for (let i = 0; i < 7; i++) {
      const h = rng.between(0.12, 0.55);
      b.tube("cloth", 0.022, 0.002, h, { x: rng.between(-0.45, 0.45), y: -h / 2, z: rng.between(-0.06, 0.06), sides: 5, tint: ICE });
    }
  },
  punt(b, p) {
    b.box(p.material, 1, 0.06, 3.2, { y: -0.02 });
    for (const x of [-0.52, 0.52]) b.box(p.material, 0.05, 0.36, 3.3, { x, y: 0.12, rz: -x * 0.3 });
    for (const z of [-1, 1]) b.box(p.material, 1.05, 0.05, 0.9, { y: 0.12, z: z * 1.95, rx: z * -0.4 });
    b.box(p.material, 1, 0.05, 0.25, { y: 0.22, z: 0.4 }).tube(p.material, 0.025, 0.025, 4, { x: 0.3, y: 0.34, rx: PI / 2 });
  },
  eel_trap(b, p) {
    const y = Math.max(0.12, WATER - p.y + 0.02);
    b.add(new THREE.CylinderGeometry(0.2, 0.12, 0.95, 10, 5, true), "thatch", { y, rx: PI / 2, scale: 1.5, tint: tint("#d8b070") });
    for (let i = 0; i < 5; i++) b.add(new THREE.TorusGeometry(0.2 - i * 0.018, 0.014, 4, 12), "timber", { y, z: 0.46 - i * 0.22 });
    b.box("timber", 0.05, 1.3, 0.05, { x: 0.27, y: 0.45, rz: 0.1 });
  },
  grate(b, p, rng) {
    if (isBuilt(p)) {
      b.box("soot", 0.8, 0.012, 0.6, { y: 0.004 });
      for (let i = -4; i <= 4; i++) b.box("iron", 0.03, 0.03, 0.6, { x: i * 0.09, y: 0.012 });
      for (const z of [-0.3, 0.3]) b.box("iron", 0.84, 0.035, 0.05, { y: 0.014, z });
      return;
    }
    if (p.archetype !== "tunnel") {
      for (let i = -3; i <= 3; i++) b.box("iron", 0.03, 0.7, 0.03, { x: i * 0.11, y: 0.35 });
      for (const y of [0.05, 0.65]) b.box("iron", 0.8, 0.05, 0.05, { y });
      return;
    }
    // Spans the culvert across z, rusted through in the middle: the way has to stay open.
    for (let z = -1.4; z <= 1.41; z += 0.2) {
      const top = TUNNEL.spring + Math.sqrt(Math.max(0, TUNNEL.half ** 2 - z * z)) - BED;
      if (Math.abs(z) > 0.75) b.box("iron", 0.045, top, 0.045, { y: top / 2, z });
      else b.box("iron", 0.045, rng.between(0.12, 0.3), 0.045, { y: top - 0.1, z, rz: rng.between(-0.4, 0.4) });
    }
    for (const z of [-1.1, 1.1]) b.box("iron", 0.06, 0.06, 0.75, { y: 1, z }).ball("peat", 0.42, { y: 0.5, z, sy: 0.7, flat: true });
  },
  pig(b, p, rng) {
    const pink = tint("#d9a08c", rng.between(0.75, 1.05)), o = { tint: pink };
    b.ball("cloth", 0.32, { ...o, y: 0.42, sz: 1.6, detail: 2 }).ball("cloth", 0.2, { ...o, y: 0.44, z: 0.56, detail: 2 });
    b.tube("cloth", 0.08, 0.09, 0.14, { ...o, y: 0.4, z: 0.76, rx: PI / 2 }).ball("mud", 0.33, { y: 0.35, sz: 1.5, sy: 0.85, detail: 2 });
    for (const x of [-0.16, 0.16]) {
      b.box("cloth", 0.1, 0.12, 0.03, { ...o, x: x * 0.8, y: 0.62, z: 0.6, rx: 0.5 });
      for (const z of [-0.32, 0.32]) b.tube("mud", 0.055, 0.045, 0.28, { x, y: 0.14, z, sides: 6 });
    }
  },
  duck(b, p, rng) {
    const drake = rng() < 0.5, body = { tint: tint(drake ? "#9a958c" : "#7a5b3c") }, y = p.y <= WATER + 0.01 ? 0.05 : 0.14;
    b.ball("cloth", 0.13, { ...body, y, sz: 1.6, sy: 0.85, detail: 2 }).tube("cloth", 0.035, 0.05, 0.14, { ...body, y: y + 0.12, z: 0.15, sides: 6 });
    b.ball("cloth", 0.065, { y: y + 0.21, z: 0.17, detail: 2, tint: tint(drake ? "#1f5a3c" : "#6b4e33") });
    b.box("cloth", 0.05, 0.018, 0.09, { y: y + 0.2, z: 0.25, tint: tint("#d79a2c", 1.3) });
  },
  rat(b, p, rng) {
    const fur = { tint: tint("#6b5748", rng.between(0.7, 1.1)) };
    b.ball("cloth", 0.07, { ...fur, y: 0.065, sz: 1.7, detail: 2 }).ball("cloth", 0.042, { ...fur, y: 0.075, z: 0.13, sz: 1.3 });
    for (const x of [-0.03, 0.03]) b.ball("cloth", 0.016, { x, y: 0.115, z: 0.11, tint: tint("#c08a80") });
    b.tube("cloth", 0.003, 0.009, 0.24, { y: 0.03, z: -0.22, rx: PI / 2 + 0.1, sides: 4, tint: tint("#b8897c") });
  },
  kiosk(b, p, rng, { lights }) {
    b.box(p.material, 1.3, 2.1, 1.2, { y: 1.05, tint: tint("#6f8a80", 1.6) }).box("copper", 1.5, 0.12, 1.4, { y: 2.16 });
    b.add(new THREE.SphereGeometry(0.62, 14, 8, 0, 2 * PI, 0, PI / 2), "copper", { y: 2.2, sy: 0.75 }).tube("copper", 0.13, 0.13, 3.6, { x: 0.35, y: 4, z: -0.35 });
    b.box("soot", 0.9, 0.55, 0.05, { y: 1.45, z: 0.6 }).box("timber", 1.1, 0.06, 0.3, { y: 1.12, z: 0.7 });
    for (const x of [-0.25, 0.25]) b.add(new THREE.TorusGeometry(0.13, 0.03, 6, 16), "copper", { x, y: 0.75, z: 0.62 }).box("soot", 0.2, 0.2, 0.02, { x, y: 0.75, z: 0.605 });
    lantern(b, lights, p, 1.88, 0.75, 1.1);
  },
  steam_main(b, p) {
    const r = { street: 0.24, flue: 0.09 }[p.archetype] ?? 0.16;
    b.tube(p.material, r, r, p.reach, { rx: PI / 2, sides: 14 });
    for (let z = -p.reach / 2 + 0.8; z < p.reach / 2; z += 2.4) {
      b.tube(p.material, r * 1.25, r * 1.25, 0.12, { z, rx: PI / 2, sides: 14 }).box("iron", 0.05, 0.05, 0.6, { y: 0, z: z + 0.4 });
    }
  },
  catwalk(b, p) {
    b.box(p.material, 0.9, 0.05, p.reach, {});
    for (const x of [-0.42, 0.42]) {
      b.box(p.material, 0.04, 0.04, p.reach, { x, y: 0.95 }).box(p.material, 0.05, 0.16, p.reach, { x, y: -0.06 });
      for (let z = -p.reach / 2 + 0.3; z < p.reach / 2; z += 0.9) b.box(p.material, 0.035, 0.95, 0.035, { x, y: 0.48, z });
    }
  },
  washing_line(b, p, rng) {
    b.tube("cloth", 0.008, 0.008, p.reach, { rx: PI / 2, sides: 4 });
    for (let z = -p.reach / 2 + 0.6; z < p.reach / 2 - 0.5; z += rng.between(0.6, 0.95)) {
      const h = rng.between(0.5, 1.1);
      b.box("cloth", 0.015, h, rng.between(0.35, 0.6), { y: -h / 2, z, rz: rng.between(-0.08, 0.08), tint: tint("#d8d2c4", rng.between(0.7, 1.3)) });
    }
  },
  damper_gate(b, p) {
    // In a flue it is a plate drawn half up into the roof; elsewhere, a shut iron door.
    if (p.archetype === "flue") {
      for (const x of [-1, 1]) b.box("iron", 0.1, 1.6, 0.16, { x: x * (p.reach / 2 - 0.05), y: 0.8 });
      b.box(p.material, p.reach, 0.32, 0.06, { y: 1.62 });
      for (let x = -0.6; x <= 0.6; x += 0.3) b.box("iron", 0.05, 0.3, 0.1, { x, y: 1.62 });
      return;
    }
    b.box(p.material, 1.35, 1.5, 0.08, { y: 0.78 });
    for (const y of [0.25, 0.78, 1.3]) b.box("iron", 1.45, 0.1, 0.13, { y });
    for (const x of [-0.6, -0.3, 0, 0.3, 0.6]) for (const y of [0.25, 0.78, 1.3]) b.ball("iron", 0.03, { x, y, z: 0.07 });
    b.add(new THREE.TorusGeometry(0.15, 0.025, 6, 16), "copper", { x: 0.35, y: 1.03, z: 0.12 });
  },
  valve(b, p, rng) {
    const y = p.archetype === "flue" ? 0.8 : rng.between(1, 1.6);
    b.tube("iron", 0.06, 0.09, 0.22, { y, z: -0.03, rx: PI / 2 }).add(new THREE.TorusGeometry(0.2, 0.025, 6, 18), p.material, { y, z: 0.1 });
    for (const a of [0, PI / 3, (2 * PI) / 3]) b.box(p.material, 0.4, 0.03, 0.02, { y, z: 0.1, rz: a });
  },
  railing(b, p) {
    for (const x of [-0.95, 0, 0.95]) b.tube("iron", 0.03, 0.035, 1, { x, y: 0.5, sides: 6 }).ball("iron", 0.05, { x, y: 1.03 });
    for (const y of [0.5, 0.95]) b.tube("iron", 0.02, 0.02, 2, { y, rz: PI / 2, sides: 6 });
  },
  puddle() {}, // Lies on uneven ground, so the scene builds it where it can see the terrain.
};

/** The moving part of a door or gate, centred on its opening. */
export function leaf(b, { kind, width, height, material }) {
  const w = width - 0.04, h = height - 0.03;
  if (kind === "door") {
    b.box(material, w, h, 0.07, { y: h / 2 });
    for (const y of [0.35, h - 0.35]) b.box("iron", w * 0.9, 0.08, 0.1, { y });
    b.add(new THREE.TorusGeometry(0.07, 0.015, 5, 12), "iron", { x: w / 2 - 0.15, y: 1, z: 0.06 });
    return;
  }
  b.box(material, w, h, 0.08, { y: h / 2 });
  const rows = [0.15, h / 2, h - 0.15], studs = [-0.42, -0.14, 0.14, 0.42].map((t) => t * w);
  for (const y of rows) b.box("iron", w, 0.12, 0.13, { y });
  for (const y of rows) for (const x of studs) for (const z of [-0.07, 0.07]) b.ball("iron", 0.028, { x, y, z });
  for (const z of [-0.12, 0.12]) b.add(new THREE.TorusGeometry(0.16, 0.025, 6, 18), "copper", { x: w * 0.25, y: h * 0.6, z });
}

/** A person as a puppet: coat, head, hat. Deliberately not trying to be more. */
export function puppet(b, { look, seed }) {
  const rng = random(seed), { build, height } = look, coat = { tint: tint(look.coat, 1.7), scale: 1 };
  const skin = { tint: tint("#e0ab8c", rng.between(0.9, 1.15)), detail: 2 }, shoulders = height * 0.8;
  const profile = [[0.34, 0.05], [0.29, 0.35], [0.21 * build, 0.9], [0.25 * build, shoulders - 0.14], [0.12, shoulders], [0, shoulders]];
  b.add(new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), 12), "cloth", coat);
  b.ball("cloth", 0.125, { ...skin, y: height - 0.14, sy: 1.15 }).ball("cloth", 0.035, { ...skin, y: height - 0.15, z: 0.13, sz: 1.5 });
  for (const x of [-0.045, 0.045]) b.ball("iron", 0.014, { x, y: height - 0.11, z: 0.118, tint: tint("#000000") });
  for (const x of [-1, 1]) {
    b.tube("cloth", 0.055, 0.07, 0.62, { ...coat, x: x * (0.24 * build + 0.05), y: shoulders - 0.38, z: 0.06, rz: x * 0.16, rx: -0.25, sides: 7 });
    b.ball("cloth", 0.05, { ...skin, x: x * (0.24 * build + 0.1), y: shoulders - 0.68, z: 0.15 });
  }
  b.tube("timber", 0.215 * build, 0.22 * build, 0.06, { y: 0.92, sides: 12 });
  const hats = {
    brim: () => b.tube("cloth", 0.27, 0.27, 0.02, { y: height - 0.05, tint: tint("#2b2622") }).tube("cloth", 0.1, 0.14, 0.17, { y: height + 0.04, tint: tint("#2b2622") }),
    cap: () => b.ball("cloth", 0.15, { y: height - 0.05, z: -0.03, sy: 0.7, detail: 2, tint: tint("#efe7d6", 1.4) }),
    hood: () => b.ball("cloth", 0.175, { ...coat, y: height - 0.1, z: -0.085, sy: 1.15, detail: 2 }),
  };
  hats[look.hat]?.();
}

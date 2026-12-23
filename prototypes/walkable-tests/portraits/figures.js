// 3D figures built from primitives, using only the `figure` part of a looks record.
import * as THREE from "three";

const cache = new Map();
const paint = (colour) => cache.get(colour) ?? cache.set(colour, new THREE.MeshStandardMaterial({ color: colour, roughness: 0.9, flatShading: true })).get(colour);

function add(group, geometry, colour, [x, y, z], { turn = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const mesh = new THREE.Mesh(geometry, paint(colour));
  mesh.position.set(x, y, z); mesh.rotation.set(...turn); mesh.scale.set(...scale);
  mesh.castShadow = mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
}
const ball = (r, n = 12) => new THREE.SphereGeometry(r, n, Math.max(6, n - 3));
const tube = (top, bottom, h, n = 10) => new THREE.CylinderGeometry(top, bottom, h, n);
const box = (...size) => new THREE.BoxGeometry(...size);

const GIRTH = { thin: 0.78, sturdy: 1, stout: 1.3, giant: 1.35 }, TALL = { thin: 1.02, sturdy: 1, stout: 0.95, giant: 1.22 };
const DARK = "#2b2622";

export function figure(f) {
  const group = new THREE.Group();
  (f.kind === "donkey" ? donkey : person)(group, f);
  return group;
}

function person(g, f) {
  const w = GIRTH[f.build], isSkirted = f.sex === "woman", sleeves = f.sleeves ?? f.coat;
  if (isSkirted) add(g, tube(0.19 * w, 0.36 * w, 0.86), f.coat, [0, 0.47, 0]);
  else for (const side of [-1, 1]) {
    add(g, tube(0.095 * w, 0.075 * w, 0.8), f.armour ? sleeves : "#3f3a35", [side * 0.12 * w, 0.42, 0]);
    add(g, box(0.13, 0.09, 0.27), DARK, [side * 0.12 * w, 0.045, 0.05]);
  }
  add(g, tube(0.235 * w, 0.21 * w, 0.62), f.coat, [0, 1.1, 0], { scale: [1, 1, 0.78] });
  add(g, ball(0.25 * w), f.coat, [0, 1.36, 0], { scale: [1.12, 0.42, 0.74] });
  if (f.build === "stout") add(g, ball(0.27), f.coat, [0, 1.0, 0.07], { scale: [1, 0.95, 0.9] });
  if (f.apron) add(g, box(0.34 * w, 0.72, 0.03), f.apron, [0, 0.83, 0.2 * w + (f.build === "stout" ? 0.1 : 0.03)], { turn: [-0.08, 0, 0] });
  for (const side of [-1, 1]) {
    add(g, tube(0.06 * w, 0.05 * w, 0.56), sleeves, [side * 0.27 * w, 1.12, 0.02], { turn: [-0.12, 0, side * 0.13] });
    add(g, ball(0.075 * w, 8), sleeves, [side * 0.235 * w, 1.37, 0]);
    add(g, ball(0.055, 8), f.skin, [side * 0.31 * w, 0.82, 0.06]);
    if (f.armour) add(g, ball(0.15, 8), f.coat, [side * 0.29 * w, 1.38, 0], { scale: [1, 0.75, 1] });
  }
  if (f.armour) add(g, tube(0.25 * w, 0.25 * w, 0.05), sleeves, [0, 0.95, 0], { scale: [1, 1, 0.8] });
  if (f.scarf) add(g, tube(0.1, 0.14, 0.08), f.scarf, [0, 1.42, 0.01]);
  add(g, tube(0.06, 0.07, 0.1), f.skin, [0, 1.45, 0]);
  const head = new THREE.Group();
  head.position.set(0, 1.65, 0);
  head.scale.setScalar(1.22);
  g.add(head);
  (f.head === "boar" ? boarHead : humanHead)(head, f);
  if (f.age === "old") { head.position.z = 0.05; head.rotation.x = 0.1; }
  g.scale.setScalar(TALL[f.build]);
}

function humanHead(h, f) {
  add(h, ball(0.135, 14), f.skin, [0, 0, 0], { scale: [f.build === "thin" ? 0.86 : f.build === "stout" ? 1.08 : 0.97, 1.14, 1] });
  for (const side of [-1, 1]) {
    add(h, ball(0.016, 6), "#1c1916", [side * 0.048, 0.025, 0.125]);
    add(h, box(0.045, 0.011, 0.014), f.hair, [side * 0.048, 0.06, 0.127], { turn: [0, 0, side * -0.12] });
    const isNotched = f.mark === "gap" && side > 0;
    add(h, ball(0.034, 7), f.skin, [side * 0.133, 0.005, 0], { scale: [0.5, isNotched ? 0.6 : 1, 0.8] });
  }
  if (f.nose === "long") add(h, new THREE.ConeGeometry(0.02, 0.095, 5), f.skin, [0, -0.005, 0.15], { turn: [0.5, 0, 0] });
  if (f.nose === "round") add(h, ball(0.034, 8), f.skin, [0, -0.015, 0.145]);
  if (f.nose === "broken") add(h, box(0.028, 0.08, 0.045), f.skin, [0.005, 0, 0.143], { turn: [0.2, 0, 0.35] });
  if (f.mark === "scar") add(h, box(0.008, 0.085, 0.01), "#9c4a40", [0.052, 0.055, 0.131], { turn: [0, 0, 0.3] });
  if (f.mark === "mole") add(h, ball(0.011, 6), "#2e1c14", [-0.075, -0.035, 0.115]);
  if (f.mark === "freckles") for (const [x, y] of [[-0.06, -0.015], [-0.04, -0.035], [-0.075, -0.04], [0.06, -0.015], [0.04, -0.035], [0.075, -0.04]]) add(h, ball(0.006, 5), "#8d4e30", [x, y, 0.123]);
  if (f.beard === "full") add(h, ball(0.115), f.hair, [0, -0.115, 0.05], { scale: [1, 1.05, 0.8] });
  if (f.beard === "full" || f.beard === "moustache") add(h, box(0.1, 0.026, 0.03), f.hair, [0, -0.05, 0.136]);
  hair(h, f);
  hat(h, f);
}

function hair(h, f) {
  const cap = (length) => new THREE.SphereGeometry(0.147, 14, 8, 0, Math.PI * 2, 0, length);
  if (f.cut !== "bald") {
    add(h, cap(1.75), f.hair, [0, 0.03, -0.03], { turn: [-0.55, 0, 0], scale: [1.02, 1.08, 1.02] });
    if (!f.hat) add(h, ball(0.07, 9), f.hair, [0, 0.12, 0.075], { scale: [1.45, 0.5, 0.75] });
  }
  else add(h, new THREE.TorusGeometry(0.128, 0.03, 6, 14, Math.PI), f.hair, [0, -0.01, -0.02], { turn: [Math.PI / 2, 0, 0] }).rotation.set(-Math.PI / 2, 0, 0);
  if (f.cut === "bun") add(h, ball(0.07, 9), f.hair, [0, 0.05, -0.165]);
  if (f.cut === "long") add(h, box(0.25, 0.27, 0.07), f.hair, [0, -0.09, -0.1]);
  if (f.cut === "plait") for (let i = 0; i < 6; i++) add(h, ball(0.04 - i * 0.003, 7), f.hair, [0.12, -0.12 - i * 0.055, 0.02 + i * 0.024]);
}

function hat(h, f) {
  if (f.hat === "scarf") add(h, ball(0.05, 7), f.hatColour, [0, -0.08, -0.13]);
  if (f.hat === "scarf") add(h, new THREE.SphereGeometry(0.172, 14, 8, 0, Math.PI * 2, 0, 1.85), f.hatColour, [0, 0.03, -0.035], { turn: [-0.5, 0, 0] });
  if (f.hat === "brim") { add(h, tube(0.27, 0.27, 0.018, 16), f.hatColour, [0, 0.1, 0]); add(h, tube(0.1, 0.145, 0.14), f.hatColour, [0, 0.17, 0]); }
  if (f.hat === "cap") { add(h, tube(0.165, 0.15, 0.06, 14), f.hatColour, [0, 0.115, 0]); add(h, box(0.18, 0.014, 0.1), f.hatColour, [0, 0.09, 0.16]); }
}

function boarHead(h, f) {
  add(h, ball(0.19, 12), f.skin, [0, 0.03, -0.02], { scale: [1, 1.05, 1.15] });
  add(h, tube(0.075, 0.125, 0.25), f.skin, [0, -0.035, 0.22], { turn: [Math.PI / 2, 0, 0] });
  add(h, tube(0.077, 0.077, 0.025), "#8d6456", [0, -0.035, 0.35], { turn: [Math.PI / 2, 0, 0] });
  for (const side of [-1, 1]) {
    add(h, ball(0.02, 6), "#d18a1f", [side * 0.09, 0.08, 0.165]);
    add(h, new THREE.ConeGeometry(0.055, 0.15, 5), f.skin, [side * 0.13, 0.22, -0.04], { turn: [0, 0, side * -0.4] });
    const isSnapped = side > 0;
    add(h, isSnapped ? tube(0.018, 0.022, 0.05) : new THREE.ConeGeometry(0.022, 0.15, 6), "#dcc07a", [side * 0.095, isSnapped ? -0.055 : -0.01, 0.27], { turn: [0, 0, side * -0.25] });
    add(h, ball(0.09, 7), "#8a8378", [side * 0.12, -0.09, 0.03]);
  }
  for (let i = 0; i < 6; i++) add(h, new THREE.ConeGeometry(0.025, 0.12, 4), "#33271d", [0, 0.24 - i * 0.045, -0.07 - i * 0.035], { turn: [-0.6 - i * 0.2, 0, 0] });
}

function donkey(g, f) {
  add(g, new THREE.CapsuleGeometry(0.27, 0.62, 4, 10), f.skin, [0, 0.86, -0.12], { turn: [Math.PI / 2, 0, 0] });
  for (const x of [-0.14, 0.14]) for (const z of [-0.48, 0.24]) {
    add(g, tube(0.06, 0.045, 0.66, 8), f.skin, [x, 0.36, z]);
    add(g, tube(0.05, 0.06, 0.07, 8), DARK, [x, 0.035, z]);
  }
  add(g, tube(0.12, 0.18, 0.55), f.skin, [0, 1.17, 0.4], { turn: [0.65, 0, 0] });
  add(g, box(0.035, 0.6, 0.08), "#3c3936", [0, 1.24, 0.29], { turn: [0.65, 0, 0] });
  add(g, tube(0.02, 0.03, 0.5, 6), "#55514d", [0, 0.75, -0.72], { turn: [0.2, 0, 0] });
  add(g, ball(0.16, 10), f.skin, [0, 1.42, 0.6], { scale: [0.85, 1, 1.1] });
  add(g, tube(0.085, 0.115, 0.26), f.skin, [0, 1.33, 0.76], { turn: [2.1, 0, 0] });
  add(g, ball(0.1, 9), "#e9e0cb", [0, 1.25, 0.89], { scale: [0.95, 0.85, 1] });
  add(g, new THREE.TorusGeometry(0.115, 0.014, 5, 14), "#b39a68", [0, 1.32, 0.78], { turn: [0.5, 0, 0] });
  for (const side of [-1, 1]) {
    add(g, ball(0.022, 6), "#161311", [side * 0.12, 1.45, 0.69]);
    add(g, box(0.07, 0.016, 0.03), "#3c3936", [side * 0.11, 1.485, 0.7], { turn: [0, 0, side * 0.35] });
    add(g, new THREE.ConeGeometry(0.05, side < 0 ? 0.2 : 0.34, 6), f.skin, [side * 0.09, side < 0 ? 1.63 : 1.7, 0.53], { turn: [-0.15, 0, side * -0.22] });
  }
}

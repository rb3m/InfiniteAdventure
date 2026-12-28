// Beasts that are met on the way, built from a few measures that each kit gives: how long, high and thick they are, what ears,
// tail, tusks or horns they have, and their colour. A machine that behaves like one is here too.
import * as THREE from "three";

const PI = Math.PI;
/** Gives the same parts as a person has, so that it walks, looks about and falls down like one: legs in two pairs, arms that are not there, and a head. */
export function beast(f, materials) {
  const g = new THREE.Group(), { long, high, thick, colour } = f, rough = materials.tile("cloth", 3, 2), plain = (hex, shine = 0.92) => new THREE.MeshStandardMaterial({ color: hex, roughness: shine }), furry = (by) => new THREE.MeshStandardMaterial({ color: new THREE.Color(colour).multiplyScalar(by), normalMap: rough.normalMap, normalScale: new THREE.Vector2(0.55, 0.55), roughness: 1 }), hide = furry(0.8), dark = furry(0.42), isLean = f.tail === "bush" || (f.ears === "point" && !f.tusks), pale = plain("#e6dcc4", 0.6), black = plain("#15120f", 0.3);
  const add = (to, geometry, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => { const o = new THREE.Mesh(geometry, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
  const legs = [new THREE.Group(), new THREE.Group()], arms = [new THREE.Group(), new THREE.Group()], head = new THREE.Group(); g.add(...legs, ...arms); g.userData.bandage = new THREE.Group();
  if (f.isDrone) {
    head.position.y = high; g.add(head); const metal = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.45, metalness: 0.5 });
    add(head, new THREE.SphereGeometry(thick, 20, 14), metal, 0, 0, 0, 1.2, 0.75, 1.3); add(head, new THREE.SphereGeometry(thick * 0.36, 14, 10), new THREE.MeshStandardMaterial({ color: "#ff9a5a", emissive: "#ff6a2a", emissiveIntensity: 1.6 }), 0, -0.02, thick * 1.12);
    for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { add(head, new THREE.CylinderGeometry(0.02, 0.02, long * 0.45, 6), metal, x * long * 0.22, 0.03, z * long * 0.22).rotation.set(0, Math.atan2(x, z), PI / 2, "YXZ"); add(head, new THREE.TorusGeometry(long * 0.17, 0.014, 6, 20), dark, x * long * 0.38, 0.05, z * long * 0.38).rotation.x = PI / 2; }
    return Object.assign(g, { legs, arms, head, isBeast: true });
  }
  if (f.isWisp) {
    // A flame with nothing under it. What it lights is what can be seen of it.
    const core = new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(3) }), veil = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending }); head.position.y = high; g.add(head);
    for (const [r, m, y] of [[thick * 0.5, core, 0], [thick, veil, 0.03], [thick * 1.7, veil, 0.06]]) { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), m); o.position.y = y; o.scale.y = 1.35; head.add(o); }
    const lamp = new THREE.PointLight(colour, 3.2, 7, 1.7); head.add(lamp); return Object.assign(g, { legs, arms, head, isBeast: true });
  }
  if (f.isBlob) {
    // It has no legs, and no side that is the front, but something floats in it that may be an eye.
    const jelly = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.12, transparent: true, opacity: 0.72 }), w = long / 2; for (const [r, x, y, z, sy] of [[w, 0, high * 0.32, 0, 0.62], [w * 0.62, w * 0.6, high * 0.18, w * 0.3, 0.5], [w * 0.55, -w * 0.62, high * 0.16, -w * 0.24, 0.5], [w * 0.5, w * 0.1, high * 0.15, -w * 0.75, 0.45]]) add(g, new THREE.SphereGeometry(r, 22, 16), jelly, x, y, z, 1, sy, 1);
    head.position.set(0, high * 0.52, w * 0.3); g.add(head); add(head, new THREE.SphereGeometry(w * 0.4, 18, 14), jelly, 0, 0, 0, 1, 0.8, 1); add(head, new THREE.SphereGeometry(w * 0.13, 12, 10), plain("#f3f0df", 0.3), 0, w * 0.05, w * 0.24); add(head, new THREE.SphereGeometry(w * 0.06, 8, 6), black, 0, w * 0.05, w * 0.35);
    return Object.assign(g, { legs, arms, head, isBeast: true });
  }
  if (f.isSpider) {
    const body = high * 0.62; add(g, new THREE.SphereGeometry(thick, 20, 16), hide, 0, body + thick * 0.25, -long * 0.24, 1, 0.9, 1.25); add(g, new THREE.SphereGeometry(thick * 0.62, 16, 12), dark, 0, body, long * 0.1, 1, 0.75, 1.1); head.position.set(0, body, long * 0.27); g.add(head); add(head, new THREE.SphereGeometry(thick * 0.36, 14, 10), dark);
    const eye = plain("#c8322a", 0.2); for (const s of [1, -1]) { for (const [x, y, r] of [[0.14, 0.16, 0.075], [0.26, 0.08, 0.05], [0.09, 0.02, 0.045]]) add(head, new THREE.SphereGeometry(thick * r, 8, 6), eye, s * thick * x, thick * y, thick * 0.31); add(head, new THREE.ConeGeometry(thick * 0.06, thick * 0.32, 6), pale, s * thick * 0.12, -thick * 0.3, thick * 0.24).rotation.x = PI; }
    for (const l of legs) l.position.y = body;
    // Eight legs in two sets, so that it walks as other things do: every second one together.
    for (const s of [1, -1]) for (let i = 0; i < 4; i++) { const leg = new THREE.Group(), out = 0.55 - i * 0.37; leg.position.set(s * thick * 0.4, 0, long * (0.16 - i * 0.07)); leg.rotation.y = -s * out; const up = add(leg, new THREE.CylinderGeometry(thick * 0.075, thick * 0.055, high * 0.85, 7), hide, s * high * 0.33, high * 0.2, 0); up.rotation.z = -s * 1.05; const down = add(leg, new THREE.CylinderGeometry(thick * 0.055, thick * 0.02, high * 1.12, 7), dark, s * high * 0.83, -body + high * 0.5, 0); down.rotation.z = s * 0.26; legs[(i + (s > 0 ? 0 : 1)) % 2].add(leg); }
    return Object.assign(g, { legs, arms, head, isBeast: true });
  }
  if (f.isLizard) {
    const low = high * 0.5; add(g, new THREE.CapsuleGeometry(thick, long * 0.4, 8, 16), hide, 0, low, 0, 1.15, 1, 0.72).rotation.x = PI / 2; for (let i = 0; i < 7; i++) add(g, new THREE.SphereGeometry(thick * (0.72 - i * 0.09), 12, 10), i % 2 ? hide : dark, Math.sin(i * 0.7) * thick * 0.5, low * (0.95 - i * 0.08), -long * 0.26 - i * long * 0.065, 1, 0.75, 1.3);
    head.position.set(0, low * 1.12, long * 0.34); g.add(head); add(head, new THREE.SphereGeometry(thick * 0.85, 16, 12), hide, 0, 0, 0, 1.05, 0.62, 1.35); for (const s of [1, -1]) add(head, new THREE.SphereGeometry(thick * 0.09, 8, 6), black, s * thick * 0.5, thick * 0.3, thick * 0.6);
    for (const l of legs) l.position.y = low;
    [[1, 1, 0], [-1, -1, 0], [-1, 1, 1], [1, -1, 1]].forEach(([x, z, pair]) => { const leg = new THREE.Group(); leg.position.set(x * thick * 0.8, 0, z * long * 0.19); add(leg, new THREE.CapsuleGeometry(thick * 0.18, thick * 0.9, 4, 8), hide, x * thick * 0.5, 0, 0).rotation.z = PI / 2; add(leg, new THREE.CapsuleGeometry(thick * 0.15, low * 0.6, 4, 8), dark, x * thick * 1.05, -low * 0.5, thick * 0.1); legs[pair].add(leg); });
    return Object.assign(g, { legs, arms, head, isBeast: true });
  }
  if (f.isBird) {
    // Two legs under a round body, a bare neck, and a tail that stands up like a fan.
    const reach = high * 0.42, red = plain("#a8322a", 0.7), y = reach + thick * 0.8;
    for (const s of [1, -1]) { const leg = new THREE.Group(); leg.position.set(s * thick * 0.45, reach, 0); add(leg, new THREE.CylinderGeometry(0.014, 0.012, reach, 6), pale, 0, -reach / 2, 0); add(leg, new THREE.ConeGeometry(0.045, 0.1, 3), pale, 0, -reach + 0.012, 0.03, 1, 1, 0.25).rotation.x = PI / 2; legs[s > 0 ? 0 : 1].add(leg); }
    add(g, new THREE.SphereGeometry(thick, 18, 14), hide, 0, y, 0, 0.86, 0.9, 1.25); for (const s of [1, -1]) add(g, new THREE.SphereGeometry(thick * 0.72, 14, 10), dark, s * thick * 0.6, y + thick * 0.1, -thick * 0.15, 0.4, 0.75, 1.25);
    for (let i = -4; i <= 4; i++) { const p = add(g, new THREE.CylinderGeometry(thick * 0.24, thick * 0.08, thick * 2, 8), i % 2 ? dark : hide, Math.sin(i * 0.27) * thick * 1.15, y + thick * 0.35 + Math.cos(i * 0.27) * thick * 0.95, -thick * 1.12, 1, 1, 0.2); p.rotation.z = -i * 0.27; p.rotation.x = -0.2; }
    add(g, new THREE.CylinderGeometry(thick * 0.17, thick * 0.34, high * 0.4, 10), red, 0, high * 0.82, thick * 1.02).rotation.x = 0.22; head.position.set(0, high, thick * 1.2); g.add(head);
    add(head, new THREE.SphereGeometry(thick * 0.27, 12, 10), plain("#8fa6b8", 0.8)); add(head, new THREE.ConeGeometry(thick * 0.1, thick * 0.4, 6), pale, 0, -thick * 0.03, thick * 0.38).rotation.x = PI / 2; add(head, new THREE.CapsuleGeometry(thick * 0.06, thick * 0.34, 4, 6), red, thick * 0.05, -thick * 0.24, thick * 0.26); for (const s of [1, -1]) add(head, new THREE.SphereGeometry(thick * 0.055, 6, 5), black, s * thick * 0.2, thick * 0.07, thick * 0.14);
    return Object.assign(g, { legs, arms, head, isBeast: true });
  }
  if (f.isMachine) {
    // A flat bed on four jointed legs, with a rail round it and one eye that never shuts.
    const metal = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.5, metalness: 0.45 }), worn = new THREE.MeshStandardMaterial({ color: "#4a4d50", roughness: 0.6, metalness: 0.5 }), deck = high * 0.72, wide = thick * 1.9, half = deck / 2;
    add(g, new THREE.BoxGeometry(wide, thick * 0.7, long * 0.92), metal, 0, deck, 0); add(g, new THREE.BoxGeometry(wide * 0.8, thick * 0.35, long * 0.7), worn, 0, deck - thick * 0.45, 0); for (const s of [1, -1]) { add(g, new THREE.BoxGeometry(0.03, 0.03, long * 0.9), worn, s * wide * 0.48, deck + thick * 0.85, 0); for (const z of [-0.4, 0, 0.4]) add(g, new THREE.BoxGeometry(0.025, thick * 0.6, 0.025), worn, s * wide * 0.48, deck + thick * 0.58, z * long); }
    [[1, 1, 0], [-1, -1, 0], [-1, 1, 1], [1, -1, 1]].forEach(([x, z, pair]) => { const leg = new THREE.Group(); leg.position.set(x * wide * 0.56, deck, z * long * 0.36); add(leg, new THREE.CylinderGeometry(0.075, 0.075, 0.09, 14), worn).rotation.z = PI / 2; const upper = add(leg, new THREE.BoxGeometry(0.075, half * 1.06, 0.1), metal, 0, -half * 0.48, -half * 0.14), lower = add(leg, new THREE.BoxGeometry(0.055, half * 1.08, 0.07), worn, 0, -half * 1.42, -half * 0.12); upper.rotation.x = 0.3; lower.rotation.x = -0.3; add(leg, new THREE.BoxGeometry(0.11, 0.05, 0.16), worn, 0, -deck + 0.03, 0.03); legs[pair].add(leg); });
    head.position.set(0, deck + thick * 0.45, long * 0.54); g.add(head); add(head, new THREE.BoxGeometry(wide * 0.5, thick * 0.6, thick * 0.7), metal); add(head, new THREE.CylinderGeometry(thick * 0.18, thick * 0.18, 0.04, 18), new THREE.MeshStandardMaterial({ color: "#9fe4ff", emissive: "#4fc4ff", emissiveIntensity: 1.5 }), 0, 0, thick * 0.36).rotation.x = PI / 2; add(head, new THREE.CylinderGeometry(0.008, 0.008, 0.26, 5), worn, wide * 0.17, 0.24, -0.04);
    return Object.assign(g, { legs, arms, head, isBeast: true });
  }
  const hips = high - thick, body = add(g, new THREE.CapsuleGeometry(thick, Math.max(0.05, long * 0.72 - thick), 8, 16), hide, 0, hips, 0, isLean ? 0.72 : 0.88, 1, isLean ? 0.84 : 1); body.rotation.x = PI / 2;
  add(g, new THREE.SphereGeometry(thick * 1.08, 16, 12), hide, 0, hips + thick * 0.02, long * 0.25, isLean ? 0.82 : 0.9, 1.05, 1.15);
  add(g, new THREE.SphereGeometry(thick * 0.86, 16, 12), hide, 0, hips + thick * 0.04, -long * 0.25, 0.86, 1, 1.1); add(g, new THREE.CapsuleGeometry(thick * 0.3, long * 0.5, 4, 8), dark, 0, hips + thick * (isLean ? 0.56 : 0.72), 0).rotation.x = PI / 2;
  const reach = hips - thick * 0.35, fat = Math.max(0.03, thick * 0.24);
  // Opposite legs go together.
  [[1, 1, 0], [-1, -1, 0], [-1, 1, 1], [1, -1, 1]].forEach(([x, z, pair]) => { const leg = new THREE.Group(); leg.position.set(x * thick * 0.5, hips - thick * 0.35, z * long * 0.29); add(leg, new THREE.CylinderGeometry(fat * 1.25, fat * 0.72, reach, 8), hide, 0, -reach / 2, 0); add(leg, new THREE.SphereGeometry(fat * 0.95, 8, 6), dark, 0, -reach + fat * 0.45, fat * 0.3, 1, 0.6, 1.3); legs[pair].add(leg); });
  const size = Math.min(thick * 0.86, high * 0.21); head.position.set(0, high * 0.98, long * 0.5); g.add(head);
  add(g, new THREE.CylinderGeometry(size * 0.72, thick * 0.78, long * 0.28, 12), hide, 0, high * 0.9 - thick * 0.25, long * 0.39).rotation.x = 0.95;
  add(head, new THREE.SphereGeometry(size, 16, 12), hide, 0, 0, 0, 0.88, 0.92, 1.08); add(head, new THREE.CylinderGeometry(size * (isLean ? 0.27 : 0.42), size * 0.6, size * (isLean ? 1.7 : f.spots ? 0.8 : 1.35), 12), hide, 0, -size * 0.24, size * (isLean ? 1.25 : f.spots ? 0.9 : 1.15)).rotation.x = PI / 2; add(head, new THREE.SphereGeometry(size * 0.3, 10, 8), black, 0, -size * 0.14, size * (isLean ? 2.1 : f.spots ? 1.32 : 1.84), 1.1, 0.8, 0.6);
  for (const s of [-1, 1]) {
    add(head, new THREE.SphereGeometry(size * 0.13, 8, 6), black, s * size * 0.52, size * 0.22, size * 0.8);
    if (f.ears === "long") { const e = add(head, new THREE.CapsuleGeometry(size * 0.17, size * 1.25, 4, 10), dark, s * size * 0.48, size * 1.35, -size * 0.25, 1, 1, 0.55); e.rotation.z = -s * 0.24; e.rotation.x = -0.18; } else if (f.ears === "point") add(head, new THREE.ConeGeometry(size * 0.38, size * 1.15, 6), dark, s * size * 0.5, size * 1.12, -size * 0.12, 1, 1, 0.55).rotation.z = -s * 0.2; else add(head, new THREE.SphereGeometry(size * 0.32, 10, 8), dark, s * size * 0.86, size * 0.5, -size * 0.1, 1, 0.8, 0.45);
    if (f.tusks) add(head, new THREE.ConeGeometry(size * 0.1, size * 0.6, 6), pale, s * size * 0.45, -size * 0.12, size * 1.5).rotation.set(-0.3, 0, -s * 0.35);
    if (f.horns) { const h = add(head, new THREE.CylinderGeometry(size * 0.07, size * 0.2, f.horns, 8), pale, s * (size * 0.6 + f.horns * 0.42), size * 0.95, 0); h.rotation.z = -s * 1.25; }
  }
  const tail = { bush: [thick * 0.34, long * 0.42], thin: [thick * 0.11, long * 0.4], short: [thick * 0.1, long * 0.13] }[f.tail]; if (tail) add(g, new THREE.CapsuleGeometry(tail[0], tail[1], 4, 8), dark, 0, hips + thick * 0.1 - tail[1] * 0.35, -long * 0.48 - tail[1] * 0.12).rotation.x = 0.5;
  if (f.spots) for (let i = 0; i < 26; i++) { const a = (i * 2.4) % (PI * 1.5) - PI * 0.75, z = ((i * 0.618) % 1 - 0.5) * long * 0.7; add(g, new THREE.SphereGeometry(thick * 0.16, 6, 5), dark, Math.sin(a) * thick * 0.75, hips + Math.cos(a) * thick * 0.87, z, 1, 1, 1.3); }
  return Object.assign(g, { legs, arms, head, isBeast: true });
}

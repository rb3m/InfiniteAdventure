// Trees, thickets, rocks and grass: drawn once, then stood where the world says. Only what is near is drawn.
import * as THREE from "three";
import { random } from "./random.js";
import { boulder, stoneMaterial } from "./stones.js";

const { PI } = Math, NEAR = 75, FAR = 240, GRASS = 26, ROCKS = 6;

/** Paints a small see-through picture to use on flat cards. */
function card(size, draw) {
  const c = document.createElement("canvas"); c.width = c.height = size;
  const g = c.getContext("2d"); draw(g, size, random("card", size));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const LEAVES = () => card(256, (g, s, rng) => {
  for (let i = 0; i < 230; i++) {
    const a = rng() * PI * 2, r = Math.sqrt(rng()) * s * 0.42, x = s / 2 + Math.cos(a) * r, y = s / 2 + Math.sin(a) * r, l = 95 + rng() * 110;
    g.save(); g.translate(x, y); g.rotate(rng() * PI * 2); g.fillStyle = `rgb(${l},${l},${l * 0.92})`; g.strokeStyle = "rgba(38,30,20,.75)"; g.lineWidth = 1.2;
    g.beginPath(); g.ellipse(0, 0, 13, 7, 0, 0, 7); g.fill(); g.stroke(); g.restore();
  }
});
const BLADES = () => card(128, (g, s, rng) => { for (let i = 0; i < 26; i++) { const x = rng.between(20, s - 20), l = 110 + rng() * 120; g.strokeStyle = `rgb(${l},${l},${l * 0.8})`; g.lineWidth = rng.between(1.5, 3.5); g.beginPath(); g.moveTo(x, s); g.quadraticCurveTo(x + rng.between(-8, 8), s * 0.6, x + rng.between(-26, 26), rng.between(8, s * 0.6)); g.stroke(); } });

/** Merges pieces that share a material. */
function merge(parts) {
  const out = new THREE.BufferGeometry(), flat = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const [name, n] of [["position", 3], ["normal", 3], ["uv", 2]]) out.setAttribute(name, new THREE.Float32BufferAttribute(flat.flatMap((g) => [...g.attributes[name].array]), n));
  return out;
}
function limb(from, to, r0, r1, sides = 6) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), g = new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), sides, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()));
  const m = a.add(b).multiplyScalar(0.5);
  return g.translate(m.x, m.y, m.z);
}
/** Leaf cards round a centre, each lit as if it were part of one soft ball. */
function crown(rng, centres, n, size) {
  const cards = [];
  for (let i = 0; i < n; i++) {
    const [cx, cy, cz, r] = centres[i % centres.length], v = new THREE.Vector3(rng() - 0.5, rng() - 0.4, rng() - 0.5).normalize().multiplyScalar(r * rng.between(0.35, 1)), g = new THREE.PlaneGeometry(size, size);
    g.rotateX(rng() * PI).rotateY(rng() * PI).translate(cx + v.x, cy + v.y, cz + v.z);
    const normal = v.clone().setY(v.y + r * 0.5).normalize();
    for (let k = 0; k < 4; k++) g.attributes.normal.setXYZ(k, normal.x, normal.y, normal.z);
    cards.push(g);
  }
  return merge(cards);
}

/** Each tree is 1 unit of size to about 8 m. */
function tree(rng, cards) {
  const lean = rng.between(-0.3, 0.3), top = [lean, 5.2, rng.between(-0.3, 0.3)], wood = [limb([0, -0.2, 0], [lean * 0.4, 2.6, 0], 0.26, 0.17, 8), limb([lean * 0.4, 2.6, 0], top, 0.17, 0.07)], centres = [[top[0], 6, top[2], 1.7]];
  for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2 + rng() * 0.8, r = rng.between(1.3, 2.2), y = rng.between(3.4, 5.4), end = [Math.cos(a) * r, y, Math.sin(a) * r]; wood.push(limb([lean * 0.4, rng.between(2, 3.3), 0], end, 0.1, 0.03, 5)); centres.push([...end, rng.between(1, 1.5)]); }
  return { wood: merge(wood), leaves: crown(rng, centres, cards, cards > 20 ? 1.9 : 3.3) };
}

export class Nature {
  constructor(scene, materials, look) {
    this.look = look;
    const bark = materials.surface("timber", 0.75, 0.5).clone(); bark.vertexColors = false; bark.color.set("#8d8068");
    const leafy = (map) => new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 });
    const leaves = leafy(LEAVES()), blades = leafy(BLADES()), rng = random("trees");
    this.pools = {};
    const pool = (name, geometry, material, most, casts = true) => { const m = new THREE.InstancedMesh(geometry, material, most); m.frustumCulled = false; m.castShadow = casts; m.receiveShadow = true; m.count = 0; scene.add(m); this.pools[name] = m; };
    for (let k = 0; k < 3; k++) {
      const near = tree(rng, 42), far = tree(rng, 9);
      pool(`wood${k}`, near.wood, bark, 260); pool(`leaf${k}`, near.leaves, leaves, 260); pool(`farwood${k}`, far.wood, bark, 1400, false); pool(`farleaf${k}`, far.leaves, leaves, 1400, false);
    }
    // Some lands have trees of their own: tall ones in tiers, and thick green columns with arms.
    const own = random("pines"), spire = (cards) => { const wood = [limb([0, -0.2, 0], [0, 8.6, 0], 0.24, 0.05, 8)], centres = []; for (let i = 0; i < 7; i++) { const y = 2.3 + i * 0.95, r = 1.75 - i * 0.22; for (let k = 0; k < 4; k++) { const a = (k / 4) * PI * 2 + i * 0.7; centres.push([Math.cos(a) * r * 0.55, y, Math.sin(a) * r * 0.55, r * 0.6]); } } return { wood: merge(wood), leaves: crown(own, centres, cards, cards > 40 ? 1.25 : 2.3) }; };
    const pine = spire(84), farPine = spire(22); pool("pinewood", pine.wood, bark, 260); pool("pineleaf", pine.leaves, leaves, 260); pool("farpinewood", farPine.wood, bark, 1400, false); pool("farpineleaf", farPine.leaves, leaves, 1400, false);
    const arm = (points, r) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), 10, r, 9), dome = (x, y, z, r) => new THREE.SphereGeometry(r, 9, 6).translate(x, y, z);
    pool("cactus", merge([arm([[0, -0.2, 0], [0, 1.6, 0], [0, 3.4, 0]], 0.27), dome(0, 3.4, 0, 0.27), arm([[0, 1.5, 0], [0.75, 1.55, 0], [0.85, 2, 0], [0.85, 2.7, 0]], 0.17), dome(0.85, 2.7, 0, 0.17), arm([[0, 1.1, 0], [-0.65, 1.15, 0.1], [-0.75, 1.5, 0.1], [-0.75, 2.05, 0.1]], 0.16), dome(-0.75, 2.05, 0.1, 0.16)]), new THREE.MeshStandardMaterial({ roughness: 0.9 }), 700);
    // A tall bare trunk with a head of long leaves, and a low rosette of thick ones.
    const plain = new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), frond = (a, k, long) => { const c = Math.cos(a), s = Math.sin(a); return arm([[0, 0, 0], [c * long * 0.4, k, s * long * 0.4], [c * long * 0.8, k * 0.5, s * long * 0.8], [c * long, k * 0.5 - 0.9, s * long]], 0.13).scale(1, 0.6, 1).translate(0.35, 5.7, 0); };
    pool("palmwood", limb([0, -0.2, 0], [0.35, 5.8, 0], 0.2, 0.12, 9), bark, 700); pool("palmleaf", merge(Array.from({ length: 11 }, (_, i) => frond(i * 0.571 * 2, 0.5 + (i % 3) * 0.35, 2 + (i % 2) * 0.4))), plain, 700);
    pool("agave", merge(Array.from({ length: 17 }, (_, i) => { const up = 0.35 + (i / 17) * 1.05, g = new THREE.ConeGeometry(0.1, 1.05, 5).translate(0, 0.52, 0).scale(1, 1, 0.45); return g.rotateX(PI / 2 - up).rotateY(i * 2.4); })), plain, 900);
    // Under a roof: pillars that hold it up, mushrooms as high as a house, and cargo where others have rocks.
    pool("column", merge([new THREE.CylinderGeometry(0.42, 0.42, 1, 12, 1, true).translate(0, 0.5, 0), new THREE.CylinderGeometry(0.62, 0.7, 0.05, 12).translate(0, 0.025, 0), new THREE.CylinderGeometry(0.7, 0.62, 0.05, 12).translate(0, 0.975, 0)]), new THREE.MeshStandardMaterial({ roughness: 0.6 }), 700);
    pool("stalk", merge([limb([0, -0.2, 0], [0.12, 2, 0], 0.34, 0.24, 10), limb([0.12, 2, 0], [0.05, 4.2, 0], 0.24, 0.3, 10)]), new THREE.MeshStandardMaterial({ roughness: 0.9, color: "#cfc4ae" }), 700);
    pool("cap", merge([new THREE.SphereGeometry(1.7, 18, 8, 0, PI * 2, 0, PI / 2).scale(1, 0.62, 1).translate(0.05, 4.1, 0), new THREE.CylinderGeometry(1.7, 0.3, 0.28, 18, 1, true).translate(0.05, 3.97, 0)]), plain, 700);
    pool("crate", merge([new THREE.BoxGeometry(1.5, 1, 1.1).translate(0, 0.5, 0), ...[-0.55, 0.55].map((dx) => new THREE.BoxGeometry(0.1, 1.06, 1.16).translate(dx, 0.51, 0))]), new THREE.MeshStandardMaterial({ roughness: 0.75 }), 400);
    pool("bush", crown(rng, [[0, 0.5, 0, 0.8], [0.5, 0.4, 0.3, 0.6], [-0.5, 0.4, -0.2, 0.6]], 16, 1), leaves, 900);
    const stones = random("stones"), stone = stoneMaterial(stones);
    for (let k = 0; k < ROCKS; k++) pool(`rock${k}`, boulder(stones), stone, 400);
    const tuft = merge([0, 1, 2].map((i) => { const g = new THREE.PlaneGeometry(0.8, 0.5); g.translate(0, 0.23, 0).rotateY((i * PI) / 3); for (let k = 0; k < 4; k++) g.attributes.normal.setXYZ(k, 0, 1, 0); return g; }));
    pool("grass", tuft, blades, 2600, false);
    this.at = null;
  }

  /** Stands everything near a point. `isOpen` says whether grass may grow somewhere. */
  update(x, z, hexes, isOpen, height, force = false) {
    if (!force && this.at && Math.hypot(x - this.at[0], z - this.at[1]) < 9) return;
    this.at = [x, z];
    const n = Object.fromEntries(Object.keys(this.pools).map((k) => [k, 0])), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), colour = new THREE.Color();
    const put = (name, px, pz, y, turn, sx, sy, hex, shade) => { const p = this.pools[name]; if (n[name] >= p.instanceMatrix.count) return; m.compose(new THREE.Vector3(px, y + height(px, pz), pz), q.setFromAxisAngle(up, turn), new THREE.Vector3(sx, sy, sx)); p.setMatrixAt(n[name], m); if (hex) p.setColorAt(n[name], colour.set(hex).multiplyScalar(shade)); n[name]++; };
    for (const h of hexes) for (const [kind, px, pz, r] of h.scatter) {
      const gap = Math.hypot(px - x, pz - z);
      if (gap > (kind === 0 ? FAR : 130)) continue;
      const v = Math.abs(Math.sin(px * 12.9898 + pz * 78.233) * 43758.5453) % 1, turn = v * 40, leaf = this.look.leaves[h.kind];
      const plant = this.look.plants?.[h.kind];
      if (kind === 0 && plant === "cactus") { put("cactus", px, pz, 0, turn, 0.85 + r * 0.5, 0.7 + v * 0.7, leaf, 0.75 + ((v * 17) % 1) * 0.35); continue; }
      if (kind === 0 && plant === "palm") { const size = 0.8 + v * 0.45; put("palmwood", px, pz, 0, turn, size, size); put("palmleaf", px, pz, 0, turn, size, size, leaf, 0.85 + ((v * 17) % 1) * 0.35); continue; }
      if (kind === 0 && plant === "column") { put("column", px, pz, 0, turn, 1, this.ceiling ?? 8, leaf, 1); continue; }
      if (kind === 0 && plant === "fungus") { const size = 0.7 + v * 0.75; put("stalk", px, pz, 0, turn, size, size); put("cap", px, pz, 0, turn, size, size, leaf, 0.9 + ((v * 17) % 1) * 0.5); continue; }
      if (kind === 2 && this.look.stones === "crate") { put("crate", px, pz, 0, turn, r * 0.8, r * (0.7 + ((v * 7) % 1) * 0.5), leaf, 0.8 + ((v * 11) % 1) * 0.6); continue; }
      if (kind === 0 && plant === "agave") { put("agave", px, pz, 0, turn, 1 + r * 0.6, 1 + v * 0.7, leaf, 0.9 + ((v * 17) % 1) * 0.4); continue; }
      if (kind === 0) { const k = Math.floor(v * 3), size = 0.85 + r * 0.6 + ((v * 7) % 1) * 0.5, tall = size * (0.9 + ((v * 13) % 1) * 0.35), pre = gap < NEAR ? "" : "far"; const [wood, crowned] = plant === "pine" ? ["pinewood", "pineleaf"] : [`wood${k}`, `leaf${k}`]; put(`${pre}${wood}`, px, pz, 0, turn, size, tall); put(`${pre}${crowned}`, px, pz, 0, turn, size, tall, leaf, 1.5 + ((v * 17) % 1) * 0.9); }
      if (kind === 1) put("bush", px, pz, 0, turn, r * 1.15, r * (0.9 + v * 0.7), leaf, 1.3 + v * 0.8);
      if (kind === 2) put(`rock${Math.floor(v * ROCKS)}`, px, pz, r * 0.06, turn, r, r * (0.8 + ((v * 7) % 1) * 0.5), "#ffffff", 1.25 + ((v * 11) % 1) * 0.45);
    }
    const step = 1.15, x0 = Math.round(x / step), z0 = Math.round(z / step), reach = Math.ceil(GRASS / step);
    for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) {
      const v = Math.abs(Math.sin((x0 + i) * 127.1 + (z0 + j) * 311.7) * 43758.5453) % 1, px = (x0 + i + ((v * 5) % 1)) * step, pz = (z0 + j + ((v * 11) % 1)) * step;
      if (Math.hypot(px - x, pz - z) > GRASS) continue;
      const kind = isOpen(px, pz);
      if (kind && !(kind === "town" && v > 0.35)) put("grass", px, pz, 0, v * 9, 0.7 + v * 0.8, 0.6 + ((v * 3) % 1) * 0.8, this.look.leaves[kind], 1.5 + ((v * 19) % 1));
    }
    for (const [name, p] of Object.entries(this.pools)) { p.count = n[name]; p.instanceMatrix.needsUpdate = true; if (p.instanceColor) p.instanceColor.needsUpdate = true; }
  }

  set visible(is) { for (const p of Object.values(this.pools)) p.visible = is; }
}

// Trees, thickets, rocks and grass: drawn once, then stood where the world says. Only what is near is drawn.
import * as THREE from "three";
import { random } from "./random.js";

const { PI } = Math, NEAR = 75, FAR = 240, GRASS = 26;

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
    const stone = materials.surface("ashlar", 0.75, 0.5).clone(); stone.vertexColors = false; stone.flatShading = true; stone.color.set("#b9b9a6");
    const leafy = (map) => new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 });
    const leaves = leafy(LEAVES()), blades = leafy(BLADES()), rng = random("trees");
    this.pools = {};
    const pool = (name, geometry, material, most, casts = true) => { const m = new THREE.InstancedMesh(geometry, material, most); m.frustumCulled = false; m.castShadow = casts; m.receiveShadow = true; m.count = 0; scene.add(m); this.pools[name] = m; };
    for (let k = 0; k < 3; k++) {
      const near = tree(rng, 42), far = tree(rng, 9);
      pool(`wood${k}`, near.wood, bark, 260); pool(`leaf${k}`, near.leaves, leaves, 260); pool(`farwood${k}`, far.wood, bark, 1400, false); pool(`farleaf${k}`, far.leaves, leaves, 1400, false);
    }
    pool("bush", crown(rng, [[0, 0.5, 0, 0.8], [0.5, 0.4, 0.3, 0.6], [-0.5, 0.4, -0.2, 0.6]], 16, 1), leaves, 900);
    const rock = new THREE.IcosahedronGeometry(1, 1), at = rock.attributes.position;
    for (let i = 0; i < at.count; i++) { const k = 0.8 + (Math.abs(Math.sin(at.getX(i) * 9.1 + at.getY(i) * 5.3 + at.getZ(i) * 7.7)) * 0.35); at.setXYZ(i, at.getX(i) * k, at.getY(i) * k * 0.7, at.getZ(i) * k); }
    rock.computeVertexNormals(); pool("rock", rock, stone, 900);
    const tuft = merge([0, 1, 2].map((i) => { const g = new THREE.PlaneGeometry(0.8, 0.5); g.translate(0, 0.23, 0).rotateY((i * PI) / 3); for (let k = 0; k < 4; k++) g.attributes.normal.setXYZ(k, 0, 1, 0); return g; }));
    pool("grass", tuft, blades, 2600, false);
    this.at = null;
  }

  /** Stands everything near a point. `isOpen` says whether grass may grow somewhere. */
  update(x, z, hexes, isOpen, force = false) {
    if (!force && this.at && Math.hypot(x - this.at[0], z - this.at[1]) < 9) return;
    this.at = [x, z];
    const n = Object.fromEntries(Object.keys(this.pools).map((k) => [k, 0])), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), colour = new THREE.Color();
    const put = (name, px, pz, y, turn, sx, sy, hex, shade) => { const p = this.pools[name]; if (n[name] >= p.instanceMatrix.count) return; m.compose(new THREE.Vector3(px, y, pz), q.setFromAxisAngle(up, turn), new THREE.Vector3(sx, sy, sx)); p.setMatrixAt(n[name], m); if (hex) p.setColorAt(n[name], colour.set(hex).multiplyScalar(shade)); n[name]++; };
    for (const h of hexes) for (const [kind, px, pz, r] of h.scatter) {
      const gap = Math.hypot(px - x, pz - z);
      if (gap > (kind === 0 ? FAR : 130)) continue;
      const v = Math.abs(Math.sin(px * 12.9898 + pz * 78.233) * 43758.5453) % 1, turn = v * 40, leaf = this.look.leaves[h.kind];
      if (kind === 0) { const k = Math.floor(v * 3), size = 0.85 + r * 0.6 + ((v * 7) % 1) * 0.5, tall = size * (0.9 + ((v * 13) % 1) * 0.35), pre = gap < NEAR ? "" : "far"; put(`${pre}wood${k}`, px, pz, 0, turn, size, tall); put(`${pre}leaf${k}`, px, pz, 0, turn, size, tall, leaf, 1.5 + ((v * 17) % 1) * 0.9); }
      if (kind === 1) put("bush", px, pz, 0, turn, r * 1.15, r * (0.9 + v * 0.7), leaf, 1.3 + v * 0.8);
      if (kind === 2) put("rock", px, pz, r * 0.15, turn, r, r * (0.7 + v * 0.6), "#ffffff", 0.9 + v * 0.5);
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

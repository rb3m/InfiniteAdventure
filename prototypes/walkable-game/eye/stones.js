// Rocks: a lump with pieces broken off it, so that it has flat faces and hard edges, as stone does.
import * as THREE from "three";

const MOSS = new THREE.Color("#74924a"), BARE = new THREE.Color("#ffffff");

/** One rock about 1 m in radius, sitting a little way into the ground. `tall` stretches it into a standing stone. */
export function boulder(rng, { cuts = 11, tall = 1, moss = 0.6 } = {}) {
  const g = new THREE.IcosahedronGeometry(1, 5).toNonIndexed(), at = g.attributes.position, v = new THREE.Vector3();
  const planes = Array.from({ length: cuts }, () => ({ n: new THREE.Vector3(rng() - 0.5, (rng() - 0.45) * 0.9, rng() - 0.5).normalize(), d: rng.between(0.52, 0.84) }));
  const stretch = [rng.between(0.85, 1.2), rng.between(0.62, 0.85) * tall, rng.between(0.75, 1)];
  for (let i = 0; i < at.count; i++) {
    v.fromBufferAttribute(at, i);
    // Whatever sticks out past a break is taken back to it.
    for (const { n, d } of planes) { const over = v.dot(n) - d; if (over > 0) v.addScaledVector(n, -over); }
    const rough = Math.sin(v.x * 23 + v.y * 17) * Math.sin(v.z * 19 - v.y * 11) * 0.008;
    at.setXYZ(i, (v.x + rough) * stretch[0], (v.y + rough) * stretch[1], (v.z + rough) * stretch[2]);
  }
  g.computeVertexNormals();
  const normal = g.attributes.normal, uv = new Float32Array(at.count * 2), colour = new Float32Array(at.count * 3), c = new THREE.Color();
  for (let i = 0; i < at.count; i += 3) {
    const n = [0, 1, 2].map((k) => Math.abs(normal.getComponent(i, k))), [a, b] = [[2, 1], [0, 2], [0, 1]][n.indexOf(Math.max(...n))];
    for (let k = i; k < i + 3; k++) {
      uv[k * 2] = at.getComponent(k, a) * 0.6; uv[k * 2 + 1] = at.getComponent(k, b) * 0.6;
      // Moss keeps to faces that look up, in patches.
      const patch = 0.5 + 0.5 * Math.sin(at.getX(k) * 5.1 + 1) * Math.sin(at.getZ(k) * 4.3), green = Math.max(0, normal.getY(i) - 0.3) * 2.4 * patch * moss;
      const damp = 0.62 + 0.38 * Math.min(1, Math.max(0, at.getY(k) + 0.35) * 2.2);
      c.copy(BARE).lerp(MOSS, Math.min(0.85, green)).multiplyScalar(damp).toArray(colour, k * 3);
    }
  }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); g.setAttribute("color", new THREE.BufferAttribute(colour, 3));
  return g;
}

/** Grey stone: grain, pale specks and a few cracks. */
export function stoneMaterial(rng) {
  const c = document.createElement("canvas"); c.width = c.height = 512;
  const g = c.getContext("2d"); g.fillStyle = "#8d8c84"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) { const x = rng() * 512, y = rng() * 512, r = rng.between(15, 90), w = g.createRadialGradient(x, y, 0, x, y, r), shade = rng() < 0.5 ? "60,58,54" : "176,174,162"; w.addColorStop(0, `rgba(${shade},.16)`); w.addColorStop(1, `rgba(${shade},0)`); g.fillStyle = w; g.fillRect(x - r, y - r, r * 2, r * 2); }
  for (let i = 0; i < 9000; i++) { const l = rng.between(70, 200); g.fillStyle = `rgba(${l},${l},${l * 0.95},.35)`; g.fillRect(rng() * 512, rng() * 512, rng.between(1, 3), rng.between(1, 3)); }
  g.strokeStyle = "rgba(40,38,34,.45)";
  for (let i = 0; i < 9; i++) { let x = rng() * 512, y = rng() * 512; g.lineWidth = rng.between(0.8, 2); g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 7; k++) { x += rng.between(-34, 34); y += rng.between(-8, 34); g.lineTo(x, y); } g.stroke(); }
  const map = new THREE.CanvasTexture(c); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({ map, bumpMap: map, bumpScale: 1.2, roughness: 0.96, vertexColors: true });
}

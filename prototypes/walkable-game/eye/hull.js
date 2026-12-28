// What a built place under a roof is made of: deck plates underfoot, and panels with ribs and a painted line for its walls.
import * as THREE from "three";
import { random } from "./random.js";

function picture(w, h, draw) { const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), random("hull", w, h)); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
const grey = (v, a = 1) => `rgba(${v},${v},${v},${a})`;

/** Plates a stride wide, bolted at the corners and worn pale down the middle. `light` is how bright they are. */
export const plates = (light) => ({ map: picture(512, 512, (g, rng) => {
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const v = light + rng.between(-5, 5), x = i * 256, y = j * 256; g.fillStyle = grey(v); g.fillRect(x, y, 256, 256);
    // A tread of short slanting bars, alternately one way and the other.
    for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) { g.save(); g.translate(x + 16 + a * 32, y + 16 + b * 32); g.rotate((a + b) % 2 ? 0.8 : -0.8); g.fillStyle = grey(v + 9); g.fillRect(-9, -2, 18, 4); g.fillStyle = grey(v - 12); g.fillRect(-9, 2, 18, 1.5); g.restore(); }
    g.strokeStyle = grey(Math.max(0, v - 32)); g.lineWidth = 5; g.strokeRect(x + 1, y + 1, 254, 254);
    for (const [a, b] of [[16, 16], [240, 16], [16, 240], [240, 240]]) { g.fillStyle = grey(v + 16); g.beginPath(); g.arc(x + a, y + b, 5, 0, 7); g.fill(); }
  }
  for (let i = 0; i < 60; i++) { g.strokeStyle = grey(light + 24, 0.18); g.lineWidth = rng.between(0.6, 2); const x = rng() * 512, y = rng() * 512; g.beginPath(); g.moveTo(x, y); g.lineTo(x + rng.between(-60, 60), y + rng.between(-60, 60)); g.stroke(); }
}) });

/** One bay of wall from floor to roof, four metres wide: a kick plate, two panels, a painted line, a vent and a run of pipe. */
export function panels(tint, line) {
  const map = picture(512, 1024, (g, rng) => {
    g.fillStyle = grey(205); g.fillRect(0, 0, 512, 1024);
    const y = (metres) => 1024 - metres * 128, box = (x, from, w, to, v) => { g.fillStyle = grey(v); g.fillRect(x, y(to), w, (to - from) * 128); g.strokeStyle = grey(v - 70); g.lineWidth = 4; g.strokeRect(x, y(to), w, (to - from) * 128); g.strokeStyle = grey(Math.min(255, v + 26)); g.lineWidth = 2; g.strokeRect(x + 4, y(to) + 4, w - 8, (to - from) * 128 - 8); };
    box(0, 0, 512, 0.45, 118); box(0, 0.45, 256, 3, 208); box(256, 0.45, 256, 3, 198); box(0, 3, 512, 5.4, 188); box(0, 5.4, 512, 8, 160);
    g.fillStyle = line; g.fillRect(0, y(1.36), 512, 26);
    for (let i = 0; i < 6; i++) { g.fillStyle = grey(92); g.fillRect(316, y(2.6) + i * 14, 120, 7); }
    g.fillStyle = grey(136); g.fillRect(0, y(3.5), 512, 22); g.fillStyle = grey(228); g.fillRect(0, y(3.5) + 4, 512, 4); g.fillStyle = grey(120); g.fillRect(0, y(3.85), 512, 12);
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(70,52,36,${rng.between(0.03, 0.12)})`; const x = rng() * 512, from = rng() * 900; g.fillRect(x, from, rng.between(2, 9), rng.between(40, 200)); }
  });
  return new THREE.MeshStandardMaterial({ map, color: new THREE.Color(tint).multiplyScalar(1.5), roughness: 0.7, metalness: 0.1, side: THREE.DoubleSide });
}

/** Sand or snow that the wind has combed: long low ripples, and nothing growing in it. */
export const drifts = (light) => ({ map: picture(512, 512, (g, rng) => {
  g.fillStyle = grey(light); g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 16; i++) { const y = i * 32 + 8, bend = (x) => y + Math.sin((x / 512) * Math.PI * 2 + i) * 7 + Math.sin((x / 512) * Math.PI * 4 + i * 2) * 3; for (const [off, v, w] of [[0, light + 7, 7], [9, light - 8, 6]]) { g.strokeStyle = grey(v, 0.55); g.lineWidth = w; g.beginPath(); for (let x = -8; x <= 520; x += 8) g.lineTo(x, bend(x) + off); g.stroke(); } }
  for (let i = 0; i < 5000; i++) { g.fillStyle = grey(light + rng.between(-14, 14), 0.5); g.fillRect(rng() * 512, rng() * 512, 1.6, 1.6); }
}) });

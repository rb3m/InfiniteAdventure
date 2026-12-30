// People: a body from simple shapes in cloth, and a face inked and washed on by code from the same record
// that the portrait is painted from.
import * as THREE from "three";
import { beast } from "./beasts.js";
import { clamp, random } from "./random.js";

const { PI } = Math, GIRTH = { thin: 0.86, sturdy: 0.98, stout: 1.12 }, TALL = { man: 1.74, woman: 1.64 }, PACE = 1.35, HURRY = 3.4, KEEPS_UP = 9, FLIGHT = 0.75;
const lathe = (points, n = 18) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), n);

/** The colour a garment is described in, or something plain. */
const colourOf = (words, cloth, or) => { const found = Object.keys(cloth).filter((c) => new RegExp(`\\b${c}\\b`).test(words)).sort((a, b) => b.length - a.length)[0]; return found ? cloth[found] : or; };

function face(f, key) {
  const c = document.createElement("canvas"); c.width = c.height = 512;
  const g = c.getContext("2d"), rng = random(key, "face"), ink = "#2e2118", wash = (x, y, r, colour, a) => { const w = g.createRadialGradient(x, y, 0, x, y, r); w.addColorStop(0, colour); w.addColorStop(1, `${colour}00`); g.globalAlpha = a; g.fillStyle = w; g.fillRect(x - r, y - r, r * 2, r * 2); g.globalAlpha = 1; };
  const line = (width, points, colour = ink) => { g.strokeStyle = colour; g.lineWidth = width; g.lineCap = "round"; g.beginPath(); g.moveTo(...points[0]); points.length === 3 ? g.quadraticCurveTo(...points[1], ...points[2]) : g.lineTo(...points[1]); g.stroke(); };
  g.fillStyle = f.skin; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 40; i++) wash(rng() * 512, rng() * 512, rng.between(30, 90), rng() < 0.5 ? "#7a3f22" : "#fff2dc", 0.08);
  for (const s of [-1, 1]) wash(256 + s * 82, 300, 62, "#b8402c", f.build === "stout" ? 0.42 : 0.26);
  const brow = f.age === "old" ? "#8f8b82" : f.hair, tired = f.age === "old" ? 1 : f.age === "middle" ? 0.5 : 0;
  for (const s of [-1, 1]) {
    const x = 256 + s * 56, y = 236;
    wash(x, y + 4, 40, "#3a2014", 0.32);
    g.fillStyle = f.isStrange ? "#eafff6" : "#f3ead8"; g.beginPath(); g.ellipse(x, y, 23, 12, s * 0.06, 0, 7); g.fill(); g.fillStyle = rng.pick(["#4a3420", "#3f5260", "#4c5a36"]); g.beginPath(); g.arc(x, y - 1, 10.5, 0, 7); g.fill(); g.fillStyle = "#120c08"; g.beginPath(); g.arc(x, y - 1, 5.5, 0, 7); g.fill(); g.fillStyle = "#fff"; g.beginPath(); g.arc(x + 4, y - 5, 2.6, 0, 7); g.fill();
    line(6, [[x - 26, y + 1], [x, y - 20], [x + 26, y + 1]]); line(2.5, [[x - 20, y + 11], [x, y + 18], [x + 20, y + 10]]);
    line(11, [[x - 30, y - 30 + s * 5], [x, y - 45], [x + 30, y - 30 - s * 5]], brow);
    if (tired) { line(2, [[x - 22, y + 24], [x, y + 33], [x + 20, y + 23]]); for (let i = 0; i < 3; i++) line(2, [[x + s * 32, y - 4 + i * 8], [x + s * 50, y - 12 + i * 15]], `rgba(46,33,24,${0.6 * tired})`); }
    line(2.5, [[256 + s * 40, 296], [256 + s * 58, 326], [256 + s * 48, 352]], `rgba(46,33,24,${0.25 + 0.5 * tired})`);
  }
  if (tired) for (let i = 0; i < 2 + tired; i++) line(2, [[186, 168 - i * 17], [256, 158 - i * 17], [326, 168 - i * 17]], `rgba(46,33,24,${0.45 * tired})`);
  const smile = rng.between(-7, 9);
  if (!f.kin?.muzzle) { wash(256, 362, 40, "#8a2c20", 0.4); line(5, [[222, 358], [256, 362 + smile], [290, 357]]); line(2, [[240, 376], [256, 380], [272, 376]]); }
  if (f.mark === "freckles") for (let i = 0; i < 90; i++) { g.fillStyle = "rgba(110,54,28,.7)"; g.beginPath(); g.arc(256 + (rng() - 0.5) * 210, 285 + (rng() - 0.5) * 76, rng.between(1.5, 3.6), 0, 7); g.fill(); }
  if (f.mark === "scar") { line(8, [[304, 176], [318, 214], [312, 262]], "#d89a86"); line(2.5, [[304, 176], [318, 214], [312, 262]], "#7a2c20"); }
  if (f.mark === "mole") { g.fillStyle = "#2a1710"; g.beginPath(); g.arc(186, 318, 7, 0, 7); g.fill(); }
  if (f.beard) for (let i = 0; i < (f.beard === "full" ? 900 : 240); i++) { const a = f.beard === "full" ? rng.between(0.05, PI - 0.05) : 0, x = f.beard === "full" ? 256 + Math.cos(a) * rng.between(60, 155) : 256 + rng.between(-52, 52), y = f.beard === "full" ? 318 + Math.sin(a) * rng.between(30, 180) : 342 - Math.abs(x - 256) * -0.12; line(rng.between(2, 4.5), [[x, y], [x + rng.between(-6, 6), y + rng.between(8, 20)]], rng() < 0.3 ? ink : f.hair); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** A curve thick at its root and narrow at its tip. */
function taper(points, thick, widths) {
  const path = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), n = 12, sides = 8;
  const tube = new THREE.TubeGeometry(path, n, thick, sides), at = tube.attributes.position;
  for (let i = 0; i <= n; i++) {
    const t = i / n, c = path.getPointAt(t), along = t * (widths.length - 1), j = Math.min(widths.length - 2, Math.floor(along)), w = THREE.MathUtils.lerp(widths[j], widths[j + 1], along - j);
    for (let k = i * (sides + 1); k < (i + 1) * (sides + 1); k++) at.setXYZ(k, c.x + (at.getX(k) - c.x) * w, c.y + (at.getY(k) - c.y) * w, c.z + (at.getZ(k) - c.z) * w);
  }
  tube.computeVertexNormals();
  return tube;
}

/** Under a brim the same ears sit lower. A scarf or a hood has slits for them, or nobody could tell who is inside it. */
function earsOn(head, kind, shape, hat, skin, inside, add) {
  const out = hat === "hood" ? 0.042 : hat === "scarf" ? 0.028 : 0;
  for (const s of [-1, 1]) {
    if (kind === "round") {
      const x = s * (out ? 0.1 + out : 0.098) * shape, y = out ? 0.09 : hat ? -0.023 : 0.098, z = hat && !out ? 0.011 : -0.019;
      add(head, new THREE.SphereGeometry(0.045, 14, 10), skin, x, y, z, 0.9, 1, 0.52);
      add(head, new THREE.SphereGeometry(0.032, 12, 8), inside, x, y, z + 0.016, 0.87, 0.95, 0.35);
      continue;
    }
    const isLong = kind === "long", root = s * (0.105 + out) * shape, x = s * ((isLong ? 0.22 : 0.178) + out) * shape;
    const y = hat ? -0.015 : isLong ? 0.037 : 0.078, z = hat ? -0.054 : isLong ? -0.03 : -0.085;
    add(head, taper([[root, -0.025, 0], [root + s * 0.021, hat ? -0.03 : 0.017, -0.006], [x, y, z]], isLong ? 0.032 : 0.027, [0.84, 1, 0.04]), skin);
    add(head, taper([[root + s * 0.01, -0.016, 0.023], [root + s * 0.024, hat ? -0.026 : 0.017, 0.018], [x - s * 0.012, y * 0.9, z + 0.014]], 0.014, [0.48, 1, 0.04]), inside);
  }
}

/** Makes one person, feet at the origin, facing +z. */
export function build(f, key, cloth, materials) {
  const g = new THREE.Group(), kin = f.kin, broad = kin?.broad ?? 1, w = GIRTH[f.build] * broad, isWoman = f.sex === "woman", tile = materials.tile("cloth", 0.25, 0), shades = {};
  const fabric = (hex) => shades[hex] ??= new THREE.MeshStandardMaterial({ color: new THREE.Color(hex).multiplyScalar(1.15), normalMap: tile.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), roughness: 0.95, side: THREE.DoubleSide });
  const plain = (hex, rough = 0.8) => shades[`p${hex}`] ??= new THREE.MeshStandardMaterial({ color: hex, roughness: rough });
  const add = (to, geometry, m, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) => { const o = new THREE.Mesh(geometry, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
  const [outer, second = ""] = f.wears, isApron = (s) => /apron/.test(s), apron = f.wears.find(isApron), body = isApron(outer) ? colourOf(second, cloth, "#8a7f6c") : f.coat, lower = /vest|waistcoat|bodice|jerkin/.test(outer) ? colourOf(second, cloth, "#d8caa6") : body;
  const isLong = isWoman || /smock|cloak|robe|habit/.test(outer), coat = fabric(body), sleeve = fabric(lower), skin = plain(f.skin), boots = plain("#33271e"), legs = [];
  // Legs, or a skirt with boots showing under it.
  for (const s of [-1, 1]) { const leg = new THREE.Group(); leg.position.set(s * 0.105 * w, 0.84, 0); add(leg, new THREE.CapsuleGeometry(0.075 * w, 0.62, 4, 10), isLong ? boots : fabric("#4b4236"), 0, -0.42, 0); add(leg, new THREE.CapsuleGeometry(0.058, 0.13, 4, 8), boots, 0, kin ? -0.782 : -0.79, 0.055, broad, 1, 1).rotation.x = PI / 2; g.add(leg); legs.push(leg); }
  if (isLong) add(g, lathe([[0.36 * w, 0.13], [0.33 * w, 0.3], [0.25 * w, 0.7], [0.19 * w, 0.98]]), coat, 0, 0, 0, 1, 1, 0.88);
  const belly = f.build === "stout" ? 0.055 : 0, chest = isWoman ? 0.165 : 0.185;
  add(g, lathe([[(0.225 + belly) * w, isLong ? 0.9 : 0.62], [(0.185 + belly) * w, 0.93], [(0.16 + belly) * w, 1.02], [(chest + belly * 0.3) * w, 1.2], [chest * 0.98 * w, 1.31], [chest * 0.72 * w, 1.4], [0.075, 1.455], [0, 1.46]], 24), coat, 0, 0, 0, 1.12, 1, 0.8);
  // Shoulders, a collar, and buttons or a lacing down the front.
  for (const s of [-1, 1]) add(g, new THREE.SphereGeometry(0.078 * w, 14, 10), sleeve, s * chest * 1.06 * w, 1.335, 0, 1.05, 0.95, 0.95);
  add(g, new THREE.CylinderGeometry(0.07, 0.098, 0.075, 18, 1, true), fabric(isApron(outer) ? body : colourOf(second, cloth, "#e4d8b8")), 0, 1.455, 0.004, 1, 1, 0.9);
  if (!apron) for (let i = 0; i < 4; i++) add(g, new THREE.SphereGeometry(0.012, 8, 6), boots, 0, 1.02 + i * 0.1, (0.128 + belly * 0.75 + (i === 1 || i === 2 ? 0.012 : 0)) * w + 0.012);
  add(g, new THREE.TorusGeometry((0.18 + belly) * w, 0.018, 6, 26), boots, 0, 0.95, 0, 1.12, 0.82, 1).rotation.x = PI / 2;
  if (apron) add(g, new THREE.CylinderGeometry((0.2 + belly) * w, 0.33 * w, 0.78, 16, 1, true, -0.75, 1.5), fabric(colourOf(apron, cloth, "#b9a27a")), 0, 0.86, 0.012, 1.04, 1, 0.92);
  if (/scarf/.test(f.wears.join()) && f.hat !== "scarf") add(g, new THREE.TorusGeometry(0.095, 0.045, 8, 18), fabric(colourOf(f.wears.find((x) => /scarf/.test(x)), cloth, "#7c2a26")), 0, 1.44, 0.01, 1.1, 1, 0.9).rotation.x = PI / 2;
  if (/cloak/.test(outer)) add(g, lathe([[0.4 * w, 0.2], [0.33 * w, 0.8], [0.27 * w, 1.25], [0.13, 1.46]]), coat, 0, 0, -0.045, 1.05, 1, 0.92);
  const arms = [-1, 1].map((s) => { const arm = new THREE.Group(); arm.position.set(s * (chest * 1.1 + 0.012) * w, 1.33, 0);
    const upper = add(arm, new THREE.CapsuleGeometry(0.05 * Math.sqrt(w), 0.2, 4, 12), sleeve, s * 0.018, -0.13, 0), fore = add(arm, new THREE.CapsuleGeometry(0.044 * Math.sqrt(w), 0.2, 4, 12), sleeve, s * 0.03, -0.37, 0.05); upper.rotation.z = s * 0.06; fore.rotation.x = -0.4;
    add(arm, new THREE.CylinderGeometry(0.05, 0.052, 0.035, 12), fabric("#d8caa6"), s * 0.033, -0.475, 0.094, Math.sqrt(broad), 1, Math.sqrt(broad)).rotation.x = -0.4;
    add(arm, new THREE.SphereGeometry(0.043, 12, 10), skin, s * 0.034, -0.53, 0.118, 0.8 * Math.sqrt(broad), 1.25, 0.75 * Math.sqrt(broad)); arm.rotation.z = s * 0.07; g.add(arm); return arm; });
  add(g, new THREE.CylinderGeometry(0.052, 0.062, 0.13, 12), skin, 0, 1.47, 0.005);

  const head = new THREE.Group(); head.position.set(0, 1.62, 0.015); g.add(head);
  const skull = new THREE.SphereGeometry(0.122, 32, 24), at = skull.attributes.position, uv = skull.attributes.uv;
  // The face is laid on from the front; behind the ears it is only skin.
  for (let i = 0; i < at.count; i++) { const x = at.getX(i), y = at.getY(i), z = at.getZ(i); uv.setXY(i, z > 0 ? clamp(0.5 + x * 3.3, 0.03, 0.97) : 0.03, z > 0 ? clamp(0.5 + y * 3.3, 0.03, 0.97) : 0.5); if (y < -0.03 && z > 0) at.setZ(i, z * 1.06); if (y < -0.05) at.setX(i, x * 0.88); }
  skull.computeVertexNormals();
  const shape = f.build === "thin" ? 0.9 : f.build === "stout" ? 1.1 : 1; add(head, skull, new THREE.MeshStandardMaterial({ map: face(f, key), roughness: 0.85 }), 0, 0, 0, shape, 1.18, 1.02);
  // The eyes of what is no ordinary person can be seen in the dark.
  if (f.isStrange) for (const s of [-1, 1]) add(head, new THREE.SphereGeometry(0.0105, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.2, 1.9) }), s * 0.041 * shape, 0.0215, 0.1205, 1, 0.75, 0.5);
  if (!kin?.muzzle) { const nose = f.nose === "round" ? add(head, new THREE.SphereGeometry(0.029, 12, 10), skin, 0, -0.012, 0.13, 1, 0.9, 0.9) : add(head, new THREE.ConeGeometry(0.02, f.nose === "long" ? 0.1 : 0.075, 7), skin, 0, -0.002, 0.128, 1, 1, 1.2); if (f.nose === "broken") nose.rotation.z = 0.28; if (f.nose !== "round") nose.rotation.x = -0.2; }
  if (!kin || (kin.ears === "human" && f.hat !== "hood" && f.hat !== "scarf")) for (const s of [-1, 1]) add(head, new THREE.SphereGeometry(0.03, 10, 8), skin, s * 0.121 * shape, -0.005, -0.005, 0.45, f.mark === "notch" && s > 0 ? 0.75 : 1.1, 0.8);
  const hair = plain(f.hair, 0.95), cap = (t, r = 0.131) => new THREE.SphereGeometry(r, 24, 14, 0, PI * 2, 0, t);
  if (f.cut !== "bald") { const h = add(head, cap(1.72), hair, 0, 0.022, -0.014, shape * 1.02, 1.16, 1.04); h.rotation.x = -0.52; } else for (const s of [-1, 1]) add(head, new THREE.SphereGeometry(0.05, 10, 8), hair, s * 0.105 * shape, 0.0, -0.045, 0.6, 1.2, 1.3);
  if (f.cut === "bun") add(head, new THREE.SphereGeometry(0.062, 14, 10), hair, 0, 0.0, -0.145);
  if (f.cut === "long") add(head, lathe([[0.1, -0.2], [0.135, -0.1], [0.13, 0.06]], 18), hair, 0, 0, -0.03, 1, 1, 0.75).geometry.scale(1, 1, 1);
  if (f.cut === "plait") for (let i = 0; i < 7; i++) add(head, new THREE.SphereGeometry(0.035 - i * 0.002, 8, 6), hair, 0.105 + i * 0.004, -0.09 - i * 0.05, 0.02 + i * 0.014, 1, 1.1, 1);
  if (f.beard === "full") add(head, new THREE.SphereGeometry(0.093, 16, 12), hair, 0, -0.108, 0.034, 1.02 * shape, 0.95, 0.92);
  if (f.beard) for (const s of [-1, 1]) add(head, new THREE.CapsuleGeometry(0.013, 0.045, 3, 8), hair, s * 0.03, -0.05, 0.125).rotation.z = s * 1.2 + PI / 2 * 0;
  const hatWords = f.wears.find((x) => /hat|cap|scarf|hood|bowler|feather|headdress|helm/.test(x)) ?? "", hat = fabric(colourOf(hatWords, cloth, "#5b4a38"));
  if (f.hat === "scarf") { const h = add(head, cap(1.86, 0.139), hat, 0, 0.022, -0.02, shape * 1.03, 1.16, 1.06); h.rotation.x = -0.45; add(head, new THREE.SphereGeometry(0.035, 10, 8), hat, 0, -0.09, -0.12); }
  if (f.hat === "cap") { add(head, new THREE.SphereGeometry(0.15, 20, 10, 0, PI * 2, 0, PI / 2), hat, 0, 0.055, -0.01, shape, 0.62, 1.06); add(head, new THREE.TorusGeometry(0.128, 0.016, 8, 22), hat, 0, 0.058, 0, shape, 1.04, 1).rotation.x = PI / 2; }
  if (f.hat === "brim") { add(head, new THREE.CylinderGeometry(0.25, 0.262, 0.014, 26), hat, 0, 0.078, 0).rotation.x = -0.06; add(head, new THREE.CylinderGeometry(0.1, 0.134, 0.13, 20), hat, 0, 0.145, -0.005); }
  if (f.hat === "hood") { const h = add(head, cap(1.95, 0.15), hat, 0, 0.012, -0.025, shape * 1.05, 1.2, 1.1); h.rotation.x = -0.35; add(head, new THREE.ConeGeometry(0.07, 0.2, 10), hat, 0, 0.1, -0.16).rotation.x = -2; add(head, new THREE.CylinderGeometry(0.11, 0.2, 0.13, 18, 1, true), hat, 0, -0.18, -0.02); }
  if (f.hat === "top" || f.hat === "bowler") { add(head, new THREE.CylinderGeometry(0.185, 0.19, 0.012, 26), hat, 0, 0.082, 0).rotation.x = -0.05; if (f.hat === "top") { add(head, new THREE.CylinderGeometry(0.138, 0.128, 0.24, 22), hat, 0, 0.2, -0.004); add(head, new THREE.CylinderGeometry(0.1305, 0.1305, 0.035, 22), fabric("#2a2524"), 0, 0.105, -0.002); } else add(head, new THREE.SphereGeometry(0.133, 20, 10, 0, PI * 2, 0, PI / 2), hat, 0, 0.085, -0.004, 1, 0.95, 1.08); }
  if (f.hat === "feathers") { add(head, new THREE.CylinderGeometry(0.133, 0.131, 0.05, 22, 1, true), hat, 0, 0.055, 0, shape * 1.03, 1, 1.06); for (let i = -3; i <= 3; i++) { const p = add(head, new THREE.ConeGeometry(0.026, 0.27 - Math.abs(i) * 0.025, 6), fabric(i % 2 ? "#2f8f6a" : "#c8503a"), i * 0.034, 0.2 - Math.abs(i) * 0.012, -0.05, 1, 1, 0.35); p.rotation.z = -i * 0.17; } }
  if (f.hat === "helmet") { add(head, new THREE.SphereGeometry(0.152, 22, 12, 0, PI * 2, 0, PI / 2), hat, 0, 0.03, -0.005, shape, 0.9, 1.08); add(head, new THREE.TorusGeometry(0.146, 0.012, 8, 24), hat, 0, 0.034, 0, shape, 1.07, 1).rotation.x = PI / 2; }
  g.userData.bandage = add(head, new THREE.CylinderGeometry(0.131, 0.129, 0.05, 22, 1, true), fabric("#efe8d8"), 0, 0.052, 0, shape * 1.02, 1, 1.05); g.userData.bandage.visible = false;
  if (kin) {
    const hasWrap = f.hat === "hood" || f.hat === "scarf";
    if (kin.ears !== "human") earsOn(head, kin.ears, shape, f.hat, skin, plain(new THREE.Color(f.skin).multiplyScalar(0.72).getHex()), add);
    if (kin.muzzle) {
      add(head, new THREE.SphereGeometry(0.071, 18, 12), skin, 0, -0.044, 0.11, 1.08, 0.67, 1.43);
      add(head, new THREE.SphereGeometry(0.034, 14, 10), plain("#382a24"), 0, -0.028, 0.194, 1.2, 0.62, 0.6);
      add(head, taper([[-0.045, -0.064, 0.178], [0, -0.073, 0.19], [0.045, -0.064, 0.178]], 0.004, [0.2, 1, 0.2]), plain("#382a24"));
    }
    for (const s of [-1, 1]) {
      if (kin.tusks) {
        const z = kin.muzzle ? 0.181 : 0.115;
        add(head, taper([[s * 0.05, -0.087, z], [s * 0.062, -0.047, z + 0.03], [s * 0.068, -0.009, z + 0.029]], 0.016, [1, 0.78, 0.04]), plain("#ede2c4"));
      }
      if (kin.horns) {
        // A bare horn sweeps up. Under a hat it curls down from the temple, wrapped in cloth under a hood.
        const points = f.hat
          ? [[s * 0.09, 0.043, -0.047], [s * 0.149, 0.021, -0.056], [s * 0.164, -0.058, -0.093], [s * 0.137, -0.079, -0.125]]
          : [[s * 0.073, 0.095, -0.05], [s * 0.121, 0.134, -0.061], [s * 0.141, 0.183, -0.067], [s * 0.117, 0.221, -0.055]];
        add(head, taper(points, 0.032, [1, 0.88, 0.52, 0.04]), hasWrap ? hat : plain("#c3a97d"));
      }
    }
    if (kin.tail) {
      const isBush = kin.tail === "bush";
      add(g, taper([[0, 0.9, -0.12 * w], [0.03, 0.7, -0.24], [0.08, 0.51, -0.28], [0.15, 0.37, -0.22]], isBush ? 0.061 : 0.024, isBush ? [0.48, 1, 0.8, 0.04] : [1, 0.83, 0.6, 0.04]), isBush ? hair : skin);
    }
    const bigger = Math.max(0, 1 - kin.tall) * 0.5;
    head.scale.setScalar(1 + bigger); head.position.y += 0.1 * bigger;
  }
  const tall = (TALL[f.sex] / 1.77) * (f.age === "old" ? 0.96 : 1) * (0.97 + random(key)() * 0.07);
  if (f.age === "old") { head.position.z += 0.045; head.rotation.x = 0.12; }
  if (kin) {
    const box = new THREE.Box3().setFromObject(g, true), scale = Math.min(tall * kin.tall, f.hat ? 2.035 / box.max.y : Infinity);
    // A tail or a broad coat can reach farther behind than a human's shoulders.
    g.userData.down = -box.min.z * scale + 0.015;
    g.rotation.order = "YXZ";
    g.scale.setScalar(scale);
  } else g.scale.setScalar(tall);
  return Object.assign(g, { legs, arms, head });
}

/** Everybody in sight: where they stand, and how they get there. */
export class Folk {
  people = new Map();
  /** `height` says how high the ground is under somebody. */
  constructor(scene, cloth, materials, height = () => 0) { Object.assign(this, { scene, cloth, materials, height }); }

  /** `placeFor` gives somebody's spot. Newcomers from outside walk in from where they came. */
  set(list, placeFor, isIndoors) {
    for (const p of list) {
      let one = this.people.get(p.key);
      const [x, z] = placeFor(p);
      if (!one) {
        const body = p.figure.beast ? beast(p.figure.beast, this.materials) : build(p.figure, p.key, this.cloth, this.materials), away = p.isComing && p.from ? Math.atan2(p.from[1] - z, p.from[0] - x) : null, start = away === null || isIndoors ? [x, z] : [x + Math.cos(away) * 16, z + Math.sin(away) * 16];
        body.position.set(start[0], 0, start[1]); this.scene.add(body); one = { body, phase: random(p.key)() * 9, step: 0 }; this.people.set(p.key, one);
      }
      if (Math.hypot(one.body.position.x - x, one.body.position.z - z) > 45) one.body.position.set(x, 0, z);
      // A blow has carried them off: they fly there, and only then lie down or get up.
      if (p.flung && p.flung !== one.flung) one.flight = { from: [one.body.position.x, one.body.position.z], t: 0 };
      Object.assign(one, { info: p, to: [x, z], isLeaving: false, flung: p.flung ?? one.flung }); one.body.userData.bandage.visible = p.state === "bandaged" || p.state === "badly hurt"; one.isDown = ["unconscious", "dead", "asleep"].includes(p.state);
    }
    for (const [key, one] of this.people) if (!list.some((p) => p.key === key)) { this.scene.remove(one.body); one.body.traverse((o) => { o.geometry?.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } }); this.people.delete(key); }
  }

  update(time, dt, eye) {
    for (const one of this.people.values()) {
      if (one.flight && this.#fly(one, dt)) continue;
      const { body } = one, dx = one.to[0] - body.position.x, dz = one.to[1] - body.position.z, gap = Math.hypot(dx, dz), isWalking = gap > 0.06 && !one.isDown;
      if (isWalking) { const go = Math.min(gap, clamp(gap * (one.info.along ? 1.3 : 0.5), PACE, one.info.along ? KEEPS_UP : HURRY) * dt); body.position.x += (dx / gap) * go; body.position.z += (dz / gap) * go; one.step += go * 4.6; }
      const toEye = Math.hypot(eye.x - body.position.x, eye.z - body.position.z), want = isWalking ? Math.atan2(dx, dz) : toEye < 9 ? Math.atan2(eye.x - body.position.x, eye.z - body.position.z) : one.phase, turn = Math.atan2(Math.sin(want - body.rotation.y), Math.cos(want - body.rotation.y));
      body.rotation.y += turn * Math.min(1, dt * 4);
      const swing = isWalking ? Math.sin(one.step) * 0.5 : 0; body.legs[0].rotation.x = swing; body.legs[1].rotation.x = -swing;
      const talk = one.isTalking ? Math.sin(time * 5 + one.phase) * 0.09 : 0; body.arms[0].rotation.x = -swing * 0.7 - 0.08 + talk; body.arms[1].rotation.x = swing * 0.7 - 0.08 - talk * 1.6;
      body.head.rotation.y = isWalking ? 0 : Math.sin(time * 0.4 + one.phase) * 0.08; body.head.rotation.z = talk * 0.35;
      body.position.y = this.height(body.position.x, body.position.z) + (one.isDown ? (body.userData.down ?? 0.22) : Math.abs(Math.sin(one.step)) * 0.025 + Math.sin(time * 1.5 + one.phase) * 0.004); body.rotation.x = one.isDown && !body.isBeast ? -PI / 2 : 0; body.rotation.z = one.isDown && body.isBeast ? PI / 2 : 0;
    }
  }
  /** One frame of being thrown through the air, turning over on the way. Gives whether they are still up there. */
  #fly(one, dt) {
    const { body, flight, to } = one, t = flight.t = Math.min(1, flight.t + dt / FLIGHT), x = flight.from[0] + (to[0] - flight.from[0]) * t, z = flight.from[1] + (to[1] - flight.from[1]) * t;
    body.position.set(x, this.height(x, z) + 5.2 * t * (1 - t) + 0.25 * t, z); body.rotation.x = -t * (one.isDown ? PI / 2 : PI * 2);
    for (const [i, limb] of [...body.legs, ...body.arms].entries()) limb.rotation.x = Math.sin(t * 17 + i * 1.7) * 0.9;
    if (t < 1) return true; one.flight = null; return false;
  }
  get hasMovers() { return [...this.people.values()].some((o) => Math.hypot(o.to[0] - o.body.position.x, o.to[1] - o.body.position.z) > 0.3); }
}

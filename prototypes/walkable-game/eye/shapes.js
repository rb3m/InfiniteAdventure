// Small things from short recipes: plates cut to an outline, forms turned as on a lathe, lumps with pieces broken off, and rods
// that bend and taper. A recipe is data, written once; nothing here knows what it is making.
// `three` is handed in, so that the same code draws on the page and checks in node.
import { random } from "./random.js";

const CM = 0.01, RAD = Math.PI / 180, MOST = 4000, SPARE = 1.1, PARTS = 16;
/** How each stuff takes the light: roughness, metalness, how much it lets through, and the look of its surface. */
export const STUFFS = {
  iron: [0.75, 0.55, 1, "pitted"], steel: [0.4, 0.85, 1, "brushed"], brass: [0.35, 0.85, 1, "brushed"], pewter: [0.5, 0.7, 1, "brushed"], silver: [0.3, 0.9, 1, "brushed"], gold: [0.3, 0.95, 1, "brushed"],
  wood: [0.8, 0, 1, "grain"], bark: [0.95, 0, 1, "pitted"], stone: [0.95, 0, 1, "speckled"], clay: [0.85, 0, 1, "speckled"], glaze: [0.25, 0, 1, "speckled"], glass: [0.05, 0, 0.3, "clear"], bone: [0.6, 0, 1, "speckled"],
  leather: [0.7, 0, 1, "pitted"], cloth: [1, 0, 1, "woven"], wool: [1, 0, 1, "woven"], wax: [0.45, 0, 0.96, "clear"], coal: [0.5, 0.05, 1, "pitted"], plant: [0.85, 0, 1, "grain"], feather: [0.55, 0, 1, "barbs"], paper: [0.95, 0, 1, "speckled"], plastic: [0.4, 0, 1, "clear"],
};

export function shaper(T) {
  const v2 = ([x, y]) => new T.Vector2(x, y), v3 = ([x, y, z]) => new T.Vector3(x, y, z);

  const MAKE = {
    /** A flat piece with a thickness, cut to an outline seen from above. `bow` arches it along its length, `dish` hollows it like a bowl. */
    plate({ outline, round, holes = [], thick = 0.3, bevel = 0.05, smooth = false, bow = 0, dish = 0 }, rng, copies, fine) {
      const s = new T.Shape(), isPlain = copies > 6 || fine < 0.5;
      if (round) s.absarc(0, 0, round, 0, Math.PI * 2); else if (smooth) { s.moveTo(...outline[0]); s.splineThru([...outline.slice(1), outline[0]].map(v2)); } else s.setFromPoints(outline.map(v2));
      for (const [x, y, r] of holes) { const h = new T.Path(); h.absarc(x, y, r, 0, Math.PI * 2, true); s.holes.push(h); }
      const b = isPlain ? 0 : Math.min(bevel, thick * 0.45), g = new T.ExtrudeGeometry(s, { depth: Math.max(0.01, thick - b * 2), bevelEnabled: b > 0.005, bevelSize: b, bevelThickness: b, bevelSegments: 2, curveSegments: isPlain ? 2 : 8, steps: 1 });
      g.rotateX(-Math.PI / 2); g.computeBoundingBox();
      let out = g;
      if (bow || dish) { out = finer(g, isPlain ? 9 : 0.9); out.computeBoundingBox(); const { min, max } = out.boundingBox, at = out.attributes.position, hx = (max.x - min.x) / 2 || 1, hz = (max.z - min.z) / 2 || 1, cx = (max.x + min.x) / 2, cz = (max.z + min.z) / 2; for (let i = 0; i < at.count; i++) at.setY(i, at.getY(i) + bow * (1 - ((at.getX(i) - cx) / hx) ** 2) - dish * (1 - ((at.getX(i) - cx) / hx) ** 2) * (1 - ((at.getZ(i) - cz) / hz) ** 2)); }
      return out;
    },
    /** A form turned about an upright axis: [radius, height] pairs, from the bottom up. */
    turned({ profile, smooth = false, squash = 1, sides = 22 }, rng, copies, fine) {
      let points = profile.map(([r, y]) => new T.Vector2(Math.max(0, r), y));
      if (smooth) points = new T.SplineCurve(points).getPoints(Math.max(5, Math.min(26, profile.length * 3 * fine))).map((p) => new T.Vector2(Math.max(0, p.x), p.y));
      const g = new T.LatheGeometry(points, Math.max(Math.min(6, sides), Math.min(40, Math.round(sides * fine)))); g.scale(1, 1, squash);
      return g;
    },
    /** A solid lump. `cuts` breaks flat faces off it; with none it is smooth and round. `rough` makes it knobbly. */
    lump({ size, cuts = 0, rough = 0 }, rng, copies, fine) {
      const g = new T.IcosahedronGeometry(1, copies > 4 ? Math.max(1, Math.round(3 * fine)) : Math.max(2, Math.round(7 * fine))), at = g.attributes.position, v = new T.Vector3();
      const planes = Array.from({ length: Math.min(24, cuts) }, () => ({ n: new T.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).normalize(), d: rng.between(0.5, 0.86) })), a = rng() * 9, b = rng() * 9;
      for (let i = 0; i < at.count; i++) {
        v.fromBufferAttribute(at, i);
        const wave = Math.sin(v.x * 3.1 + a) * Math.sin(v.y * 2.7 + b) * 0.09 + (Math.sin(v.x * 9 + b) * Math.sin(v.y * 8 + a) * Math.sin(v.z * 10)) * 0.22 * rough;
        v.multiplyScalar(1 + wave);
        for (const { n, d } of planes) { const over = v.dot(n) - d; if (over > 0) v.addScaledVector(n, -over); }
        at.setXYZ(i, v.x * size[0] / 2, v.y * size[1] / 2, v.z * size[2] / 2);
      }
      if (cuts) { g.computeVertexNormals(); return g; }
      g.deleteAttribute("normal"); g.deleteAttribute("uv");
      return welded(g);
    },
    /** A rod along a path of [x, y, z] points. `thick` is its radius, or a list of them from one end to the other. */
    rod({ path, thick = 0.3, flat = 1, closed = false, sharp = false, sides = 10 }, rng, copies, fine) {
      const points = path.map(v3), curve = sharp ? new T.CurvePath() : new T.CatmullRomCurve3(points, closed, "centripetal");
      if (sharp) for (let i = 1; i < points.length; i++) curve.add(new T.LineCurve3(points[i - 1], points[i]));
      sides = Math.max(5, Math.round(sides * fine)); const n = Math.max(6, Math.round(Math.min(90, Math.max(8, path.length * 8)) * fine)), radii = Array.isArray(thick) ? thick : [thick], g = new T.TubeGeometry(sharp ? new T.CatmullRomCurve3(curve.getSpacedPoints(n), false, "catmullrom", 0) : curve, n, 1, sides, closed), at = g.attributes.position, mid = new T.Vector3(), v = new T.Vector3(), line = g.parameters.path;
      for (let i = 0; i <= n; i++) {
        line.getPointAt(i / n, mid);
        const t = (i / n) * (radii.length - 1), k = Math.min(radii.length - 1, Math.floor(t)), r = radii[k] + ((radii[k + 1] ?? radii[k]) - radii[k]) * (t - k);
        for (let j = 0; j <= sides; j++) { const q = i * (sides + 1) + j; v.fromBufferAttribute(at, q).sub(mid).multiplyScalar(Math.max(0.001, r)); at.setXYZ(q, mid.x + v.x, mid.y + v.y * flat, mid.z + v.z); }
      }
      return closed ? g : joined([g, ...[0, n].map((i) => cap(at, i, sides, line.getPointAt(i / n)))]);
    },
    /** Many thin strands: a tuft in every direction, or a bundle lying along x. */
    strands({ count = 60, length = 6, spread = 3, thick = 0.05, curl = 0.5, bundle = false }, rng, copies, fine) {
      const all = [];
      for (let i = 0; i < Math.min(160, count) * fine; i++) {
        const a = rng() * 6.28, r = Math.sqrt(rng()) * spread / 2, long = length * rng.between(0.6, 1), way = bundle ? new T.Vector3(1, rng.between(-0.08, 0.08), rng.between(-0.12, 0.12)) : new T.Vector3(rng() - 0.5, (rng() - 0.35) * 0.7, rng() - 0.5).normalize(), from = bundle ? new T.Vector3(-long / 2 + rng.between(-0.1, 0.1) * length, Math.sin(a) * r, Math.cos(a) * r) : new T.Vector3(Math.cos(a) * r * 0.5, 0, Math.sin(a) * r * 0.5);
        const path = [0, 0.33, 0.66, 1].map((t) => from.clone().addScaledVector(way, t * long * (bundle ? 1 : 0.5)).add(new T.Vector3(rng() - 0.5, rng() - 0.5, rng() - 0.5).multiplyScalar(t * curl * (bundle ? 1.4 : 2.4))).toArray());
        all.push(new T.TubeGeometry(new T.CatmullRomCurve3(path.map(v3)), 4, thick, 3, false));
      }
      return joined(all);
    },
  };

  function cap(at, ring, sides, mid) { const p = []; for (let j = 0; j < sides; j++) { const a = ring * (sides + 1) + j, tri = [a, a + 1].map((q) => [at.getX(q), at.getY(q), at.getZ(q)]); p.push(...(ring ? [mid.toArray(), tri[0], tri[1]] : [mid.toArray(), tri[1], tri[0]]).flat()); } const g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g; }
  function joined(list) { const flat = list.map((g) => (g.index ? g.toNonIndexed() : g)), g = new T.BufferGeometry(); for (const g2 of flat) if (!g2.attributes.normal) g2.computeVertexNormals(); for (const k of ["position", "normal"]) g.setAttribute(k, new T.Float32BufferAttribute(flat.flatMap((x) => [...x.attributes[k].array]), 3)); return g; }
  function welded(g) { const at = g.attributes.position, seen = new Map(), index = [], p = []; for (let i = 0; i < at.count; i++) { const c = [at.getX(i), at.getY(i), at.getZ(i)], key = c.map((x) => Math.round(x * 1000)).join(); if (!seen.has(key)) { seen.set(key, p.length / 3); p.push(...c); } index.push(seen.get(key)); } const out = new T.BufferGeometry(); out.setAttribute("position", new T.Float32BufferAttribute(p, 3)); out.setIndex(index); out.computeVertexNormals(); return out; }
  /** Splits long triangles, so that a flat piece can bend. */
  function finer(g, most) { let tris = [], at = (g.index ? g.toNonIndexed() : g).attributes.position; for (let i = 0; i < at.count; i += 3) tris.push([0, 1, 2].map((k) => [at.getX(i + k), at.getY(i + k), at.getZ(i + k)])); for (let pass = 0; pass < 7 && tris.length < 1500; pass++) { const next = []; let isDone = true; for (const t of tris) { const d = [0, 1, 2].map((k) => Math.hypot(...t[k].map((x, c) => x - t[(k + 1) % 3][c]))), k = d.indexOf(Math.max(...d)); if (d[k] <= most) { next.push(t); continue; } isDone = false; const [a, b, c] = [t[k], t[(k + 1) % 3], t[(k + 2) % 3]], m = a.map((x, q) => (x + b[q]) / 2); next.push([a, m, c], [m, b, c]); } tris = next; if (isDone) break; } const out = new T.BufferGeometry(); out.setAttribute("position", new T.Float32BufferAttribute(tris.flat(2), 3)); return welded(out); }

  /** One part in its place, and copies of it: in a row (`row`), or round an upright axis (`ring`), rising in a spiral if asked. */
  function place(part, i, seed, fine) {
    const rng = random(seed, "part", i), n = Math.min(80, part.ring?.n ?? part.row?.n ?? 1), base = MAKE[part.op](part, rng, n, fine), out = [];
    if (!base.attributes.normal) base.computeVertexNormals();
    // The same slip in the piece itself: one drawn out at the ring's radius is brought back to the middle, and the ring takes it out.
    if (part.ring?.radius && !part.turn) { base.computeBoundingBox(); const c = base.boundingBox.getCenter(new T.Vector3()); if (Math.abs(c.x - part.ring.radius) < part.ring.radius * 0.15) base.translate(-part.ring.radius, 0, 0); }
    for (let k = 0; k < n; k++) {
      const g = base.clone(), m = new T.Matrix4(), t = n > 1 ? k / (n - 1) : 0;
      if (part.ring) {
        const { radius = 0, turn = 360 / n, rise = 0, lean = 0, shrink = 1, bulge = 0 } = part.ring, grow = (1 + (shrink - 1) * t), r = radius * (1 + bulge * Math.sin(Math.PI * t)) * grow;
        g.applyMatrix4(m.makeRotationFromEuler(turnOf(part.turn))); g.scale(grow, grow, grow); g.applyMatrix4(m.makeRotationZ(lean * RAD)); g.translate(r, k * rise, 0); g.applyMatrix4(m.makeRotationY(k * turn * RAD));
      } else { g.applyMatrix4(m.makeRotationFromEuler(turnOf(part.turn))); if (part.row) g.translate(...(part.row.step ?? [1, 0, 0]).map((x) => x * k)); }
      g.translate(...middle(part)); out.push(g);
    }
    return { part, geometry: out.length > 1 ? joined(out) : out[0], pieces: out };
  }
  /** Where a part goes. A ring moved out by its own radius was moved twice: `at` is its middle, not its first piece. */
  function middle({ at = [0, 0, 0], ring }) { return ring?.radius && Math.abs(at[0] - ring.radius) < ring.radius * 0.15 && !at[2] ? [0, at[1], 0] : at; }
  const turnOf = ([x, y, z] = [0, 0, 0]) => new T.Euler(x * RAD, y * RAD, z * RAD);

  /** Geometry for every part, in metres, resting on the ground about its middle. */
  function build(recipe, seed = 1) {
    // Drawn as finely as the limit on triangles allows, and more plainly if it must be.
    let placed; for (const fine of [1, 0.75, 0.55, 0.4]) { placed = recipe.parts.map((p, i) => place(p, i, seed, fine)); if (weight(placed) <= MOST) break; }
    closeUp(placed);
    const box = new T.Box3();
    for (const { geometry } of placed) { geometry.computeBoundingBox(); box.union(geometry.boundingBox); }
    const mid = box.getCenter(new T.Vector3());
    for (const p of placed) { p.box = p.geometry.boundingBox.clone(); p.geometry.translate(-mid.x, -box.min.y, -mid.z); p.geometry.scale(CM, CM, CM); }
    return { placed, size: box.getSize(new T.Vector3()).toArray() };
  }

  /** Closes a near miss: a part that hangs a little way off is moved up to its neighbour, as its writer plainly meant. */
  function closeUp(placed) {
    const boxOf = (p) => { p.geometry.computeBoundingBox(); return p.geometry.boundingBox; }, gap = (a, b) => ["x", "y", "z"].map((k) => (b.min[k] > a.max[k] ? b.min[k] - a.max[k] : a.min[k] > b.max[k] ? b.max[k] - a.min[k] : 0));
    const near = [placed[0]], left = placed.slice(1), whole = new T.Box3(); for (const p of placed) whole.union(boxOf(p));
    const most = Math.max(2, whole.getSize(new T.Vector3()).length() * 0.2);
    while (left.length) {
      let best = null;
      for (const p of left) for (const q of near) { const g = gap(boxOf(p), boxOf(q)), d = Math.hypot(...g); if (!best || d < best.d) best = { p, g, d }; }
      if (best.d > 0.05 && best.d < most) best.p.geometry.translate(...best.g.map((x) => x * 1.05));
      near.push(best.p); left.splice(left.indexOf(best.p), 1);
    }
  }
  const weight = (placed) => placed.reduce((n, p) => n + (p.geometry.index ? p.geometry.index.count : p.geometry.attributes.position.count) / 3, 0);

  /** What is wrong with a recipe, in words its writer can act on. An empty list is a pass. */
  function faults(recipe) {
    const out = [], num = (x) => typeof x === "number" && Number.isFinite(x), isList = (l, n) => Array.isArray(l) && l.length >= n && l.every((p) => Array.isArray(p) && p.every(num));
    if (!Array.isArray(recipe?.parts) || !recipe.parts.length) return ["it has no parts"];
    if (recipe.parts.length > PARTS) out.push(`it has ${recipe.parts.length} parts; ${PARTS} at most`);
    recipe.parts.forEach((p, i) => {
      const say = (text) => out.push(`part ${i + 1} (${p?.op}): ${text}`);
      if (!Object.hasOwn(MAKE, p?.op ?? "")) return say(`op must be one of ${Object.keys(MAKE).join(", ")}`);
      if (!Object.hasOwn(STUFFS, p.stuff ?? recipe.stuff ?? "")) say(`stuff must be one of ${Object.keys(STUFFS).join(", ")}`);
      if (!/^#[0-9a-f]{6}$/i.test(p.colour ?? recipe.colour ?? "")) say("colour must look like #a1b2c3");
      if (p.op === "plate" && !num(p.round)) { if (!isList(p.outline, 3)) return say("outline needs at least three [x, y] points"); if (crosses(p.outline)) say("its outline crosses itself"); for (const h of p.holes ?? []) if (!isInside(p.outline, h)) say(`the hole at ${h[0]}, ${h[1]} is not inside the outline`); }
      if (p.op === "turned" && !isList(p.profile, 2)) return say("profile needs at least two [radius, height] points");
      if (p.op === "rod" && !isList(p.path, 2)) return say("path needs at least two [x, y, z] points");
      if (p.op === "lump" && !(Array.isArray(p.size) && p.size.length === 3 && p.size.every((x) => num(x) && x > 0))) return say("size must be three lengths");
    });
    if (out.length) return out;
    let made; try { made = build(recipe); } catch (error) { return [`it could not be built: ${error.message}`]; }
    const most = Math.max(...made.size), count = weight(made.placed);
    if (!Number.isFinite(most)) return ["it has points that are not numbers"];
    if (most > 45 || most < 1) out.push(`it is ${most.toFixed(1)} cm across; it should be between 1 and 45`);
    if (count > MOST * SPARE) out.push("it is far too detailed");
    // Everything must hang together: start from the first part and see what can be reached.
    const boxes = made.placed.map((p) => p.box.clone().expandByScalar(0.25)), reached = new Set([0]), queue = [0];
    while (queue.length) { const a = queue.pop(); boxes.forEach((b, i) => { if (!reached.has(i) && boxes[a].intersectsBox(b)) { reached.add(i); queue.push(i); } }); }
    made.placed.forEach((p, i) => { if (!reached.has(i)) out.push(`part ${i + 1} (${p.part.op}) floats apart from the rest`); });
    return out;
  }
  return { build, faults };
}

function crosses(p) {
  const side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])), n = p.length;
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; const [a, b, c, d] = [p[i], p[(i + 1) % n], p[j], p[(j + 1) % n]]; if (side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) return true; }
  return false;
}
function isInside(p, [x, y]) { let is = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) is = !is; return is; }

/** The recipe as something to look at: each part in its stuff and colour, worn and stained as the recipe says. */
export function drawn(T, recipe, seed = 1) {
  const { placed } = shaper(T).build(recipe, seed), group = new T.Group();
  placed.forEach(({ part, geometry }, i) => {
    const stuff = part.stuff ?? recipe.stuff, [roughness, metalness, opacity, face] = STUFFS[stuff], wear = part.wear ?? recipe.wear ?? 0.3, stain = new T.Color(part.stain ?? recipe.stain ?? "#3a3028"), colour = new T.Color(part.colour ?? recipe.colour);
    const g = geometry.index ? geometry.toNonIndexed() : geometry, at = g.attributes.position, tint = new Float32Array(at.count * 3), uv = new Float32Array(at.count * 2), c = new T.Color(), rng = random(seed, "stain", i), [a, b, d] = [rng() * 9, rng() * 9, rng() * 9];
    for (let k = 0; k < at.count; k++) {
      const x = at.getX(k) * 100, y = at.getY(k) * 100, z = at.getZ(k) * 100, n = 0.5 + 0.25 * Math.sin(x * 1.9 + a) * Math.sin(z * 2.3 + b) + 0.25 * Math.sin(x * 5.3 + y * 4.1 + d) * Math.sin(z * 4.7 + a);
      c.copy(colour).lerp(stain, Math.min(1, Math.max(0, (n - (1 - wear)) * 2.2))).toArray(tint, k * 3);
      uv[k * 2] = x * 0.12 + y * 0.03; uv[k * 2 + 1] = z * 0.12 + y * 0.12;
    }
    g.setAttribute("color", new T.BufferAttribute(tint, 3)); g.setAttribute("uv", new T.BufferAttribute(uv, 2));
    const map = surface(T, face), m = new T.MeshStandardMaterial({ vertexColors: true, roughness, metalness: metalness * (1 - wear * 0.6), map, bumpMap: map, bumpScale: face === "clear" ? 0 : 0.6, side: opacity < 0.9 ? T.FrontSide : T.DoubleSide, transparent: opacity < 0.9, depthWrite: opacity >= 0.9, opacity });
    const mesh = new T.Mesh(g, m); mesh.castShadow = mesh.receiveShadow = true; mesh.renderOrder = opacity < 0.9 ? 1 : 0; group.add(mesh);
  });
  return group;
}

const made = new Map();
/** Grey pictures for the look of a surface; the colour comes from the recipe. */
function surface(T, face) {
  if (face === "clear") return null;
  if (made.has(face)) return made.get(face);
  const c = document.createElement("canvas"); c.width = c.height = 256;
  const g = c.getContext("2d"), rng = random("surface", face), dot = (n, low, high, size) => { for (let i = 0; i < n; i++) { const l = rng.between(low, high); g.fillStyle = `rgba(${l},${l},${l},.4)`; g.beginPath(); g.arc(rng() * 256, rng() * 256, rng.between(0.5, size), 0, 7); g.fill(); } }, lines = (n, low, high, wide, wave) => { for (let i = 0; i < n; i++) { const l = rng.between(low, high), y = rng() * 256; g.strokeStyle = `rgba(${l},${l},${l},.35)`; g.lineWidth = rng.between(0.5, wide); g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(80, y + rng.between(-wave, wave), 170, y + rng.between(-wave, wave), 256, y); g.stroke(); } };
  g.fillStyle = "#e6e6e6"; g.fillRect(0, 0, 256, 256);
  ({ pitted: () => { dot(900, 90, 160, 3.5); dot(500, 220, 255, 2); }, brushed: () => lines(260, 170, 255, 1, 2), grain: () => { lines(150, 110, 200, 2.2, 9); dot(12, 90, 120, 4); }, speckled: () => dot(1300, 130, 255, 1.6), woven: () => { for (let i = 0; i < 256; i += 4) { g.fillStyle = i % 8 ? "rgba(120,120,120,.35)" : "rgba(255,255,255,.4)"; g.fillRect(i, 0, 2, 256); g.fillRect(0, i, 256, 2); } }, barbs: () => { for (let i = -256; i < 512; i += 3) { g.strokeStyle = `rgba(60,60,70,${rng.between(0.15, 0.5)})`; g.lineWidth = 1; g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 120, 256); g.stroke(); } } })[face]();
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; made.set(face, t);
  return t;
}

/** What the story's data has on a kind of thing, whatever article it goes by: { recipe, look }, or nothing. */
export function entryFor({ like = [], things = {} } = {}, kind) {
  const bare = kind.replace(/^(an?|the) /i, "");
  return things[bare] ?? things[like.find(([test]) => new RegExp(test, "i").test(bare))?.[1]] ?? null;
}

// The ground, creek, roads and buildings, one hex at a time as the player comes near.
import * as THREE from "three";
import { Batch } from "/lib/build.js";
import { house, marks, tint, yawOf } from "./houses.js";
import { random } from "./random.js";
import { stoneMaterial } from "./stones.js";
import { thing } from "./things.js";

const SPAN = 600, PIXELS = 1400, TILE = 0.28, BED = -0.7;

/** Where paths, cobbles and water lie, painted in red, green and blue on one square per hex. */
function maskOf(hex) {
  const c = document.createElement("canvas"); c.width = c.height = PIXELS;
  const g = c.getContext("2d"), k = PIXELS / SPAN, px = ([x, z]) => [(x - hex.centre[0] + SPAN / 2) * k, (z - hex.centre[1] + SPAN / 2) * k];
  g.fillStyle = "#000"; g.fillRect(0, 0, PIXELS, PIXELS); g.globalCompositeOperation = "lighter"; g.lineCap = g.lineJoin = "round";
  const stroke = (points, width, colour, blur = 0) => { g.filter = blur ? `blur(${blur}px)` : "none"; g.strokeStyle = colour; g.lineWidth = width * k; g.beginPath(); points.map(px).forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  for (const w of hex.ways) stroke(w.points, w.width + 0.6, w.road && hex.kind === "town" ? "#0f0" : "#e00", 2);
  const patch = (box, grow, colour) => { g.filter = "blur(3px)"; g.fillStyle = colour; g.save(); g.translate(...px(box.at)); g.rotate(Math.atan2(box.dir[1], box.dir[0])); g.fillRect((-box.w / 2 - grow) * k, (-box.d / 2 - grow) * k, (box.w + grow * 2) * k, (box.d + grow * 2) * k); g.restore(); };
  for (const b of hex.buildings) patch(b, 1.1, "#b00");
  for (const y of hex.yards) patch(y, 0, hex.kind === "town" ? "#090" : "#a00");
  for (const p of hex.places) patch(p, 0.5, "#700");
  for (const c2 of hex.creek) { stroke(c2.points, c2.width + 4, "#600", 5); stroke(c2.points, c2.width + 0.7, "#00f"); }
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.anisotropy = 4;
  return t;
}

function groundMaterial(hex, tiles, look) {
  const { grass, mud, cobble } = tiles, m = new THREE.MeshStandardMaterial({ map: grass.map, normalMap: grass.normalMap, roughness: 0.95 });
  const near = [0, 1, 2, 3, 4, 5].map((i) => { const a = (i * Math.PI) / 3, d = [Math.cos(a), Math.sin(a)], n = hex.neighbours.find((o) => (o.centre[0] - hex.centre[0]) * d[0] + (o.centre[1] - hex.centre[1]) * d[1] > 400); return new THREE.Color(look.ground[n?.kind ?? hex.kind]); });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { mask: { value: maskOf(hex) }, mudMap: { value: mud.map }, cobbleMap: { value: cobble.map }, own: { value: new THREE.Color(look.ground[hex.kind]) }, near: { value: near }, centre: { value: new THREE.Vector2(...hex.centre) } });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vGround;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGround = position.xz;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGround; uniform sampler2D mask, mudMap, cobbleMap; uniform vec3 own; uniform vec3 near[6]; uniform vec2 centre;")
      .replace("#include <map_fragment>", `
        vec4 grassAt = texture2D(map, vMapUv), mudAt = texture2D(mudMap, vMapUv), stoneAt = texture2D(cobbleMap, vMapUv * 2.3);
        float broad = texture2D(map, vMapUv * 0.09).a, patchy = texture2D(map, vMapUv * 0.031 + 0.4).a;
        vec2 wobble = (vec2(broad, patchy) - 0.5) * 0.0035;
        vec3 laid = texture2D(mask, (vGround - centre) / ${SPAN}.0 + 0.5 + wobble).rgb;
        vec2 out2 = abs(vGround - centre); if (max(out2.x, out2.x * 0.5 + out2.y * 0.8660254) > 250.02) discard;
        if (texture2D(mask, (vGround - centre) / ${SPAN}.0 + 0.5).b > 0.5) discard;
        vec3 shade = own;
        for (int i = 0; i < 6; i++) { float a = float(i) * 1.0471976; float e = dot(vGround - centre, vec2(cos(a), sin(a))) - 250.0 + (patchy - 0.5) * 50.0; shade = mix(shade, near[i], smoothstep(-45.0, 0.0, e) * 0.5); }
        vec3 turf = grassAt.rgb * shade * (3.4 + 3.2 * broad);
        float soil = smoothstep(0.25, 0.75, laid.r + (mudAt.a - grassAt.a) * 0.5 + (patchy - 0.62) * 0.5), stone = smoothstep(0.3, 0.7, laid.g + (stoneAt.a - 0.5) * 0.4);
        vec3 c = mix(turf, mudAt.rgb * 2.6, soil); c = mix(c, stoneAt.rgb * 2.1, stone);
        diffuseColor.rgb *= c * (0.75 + 0.5 * broad);`);
  };
  return m;
}

/** A strip along a stream: [sideways, how high, above what] makes its profile, over the ground there or the water. */
function strip(points, profile, height, uv = 0.3) {
  const at = [], tex = [], index = [];
  let run = 0;
  points.forEach((p, i) => {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
    if (i) run += Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]);
    profile.forEach(([side, over, base], k) => { const x = p[0] + nx * side, z = p[1] + nz * side, y = over + (base === "ground" ? height(x, z) : p[2]); at.push(x, y, z); tex.push(side * uv + (over < 0 ? over * uv : 0), run * uv); if (i && k) { const n = profile.length, q = i * n + k; index.push(q - n - 1, q - n, q - 1, q - 1, q - n, q); } });
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(tex, 2)); g.setIndex(index); g.computeVertexNormals();
  return g;
}

const SLANT = Math.sqrt(3) / 2;
/** Inside one of the hexes, corners and all. The server allows half a metre more, so the two never disagree. */
export const isOnLand = (centres, x, z) => centres.some(({ centre: [cx, cz] }) => { const i = x - cx, j = z - cz; return Math.max(Math.abs(i), Math.abs(i / 2 + j * SLANT), Math.abs(i / 2 - j * SLANT)) <= 250.05; });

/** The runs of a line that lie in one hex, each with a point beyond its ends so that neighbours meet. */
function stretches(points, isOurs) {
  const out = []; let run = null;
  points.forEach((p, i) => {
    const isIn = isOurs(p[0], p[1]);
    if (isIn && !run) out.push((run = i ? [points[i - 1], p] : [p])); else if (run) run.push(p);
    if (!isIn) run = null;
  });
  return out.filter((r) => r.length > 1);
}

export class Land {
  hexes = new Map(); grid = new Map(); cell = 5; #asked = new Set(); #strips = new Set();
  constructor(scene, materials, look) {
    Object.assign(this, { scene, materials, look, root: new THREE.Group(), marked: new Map(), smoke: [] });
    scene.add(this.root);
    // The textures were made for a darker place.
    for (const [name, k] of [["timber", 2.3], ["slate", 1.5], ["iron", 1.8], ["peat", 2], ["thatch", 1.25], ["ashlar", 1.15]]) materials.surface(name, 0.5, 0.5).color.setScalar(k);
    this.tiles = { grass: materials.tile("grass", 0.25, 0.25), mud: materials.tile("mud", 0.5, 0.5), cobble: materials.tile("cobble", 0.5, 0.5) };
    this.water = materials.water(); this.water.color.set("#4d5f58"); this.water.opacity = 0.8;
    this.bank = materials.surface("mud", 0.5, 0.75).clone(); this.bank.vertexColors = false; this.bank.color.set("#b8a88c"); this.bank.side = THREE.DoubleSide;
  }

  /** Fetches the hexes near a point that are not here yet. Resolves true when something was added. */
  async load(centres, x, z) {
    const wanted = centres.filter((h) => !this.#asked.has(h.id) && Math.hypot(h.centre[0] - x, h.centre[1] - z) < 560).sort((a, b) => Math.hypot(a.centre[0] - x, a.centre[1] - z) - Math.hypot(b.centre[0] - x, b.centre[1] - z));
    let added = false;
    for (const { id } of wanted) {
      this.#asked.add(id);
      // Whatever goes wrong, this piece can be asked for again.
      const hex = await fetch(`/land/${id}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!hex) { this.#asked.delete(id); continue; }
      this.#build(hex); added = true;
      // One piece a frame, but a tab out of sight has no frames and must not wait for them.
      await new Promise((done) => { requestAnimationFrame(done); setTimeout(done, 100); });
    }
    return added;
  }

  #build(hex) {
    this.hexes.set(hex.id, hex);
    const ground = new THREE.Mesh(this.#turf(hex), groundMaterial(hex, this.tiles, this.look)); ground.receiveShadow = true; this.root.add(ground);
    const height = (x, z) => this.height(x, z);

    const batch = new Batch((name) => this.surface(name));
    for (const b of hex.buildings) { batch.at(b.at[0], height(...b.at), b.at[1], yawOf(b.dir)); house(batch, b, this.look.buildings[b.kind] ?? this.look.buildings["labourer's cottage"], random(b.id)); if ((this.look.buildings[b.kind]?.chimneys ?? 0) > 0) this.smoke.push(b); }
    for (const y of hex.yards) this.#yard(batch, y);
    for (const p of hex.places) for (const h of p.holds) { batch.at(h.at[0], height(...h.at), h.at[1], random(h.kind, h.at[0]).between(0, 3)); thing(batch, h.kind, h.r * 2, h.r * 1.6, random(h.kind, h.at[1])); }
    // A bridge or a stretch of creek belongs to the hex its middle is in, whose heights are here already.
    const isOurs = (x, z) => isOnLand([hex], x, z);
    for (const w of hex.ways) for (const b of w.bridges) if (isOurs((b.from[0] + b.to[0]) / 2, (b.from[1] + b.to[1]) / 2) && this.#once(`bridge${b.from}`)) this.#bridge(batch, b, w.road);
    this.root.add(...batch.meshes());
    for (const c of hex.creek) for (const points of stretches(c.points, isOurs)) {
      const half = c.width / 2, bed = new THREE.Mesh(strip(points, [[-half - 1.2, -0.12, "ground"], [-half - 0.38, -0.03, "ground"], [-half + 0.05, 0.03, "water"], [-half + 0.6, BED, "water"], [half - 0.6, BED, "water"], [half - 0.05, 0.03, "water"], [half + 0.38, -0.03, "ground"], [half + 1.2, -0.12, "ground"]], height), this.bank), top = new THREE.Mesh(strip(points, [[-half - 0.15, 0, "water"], [half + 0.15, 0, "water"]], height, 0.16), this.water);
      bed.receiveShadow = top.receiveShadow = true; this.root.add(bed, top);
    }
  }
  /** The ground of one hex as squares of two triangles, on the heights the server sends. */
  #turf(hex) {
    const { cell, i0, j0, n, h } = hex.ground, [cx, cz] = hex.centre, slot = new Map(), at = [], uv = [], normal = [], index = [];
    this.cell = cell;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) this.grid.set((i0 + i) * 100_003 + j0 + j, h[j * n + i] / 100);
    const node = (i, j) => this.grid.get(i * 100_003 + j), corner = (i, j) => {
      const key = i * 100_003 + j;
      if (!slot.has(key)) {
        slot.set(key, at.length / 3); at.push(i * cell, node(i, j), j * cell); uv.push(i * cell * TILE, j * cell * TILE);
        const y = node(i, j), v = new THREE.Vector3((node(i - 1, j) ?? y) - (node(i + 1, j) ?? y), 2 * cell, (node(i, j - 1) ?? y) - (node(i, j + 1) ?? y)).normalize(); normal.push(v.x, v.y, v.z);
      }
      return slot.get(key);
    };
    for (let j = j0 + 1; j < j0 + n - 2; j++) for (let i = i0 + 1; i < i0 + n - 2; i++) {
      const dx = Math.abs((i + 0.5) * cell - cx), dz = Math.abs((j + 0.5) * cell - cz);
      if (Math.max(dx, dx / 2 + dz * SLANT) > 250 + cell) continue;
      const a = corner(i, j), b = corner(i + 1, j), c = corner(i, j + 1), d = corner(i + 1, j + 1);
      index.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3)); g.setIndex(index);
    return g;
  }

  /** How high the ground is, exactly as it is drawn. Zero where no land has come yet. */
  height(x, z) {
    const { cell, grid } = this, i = Math.floor(x / cell), j = Math.floor(z / cell), u = x / cell - i, v = z / cell - j, node = (a, c) => grid.get(a * 100_003 + c) ?? 0, b = node(i + 1, j), c = node(i, j + 1);
    if (u + v <= 1) { const a = node(i, j); return a + (b - a) * u + (c - a) * v; }
    const d = node(i + 1, j + 1);
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }

  #once(key) { return this.#strips.has(key) ? false : Boolean(this.#strips.add(key)); }

  /** Named surfaces, plus a few that are not made of anything the textures know. */
  surface(name) {
    this.special ??= {
      rock: stoneMaterial(random("stones")),
      pane: new THREE.MeshStandardMaterial({ color: "#2a3238", roughness: 0.18, emissive: "#ffa040", emissiveIntensity: 0 }), daylight: new THREE.MeshBasicMaterial({ color: "#dfe6e2" }), "water-dark": new THREE.MeshStandardMaterial({ color: "#141a18", roughness: 0.08 }),
      out: (() => { const c = document.createElement("canvas"); c.width = 256; c.height = 160; const g = c.getContext("2d"); g.fillStyle = "#f2ead8"; g.font = "bold 118px Georgia"; g.textAlign = "center"; g.translate(128, 118); g.rotate(-0.06); g.fillText("OUT", 0, 0); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 1 }); m.userData.isDecal = true; return m; })(),
    };
    return this.special[name] ?? this.materials.surface(name, 0.5, 0.5);
  }

  #yard(b, y) {
    b.at(y.at[0], this.height(...y.at), y.at[1], yawOf(y.dir));
    const wall = (x0, z0, x1, z1) => { const w = Math.abs(x1 - x0), d = Math.abs(z1 - z0); if (w + d > 0.1) b.box("ashlar", w || 0.35, 2.7, d || 0.35, { x: (x0 + x1) / 2 - y.w / 2, y: 0.35, z: (z0 + z1) / 2 - y.d / 2, tint: tint("#a8a28f") }); };
    const { side, slide, width } = y.gate, cut = (length, is) => (is ? [[0, slide - width / 2], [slide + width / 2, length]] : [[0, length]]);
    for (const [a, z] of cut(y.d, side === "left")) wall(0, a, 0, z);
    for (const [a, z] of cut(y.d, side === "right")) wall(y.w, a, y.w, z);
    for (const [a, z] of cut(y.w, side === "rear")) wall(a, y.d, z, y.d);
    const at = side === "rear" ? [slide, y.d] : [side === "left" ? 0 : y.w, slide], isRear = side === "rear";
    for (const h of [0.45, 0.95, 1.35]) b.box("timber", isRear ? width : 0.07, 0.12, isRear ? 0.07 : width, { x: at[0] - y.w / 2, y: h, z: at[1] - y.d / 2, tint: tint("#b08c60", 1.2) });
  }

  #bridge(b, { from, to, width }, isRoad) {
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]), w = Math.max(width, 1.4), wood = { tint: tint("#a88c66", 1.2) };
    b.at((from[0] + to[0]) / 2, Math.max(this.height(...from), this.height(...to)), (from[1] + to[1]) / 2, -Math.atan2(to[1] - from[1], to[0] - from[0]));
    if (isRoad) b.box("ashlar", long + 1, 0.4, w + 0.4, { y: -0.08 }); else for (let x = -long / 2; x < long / 2; x += 0.31) b.box("timber", 0.27, 0.07, w, { x, y: 0.09, ...wood });
    for (const z of [-1, 1]) { b.box("timber", long + 0.6, 0.09, 0.1, { y: 0.95, z: z * (w / 2 + 0.05), ...wood }); for (let x = -long / 2; x <= long / 2 + 0.01; x += long / Math.max(2, Math.round(long / 1.6))) b.box("timber", 0.1, 1.1, 0.1, { x, y: 0.45, z: z * (w / 2 + 0.05), ...wood }); }
  }

  /** Shows what has been noticed at each door, and rebuilds only what changed. */
  setMarks(list) {
    for (const { building, texts } of list) {
      const key = texts.join("|"), old = this.marked.get(building), b = this.buildings().find((x) => x.id === building);
      if (!b || old?.key === key) continue;
      if (old) this.#drop(old.group);
      const batch = new Batch((name) => this.surface(name)), group = new THREE.Group();
      batch.at(b.at[0], this.height(...b.at), b.at[1], yawOf(b.dir)); marks(batch, b, texts, random(building, "marks")); group.add(...batch.meshes()); this.root.add(group);
      this.marked.set(building, { key, group });
    }
    for (const [id, m] of this.marked) if (!list.some((x) => x.building === id)) { this.#drop(m.group); this.marked.delete(id); }
  }

  #drop(group) { group.removeFromParent(); for (const m of group.children) m.geometry.dispose(); }

  buildings() { return [...this.hexes.values()].flatMap((h) => h.buildings); }

  // --- Where one may stand ---

  /** The solid things and water close to a point, gathered once so that every step need not search the region. */
  gather(x, z) {
    const near = (p, r) => Math.hypot(p[0] - x, p[1] - z) < r, hexes = [...this.hexes.values()], seen = new Set();
    this.solid = { x, z, boxes: hexes.flatMap((h) => h.buildings).filter((b) => near(b.at, 60)), round: [], walls: hexes.flatMap((h) => h.yards).filter((y) => near(y.at, 60)), creek: [], bridges: [] };
    for (const h of hexes) {
      for (const [kind, px, pz, r] of h.scatter) if (kind !== 1 && near([px, pz], 35)) this.solid.round.push([px, pz, kind === 0 ? 0.3 : r * 0.9, kind === 0 ? "tree" : "rock"]);
      for (const p of h.places) for (const o of p.holds) if (near(o.at, 35)) this.solid.round.push([...o.at, o.r * 0.7]);
      for (const c of h.creek) c.points.slice(1).forEach((b, i) => { const a = c.points[i], key = `${a}`; if (seen.has(key) || (!near(a, 70) && !near(b, 70))) return; seen.add(key); this.solid.creek.push([a, b, c.width / 2]); });
      for (const w of h.ways) for (const b of w.bridges) if (near(b.from, 70)) this.solid.bridges.push([b.from, b.to, Math.max(b.width, 1.4) / 2]);
    }
  }
  toLine(p, a, b) { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - dx * t, p[1] - a[1] - dz * t); }
  local(b, x, z) { const dx = x - b.at[0], dz = z - b.at[1], [ux, uz] = b.dir; return [dx * ux + dz * uz, dz * ux - dx * uz]; }
  isOnBridge(x, z) { return this.solid.bridges.some(([a, b, half]) => this.toLine([x, z], a, b) < half - 0.1); }
  /** Metres from the edge of the nearest water. */
  shore(x, z) { return this.solid.creek.reduce((n, [a, b, half]) => Math.min(n, this.toLine([x, z], a, b) - half), 99); }
  isFree(x, z, centres) {
    if (Math.hypot(x - this.solid.x, z - this.solid.z) > 15) this.gather(x, z);
    const s = this.solid;
    if (!isOnLand(centres, x, z)) return false;
    if (s.boxes.some((b) => { const [i, j] = this.local(b, x, z); return Math.abs(i) < b.w / 2 + 0.6 && Math.abs(j) < b.d / 2 + 0.6; })) return false;
    if (s.walls.some((y) => { const [i, j] = this.local(y, x, z); return Math.abs(i) < y.w / 2 + 0.4 && Math.abs(j) < y.d / 2 + 0.4; })) return false;
    if (s.round.some(([px, pz, r]) => Math.hypot(px - x, pz - z) < r + 0.25)) return false;
    return this.shore(x, z) > 1.1 || this.isOnBridge(x, z);
  }
  /** What grows at a point: the kind of land if grass may, or null. */
  growth(x, z) {
    const hex = [...this.hexes.values()].find((h) => Math.hypot(h.centre[0] - x, h.centre[1] - z) < 289);
    if (!hex || this.shore(x, z) < 0.7) return null;
    if (this.solid.boxes.some((b) => { const [i, j] = this.local(b, x, z); return Math.abs(i) < b.w / 2 + 0.7 && Math.abs(j) < b.d / 2 + 0.7; })) return null;
    this.paths ??= new Map();
    const list = this.paths.get(hex.id) ?? this.paths.set(hex.id, hex.ways.flatMap((w) => w.points.slice(1).map((b, i) => [w.points[i], b, w.width / 2]))).get(hex.id);
    return list.some(([a, b, half]) => Math.abs(a[0] - x) < 60 && Math.abs(a[1] - z) < 60 && this.toLine([x, z], a, b) < half + 0.35) ? null : hex.kind;
  }
}

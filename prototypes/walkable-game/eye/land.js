// The ground, creek, roads and buildings, one hex at a time as the player comes near.
import * as THREE from "three";
import { Batch } from "/lib/build.js";
import { entrance, stand } from "./delves.js";
import { CLIFF, ROCK, SNOWS } from "./heights.js";
import { house, marks, tint, yawOf } from "./houses.js";
import { drifts, panels, plates } from "./hull.js";
import { random } from "./random.js";
import { stoneMaterial } from "./stones.js";
import { thing } from "./things.js";

const ACROSS = 500, FORGET = 1300, MOST = 600_000, WET = 0.15, PATIENCE = 10_000;
const SPAN = 600, PIXELS = 1400, TILE = 0.28, BED = -0.7;

/** The bare ground by the sea and round a lake. */
const SAND = "#b9aa86";

/** What a street may be made of besides dirt and cobbles, and the pattern that shows it. */
const PAVED = { ashlar: "ashlar", plaster: "plaster", metal: "iron" };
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
  const shade = (kind) => new THREE.Color(look.ground[kind] ?? SAND), near = [0, 1, 2, 3, 4, 5].map((i) => { const a = (i * Math.PI) / 3, d = [Math.cos(a), Math.sin(a)], n = hex.neighbours.find((o) => (o.centre[0] - hex.centre[0]) * d[0] + (o.centre[1] - hex.centre[1]) * d[1] > 400); return shade(n?.kind ?? hex.kind); }), low = hex.isShore ? 0 : hex.pool?.level ?? -1000;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { mask: { value: (m.userData.mask = maskOf(hex)) }, sand: { value: new THREE.Color(SAND) }, low: { value: low }, mudMap: { value: mud.map }, cobbleMap: { value: (tiles[look.street] ?? cobble).map }, own: { value: shade(hex.kind) }, near: { value: near }, centre: { value: new THREE.Vector2(...hex.centre) } });
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vGround; varying float vHigh; varying vec3 vUp;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvGround = position.xz; vHigh = position.y; vUp = normal;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vGround; varying float vHigh; varying vec3 vUp; uniform vec3 sand; uniform float low; uniform sampler2D mask, mudMap, cobbleMap; uniform vec3 own; uniform vec3 near[6]; uniform vec2 centre;")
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
        ${hex.isHigh ? ROCK : ""}
        float soil = smoothstep(0.25, 0.75, laid.r + (mudAt.a - grassAt.a) * 0.5 + (patchy - 0.62) * 0.5), stone = smoothstep(0.3, 0.7, laid.g + (stoneAt.a - 0.5) * 0.4);
        vec3 c = mix(turf, mudAt.rgb * 2.6, soil); c = mix(c, stoneAt.rgb * 2.1, stone);
        c = mix(c, mudAt.rgb * sand * 5.0, smoothstep(2.2, 0.7, vHigh - low + (patchy - 0.5) * 1.2));
        ${hex.isHigh ? SNOWS : ""}
        diffuseColor.rgb *= c * (0.75 + 0.5 * broad);`);
  };
  // Two pieces of land with different ground are not drawn by one program.
  m.customProgramCacheKey = () => (hex.isHigh ? "high" : "low");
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
/** Inside one of the hexes, corners and all. */
export const isOnLand = (centres, x, z) => [...centres].some(({ centre: [cx, cz] }) => { const i = x - cx, j = z - cz; return Math.max(Math.abs(i), Math.abs(i / 2 + j * SLANT), Math.abs(i / 2 - j * SLANT)) <= 250.05; });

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
  hexes = new Map(); revs = new Map(); grid = new Map(); cell = 5; #asked = new Set(); #strips = new Set();
  constructor(scene, materials, look) {
    Object.assign(this, { scene, materials, look, root: new THREE.Group(), marked: new Map(), smoke: [] });
    scene.add(this.root);
    // The textures were made for a darker place.
    for (const [name, k] of [["timber", 2.3], ["slate", 1.5], ["iron", 1.8], ["peat", 2], ["thatch", 1.25], ["ashlar", 1.15]]) materials.surface(name, 0.5, 0.5).color.setScalar(k);
    this.tiles = { grass: materials.tile("grass", 0.25, 0.25), mud: materials.tile("mud", 0.5, 0.5), cobble: materials.tile("cobble", 0.5, 0.5) };
    if (look.closed && look.closed.wall) { const c = look.closed, floor = PAVED[c.floor] ?? c.floor; this.tiles.grass = materials.tile(floor === "timber" || floor === "iron" || floor === "ashlar" || floor === "plaster" ? floor : "cobble", 0.25, 0.25); this.hull = Object.fromEntries(["wall", "roof"].map((k) => { const m = this.surface(c[k]).clone(); m.color.multiply(new THREE.Color(c[`${k}Tint`])); m.vertexColors = false; m.side = THREE.DoubleSide; return [k, m]; })); }
    // What was built, and not dug, has plates and panels.
    if (look.closed?.wall === "metal") { const deck = plates(58); Object.assign(this.tiles, { grass: deck, mud: plates(74) }); this.hull.wall = panels(look.closed.wallTint, look.closed.line ?? "#a8452f"); this.isBuilt = true; }
    if (look.isDrifted) { const bare = drifts(look.isDrifted); Object.assign(this.tiles, { grass: bare, mud: bare }); }
    if (this.isBuilt) this.tiles[look.street] = plates(88); else if (PAVED[look.street]) this.tiles[look.street] ??= materials.tile(PAVED[look.street], 0.5, 0.25);
    this.water = materials.water(); this.water.color.set("#4d5f58"); this.water.opacity = 0.8;
    this.foam = new THREE.MeshStandardMaterial({ color: "#e8eef0", roughness: 0.6, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
    this.bank = materials.surface("mud", 0.5, 0.75).clone(); this.bank.vertexColors = false; this.bank.color.set("#b8a88c"); this.bank.side = THREE.DoubleSide;
  }

  /** Fetches the hexes near a point that are not here yet. Resolves true when something was added. */
  async load(centres, x, z) {
    // What each piece should be like by now, whichever load it was that asked for it.
    for (const h of centres) this.revs.set(h.id, h.rev ?? "");
    if (this.revs.size > 400) for (const id of this.revs.keys()) if (!this.hexes.has(id) && !centres.some((h) => h.id === id)) this.revs.delete(id);
    const isOld = (h) => { const has = this.hexes.get(h.id); return Boolean(has) && (has.rev ?? "") !== (h.rev ?? ""); }, wanted = centres.filter((h) => (!this.#asked.has(h.id) || isOld(h)) && Math.hypot(h.centre[0] - x, h.centre[1] - z) < 560).sort((a, b) => Math.hypot(a.centre[0] - x, a.centre[1] - z) - Math.hypot(b.centre[0] - x, b.centre[1] - z));
    let added = false;
    this.#forget(x, z);
    for (const h of wanted) {
      const { id } = h, isAgain = isOld(h);
      // Two loads may run at once, and the other may have got to it first.
      if (this.#asked.has(id) && !isAgain) continue;
      this.#asked.add(id);
      // Whatever goes wrong, this piece can be asked for again.
      const hex = await fetch(`/land/${id}${this.query ?? ""}`, { signal: AbortSignal.timeout(PATIENCE) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (!hex) { if (!isAgain) this.#asked.delete(id); continue; }
      // What has changed takes the place of what was there, and nobody is left without ground meanwhile.
      const has = this.hexes.get(id), now = this.revs.get(id) ?? "";
      if (has && ((has.rev ?? "") === now || (hex.rev ?? "") !== now)) continue;
      // An answer from before the last change is no good to anybody, and is asked for again.
      if (!has && (hex.rev ?? "") !== now) { this.#asked.delete(id); continue; }
      if (has) { this.#remove(id, has); this.#asked.add(id); }
      this.#build(hex); added = true;
      // One piece a frame, but a tab out of sight has no frames and must not wait for them.
      await new Promise((done) => { requestAnimationFrame(done); setTimeout(done, 100); });
    }
    return added;
  }

  /** Land left far behind is taken down again, or a long walk would fill the machine. It comes back the same. */
  #forget(x, z) {
    for (const [id, hex] of this.hexes) {
      if (Math.hypot(hex.centre[0] - x, hex.centre[1] - z) < FORGET) continue;
      this.#remove(id, hex);
    }
    if (this.grid.size > MOST) { this.grid.clear(); for (const hex of this.hexes.values()) this.#note(hex); }
  }
  #remove(id, hex) {
    {
      this.#drop(hex.group); hex.turf.material.userData.mask?.dispose(); hex.turf.material.dispose();
      for (const key of hex.keys) this.#strips.delete(key);
      for (const b of hex.buildings) { const m = this.marked.get(b.id); if (m) { this.#drop(m.group); this.marked.delete(b.id); } }
      this.smoke = this.smoke.filter((b) => !hex.buildings.includes(b)); this.paths?.delete(id); this.hexes.delete(id); this.#asked.delete(id);
    }
  }
  #note({ ground: { i0, j0, n, h } }) { for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) this.grid.set((i0 + i) * 4_000_037 + j0 + j, h[j * n + i] / 100); }

  #build(hex) {
    this.hexes.set(hex.id, hex); hex.group = new THREE.Group(); hex.keys = []; this.root.add(hex.group);
    const isAfloat = this.closed?.isAfloat, ground = new THREE.Mesh(this.#turf(hex), groundMaterial(hex, this.tiles, this.look)); ground.receiveShadow = true; hex.turf = ground; if (!isAfloat) hex.group.add(ground);
    const height = (x, z) => this.height(x, z);

    const batch = new Batch((name) => this.surface(name));
    for (const b of hex.buildings) { batch.at(b.at[0], height(...b.at), b.at[1], yawOf(b.dir)); if (b.form) { entrance(batch, b, random(b.id)); if (b.hasStand) stand(batch, b); continue; } house(batch, b, this.look.buildings[b.kind] ?? Object.values(this.look.buildings)[0], random(b.id)); if ((this.look.buildings[b.kind]?.chimneys ?? 0) > 0) this.smoke.push(b); }
    for (const y of hex.yards) this.#yard(batch, y);
    for (const p of hex.places) for (const h of p.holds) { batch.at(h.at[0], height(...h.at), h.at[1], random(h.kind, h.at[0]).between(0, 3)); thing(batch, h.kind, h.r * 2, h.r * 1.6, random(h.kind, h.at[1])); }
    if (isAfloat) this.#deck(hex, batch); else if (hex.walls) this.#halls(hex, batch);
    // A bridge or a stretch of creek belongs to the hex its middle is in, whose heights are here already.
    const isOurs = (x, z) => isOnLand([hex], x, z);
    for (const w of hex.ways) for (const b of w.bridges) if (isOurs((b.from[0] + b.to[0]) / 2, (b.from[1] + b.to[1]) / 2) && this.#once(hex, `bridge${b.from}`)) this.#bridge(batch, b, w.road);
    for (const m of batch.meshes()) hex.group.add(m); this.#stillWater(hex);
    for (const c of hex.creek) for (const points of stretches(c.points, isOurs)) {
      const half = c.width / 2, bed = new THREE.Mesh(strip(points, [[-half - 1.2, -0.12, "ground"], [-half - 0.38, -0.03, "ground"], [-half + 0.05, 0.03, "water"], [-half + 0.6, BED, "water"], [half - 0.6, BED, "water"], [half - 0.05, 0.03, "water"], [half + 0.38, -0.03, "ground"], [half + 1.2, -0.12, "ground"]], height), this.bank), top = new THREE.Mesh(strip(points, [[-half - 0.15, 0, "water"], [half + 0.15, 0, "water"]], height, 0.16), this.water);
      bed.receiveShadow = top.receiveShadow = true; hex.group.add(bed, top);
      // Where it falls it is white.
      if (hex.isHigh) for (let i = 1; i < points.length; i++) { const a = points[i - 1], b = points[i], drop = (a[2] - b[2]) / (Math.hypot(a[0] - b[0], a[1] - b[1]) || 1); if (drop > 0.22) hex.group.add(new THREE.Mesh(strip([a, b], [[-half * 0.9, 0.05, "water"], [-half * 0.3, 0.13, "water"], [half * 0.35, 0.1, "water"], [half * 0.9, 0.05, "water"]], height, 0.16), this.foam)); }
    }
  }
  /** The open sea, and in the middle of it all there is to stand on: a small boat, or timbers lashed together. */
  #deck(hex, batch) {
    const [cx, cz] = hex.centre, sea = new THREE.Mesh(new THREE.CircleGeometry(ACROSS / Math.sqrt(3) + 0.2, 6, Math.PI / 6).rotateX(-Math.PI / 2).translate(cx, -0.75, cz), this.water), uv = sea.geometry.attributes.uv, at = sea.geometry.attributes.position; for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) * 0.05, at.getZ(i) * 0.05); hex.group.add(sea);
    if (cx || cz) return;
    const [x0, z0] = hex.walls[0].map((v) => v / 100), long = -x0 * 2, wide = -z0 * 2, wood = (shade, k = 1.2) => ({ tint: tint(shade, k) }), isRaft = this.means !== "boat"; batch.at(0, 0, 0, 0);
    if (isRaft) { for (let z = z0 + 0.25; z < -z0; z += 0.5) batch.tube("timber", 0.24, 0.24, long + ((z * 7) % 1) * 0.6, { y: -0.24, z, rz: Math.PI / 2, sides: 9, ...wood("#a5865c") }); for (const x of [-long * 0.36, 0, long * 0.36]) batch.box("timber", 0.3, 0.14, wide + 0.3, { x, y: 0.03, ...wood("#7b6242") }); batch.tube("timber", 0.06, 0.08, 4.2, { x: -long * 0.36, y: 2.1, z: 0, ...wood("#8a6d49") }).tube("timber", 0.04, 0.05, 2.6, { x: -long * 0.36, y: 3.7, z: 0, rx: Math.PI / 2, ...wood("#8a6d49") }); this.#sail(hex, [-long * 0.36 + 0.1, 3.65, -1.2, -long * 0.36 + 0.1, 3.65, 1.2, -long * 0.36 + 0.45, 1.5, -1.1, -long * 0.36 + 0.1, 3.65, 1.2, -long * 0.36 + 0.45, 1.5, 1.1, -long * 0.36 + 0.45, 1.5, -1.1]); return; }
    for (let z = z0 + 0.14; z < -z0; z += 0.29) batch.box("timber", long - Math.abs(z) * 0.9, 0.08, 0.27, { y: -0.04, z, ...wood("#b08f64") });
    for (const s of [-1, 1]) { batch.box("timber", long - 1.6, 0.75, 0.12, { y: 0.1, z: s * (wide / 2 + 0.02), ...wood("#6d4f35") }).box("timber", long - 1.4, 0.09, 0.2, { y: 0.52, z: s * (wide / 2 + 0.02), ...wood("#8f6e4a") }); batch.box("timber", 0.14, 0.75, wide * 0.86, { x: s * (long / 2 - 0.35), y: 0.1, ...wood("#6d4f35") }); }
    batch.tube("timber", 0.08, 0.13, 7.4, { x: 1, y: 3.7, ...wood("#93744e") }).tube("timber", 0.05, 0.06, 4.4, { x: -1.1, y: 1.15, rz: Math.PI / 2, ...wood("#93744e") });
    this.#sail(hex, [0.9, 1.25, 0, -3.2, 1.25, 0.25, 0.9, 7.1, 0]);
  }
  #sail(hex, at) { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: "#e4d9be", roughness: 1, side: THREE.DoubleSide })); m.castShadow = true; hex.group.add(m); }
  /** The walls of a closed place, its roof, and the lamps along its ways. */
  #halls(hex, batch) {
    const { ceiling, rough } = this.closed, top = (x, z) => ceiling + (rough ? 1.6 * Math.sin(x * 0.21 + Math.sin(z * 0.13) * 2) * Math.cos(z * 0.17) : 0), at = [], uv = [];
    let run = 0; for (const [a, b, c, d] of hex.walls) {
      const [x0, z0, x1, z1] = [a / 100, b / 100, c / 100, d / 100], long = Math.hypot(x1 - x0, z1 - z0), h0 = top(x0, z0) + 0.3, h1 = top(x1, z1) + 0.3, turn = (Math.round(Math.atan2(z1 - z0, x1 - x0) / (Math.PI / 4)) * Math.PI) / 4, along = (x, z) => (x * Math.cos(turn) + z * Math.sin(turn)) * 0.25, u0 = along(x0, z0), u1 = along(x1, z1), v = this.isBuilt ? 1 / ceiling : 0.25;
      // A rib every few metres holds the roof up.
      if (this.isBuilt && (run += long) > 5.5) { run = 0; batch.at(x0, 0, z0, -Math.atan2(z1 - z0, x1 - x0)); batch.box("metal", 0.5, ceiling, 0.34, { y: ceiling / 2, tint: tint(this.look.closed.wallTint, 0.75) }).box("metal", 0.72, 0.5, 0.5, { y: 0.25, tint: tint("#4c5154") }).box("metal", 0.72, 0.4, 0.6, { y: ceiling - 0.2, tint: tint("#4c5154") }); }
      at.push(x0, -0.6, z0, x1, -0.6, z1, x1, h1, z1, x0, -0.6, z0, x1, h1, z1, x0, h0, z0); uv.push(u0, 0, u1, 0, u1, h1 * v, u0, 0, u1, h1 * v, u0, h0 * v);
    }
    const mesh = (at, uv, material) => { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); const m = new THREE.Mesh(g, material); hex.group.add(m); return m; };
    mesh(at, uv, this.hull.wall);
    const [cx, cz] = hex.centre, step = rough ? 5 : 50, over = [], laid = []; for (let x = cx - 300; x < cx + 300; x += step) for (let z = cz - 300; z < cz + 300; z += step) { if (!isOnLand([{ centre: [cx, cz] }], x + step / 2, z + step / 2)) continue; for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { const px = x + i * step, pz = z + j * step; over.push(px, top(px, pz), pz); laid.push(px * 0.25, pz * 0.25); } }
    mesh(over, laid, this.hull.roof);
    if (this.look.closed?.isUnlit) return;
    // A strip of light every few metres along the ways, or a lamp on a chain where the roof was dug.
    for (const w of hex.ways) { let left = 0; w.points.slice(1).forEach((b, i) => { const a = w.points[i], long = Math.hypot(b[0] - a[0], b[1] - a[1]), yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]); for (let s = left; s < long; s += w.road ? 11 : 16) { const x = a[0] + ((b[0] - a[0]) * s) / long, z = a[1] + ((b[1] - a[1]) * s) / long; if (!isOnLand([hex], x, z)) continue; batch.at(x, top(x, z), z, yaw); if (rough) batch.box("iron", 0.03, 2.2, 0.03, { y: -1.1, tint: tint("#555") }).box("lamp", 0.34, 0.42, 0.34, { y: -2.4 }); else batch.box("lamp", 3.2, 0.08, 0.36, { y: -0.1 }).box("iron", 3.5, 0.12, 0.6, { y: -0.02, tint: tint("#8a8f94") }); } left = (left + (w.road ? 11 : 16) * Math.ceil((long - left) / (w.road ? 11 : 16))) - long; if (!(left >= 0)) left = 0; }); }
  }
  /** A lake lies as flat as the sea, and the ground dips under both. */
  #stillWater(hex) {
    const lay = (geometry, [x, z], level) => {
      geometry.rotateX(-Math.PI / 2); geometry.translate(x, level, z);
      const at = geometry.attributes.position, uv = geometry.attributes.uv; for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) * 0.16, at.getZ(i) * 0.16);
      const top = new THREE.Mesh(geometry, this.water); top.receiveShadow = true; hex.group.add(top);
    };
    if (hex.pool) lay(new THREE.CircleGeometry(hex.pool.reach, 48), hex.pool.at, hex.pool.level);
    if (hex.isShore) lay(new THREE.CircleGeometry(ACROSS / Math.sqrt(3), 6, Math.PI / 6), hex.centre, 0);
  }

  /** The ground of one hex as squares of two triangles, on the heights the server sends. */
  #turf(hex) {
    const { cell, i0, j0, n } = hex.ground, [cx, cz] = hex.centre, slot = new Map(), at = [], uv = [], normal = [], index = [];
    this.cell = cell;
    this.#note(hex);
    const node = (i, j) => this.grid.get(i * 4_000_037 + j), corner = (i, j) => {
      const key = i * 4_000_037 + j;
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
    const { cell, grid } = this, i = Math.floor(x / cell), j = Math.floor(z / cell), u = x / cell - i, v = z / cell - j, node = (a, c) => grid.get(a * 4_000_037 + c) ?? 0, b = node(i + 1, j), c = node(i, j + 1);
    if (u + v <= 1) { const a = node(i, j); return a + (b - a) * u + (c - a) * v; }
    const d = node(i + 1, j + 1);
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }

  /** How steep the ground is there, triangle by triangle, as the game reckons it. */
  slope(x, z) {
    const { cell, grid } = this, i = Math.floor(x / cell), j = Math.floor(z / cell), node = (a, c) => grid.get(a * 4_000_037 + c) ?? 0, b = node(i + 1, j), c = node(i, j + 1);
    if (x / cell - i + z / cell - j <= 1) { const a = node(i, j); return Math.hypot(b - a, c - a) / cell; }
    const d = node(i + 1, j + 1); return Math.hypot(d - c, d - b) / cell;
  }
  highAt(x, z) { return this.closed || this.isBare ? null : [...this.hexes.values()].find((h) => h.isHigh && isOnLand([h], x, z)) ?? null; }
  /** On the face of a cliff. A way or a bridge is never one. */
  isCliff(x, z) { if (this.slope(x, z) <= CLIFF) return false; return Boolean(this.highAt(x, z)) && !this.isOnBridge(x, z) && !this.#lines(x, z).some(([a, b, half]) => this.toLine([x, z], a, b) <= half); }
  /** The ways that pass near a point, those of every piece of land about it. */
  #lines(x, z) { const all = (this.lined ??= new Map()), key = `${Math.floor(x / 40)},${Math.floor(z / 40)},${this.hexes.size}`; if (!all.has(key)) { if (all.size > 200) all.clear(); all.set(key, [...this.hexes.values()].flatMap((h) => h.ways).flatMap((w) => w.points.slice(1).map((b, i) => [w.points[i], b, w.width / 2])).filter(([a, b]) => Math.min(a[0], b[0]) < x + 50 && Math.max(a[0], b[0]) > x - 50 && Math.min(a[1], b[1]) < z + 50 && Math.max(a[1], b[1]) > z - 50)); } return all.get(key); }

  #once(hex, key) { if (this.#strips.has(key)) return false; hex.keys.push(key); return Boolean(this.#strips.add(key)); }

  /** A surface with the pattern of another and a finish of its own. */
  #like(name, finish, k) { const m = this.materials.surface(name, 0.5, 0.5).clone(); Object.assign(m, finish); m.color.setScalar(k); return m; }
  /** Named surfaces, plus a few that are not made of anything the textures know. */
  surface(name) {
    this.special ??= {
      rock: stoneMaterial(random("stones")), glow: new THREE.MeshBasicMaterial({ vertexColors: true }), plastic: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38 }), lamp: new THREE.MeshStandardMaterial({ color: "#d8cfae", roughness: 0.2, emissive: "#ffb964", emissiveIntensity: 0.15 }),
      metal: this.#like("iron", { metalness: 0.15, roughness: 0.5, map: null }, 0.95), stucco: this.#like("plaster", { roughness: 0.95, map: null }, 0.95), tile: this.#like("slate", { roughness: 0.85 }, 1.7),
      pane: new THREE.MeshStandardMaterial({ color: "#2a3238", roughness: 0.18, emissive: "#ffa040", emissiveIntensity: 0 }), daylight: new THREE.MeshBasicMaterial({ color: "#dfe6e2" }), "water-dark": new THREE.MeshStandardMaterial({ color: "#141a18", roughness: 0.08 }),
      out: (() => { const c = document.createElement("canvas"); c.width = 256; c.height = 160; const g = c.getContext("2d"); g.fillStyle = "#f2ead8"; g.font = "bold 118px Georgia"; g.textAlign = "center"; g.translate(128, 118); g.rotate(-0.06); g.fillText(this.look.painted ?? "OUT", 0, 0, 236); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 1 }); m.userData.isDecal = true; return m; })(),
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
    for (const { building, texts, drawn = texts } of list) {
      const key = drawn.join("|"), old = this.marked.get(building), b = this.buildings().find((x) => x.id === building);
      if (!b || old?.key === key) continue;
      if (old) this.#drop(old.group);
      const batch = new Batch((name) => this.surface(name)), group = new THREE.Group();
      batch.at(b.at[0], this.height(...b.at), b.at[1], yawOf(b.dir)); marks(batch, b, drawn, random(building, "marks")); for (const m of batch.meshes()) group.add(m); this.root.add(group);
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
    const hull = hexes.flatMap((h) => h.walls ?? []).filter(([a, b]) => Math.abs(a / 100 - x) < 30 && Math.abs(b / 100 - z) < 30).map((w) => w.map((v) => v / 100));
    this.solid = { x, z, hull, boxes: hexes.flatMap((h) => h.buildings).filter((b) => near(b.at, 60)), round: [], walls: hexes.flatMap((h) => h.yards).filter((y) => near(y.at, 60)), creek: [], bridges: [] };
    for (const b of hexes.flatMap((h) => h.buildings)) if (b.hasStand && near(b.at, 40)) { const i = b.front.x - b.w / 2 + 3.6, j = -b.d / 2 - 4.2, [ux, uz] = b.dir; this.solid.round.push([b.at[0] + ux * i - uz * j, b.at[1] + uz * i + ux * j, 1.15]); }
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
  /** Whether a spot lies under a lake or the sea. */
  isUnder(x, z) { const h = this.height(x, z); return [...this.hexes.values()].some((o) => (o.pool && h < o.pool.level + WET && Math.hypot(o.pool.at[0] - x, o.pool.at[1] - z) < o.pool.reach) || (o.isShore && h < WET && isOnLand([o], x, z))); }
  /** Ground one could stand on, whatever grows there: no water and no wall. */
  isDry(x, z) { return isOnLand(this.hexes.values(), x, z) && !this.isUnder(x, z) && !this.buildings().some((b) => { const [i, j] = this.local(b, x, z); return Math.abs(i) < b.w / 2 + 0.5 && Math.abs(j) < b.d / 2 + 0.5; }) && (this.shore(x, z) > 1 || this.isOnBridge(x, z)); }
  isFree(x, z) {
    if (Math.hypot(x - this.solid.x, z - this.solid.z) > 15) this.gather(x, z);
    const s = this.solid;
    if (this.closed?.isAfloat) return !s.hull.some(([a, b, c, d]) => this.toLine([x, z], [a, b], [c, d]) < 0.45) && Math.hypot(x, z) < 8;
    // Land that has not come yet cannot be walked on. It is never long in coming.
    if (!isOnLand(this.hexes.values(), x, z) || this.isUnder(x, z) || this.isCliff(x, z)) return false;
    if (s.boxes.some((b) => { const [i, j] = this.local(b, x, z); return Math.abs(i) < b.w / 2 + 0.6 && Math.abs(j) < b.d / 2 + 0.6; })) return false;
    if (s.walls.some((y) => { const [i, j] = this.local(y, x, z); return Math.abs(i) < y.w / 2 + 0.4 && Math.abs(j) < y.d / 2 + 0.4; })) return false;
    if (s.hull.some(([a, b, c, d]) => this.toLine([x, z], [a, b], [c, d]) < 0.45)) return false;
    if (s.round.some(([px, pz, r]) => Math.hypot(px - x, pz - z) < r + 0.25)) return false;
    return this.shore(x, z) > 1.1 || this.isOnBridge(x, z);
  }
  /** What grows at a point: the kind of land if grass may, or null. */
  growth(x, z) {
    if (this.closed?.isAfloat || this.isBare) return null;
    // Under a roof grass grows only where somebody lit a lamp for it.
    if (this.closed && (this.look.closed.grows ?? "farmland") !== [...this.hexes.values()].find((h) => isOnLand([h], x, z))?.kind) return null;
    const hex = [...this.hexes.values()].find((h) => Math.hypot(h.centre[0] - x, h.centre[1] - z) < 289);
    if (!hex || this.shore(x, z) < 0.7 || (hex.isShore && this.height(x, z) < 1.4) || (hex.pool && this.isUnder(x, z)) || (hex.isHigh && (this.slope(x, z) > 0.7 || this.height(x, z) > 330 + ((x * 7 + z * 3) % 90)))) return null;
    if (this.solid.boxes.some((b) => { const [i, j] = this.local(b, x, z); return Math.abs(i) < b.w / 2 + 0.7 && Math.abs(j) < b.d / 2 + 0.7; })) return null;
    this.paths ??= new Map();
    const list = this.paths.get(hex.id) ?? this.paths.set(hex.id, hex.ways.flatMap((w) => w.points.slice(1).map((b, i) => [w.points[i], b, w.width / 2]))).get(hex.id);
    return list.some(([a, b, half]) => Math.abs(a[0] - x) < 60 && Math.abs(a[1] - z) < 60 && this.toLine([x, z], a, b) < half + 0.35) || hex.kind === "sea" ? null : hex.kind;
  }
}

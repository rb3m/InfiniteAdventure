// The room the player is in. Drawn by itself, in the building's own axes: x along the front, z inwards.
import { trap } from "./traps.js";
import * as THREE from "three";
import { Batch } from "/lib/build.js";
import { pillars, props, rough } from "./delves.js";
import { tint } from "./houses.js";
import { random } from "./random.js";
import { BOARD, boardSpot, written } from "./board.js";
import { thing } from "./things.js";

const HIGH = 2.65, OAK = tint("#8a6a4a", 1.15), { PI } = Math, SLOTS = 3;
const FLAME = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.05, 0.25) });

/** The written side of a board, hung on its wall. */
function boardFace({ x, z, ry }, notice) {
  const map = new THREE.CanvasTexture(written(notice)); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(BOARD.w, BOARD.h), new THREE.MeshLambertMaterial({ map, emissive: "#ffffff", emissiveMap: map, emissiveIntensity: 0.22 }));
  face.userData.isBoard = true; face.position.set(x + Math.sin(ry) * 0.09, BOARD.y, z + Math.cos(ry) * 0.09); face.rotation.y = ry; return face;
}

export class Room {
  constructor(scene, land, look) { Object.assign(this, { scene, land, look, group: null }); this.lamps = Array.from({ length: SLOTS }, () => { const l = new THREE.PointLight("#ffc890", 0, 12, 1.6); l.castShadow = true; l.shadow.mapSize.set(512, 512); l.shadow.bias = -0.004; scene.add(l); return l; }); this.fill = new THREE.HemisphereLight("#fff", "#7a6248", 1); scene.add(this.fill); }

  /**
   * Where the sun never rises, lamps are lit in every room for as long as people are up, and the game master is told so.
   * `notice` is what a board on the wall says, { title, lines }, where journeys begin.
   */
  build(r, isDark, isLamplit = false, notice = null) {
    this.clear(); this.board = notice && boardSpot(r); this.isRough = Boolean(r.dug?.isRough && !r.dug.hasProps); this.isPlain = this.look.buildings[r.building]?.door === "plain";
    const { rect, dug } = r, style = dug ?? this.look.buildings[r.building], isCellar = r.floor === "c", high = dug?.high ?? HIGH, b = new Batch((n) => this.land.surface(n)), wall = isCellar ? ["ashlar", tint("#8f897c", 1.1)] : [style.wall, tint(style.wallTint, 1.3)], rng = random(r.id), cx = rect.x + rect.w / 2, cz = rect.y + rect.d / 2, lights = [];
    b.at(cx, 0, cz);
    const beam = /metal|plastic|iron/.test(style.wall) ? "metal" : "timber", floor = isCellar ? "cobble" : r.floor === "u" ? beam : style.floor, pave = dug ? tint(dug.floorTint, 1.2) : tint("#ffffff", floor === "timber" ? 1.5 : 1.35);
    b.box(floor, rect.w, 0.1, rect.d, { y: -0.05, tint: pave }).box(dug ? dug.roof : isCellar ? "ashlar" : beam, rect.w, 0.08, rect.d, { y: high + 0.04, tint: dug ? tint(dug.roofTint, 1.1) : tint("#d8c8ac") });
    for (const s of [-1, 1]) b.box(wall[0], rect.w + 0.3, high, 0.15, { y: high / 2, z: s * (rect.d / 2 + 0.075), tint: wall[1] }).box(wall[0], 0.15, high, rect.d, { x: s * (rect.w / 2 + 0.075), y: high / 2, tint: wall[1] });
    const isWide = rect.w >= rect.d, span = isWide ? rect.w : rect.d;
    if (dug) { b.at(0, 0, 0); if (dug.isRough) rough(b, r, high, rng); if (dug.hasProps) props(b, r, high); b.at(cx, 0, cz); }
    if (!isCellar && !dug) for (let t = -span / 2 + 0.8; t < span / 2; t += 1.5) b.box(beam, isWide ? 0.17 : rect.w, 0.17, isWide ? rect.d : 0.17, { x: isWide ? t : 0, y: HIGH - 0.09, z: isWide ? 0 : t, tint: beam === "metal" ? tint("#7d8488") : OAK });
    this.boxes = []; this.ways = [];
    for (const f of r.furniture) {
      const x = f.x + f.w / 2, z = f.y + f.d / 2, own = [];
      // Its back goes to the nearest wall.
      const gaps = [f.y - rect.y, f.x - rect.x, rect.y + rect.d - f.y - f.d, rect.x + rect.w - f.x - f.w], side = gaps.indexOf(Math.min(...gaps)), ry = [0, PI / 2, PI, -PI / 2][side], isTurned = side % 2 === 1;
      b.at(x, 0, z, ry); thing(b, f.kind, isTurned ? f.d : f.w, isTurned ? f.w : f.d, random(r.id, f.kind), own, f.box?.hasLid && f.box.state === "open");
      for (const l of own) lights.push({ ...l, x: x + l.x * Math.cos(ry) + l.z * Math.sin(ry), z: z - l.x * Math.sin(ry) + l.z * Math.cos(ry) });
      if (!/hanging|rope|floorboards|rack/.test(f.kind)) this.boxes.push([f.x - 0.2, f.y - 0.2, f.x + f.w + 0.2, f.y + f.d + 0.2]);
    }
    for (const t of r.traps ?? []) if (!t.isHid) trap(b, t);
    for (const w of r.ways) this.#way(b, w, rect, rng);
    if (dug?.isGreat && !dug.isRough) { b.at(0, 0, 0); this.boxes.push(...pillars(b, { ...r, furniture: [...r.furniture, ...(r.traps ?? []).map((t) => t.rect)] }, high)); }
    if (!isCellar && !dug && style.windows !== "none") this.#windows(b, r, rect);
    if (this.board) { const { x, z, ry } = this.board; b.at(x, 0, z, ry).box("timber", BOARD.w + 0.14, BOARD.h + 0.14, 0.06, { y: BOARD.y, z: 0.05, tint: OAK }); }
    this.group = new THREE.Group(); this.group.add(...b.meshes()); if (this.board) this.group.add(boardFace(this.board, notice)); this.scene.add(this.group);
    // No candle is added to a dark room: the game master would not know of it. The player has a lantern.
    this.fires = lights; this.isLit = !isDark && !isCellar && !dug;
    lights.forEach((l) => { const f = new THREE.Mesh(new THREE.ConeGeometry(l.power > 4 ? 0.13 : 0.025, l.power > 4 ? 0.38 : 0.08, 7), FLAME); f.position.set(l.x, l.y, l.z); this.group.add(f); l.fire = f; });
    this.lamps.forEach((l, i) => { const f = lights[i]; l.userData.power = f ? f.power * 1.05 : 0; if (f) l.position.set(f.x, f.y + 0.25, f.z + 0.12); });
    const isLampy = isLamplit && !isCellar; this.fill.intensity = this.isLit ? 2.6 : isLampy ? 1.7 : 0.55; this.fill.color.set(this.isLit ? "#e4e8e6" : isLampy ? "#ffd9a4" : "#8090b0");
    // Under the ground there is only what comes in by the entrance.
    if (dug) { this.fill.intensity = dug.isLamplit ? 1.1 : dug.isLit ? 1.5 : dug.isMouth ? 0.35 : 0.14; this.fill.color.set(dug.isLamplit ? "#ffd9a4" : dug.isLit ? "#d5dde0" : "#8090b0"); }
    this.rect = rect;
  }

  #way(b, w, rect, rng) {
    if (w.cls === "stair") { this.#stair(b, w, rect); return; }
    const [x, z] = w.at, ry = w.upright ? (Math.abs(x - rect.x) < 0.3 ? PI / 2 : -PI / 2) : (Math.abs(z - rect.y) < 0.3 ? 0 : PI), inX = Math.sin(ry), inZ = Math.cos(ry), isOpen = w.state === "open";
    b.at(x, 0, z, ry);
    if (/curtain/.test(w.kind)) for (let i = 0; i < 9; i++) b.tube("cloth", 0.07, 0.08, 1.95, { x: -0.44 + i * 0.11, y: 0.98, z: 0.07, sides: 8, tint: tint("#7a4038", 1.5) });
    else {
      b.box(w.isGap && w.isFront ? "daylight" : "soot", w.isGap ? 1.3 : 0.98, w.isGap ? 2.15 : 1.95, 0.02, { y: w.isGap ? 1.08 : 0.98, z: 0.012 });
      if (w.isGap) { this.ways.push({ ...w, x: x + inX * 0.1, z: z + inZ * 0.1, stand: [x + inX * 0.95, z + inZ * 0.95], yaw: ry + PI }); if (this.isRough) return; } else if (isOpen) b.box("timber", 0.06, 1.93, 0.92, { x: -0.48, y: 0.97, z: 0.46, tint: tint("#a07a50", 1.25) });
      else { b.box("timber", 0.98, 1.95, 0.07, { y: 0.98, z: 0.045, tint: tint(w.cls === "tunnel" ? "#6b6458" : "#a07a50", 1.25) }); if (!this.isPlain) for (const y of [0.42, 1.52]) b.box("iron", 0.8, 0.07, 0.09, { y, z: 0.05, tint: tint("#fff", 1.4) }); if (!this.isPlain) b.ball("iron", 0.04, { x: 0.36, y: 1, z: 0.12, tint: tint("#fff", 1.4) }); if (w.state === "locked") b.box(this.isPlain ? "copper" : "iron", 0.16, 0.2, 0.05, { x: 0.36, y: 0.88, z: 0.1, tint: tint("#d8b060", 1.6) }); }
    }
    for (const dx of [-0.57, 0.57]) b.box("timber", 0.15, 2.05, 0.13, { x: dx, y: 1.02, z: 0.05, tint: OAK });
    b.box("timber", 1.3, 0.16, 0.13, { y: 2.08, z: 0.05, tint: OAK });
    if (!w.isGap) this.ways.push({ ...w, x: x + inX * 0.1, z: z + inZ * 0.1, stand: [x + inX * 0.95, z + inZ * 0.95], yaw: ry + PI });
  }

  #stair(b, w, rect) {
    const { x, y, w: sw, d: sd } = w.rect, isUp = w.where === "up", isX = sw >= sd, long = isX ? sw : sd, wide = isX ? sd : sw, n = Math.max(5, Math.round(long / 0.26));
    b.at(x + sw / 2, 0, y + sd / 2, isX ? 0 : -PI / 2);
    if (isUp) for (let i = 0; i < n; i++) { const h = ((i + 1) / n) * HIGH; b.box("timber", long / n + 0.03, 0.05, wide * 0.92, { x: -long / 2 + ((i + 0.5) * long) / n, y: h, tint: tint("#c09a6c", 1.3) }).box("timber", 0.03, HIGH / n, wide * 0.92, { x: -long / 2 + (i * long) / n, y: h - HIGH / n / 2, tint: OAK }); for (const s of [-1, 1]) b.box("timber", Math.hypot(long, HIGH), 0.24, 0.06, { y: HIGH / 2 + 0.02, z: s * wide * 0.47, rz: Math.atan2(HIGH, long), tint: OAK }); }
    else { b.box("soot", long, 0.02, wide, { y: 0.012 }); for (const s of [-1, 1]) b.box("timber", long, 0.75, 0.07, { y: 0.38, z: s * wide * 0.5, tint: OAK }); for (let i = 0; i < 3; i++) b.box("timber", long / n, 0.03, wide * 0.9, { x: -long / 2 + ((i + 0.5) * long) / n, y: 0.03 + (2 - i) * 0.03, tint: tint("#c09a6c", 1.1 - i * 0.3) }); }
    // Stand beside it, on whichever side has room.
    const cx = x + sw / 2, cz = y + sd / 2, inside = ([px, pz]) => px > rect.x + 0.4 && px < rect.x + rect.w - 0.4 && pz > rect.y + 0.4 && pz < rect.y + rect.d - 0.4, stand = [[cx, y + sd + 0.6], [cx, y - 0.6], [x + sw + 0.6, cz], [x - 0.6, cz]].find(inside) ?? [rect.x + rect.w / 2, rect.y + rect.d / 2];
    this.boxes.push([x - 0.15, y - 0.15, x + sw + 0.15, y + sd + 0.15]);
    this.ways.push({ ...w, x: cx, z: cz, stand, yaw: Math.atan2(cx - stand[0], cz - stand[1]) + 0 });
  }

  /** On outside walls, wherever no door is. */
  #windows(b, r, rect) {
    const walls = [[rect.y < 0.1, false, 0, rect.y], [rect.y + rect.d > r.d - 0.1, false, PI, rect.y + rect.d], [rect.x < 0.1, true, PI / 2, rect.x], [rect.x + rect.w > r.w - 0.1, true, -PI / 2, rect.x + rect.w]];
    for (const [isOuter, upright, ry, at] of walls) {
      if (!isOuter) continue;
      const from = upright ? rect.y : rect.x, long = upright ? rect.d : rect.w, n = Math.max(1, Math.floor(long / 3));
      for (let i = 0; i < n; i++) {
        const t = from + ((i + 0.5) * long) / n;
        if (this.board && this.board.upright === upright && Math.abs(this.board.wall - at) < 0.3 && Math.abs(this.board.t - t) < BOARD.w / 2 + 0.6) continue;
        if (r.ways.some((w) => w.at && w.upright === upright && Math.abs((upright ? w.at[0] : w.at[1]) - at) < 0.3 && Math.abs((upright ? w.at[1] : w.at[0]) - t) < 1.1)) continue;
        if (r.furniture.some((f) => /hearth|forge|oven|loom|dresser|shelving|press|bedstead|settle|ladder/.test(f.kind) && Math.abs((upright ? f.x + f.w / 2 : f.y + f.d / 2) - at) < 1.2 && t > (upright ? f.y : f.x) - 0.5 && t < (upright ? f.y + f.d : f.x + f.w) + 0.5)) continue;
        if (r.ways.some((w) => w.rect && t > (upright ? w.rect.y : w.rect.x) - 0.4 && t < (upright ? w.rect.y + w.rect.d : w.rect.x + w.rect.w) + 0.4 && Math.abs((upright ? w.rect.x + w.rect.w / 2 : w.rect.y + w.rect.d / 2) - at) < 1.3)) continue;
        b.at(upright ? at : t, 0, upright ? t : at, ry).box("daylight", 0.75, 0.85, 0.03, { y: 1.55, z: 0.02 });
        for (const dx of [-0.42, 0, 0.42]) b.box("timber", dx ? 0.09 : 0.045, 1, 0.09, { x: dx, y: 1.55, z: 0.04, tint: OAK });
        for (const y of [1.08, 2.02]) b.box("timber", 0.95, 0.09, 0.12, { y, z: 0.05, tint: OAK });
      }
    }
  }

  isFree(x, z) { const r = this.rect; return x > r.x + 0.32 && x < r.x + r.w - 0.32 && z > r.y + 0.32 && z < r.y + r.d - 0.32 && !this.boxes.some(([a, b, c, d]) => x > a && x < c && z > b && z < d); }
  /** A free spot, near one asked for. */
  spot(x, z, taken = [], room = 1.25) { for (let r = 0; r < 9; r += 0.3) for (let k = 0; k < 12; k++) { const p = [x + Math.cos(k * 0.524) * r, z + Math.sin(k * 0.524) * r]; if (this.isFree(...p) && !taken.some((t) => Math.hypot(t[0] - p[0], t[1] - p[1]) < room)) return p; } return room > 0.7 ? this.spot(x, z, taken, room - 0.3) : [this.rect.x + this.rect.w / 2, this.rect.y + this.rect.d / 2]; }
  flicker(time) { this.lamps.forEach((l, i) => { l.intensity = l.userData.power * (0.88 + 0.1 * Math.sin(time * 9 + i * 3) + 0.07 * Math.sin(time * 23 + i)); }); for (const f of this.fires ?? []) f.fire.scale.y = 0.85 + 0.25 * Math.sin(time * 11 + f.x * 5); }
  clear() { if (!this.group) return; this.scene.remove(this.group); this.group.traverse((o) => { o.geometry?.dispose(); if (o.userData.isBoard) { o.material.map.dispose(); o.material.dispose(); } }); this.group = null; }
}

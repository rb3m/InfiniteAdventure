// Layout in, scene graph out.

import * as THREE from "three";
import { Batch } from "./build.js";
import { bore, passage, street } from "./cityscape.js";
import { Lamps } from "./lamps.js";
import { SIDES } from "./plan.js";
import { leaf, PROPS, puppet } from "./props.js";
import { fbm, hash, random, smoothstep } from "./random.js";
import { BED, LEDGE, ROOM_HEIGHT, TUNNEL, WATER } from "./layout.js";

const BEYOND = 55;
// Candlelight seen from outside, the last of the dusk seen from inside.
const PANE = { out: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 0.5, 0.15) }), in: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.10, 0.13, 0.19) }) };
// Surfaces that are not made of anything the materials know.
const SPECIAL = {
  lit: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.95, 0.48, 0.14) }),
  glass: new THREE.MeshStandardMaterial({ color: 0x0b0f12, roughness: 0.15 }),
};
const ROOF_RISE = 4.4, EAVE = 0.65;

export function buildScene(layout, materials) {
  const scene = new THREE.Scene(), timings = {}, dressed = new Map();
  const timed = (name, work) => { const t = performance.now(); const out = work(); timings[name] = Math.round(performance.now() - t); return out; };

  const water = materials.water();
  if (!layout.ways) {
    timed("terrain", () => scene.add(terrain(layout, materials)));
    scene.add(waterSurface(layout, water));
  }
  for (const place of layout.places) timed(place.name, () => dressed.set(place.id, dress(place, layout, materials, water)));
  for (const { group } of dressed.values()) scene.add(group);
  for (const way of layout.ways ?? []) {
    const { wear, wetness } = layout.places.find((p) => p.id === way.to);
    const batch = new Batch((name) => materials.surface(name, wear, wetness));
    passage(way, layout, batch);
    scene.add(...batch.meshes());
  }
  const allLights = () => [...dressed.values()].flatMap((d) => d.lights);
  const built = {
    scene, water, timings, lamps: new Lamps(allLights(), scene),
    people: layout.people.map((person) => stand(person, scene, materials)),
    doors: layout.doors.map((door) => hinge(door, scene, materials)),

    /** Brings the scene into line with a changed layout, rebuilding only the places that differ. */
    update(next) {
      const contents = (l, id) => JSON.stringify(l.props.filter((p) => p.place === id));
      for (const place of next.places.filter((p) => contents(next, p.id) !== contents(layout, p.id))) {
        discard(dressed.get(place.id).group);
        dressed.set(place.id, dress(place, next, materials, water));
        scene.add(dressed.get(place.id).group);
      }
      const spot = (p) => `${p.name}/${p.x}/${p.z}`, before = built.people;
      built.people = next.people.map((p) => before.find((q) => spot(q) === spot(p)) ?? stand(p, scene, materials));
      for (const gone of before.filter((p) => !built.people.includes(p))) discard(gone.group);
      for (const hung of built.doors) hung.isShut = next.doors.find((d) => d.id === hung.id).isShut;
      built.lamps.replace(allLights());
      layout = next;
    },

    /** Swings doors towards where they should be. */
    swing(dt) {
      for (const hung of built.doors) {
        const goal = hung.isShut ? 0 : hung.wide, gap = goal - hung.leaf.rotation.y;
        if (Math.abs(gap) < 0.001) continue;
        hung.leaf.rotation.y += Math.sign(gap) * Math.min(Math.abs(gap), dt * 1.3);
        if (hung.leaf.rotation.y === goal || Math.abs(goal - hung.leaf.rotation.y) < 0.001) built.lamps.redrawShadows();
      }
    },
  };
  return built;
}

function dress(place, layout, materials, water) {
  const lights = [], group = new THREE.Group();
  const batch = new Batch((name) => SPECIAL[name] ?? materials.surface(name, place.wear, place.wetness));
  SHELLS[place.archetype]?.(place, layout, batch, group, water);
  for (const prop of layout.props.filter((p) => p.place === place.id)) {
    const own = [];
    batch.at(prop.x, prop.y, prop.z, prop.yaw, prop.size);
    PROPS[prop.kind](batch, prop, random(prop.seed), { lights: own });
    if (!prop.isOut) lights.push(...own);
    if (prop.kind === "puddle") group.add(puddle(prop, layout, water));
  }
  group.add(...batch.meshes());
  return { group, lights };
}

function stand(person, scene, materials) {
  const batch = new Batch((name) => materials.surface(name, 0.5, 0.5));
  puppet(batch, person);
  const group = new THREE.Group().add(...batch.meshes());
  group.position.set(person.x, person.y, person.z);
  scene.add(group);
  return { ...person, group };
}

function hinge(door, scene, materials) {
  const { dx, dz } = SIDES[door.side], batch = new Batch((name) => materials.surface(name, 0.75, 0.5));
  // The leaf is built out from its hinge along x; the frame turns it across the way through.
  batch.at(door.width / 2, 0, 0);
  leaf(batch, door);
  const swinging = new THREE.Group().add(...batch.meshes()), frame = new THREE.Group().add(swinging);
  swinging.position.x = -door.width / 2;
  frame.position.set(door.x, door.y, door.z);
  frame.rotation.y = dx ? Math.PI / 2 : 0;
  scene.add(frame);
  const wide = (dx + dz) * (door.opensInto === "from" ? 1 : -1) * 1.75;
  swinging.rotation.y = door.isShut ? 0 : wide;
  return { id: door.id, isShut: door.isShut, leaf: swinging, wide };
}

/** Frees what a removed piece of scene was holding on the graphics card. Materials are shared, so they stay. */
function discard(group) {
  group.removeFromParent();
  group.traverse((part) => part.geometry?.dispose());
}

// --- Ground and water ------------------------------------------------------

function terrain({ limit, terrainAt, places, seed }, materials) {
  const x0 = limit.x0 - BEYOND, z0 = limit.z0 - BEYOND, step = 0.5;
  const cols = Math.ceil((limit.x1 + BEYOND - x0) / step), rows = Math.ceil((limit.z1 + BEYOND - z0) / step);
  const outdoors = places.filter((p) => p.archetype !== "room");
  const names = ["grass", ...new Set(outdoors.map((p) => p.ground).filter((g) => g !== "grass"))].slice(0, 3);
  const spill = hash(seed, "spill");

  const position = new Float32Array((cols + 1) * (rows + 1) * 3), uv = new Float32Array((cols + 1) * (rows + 1) * 2);
  const blend = new Float32Array(position.length), index = [];
  for (let r = 0, i = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++, i++) {
      const x = x0 + c * step, z = z0 + r * step, y = terrainAt(x, z);
      position.set([x, y, z], i * 3);
      uv.set([x * 0.5, z * 0.5], i * 2);
      // Bare ground spreads raggedly out of each place, and down every bank.
      let grass = 1;
      const ragged = (fbm(spill, x * 0.35, z * 0.35) - 0.5) * 5;
      for (const place of outdoors) {
        const dx = Math.max(place.rect.x0 - x, 0, x - place.rect.x1), dz = Math.max(place.rect.z0 - z, 0, z - place.rect.z1);
        const near = 1 - smoothstep(0, 3.5, Math.hypot(dx, dz) + ragged);
        const at = names.indexOf(place.ground);
        if (at > 0) { blend[i * 3 + at] = Math.max(blend[i * 3 + at], near); grass = Math.min(grass, 1 - near); }
      }
      blend[i * 3] = grass;
      if (c < cols && r < rows) index.push(i, i + cols + 1, i + 1, i + 1, i + cols + 1, i + cols + 2);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(position, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geometry.setAttribute("blend", new THREE.BufferAttribute(blend, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const wet = outdoors.reduce((sum, p) => sum + p.wetness, 0) / outdoors.length;
  const mesh = new THREE.Mesh(geometry, materials.ground(names.map((n) => materials.tile(n, 0.75, n === "grass" ? 0.5 : wet))));
  mesh.receiveShadow = true;
  return mesh;
}

function waterSurface({ limit }, material) {
  const w = limit.x1 - limit.x0 + BEYOND, d = limit.z1 - limit.z0 + BEYOND;
  const geometry = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
  const uv = geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * 0.25, uv.getY(i) * d * 0.25);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set((limit.x0 + limit.x1) / 2, WATER, (limit.z0 + limit.z1) / 2);
  mesh.receiveShadow = true;
  return mesh;
}

function puddle(prop, { groundAt, water }, material) {
  const rng = random(prop.seed), points = [], uv = [], index = [], n = 18, rings = 3;
  const level = prop.y + 0.02;
  const put = (x, z) => { points.push(x, Math.max(level, groundAt(x, z) + 0.012), z); uv.push(x * 0.4, z * 0.4); };
  if (prop.y < water) return new THREE.Group();
  put(prop.x, prop.z);
  const wobble = Array.from({ length: n }, () => rng.between(0.45, 0.95));
  for (let r = 1; r <= rings; r++) for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI, out = ((wobble[i] + wobble[(i + 1) % n]) / 2) * (r / rings);
    put(prop.x + Math.cos(a) * out, prop.z + Math.sin(a) * out * 0.75);
  }
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    index.push(0, 1 + next, 1 + i);
    for (let r = 0; r < rings - 1; r++) {
      const [a, b] = [1 + r * n + i, 1 + r * n + next];
      index.push(a, b, a + n, b, b + n, a + n);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  return mesh;
}

// --- The built part of each kind of place ----------------------------------

const SHELLS = {
  street, quay: bore, alcove: bore, flue: bore,

  room(place, layout, batch, group) {
    const { x0, x1, z0, z1 } = place.rect, w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    batch.at(0, 0, 0);
    batch.box(place.ground, w, 0.1, d, { x: cx, y: -0.05, z: cz }).box("timber", w, 0.08, d, { x: cx, y: ROOM_HEIGHT + 0.04, z: cz });
    for (const wall of layout.walls.filter((v) => v.place === place.id)) {
      const ww = wall.x1 - wall.x0, wd = wall.z1 - wall.z0, x = (wall.x0 + wall.x1) / 2, z = (wall.z0 + wall.z1) / 2, h = wall.y1 - wall.y0;
      batch.box(wall.material, ww, h, wd, { x, y: (wall.y0 + wall.y1) / 2, z });
      const long = Math.max(ww, wd), alongX = wall.along === "x";
      for (let at = 0; at <= long + 0.01; at += long / Math.max(1, Math.round(long / 2))) {
        batch.box("timber", 0.2, h, 0.2 + 0.18, { x: alongX ? wall.x0 + at : x, y: (wall.y0 + wall.y1) / 2, z: alongX ? z : wall.z0 + at, ry: alongX ? 0 : Math.PI / 2 });
      }
      for (const y of [0.12, 1.1]) batch.box("timber", alongX ? ww : wd + 0.06, 0.14, alongX ? wd + 0.06 : ww, { x, y, z, ry: 0, ...(alongX ? {} : { ry: Math.PI / 2 }) });
      if (wall.side === "E" || wall.side === "W") for (const at of [0.3, 0.7]) glaze(batch, group, x, wall.z0 + wd * at, ww, wall.side === "E" ? 1 : -1);
    }
    for (const exit of place.exits) {
      const along = exit.side === "N" || exit.side === "S";
      batch.box("timber", along ? 1.7 : 0.4, ROOM_HEIGHT - 2.15, along ? 0.4 : 1.7, { x: exit.x, y: (ROOM_HEIGHT + 2.15) / 2, z: exit.z });
      batch.box("cobble", 1.8, 0.12, 0.9, { x: exit.x, y: -0.03, z: exit.z + 0.55 });
    }
    for (let z = z0 + 1; z < z1; z += 2) batch.box("timber", w, 0.24, 0.2, { x: cx, y: ROOM_HEIGHT - 0.12, z });
    batch.box("timber", 0.26, 0.28, d, { x: cx, y: ROOM_HEIGHT - 0.3, z: cz });

    const run = d / 2 + EAVE, slope = Math.atan2(ROOF_RISE, d / 2), length = run / Math.cos(slope) + 0.2;
    for (const side of [-1, 1]) {
      batch.box("thatch", w + 1.3, 0.42, length, {
        x: cx, y: ROOM_HEIGHT + ROOF_RISE - (run / 2) * Math.tan(slope) + 0.2, z: cz + (side * run) / 2, rx: side * slope,
      });
      const gable = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, ROOF_RISE)]);
      batch.add(new THREE.ShapeGeometry(gable), place.walls, { x: cx + side * (w / 2 + 0.02), y: ROOM_HEIGHT, z: cz, ry: Math.PI / 2 });
    }
    const hearth = layout.props.find((p) => p.place === place.id && p.kind === "hearth");
    if (hearth) batch.box(hearth.material, 1.2, 6, 0.8, { x: hearth.x, y: ROOM_HEIGHT + 3, z: hearth.z });
  },

  yard(place, layout, batch) {
    const rng = random(layout.seed, place.id, "palings");
    for (const wall of layout.walls.filter((v) => v.place === place.id)) {
      const alongX = wall.along === "x", from = alongX ? wall.x0 : wall.z0, to = alongX ? wall.x1 : wall.z1;
      const spot = (at) => (alongX ? { x: at, z: (wall.z0 + wall.z1) / 2 } : { x: (wall.x0 + wall.x1) / 2, z: at });
      batch.at(0, 0, 0);
      for (let at = from + 0.08; at < to; at += 0.19) {
        const { x, z } = spot(at), h = rng.between(1.05, 1.5);
        batch.box(wall.material, 0.15, h, 0.035, { x, y: layout.groundAt(x, z) + h / 2 - 0.1, z, ry: alongX ? 0 : Math.PI / 2, rz: rng.between(-0.05, 0.05) });
      }
      const mid = spot((from + to) / 2);
      for (const y of [0.4, 0.95]) batch.box("timber", to - from, 0.09, 0.05, { ...mid, y, ry: alongX ? 0 : Math.PI / 2 });
    }
  },

  tunnel(place, layout, batch) {
    const { x0, x1, z0, z1 } = place.rect, cz = (z0 + z1) / 2, { half, spring, deck, bodyHalf } = TUNNEL, length = x1 - x0;
    const outline = new THREE.Shape();
    outline.moveTo(-bodyHalf, BED - 1).lineTo(bodyHalf, BED - 1).lineTo(bodyHalf, deck).lineTo(-bodyHalf, deck).closePath();
    const bore = new THREE.Path();
    bore.moveTo(-half, BED - 0.5).lineTo(-half, spring).absarc(0, spring, half, Math.PI, 0, true).lineTo(half, BED - 0.5).closePath();
    outline.holes.push(bore);
    batch.at(0, 0, 0);
    batch.add(new THREE.ExtrudeGeometry(outline, { depth: length, bevelEnabled: false, curveSegments: 20 }), place.walls, { x: x0, z: cz, ry: Math.PI / 2 });
    batch.box("mud", length - 0.6, 0.06, bodyHalf * 2 - 0.1, { x: (x0 + x1) / 2, y: deck + 0.03, z: cz });
    for (const x of [x0 + 0.15, x1 - 0.15]) batch.box(place.walls, 0.35, 0.75, bodyHalf * 2, { x, y: deck + 0.35, z: cz });
    for (const side of [-1, 1]) batch.box(place.walls, length, 0.9, 0.42, { x: (x0 + x1) / 2, y: LEDGE - 0.45, z: cz + side * 1.31 });
    // Brick rings where it opens, and every few metres inside.
    for (let x = x0; x <= x1 + 0.01; x += length / 5) {
      const ring = new THREE.TorusGeometry(half + 0.05, 0.13, 6, 24, Math.PI);
      batch.add(ring, "ashlar", { x, y: spring, z: cz, ry: Math.PI / 2 });
    }
  },
};

function glaze(batch, group, x, z, thickness, outward) {
  batch.box("timber", thickness + 0.12, 0.95, 1.05, { x, y: 1.75, z });
  for (const [face, material] of [[outward, PANE.out], [-outward, PANE.in]]) {
    const pane = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.75, 0.85), material);
    pane.position.set(x + face * (thickness / 2 + 0.065), 1.75, z);
    group.add(pane);
  }
  for (const dz of [-0.14, 0.14]) batch.box("timber", thickness + 0.17, 0.75, 0.04, { x, y: 1.75, z: z + dz });
  batch.box("timber", thickness + 0.17, 0.04, 0.85, { x, y: 1.75, z });
}

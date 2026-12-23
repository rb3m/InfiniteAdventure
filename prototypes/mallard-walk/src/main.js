import * as THREE from "three";
import { BORES } from "./city.js";
import { buildLayout, fingerprint, walkAsFar } from "./layout.js";
import { Materials } from "./materials.js";
import { buildScene } from "./scene.js";
import { clamp } from "./random.js";
import { describe, heightOf, REACH, replay, surroundings } from "./story.js";

const EYE = 1.65, WALK = 2.6, RUN = 5.5, LOOK = 0.0022;
// How much sky reaches you in each kind of place.
const SKYLIGHT = { room: 0.22, tunnel: 0.5, yard: 1, waterway: 1, marsh: 1.05, street: 1, quay: 0.9, alcove: 0.9, flue: 0.8 };
const EXPOSURE = { room: 1.25, tunnel: 1.7, yard: 1.15, waterway: 1.2, marsh: 1.15, street: 1.8, quay: 2, alcove: 2.1, flue: 2.3 };

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const started = performance.now();

const worldName = query.get("world") === "city" ? "city" : "mallard";
const world = await (await fetch(`worlds/${worldName}/world.json`)).json();
if (query.has("seed")) world.seed = Number(query.get("seed"));
let layout = buildLayout(world);
const laidOut = performance.now();

const renderer = new THREE.WebGLRenderer({ canvas: $("view"), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const materials = new Materials(renderer, world.seed);
const built = buildScene(layout, materials);
const { scene, water, lamps, timings } = built;
const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 220);
camera.rotation.order = "YXZ";

// --- Sky, sun and fog ---

const sky = new THREE.Mesh(new THREE.SphereGeometry(200, 24, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { low: { value: new THREE.Color() }, glow: { value: new THREE.Color("#c98a5a") } },
  vertexShader: "varying vec3 dir; void main() { dir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
  fragmentShader: `varying vec3 dir; uniform vec3 low, glow;
    void main() {
      vec3 d = normalize(dir); float up = max(d.y, 0.0);
      vec3 c = mix(low, low * vec3(0.42, 0.5, 0.72), smoothstep(0.08, 0.7, up));
      float sun = max(dot(d, normalize(vec3(-0.75, 0.10, 0.5))), 0.0);
      c += glow * (pow(sun, 5.0) * 0.32 * smoothstep(0.75, 0.1, up)) * smoothstep(0.02, 0.16, up + 0.05);
      gl_FragColor = vec4(c, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}));
const fogOf = (place) => new THREE.Color(place.light.colour).lerp(new THREE.Color("#8d99a5"), 0.45)
  .multiplyScalar(place.light.time === "night" ? 0.26 : 1);
const outside = layout.places.find((p) => (layout.ways ? p.archetype === "street" : p.archetype !== "room"));
const isNight = outside.light.time === "night";
if (isNight) sky.material.uniforms.glow.value.set("#2a2418");
sky.material.uniforms.low.value.copy(fogOf(outside));

const skyScene = new THREE.Scene().add(sky);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(skyScene, 0.02, 0.1, 500).texture;
scene.add(sky);
scene.fog = new THREE.FogExp2(0, 0.03);

const sun = new THREE.DirectionalLight(isNight ? "#8ea4c4" : "#ffb98a", isNight ? 0.35 : 1.5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 120 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);

// --- The walker ---

const me = { x: layout.spawn.x, z: layout.spawn.z, y: 0, yaw: Math.PI, pitch: 0, stride: 0, eye: EYE, place: null };
const air = { sky: 1, exposure: 1.2, fog: 0.02, colour: new THREE.Color() };
const keys = new Set();
let auto = null;

me.yaw = Math.atan2(layout.spawn.x - layout.route[1].x, layout.spawn.z - layout.route[1].z);
me.y = layout.groundAt(me.x, me.z);

addEventListener("keydown", (e) => {
  if (e.target === $("action")) { if (e.code === "Escape") e.target.blur(); return; }
  if (e.metaKey || e.ctrlKey) return;
  if (e.code === "Enter") { e.preventDefault(); $("action").focus(); return; }
  keys.add(e.code);
  const action = { KeyT: toggleTour, KeyB: () => $("briefing").toggleAttribute("hidden") }[e.code];
  if (action && !e.repeat) action();
  if (/^Arrow|Space/.test(e.code)) e.preventDefault();
});
addEventListener("keyup", (e) => keys.delete(e.code));
addEventListener("blur", () => keys.clear());
renderer.domElement.addEventListener("click", () => renderer.domElement.requestPointerLock?.()?.catch?.(() => {}));
addEventListener("mousemove", (e) => {
  if (document.pointerLockElement !== renderer.domElement && !(e.buttons & 1)) return;
  me.yaw -= e.movementX * LOOK;
  me.pitch = clamp(me.pitch - e.movementY * LOOK, -1.4, 1.4);
});

function toggleTour() {
  const path = auto ? [] : pathFromHere();
  auto = path.length ? { path, at: 0 } : null;
}
function pathFromHere() {
  const { path } = walkAsFar(layout);
  const near = path.reduce((best, p, i) => (Math.hypot(p.x - me.x, p.z - me.z) < Math.hypot(path[best].x - me.x, path[best].z - me.z) ? i : best), 0);
  return path.slice(near);
}

function tour(dt) {
  const { path } = auto, speed = WALK * 1.15 * dt;
  let left = speed;
  while (left > 0 && auto.at < path.length) {
    const goal = path[auto.at], gap = Math.hypot(goal.x - me.x, goal.z - me.z);
    const move = Math.min(gap, left);
    if (gap > 1e-6) { me.x += ((goal.x - me.x) / gap) * move; me.z += ((goal.z - me.z) / gap) * move; }
    if (move >= gap) auto.at++;
    left -= move || left;
  }
  me.stride += speed;
  const ahead = path[Math.min(path.length - 1, auto.at + 10)];
  if (Math.hypot(ahead.x - me.x, ahead.z - me.z) > 0.4) {
    const want = Math.atan2(me.x - ahead.x, me.z - ahead.z);
    me.yaw += Math.atan2(Math.sin(want - me.yaw), Math.cos(want - me.yaw)) * Math.min(1, dt * 2.5);
  }
  me.pitch += (-0.04 - me.pitch) * Math.min(1, dt * 2);
  if (auto.at >= path.length) auto = null;
}

function walk(dt) {
  const has = (...codes) => codes.some((c) => keys.has(c));
  const forward = has("KeyW", "ArrowUp") - has("KeyS", "ArrowDown"), aside = has("KeyD") - has("KeyA");
  me.yaw += (has("ArrowLeft") - has("ArrowRight")) * dt * 1.9;
  if (!forward && !aside) return;
  const wading = !layout.ways && me.y < layout.water - 0.1 ? 0.65 : 1;
  const distance = (has("ShiftLeft", "ShiftRight") ? RUN : WALK) * wading * dt, scale = distance / Math.hypot(forward, aside);
  const dx = (-Math.sin(me.yaw) * forward + Math.cos(me.yaw) * aside) * scale;
  const dz = (-Math.cos(me.yaw) * forward - Math.sin(me.yaw) * aside) * scale;
  // Each axis on its own, so walls are slid along rather than stuck to.
  if (layout.canStep(me.x, me.z, me.x + dx, me.z)) me.x += dx;
  if (layout.canStep(me.x, me.z, me.x, me.z + dz)) me.z += dz;
  me.stride += distance;
}

// --- What you can see ---

function showWhatIsHere() {
  const { found, eye } = surroundings(layout, me);
  const aim = new THREE.Vector3(), towards = new THREE.Vector3();
  camera.getWorldDirection(aim);
  const target = found.filter((f) => f.distance < REACH + 0.5).map((f) => {
    const y = f.type === "door" ? f.thing.y + 1 : f.thing.y + (f.type === "person" ? 1.3 : heightOf(f.thing));
    return { ...f, facing: towards.set(f.thing.x - eye.x, y - camera.position.y, f.thing.z - eye.z).normalize().dot(aim) };
  }).filter((f) => f.facing > 0.93).sort((p, q) => q.facing - p.facing)[0];
  $("note").textContent = target ? `${target.type === "door" ? (target.thing.isShut ? "shut " : "open ") : ""}${target.thing.isOut ? "unlit " : ""}${target.type === "door" ? target.thing.kind : target.name}: ${target.thing.note}` : "";
  $("story").classList.toggle("past", !isWaiting && Math.hypot(me.x - toldAt.x, me.z - toldAt.z) > STROLL);
  if (!$("briefing").hidden) $("briefing").textContent = `# What the game master is told\n${describe(layout, me)}`;
}

// --- The story ---

const isStoried = !query.has("seed"); // The saved story belongs to the world as written.
let isWaiting = false;
let toldAt = { x: 0, z: 0 };
const STROLL = 3; // metres before the last telling makes way for the view

function tell(text, kind = "") {
  $("story").textContent = text;
  $("story").className = kind;
  toldAt = { x: me.x, z: me.z };
}

/** Shows the world as the server now has it. */
function adopt({ changes, log }) {
  const next = replay(buildLayout(world), changes);
  built.update(next);
  layout = next;
  window.walk.layout = next;
  auto = null;
  stepClear();
  const last = log.at(-1);
  tell(last ? last.narration : "");
  $("undo").hidden = !log.length;
  $("world").textContent = `world ${fingerprint(next)} · turn ${world.as_of_turn + log.length}`;
}

/** The player kept walking while the turn was told; if it put something where they are, they give way. */
function stepClear() {
  for (let ring = 0; ring < 40 && !layout.isClear(me.x, me.z); ring++) {
    for (let i = 0; i < 16; i++) {
      const x = me.x + Math.cos((i * Math.PI) / 8) * ring * 0.1, z = me.z + Math.sin((i * Math.PI) / 8) * ring * 0.1;
      if (layout.isClear(x, z)) { Object.assign(me, { x, z }); return; }
    }
  }
}

async function ask(path, body) {
  const reply = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ world: worldName, ...body }) });
  const answer = await reply.json();
  if (!reply.ok) throw new Error(answer.error);
  return answer;
}

async function play(action) {
  if (isWaiting || !action.trim()) return;
  isWaiting = true;
  tell("The game master is thinking. You can keep walking.", "waiting");
  try {
    adopt(await ask("turn", { action, viewer: { x: me.x, z: me.z, yaw: me.yaw } }));
    $("action").value = "";
  } catch (error) {
    tell(error.message, "trouble");
  } finally {
    isWaiting = false;
  }
}

$("turn").addEventListener("submit", (e) => { e.preventDefault(); $("action").blur(); play($("action").value); });
$("action").addEventListener("focus", () => { keys.clear(); document.exitPointerLock?.(); });
$("undo").addEventListener("click", async () => {
  if (isWaiting) return;
  $("undo").blur();
  try { adopt(await ask("undo", {})); } catch (error) { tell(error.message, "trouble"); }
});

function arrive(place) {
  me.place = place;
  $("title").textContent = place.name;
  $("summary").textContent = place.summary;
  $("card").classList.remove("shown");
  void $("card").offsetWidth;
  $("card").classList.add("shown");
}

// --- Every frame ---

function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();

function settle(rate) {
  const place = layout.placeAt(me.x, me.z), kind = place.archetype;
  if (place !== me.place) arrive(place);
  // Stoop where the roof is low.
  const roof = kind in BORES ? BORES[kind].wall + BORES[kind].rise * 0.5 : Infinity;
  me.eye += (Math.min(EYE, roof - 0.3) - me.eye) * Math.min(1, rate * 2);
  air.sky += (SKYLIGHT[kind] - air.sky) * rate;
  air.exposure += (EXPOSURE[kind] - air.exposure) * rate;
  air.fog += ((kind === "room" ? 0.012 : (0.014 + 0.045 * place.light.fog) * (kind in BORES ? 0.6 : 1)) - air.fog) * rate;
  air.colour.lerp(kind === "room" ? fogOf(outside) : fogOf(place), rate);
  scene.environmentIntensity = air.sky;
  renderer.toneMappingExposure = air.exposure;
  scene.fog.density = air.fog;
  scene.fog.color.copy(air.colour);
  sky.material.uniforms.low.value.copy(air.colour);
}

function place(time) {
  const bob = Math.sin(me.stride * 4.2) * 0.028;
  camera.position.set(me.x, me.y + me.eye + bob, me.z);
  camera.rotation.set(me.pitch, me.yaw, 0);
  sky.position.copy(camera.position);
  sun.target.position.set(me.x, 0, me.z);
  sun.position.set(me.x - 45, 27, me.z + 30);
  water.normalMap.offset.set(time * 0.012, time * 0.007);
  lamps.update(camera.position, time);
  for (const { group, x, z, y, seed } of built.people) {
    if (Math.hypot(me.x - x, me.z - z) < 9) group.rotation.y = Math.atan2(me.x - x, me.z - z);
    group.position.y = y + Math.sin(time * 1.6 + seed) * 0.008;
  }
}

const frames = { times: [], last: performance.now() };
function frame(now) {
  const dt = Math.min(0.05, (now - frames.last) / 1000);
  frames.times.push(now - frames.last);
  if (frames.times.length > 240) frames.times.shift();
  frames.last = now;
  if (auto) tour(dt); else walk(dt);
  me.y += (layout.groundAt(me.x, me.z) - me.y) * Math.min(1, dt * 12);
  built.swing(dt);
  settle(Math.min(1, dt * 2.2));
  place(now / 1000);
  renderer.render(scene, camera);
}

settle(1);
place(0);
renderer.render(scene, camera);
renderer.getContext().finish();
const ready = performance.now();
const code = fingerprint(layout);
$(worldName).removeAttribute("href");
$("world").textContent = `world ${code} · built in ${Math.round(ready - started)} ms`;
frames.last = performance.now();
renderer.setAnimationLoop(frame);
setInterval(showWhatIsHere, 150);

// For tests and the curious.
window.walk = {
  layout, me, camera, built, play, adopt, lamps, renderer, materials, scene, frames, fingerprint: code,
  timings: { layout: Math.round(laidOut - started), total: Math.round(ready - started), ...timings },
  tour: toggleTour,
  stand(x, z, yaw = me.yaw, pitch = 0) {
    auto = null;
    Object.assign(me, { x, z, yaw, pitch, y: layout.groundAt(x, z) });
    settle(1); place(performance.now() / 1000); renderer.render(scene, camera);
  },
};

if (isStoried) {
  try { adopt(await ask("story", {})); } catch { tell("The story needs tools/serve.mjs; walking works without it.", "trouble"); }
} else {
  $("turn").hidden = true;
}

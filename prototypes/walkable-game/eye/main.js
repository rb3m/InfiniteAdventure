// The world through the player's eyes. The server owns what is true; this page shows it, and says where
// the player walks, what they touch and what they say.
import { natureButtons, natureSheet } from "./own-nature.js";
import { isLive, isOn } from "./traps.js";
import * as THREE from "three";
import { Materials } from "/lib/materials.js";
import { arrange, gradeOf, isBulky, isMakeshift, qualityOf, WAYS } from "./bag.js";
import { isOnLand, Land } from "./land.js";
import { Nature } from "./nature.js";
import { Campfire, clearAir, Ranges } from "./heights.js";
import { Folk } from "./people.js";
import { clamp, random } from "./random.js";
import { BOARD } from "./board.js";
import { Room } from "./rooms.js";
import { drawn, entryFor } from "./shapes.js";
import { trifle } from "./things.js";
import { Weather } from "./weather.js";
import { dress, load, offerLanguages, t, told } from "/lang/page.js";
import { capital, clockWords, namer } from "/lang/words.js";

const EYE = 1.62, WALK = 2.9, RUN = 6.4, LOOK = 0.0021, STRIDE = 7, PATH = 90, LEASH = 5, { PI } = Math;
const $ = (q) => document.querySelector(q), text = (el, words) => { el.textContent = words ?? ""; };
const get = async (path) => { const r = await fetch(path); if (!r.ok) { const no = await r.json(); if (r.status === 401) location.href = "/door"; if (no.say?.[0] === "no.story-yet") location.href = "/stories"; throw new Error(no.error); } return r.json(); };
dress(); offerLanguages();

const renderer = new THREE.WebGLRenderer({ canvas: $("#view"), antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
Object.assign(renderer.shadowMap, { enabled: true, type: THREE.PCFShadowMap });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const camera = new THREE.PerspectiveCamera(68, 1, 0.06, 800); camera.rotation.order = "YXZ";
const out = new THREE.Scene(), indoors = new THREE.Scene(); indoors.background = new THREE.Color("#0b0a08");
const nightSight = [out, indoors].map((scene) => { const fill = new THREE.AmbientLight("#c7d8f3", 0); scene.add(fill); return fill; });
const region = await get("/words"), [look, known] = await Promise.all(["/look.json", "/things.json"].map((path) => get(`${path}?story=${region.tale}`)));
/** What the player says is in the language of the story, whatever the page is in; and things are called what the story calls them. */
/** Every request says which story this page shows, so that it never acts in another that was opened since. */
const own = (path) => `${path}?story=${region.tale}`;
const speech = await load(region.language, "story"), { full, shown } = namer(region.names, speech, () => state?.named ?? {});
look.painted = speech("paint.out");
// The mountains have the ground and the plants of the bare country, unless a world says otherwise.
for (const of of ["ground", "leaves", "plants"]) if (look[of] && !look[of].mountain && look[of].heath) look[of].mountain = look[of].heath;
if (region.hasPeaks) clearAir(camera);
const materials = new Materials(renderer, 7), weather = new Weather(out, renderer), land = Object.assign(new Land(out, materials, look), { closed: region.closed, means: region.means, isBare: region.isWide }), nature = new Nature(out, materials, look), room = new Room(indoors, land, look); land.query = `?story=${region.tale}`;
const folk = { out: new Folk(out, look.cloth, materials, (x, z) => land.height(x, z)), in: new Folk(indoors, look.cloth, materials) }, lantern = [out, indoors].map((s) => { const l = new THREE.PointLight("#ffb870", 0, 16, 1.5); s.add(l); return l; });
const ranges = region.hasPeaks ? new Ranges(out, look.ground.mountain, `?story=${region.tale}`) : null, campfire = new Campfire(out);
const me = { x: 0, z: 0, yaw: 0, pitch: 0, step: 0 }, keys = new Set(), lying = [];
let isTelling = false, state, posted = [0, 0], crumbs = [], used = null, isBusy = false, isStriding = null, target = null, focus = null, toldAt = [0, 0], leash = null, shownStory = -1, carded = "";

// --- Talking to the server ---

/** `isRefusal` marks a plain no, after which nothing has changed. Anything else may or may not have happened. */
async function post(path, body = {}) {
  const r = await fetch(`${own(path)}&zone=${region.zone}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, eye: true }) }), answer = await r.json(); if (answer.say?.[0] === "no.moved") location.reload();
  if (r.status === 401) location.href = "/door";
  if (!r.ok) throw Object.assign(new Error(told(answer.say ? answer : answer.error)), { isRefusal: r.status < 500 });
  return answer;
}

/** Drops a crumb every pace or so. The trail is what the server is told, so it can check each step. */
function trail() {
  const last = crumbs.at(-1) ?? posted;
  if (!state.room && !state.yard && Math.hypot(me.x - last[0], me.z - last[1]) > 1) crumbs.push([me.x, me.z]);
}

/** Sends one stretch of the trail. Nobody waits for it while walking. */
function sendTrail() {
  const path = crumbs.slice(0, PATH);
  isStriding = post("/stride", { path }).then((s) => { crumbs.splice(0, path.length); posted = s.at; apply(s); return true; }, async (error) => {
    // Refused: the page has gone where it may not, so it goes back to where the server has the player.
    if (error.isRefusal && !isBusy) await reconcile();
    return false;
  }).finally(() => { isStriding = null; });
  return isStriding;
}
function stride() { if (!isBusy && !isStriding && !state.room && !state.yard && crumbs.length && Math.hypot(me.x - posted[0], me.z - posted[1]) >= STRIDE) sendTrail(); }

/** Takes up whatever the server holds, once it has finished what it is doing. */
async function reconcile() {
  let s;
  for (let n = 0; n < 200; n++) { s = await get(own("/eye-state")).catch(() => null); if (s && !s.isBusy) break; await new Promise((d) => setTimeout(d, s ? 1000 : 2500)); }
  if (!s || s.isBusy) return say(t("no.village"));
  if (s.seed !== state.seed) return location.reload();
  if (placeOf(s) === placeOf(state) && Math.hypot(s.at[0] - me.x, s.at[1] - me.z) < 2) { posted = s.at; return apply(s); }
  await through(() => { posted = s.at; apply(s); arrive(); });
}

/** Runs one action. The page goes on moving, but nothing else can be done until it ends. */
async function act(path, body = {}, { isTold = false, link = null, isTrip = false } = {}) {
  if (isBusy) return;
  isBusy = true; isTelling = isTold; leash = isTold ? [me.x, me.z] : null; showBusy();
  const started = Date.now(), clock = isTold && setInterval(() => { const el = $("#story .waiting"); if (el) text(el, t("talk.waiting", { n: Math.round((Date.now() - started) / 1000) })); }, 500);
  try {
    // The server must know where the player stands before it judges what they do there.
    await isStriding;
    if (!state.room && !state.yard && Math.hypot(me.x - posted[0], me.z - posted[1]) > 0.3) crumbs.push([me.x, me.z]);
    while (crumbs.length) if (!(await sendTrail())) { await reconcile(); throw Object.assign(new Error(t("no.out-of-step")), { isRefusal: true }); }
    const b = typeof body === "function" ? body() : body;
    if (!b) return;
    const before = placeOf(state), next = await post(path, b); isTelling = false;
    const isMoved = placeOf(next) !== before || (!next.room && Math.hypot(next.at[0] - posted[0], next.at[1] - posted[1]) > 1);
    if (isTold) $("textarea").value = "";
    used = link;
    if (isMoved) await through(() => { crumbs = []; posted = next.at; const isFromInside = before !== "out"; apply(next); arrive(isFromInside); if (isTrip) faceDoor(body.building); });
    else apply(next);
  } catch (error) { isTelling = false; say(error.isRefusal ? error.message : t("no.lost")); if (!error.isRefusal) await reconcile(); renderStory(true); } finally { clearInterval(clock); isBusy = false; leash = null; showBusy(); }
}
const placeOf = (s) => s.room?.id ?? (s.yard ? `yard${s.yard.at}` : "out");
async function through(change) {
  $("#black").classList.add("on"); await new Promise((d) => setTimeout(d, 230));
  try { crumbs = []; await change(); toldAt = [me.x, me.z]; if (!state.room) { await land.load(state.hexes, me.x, me.z); settle(); land.setMarks(state.marks); } } finally { $("#black").classList.remove("on"); }
}

// --- Showing what the server says ---

let sky = "";
function apply(s) {
  // Another place has other land, other things and other names: the page is begun again there. So is every new camp far from the last.
  if (s.zone !== region.zone) { $("#black").classList.add("on"); return void location.reload(); }
  // What has been searched, or lies in a chest, does not change how the room looks; a raised lid does.
  const drawn = (r) => JSON.stringify({ ...r, base: null, furniture: r.furniture.map(({ look: _, box, ...f }) => ({ ...f, isUp: box?.state === "open" })) });
  const notice = noticeOf(s), isNewRoom = s.room?.id !== state?.room?.id || JSON.stringify(notice) !== noticed || (s.room && (drawn(s.room) !== drawn(state.room) || s.clock.dark !== state.clock.dark || s.clock.isLamplit !== state.clock.isLamplit));
  state = s;
  $("#view").classList.toggle("is-sun-weak", Boolean(s.ownNature?.isSunWeak));
  const hour = Number(s.clock.time.slice(0, 2)) + Number(s.clock.time.slice(3)) / 60, words = `${s.weather.sky} ${s.weather.feel}`, now = `${Math.round(hour * 4)}/${words}` + (s.moon ? `/${s.moon.phase}/${s.clock.dark}` : "");
  if (now !== sky) { sky = now; weather.ever = region.sun; weather.closed = region.closed && !region.closed.isAfloat && look.closed; nature.ceiling = region.closed?.ceiling; weather.set(hour, words, s.moon); land.surface("pane").emissiveIntensity = weather.isDark ? 1.1 : 0; land.surface("lamp").emissiveIntensity = weather.closed ? (weather.isDark ? 0.9 : 2.6) : weather.isDark ? 2.4 : 0.15; land.surface("daylight").color.copy(out.fog.color).multiplyScalar(weather.isDark ? 0.5 : 1.25); light(); }
  if (isNewRoom) { if (s.room) room.build(s.room, s.clock.dark, s.clock.isLamplit, notice); else room.clear(); noticed = JSON.stringify(notice); }
  folk.out.set(s.room ? [] : s.folk.filter((p) => p.at), placeOutside); folk.in.set(s.room ? s.folk : [], placeInside, true);
  land.setMarks(s.marks); layOut(); renderStory(); renderCard(); renderTrip(); renderJourneys(); renderFoe(); renderSide(); renderChest(); if (s.notice) say(s.notice);
  text($("#where b"), capital(s.title)); text($("#where span"), clockWords(t, "day.time", s)); text($("#where i"), s.wounds === "unhurt" ? "" : t("you.are", { wounds: t.label("wounds", s.wounds) }));
  campfire.set(s.room ? null : s.height?.fire, (x, z) => land.height(x, z)); $("#menu [data-do=fire]").hidden = !s.height?.canFire || Boolean(s.room);
  text($("#where i"), [s.wounds === "unhurt" ? "" : t("you.are", { wounds: t.label("wounds", s.wounds) }), s.height?.chill ? t(`you.${s.height.chill}`) : ""].filter(Boolean).join(" "));
  showBusy();
}

/** Reflections, from the sky as it is now. */
let maker, glow;
function light() {
  maker ??= new THREE.PMREMGenerator(renderer);
  const s = new THREE.Scene(), parent = weather.sky.parent, { hasMoon, moonGlow } = weather.sky.material.uniforms;
  const hasPhase = hasMoon.value, shine = moonGlow.value, old = glow;
  weather.sky.position.set(0, 0, 0); s.add(weather.sky);
  // Rooms share this light, so leave the phase out of their reflections.
  hasMoon.value = false; moonGlow.value = 0;
  glow = maker.fromScene(s, 0.03, 0.1, 500);
  hasMoon.value = hasPhase; moonGlow.value = shine; parent.add(weather.sky);
  old?.dispose(); out.environment = glow.texture; out.environmentIntensity = 0.45; indoors.environment = out.environment; indoors.environmentIntensity = 0.12;
}

// --- Whoever goes along ---

/** Where the player has just walked, a pace apart. Whoever goes along walks the same way, so they never go through a wall either. */
let wake = [], isFreshHere = true;
const isFollowing = (o) => Boolean(o.info.along && !o.info.along.isWaiting && !o.info.along.isDown);
function leadOn(people) {
  const last = wake.at(-1); if (!last || Math.hypot(last[0] - me.x, last[1] - me.z) > 0.7) wake = [...wake, [me.x, me.z]].slice(-14);
  let n = 0;
  for (const o of people.values()) {
    if (!isFollowing(o) || o.flight) continue;
    const place = n++, gap = Math.hypot(o.to[0] - me.x, o.to[1] - me.z), nearest = 1.3 + place * 0.9;
    if (isFreshHere) { o.to = besideMe(place); o.body.position.x = o.to[0]; o.body.position.z = o.to[1]; } else if (gap > nearest + 1.6) o.to = abreast(place); else if (gap < 0.8) o.to = besideMe(place);
  }
  if (n || !people.size) isFreshHere = false;
}
/** Some paces back along the way the player came, each on a side of their own so that they do not walk in one another. */
function abreast(place) {
  const i = Math.max(0, wake.length - 3 - place * 2), at = wake[i], next = wake[Math.min(wake.length - 1, i + 1)], dx = next[0] - at[0], dz = next[1] - at[1], d = Math.hypot(dx, dz) || 1, s = (place % 2 ? 0.65 : -0.65) / d, x = at[0] - dz * s, z = at[1] + dx * s;
  return canStand(x, z) ? [x, z] : at;
}
/** Whether there is room for somebody there: in the room, between the walls of a yard, or out on the land. */
function canStand(x, z) { if (state.room) return room.isFree(x, z); if (state.yard) { const [i, j] = land.local(state.yard, x, z); return Math.abs(i) < state.yard.w / 2 - 0.5 && Math.abs(j) < state.yard.d / 2 - 0.5; } return !land.solid || land.isFree(x, z); }
/** A free spot a step or two behind the player, or to one side of them. */
function besideMe(place) {
  const s = place % 2 ? 1 : -1, is = canStand;
  for (const [back, off] of [[1.5, 0.9], [1.5, -0.9], [0.2, 1.4], [0.2, -1.4], [2.3, 0.3], [1, 0.7], [1, -0.7], [-1.6, 0.8]]) { const o = off * s, x = me.x + Math.sin(me.yaw) * (back + place * 0.5) + Math.cos(me.yaw) * o, z = me.z + Math.cos(me.yaw) * (back + place * 0.5) - Math.sin(me.yaw) * o; if (is(x, z)) return [x, z]; }
  return [me.x, me.z];
}
/**
 * Where somebody lands who was thrown: away from the player as they are seen to stand, with nothing in between. The world only says
 * that they are some steps off, unless it is the water they went into.
 */
function landing(p, old) {
  if (/wet$/.test(p.flung) && p.at) return p.at;
  const from = old.body.position, away = Math.atan2(from.z - me.z, from.x - me.x), is = canStand;
  for (const d of state.room || state.yard ? [3, 2.2, 1.5] : [4, 3.2, 2.4, 1.6]) for (const off of [0, 0.4, -0.4, 0.9, -0.9]) { const at = (k) => [from.x + Math.cos(away + off) * d * k, from.z + Math.sin(away + off) * d * k]; if (is(...at(1)) && is(...at(0.75)) && is(...at(0.5))) return at(1); }
  return [from.x, from.z];
}

/** People near the player stand round them, a little apart; others stand where the world has them. */
function placeOutside(p) {
  const was = folk.out.people.get(p.key);
  if (was && p.flung && p.flung !== was.flung) { was.anchor = p.at; return landing(p, was); }
  if (was && isFollowing({ info: p })) return was.to;
  // Somebody on their way is where the server says, step by step.
  if (p.isWalking && !p.isHere) return p.at;
  const v = random(p.key)(), here = state.folk.filter((q) => q.at && q.isHere), i = here.indexOf(p);
  const spread = i < 0 ? 0 : i, a = v * PI * 2 + spread * 2.4, r = Math.hypot(p.at[0] - posted[0], p.at[1] - posted[1]) < 3 ? 2.3 + spread * 0.35 : 0.9;
  const old = folk.out.people.get(p.key);
  if (old && old.anchor?.[0] === p.at[0] && old.anchor?.[1] === p.at[1]) return old.to;
  // Whoever the player is standing with stays where they are, though talk makes them "here" exactly.
  if (old && p.isHere && Math.hypot(old.to[0] - me.x, old.to[1] - me.z) < 6) { old.anchor = p.at; return old.to; }
  let best = [p.at[0] + Math.cos(a) * r, p.at[1] + Math.sin(a) * r];
  for (let k = 0; k < 16 && land.solid && !land.isFree(...best); k++) best = [p.at[0] + Math.cos(a + k * 0.8) * (r + k * 0.12), p.at[1] + Math.sin(a + k * 0.8) * (r + k * 0.12)];
  queueMicrotask(() => { const o = folk.out.people.get(p.key); if (o) o.anchor = p.at; });
  return best;
}
function placeInside(p) {
  const old = folk.in.people.get(p.key), r = state.room;
  if (old && p.flung && p.flung !== old.flung) return landing(p, old);
  if (old && old.anchor === r.id) return old.to;
  const taken = [...folk.in.people.values()].map((o) => o.to).filter(Boolean), v = random(p.key, r.id), spot = room.spot(r.rect.x + r.rect.w * v.between(0.08, 0.92), r.rect.y + r.rect.d * v.between(0.08, 0.92), [...taken, ...room.ways.map((w) => w.stand)]);
  queueMicrotask(() => { const o = folk.in.people.get(p.key); if (o) o.anchor = r.id; });
  return spot;
}

/** A small thing by its recipe, or as something plain if it has none. Very small ones are drawn larger than life, or nobody would find them. */
function make(kind) {
  const recipe = entryFor(known, kind)?.recipe;
  if (!recipe) { const plain = trifle(kind, materials); plain.scale.setScalar(1.5); return plain; }
  const mesh = drawn(THREE, recipe), size = new THREE.Box3().setFromObject(mesh).getSize(new THREE.Vector3());
  mesh.scale.setScalar(clamp(0.24 / Math.max(size.x, size.z, size.y), 1, 3));
  return mesh;
}

/** What lies about here, or is held out. */
let laid = "";
function layOut() {
  const here = `${placeOf(state)}/${state.key}`, isStill = Boolean(state.room) && laid.startsWith(`${here}/`), was = isStill ? lying.map((l) => ({ kind: l.kind, at: [l.mesh.position.x, l.mesh.position.z] })) : [];
  const now = `${here}/${state.loose}`;
  if (now === laid) return;
  laid = now;
  for (const l of lying) { l.mesh.removeFromParent(); l.mesh.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
  lying.length = 0; nature.at = null;
  const cell = state.room ? null : state.key.startsWith("out:") ? state.key.slice(4).split(",").map((n) => n * 25) : null;
  state.loose.forEach((kind, i) => {
    const v = random(state.key, kind, i), mesh = make(kind); let x, z, y = 0;
    // What was lying here stays where it was, and what turns up is laid by the player's feet, where they can see it.
    const n = was.findIndex((w) => w.kind === kind);
    if (n >= 0) [x, z] = was.splice(n, 1)[0].at;
    else if (isStill) [x, z] = room.spot(me.x - Math.sin(me.yaw) * 0.8 + v.between(-0.35, 0.35), me.z - Math.cos(me.yaw) * 0.8 + v.between(-0.35, 0.35));
    else if (state.room) [x, z] = room.spot(state.room.rect.x + state.room.rect.w * v.between(0.15, 0.85), state.room.rect.y + state.room.rect.d * v.between(0.15, 0.85));
    else if (cell) for (let k = 0; k < 20; k++) { x = cell[0] + v.between(-9, 9); z = cell[1] + v.between(-9, 9); if (land.isFree(x, z)) break; } else return;
    if (!state.room) y = land.height(x, z); mesh.position.set(x, y + 0.01, z); mesh.rotation.y = v() * 6; (state.room ? indoors : out).add(mesh); lying.push({ kind, mesh });
  });
}

/** Things lying about may have been put down before the ground under them had come. */
/** Once land has come, what lies on it is put on it, and what stands in the way is known. */
function settle() { if (!state.room) land.gather(me.x, me.z); if (!state.room) for (const { mesh } of lying) mesh.position.y = land.height(mesh.position.x, mesh.position.z) + 0.01; }

/** Puts the player where the server says, just inside the way they came by. */
function arrive(isFromInside = false) { settleHere(isFromInside); wake = []; isFreshHere = true; }
function settleHere(isFromInside) {
  if (state.room) {
    const w = room.ways.find((x) => x.link === used) ?? room.ways.find((x) => x.isFront) ?? room.ways[0], at = w ? room.spot(...w.stand) : room.spot(state.room.rect.x + state.room.rect.w / 2, state.room.rect.y + state.room.rect.d / 2);
    Object.assign(me, { x: at[0], z: at[1], yaw: w?.yaw ?? 0, pitch: -0.04 });
    return;
  }
  const b = land.buildings().reduce((n, x) => (!n || Math.hypot(x.at[0] - state.at[0], x.at[1] - state.at[1]) < Math.hypot(n.at[0] - state.at[0], n.at[1] - state.at[1]) ? x : n), null);
  if (state.yard) {
    // Beside the door or gate they came through, a pace towards the middle.
    const y = state.yard, w = y.ways.find((x) => x.link === used), [x, z] = w ? w.at : y.at, d = Math.hypot(y.at[0] - x, y.at[1] - z) || 1;
    Object.assign(me, { x: x + ((y.at[0] - x) / d) * Math.min(d, 1.4), z: z + ((y.at[1] - z) / d) * Math.min(d, 1.4), yaw: Math.atan2(x - y.at[0], z - y.at[1]), pitch: 0 });
    if (!isFree(me.x, me.z)) Object.assign(me, { x: y.at[0], z: y.at[1] });
    land.gather(me.x, me.z); return;
  }
  Object.assign(me, { x: state.at[0], z: state.at[1], pitch: 0 }); land.gather(me.x, me.z); clear();
  if (isFromInside) me.yaw = b ? Math.atan2(b.at[0] - me.x, b.at[1] - me.z) : 0;
}
/** Looks straight at the front door, as somebody does who has just walked up to it. */
function faceDoor(id) { const b = land.buildings().find((x) => x.id === id); if (b) Object.assign(me, { yaw: Math.atan2(b.dir[1], -b.dir[0]), pitch: 0 }); }
function clear() { for (let r = 0; r < 12 && !land.isFree(me.x, me.z); r += 0.4) for (let k = 0; k < 12; k++) { const x = state.at[0] + Math.cos(k * 0.524) * r, z = state.at[1] + Math.sin(k * 0.524) * r; if (land.isFree(x, z)) { me.x = x; me.z = z; return; } } }

// --- Words ---

function renderStory(isForced = false) {
  const last = state.story.at(-1), box = $("#story");
  // The words waiting for an answer stay up until it comes.
  if (isTelling || (!isForced && last?.n === shownStory)) return;
  const fresh = shownStory < 0 ? state.story.slice(-1) : state.story.filter((t) => t.n > shownStory), list = fresh.length ? fresh : state.story.slice(-1);
  box.replaceChildren(...list.flatMap((x) => [x.action && line("said", x.action), line(x.action || x.can ? "" : "plain", x.telling), x.skill && line("plain", t("talk.skill", { skill: x.skill }))].filter(Boolean)));
  shownStory = last?.n ?? -1; toldAt = [me.x, me.z]; box.hidden = false; box.scrollTop = 0;
  const names = new Set(state.folk.filter((p) => p.isHere).map((p) => p.key));
  for (const f of [folk.out, folk.in]) for (const [key, o] of f.people) o.isTalking = !last?.isAside && names.has(key) && /["“]/.test(last?.telling ?? "");
}
const line = (cls, words) => Object.assign(document.createElement("p"), { className: cls, textContent: words });
let hush;
function say(words) { const el = $("#say"); text(el, words); el.classList.remove("gone"); clearTimeout(hush); hush = setTimeout(() => el.classList.add("gone"), 3800); }

function renderCard() {
  // Whoever was last spoken to, or else the only person close by.
  const people = (state.room ? folk.in : folk.out).people, isClose = (p) => { const o = people.get(p.key); return o && Math.hypot(o.body.position.x - me.x, o.body.position.z - me.z) < 7; };
  const here = state.folk.filter((p) => p.isHere && !p.isComing && isClose(p)), others = here.filter((q) => !q.along || q.along.isWaiting), p = here.find((q) => q.key === focus) ?? (others.length === 1 ? others[0] : null), card = $("#card");
  carded = here.map((q) => q.key).join();
  card.hidden = !p;
  if (!p) return;
  text(card.querySelector("b"), p.name ? p.name : capital(p.words)); text(card.querySelector("span"), [p.role && shown(p.role), p.state && t.label("state", p.state)].filter(Boolean).join(", ")); text(card.querySelector("i"), [p.faction, ...(p.ties ?? []).slice(-3), told(p.standing), p.match && (p.arms ? t("card.arms", { match: t.label("match", p.match), arms: shown(p.arms) }) : t.label("match", p.match))].filter(Boolean).join(". "));
  companyActs(card.querySelector(".acts"), p);
  const face = card.querySelector(".face");
  if (!p.isMet) { face.dataset.url = ""; text(face, t(p.isBeast ? "card.unmet" : "card.unspoken")); return; }
  if (face.dataset.url === p.portrait) return;
  face.dataset.url = p.portrait; text(face, t("card.painting")); fetchFace(p.portrait);
}
/** What can be asked of whoever goes along by the press of a button, or what an animal costs. */
function companyActs(box, p) {
  const { along, animal } = p, ask = (words, what, more = {}) => press(words, () => act("/along", { who: p.key, what, ...more }), isBusy);
  const tend = p.remedy ? [press(t("card.tend", { thing: shown(p.remedy) }), () => act("/use", { kind: p.remedy, who: p.key }), isBusy)] : [];
  box.hidden = !along && !animal && !tend.length;
  box.replaceChildren(...tend, ...(along ? [el("small", "", along.isDown ? t("along.down-now") : along.isWaiting ? t("along.waiting") : along.wage ? t("along.for", { sum: along.wage }) : t("along.with-you")), ...(along.isAngry ? [el("small", "", t("along.angry"))] : []), ...(along.isDown || state.trek ? [] : [along.isWaiting ? ask(t("along.come"), "come") : ask(t("along.wait"), "wait"), ...(along.isWaiting ? [] : [ask(t(along.isBeast ? "along.free" : "along.part"), "part")])])]
    : animal ? [animal.canPay ? ask(t("along.buy", { sum: animal.words }), "buy", { price: animal.price }) : el("small", "", t("along.buy", { sum: animal.words }))] : []));
}
/** One request at a time for each face, tried again while it is the one being shown. */
function fetchFace(url) {
  const img = new Image(), face = $("#card .face"); img.alt = "";
  img.onload = () => { if (face.dataset.url === url) face.replaceChildren(img); };
  img.onerror = () => setTimeout(() => { if (face.dataset.url === url) fetchFace(url); }, 12000);
  img.src = own(url);
}
function showBusy() {
  natureButtons($("#own-nature"), state?.ownNature, t, (body) => act("/nature", body), isBusy, state?.asks); renderChest(); for (const b of document.querySelectorAll("#menu [data-wait], #talk form button, #foe button, #card .acts button, #side .wait")) b.disabled = isBusy; $("[data-do=undo]").disabled = isBusy || !state?.canUndo; $("textarea").readOnly = isBusy; }

/** The side panel: always there on a wide window, and called up by a key on a narrow one. */
const PAGES = { KeyJ: "journal", KeyT: "story", KeyI: "belongings", KeyG: "factions" }, side = $("#side"), book = $("#side > div");
const isTyping = () => document.activeElement?.matches("textarea, input");
let shownPage = "journal", written = "";
function openPage(name) {
  const isSame = shownPage === name && side.classList.contains("open");
  // These are there to be clicked on, so the mouse is let go for them.
  if (name === "belongings" || name === "factions") { if (isSame) hold(); else document.exitPointerLock?.(); }
  side.classList.toggle("open", !isSame); document.documentElement.classList.toggle("reading", !isSame); resize(); shownPage = name; written = ""; renderSide(); book.scrollTop = 0;
}
/** The 3D page is only sent the latest turns; the rest is fetched when the story is opened. */
let older = [], olderOf = null;
async function fetchOlder() {
  const first = state.story[0]?.n ?? 0, id = `${state.seed}/${first}`;
  if (olderOf === id) return;
  olderOf = id;
  try { older = (await get(own("/state"))).story; if (shownPage === "story") renderSide(); } catch { olderOf = null; }
}
/** One element, its words, and what follows them. */
const el = (tag, cls, words, ...inside) => { const e = Object.assign(document.createElement(tag), { className: cls, textContent: words ?? "" }); e.append(...inside); return e; };
const button = (words, run) => { const b = el("button", "", words); b.type = "button"; b.onclick = () => { b.blur(); run(); }; return b; };

// --- What the player carries: in the side panel, and beside an open chest ---

const kept = "walkable.sort", sorting = { by: WAYS.includes(localStorage[kept]) ? localStorage[kept] : "sort" }, unfolded = new Set();
/** A search box and the ways of sorting. The box stays the same element throughout, so typing in it is never interrupted. */
function makeSift(place, show) {
  const box = Object.assign(el("input"), { type: "search", placeholder: t("bag.search"), ariaLabel: t("bag.search"), autocomplete: "off", spellcheck: false });
  const ways = WAYS.map((by) => button(t(`sorting.${by}`), () => { sorting.by = localStorage[kept] = by; for (const s of Object.values(sifts)) { s.mark(); s.show(); } }));
  const sift = { place, show, get seek() { return box.value; }, clear() { box.value = ""; }, mark() { ways.forEach((b, i) => b.setAttribute("aria-pressed", WAYS[i] === sorting.by)); } };
  box.addEventListener("input", () => show());
  // Letters typed here are not steps, and numbers do not take things out of a chest. Escape clears, then goes back to the world.
  box.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key !== "Escape") return; e.preventDefault(); if (box.value) { sift.clear(); show(); } else box.blur(); });
  place.replaceChildren(box, ...ways); sift.mark();
  return sift;
}
const sifts = { side: makeSift($("#side .sift"), () => { written = ""; renderSide(); }), chest: makeSift($("#chest .sift"), () => { chested = ""; renderChest(); }) };
/** Everything carried that the search lets through, each as `line` shows it. */
function bagged(sift, line) {
  const groups = arrange(state.carried, { by: sorting.by, seek: sift.seek, known, nameOf: shown, bareOf: (kind) => speech.form("bare", full(kind)), language: region.language, lookOf: (kind) => entryFor(known, kind)?.look });
  if (!groups.length) return [el("p", "none", t(state.carried.length ? "bag.no-match" : "bag.nothing"))];
  return groups.flatMap((g) => [...(g.name ? [el("h3", "", t.label("sort", g.name))] : []), ...g.things.map(line)]);
}
const counted = (x) => `${capital(x.words)}${x.n > 1 ? ` × ${x.n}` : ""}`;
/** What there is to know of a thing at a glance. */
const tags = (kind) => [state.held === kind && "bag.in-hand", entryFor(known, kind)?.heals && `bag.remedy-${clamp(entryFor(known, kind).heals + qualityOf(kind), 1, 3)}`, ["", "bag.handy", "bag.weapon"][gradeOf(known, kind)], isBulky(known, kind) && "bag.bulky"].filter(Boolean).map((name) => t(name));
const armsFull = ({ has, limit }) => (has ? t(has >= limit ? "bag.arms-full" : "bag.arms", { has, limit }) : "");
const pageNow = () => shownPage + [...book.children].map((l) => l.outerHTML).join("");
/** One line, which opens to its description and stays open until it is folded again. */
function thingLine(x) {
  const isHeld = state.held === x.kind, remedy = state.remedies.find((r) => r.kind === x.kind), does = (words, run) => { const b = button(words, run); b.className = "wait"; return b; };
  const line = el("details", "thing", "", el("summary", "", counted(x), ...tags(x.kind).map((w) => el("small", "", w))), ...(x.look ? [el("p", "", x.look)] : []),
    ...(isMakeshift(x.kind) ? [el("p", "", t("no.makeshift-trade"))] : []),
    ...(remedy?.why && state.wounds !== "unhurt" ? [el("p", "", told(remedy.why))] : []), el("div", "acts", "", ...(remedy && !remedy.why ? [does(t("bag.use"), () => act("/use", { kind: x.kind }))] : []), does(t(isHeld ? "bag.away" : "bag.ready"), () => act("/hold", { kind: isHeld ? null : x.kind })), does(t("bag.down"), () => act("/lay", { kind: x.kind }))));
  line.open = unfolded.has(x.kind);
  line.firstChild.onclick = (e) => { if (e.detail) e.currentTarget.blur(); };
  line.ontoggle = () => { unfolded[line.open ? "add" : "delete"](x.kind); if (line.isConnected) written = pageNow(); };
  return line;
}

/** Something that folds, and stays as the player left it. */
const folded = new Set();
function folding(key, isOpenAtFirst, head, inside) {
  const line = el("details", "", "", el("summary", "", "", ...head), ...inside), changed = isOpenAtFirst ? folded : unfolded;
  line.open = changed.has(key) !== isOpenAtFirst;
  line.firstChild.onclick = (e) => { if (e.detail) e.currentTarget.blur(); };
  line.ontoggle = () => { changed[line.open === isOpenAtFirst ? "delete" : "add"](key); if (line.isConnected) written = pageNow(); };
  return line;
}
/** From hate to firm friendship in seven steps, for whoever can read it. */
const scale = (step) => { const s = el("span", "scale", "", ...Array.from({ length: 7 }, (_, i) => el("span", i - 3 === step ? "on" : i === 3 ? "mid" : ""))); s.ariaHidden = "true"; return s; };
/** "a, b and c". */
const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(", ")}${t("list.and")}${names.at(-1)}` : names[0] ?? "");
function factionLine(f) {
  const asked = f.isAsked ? region.choice : null, row = (name, ...words) => el("p", "bare", "", el("b", "", `${name} `), ...words), last = (s) => s.replace(/\.$/, "");
  return folding(`faction:${f.name}`, f.isHere, [capital(f.name), el("small", "", t.label("feeling", f.feeling)), ...(f.step === null ? [] : [scale(f.step)])], [
    row(t("faction.want"), f.wish ? [f.wish, asked?.[f.drawn ?? "open"]].filter(Boolean).join(" ") : asked?.unknown ?? t("faction.want-unknown"), ...(f.cost && !f.drawn ? [el("i", "", f.cost)] : [])),
    row(t("faction.odds"), f.quarrel ? t("faction.odds-with", { with: last(f.quarrel.with), why: last(f.quarrel.why) }) : t("faction.odds-none")),
    ...(f.rivals.length ? [row(t("faction.disliked"), `${listed(f.rivals)}.`)] : []),
    ...(f.members.length ? [row(t("faction.people"), `${f.members.map((m) => { const who = [m.name, m.role && shown(m.role)].filter(Boolean).join(", "); return m.serves ? t("faction.serves", { who, side: m.serves }) : who; }).join("; ")}.`)] : []),
    ...(f.business.length ? [row(t("faction.business"), ...f.business.map((b) => el("i", "", `${last(told(b))}.`)))] : []),
    ...(f.past.length ? [row(t("faction.moved"), ...f.past.map((x) => el("i", "", t(x.isGood ? "faction.better" : "faction.worse", { day: x.day, why: x.why }))))] : []),
  ]);
}

/** What the player is good at, what they are learning, and the chance to say so while it has not been said. */
function skillLines({ list, learning, isChosen }) {
  return [el("h2", "", t("good.title")), ...(list.length ? list.map((s) => el("p", "note", "", el("b", "", capital(s.name)), t(s.isLacking ? "good.level-lacking" : "good.level", { level: t.label("level", s.level), stat: t.label("stat", s.stat) }), el("i", "", s.what))) : [el("p", "none", t(isChosen ? "good.nothing" : "good.unsaid"))]),
    ...learning.map((l) => el("p", "note", t("good.learning", { skill: l.name, n: l.n, of: l.of }))), ...(isChosen ? [] : [button(t("good.say"), openSkills)])];
}

const write = {
  journal: ({ journal, promises }) => [
    el("h2", "", t("journal.title")), ...(journal.length ? journal.map((j) => el("p", "note", "", el("small", "", t("day.hour", { day: j.day, time: `${String(j.hour).padStart(2, "0")}:00`, how: t.label("how", j.how) })), j.text)) : [el("p", "none", t("journal.nothing"))]),
    ...(promises.length ? [el("h2", "", t("journal.promises")), ...promises.map((d) => el("p", "note", "", el("b", "", capital(d.with)), d.what))] : []),
  ],
  factions: ({ factions, insight, great, peoples }) => {
    const all = great ? [el("h2", "", t(great.isOver ? "faction.great-over" : "faction.great")), el("p", "note", "", el("b", "", great.where), great.what), ...(great.isOver ? [] : [el("p", "none", t(`great.level-${great.level}`))]), ...great.news.map((n) => el("p", "note", "", el("small", "", t("great.day", { day: n.day })), `${n.text}.`)), ...(great.deeds.length ? [el("p", "note", "", el("b", "", t("great.deeds")), ...great.deeds.map((x) => el("i", "", x)))] : [])] : [];
    return [...all, ...write.sides({ factions, insight, peoples })];
  },
  sides: ({ factions, insight, peoples }) => {
    const here = factions.filter((f) => f.isHere), away = factions.filter((f) => !f.isHere), places = [...new Set(away.map((f) => f.place))];
    const heard = peoples?.length ? [el("h2", "", t("regard.heading")), ...peoples.map((p) =>
      el("p", "note", "", el("b", "", capital(p.names?.[t.code] ?? told(p.name))), told(p.feeling)))] : [];
    if (!factions.length) return [el("h2", "", t("tab.factions")), el("p", "none", t("faction.none")), ...heard];
    return [
      ...(insight ? [el("p", "none", told(insight))] : []),
      ...(here.length ? here.flatMap((f, i) => [...(i && here[i - 1].place === f.place ? [] : [el("h2", "", !f.place ? t("faction.everywhere") : t(f.isWide ? "faction.across" : "faction.in", { place: f.place }))]), factionLine(f)]) : [el("p", "none", t("faction.none-here"))]),
      ...(away.length ? [el("h2", "", t("faction.elsewhere")), ...places.map((p) => { const there = away.filter((f) => f.place === p), n = there.filter((f) => f.business.length).length; return folding(`place:${p}`, false, [`${p} (${there.length})`, ...(n ? [el("small", "", t("faction.has-business"))] : [])], there.map(factionLine)); })] : []),
      ...heard,
    ];
  },
  story: ({ story }) => [...older.filter((x) => x.n < (story[0]?.n ?? 0)), ...story].reverse().flatMap((x) => [el("p", "note", "", el("small", "", t("day.place", { ...x.clock, place: x.place })), ...(x.action ? [el("i", "", x.action)] : []), x.telling, ...(x.skill ? [el("i", "", t("talk.skill", { skill: x.skill }))] : []))]),
  belongings: ({ carried, wounds, stats, bulk, purse, bank, skills }) => [...(purse ? [el("h2", "", t("bag.purse")), el("p", "note", bank?.n ? t("bag.money-safe", { sum: purse.words, kept: bank.words, place: shown(bank.what) }) : t("bag.money", { sum: purse.words }))] : []), el("h2", "", carried.length > 1 ? t("bag.carry-n", { n: carried.length }) : t("bag.carry")), ...(armsFull(bulk) ? [el("p", "note", armsFull(bulk))] : []), ...bagged(sifts.side, thingLine), el("h2", "", t("bag.are")), el("p", "note", "", el("b", "", state.self.name), state.self.who), ...peopleOnSheet(), button(t("self.change"), openSelf), el("p", "note", capital(t.label("wounds", wounds))),
    el("div", "stats", "", ...stats.list.flatMap((s) => [el("b", "", t.label("stat", s.name)), el("span", "", s.lift ? `${s.value - s.lift} +${s.lift}` : String(s.value)), el("i", "", t.label("stat-what", s.what))])), ...(stats.isChosen ? [] : [button(t("bag.share"), openSheet)]), ...(skills ? skillLines(skills) : [])],
};
function renderSide() {
  if (shownPage === "story") fetchOlder();
  sifts.side.place.hidden = shownPage !== "belongings" || !state.carried.length;
  const lines = write[shownPage](state), now = shownPage + lines.map((l) => l.outerHTML).join("");
  for (const b of side.querySelectorAll("[data-page]")) b.setAttribute("aria-pressed", b.dataset.page === shownPage);
  if (now === written) return;
  const isNewPage = !written, high = book.scrollHeight, from = book.scrollTop;
  written = now; book.replaceChildren(...lines);
  // Somebody reading further down is not moved by a new line at the top.
  book.scrollTop = !isNewPage && from > 4 ? from + book.scrollHeight - high : 0;
}

/** Somebody means to fight. Striking is a turn like any other; paying needs no game master, and nor does running. */
function renderFoe() {
  const { foe } = state, box = $("#foe");
  box.hidden = !foe;
  if (!foe) return;
  text(box.querySelector("p"), t("foe.means", { who: foe.who }));
  text($("[data-do=strike]"), state.held ? t("foe.strike-with", { thing: shown(state.held) }) : t("foe.strike")); $("[data-do=pay]").hidden = !foe.purse; text($("[data-do=pay]"), t("foe.pay", { sum: shown(foe.purse ?? "") })); for (const b of box.querySelectorAll("button")) b.disabled = isBusy;
}
const strikeFoe = () => { if (state.foe) speak(speech(state.held ? "say.strike-with" : "say.strike", { who: state.foe.who, thing: full(state.held) })); };

// --- Who the player is ---

function peopleOnSheet() {
  const nature = natureSheet(state.ownNature, t, (line) => el("p", "note", line));
  const p = state.playerPeople; if (!p) return nature;
  return [...nature,el("p", "note", t("you.people", { people: (p[t.code] ?? p.en).many })),
    ...[p.gift, p.limit].filter(Boolean).map((effect) => el("p", "note", effect[t.code] ?? effect.en))];
}

const sheet = $("#sheet"); let shares = null;
/** The points are shared out once in a story, before it goes on. */
function openSheet() { document.exitPointerLock?.(); keys.clear(); shares ??= Object.fromEntries(state.stats.list.map((s) => [s.key, s.suggested])); renderSheet(); if (!sheet.open) sheet.showModal(); }
function renderSheet() {
  const { list, points } = state.stats, left = points - Object.values(shares).reduce((a, b) => a + b, 0);
  text(sheet.querySelector("p"), `${state.self.name}. ${state.self.who} ${t("sheet.how", { points })}`);
  const step = (s, by, words) => { const b = el("button", "", words); b.type = "button"; b.dataset.step = `${s.key}${by}`; b.setAttribute("aria-label", t(by > 0 ? "sheet.more" : "sheet.less", { stat: t.label("stat", s.name) })); b.disabled = by > 0 ? !left || shares[s.key] >= 10 : shares[s.key] <= 1; b.onclick = () => { shares[s.key] += by; renderSheet(); sheet.querySelector(`[data-step="${b.dataset.step}"]`)?.focus(); }; return b; };
  sheet.querySelector("div").replaceChildren(...peopleOnSheet(), ...list.map((s) => el("div", "row", "", el("span", "", "", el("b", "", t.label("stat", s.name)), el("small", "", t.label("stat-what", s.what))), step(s, -1, "−"), el("b", "", String(shares[s.key])), step(s, 1, "+"))));
  text(sheet.querySelector("footer span"), left ? t("sheet.left", { n: left }) : t("sheet.done")); $("[data-do=settle]").disabled = left !== 0 || isBusy;
}
async function settleSheet() { await act("/stats", { stats: shares }); if (state.stats.isChosen) { sheet.close(); if (state.skills && !state.skills.isChosen) openSkills(); else hold(); } }

/** Who the player is, which is theirs to say at any time. */
const selfSheet = $("#self");
function openSelf() {
  document.exitPointerLock?.(); keys.clear();
  const { name, who, called } = state.self, field = (id, value, most) => { const box = Object.assign(el("input"), { value, maxLength: most, name: id }), label = el("label", "", t(`self.${id}`)); label.append(box); return label; };
  selfSheet.querySelector("div").replaceChildren(field("name", name, 40), field("who", who, 160), field("called", called, 40));
  text(selfSheet.querySelector("footer span"), ""); if (!selfSheet.open) selfSheet.showModal();
}
async function settleSelf() {
  const said = Object.fromEntries([...selfSheet.querySelectorAll("input")].map((i) => [i.name, i.value.trim()])), before = state.turn;
  await act("/become", said);
  if (state.turn !== before) { selfSheet.close(); hold(); } else text(selfSheet.querySelector("footer span"), $("#say").textContent);
}

/** What they were good at before the story began, in their own words. The story's own suggestions are there to be kept or written over. */
const skillSheet = $("#skills");
function openSkills() {
  document.exitPointerLock?.(); keys.clear();
  const { suggested, most } = state.skills, field = (tag, words, value) => Object.assign(el(tag), { value, ariaLabel: words, placeholder: words });
  skillSheet.querySelector("div").replaceChildren(...Array.from({ length: most }, (_, i) => {
    const s = suggested[i] ?? { name: "", what: "", stat: state.stats.list[0].key }, pick = el("select", "", "", ...state.stats.list.map((x) => Object.assign(el("option", "", t.label("stat", x.name)), { value: x.key })));
    Object.assign(pick, { value: s.stat, ariaLabel: t("skills.leans", { n: i + 1 }) });
    return el("div", "skill", "", Object.assign(field("input", t("skills.name"), s.name), { maxLength: 32 }), pick, Object.assign(field("input", t("skills.what"), s.what), { maxLength: 120 }));
  }));
  text(skillSheet.querySelector("footer span"), "");
  if (!skillSheet.open) skillSheet.showModal();
}
async function settleSkills() {
  const skills = [...skillSheet.querySelectorAll(".skill")].map((r) => { const [name, stat, what] = r.children; return { name: name.value.trim(), stat: stat.value, what: what.value.trim() }; }).filter((s) => s.name);
  await act("/skills", { skills });
  // Whatever is wrong is said by the page behind the sheet, so it is said here too.
  if (state.skills.isChosen) { skillSheet.close(); hold(); } else text(skillSheet.querySelector("footer span"), $("#say").textContent);
}

/** A place the player spoke of going to. They are only taken there if they say so, and have been there before. */
let answered = -1;
function renderTrip() {
  const { trip, turn, self: { claim } } = state, box = $("#trip"), isClaim = Boolean(claim);
  box.hidden = !(trip || claim) || answered === turn;
  text(box.querySelector("p"), isClaim ? t("self.ask", claim) : told(trip?.words));
  for (const b of box.querySelectorAll("button")) { b.hidden = !isClaim && !trip?.canGo; text(b, t(isClaim ? (b.dataset.do === "go" ? "self.yes" : "self.no") : b.dataset.do === "go" ? (trip?.join ? "trip.agree" : "trip.yes") : "trip.no")); }
}
// --- Setting out on a journey ---

/** Whether the player is reading the board, or out of doors has asked what it takes to set out. Neither is ever shown unasked. */
let isAtBoard = false, noticed = "null";
/** What the board says in the front room of a house where journeys begin. */
function noticeOf(s) {
  const lines = [...(s.passages ?? []).map((p) => told(p.words)), ...(s.crossing ? [t("trek.ready", { name: s.crossing.name, place: s.crossing.place, days: s.crossing.days })] : [])];
  return s.room?.ways.some((w) => w.link?.endsWith("/front")) && lines.length ? { title: t("board.title"), lines } : null;
}
const BOARD_REACH = 3.4, isByBoard = () => Boolean(room.board) && Math.hypot(room.board.x - me.x, room.board.z - me.z) < BOARD_REACH;
/** Where there is a wall for it the board is what opens it, and elsewhere a line under the story. */
const hasBoard = () => Boolean(state.room && room.board);
function openBoard() { if (isBusy) return; chest = seller = null; isMaking = false; renderChest(); isAtBoard = true; renderJourneys(); keys.clear(); document.exitPointerLock?.(); }
function leaveBoard() { if (!isAtBoard) return; isAtBoard = false; renderJourneys(); }
function closeBoard() { leaveBoard(); hold(); }
function renderJourneys() {
  const { passages = [], crossing, trek } = state, isOffered = Boolean(passages.length || crossing) && !trek, box = $("#journeys"), isElsewhere = state.room && !noticeOf(state);
  if (!isOffered || isElsewhere) isAtBoard = false;
  box.hidden = !isOffered || isElsewhere || (hasBoard() && !isAtBoard);
  box.replaceChildren(isAtBoard ? el("header", "", "", el("b", "", t("board.title")), press(t("chest.close"), closeBoard)) : press(t("board.ask"), openBoard));
  renderPassages(); renderTrek();
}
/** What leaves from the room the player is in. Paying is a button; for any other terms they have to talk. */
function renderPassages() {
  const box = $("#passages"), list = isAtBoard ? state.passages ?? [] : []; box.hidden = !list.length;
  box.replaceChildren(...list.map((p) => { const b = el("button", "", t("passage.take")); b.disabled = !p.canPay; b.addEventListener("click", () => { b.blur(); act("/board", { to: p.id, how: "pay" }, { isTrip: true }); }); return el("p", "bare", "", `${told(p.words)} `, b); }));
}
const press = (words, work, isOff = false) => { const b = el("button", "", words); b.disabled = isOff; b.addEventListener("click", () => { b.blur(); work(); }); return b; };
/** Making ready for a crossing of one's own, and then the days of it. How the player goes and eats is kept from one day to the next. */
const manner = { pace: "steady", ration: "full" }; let stockOf = null;
function renderTrek() {
  const box = $("#trek"), { trek: k } = state, c = isAtBoard ? state.crossing : null; box.hidden = !(c || k);
  if (k) {
    const pick = (what, list) => { const s = el("select", ""); s.append(...list.map((x) => Object.assign(document.createElement("option"), { value: x, textContent: t(`${what}.${x}`) }))); s.value = manner[what]; s.addEventListener("change", () => { manner[what] = s.value; }); return el("label", "", `${t(`trek.${what}`)} `, s); };
    const go = (isBack) => act("/trek", { ...manner, isBack }, { isTrip: true });
    box.replaceChildren(el("p", "bare", "", el("b", "", t(k.isBack ? "trek.back-day" : "trek.day", { name: k.name, day: k.day, gone: k.gone, place: k.to }))), el("p", "bare", t("trek.state", { by: k.by, food: k.food, water: k.water, health: t(`health.${k.health}`) })),
      el("p", "bare", "", pick("pace", k.paces), " ", pick("ration", k.rations), " ", press(t("trek.on"), () => go(k.isBack), Boolean(state.foe)), " ", press(t("trek.turn"), () => go(!k.isBack), Boolean(state.foe))));
  } else if (c) {
    const n = Object.assign(document.createElement("input"), { type: "number", min: 1, max: c.most, value: Math.max(1, Math.min(c.most, stockOf ?? c.days)) }); n.setAttribute("aria-label", t("trek.stock", { n: "", price: c.foodPrice })); const price = press("", () => act("/stock", { days: Number(n.value) }), c.most < 1), show = () => { stockOf = Number(n.value); text(price, t("trek.stock", { n: Number(n.value) || 0, price: c.foodPrice })); }; n.addEventListener("input", show); n.disabled = c.most < 1; show();
    box.replaceChildren(el("p", "bare", "", el("b", "", t("trek.ready", { name: c.name, place: c.place, days: c.days }))), el("p", "bare", t(c.by ? "trek.has" : "trek.has-none", { by: c.by, food: c.food, room: c.room })),
      el("p", "bare", "", ...c.means.map((m) => press(t("trek.buy", { name: m.name, price: m.price }), () => act("/fit", { means: m.id }), !m.canPay)), " ", n, " ", price, " ", press(t("trek.set-out"), () => act("/set-out", {}, { isTrip: true }))), ...(c.built.length ? [el("p", "bare", t("trek.built", { names: c.built.join(", ") }))] : []));
  }
}
const isAsked = () => !$("#trip").hidden && Boolean(state.self.claim || state.trip?.canGo) && !isBusy;
function answerTrip(isYes) {
  if (!isAsked()) return;
  const { trip, self: { claim } } = state; answered = state.turn; renderTrip();
  if (claim) { if (isYes) act("/become", claim); return; }
  const { building, passage, how, join, price } = trip;
  if (join) { if (isYes) act("/along", { who: join, what: "join", price }); return; }
  if (isYes && passage) return void act("/board", { to: passage, how }, { isTrip: true });
  if (isYes) act("/walk", { building }, { isTrip: true });
}

// --- Buying and selling ---

/** Whoever the player is trading with, by key. The server owns the prices; the asking price needs no game master, and haggling is talk. */
let seller = null, isMaking = false;
const shopOf = (key) => state.shops.find((s) => s.who === key), traderNear = () => (shopOf(target?.info?.key) ?? shopOf(focus) ?? state.shops[0])?.who ?? null;
const isStillWith = (key) => { const o = (state.room ? folk.in : folk.out).people.get(key); return Boolean(o && shopOf(key)) && Math.hypot(o.body.position.x - me.x, o.body.position.z - me.z) < REACH.shop; };
function openShop(key) { if (isBusy || !key) return; if (!isStillWith(key)) return say(t("no.closer-to-them")); leaveBoard(); chest = null; isMaking = false; seller = key; focus = key; renderCard(); renderChest(); keys.clear(); document.exitPointerLock?.(); }
const coins = (n) => (n === 1 ? `1 ${region.coin.one}` : `${n} ${region.coin.many}`);
const buyOne = (w) => act("/buy", { who: seller, kind: w.kind, price: w.price }), sellOne = (w) => act("/sell", { who: seller, kind: w.kind, price: w.price });
/** Writes the start of an offer, and leaves the sum to the player: a turn like any other. */
function haggleOver(kind, isSale) {
  const box = $("textarea"), words = speech(isSale ? "say.ask" : "say.offer", { coins: region.coin.many, thing: full(kind) }), at = words.indexOf("__");
  closeChest(); type(); box.value = words; box.setSelectionRange(at, at + 2);
}

// --- What is in a chest ---

/** The piece that is being looked into, by its own name. It is opened by the server, and only listed here. */
let chest = null;
const pieceOf = (id) => state.room?.furniture.find((f) => f.piece === id), isStillBy = (f) => { const x = clamp(me.x, f.x, f.x + f.w), z = clamp(me.z, f.y, f.y + f.d); return Math.hypot(x - me.x, z - me.z) < REACH.chest; };
/** Everybody in the room who would see a hand go into it. */
const eyes = () => (state.room ? state.folk.filter((p) => p.isHere && !p.isComing && !/unconscious|dead/.test(p.state ?? "")).map((p) => p.name ?? p.words) : []);
const seenBy = () => { const all = eyes(); return all.length ? ` ${t(all.length > 1 ? "chest.sees-many" : "chest.sees-one", { who: listed(all) })}` : ""; };
async function openChest(piece) {
  if (pieceOf(piece)?.box?.state !== "open") await act("/open", { piece });
  if (pieceOf(piece)?.box?.state !== "open") return;
  leaveBoard(); chest = piece; isMaking = false; renderChest(); keys.clear(); document.exitPointerLock?.();
}
/** A lock that gives leaves the piece open. */
async function pickChest(piece) { await act("/pick", { piece }); if (pieceOf(piece)?.box?.state === "open") openChest(piece); }
function closeChest() { if (!chest && !seller && !isMaking) return; chest = seller = null; isMaking = false; sifts.chest.clear(); renderChest(); hold(); }
const goods = () => pieceOf(chest).box.things;
const takeOut = ({ kind, isTheirs }) => act("/take-out", { piece: chest, kind, isTheirs }), putIn = (kind) => act("/put-in", { piece: chest, kind });
/** Built only when something in it has changed, so that a button keeps its place under the mouse and the keyboard. */
let chested = "";
function renderChest() {
  const box = $("#chest"), f = chest && pieceOf(chest);
  if (seller) return renderShop(box);
  if (isMaking) return renderMaking(box);
  if (!f?.box?.things) { chest = null; sifts.chest.clear(); box.hidden = true; chested = ""; return; }
  const now = JSON.stringify([chest, f.box.things, state.carried, seenBy(), isBusy]);
  if (now === chested) return;
  chested = now; box.hidden = false;
  const choice = (words, run, { note, n, look } = {}) => { const b = button(words, run); b.disabled = isBusy; if (look) b.title = look; if (note) b.append(el("small", "", note)); if (n) b.prepend(Object.assign(document.createElement("kbd"), { textContent: n })); return b; };
  const [inside, mine] = box.querySelectorAll(":scope > div");
  inside.replaceChildren(
    el("header", "", "", el("b", "", t("chest.in", { piece: shown(f.kind) })), choice(t("chest.close"), closeChest)),
    ...(f.box.things.length ? f.box.things.map((x, i) => choice(t("chest.take", { thing: shown(x.kind) }), () => takeOut(x), { note: x.isTheirs ? t("chest.not-yours") : "", n: i < 9 ? String(i + 1) : "", look: entryFor(known, x.kind)?.look })) : [el("p", "none", t("chest.empty"))]),
    ...(f.box.things.some((x) => x.isTheirs) && eyes().length ? [el("p", "warn", `${t("chest.warn")}${seenBy()}`)] : []),
    el("b", "", t("chest.put")));
  sifts.chest.place.hidden = !state.carried.length;
  mine.replaceChildren(...bagged(sifts.chest, (x) => choice(counted(x), () => putIn(x.kind), { look: x.look })));
}

function renderShop(box) {
  const shop = shopOf(seller), who = state.folk.find((p) => p.key === seller);
  if (!shop || !who) { seller = null; sifts.chest.clear(); box.hidden = true; chested = ""; return; }
  const now = JSON.stringify([shop, who.name, state.purse, state.bank, state.bulk, isBusy]);
  if (now === chested) return;
  chested = now; box.hidden = false; sifts.chest.place.hidden = true;
  const line = (w, i, isSale) => {
    const cannot = isSale ? !w.canPay && t("shop.no-till") : state.purse.n < w.price ? t("shop.dear") : isBulky(known, w.kind) && state.bulk.has >= state.bulk.limit && t("shop.arms-full");
    const main = button(t(isSale ? "shop.sell" : "shop.buy", { thing: shown(w.kind) }), () => (isSale ? sellOne : buyOne)(w)), talk = button(t("shop.haggle"), () => haggleOver(w.kind, isSale));
    main.append(el("small", "", [coins(w.price), w.isSettled && t("shop.last-word"), w.n > 1 && t("shop.left", { n: w.n }), cannot].filter(Boolean).join(", ")));
    main.title = entryFor(known, w.kind)?.look ?? ""; main.disabled = isBusy || Boolean(cannot); talk.disabled = isBusy || w.isSettled; talk.setAttribute("aria-label", t("shop.haggle-over", { thing: shown(w.kind) }));
    if (!isSale && i < 9) main.prepend(Object.assign(document.createElement("kbd"), { textContent: String(i + 1) }));
    return el("div", "ware", "", main, talk);
  };
  const [theirs, mine] = box.querySelectorAll(":scope > div");
  theirs.replaceChildren(el("header", "", "", el("b", "", capital(who.name ?? who.words)), button(t("chest.close"), closeChest)), ...(state.purse ? [el("p", "", t("shop.have", { sum: state.purse.words }))] : []),
    ...(!shop.isShop ? [] : shop.wares.length ? shop.wares.map((w, i) => line(w, i, false)) : [el("p", "none", t("shop.sold-out"))]));
  mine.replaceChildren(...(shop.isShop ? [el("b", "", t("shop.would-buy")), ...(shop.buys.length ? shop.buys.map((w, i) => line(w, i, true)) : [el("p", "none", t("shop.nothing-to-buy"))])] : []),
    ...(shop.isBank ? bankLines() : []), ...(shop.lessons.length ? [el("b", "", t("shop.would-teach")), ...shop.lessons.map(lessonLine)] : []), ...(shop.orders.length ? [el("b", "", t("shop.would-make")), ...shop.orders.map((w) => workLine(w, seller))] : []));
}

/** Money put by is safe from robbers. Any sum can be named in words; these are the common ones. */
function bankLines() {
  const { purse, bank } = state, move = (words, amount, has) => { const b = button(words, () => act("/bank", { who: seller, amount })); b.disabled = isBusy || has < Math.abs(amount) || !amount; return b; };
  return [el("b", "", t("bank.keeps", { place: shown(bank.what) })), el("p", "", bank.n ? t("bank.have", { sum: bank.words }) : t("bank.none")),
    el("div", "sums", "", move(t("bank.in-10"), 10, purse.n), move(t("bank.in-all"), purse.n, purse.n), move(t("bank.out-10"), -10, bank.n), move(t("bank.out-all"), -bank.n, bank.n))];
}
function lessonLine(l) {
  const cannot = l.why ? told(l.why) : l.price > (state.purse?.n ?? 0) ? t("shop.dear") : null, b = button(capital(l.skill), () => act("/learn", { who: seller, skill: l.skill, price: l.price }));
  b.append(el("small", "", [t("lesson.n", { n: l.n, of: l.of }), t("lesson.hours"), l.price ? coins(l.price) : t("lesson.free"), cannot].filter(Boolean).join(", "))); b.title = l.what; b.disabled = isBusy || Boolean(cannot);
  return b;
}

// --- Making things ---

/** What can be made where the player stands, out of what they carry. The server knows how; nothing here takes a game master. */
function openMaking() { if (isBusy || !state.making) return; leaveBoard(); chest = seller = null; isMaking = true; renderChest(); keys.clear(); document.exitPointerLock?.(); }
const inWords = (kinds) => listed([...new Set(kinds)].map((k) => { const n = kinds.filter((x) => x === k).length; return n > 1 ? `${shown(k)} ×${n}` : shown(k); }));
/** One piece of work: the player's own, or one somebody would do for them at a price. */
function workLine(w, who = null, n = null) {
  const isDear = who && w.price > (state.purse?.n ?? 0), cannot = w.why ? told(w.why) : w.lacking.length ? t("make.lacks", { things: inWords(w.lacking) }) : isDear ? t("shop.dear") : null;
  const b = button(t(w.isBetter ? "make.improve" : w.n > 1 ? "make.make-n" : "make.make", { thing: shown(w.kind), n: w.n }), () => act("/make", { id: w.id, ...(who ? { who, price: w.price } : {}) }));
  b.append(el("small", "", [minutes(w.minutes), who && coins(w.price), w.uses.length && !cannot && t("make.uses", { things: inWords(w.uses) }), w.skill && t("make.skill", { skill: w.skill }), w.missing && !cannot && t("make.makes-do", { thing: shown(w.missing) }), cannot].filter(Boolean).join(", ")));
  b.title = entryFor(known, w.kind)?.look ?? ""; b.disabled = isBusy || Boolean(cannot);
  if (n) b.prepend(Object.assign(document.createElement("kbd"), { textContent: n }));
  return b;
}
function renderMaking(box) {
  const { list, elsewhere } = state.making, now = JSON.stringify([state.making, isBusy]);
  if (now === chested) return;
  chested = now; box.hidden = false; sifts.chest.place.hidden = true;
  const [all, more] = box.querySelectorAll(":scope > div");
  all.replaceChildren(el("header", "", "", el("b", "", t("make.title")), button(t("chest.close"), closeChest)), ...(list.length ? list.map((w, i) => workLine(w, null, i < 9 ? String(i + 1) : null)) : [el("p", "none", t("make.none"))]));
  more.replaceChildren(...(elsewhere.length ? [el("p", "none", t("make.elsewhere", { places: listed(elsewhere.map(full)) }))] : []), el("p", "none", t("make.odd")));
}

/** Searching takes game time, and nothing else: no game master is asked. */
const SEARCH = (f) => (f?.look ? act("/search", { piece: f.piece }) : say(t("no.searched-out")));
const minutes = (n) => t("hint.minutes", { n });

function speak(words) {
  if (isBusy || !words.trim()) return;
  $("#story").replaceChildren(line("said", words), line("plain waiting", t("talk.waiting", { n: 0 }))); shownStory = state.story.at(-1)?.n ?? -1;
  act("/turn", { words }, { isTold: true });
}
function listen() { $("#story").replaceChildren(line("plain waiting", t("talk.waiting", { n: 0 }))); shownStory = state.story.at(-1)?.n ?? -1; act("/turn", {}, { isTold: true }); }

// --- What the player is looking at ---

const REACH = { person: 4.2, door: 3, thing: 2.3, chest: 1.9, shop: 5 }, LABEL = 6;
/** The part of a piece of furniture nearest to where the player is looking, since a bed is more than its middle. */
const ahead = (f) => { const d = Math.max(0.5, Math.hypot(f.x + f.w / 2 - me.x, f.y + f.d / 2 - me.z)); return { x: clamp(me.x + aim.x * d, f.x, f.x + f.w), z: clamp(me.z + aim.z * d, f.y, f.y + f.d) }; };
function candidates() {
  const list = [], people = state.room ? folk.in : folk.out;
  for (const o of people.people.values()) list.push({ type: "person", info: o.info, at: o.body.position, y: 1.4, reach: REACH.person, words: t(o.info.isComing ? (o.info.isBeast ? "hint.beast-comes" : "hint.listen") : o.info.isBeast && !o.info.along && !o.info.animal ? "hint.beast" : "hint.talk", { who: o.info.name ?? capital(o.info.words) }), run: () => { focus = o.info.key; renderCard(); if (o.info.isComing) return listen(); type(); } });
  for (const l of lying) { const isNear = Math.hypot(l.mesh.position.x - me.x, l.mesh.position.z - me.z) < REACH.thing; list.push({ type: "thing", kind: l.kind, at: l.mesh.position, y: 0.1, reach: LABEL, words: isNear ? t("hint.pick-up", { thing: shown(l.kind) }) : capital(shown(l.kind)), run: isNear ? () => act("/take", { kind: l.kind }) : null }); }
  // Anything else within reach comes before the furniture.
  if (state.room) for (const f of state.room.furniture) {
    const isNear = f.box && isStillBy(f), opening = f.box?.state === "open" ? "hint.look-into" : f.box?.state !== "locked" ? "hint.open" : f.box.hasKey ? "hint.open-key" : "hint.open-locked", isPicked = f.box?.canPick && !f.box.hasKey;
    list.push({ type: "fixture", kind: f.kind, piece: f.piece, at: ahead(f), y: Math.min(1.4, Math.max(0.3, eyeHeight() + aim.y * 1.6)), reach: 2.4, words: isPicked && isNear ? t("hint.pick-lock", { thing: shown(f.kind) }) : f.box && isNear ? t(opening, { thing: shown(f.kind) }) : capital(shown(f.kind)), run: isNear ? () => (isPicked ? pickChest(f.piece) : openChest(f.piece)) : null });
  }
  // It is told from across the room what it is, and read from near by.
  if (hasBoard()) list.push({ type: "board", at: room.board, y: BOARD.y, reach: 9, words: t(isByBoard() ? "hint.board-read" : "hint.board"), run: isByBoard() ? openBoard : null });
  if (state.room) for (const x of state.room.traps ?? []) if (!x.isHid) { const isLively = isLive(x), thing = shown(x.kind); list.push({ type: "trap", at: ahead(x.rect), y: 0.05, reach: 3.2, look: x.look, words: t(isLively ? "hint.trap-jam" : x.state === "jammed" ? "hint.trap-jammed" : "hint.trap-sprung", { thing }), run: isLively ? () => act("/trap", { trap: x.id, how: "jam" }) : null, far: isLively ? () => act("/trap", { trap: x.id, how: "far" }) : null }); }
  // A step sent first can change what each way out is called, so it is looked up again by its link.
  const now = (link) => [...(state.room?.ways ?? []), ...(state.yard?.ways ?? []), ...state.gates, ...state.mouths].find((x) => x.link === link)?.id;
  const pick = (w) => () => act("/pick", () => { const way = now(w.link); return way ? { way } : null; });
  const go = (w) => w.canPick ? pick(w) : () => act("/walk", () => { const way = now(w.link); if (!way) say(t("no.reach")); return way ? { way } : null; }, { link: w.link }), note = (s) => (s === "open" ? "" : ` (${t.label("state", s)})`), goes = (w) => (w.where === "up" || w.where === "down" ? `hint.${w.where}` : w.to === "outside" ? "hint.outside" : "hint.through");
  if (state.room) for (const w of room.ways) list.push({ type: "door", at: w, y: 1.1, reach: REACH.door, words: w.canPick ? t("hint.pick-lock", { thing: shown(w.kind) }) : `${t(goes(w), { way: shown(w.kind) })}${note(w.state)}`, run: go(w) });
  else if (state.yard) for (const w of state.yard.ways) list.push({ type: "door", at: { x: w.at[0], z: w.at[1] }, y: 1.1, reach: 3.4, words: `${t("hint.through", { way: shown(w.kind) })}${note(w.state)}`, run: go(w) });
  else {
    for (const b of land.solid?.boxes ?? []) {
      if (b.isHid) { const gap = Math.hypot(b.at[0] - me.x, b.at[1] - me.z), k = Math.min(0.85, (Math.min(b.w, b.d) / 2) / gap); list.push({ type: "trap", at: { x: b.at[0] + (me.x - b.at[0]) * k, z: b.at[1] + (me.z - b.at[1]) * k }, y: 0.9, reach: 4, words: t("hint.mound"), far: () => act("/seek", { building: b.id }), farWords: "hint.seek" }); continue; }
      const [ux, uz] = b.dir, i = b.front.x - b.w / 2, j = -b.d / 2, d = state.doors.find((x) => x.building === b.id);
      list.push({ type: "door", at: { x: b.at[0] + ux * i - uz * j, z: b.at[1] + uz * i + ux * j }, y: 1.1, reach: REACH.door, words: d?.canPick ? t("hint.pick-lock", { thing: shown(b.kind) }) : `${t("hint.in", { place: shown(b.kind) })}${d ? (d.guarded ? ` ${t("hint.barred")}` : note(d.state)) : ""}`, run: () => act(d?.canPick ? "/pick" : "/walk", () => { const now = state.doors.find((x) => x.building === b.id); if (!now) { say(t("no.reach-door")); return null; } return { way: now.id }; }, { link: `${b.id}/front` }) });
    }
    // Trees and rocks can be looked at too. The nearest will do: they are not things to pick out one by one.
    for (const [x, z, r, kind] of land.solid?.round ?? []) {
      const gap = Math.hypot(x - me.x, z - me.z);
      if (!kind || gap > r + 2.2) continue;
      // Aimed at from its near side, since a boulder is wider than its middle.
      const k = Math.min(0.8, r / gap); list.push({ type: "fixture", kind, at: { x: x + (me.x - x) * k, z: z + (me.z - z) * k }, y: Math.min(kind === "tree" ? 2 : r, Math.max(0.2, eyeHeight() + aim.y * gap * 0.8)), reach: 2.6, words: capital(shown(kind)) });
    }
    for (const y of state.gates) list.push({ type: "door", at: { x: y.at[0], z: y.at[1] }, y: 1, reach: 3.4, words: `${t("hint.through", { way: shown(y.kind) })}${note(y.state)}`, run: go(y) });
    for (const m of state.mouths) list.push({ type: "door", at: { x: m.at[0], z: m.at[1] }, y: 0.4, reach: 3.5, words: t("hint.climb", { way: shown(m.kind) }), run: go(m) });
  }
  return list;
}
/**
 * Which way the player looks, in degrees clockwise from north. A room is laid out along its building's front,
 * so indoors the building's own direction comes into it.
 */
function heading() {
  let x = -Math.sin(me.yaw), z = -Math.cos(me.yaw);
  if (state.room) { const [ux, uz] = state.room.dir; [x, z] = [ux * x - uz * z, uz * x + ux * z]; }
  return ((Math.atan2(x, -z) * 180) / PI + 360) % 360;
}
const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"], marksOf = POINTS.map((name) => { const e = Object.assign(document.createElement("span"), { textContent: t.label("compass", name) }); $("#compass").append(e); return e; });
let turned = null;
/** Slides the eight names along so that whatever lies ahead is in the middle. */
function showCompass() {
  const h = heading();
  if (turned !== null && Math.abs(h - turned) < 0.2) return;
  turned = h;
  marksOf.forEach((e, i) => { const off = ((i * 45 - h + 540) % 360) - 180, gap = Math.abs(off); e.style.transform = `translateX(calc(${(off * 1.35).toFixed(1)}px - 50%))`; e.style.opacity = Math.max(0, 1 - gap / 95).toFixed(2); e.className = gap <= 22.5 ? "ahead" : ""; });
}
/** The floor under a spot: the land out of doors, and level inside. */
const eyeHeight = () => state?.ownNature?.eye ?? EYE * (state?.playerPeople?.tall ?? 1);
const floor = (x, z) => (state.room ? 0 : land.height(x, z));
const aim = new THREE.Vector3(), way = new THREE.Vector3();
function find() {
  camera.getWorldDirection(aim); let best = null, score = 0.8;
  for (const c of candidates()) { way.set(c.at.x - me.x, c.y + floor(c.at.x, c.at.z) - floor(me.x, me.z) - eyeHeight(), c.at.z - me.z); const gap = way.length(); if (Math.hypot(way.x, way.z) > c.reach) continue; const facing = way.multiplyScalar(1 / gap).dot(aim) + (c.type === "person" || (c.type === "trap" && c.run) ? 0.04 : c.type === "fixture" ? -0.05 : 0); if (facing > score) { score = facing; best = c; } }
  // A cliff is climbed by looking at it, if nothing else is nearer to hand.
  const cliff = best ? null : cliffAhead(); if (cliff) best = { type: "cliff", words: t(cliff.isUp ? "hint.cliff-up" : "hint.cliff-down", { n: cliff.n }), run: () => act("/climb", { to: cliff.to }) };
  target = best;
  const hint = $("#hint");
  const key = (k) => Object.assign(document.createElement("kbd"), { textContent: k });
  if (chest || seller || isMaking || isAtBoard || isBusy || isTyping()) return text(hint, "");
  // Looking down at bare boards is how to say that one means the room itself.
  if (!best) return state.room?.base.look && me.pitch < -0.45 ? hint.replaceChildren(key("F"), ` ${t("hint.search-room", { time: minutes(state.room.base.look) })}`) : text(hint, "");
  hint.replaceChildren(...(best.run ? [key("E"), ` ${best.words}`] : [best.words]), ...(best.far ? [document.createElement("br"), key("F"), ` ${t(best.farWords ?? "hint.trap-far")}`] : []), ...(best.look ? [el("small", "", best.look)] : []), ...(best.piece ? (pieceOf(best.piece)?.look ? [document.createElement("br"), key("F"), ` ${t("hint.search", { time: minutes(pieceOf(best.piece).look) })}`] : []) : closer(best) ? [document.createElement("br"), key("F"), ` ${t("hint.closer")}`] : []), ...(shopOf(best.info?.key) ? [document.createElement("br"), key("B"), ` ${t("hint.trade")}`] : []), ...(state.making?.spots.includes(best.piece) ? [document.createElement("br"), key("C"), ` ${t("hint.make")}`] : []));
}
/** What the player would say to look closer at something, or nothing if it is a door. */
const closer = (x) => (x?.type === "person" ? speech("say.look-person", { who: x.info.name ?? x.info.words }) : x?.kind ? speech("say.look", { thing: full(x.kind) }) : null);
/** Writes the words and leaves the sending to the player, since an answer takes a turn. */
function lookCloser() {
  if (isBusy) return;
  if (target?.far) return target.far();
  if (target?.piece) return SEARCH(pieceOf(target.piece));
  if (state.room && !target) return SEARCH(state.room.base);
  const words = closer(target), look = target?.type !== "person" && target?.kind && entryFor(known, target.kind)?.look;
  if (!words || isBusy) return;
  // What is already written down costs nothing to read.
  if (look) { const box = $("#story"); box.replaceChildren(line("said", capital(shown(target.kind))), line("", look)); box.hidden = false; box.scrollTop = 0; shownStory = state.story.at(-1)?.n ?? -1; toldAt = [me.x, me.z]; return; }
  type(); $("textarea").value = words; }

// --- Moving ---

const isFree = (x, z) => { if (state.room) return room.isFree(x, z); if (state.yard) { const [i, j] = land.local(state.yard, x, z); return Math.abs(i) < state.yard.w / 2 - 0.55 && Math.abs(j) < state.yard.d / 2 - 0.55; } return land.isFree(x, z) && ![...folk.out.people.values()].some((o) => !isFollowing(o) && Math.hypot(o.body.position.x - x, o.body.position.z - z) < 0.5); };
/** Water stops people, and so does land that has not come yet. Either should say so rather than be a wall nobody can see. */
let toldWhy = -Infinity;
function sayWhy(name) { if (performance.now() - toldWhy < 6000) return; toldWhy = performance.now(); say(t(name)); }
/** Up a steep slope one goes slower, and down one a little. */
function uphill(ahead, aside) {
  if (state.room || state.yard || !land.highAt(me.x, me.z)) return 1;
  const x = -Math.sin(me.yaw) * ahead + Math.cos(me.yaw) * aside, z = -Math.cos(me.yaw) * ahead - Math.sin(me.yaw) * aside, l = Math.hypot(x, z) || 1, rise = land.height(me.x + (x / l) * 1.5, me.z + (z / l) * 1.5) - land.height(me.x, me.z);
  return 1 / (1 + (rise > 0 ? 1.5 : 0.35) * Math.max(0, Math.abs(rise) / 1.5 - 0.12));
}
/** The cliff the player is walking at, if any: which way, how high, and whether it goes up. */
function cliffAhead() {
  if (state.room || state.yard || !land.highAt(me.x, me.z)) return null;
  const x = -Math.sin(me.yaw), z = -Math.cos(me.yaw), at = (d) => [me.x + x * d, me.z + z * d], is = (d) => land.isCliff(...at(d)); let d = 0; while (d < 5 && !is(d)) d += 0.6; if (d >= 2.8) return null;
  // The first firm ground beyond it, found just as the game finds it, or a climb would be offered that comes to nothing.
  const foot = d; while (d < foot + 110 && (is(d) || !land.isDry(...at(d)) || is(d + 0.6))) d += 0.6; if (d >= foot + 110) return null; const h = land.height(me.x + x * d, me.z + z * d) - land.height(me.x, me.z); return Math.abs(h) < 1.2 ? null : { to: [x, z], n: Math.round(Math.abs(h)), isUp: h > 0 };
}
function move(dt) {
  const has = (...c) => c.some((k) => keys.has(k)), ahead = has("KeyW", "ArrowUp") - has("KeyS", "ArrowDown"), aside = has("KeyD") - has("KeyA");
  me.yaw += (has("ArrowLeft") - has("ArrowRight")) * dt * 1.9;
  if (!ahead && !aside) return;
  const go = ((has("ShiftLeft", "ShiftRight") && !state.room ? RUN : state.room ? 2.2 : WALK) * (state.room ? 1 : state.ownNature?.pace ?? 1) * dt * uphill(ahead, aside)) / Math.hypot(ahead, aside), dx = (-Math.sin(me.yaw) * ahead + Math.cos(me.yaw) * aside) * go, dz = (-Math.cos(me.yaw) * ahead - Math.sin(me.yaw) * aside) * go;
  const may = (x, z) => (!leash || Math.hypot(x - leash[0], z - leash[1]) < LEASH) && (isFree(x, z) || !isFree(me.x, me.z));
  if (may(me.x + dx, me.z)) me.x += dx;
  if (may(me.x, me.z + dz)) me.z += dz;
  if (!state.room && !state.yard) { const [x, z] = [me.x + dx * 4, me.z + dz * 4]; if (!isOnLand(land.hexes.values(), x, z)) sayWhy("no.land-yet"); else if (land.isUnder(x, z)) sayWhy("no.deep-water"); else if (land.isCliff(x, z)) sayWhy("no.cliff"); }
  me.step += Math.hypot(dx, dz); trail();
}

/** Whoever treads on a trap sets it off, once for each time they step onto it: taking it back does not throw them onto it again. */
let trodden = null, owed = null;
function tread() {
  const traps = state.room?.traps ?? [], on = traps.find((x) => isOn(x, me.x, me.z)); if (!on) trodden = null; else if (trodden !== on.id) { trodden = on.id; owed = on.id; }
  // One that was crossed while something else was being asked goes off as soon as that is answered.
  if (!owed || isBusy) return; const id = owed; owed = null; if (traps.some((x) => x.id === id && isLive(x))) act("/trap", { trap: id, how: "step" });
}

// --- Hands ---

const type = () => { keys.clear(); document.exitPointerLock?.(); $("textarea").focus(); };
const hold = () => { $("textarea").blur(); $("#view").focus(); $("#view").requestPointerLock?.()?.catch?.(() => {}); };
const map = $("#map");
async function openMap() {
  if (isBusy) return;
  // The map opens where the player really is.
  await isStriding; while (crumbs.length) if (!(await sendTrail())) break;
  document.exitPointerLock?.(); keys.clear(); const f = document.createElement("iframe"); f.src = `/?story=${region.tale}&facing=${Math.round(heading())}&plan=${Math.round((((-me.yaw * 180) / PI) % 360 + 360) % 360)}`; f.title = t("page.map-title"); map.append(f); map.showModal(); }
map.addEventListener("close", async () => { map.querySelector("iframe")?.remove(); used = null; isBusy = true; showBusy(); try { await reconcile(); } finally { isBusy = false; showBusy(); } });
const DO = { map: openMap, close: () => map.close(), undo: () => act("/undo"), fire: () => act("/fire"), go: () => answerTrip(true), stay: () => answerTrip(false), strike: strikeFoe, pay: () => act("/pay"), settle: settleSheet, "settle-skills": settleSkills, "settle-self": settleSelf, "close-self": () => selfSheet.close() };
document.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.page) { b.blur(); shownPage = b.dataset.page; written = ""; return renderSide(); } if (b.dataset.do) DO[b.dataset.do](); if (b.dataset.wait) { b.blur(); act("/wait", { until: b.dataset.wait }); } });
$("form").addEventListener("submit", (e) => { e.preventDefault(); const words = $("textarea").value; hold(); speak(words); });
$("textarea").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("form").requestSubmit(); } if (e.key === "Escape") hold(); e.stopPropagation(); });
addEventListener("keydown", (e) => {
  if (map.open || sheet.open || skillSheet.open || selfSheet.open || !$("#start").hidden || e.metaKey || e.ctrlKey || e.altKey) return;
  // These work wherever the keyboard is, one of the chest's own buttons included.
  if (chest || seller || isMaking) {
    const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
    if (e.code === "KeyE" || e.code === "Escape") { e.preventDefault(); if (!e.repeat) closeChest(); return; }
    if (e.code === "KeyC" && isMaking) { e.preventDefault(); if (!e.repeat) closeChest(); return; }
    if (n && isMaking) { e.preventDefault(); if (!e.repeat) $("#chest").querySelectorAll(":scope > div:first-child > button")[n - 1]?.click(); return; }
    if (n && seller) { e.preventDefault(); $("#chest").querySelectorAll(":scope > div:first-child .ware > button:first-child")[n - 1]?.click(); return; }
    if (n) { e.preventDefault(); if (!e.repeat && !isBusy && goods()[n - 1]) takeOut(goods()[n - 1]); return; }
  }
  if (isAtBoard && (e.code === "Escape" || (e.code === "KeyE" && !e.target.closest?.("input")))) { e.preventDefault(); if (!e.repeat) closeBoard(); return; }
  if (e.target.closest?.("button, summary, select")) return;
  if (e.code === "Enter") { e.preventDefault(); return type(); }
  if (isAsked() && (e.code === "KeyY" || e.code === "KeyN")) { e.preventDefault(); return answerTrip(e.code === "KeyY"); }
  if (e.code === "KeyN" && !e.repeat) { const change = state.ownNature?.buttons.find((b) => b.how === "change"); if (change) { e.preventDefault(); if (change.no) say(t(change.no)); else act("/nature", { how: "change" }); return; } }
  if (e.code === "KeyM") { e.preventDefault(); return openMap(); }
  if (e.code === "KeyE") { e.preventDefault(); if (!e.repeat && !isBusy) target?.run?.(); return; }
  if (e.code === "KeyB") { e.preventDefault(); if (!e.repeat && !isBusy) { const key = traderNear(); if (key) openShop(key); else say(t("no.nobody-sells")); } return; }
  if (e.code === "KeyC") { e.preventDefault(); if (!e.repeat) openMaking(); return; }
  if (e.code === "KeyF") { e.preventDefault(); if (!e.repeat) lookCloser(); return; }
  if (PAGES[e.code]) { e.preventDefault(); return openPage(PAGES[e.code]); }
  keys.add(e.code); if (/^Arrow|Space/.test(e.code)) e.preventDefault();
});
addEventListener("keyup", (e) => keys.delete(e.code)); addEventListener("blur", () => keys.clear());
// With the mouse already held by the view, a click on the board reads it.
$("#view").addEventListener("click", () => { if (document.pointerLockElement === $("#view") && target?.type === "board" && target.run) return target.run(); hold(); });
// The wheel turns the journal's pages even while the mouse is held by the view.
$("#view").addEventListener("wheel", (e) => book.scrollBy({ top: e.deltaY }), { passive: true });
// When the page takes the mouse back, the browser reports its whole way from the text box as one movement.
// That, and any other leap no hand could make, must not turn the player's head.
const LEAP = 220, SETTLING = 150; let caughtAt = -Infinity;
document.addEventListener("pointerlockchange", () => { caughtAt = performance.now(); });
const isLeap = (e) => performance.now() - caughtAt < SETTLING || Math.hypot(e.movementX, e.movementY) > LEAP;
addEventListener("mousemove", (e) => { if (isLeap(e)) return; if (document.pointerLockElement !== $("#view") && !(e.buttons & 1 && e.target === $("#view"))) return; me.yaw -= e.movementX * LOOK; me.pitch = clamp(me.pitch - e.movementY * LOOK, -1.4, 1.4); });

// --- Chimney smoke ---

const puff = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, "rgba(210,208,200,.55)"); r.addColorStop(1, "rgba(210,208,200,0)"); g.fillStyle = r; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
const smoke = Array.from({ length: 48 }, (_, i) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false })); s.userData.i = i; s.visible = false; out.add(s); return s; });
let stacks = [];
function pickStacks() { stacks = land.smoke.filter((b) => Math.hypot(b.at[0] - me.x, b.at[1] - me.z) < 130).sort((a, b) => Math.hypot(a.at[0] - me.x, a.at[1] - me.z) - Math.hypot(b.at[0] - me.x, b.at[1] - me.z)).slice(0, 8); }
function drift(time) { for (const s of smoke) { const b = stacks[Math.floor(s.userData.i / 6)]; s.visible = Boolean(b); if (!b) continue; const t = ((time * 0.13 + s.userData.i / 6 + b.w) % 1), x = -(b.w / 2 - 0.65), high = land.height(...b.at) + (b.upper ? 5.1 : 2.9) + Math.min(b.w, b.d) * 0.5 + 1.4; s.position.set(b.at[0] + b.dir[0] * x + t * 2.6, high + t * 5, b.at[1] + b.dir[1] * x + t * 1.1); s.scale.setScalar(0.7 + t * 2.6); s.material.opacity = (1 - t) * 0.7; } }

// --- For the telemetry file ---

const onScreen = () => (document.hidden ? "away" : !$("#start").hidden ? "title" : map.open || sheet.open || skillSheet.open || selfSheet.open ? "map" : isTelling ? "waiting" : isTyping() ? "typing" : "world");
const PAGE = Math.random().toString(36).slice(2); let saidAt = 0, saidScreen = "";
/** Says what is on screen: at once when it changes, and otherwise every few seconds. */
function sayHere() {
  const screen = onScreen();
  if (screen === saidScreen && performance.now() - saidAt < 4000) return;
  saidAt = performance.now(); saidScreen = screen;
  fetch(own("/here"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ page: PAGE, screen, looking: screen === "world" ? target?.words : null }) }).catch(() => {});
}

// --- Every frame ---

const frames = [];
let last = performance.now(), lastFind = 0, lastStep = 0, isLoading = false;
/** The picture fills whatever the journal leaves of the window. */
function resize() { const { clientWidth: w, clientHeight: h } = renderer.domElement; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener("resize", resize); resize();
function frame(now) {
  const real = now - last, dt = Math.min(0.05, real / 1000), time = now / 1000; last = now; frames.push(real); if (frames.length > 300) frames.shift();
  if ($("#start").hidden && !map.open && !sheet.open && !skillSheet.open && !selfSheet.open) { move(dt); tread(); }
  const under = floor(me.x, me.z);
  camera.position.set(me.x, under + eyeHeight() + Math.sin(me.step * 4) * 0.022, me.z); camera.rotation.set(me.pitch, me.yaw, 0);
  const isIn = Boolean(state.room), scene = isIn ? indoors : out, isDug = isIn && Boolean(state.room.dug), isDim = isIn ? state.room.floor === "c" || isDug || (state.clock.dark && !state.clock.isLamplit) : weather.isDark;
  nightSight[isIn ? 1 : 0].intensity = isDim && state.ownNature?.seesDark ? 1.45 : 0;
  lantern[isIn ? 1 : 0].intensity = (isDim && (state.hasLight || state.ownNature?.seesDark)) || (!isIn && look.closed?.isUnlit) ? (isDug ? 9 : 6) * (0.92 + 0.08 * Math.sin(time * 11)) : isDug && !state.room.dug.isLit ? 0.7 : 0; lantern[1].decay = isDug ? 0.85 : 1.5; lantern[1].distance = isDug ? (state.hasLight || state.ownNature?.seesDark ? 24 : 4) : 16; lantern[isIn ? 1 : 0].position.set(me.x + Math.cos(me.yaw) * 0.35, under + 1.25, me.z - Math.sin(me.yaw) * 0.35);
  if (isIn) room.flicker(time);
  else { weather.update(camera.position, time, dt); nature.update(me.x, me.z, land.hexes.values(), (x, z) => (lying.some((l) => Math.hypot(l.mesh.position.x - x, l.mesh.position.z - z) < 0.55) ? null : land.growth(x, z)), (x, z) => land.height(x, z)); land.water.normalMap.offset.set(time * 0.008, -time * 0.03); drift(time); campfire.flicker(time); }
  leadOn((isIn ? folk.in : folk.out).people); (isIn ? folk.in : folk.out).update(time, dt, camera.position);
  renderer.toneMappingExposure = isIn ? (isDim ? 1.5 : 1.15) : weather.exposure;
  renderer.render(scene, camera);
  showCompass();
  if (now - lastFind > 120) {
    lastFind = now; if (chest && !(pieceOf(chest) && isStillBy(pieceOf(chest)))) { chest = null; renderChest(); $("#view").focus(); } if (seller && !isStillWith(seller)) closeChest(); if (isAtBoard && hasBoard() && !isByBoard()) closeBoard(); find();
    if ([...(isIn ? folk.in : folk.out).people.values()].filter((o) => !o.info.isComing && o.info.isHere && Math.hypot(o.body.position.x - me.x, o.body.position.z - me.z) < 7).map((o) => o.info.key).sort().join() !== carded.split(",").sort().join()) renderCard();
    // Words said back there make way for the view.
    if (!isIn && !isBusy && Math.hypot(me.x - toldAt[0], me.z - toldAt[1]) > 14) $("#story").hidden = true;
  }
  if (now - lastStep > 500) { lastStep = now; stride(); if (!isIn && ranges) { ranges.see(me.x, me.z); ranges.leaveOut(land.hexes.values()); } if (!isIn && !isLoading) { isLoading = true; land.load(state.hexes, me.x, me.z).then((added) => { if (added) { settle(); nature.at = null; pickStacks(); land.setMarks(state.marks); } }).finally(() => { isLoading = false; }); pickStacks(); } }
}

state = await get(own("/eye-state")); posted = state.at; me.x = state.at[0]; me.z = state.at[1];
await land.load(state.hexes, me.x, me.z); land.gather(me.x, me.z);
const first = state; state = undefined; apply(first); arrive(); if (!first.room) me.yaw = Math.atan2(me.x - region.town.at[0], me.z - region.town.at[1]);
text($("#name"), region.name); document.title = region.title; text($("#who"), `${state.self.name}. ${state.self.who}`); pickStacks();
if (first.isBusy) { isBusy = true; showBusy(); say(t("no.busy")); reconcile().finally(() => { isBusy = false; showBusy(); }); }
renderer.setAnimationLoop(frame);
sayHere(); setInterval(sayHere, 500); document.addEventListener("visibilitychange", sayHere);
if (!state.making) for (const e of document.querySelectorAll("[data-needs=making]")) e.hidden = true;
Object.assign($("#go"), { disabled: false, textContent: t("start.go") }); $("#go").focus(); $("#go").addEventListener("click", () => { $("#start").hidden = true; if (state.stats.isChosen) hold(); else openSheet(); });
window.eye = { me, land, nature, folk, room, weather, renderer, frames, camera, act, speak, get state() { return state; }, get target() { return target; }, begin() { $("#start").hidden = true; }, stand(x, z, yaw = me.yaw, pitch = 0) { Object.assign(me, { x, z, yaw, pitch }); if (!state.room) { land.gather(x, z); crumbs = []; posted = [x, z]; } } };

// The world through the player's eyes. The server owns what is true; this page shows it, and says where
// the player walks, what they touch and what they say.
import * as THREE from "three";
import { Materials } from "/lib/materials.js";
import { arrange, gradeOf, isBulky, WAYS } from "./bag.js";
import { isOnLand, Land } from "./land.js";
import { Nature } from "./nature.js";
import { Folk } from "./people.js";
import { clamp, random } from "./random.js";
import { Room } from "./rooms.js";
import { drawn, entryFor } from "./shapes.js";
import { trifle } from "./things.js";
import { Weather } from "./weather.js";

const EYE = 1.62, WALK = 2.9, RUN = 6.4, LOOK = 0.0021, STRIDE = 7, PATH = 90, LEASH = 5, { PI } = Math;
const $ = (q) => document.querySelector(q), text = (el, words) => { el.textContent = words ?? ""; };
const get = async (path) => { const r = await fetch(path); if (!r.ok) throw new Error((await r.json()).error); return r.json(); };

const renderer = new THREE.WebGLRenderer({ canvas: $("#view"), antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
Object.assign(renderer.shadowMap, { enabled: true, type: THREE.PCFShadowMap });
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const camera = new THREE.PerspectiveCamera(68, 1, 0.06, 800); camera.rotation.order = "YXZ";
const out = new THREE.Scene(), indoors = new THREE.Scene(); indoors.background = new THREE.Color("#0b0a08");
const [look, region, known] = await Promise.all([get("/look.json"), get("/region"), get("/things.json")]);
const materials = new Materials(renderer, 7), weather = new Weather(out, renderer), land = new Land(out, materials, look), nature = new Nature(out, materials, look), room = new Room(indoors, land, look);
const folk = { out: new Folk(out, look.cloth, materials, (x, z) => land.height(x, z)), in: new Folk(indoors, look.cloth, materials) }, lantern = [out, indoors].map((s) => { const l = new THREE.PointLight("#ffb870", 0, 16, 1.5); s.add(l); return l; });
const me = { x: 0, z: 0, yaw: 0, pitch: 0, step: 0 }, keys = new Set(), lying = [];
let isTelling = false, state, posted = [0, 0], crumbs = [], used = null, isBusy = false, isStriding = null, target = null, focus = null, toldAt = [0, 0], leash = null, shownStory = -1, carded = "";

// --- Talking to the server ---

/** `isRefusal` marks a plain no, after which nothing has changed. Anything else may or may not have happened. */
async function post(path, body = {}) {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...body, eye: true }) }), answer = await r.json();
  if (!r.ok) throw Object.assign(new Error(answer.error), { isRefusal: r.status < 500 });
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
  for (let n = 0; n < 200; n++) { s = await get("/eye-state").catch(() => null); if (s && !s.isBusy) break; await new Promise((d) => setTimeout(d, s ? 1000 : 2500)); }
  if (!s || s.isBusy) return say("The village is not answering. Reload the page.");
  if (s.seed !== state.seed) return location.reload();
  if (placeOf(s) === placeOf(state) && Math.hypot(s.at[0] - me.x, s.at[1] - me.z) < 2) { posted = s.at; return apply(s); }
  await through(() => { posted = s.at; apply(s); arrive(); });
}

/** Runs one action. The page goes on moving, but nothing else can be done until it ends. */
async function act(path, body = {}, { isTold = false, link = null, isTrip = false } = {}) {
  if (isBusy) return;
  isBusy = true; isTelling = isTold; leash = isTold ? [me.x, me.z] : null; showBusy();
  const started = Date.now(), clock = isTold && setInterval(() => { const el = $("#story .waiting"); if (el) text(el, `Being told… ${Math.round((Date.now() - started) / 1000)}s`); }, 500);
  try {
    // The server must know where the player stands before it judges what they do there.
    await isStriding;
    if (!state.room && !state.yard && Math.hypot(me.x - posted[0], me.z - posted[1]) > 0.3) crumbs.push([me.x, me.z]);
    while (crumbs.length) if (!(await sendTrail())) { await reconcile(); throw Object.assign(new Error("Something was out of step. Try that again."), { isRefusal: true }); }
    const b = typeof body === "function" ? body() : body;
    if (!b) return;
    const before = placeOf(state), next = await post(path, b); isTelling = false;
    const isMoved = placeOf(next) !== before || (!next.room && Math.hypot(next.at[0] - posted[0], next.at[1] - posted[1]) > 1);
    if (isTold) $("textarea").value = "";
    used = link;
    if (isMoved) await through(() => { crumbs = []; posted = next.at; const isFromInside = before !== "out"; apply(next); arrive(isFromInside); if (isTrip) faceDoor(body.building); });
    else apply(next);
  } catch (error) { isTelling = false; say(error.isRefusal ? error.message : "The answer was lost on the way. Checking what happened."); if (!error.isRefusal) await reconcile(); renderStory(true); } finally { clearInterval(clock); isBusy = false; leash = null; showBusy(); }
}
const placeOf = (s) => s.room?.id ?? (s.yard ? `yard${s.yard.at}` : "out");
async function through(change) {
  $("#black").classList.add("on"); await new Promise((d) => setTimeout(d, 230));
  try { crumbs = []; await change(); toldAt = [me.x, me.z]; await land.load(state.hexes, me.x, me.z); settle(); } finally { $("#black").classList.remove("on"); }
}

// --- Showing what the server says ---

let sky = "";
function apply(s) {
  // What has been searched, or lies in a chest, does not change how the room looks; a raised lid does.
  const drawn = (r) => JSON.stringify({ ...r, base: null, furniture: r.furniture.map(({ look: _, box, ...f }) => ({ ...f, isUp: box?.state === "open" })) });
  const isNewRoom = s.room?.id !== state?.room?.id || (s.room && (drawn(s.room) !== drawn(state.room) || s.clock.dark !== state.clock.dark));
  state = s;
  const hour = Number(s.clock.time.slice(0, 2)) + Number(s.clock.time.slice(3)) / 60, words = `${s.weather.sky} ${s.weather.feel}`, now = `${Math.round(hour * 4)}/${words}`;
  if (now !== sky) { sky = now; weather.set(hour, words); land.surface("pane").emissiveIntensity = weather.isDark ? 1.1 : 0; land.surface("daylight").color.copy(out.fog.color).multiplyScalar(weather.isDark ? 0.5 : 1.25); light(); }
  if (isNewRoom) { if (s.room) room.build(s.room, s.clock.dark); else room.clear(); }
  folk.out.set(s.room ? [] : s.folk.filter((p) => p.at), placeOutside); folk.in.set(s.room ? s.folk : [], placeInside, true);
  land.setMarks(s.marks); layOut(); renderStory(); renderCard(); renderTrip(); renderFoe(); renderSide(); renderChest(); if (s.notice) say(s.notice);
  text($("#where b"), capital(s.title)); text($("#where span"), `Day ${s.clock.day}, ${s.clock.time}, ${s.clock.part}`); text($("#where i"), s.wounds === "unhurt" ? "" : `You are ${s.wounds}`);
  showBusy();
}
const capital = (t) => t[0].toUpperCase() + t.slice(1);

/** Reflections, from the sky as it is now. */
let maker, glow;
function light() { maker ??= new THREE.PMREMGenerator(renderer); const s = new THREE.Scene(), parent = weather.sky.parent; weather.sky.position.set(0, 0, 0); s.add(weather.sky); const old = glow; glow = maker.fromScene(s, 0.03, 0.1, 500); out.environment = glow.texture; parent.add(weather.sky); old?.dispose(); out.environmentIntensity = 0.45; indoors.environment = out.environment; indoors.environmentIntensity = 0.12; }

/** People near the player stand round them, a little apart; others stand where the world has them. */
function placeOutside(p) {
  // Somebody on their way is where the server says, step by step.
  if (p.isWalking && !p.isHere) return p.at;
  const v = random(p.key)(), here = state.folk.filter((q) => q.at && q.isHere), i = here.indexOf(p);
  const spread = i < 0 ? 0 : i, a = v * PI * 2 + spread * 2.4, r = Math.hypot(p.at[0] - posted[0], p.at[1] - posted[1]) < 3 ? 2.3 + spread * 0.35 : 0.9;
  const old = folk.out.people.get(p.key);
  if (old && old.anchor?.[0] === p.at[0] && old.anchor?.[1] === p.at[1]) return old.to;
  // Whoever the player is standing with stays where they are, though talk makes them "here" exactly.
  if (old && p.isHere && Math.hypot(old.to[0] - me.x, old.to[1] - me.z) < 6) { old.anchor = p.at; return old.to; }
  let best = [p.at[0] + Math.cos(a) * r, p.at[1] + Math.sin(a) * r];
  for (let k = 0; k < 16 && land.solid && !land.isFree(...best, state.hexes); k++) best = [p.at[0] + Math.cos(a + k * 0.8) * (r + k * 0.12), p.at[1] + Math.sin(a + k * 0.8) * (r + k * 0.12)];
  queueMicrotask(() => { const o = folk.out.people.get(p.key); if (o) o.anchor = p.at; });
  return best;
}
function placeInside(p) {
  const old = folk.in.people.get(p.key), r = state.room;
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
    else if (cell) for (let k = 0; k < 20; k++) { x = cell[0] + v.between(-9, 9); z = cell[1] + v.between(-9, 9); if (land.isFree(x, z, state.hexes)) break; } else return;
    if (!state.room) y = land.height(x, z); mesh.position.set(x, y + 0.01, z); mesh.rotation.y = v() * 6; (state.room ? indoors : out).add(mesh); lying.push({ kind, mesh });
  });
}

/** Things lying about may have been put down before the ground under them had come. */
function settle() { if (!state.room) for (const { mesh } of lying) mesh.position.y = land.height(mesh.position.x, mesh.position.z) + 0.01; }

/** Puts the player where the server says, just inside the way they came by. */
function arrive(isFromInside = false) {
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
function clear() { for (let r = 0; r < 12 && !land.isFree(me.x, me.z, state.hexes); r += 0.4) for (let k = 0; k < 12; k++) { const x = state.at[0] + Math.cos(k * 0.524) * r, z = state.at[1] + Math.sin(k * 0.524) * r; if (land.isFree(x, z, state.hexes)) { me.x = x; me.z = z; return; } } }

// --- Words ---

function renderStory(isForced = false) {
  const last = state.story.at(-1), box = $("#story");
  // The words waiting for an answer stay up until it comes.
  if (isTelling || (!isForced && last?.n === shownStory)) return;
  const fresh = shownStory < 0 ? state.story.slice(-1) : state.story.filter((t) => t.n > shownStory), list = fresh.length ? fresh : state.story.slice(-1);
  box.replaceChildren(...list.flatMap((t) => [t.action && line("said", t.action), line(t.action || t.can ? "" : "plain", t.telling), t.skill && line("plain", `You used your skill: ${t.skill}.`)].filter(Boolean)));
  shownStory = last?.n ?? -1; toldAt = [me.x, me.z]; box.hidden = false; box.scrollTop = 0;
  const names = new Set(state.folk.filter((p) => p.isHere).map((p) => p.key));
  for (const f of [folk.out, folk.in]) for (const [key, o] of f.people) o.isTalking = names.has(key) && /["“]/.test(last?.telling ?? "");
}
const line = (cls, words) => Object.assign(document.createElement("p"), { className: cls, textContent: words });
let hush;
function say(words) { const el = $("#say"); text(el, words); el.classList.remove("gone"); clearTimeout(hush); hush = setTimeout(() => el.classList.add("gone"), 3800); }

function renderCard() {
  // Whoever was last spoken to, or else the only person close by.
  const people = (state.room ? folk.in : folk.out).people, isClose = (p) => { const o = people.get(p.key); return o && Math.hypot(o.body.position.x - me.x, o.body.position.z - me.z) < 7; };
  const here = state.folk.filter((p) => p.isHere && !p.isComing && isClose(p)), p = here.find((q) => q.key === focus) ?? (here.length === 1 ? here[0] : null), card = $("#card");
  carded = here.map((q) => q.key).join();
  card.hidden = !p;
  if (!p) return;
  text(card.querySelector("b"), p.name ? p.name : capital(p.words)); text(card.querySelector("span"), [p.role, p.state].filter(Boolean).join(", ")); text(card.querySelector("i"), [p.faction, p.standing, p.match && `${p.match}${p.arms ? `. Has ${p.arms}` : ""}`].filter(Boolean).join(". "));
  const face = card.querySelector(".face");
  if (!p.isMet) { face.dataset.url = ""; text(face, "You have not spoken yet"); return; }
  if (face.dataset.url === p.portrait) return;
  face.dataset.url = p.portrait; text(face, "being painted"); fetchFace(p.portrait);
}
/** One request at a time for each face, tried again while it is the one being shown. */
function fetchFace(url) {
  const img = new Image(), face = $("#card .face"); img.alt = "";
  img.onload = () => { if (face.dataset.url === url) face.replaceChildren(img); };
  img.onerror = () => setTimeout(() => { if (face.dataset.url === url) fetchFace(url); }, 12000);
  img.src = url;
}
function showBusy() { renderChest(); for (const b of document.querySelectorAll("#menu [data-wait], #talk form button, #foe button, #side .wait")) b.disabled = isBusy; $("[data-do=undo]").disabled = isBusy || !state?.canUndo; $("textarea").readOnly = isBusy; }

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
  try { older = (await get("/state")).story; if (shownPage === "story") renderSide(); } catch { olderOf = null; }
}
/** One element, its words, and what follows them. */
const el = (tag, cls, words, ...inside) => { const e = Object.assign(document.createElement(tag), { className: cls, textContent: words ?? "" }); e.append(...inside); return e; };
const button = (words, run) => { const b = el("button", "", words); b.type = "button"; b.onclick = () => { b.blur(); run(); }; return b; };

// --- What the player carries: in the side panel, and beside an open chest ---

const kept = "walkable.sort", sorting = { by: WAYS[localStorage[kept]] ? localStorage[kept] : "sort" }, unfolded = new Set();
/** A search box and the ways of sorting. The box stays the same element throughout, so typing in it is never interrupted. */
function makeSift(place, show) {
  const box = Object.assign(el("input"), { type: "search", placeholder: "Search what you carry", ariaLabel: "Search what you carry", autocomplete: "off", spellcheck: false });
  const ways = Object.entries(WAYS).map(([by, words]) => Object.assign(button(words, () => { sorting.by = localStorage[kept] = by; for (const s of Object.values(sifts)) { s.mark(); s.show(); } })));
  const sift = { place, show, get seek() { return box.value; }, clear() { box.value = ""; }, mark() { ways.forEach((b, i) => b.setAttribute("aria-pressed", Object.keys(WAYS)[i] === sorting.by)); } };
  box.addEventListener("input", () => show());
  // Letters typed here are not steps, and numbers do not take things out of a chest. Escape clears, then goes back to the world.
  box.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key !== "Escape") return; e.preventDefault(); if (box.value) { sift.clear(); show(); } else box.blur(); });
  place.replaceChildren(box, ...ways); sift.mark();
  return sift;
}
const sifts = { side: makeSift($("#side .sift"), () => { written = ""; renderSide(); }), chest: makeSift($("#chest .sift"), () => { chested = ""; renderChest(); }) };
/** Everything carried that the search lets through, each as `line` shows it. */
function bagged(sift, line) {
  const groups = arrange(state.carried, { by: sorting.by, seek: sift.seek, known, lookOf: (kind) => entryFor(known, kind)?.look });
  if (!groups.length) return [el("p", "none", state.carried.length ? "You carry nothing like that." : "Nothing.")];
  return groups.flatMap((g) => [...(g.name ? [el("h3", "", g.name)] : []), ...g.things.map(line)]);
}
const counted = (t) => `${capital(t.words)}${t.n > 1 ? ` × ${t.n}` : ""}`;
/** What there is to know of a thing at a glance. */
const tags = (kind) => [state.held === kind && "in hand", ["", "handy in a fight", "a real weapon"][gradeOf(known, kind)], isBulky(known, kind) && "bulky"].filter(Boolean);
const armsFull = ({ has, limit }) => (has ? `${has} of ${limit} bulky things${has >= limit ? ": your arms are full" : ""}` : "");
const pageNow = () => shownPage + [...book.children].map((l) => l.outerHTML).join("");
/** One line, which opens to its description and stays open until it is folded again. */
function thingLine(t) {
  const isHeld = state.held === t.kind, does = (words, run) => { const b = button(words, run); b.className = "wait"; return b; };
  const line = el("details", "thing", "", el("summary", "", counted(t), ...tags(t.kind).map((w) => el("small", "", w))), ...(t.look ? [el("p", "", t.look)] : []),
    el("div", "acts", "", does(isHeld ? "Put away" : "Hold ready", () => act("/hold", { kind: isHeld ? null : t.kind })), does("Put down", () => act("/lay", { kind: t.kind }))));
  line.open = unfolded.has(t.kind);
  line.firstChild.onclick = (e) => { if (e.detail) e.currentTarget.blur(); };
  line.ontoggle = () => { unfolded[line.open ? "add" : "delete"](t.kind); if (line.isConnected) written = pageNow(); };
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
function factionLine(f) {
  const row = (name, ...words) => el("p", "bare", "", el("b", "", `${name} `), ...words), last = (s) => s.replace(/\.$/, "");
  return folding(`faction:${f.name}`, f.isHere, [capital(f.name), el("small", "", f.feeling), ...(f.step === null ? [] : [scale(f.step)])], [
    row("Want", f.wish ? `${f.wish} ${region.choice[f.drawn ?? "open"]}` : region.choice.unknown, ...(f.cost && !f.drawn ? [el("i", "", f.cost)] : [])),
    row("At odds with", f.quarrel ? `${last(f.quarrel.with)}: “${last(f.quarrel.why)}.”` : "nobody that you know of."),
    ...(f.rivals.length ? [row("Disliked by", `${f.rivals.join(", ").replace(/, ([^,]*)$/, " and $1")}.`)] : []),
    ...(f.members.length ? [row("Their people", `${f.members.map((m) => `${m.name}${m.role ? `, ${m.role}` : ""}${m.serves ? ` (owned up to serving ${m.serves})` : ""}`).join("; ")}.`)] : []),
    ...(f.business.length ? [row("With you", ...f.business.map((b) => el("i", "", `${last(b)}.`)))] : []),
    ...(f.past.length ? [row("What moved them", ...f.past.map((x) => el("i", "", `Day ${x.day}: ${x.why} (${x.isGood ? "better" : "worse"})`)))] : []),
  ]);
}

/** What the player is good at, what they are learning, and the chance to say so while it has not been said. */
function skillLines({ list, learning, isChosen }) {
  return [el("h2", "", "You are good at"), ...(list.length ? list.map((s) => el("p", "note", "", el("b", "", capital(s.name)), `${capital(s.level)}, with ${s.stat}${s.isLacking ? "; you have not the tools" : ""}`, el("i", "", s.what))) : [el("p", "none", isChosen ? "Nothing yet." : "You have not said.")]),
    ...learning.map((l) => el("p", "note", `Learning ${l.name}: ${l.n} of ${l.of} lessons`)), ...(isChosen ? [] : [button("Say what you are good at", openSkills)])];
}

const write = {
  journal: ({ journal, promises }) => [
    el("h2", "", "Seen, heard and told"), ...(journal.length ? journal.map((j) => el("p", "note", "", el("small", "", `Day ${j.day}, ${String(j.hour).padStart(2, "0")}:00, ${j.how}`), j.text)) : [el("p", "none", "Nothing yet.")]),
    ...(promises.length ? [el("h2", "", "Promises"), ...promises.map((d) => el("p", "note", "", el("b", "", capital(d.with)), d.what))] : []),
  ],
  factions: ({ factions, insight }) => {
    const here = factions.filter((f) => f.isHere), away = factions.filter((f) => !f.isHere), places = [...new Set(away.map((f) => f.place))];
    if (!factions.length) return [el("h2", "", "Factions"), el("p", "none", "You have not heard of any.")];
    return [
      ...(insight ? [el("p", "none", insight)] : []),
      ...(here.length ? here.flatMap((f, i) => [...(i && here[i - 1].place === f.place ? [] : [el("h2", "", !f.place ? "Everywhere" : `${f.isWide ? "Across" : "In"} ${f.place}`)]), factionLine(f)]) : [el("p", "none", "You know of none in these parts.")]),
      ...(away.length ? [el("h2", "", "Elsewhere"), ...places.map((p) => { const there = away.filter((f) => f.place === p), n = there.filter((f) => f.business.length).length; return folding(`place:${p}`, false, [`${p} (${there.length})`, ...(n ? [el("small", "", "business with you")] : [])], there.map(factionLine)); })] : []),
    ];
  },
  story: ({ story }) => [...older.filter((t) => t.n < (story[0]?.n ?? 0)), ...story].reverse().flatMap((t) => [el("p", "note", "", el("small", "", `Day ${t.clock.day}, ${t.clock.time}, ${t.place}`), ...(t.action ? [el("i", "", t.action)] : []), t.telling, ...(t.skill ? [el("i", "", `You used your skill: ${t.skill}.`)] : []))]),
  belongings: ({ carried, wounds, stats, bulk, purse, bank, skills }) => [...(purse ? [el("h2", "", "Your purse"), el("p", "note", `${capital(purse.words)}${bank?.n ? `, and ${bank.words} safe in the ${bank.what}` : ""}`)] : []), el("h2", "", `You carry${carried.length > 1 ? ` ${carried.length} things` : ""}`), ...(armsFull(bulk) ? [el("p", "note", armsFull(bulk))] : []), ...bagged(sifts.side, thingLine), el("h2", "", "You are"), el("p", "note", capital(wounds)),
    el("div", "stats", "", ...stats.list.flatMap((s) => [el("b", "", s.name), el("span", "", String(s.value)), el("i", "", s.what)])), ...(stats.isChosen ? [] : [button("Share out your points", openSheet)]), ...(skills ? skillLines(skills) : [])],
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
  text(box.querySelector("p"), `${capital(foe.who)} means to fight you. Strike, say what you do, or get away on foot.`);
  text($("[data-do=strike]"), state.held ? `Strike with ${state.held}` : "Strike"); $("[data-do=pay]").hidden = !foe.purse; text($("[data-do=pay]"), `Pay them off (${foe.purse})`); for (const b of box.querySelectorAll("button")) b.disabled = isBusy;
}
const strikeFoe = () => { if (state.foe) speak(`I strike at ${state.foe.who}${state.held ? ` with ${state.held}` : ""}.`); };

// --- Who the player is ---

const sheet = $("#sheet"); let shares = null;
/** The points are shared out once in a story, before it goes on. */
function openSheet() { document.exitPointerLock?.(); keys.clear(); shares ??= Object.fromEntries(state.stats.list.map((s) => [s.key, s.suggested])); renderSheet(); if (!sheet.open) sheet.showModal(); }
function renderSheet() {
  const { list, points } = state.stats, left = points - Object.values(shares).reduce((a, b) => a + b, 0);
  text(sheet.querySelector("p"), `${region.player}. ${region.who} You have ${points} points to share out, from 1 to 10 each. This is only asked once.`);
  const step = (s, by, words) => { const b = el("button", "", words); b.type = "button"; b.dataset.step = `${s.key}${by}`; b.setAttribute("aria-label", `${by > 0 ? "More" : "Less"} ${s.name}`); b.disabled = by > 0 ? !left || shares[s.key] >= 10 : shares[s.key] <= 1; b.onclick = () => { shares[s.key] += by; renderSheet(); sheet.querySelector(`[data-step="${b.dataset.step}"]`)?.focus(); }; return b; };
  sheet.querySelector("div").replaceChildren(...list.map((s) => el("div", "row", "", el("span", "", "", el("b", "", s.name), el("small", "", s.what)), step(s, -1, "−"), el("b", "", String(shares[s.key])), step(s, 1, "+"))));
  text(sheet.querySelector("footer span"), left ? `${left} point${left === 1 ? "" : "s"} left` : "All shared out"); $("[data-do=settle]").disabled = left !== 0 || isBusy;
}
async function settleSheet() { await act("/stats", { stats: shares }); if (state.stats.isChosen) { sheet.close(); if (state.skills && !state.skills.isChosen) openSkills(); else hold(); } }

/** What they were good at before the story began, in their own words. The story's own suggestions are there to be kept or written over. */
const skillSheet = $("#skills");
function openSkills() {
  document.exitPointerLock?.(); keys.clear();
  const { suggested, most } = state.skills, field = (tag, words, value) => Object.assign(el(tag), { value, ariaLabel: words, placeholder: words });
  skillSheet.querySelector("div").replaceChildren(...Array.from({ length: most }, (_, i) => {
    const s = suggested[i] ?? { name: "", what: "", stat: state.stats.list[0].key }, pick = el("select", "", "", ...state.stats.list.map((x) => Object.assign(el("option", "", x.name), { value: x.key })));
    Object.assign(pick, { value: s.stat, ariaLabel: `What skill ${i + 1} leans on` });
    return el("div", "skill", "", Object.assign(field("input", "A skill, such as whistling", s.name), { maxLength: 32 }), pick, Object.assign(field("input", "What it covers", s.what), { maxLength: 120 }));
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
  const { trip, turn } = state, box = $("#trip");
  box.hidden = !trip || answered === turn;
  text(box.querySelector("p"), trip?.words); for (const b of box.querySelectorAll("button")) b.hidden = !trip?.canGo;
}
const isAsked = () => !$("#trip").hidden && state.trip.canGo && !isBusy;
function answerTrip(isYes) {
  if (!isAsked()) return;
  const { building } = state.trip; answered = state.turn; renderTrip();
  if (isYes) act("/walk", { building }, { isTrip: true });
}

// --- Buying and selling ---

/** Whoever the player is trading with, by key. The server owns the prices; the asking price needs no game master, and haggling is talk. */
let seller = null;
const shopOf = (key) => state.shops.find((s) => s.who === key), traderNear = () => (shopOf(target?.info?.key) ?? shopOf(focus) ?? state.shops[0])?.who ?? null;
const isStillWith = (key) => { const o = (state.room ? folk.in : folk.out).people.get(key); return Boolean(o && shopOf(key)) && Math.hypot(o.body.position.x - me.x, o.body.position.z - me.z) < REACH.shop; };
function openShop(key) { if (isBusy || !key) return; if (!isStillWith(key)) return say("Step closer to them first."); chest = null; seller = key; focus = key; renderCard(); renderChest(); keys.clear(); document.exitPointerLock?.(); }
const coins = (n) => (n === 1 ? `1 ${region.coin.one}` : `${n} ${region.coin.many}`);
const buyOne = (w) => act("/buy", { who: seller, kind: w.kind, price: w.price }), sellOne = (w) => act("/sell", { who: seller, kind: w.kind, price: w.price });
/** Writes the start of an offer, and leaves the sum to the player: a turn like any other. */
function haggleOver(kind, isSale) {
  const thing = kind.replace(/^an? /, "the "), box = $("textarea"), before = isSale ? `Would you give me ` : `I'll give you `;
  closeChest(); type(); box.value = `${before}__ ${region.coin.many} for ${thing}.`; box.setSelectionRange(before.length, before.length + 2);
}

// --- What is in a chest ---

/** The piece that is being looked into, by its own name. It is opened by the server, and only listed here. */
let chest = null;
const pieceOf = (id) => state.room?.furniture.find((f) => f.piece === id), isStillBy = (f) => { const x = clamp(me.x, f.x, f.x + f.w), z = clamp(me.z, f.y, f.y + f.d); return Math.hypot(x - me.x, z - me.z) < REACH.chest; };
/** Everybody in the room who would see a hand go into it. */
const eyes = () => (state.room ? state.folk.filter((p) => p.isHere && !p.isComing && !/unconscious|dead/.test(p.state ?? "")).map((p) => p.name ?? p.words) : []);
const seenBy = () => { const all = eyes(); return all.length ? ` ${capital(all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)} are` : `${all[0]} is`)} here to see you.` : ""; };
async function openChest(piece) {
  if (pieceOf(piece)?.box?.state !== "open") await act("/open", { piece });
  if (pieceOf(piece)?.box?.state !== "open") return;
  chest = piece; renderChest(); keys.clear(); document.exitPointerLock?.();
}
/** A lock that gives leaves the piece open. */
async function pickChest(piece) { await act("/pick", { piece }); if (pieceOf(piece)?.box?.state === "open") openChest(piece); }
function closeChest() { if (!chest && !seller) return; chest = seller = null; sifts.chest.clear(); renderChest(); hold(); }
const goods = () => pieceOf(chest).box.things;
const takeOut = ({ kind, isTheirs }) => act("/take-out", { piece: chest, kind, isTheirs }), putIn = (kind) => act("/put-in", { piece: chest, kind });
/** Built only when something in it has changed, so that a button keeps its place under the mouse and the keyboard. */
let chested = "";
function renderChest() {
  const box = $("#chest"), f = chest && pieceOf(chest);
  if (seller) return renderShop(box);
  if (!f?.box?.things) { chest = null; sifts.chest.clear(); box.hidden = true; chested = ""; return; }
  const now = JSON.stringify([chest, f.box.things, state.carried, seenBy(), isBusy]);
  if (now === chested) return;
  chested = now; box.hidden = false;
  const choice = (words, run, { note, n, look } = {}) => { const b = button(words, run); b.disabled = isBusy; if (look) b.title = look; if (note) b.append(el("small", "", note)); if (n) b.prepend(Object.assign(document.createElement("kbd"), { textContent: n })); return b; };
  const [inside, mine] = box.querySelectorAll(":scope > div");
  inside.replaceChildren(
    el("header", "", "", el("b", "", `In the ${f.kind}`), choice("Close (E)", closeChest)),
    ...(f.box.things.length ? f.box.things.map((t, i) => choice(`Take ${t.kind}`, () => takeOut(t), { note: t.isTheirs ? "not yours" : "", n: i < 9 ? String(i + 1) : "", look: entryFor(known, t.kind)?.look })) : [el("p", "none", "It is empty.")]),
    ...(f.box.things.some((t) => t.isTheirs) && eyes().length ? [el("p", "warn", `Taking what is not yours will be remembered.${seenBy()}`)] : []),
    el("b", "", "Put in"));
  sifts.chest.place.hidden = !state.carried.length;
  mine.replaceChildren(...bagged(sifts.chest, (t) => choice(counted(t), () => putIn(t.kind), { look: t.look })));
}

function renderShop(box) {
  const shop = shopOf(seller), who = state.folk.find((p) => p.key === seller);
  if (!shop || !who) { seller = null; sifts.chest.clear(); box.hidden = true; chested = ""; return; }
  const now = JSON.stringify([shop, who.name, state.purse, state.bank, state.bulk, isBusy]);
  if (now === chested) return;
  chested = now; box.hidden = false; sifts.chest.place.hidden = true;
  const line = (w, i, isSale) => {
    const cannot = isSale ? !w.canPay && "they are out of money" : state.purse.n < w.price ? "too dear for you" : isBulky(known, w.kind) && state.bulk.has >= state.bulk.limit && "your arms are full";
    const main = button(`${isSale ? "Sell" : "Buy"} ${w.kind}`, () => (isSale ? sellOne : buyOne)(w)), talk = button("Haggle", () => haggleOver(w.kind, isSale));
    main.append(el("small", "", [coins(w.price), w.isSettled && "their last word today", w.n > 1 && `${w.n} left`, cannot].filter(Boolean).join(", ")));
    main.title = entryFor(known, w.kind)?.look ?? ""; main.disabled = isBusy || Boolean(cannot); talk.disabled = isBusy || w.isSettled; talk.setAttribute("aria-label", `Haggle over ${w.kind}`);
    if (!isSale && i < 9) main.prepend(Object.assign(document.createElement("kbd"), { textContent: String(i + 1) }));
    return el("div", "ware", "", main, talk);
  };
  const [theirs, mine] = box.querySelectorAll(":scope > div");
  theirs.replaceChildren(el("header", "", "", el("b", "", capital(who.name ?? who.words)), button("Close (E)", closeChest)), ...(state.purse ? [el("p", "", `You have ${state.purse.words}.`)] : []),
    ...(!shop.isShop ? [] : shop.wares.length ? shop.wares.map((w, i) => line(w, i, false)) : [el("p", "none", "Everything is sold for today.")]));
  mine.replaceChildren(...(shop.isShop ? [el("b", "", "They would buy"), ...(shop.buys.length ? shop.buys.map((w, i) => line(w, i, true)) : [el("p", "none", "Nothing that you carry.")])] : []),
    ...(shop.isBank ? bankLines() : []), ...(shop.lessons.length ? [el("b", "", "They would teach you"), ...shop.lessons.map(lessonLine)] : []));
}

/** Money put by is safe from robbers. Any sum can be named in words; these are the common ones. */
function bankLines() {
  const { purse, bank } = state, move = (words, amount, has) => { const b = button(words, () => act("/bank", { who: seller, amount })); b.disabled = isBusy || has < Math.abs(amount) || !amount; return b; };
  return [el("b", "", `Their ${bank.what} keeps money safe`), el("p", "", bank.n ? `You have ${bank.words} in it.` : "You have nothing in it."),
    el("div", "sums", "", move("Put in 10", 10, purse.n), move("Put in all", purse.n, purse.n), move("Take out 10", -10, bank.n), move("Take out all", -bank.n, bank.n))];
}
function lessonLine(l) {
  const cannot = l.why ?? (l.price > (state.purse?.n ?? 0) ? "too dear for you" : null), b = button(capital(l.skill), () => act("/learn", { who: seller, skill: l.skill, price: l.price }));
  b.append(el("small", "", [`lesson ${l.n} of ${l.of}`, "2 hours", l.price ? coins(l.price) : "for nothing", cannot].filter(Boolean).join(", "))); b.title = l.what; b.disabled = isBusy || Boolean(cannot);
  return b;
}

/** Searching takes game time, and nothing else: no game master is asked. */
const SEARCH = (f) => (f?.look ? act("/search", { piece: f.piece }) : say("You have been over every inch of it. There is nothing more to find."));
const minutes = (n) => `${n} minute${n === 1 ? "" : "s"}`;

function speak(words) {
  if (isBusy || !words.trim()) return;
  $("#story").replaceChildren(line("said", words), line("plain waiting", "Being told… 0s")); shownStory = state.story.at(-1)?.n ?? -1;
  act("/turn", { words }, { isTold: true });
}
function listen() { $("#story").replaceChildren(line("plain waiting", "Being told… 0s")); shownStory = state.story.at(-1)?.n ?? -1; act("/turn", {}, { isTold: true }); }

// --- What the player is looking at ---

const REACH = { person: 4.2, door: 3, thing: 2.3, chest: 1.9, shop: 5 }, LABEL = 6;
/** The part of a piece of furniture nearest to where the player is looking, since a bed is more than its middle. */
const ahead = (f) => { const d = Math.max(0.5, Math.hypot(f.x + f.w / 2 - me.x, f.y + f.d / 2 - me.z)); return { x: clamp(me.x + aim.x * d, f.x, f.x + f.w), z: clamp(me.z + aim.z * d, f.y, f.y + f.d) }; };
function candidates() {
  const list = [], people = state.room ? folk.in : folk.out;
  for (const o of people.people.values()) list.push({ type: "person", info: o.info, at: o.body.position, y: 1.4, reach: REACH.person, words: `${o.info.name ?? capital(o.info.words)}${o.info.isComing ? ": hear what they want" : ": talk"}`, run: () => { focus = o.info.key; renderCard(); if (o.info.isComing) return listen(); type(); } });
  for (const l of lying) { const isNear = Math.hypot(l.mesh.position.x - me.x, l.mesh.position.z - me.z) < REACH.thing; list.push({ type: "thing", kind: l.kind, at: l.mesh.position, y: 0.1, reach: LABEL, words: isNear ? `Pick up ${l.kind}` : capital(l.kind), run: isNear ? () => act("/take", { kind: l.kind }) : null }); }
  // Anything else within reach comes before the furniture.
  if (state.room) for (const f of state.room.furniture) {
    const isNear = f.box && isStillBy(f), note = { locked: f.box?.hasKey ? " (locked; you have the key)" : " (locked)" }[f.box?.state] ?? "", isPicked = f.box?.canPick && !f.box.hasKey;
    list.push({ type: "fixture", kind: f.kind, piece: f.piece, at: ahead(f), y: Math.min(1.4, Math.max(0.3, EYE + aim.y * 1.6)), reach: 2.4, words: isPicked && isNear ? `Pick the lock of the ${f.kind} (10 minutes)` : f.box && isNear ? `${f.box.state === "open" ? "Look into" : "Open"} the ${f.kind}${note}` : capital(f.kind), run: isNear ? () => (isPicked ? pickChest(f.piece) : openChest(f.piece)) : null });
  }
  // A step sent first can change what each way out is called, so it is looked up again by its link.
  const now = (link) => [...(state.room?.ways ?? []), ...(state.yard?.ways ?? []), ...state.gates, ...state.mouths].find((x) => x.link === link)?.id;
  const pick = (w) => () => act("/pick", () => { const way = now(w.link); return way ? { way } : null; });
  const go = (w) => w.canPick ? pick(w) : () => act("/walk", () => { const way = now(w.link); if (!way) say("You cannot reach that from here."); return way ? { way } : null; }, { link: w.link }), note = (s) => (s === "open" ? "" : ` (${s})`);
  if (state.room) for (const w of room.ways) list.push({ type: "door", at: w, y: 1.1, reach: REACH.door, words: w.canPick ? `Pick the lock of the ${w.kind} (10 minutes)` : `${w.where === "up" || w.where === "down" ? `Go ${w.where}` : w.to === "outside" ? "Go outside" : "Go through"}: ${w.kind}${note(w.state)}`, run: go(w) });
  else if (state.yard) for (const w of state.yard.ways) list.push({ type: "door", at: { x: w.at[0], z: w.at[1] }, y: 1.1, reach: 3.4, words: `Go through: ${w.kind}${note(w.state)}`, run: go(w) });
  else {
    for (const b of land.solid?.boxes ?? []) {
      const [ux, uz] = b.dir, i = b.front.x - b.w / 2, j = -b.d / 2, d = state.doors.find((x) => x.building === b.id);
      list.push({ type: "door", at: { x: b.at[0] + ux * i - uz * j, z: b.at[1] + uz * i + ux * j }, y: 1.1, reach: REACH.door, words: d?.canPick ? `Pick the lock of the ${b.kind} (10 minutes)` : `Go in: the ${b.kind}${d ? (d.guarded ? " (somebody bars the way)" : note(d.state)) : ""}`, run: () => act(d?.canPick ? "/pick" : "/walk", () => { const now = state.doors.find((x) => x.building === b.id); if (!now) { say("You cannot reach the door from here."); return null; } return { way: now.id }; }, { link: `${b.id}/front` }) });
    }
    // Trees and rocks can be looked at too. The nearest will do: they are not things to pick out one by one.
    for (const [x, z, r, kind] of land.solid?.round ?? []) {
      const gap = Math.hypot(x - me.x, z - me.z);
      if (!kind || gap > r + 2.2) continue;
      // Aimed at from its near side, since a boulder is wider than its middle.
      const k = Math.min(0.8, r / gap); list.push({ type: "fixture", kind, at: { x: x + (me.x - x) * k, z: z + (me.z - z) * k }, y: Math.min(kind === "tree" ? 2 : r, Math.max(0.2, EYE + aim.y * gap * 0.8)), reach: 2.6, words: capital(kind) });
    }
    for (const y of state.gates) list.push({ type: "door", at: { x: y.at[0], z: y.at[1] }, y: 1, reach: 3.4, words: `Go through: ${y.kind}${note(y.state)}`, run: go(y) });
    for (const m of state.mouths) list.push({ type: "door", at: { x: m.at[0], z: m.at[1] }, y: 0.4, reach: 3.5, words: `Climb into ${m.kind}`, run: go(m) });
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
const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"], marksOf = POINTS.map((name) => { const e = Object.assign(document.createElement("span"), { textContent: name }); $("#compass").append(e); return e; });
let turned = null;
/** Slides the eight names along so that whatever lies ahead is in the middle. */
function showCompass() {
  const h = heading();
  if (turned !== null && Math.abs(h - turned) < 0.2) return;
  turned = h;
  marksOf.forEach((e, i) => { const off = ((i * 45 - h + 540) % 360) - 180, gap = Math.abs(off); e.style.transform = `translateX(calc(${(off * 1.35).toFixed(1)}px - 50%))`; e.style.opacity = Math.max(0, 1 - gap / 95).toFixed(2); e.className = gap <= 22.5 ? "ahead" : ""; });
}
/** The floor under a spot: the land out of doors, and level inside. */
const floor = (x, z) => (state.room ? 0 : land.height(x, z));
const aim = new THREE.Vector3(), way = new THREE.Vector3();
function find() {
  camera.getWorldDirection(aim); let best = null, score = 0.8;
  for (const c of candidates()) { way.set(c.at.x - me.x, c.y + floor(c.at.x, c.at.z) - floor(me.x, me.z) - EYE, c.at.z - me.z); const gap = way.length(); if (Math.hypot(way.x, way.z) > c.reach) continue; const facing = way.multiplyScalar(1 / gap).dot(aim) + (c.type === "person" ? 0.04 : c.type === "fixture" ? -0.05 : 0); if (facing > score) { score = facing; best = c; } }
  target = best;
  const hint = $("#hint");
  const key = (k) => Object.assign(document.createElement("kbd"), { textContent: k });
  if (chest || seller || isBusy || isTyping()) return text(hint, "");
  // Looking down at bare boards is how to say that one means the room itself.
  if (!best) return state.room?.base.look && me.pitch < -0.45 ? hint.replaceChildren(key("F"), ` Search the floor and walls (${minutes(state.room.base.look)})`) : text(hint, "");
  hint.replaceChildren(...(best.run ? [key("E"), ` ${best.words}`] : [best.words]), ...(best.piece ? (pieceOf(best.piece)?.look ? [document.createElement("br"), key("F"), ` Search it (${minutes(pieceOf(best.piece).look)})`] : []) : closer(best) ? [document.createElement("br"), key("F"), " Look closer"] : []), ...(shopOf(best.info?.key) ? [document.createElement("br"), key("B"), " Buy, sell or learn"] : []));
}
/** What the player would say to look closer at something, or nothing if it is a door. */
const closer = (t) => (t?.type === "person" ? `I look closely at ${t.info.name ?? t.info.words}.` : t?.kind ? `I look closely at ${/^(an?|the) /.test(t.kind) ? t.kind.replace(/^an? /, "the ") : `the ${t.kind}`}.` : null);
/** Writes the words and leaves the sending to the player, since an answer takes a turn. */
function lookCloser() {
  if (isBusy) return;
  if (target?.piece) return SEARCH(pieceOf(target.piece));
  if (state.room && !target) return SEARCH(state.room.base);
  const words = closer(target), look = target?.type !== "person" && target?.kind && entryFor(known, target.kind)?.look;
  if (!words || isBusy) return;
  // What is already written down costs nothing to read.
  if (look) { const box = $("#story"); box.replaceChildren(line("said", capital(target.kind)), line("", look)); box.hidden = false; box.scrollTop = 0; shownStory = state.story.at(-1)?.n ?? -1; toldAt = [me.x, me.z]; return; }
  type(); $("textarea").value = words; }

// --- Moving ---

const isFree = (x, z) => { if (state.room) return room.isFree(x, z); if (state.yard) { const [i, j] = land.local(state.yard, x, z); return Math.abs(i) < state.yard.w / 2 - 0.55 && Math.abs(j) < state.yard.d / 2 - 0.55; } return land.isFree(x, z, state.hexes) && ![...folk.out.people.values()].some((o) => Math.hypot(o.body.position.x - x, o.body.position.z - z) < 0.5); };
/** The land has to stop somewhere, but it should say so rather than be a wall nobody can see. */
let edgeAt = -Infinity;
function sayEdge() {
  if (performance.now() - edgeAt < 6000) return;
  edgeAt = performance.now();
  const road = region.exits.find((e) => Math.hypot(e.at[0] - me.x, e.at[1] - me.z) < 30);
  say(road ? region.edge.road.replace("{to}", road.to) : region.edge.end);
}
function move(dt) {
  const has = (...c) => c.some((k) => keys.has(k)), ahead = has("KeyW", "ArrowUp") - has("KeyS", "ArrowDown"), aside = has("KeyD") - has("KeyA");
  me.yaw += (has("ArrowLeft") - has("ArrowRight")) * dt * 1.9;
  if (!ahead && !aside) return;
  const go = ((has("ShiftLeft", "ShiftRight") && !state.room ? RUN : state.room ? 2.2 : WALK) * dt) / Math.hypot(ahead, aside), dx = (-Math.sin(me.yaw) * ahead + Math.cos(me.yaw) * aside) * go, dz = (-Math.cos(me.yaw) * ahead - Math.sin(me.yaw) * aside) * go;
  const may = (x, z) => (!leash || Math.hypot(x - leash[0], z - leash[1]) < LEASH) && (isFree(x, z) || !isFree(me.x, me.z));
  if (may(me.x + dx, me.z)) me.x += dx;
  if (may(me.x, me.z + dz)) me.z += dz;
  if (!state.room && !state.yard && !isOnLand(state.hexes, me.x + dx * 4, me.z + dz * 4)) sayEdge();
  me.step += Math.hypot(dx, dz); trail();
}

// --- Hands ---

const type = () => { keys.clear(); document.exitPointerLock?.(); $("textarea").focus(); };
const hold = () => { $("textarea").blur(); $("#view").focus(); $("#view").requestPointerLock?.()?.catch?.(() => {}); };
const map = $("#map");
async function openMap() {
  if (isBusy) return;
  // The map opens where the player really is.
  await isStriding; while (crumbs.length) if (!(await sendTrail())) break;
  document.exitPointerLock?.(); keys.clear(); const f = document.createElement("iframe"); f.src = `/?facing=${Math.round(heading())}&plan=${Math.round((((-me.yaw * 180) / PI) % 360 + 360) % 360)}`; f.title = "Map and journal"; map.append(f); map.showModal(); }
map.addEventListener("close", async () => { map.querySelector("iframe")?.remove(); used = null; isBusy = true; showBusy(); try { await reconcile(); } finally { isBusy = false; showBusy(); } });
const DO = { map: openMap, close: () => map.close(), undo: () => act("/undo"), go: () => answerTrip(true), stay: () => answerTrip(false), strike: strikeFoe, pay: () => act("/pay"), settle: settleSheet, "settle-skills": settleSkills };
document.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.page) { b.blur(); shownPage = b.dataset.page; written = ""; return renderSide(); } if (b.dataset.do) DO[b.dataset.do](); if (b.dataset.wait) { b.blur(); act("/wait", { until: b.dataset.wait }); } });
$("form").addEventListener("submit", (e) => { e.preventDefault(); const words = $("textarea").value; hold(); speak(words); });
$("textarea").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("form").requestSubmit(); } if (e.key === "Escape") hold(); e.stopPropagation(); });
addEventListener("keydown", (e) => {
  if (map.open || sheet.open || skillSheet.open || !$("#start").hidden || e.metaKey || e.ctrlKey || e.altKey) return;
  // These work wherever the keyboard is, one of the chest's own buttons included.
  if (chest || seller) {
    const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)?.[1];
    if (e.code === "KeyE" || e.code === "Escape") { e.preventDefault(); if (!e.repeat) closeChest(); return; }
    if (n && seller) { e.preventDefault(); $("#chest").querySelectorAll(":scope > div:first-child .ware > button:first-child")[n - 1]?.click(); return; }
    if (n) { e.preventDefault(); if (!e.repeat && !isBusy && goods()[n - 1]) takeOut(goods()[n - 1]); return; }
  }
  if (e.target.closest?.("button, summary")) return;
  if (e.code === "Enter") { e.preventDefault(); return type(); }
  if (isAsked() && (e.code === "KeyY" || e.code === "KeyN")) { e.preventDefault(); return answerTrip(e.code === "KeyY"); }
  if (e.code === "KeyM") { e.preventDefault(); return openMap(); }
  if (e.code === "KeyE") { e.preventDefault(); if (!e.repeat && !isBusy) target?.run?.(); return; }
  if (e.code === "KeyB") { e.preventDefault(); if (!e.repeat && !isBusy) { const key = traderNear(); if (key) openShop(key); else say("Nobody here has anything to sell or teach just now."); } return; }
  if (e.code === "KeyF") { e.preventDefault(); if (!e.repeat) lookCloser(); return; }
  if (PAGES[e.code]) { e.preventDefault(); return openPage(PAGES[e.code]); }
  keys.add(e.code); if (/^Arrow|Space/.test(e.code)) e.preventDefault();
});
addEventListener("keyup", (e) => keys.delete(e.code)); addEventListener("blur", () => keys.clear());
$("#view").addEventListener("click", hold);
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

const onScreen = () => (document.hidden ? "away" : !$("#start").hidden ? "title" : map.open || sheet.open || skillSheet.open ? "map" : isTelling ? "waiting" : isTyping() ? "typing" : "world");
const PAGE = Math.random().toString(36).slice(2); let saidAt = 0, saidScreen = "";
/** Says what is on screen: at once when it changes, and otherwise every few seconds. */
function sayHere() {
  const screen = onScreen();
  if (screen === saidScreen && performance.now() - saidAt < 4000) return;
  saidAt = performance.now(); saidScreen = screen;
  fetch("/here", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ page: PAGE, screen, looking: screen === "world" ? target?.words : null }) }).catch(() => {});
}

// --- Every frame ---

const frames = [];
let last = performance.now(), lastFind = 0, lastStep = 0, isLoading = false;
/** The picture fills whatever the journal leaves of the window. */
function resize() { const { clientWidth: w, clientHeight: h } = renderer.domElement; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); }
addEventListener("resize", resize); resize();
function frame(now) {
  const real = now - last, dt = Math.min(0.05, real / 1000), time = now / 1000; last = now; frames.push(real); if (frames.length > 300) frames.shift();
  if ($("#start").hidden && !map.open && !sheet.open && !skillSheet.open) move(dt);
  const under = floor(me.x, me.z);
  camera.position.set(me.x, under + EYE + Math.sin(me.step * 4) * 0.022, me.z); camera.rotation.set(me.pitch, me.yaw, 0);
  const isIn = Boolean(state.room), scene = isIn ? indoors : out, isDim = isIn ? state.room.floor === "c" || state.clock.dark : weather.isDark;
  lantern[isIn ? 1 : 0].intensity = isDim && state.carried.some((c) => /lantern/.test(c)) ? 6 * (0.92 + 0.08 * Math.sin(time * 11)) : 0; lantern[isIn ? 1 : 0].position.set(me.x + Math.cos(me.yaw) * 0.35, under + 1.25, me.z - Math.sin(me.yaw) * 0.35);
  if (isIn) room.flicker(time);
  else { weather.update(camera.position, time, dt); nature.update(me.x, me.z, land.hexes.values(), (x, z) => (lying.some((l) => Math.hypot(l.mesh.position.x - x, l.mesh.position.z - z) < 0.55) ? null : land.growth(x, z)), (x, z) => land.height(x, z)); land.water.normalMap.offset.set(time * 0.008, -time * 0.03); drift(time); }
  (isIn ? folk.in : folk.out).update(time, dt, camera.position);
  renderer.toneMappingExposure = isIn ? (isDim ? 1.5 : 1.15) : weather.exposure;
  renderer.render(scene, camera);
  showCompass();
  if (now - lastFind > 120) {
    lastFind = now; if (chest && !(pieceOf(chest) && isStillBy(pieceOf(chest)))) { chest = null; renderChest(); $("#view").focus(); } if (seller && !isStillWith(seller)) closeChest(); find();
    if ([...(isIn ? folk.in : folk.out).people.values()].filter((o) => !o.info.isComing && o.info.isHere && Math.hypot(o.body.position.x - me.x, o.body.position.z - me.z) < 7).map((o) => o.info.key).sort().join() !== carded.split(",").sort().join()) renderCard();
    // Words said back there make way for the view.
    if (!isIn && !isBusy && Math.hypot(me.x - toldAt[0], me.z - toldAt[1]) > 14) $("#story").hidden = true;
  }
  if (now - lastStep > 500) { lastStep = now; stride(); if (!isIn && !isLoading) { isLoading = true; land.load(state.hexes, me.x, me.z).then((added) => { if (added) { settle(); nature.at = null; pickStacks(); land.setMarks(state.marks); } }).finally(() => { isLoading = false; }); pickStacks(); } }
}

state = await get("/eye-state"); posted = state.at; me.x = state.at[0]; me.z = state.at[1];
await land.load(state.hexes, me.x, me.z); land.gather(me.x, me.z);
const first = state; state = undefined; apply(first); arrive(); if (!first.room) me.yaw = Math.atan2(me.x - region.town.at[0], me.z - region.town.at[1]);
text($("#name"), region.name); document.title = region.title; text($("#who"), `${region.player}. ${region.who}`); pickStacks();
if (first.isBusy) { isBusy = true; showBusy(); say("The last turn is still being told."); reconcile().finally(() => { isBusy = false; showBusy(); }); }
renderer.setAnimationLoop(frame);
sayHere(); setInterval(sayHere, 500); document.addEventListener("visibilitychange", sayHere);
Object.assign($("#go"), { disabled: false, textContent: "Go in" }); $("#go").focus(); $("#go").addEventListener("click", () => { $("#start").hidden = true; if (state.stats.isChosen) hold(); else openSheet(); });
window.eye = { me, land, nature, folk, room, weather, renderer, frames, camera, act, speak, get state() { return state; }, get target() { return target; }, begin() { $("#start").hidden = true; }, stand(x, z, yaw = me.yaw, pitch = 0) { Object.assign(me, { x, z, yaw, pitch }); if (!state.room) { land.gather(x, z); crumbs = []; posted = [x, z]; } } };

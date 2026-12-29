// node --test tests/
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { delivered } from "../src/changes.mjs";
import { advance, record, sendSomebody, serve } from "../src/factions.mjs";
import { Game } from "../src/game.mjs";
import { finish } from "../src/master.mjs";
import { lieAbout, newMasks } from "../src/masks.mjs";
import { Painter } from "../src/painter.mjs";
import { knowsOf, presentAt, whereIs } from "../src/people.mjs";
import { briefing, memories, scene } from "../src/scene.mjs";
import { happened, openDoor, Telemetry, telemetryDoor, tokenIn } from "../src/telemetry.mjs";
import { land, look, region, view } from "../src/view.mjs";
import { makeServer } from "../serve.mjs";
import { content, faults, pageLeaks, wander, callAtOnce } from "./check.mjs";
import { region as hills } from "./hills.mjs";

const SEED = 10001;
const fresh = () => new Game(content, SEED);
const says = (changes, more = {}) => async () => ({ answer: { needs: [], can: "yes", why: "", telling: "So it goes.", gist: "It went.", changes, ...more } });
/** Puts the player in a room with somebody. */
function meet(g, name) { const b = g.ground.building(g.S.people[name].work), node = { room: g.ground.hall(b).id }; g.S.people[name].post = { node, until: g.S.min + 9999 }; g.arrive(node, 0); return scene(g); }
/** Puts the player at a door without the walk. */
const goTo = (g, id) => g.walkTo(g.ground.door(g.ground.building(id)));
const idOf = (s, test) => Object.keys(s.ids).find((i) => test(s.ids[i]));

const PLANTS = {
  "a person nowhere": (g) => { g.S.people["Bram Cobble"].post = { node: { at: [9e9, 9e9] }, until: 1e9 }; },
  "a person in a room that is not there": (g) => { g.S.people["Bram Cobble"].post = { node: { room: "building:9,9:9/g0" }, until: 1e9 }; },
  "the player in the creek": (g) => { g.S.node = { at: [...g.ground.creek[5].a] }; },
  "an event in no building": (g) => { g.S.events[0].building = "building:9,9:9"; },
  "an event out of its time": (g) => { g.S.events[0].min = g.S.min + 5; },
  "an event by an outsider": (g) => { g.S.events[0].who = "Bram Cobble"; },
  "a hole in a sentence": (g) => { g.S.events[1].text += " with undefined"; },
  "a mark in no building": (g) => { g.S.marks.push({ building: "building:9,9:9", text: "x", room: null }); },
  "two of the lost thing": (g) => { g.S.carried.push(g.thingName); },
  "the lost thing gone": (g) => { g.S.thing.found = true; },
  "progress past the end": (g) => { g.S.factions["the Alder Poachers"].progress = 9; },
  "feeling past the end": (g) => { g.S.factions["the Alder Poachers"].feel = -4; },
  "too many wounds": (g) => { g.S.wounds = 3; },
};
test("planted faults in the world are caught", () => { for (const [name, plant] of Object.entries(PLANTS)) { const g = fresh(); assert.deepEqual(faults(g), [], `clean before ${name}`); plant(g); assert.notEqual(faults(g).length, 0, name); } });

const LEAKS = {
  "unheard news": (v, g) => { v.journal.unshift({ text: g.S.events.find((e) => e.heard === null).text }); },
  "a name not given": (v) => { v.people.push({ name: "Vane Tolliver" }); },
  "a faction not met": (v) => { v.factions.push({ name: "the Alder Poachers" }); },
  "a mark not noticed": (v, g) => { const m = g.S.marks.find((x) => !x.room); v.map.buildings.push({ id: m.building, marks: [m.text] }); },
  "where the lost thing is": (v, g) => { v.loose.push(g.S.thing.how); },
  "the dice": (v) => { v.rolls = { easy: true }; },
  "a room not entered": (v) => { v.inside = { rooms: [{ kind: "vault", rect: { x: 0, y: 0 } }] }; },
};
test("planted leaks to the page are caught", () => { for (const [name, plant] of Object.entries(LEAKS)) { const g = fresh(), v = structuredClone(view(g)); plant(v, g); assert.notEqual(pageLeaks(g, JSON.stringify(v)).length, 0, name); } });

test("the factions act without the player, and one gets its way in time", () => {
  const g = fresh(), before = g.S.events.length;
  advance(g, 6 * 1440);
  assert.ok(g.S.events.length > before + 15);
  assert.ok(Object.values(g.S.factions).some((f) => f.done));
  assert.deepEqual(faults(g), []);
});

test("an answer that is always wrong changes nothing, and its words are never shown", async () => {
  const g = fresh(); g.S.been.push(g.S.known.places[0]); const was = structuredClone(g.S);
  let asked = 0;
  await assert.rejects(g.turn("I take the moon", async () => { asked++; return says([{ do: "take", id: "t1" }, { do: "take", id: "t99" }])(); }), /muddle/);
  assert.equal(asked, 2);
  assert.deepEqual(g.S, was);
  assert.equal(g.past.length, 0);
});

test("undo gives back exactly the same game, even after saving and loading", async () => {
  const g = fresh(); g.S.been.push(g.S.known.places[0]); const was = structuredClone(g.S);
  await g.walk({ building: g.S.known.places[0] });
  const again = new Game(content, 0, JSON.parse(JSON.stringify(g.toSave())));
  assert.deepEqual(again.S, g.S);
  again.undo();
  assert.deepEqual(again.S, was);
});

test("nothing can be done to somebody who has been left behind", async () => {
  const g = fresh(), s = meet(g, "Bram Cobble"), way = s.ways.find((w) => s.ids[w.id].state === "shut").id, inn = g.S.node.room;
  await g.turn("I go, and give him my knife", says([{ do: "go", id: way }, { do: "give", id: "c4", to: "p1" }]));
  assert.notEqual(g.S.node.room, inn);
  assert.ok(!g.S.carried.some((c) => /pocketknife/.test(c)), "handed over first, while he was still there");
  const h = fresh(), z = meet(h, "Bram Cobble"), out = z.ways.filter((w) => z.ids[w.id].state === "shut").map((w) => ({ do: "go", id: w.id }));
  await assert.rejects(h.turn("I go everywhere", says([out[0], out[0]])), /muddle/);
});

test("one search finds a thing once", async () => {
  const g = fresh();
  g.arrive({ room: g.S.thing.room }, 0);
  const id = idOf(scene(g), (t) => t.key === "thing");
  while (!scene(g).ids[id].isFound) g.S.turn++;
  await assert.rejects(g.turn("I search twice", says([{ do: "reveal", id }, { do: "reveal", id }])), /muddle/);
  assert.deepEqual(faults(g), []);
});

test("news that is left out is asked for again, and stays new if it never comes", async () => {
  const g = fresh(), inn = g.ground.ofKind("inn")[0], seen = [];
  g.S.coming = null;
  g.arrive({ at: g.ground.door(inn) }, 0);
  g.tellPlainly();
  record(g, { faction: "the Creekside Guild", who: "Maren Holt", building: inn.id, kind: "step", loud: true, text: "Maren Holt hung a chain across the way" });
  await g.turn("I wait", async (p) => { seen.push(p); return says([])(); });
  assert.equal(seen.length, 2);
  assert.match(seen[1], /left out of the telling/);
  assert.ok(!g.S.journal.some((j) => /hung a chain/.test(j.text)));
  await g.turn("I look", says([], { telling: "Maren Holt is hanging a chain across the way." }));
  assert.ok(g.S.journal.some((j) => /hung a chain/.test(j.text)));
});

test("footsteps, noises and marks are told by code, without a game master", async () => {
  const g = fresh(), smithy = g.ground.ofKind("smithy")[0];
  assert.match(g.S.story.at(-1).telling, /Somebody is coming, (from|down|up)/);
  g.S.coming = null;
  goTo(g, g.S.known.places[0]);
  goTo(g, smithy.id); g.tellPlainly();
  assert.ok(g.S.story.some((x) => x.byCode && /scuffed/.test(x.telling)), "the marks at the smithy");
  assert.equal(scene(g).news.filter((n) => n.kind === "mark").length, 0);
  assert.equal(g.log.length, 0);
});

/** A straight walk in paces. */
const paces = ([x0, z0], [x1, z1]) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0)); return Array.from({ length: n }, (_, i) => [x0 + ((x1 - x0) * (i + 1)) / n, z0 + ((z1 - z0) * (i + 1)) / n]); };

test("walked paths add up to minutes, and are not taken back one by one", async () => {
  const g = fresh();
  g.S.coming = null;
  const [x, y] = g.spot(), start = g.S.min, past = g.past.length, there = paces([x, y], [x + 20, y]), back = paces([x + 20, y], [x, y]);
  assert.ok([...there, ...back].every((p) => g.ground.isClear(p)));
  for (let i = 0; i < 4; i++) { await g.stride({ path: there }); await g.stride({ path: back }); }
  assert.equal(g.S.min - start, Math.floor(160 / 75));
  assert.equal(g.past.length, past);
  for (const path of [null, [], [[x + 9, y]], [["x", 1]], [[x, null]], Array(500).fill([x, y])]) await assert.rejects(g.stride({ path }), /walk|step/);
});

test("nobody walks through a house, or over the creek without a bridge", async () => {
  const g = fresh(), inn = g.ground.ofKind("inn")[0];
  g.S.coming = null;
  const door = g.ground.door(inn), beyond = [inn.at[0] * 2 - door[0], inn.at[1] * 2 - door[1]];
  g.arrive({ at: door }, 0);
  await assert.rejects(g.stride({ path: paces(door, beyond) }), /Nobody can walk there/);
  const { from, to } = g.ground.ways.filter((w) => w.cls === "road").flatMap((w) => w.bridges)[0], l = Math.hypot(to[0] - from[0], to[1] - from[1]), [ux, uy] = [(to[0] - from[0]) / l, (to[1] - from[1]) / l], a = [from[0] - ux * 2, from[1] - uy * 2], b = [to[0] + ux * 2, to[1] + uy * 2], aside = (p) => [p[0] - uy * 9, p[1] + ux * 9];
  g.arrive({ at: a }, 0);
  const deck = paces(a, b);
  await g.stride({ path: deck.slice(0, Math.floor(deck.length / 2)) });
  assert.ok(g.ground.isOnBridge(g.spot()), "one may stop on it");
  await g.stride({ path: deck.slice(Math.floor(deck.length / 2)) });
  g.arrive({ at: aside(a) }, 0);
  await assert.rejects(g.stride({ path: paces(aside(a), aside(b)) }), /Nobody can walk there/);
});

test("both sides of a door carry the same mark, so one comes out where one went in", async () => {
  const g = fresh(), yard = g.ground.yards[0], b = g.ground.building(yard.id), back = g.ground.links(b).find((l) => l.ends.includes(yard.id)), inside = back.ends.find((e) => e !== yard.id);
  g.S.coming = null;
  g.arrive({ yard: yard.id }, 0);
  assert.ok(look(g).yard.ways.some((w) => w.link === back.id));
  g.arrive({ room: inside }, 0);
  assert.ok(look(g).room.ways.some((w) => w.link === back.id));
  const t = g.ground.tunnels[0], hatch = g.ground.links(g.ground.building(t.id)).find((l) => l.cls === "concealed door");
  g.S.found.push(hatch.id);
  g.arrive({ room: hatch.ends.find((e) => !e.endsWith("/tunnel")) }, 0);
  assert.ok(look(g).room.ways.some((w) => w.link === hatch.id));
  g.arrive({ at: g.ground.settle(t.points.at(-1)) }, 0);
  assert.ok(look(g).mouths.some((m) => m.link === hatch.id));
});

test("a visitor's starting place is not given away, only the way they come from", () => {
  const g = fresh(), one = look(g).folk.find((f) => f.isComing), [x, y] = g.spot();
  assert.ok(Math.abs(Math.hypot(one.from[0] - x, one.from[1] - y) - 16) < 0.01);
});

test("lying things are picked up without a game master, and nothing else is", async () => {
  const g = fresh(), kind = g.S.loose[g.S.key][0];
  await g.take(kind);
  assert.ok(g.S.carried.includes(kind));
  await assert.rejects(g.take(g.thingName), /not here/);
});

test("the 3D page is sent only what can be seen from outside", () => {
  const g = fresh(), id = g.ground.hexAt(g.spot()).id, text = JSON.stringify(land(g, id));
  assert.doesNotMatch(text, /hidden|tunnel|cellar|room|look/);
  const far = g.ground.hexes.find((h) => Math.hypot(h.centre[0] - g.spot()[0], h.centre[1] - g.spot()[1]) > 1500);
  assert.equal(land(g, far.id), null);
});

test("a sealed letter has words in it, which the page is not sent", async () => {
  const g = fresh(), who = "Maren Holt", faction = "the Creekside Guild";
  meet(g, who);
  for (const f of Object.values(g.S.factions)) f.asked = 1;
  g.S.people[who].post = { node: g.S.node, until: 1e9 };
  g.S.coming = { stage: 1, who, faction, from: null, ask: { kind: "letter", to: "Vane Tolliver", says: "Be gone.", text: "to ask the player to carry a sealed letter to Vane Tolliver" } };
  await g.turn("Yes?", says([], { telling: '"Maren Holt, for the Creekside Guild. Take this to Vane."' }));
  await g.turn("I take it", says([{ do: "take", id: idOf(scene(g), (t) => t.cls === "offered") }]));
  assert.ok(g.S.carried.includes("a sealed letter for Vane Tolliver"));
  assert.match(briefing(g, scene(g), g.weather(), null), /only then, it reads: Be gone\./);
  assert.ok(!JSON.stringify(view(g)).includes("Be gone."));
});

test("nobody ever settles in a wall or the creek", () => {
  const g = fresh();
  for (const c of g.ground.creek) for (const p of [c.a, c.b]) assert.ok(g.ground.isClear(g.ground.settle([...p])));
  for (const b of g.ground.buildings) assert.ok(g.ground.isClear(g.ground.settle([...b.at])));
});

test("a sight that was not told is told later as past, not as happening now", () => {
  const g = fresh(), inn = g.ground.ofKind("inn")[0];
  g.S.coming = null;
  g.arrive({ at: g.ground.door(inn) }, 0);
  record(g, { faction: "the Creekside Guild", who: "Maren Holt", building: inn.id, kind: "step", loud: true, text: "Maren Holt hung a sign" });
  g.arrive({ room: g.ground.hall(inn).id }, 0);
  assert.match(scene(g).news[0].text, /a little while ago the player saw/);
});

test("whoever searches a room is in that room", () => {
  const g = fresh(), f = g.S.factions["the Alder Poachers"];
  g.arrive({ room: g.S.thing.room }, 0);
  while (!g.S.thing.holder && f.progress < 6) advance(g, 120);
  const e = g.S.events.find((x) => x.kind === "search" && x.room === g.S.thing.room);
  if (e && g.S.min - e.min < 100) assert.deepEqual(whereIs(g, e.who), { room: e.room });
});

test("a model that fails leaves the game as it was", async () => {
  const g = fresh(); g.S.been.push(g.S.known.places[0]); const was = structuredClone(g.S);
  await assert.rejects(g.turn("Hello", async () => { throw new Error("no answer"); }));
  assert.deepEqual(g.S, was);
});

test("the lost thing: hidden, found, taken, handed over", async () => {
  const g = fresh(), poacher = "Huck Briar";
  g.arrive({ room: g.S.thing.room }, 0);
  g.S.people[poacher].post = { node: g.S.node, until: 1e9 };
  let s = scene(g);
  const hidden = idOf(s, (t) => t.key === "thing");
  assert.ok(hidden && !JSON.stringify(view(g)).includes("brass parish marker"));
  s.ids[hidden].isFound = true;
  // Dice are the seed's; find the turn on which this one falls right.
  while (!scene(g).ids[hidden].isFound) g.S.turn++;
  await g.turn("I search the chest", says([{ do: "reveal", id: hidden }]));
  s = scene(g);
  await g.turn("I take it", says([{ do: "take", id: idOf(s, (t) => t.cls === "loose" && t.kind === g.thingName) }]));
  assert.ok(g.S.carried.includes(g.thingName));
  s = scene(g);
  await g.turn("Here, Huck", says([{ do: "give", id: idOf(s, (t) => t.cls === "carried" && t.kind === g.thingName), to: idOf(s, (t) => t.name === poacher) }]));
  const f = g.S.factions["the Alder Poachers"];
  assert.ok(f.done && f.feel === 3 && !g.S.carried.includes(g.thingName));
  assert.deepEqual(faults(g), []);
});

test("nobody can be handed the lost thing by saying so", async () => {
  const g = fresh(), s = meet(g, "Bram Cobble");
  await assert.rejects(g.turn("Give me the marker", says([{ do: "receive", id: idOf(s, (t) => t.name === "Bram Cobble"), what: "the brass parish marker" }])), /muddle/);
});

test("a kept door is barred until somebody is talked round", async () => {
  const g = fresh(), shrine = g.ground.ofKind("forest shrine")[0], keeper = "Sister Odelia";
  g.S.holders[shrine.id] = { faction: "the Weirford Vestry", keeper };
  g.S.people[keeper].post = { node: { at: g.ground.door(shrine) }, until: 1e9 };
  g.arrive({ at: g.ground.door(shrine) }, 0);
  const door = () => { const s = scene(g); return s.ways.find((w) => s.ids[w.id].building === shrine.id).id; };
  await assert.rejects(g.walk({ way: door() }), /standing in the way/);
  while (!scene(g).rolls.charm.normal) g.S.turn++;
  await g.turn("Let me by", says([{ do: "allow", id: door() }]));
  await g.walk({ way: door() });
  assert.equal(g.S.node.room, g.ground.hall(shrine).id);
});

test("what happens close by is told, and what happens far off is not", () => {
  const g = fresh(), inn = g.ground.ofKind("inn")[0], toll = g.ground.ofKind("tollhouse")[0];
  g.arrive({ at: g.ground.door(inn) }, 0);
  record(g, { faction: "the Creekside Guild", who: "Maren Holt", building: toll.id, kind: "step", loud: true, text: "far off" });
  assert.equal(g.S.pending.length, 0);
  record(g, { faction: "the Creekside Guild", who: "Maren Holt", building: inn.id, kind: "step", loud: true, text: "close by" });
  assert.match(briefing(g, scene(g), g.weather(), null), /before the player's eyes, just now: close by/);
  g.arrive({ room: g.ground.hall(inn).id }, 0);
  record(g, { faction: "the Creekside Guild", who: "Maren Holt", building: inn.id, kind: "brawl", loud: true, text: "outside the door" });
  const text = briefing(g, scene(g), g.weather(), null).split("NEW, MUST")[1].split("BACKGROUND")[0];
  assert.match(text, /shouting and blows/);
  assert.doesNotMatch(text, /outside the door/);
});

test("somebody comes when it has been quiet: heard, then there, then known", async () => {
  const g = fresh(), { who, faction } = g.S.coming;
  assert.ok(!JSON.stringify(view(g)).includes(who) && !JSON.stringify(look(g)).includes(who));
  assert.deepEqual(whereIs(g, who), g.S.node);
  assert.equal(view(g).people.length, 0, "heard, but not on the page yet");
  assert.ok(look(g).folk.some((f) => f.isComing), "but in sight, in 3D");
  await g.turn("I listen", says([]));
  assert.equal(g.S.coming.stage, 1, "not told, so still waiting to speak");
  await g.turn("Who goes there?", says([], { telling: `"${who}, for ${faction}. About that map," says the stranger.` }));
  assert.ok(g.S.known.factions.includes(faction) && g.S.known.people.includes(who) && !g.S.coming);
});

test("answers that say too much are refused", () => {
  const g = fresh(), s = meet(g, "Huck Briar"), ok = { needs: [], can: "yes", gist: "", changes: [] };
  assert.deepEqual(finish(g, s, { ...ok, telling: "He nods." }).wrong, []);
  for (const [telling, why] of [["You walk north.", /compass/], ["{w99} it lies.", /no direction/], ["You see w1 there.", /id was left/], ["\"We're the Alder Poachers,\" he says.", /without tell/]]) assert.match(finish(g, s, { ...ok, telling }).wrong.join(), why, telling);
  assert.match(finish(g, s, { ...ok, telling: "Fine.", needs: [{ thing: "a cloak", id: null }] }).wrong.join(), /not here/);
  assert.match(finish(g, s, { ...ok, can: "no", telling: "No.", changes: [{ do: "open", id: "w1" }] }).wrong.join(), /cannot change/);
});

test("nonsense from the model is refused, not a crash", async () => {
  for (const changes of [[null], [{}], [{ do: "constructor", id: "w1" }], [{ do: "__proto__", id: "w1" }], [{ do: "give", id: "c1", to: "c2" }], "all of it", [{ do: "wait", until: "constructor" }]]) {
    const g = fresh();
    await assert.rejects(g.turn("I try", says(changes)), /muddle/, JSON.stringify(changes));
    assert.deepEqual(faults(g), []);
  }
});

test("a long wild game keeps every promise", async () => { const { found } = await wander(77, 120, faults, "long"); assert.deepEqual(found, []); });

test("the server lets in only its own page, and one turn at a time", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "walkable-test-")), port = 20_000 + (process.pid % 20_000);
  let release;
  const answer = { answer: { needs: [], can: "yes", telling: "So.", gist: "So.", changes: [] } };
  const ask = () => (release ? answer : new Promise((done) => { release = () => done(answer); }));
  const server = await makeServer({ folder, port, ask, painter: { want() {}, file: () => "/nowhere" } });
  await new Promise((done) => server.listen(port, "127.0.0.1", done));
  t.after(() => { server.close(); rmSync(folder, { recursive: true, force: true }); });
  const post = (path, body = {}, headers = {}) => fetch(`http://127.0.0.1:${port}${path}`, { method: "POST", headers: { origin: `http://localhost:${port}`, "content-type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
  assert.equal((await post("/wait", { until: "hour" }, { origin: "http://evil.example" })).status, 403);
  assert.equal((await post("/wait", { until: "hour" }, { "content-type": "text/plain" })).status, 415);
  assert.equal((await post("/constructor")).status, 404);
  assert.equal((await post("/walk", "{")).status, 400);
  assert.equal((await post("/walk", "null")).status, 400);
  assert.equal((await post("/walk", { at: ["a", null] })).status, 422);
  assert.equal((await post("/turn", { words: "x".repeat(9000) })).status, 413);
  assert.equal((await fetch(`http://127.0.0.1:${port}/portrait/3`)).status, 404);
  assert.equal((await fetch(`http://127.0.0.1:${port}/saves/game.json`)).status, 404);
  const first = post("/turn", { words: "Hello" });
  while (!release) await new Promise((d) => setTimeout(d, 5));
  assert.equal((await post("/undo")).status, 409);
  release();
  assert.equal((await first).status, 200);
});

test("if saving fails, the turn did not happen", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "walkable-save-")), port = 41_000 + (process.pid % 20_000), server = await makeServer({ folder, port, painter: { want() {}, file: () => "/nowhere" } });
  await new Promise((done) => server.listen(port, "127.0.0.1", done));
  t.after(() => { server.close(); rmSync(folder, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${port}`, post = (path, body) => fetch(base + path, { method: "POST", headers: { origin: `http://localhost:${port}`, "content-type": "application/json" }, body: JSON.stringify(body) }), state = async () => (await fetch(`${base}/state`)).json();
  await post("/wait", { until: "hour" });
  const was = await state();
  const kept = readFileSync(join(folder, "game.json"), "utf8"); rmSync(join(folder, "game.json")); mkdirSync(join(folder, "game.json"));
  t.mock.method(console, "error", () => {});
  for (const [path, body] of [["/wait", { until: "evening" }], ["/undo", {}], ["/new", { seed: 5 }]]) { assert.equal((await post(path, body)).status, 500); assert.deepEqual(await state(), was); }
  rmSync(join(folder, "game.json"), { recursive: true }); writeFileSync(join(folder, "game.json"), kept);
  assert.equal((await post("/wait", { until: "evening" })).status, 200);
  assert.notDeepEqual((await state()).clock, was.clock);
  await post("/undo", {});
  assert.equal((await post("/undo", {})).status, 200, "the failed undo did not use one up");
});

test("the painter asks once, and a bandaged face comes from the first picture", async () => {
  const folder = mkdtempSync(join(tmpdir(), "walkable-paint-")), calls = [], painter = new Painter(folder, { work: async (prompt, to, from) => { calls.push([to, from]); await new Promise((d) => setTimeout(d, 10)); writeFileSync(to, "x"); } });
  const p = content.data.people[0];
  painter.want(p, 1); painter.want(p, 1); painter.want(p, 1, true);
  await new Promise((d) => setTimeout(d, 60));
  assert.ok(calls.filter(([to]) => to.endsWith("holt.jpg")).length === 1);
  assert.ok(calls.find(([to]) => to.endsWith("-hurt.jpg"))[1].endsWith("holt.jpg"));
  rmSync(folder, { recursive: true, force: true });
});

test("words take nobody anywhere: they ask first, and only for places the player has been", async () => {
  const g = fresh(), inn = g.ground.ofKind("inn")[0], start = g.S.node.at, at = (id) => idOf(scene(g), (t) => t.cls === "known" && t.building === id);
  await g.turn("I go to the inn", says([{ do: "travel", id: at(inn.id) }]));
  assert.deepEqual(g.S.node.at, start);
  assert.equal(g.S.trip.canGo, false);
  assert.match(String(view(g).trip.words), /have not been to the inn yet.*It lies to the/);
  await assert.rejects(g.walk({ building: inn.id }), /not been there/);
  // Walking up to the door is enough to have been there.
  goTo(g, inn.id); g.walkTo(start);
  await g.turn("I go to the inn", says([{ do: "travel", id: at(inn.id) }]));
  assert.deepEqual(g.S.node.at, start);
  assert.deepEqual([g.S.trip.canGo, g.S.trip.building], [true, inn.id]);
  await g.walk({ building: inn.id });
  assert.deepEqual(g.S.node.at, g.ground.settle(g.ground.door(inn)));
  assert.equal(g.S.trip, null, "the question goes once it is answered");
});

test("words take the player through a door at hand, but not through a far one, along a road or over a bridge", async () => {
  const g = fresh(), inn = g.ground.ofKind("inn")[0], door = g.ground.door(inn), front = () => idOf(scene(g), (t) => t.building === inn.id && t.cls === "way");
  for (const [dx, dy] of [[25, 0], [-25, 0], [0, 25], [0, -25]]) {
    g.arrive({ at: g.ground.settle([door[0] + dx, door[1] + dy]) }, 0);
    const here = g.S.node.at, gap = Math.hypot(here[0] - door[0], here[1] - door[1]);
    if (gap < 7 || !front()) continue;
    await g.turn("I go into the inn", says([{ do: "go", id: front() }]));
    assert.deepEqual(g.S.node.at, here);
    assert.equal(g.S.trip.building, inn.id);
  }
  const points = g.ground.ways.find((w) => w.cls === "road").points;
  g.walkTo(points[Math.floor(points.length / 2)]);
  const road = idOf(scene(g), (t) => t.link?.id?.startsWith("path:"));
  assert.ok(road, "standing on a road");
  const here = g.S.node.at;
  await g.turn("I follow the road", says([{ do: "go", id: road }]));
  assert.deepEqual(g.S.node.at, here);
  assert.match(String(view(g).trip.words), /walk that yourself/);
  goTo(g, inn.id);
  await g.turn("I go into the inn", says([{ do: "go", id: front() }]));
  assert.ok(g.S.node.room, "through the door in front of them");
});

test("a save from before visits were counted knows the buildings the player went into", () => {
  const g = fresh(), inn = g.ground.ofKind("inn")[0];
  g.arrive({ room: g.ground.hall(inn).id }, 0);
  const old = structuredClone(g.toSave());
  delete old.S.been; delete old.S.trip;
  const again = new Game(content, SEED, old);
  assert.deepEqual(again.S.been, [inn.id]);
  assert.deepEqual(faults(again), []);
});

test("telemetry tells what happened, once each, and what was taken back", async (t) => {
  const g = fresh(), file = join(mkdtempSync(join(tmpdir(), "walkable-telemetry-")), "telemetry.json"), tm = new Telemetry(file, region(g));
  t.after(() => rmSync(dirname(file), { recursive: true, force: true }));
  tm.update(view(g));
  assert.equal(tm.events.length, 0, "starting is not an event");
  const s = meet(g, "Bram Cobble");
  tm.update(view(g), "/walk");
  assert.ok(tm.events.some((e) => e.kind === "moved" && e.indoors));
  const pay = s.carried.find((id) => /lantern/.test(s.ids[id].kind)), bram = idOf(s, (x) => x.name === "Bram Cobble");
  await g.turn("I pay", says([{ do: "give", id: pay, to: bram }, { do: "deal", id: bram, what: "a bed for the week" }], { telling: "Bram takes it." }));
  tm.update(view(g), "/turn");
  const kinds = tm.events.map((e) => e.kind);
  for (const kind of ["turn", "parted_with", "promise", "met"]) assert.equal(kinds.filter((k) => k === kind).length, 1, kind);
  assert.deepEqual(tm.events.map((e) => e.seq), tm.events.map((_, i) => i + 1));
  const n = tm.seq;
  tm.update(view(g), "/stride");
  assert.equal(tm.seq, n, "nothing new, nothing told");
  g.undo();
  tm.update(view(g), "/undo");
  assert.deepEqual(tm.events.slice(n).map((e) => e.kind), ["taken_back"]);
  // The file appears only once somebody is at the page.
  assert.equal(existsSync(file), false);
  tm.here({ screen: "typing", looking: "x".repeat(999) });
  while (tm.writing) await tm.writing;
  const seen = JSON.parse(readFileSync(file, "utf8"));
  assert.deepEqual([seen.format, seen.connected, seen.quiet, seen.looking_at.length], [1, true, true, 160]);
  tm.here({ screen: "world", page: "played" });
  tm.here({ screen: "away", page: "behind" });
  assert.equal(tm.screen, "world", "a page behind does not speak for the one being played");
  tm.here({ screen: "map", page: "behind", isFlat: true });
  assert.equal(tm.screen, "world", "the flat map gives way to the 3D view");
  tm.here({ screen: "away", page: "played" });
  assert.equal(tm.screen, "away");
  tm.hereAt = 0;
  assert.deepEqual([tm.snapshot().connected, tm.snapshot().quiet, tm.snapshot().screen], [false, true, "away"]);
  const old = tm.session;
  tm.update(view(fresh()), "/new");
  assert.notEqual(tm.session, old);
  assert.deepEqual(tm.events.map((e) => [e.seq, e.kind]), [[1, "new_story"]]);
});

test("telemetry holds nothing the page is not allowed to know, through a long wild game", async () => {
  let was = null, tm = null, told = 0;
  const { found } = await wander(78, 110, (g) => {
    const v = view(g);
    tm ??= new Telemetry("/nowhere/telemetry.json", region(g));
    tm.update(v);
    // Every string in the file must already be on the page, or in the region the page was sent.
    const page = JSON.stringify([v, region(g), was]), out = [], look = (x) => { if (typeof x === "string") { if (!page.includes(JSON.stringify(x).slice(1, -1))) out.push(x); } else if (x && typeof x === "object") Object.values(x).forEach(look); };
    const { session_id, written_at, game, screen, events, ...rest } = tm.snapshot();
    look(rest);
    if (was) for (const { kind, ...e } of happened(was, v)) { told++; look(e); }
    was = v;
    return out.map((x) => `telemetry gave away: ${x}`);
  }, "telemetry");
  assert.deepEqual(found, []);
  assert.ok(told > 40, `${told} events`);
});

test("the land has no end, and no hole where hexes meet", () => {
  const { ground } = fresh();
  for (let i = 0; i < 400; i++) { const a = i * 2.4, r = i * 40, p = [Math.cos(a) * r, Math.sin(a) * r]; assert.ok(ground.isInRegion(p)); const hex = ground.wild.isHome(ground.hexAt(p).id) ? ground.hexAt(p) : ground.plan(ground.hexAt(p).id), [i1, j1] = [Math.abs(p[0] - hex.centre[0]), Math.abs(p[1] - hex.centre[1])]; assert.ok(Math.max(i1, i1 / 2 + (j1 * Math.sqrt(3)) / 2) < 250.01, `${p}`); }
  assert.ok(ground.isInRegion([-250, 144.3])); assert.ok(!ground.isInRegion([1e9, 0]));
});

test("the telemetry door says so when there is no story, or a port is taken, and the game goes on", async (t) => {
  const tm = new Telemetry("/nowhere/telemetry.json", {}), door = telemetryDoor(tm, "t"); await new Promise((done) => door.listen(0, "127.0.0.1", done)); t.after(() => door.close()); const { port } = door.address(), call = (auth) => fetch(`http://127.0.0.1:${port}/telemetry`, { headers: { authorization: auth } });
  assert.equal((await call("Bearer t")).status, 503); assert.equal((await call("Bearer x")).status, 401); tm.now = {}; assert.equal((await call("Bearer t")).status, 500); assert.equal((await call("Bearer t")).status, 500, "and still there");
  const second = telemetryDoor(tm, "t"), said = t.mock.method(console, "error", () => {}); second.listen(port, "127.0.0.1"); for (let k = 0; k < 50 && !said.mock.callCount(); k++) await new Promise((done) => setTimeout(done, 20)); assert.match(String(said.mock.calls.at(-1).arguments[0]), /EADDRINUSE/);
  // A token that cannot be read is no reason not to play.
  assert.equal(await openDoor(tm, tmpdir(), 0, "127.0.0.1"), null); assert.match(String(said.mock.calls.at(-1).arguments[0]), /telemetry for other computers: /);
});

test("telemetry over the network needs the token, and opens on nothing else", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "walkable-door-")), file = join(folder, "deep", "telemetry.token"), token = await tokenIn(file);
  assert.equal(await tokenIn(file), token, "made once");
  assert.equal(statSync(file).mode & 0o777, 0o600);
  const g = fresh(), tm = new Telemetry(join(folder, "telemetry.json"), region(g)), door = telemetryDoor(tm, token);
  tm.update(view(g));
  await new Promise((done) => door.listen(0, "127.0.0.1", done));
  t.after(() => { door.close(); rmSync(folder, { recursive: true, force: true }); });
  const call = (path, more = {}, auth = `Bearer ${token}`) => fetch(`http://127.0.0.1:${door.address().port}${path}`, { headers: auth ? { authorization: auth } : {}, ...more });
  for (const auth of [null, "Bearer ", "Bearer wrong", token, `Bearer ${token}x`]) assert.equal((await call("/telemetry", {}, auth)).status, 401, `${auth}`);
  for (const path of ["/", "/state", "/region", "/walk", "/saves/telemetry.token", "/telemetry/../state"]) assert.equal((await call(path)).status, 404, path);
  for (const path of ["/turn", "/here", "/telemetry"]) assert.equal((await call(path, { method: "POST" })).status, 405, path);
  const answer = await call("/telemetry"), seen = await answer.json();
  assert.equal(answer.status, 200);
  assert.deepEqual([seen.format, seen.connected, seen.place.title], [1, false, view(g).title]);
});

test("every stair says which way it really goes, from both ends", () => {
  const g = fresh(), HEIGHT = { c: 0, g: 1, u: 2 };
  let count = 0;
  for (const b of g.ground.buildings) for (const l of g.ground.links(b).filter((x) => x.cls === "stair")) for (const e of l.ends) {
    g.arrive({ room: e }, 0);
    const other = l.ends.find((x) => x !== e), s = scene(g), t = Object.values(s.ids).find((x) => x.link?.id === l.id);
    assert.equal(t.where, HEIGHT[g.ground.room(other).floor] > HEIGHT[g.ground.room(e).floor] ? "up" : "down", `${b.kind} ${e}`);
    assert.equal(look(g).room.ways.find((w) => w.link === l.id).where, t.where);
    count++;
  }
  assert.ok(count > 40, `${count} ends of stairs`);
});

test("a yard is entered and left by its gate", async () => {
  const g = fresh();
  for (const y of g.ground.yards.slice(0, 8)) {
    const gate = g.ground.gate(y);
    g.walkTo(gate.at);
    const there = look(g), seen = there.gates.find((x) => x.link === gate.id);
    assert.ok(seen, `the gate of ${y.id}`);
    assert.ok(!there.doors.some((d) => d.id === seen.id), "a gate is not a front door");
    await g.walk({ way: seen.id });
    assert.equal(g.S.node.yard, y.id);
    await g.walk({ way: look(g).yard.ways.find((w) => w.link === gate.id).id });
    assert.ok(g.S.node.at && Math.hypot(g.S.node.at[0] - gate.at[0], g.S.node.at[1] - gate.at[1]) < 6);
  }
});

test("people walk from place to place by a real way, at a walking pace, and stop for a talk", () => {
  const g = fresh(), DAY = 1440, door = (w) => w.at ?? g.ground.door(g.ground.building(w.room));
  let walked = 0;
  for (const p of g.data.people) {
    let last = null;
    for (g.S.min = DAY * 2; g.S.min < DAY * 3; g.S.min++) {
      const w = whereIs(g, p.name), at = door(w);
      if (last) assert.ok(Math.hypot(at[0] - last[0], at[1] - last[1]) < 90, `${p.name} leapt at ${g.S.min}`);
      if (w.isWalking) { walked++; assert.ok(g.ground.isClear(w.at) && g.ground.isInRegion(w.at), `${p.name} in a wall or the creek`); assert.ok(g.ground.byId.has(w.to)); }
      last = at;
    }
  }
  assert.ok(walked > 50, `${walked} minutes on the road`);
  // Met on the way: too far off to talk to, then close enough, then kept there while they talk.
  const name = g.data.people.map((p) => p.name).find((n) => { for (g.S.min = DAY * 2 + 17 * 60; g.S.min < DAY * 2 + 20 * 60; g.S.min++) if (whereIs(g, n).isWalking) return true; return false; }), w = whereIs(g, name);
  g.S.node = { at: g.ground.settle([w.at[0] + 20, w.at[1]]) };
  assert.ok(!presentAt(g, g.S.node).includes(name));
  g.S.node = { at: w.at };
  assert.ok(presentAt(g, g.S.node).includes(name));
  assert.match(briefing(g, scene(g), g.weather(), null), /is on the way to the .*stops if spoken to/);
  g.keepCompany(); g.S.min += 10;
  assert.deepEqual(whereIs(g, name).at, w.at);
});

test("somebody sent elsewhere half way turns round there, and is in the same place after loading", () => {
  const g = fresh(), DAY = 1440, door = (w) => w.at ?? g.ground.door(g.ground.building(w.room));
  let turned = 0;
  for (const p of g.first.people) for (const until of [1085, 1435, 415, 1315]) {
    const end = DAY * 2 + until, far = g.ground.door(g.ground.buildings.find((b) => b.ground !== g.ground.building(g.S.people[p.name].home).ground));
    g.S.people[p.name].post = { node: { at: g.ground.settle(far) }, until: end };
    let last = null;
    for (g.S.min = end - 2; g.S.min < end + 90; g.S.min++) {
      const at = door(whereIs(g, p.name));
      if (last) assert.ok(Math.hypot(at[0] - last[0], at[1] - last[1]) < 90, `${p.name} leapt at ${g.S.min - end} after ${until}`);
      last = at; turned++;
    }
    g.S.min = end + 7;
    assert.deepEqual(whereIs(new Game(content, SEED, structuredClone(g.toSave())), p.name), whereIs(g, p.name));
  }
  assert.ok(turned > 1000);
});

test("somebody only passing neither guards a door nor keeps a shop open", () => {
  const g = fresh(), f = g.data.factions.find((x) => x.members.length > 1), [keeper, other] = f.members, shrine = g.ground.building(g.S.people[keeper].home);
  g.S.holders[shrine.id] = { faction: f.name, keeper };
  g.S.min = 2 * 1440 + 18 * 60 + 30;
  g.S.people[keeper].post = { node: { room: g.ground.hall(shrine).id }, until: g.S.min + 999 };
  const step = g.ground.settle([g.ground.door(shrine)[0] + 5, g.ground.door(shrine)[1]]);
  g.S.node = { at: g.ground.settle(g.ground.door(shrine)) };
  g.S.people[other].post = { node: { at: step }, until: g.S.min + 5 };
  const guard = () => Object.values(scene(g).ids).find((t) => t.building === shrine.id && t.cls === "way" && t.link.cls !== "gate").guard;
  assert.ok(guard(), "somebody standing there does bar the way");
  g.S.people[other].post.until = g.S.min;
  assert.ok(whereIs(g, other).isWalking, "now on the way elsewhere");
  assert.equal(guard(), undefined);
});

test("people remember what the player did with them, however long ago", async () => {
  const g = fresh(), who = "Sister Odelia", item = `a sealed letter for ${who}`, says0 = "Come to the mill.";
  g.S.letters.push({ item, to: who, from: "the Heath & Turf Kin", says: says0 }); g.S.carried.push(item);
  g.S.deals.push({ with: "Vane Tolliver", what: `deliver the sealed letter to ${who}`, min: g.S.min });
  let s = meet(g, who);
  await g.turn("I give her the letter", says([{ do: "give", id: s.carried.find((id) => s.ids[id].kind === item), to: idOf(s, (t) => t.name === who) }], { gist: "Tomas handed her a letter." }));
  assert.match(memories(g, who).join(), /have not read it yet/);
  assert.ok(g.S.deals[0].done, "the promise to bring it is kept");
  // Long afterwards, with thirty turns told in between, she still knows, and has read it.
  for (let n = 0; n < 30; n++) g.S.story.push({ n: g.S.turn++, min: g.S.min += 20, action: "x", telling: "x", can: "yes", gist: `Something else, ${n}.`, place: "x", people: ["Bram Cobble"] });
  s = meet(g, who);
  const facts = briefing(g, s, g.weather(), null);
  assert.match(facts, /REMEMBERS OF THE PLAYER.*FACT: the player brought them the sealed letter.*have read it since; it says: Come to the mill\./);
  assert.match(facts, /Tomas handed her a letter\./);
  assert.ok(!memories(g, who).join().includes("Something else"), "she was not there for the rest");
  assert.equal(memories(g, "Huck Briar").length, 0);
  // The page is told none of it.
  assert.ok(!JSON.stringify([view(g), look(g)]).includes(says0));
});

test("a save from before memories were kept knows which letters arrived", async () => {
  const g = fresh(), who = "Sister Odelia", item = `a sealed letter for ${who}`;
  g.S.letters.push({ item, to: who, from: "the Heath & Turf Kin", says: "x" }); g.S.carried.push(item);
  const s = meet(g, who);
  await g.turn("I give her the letter", says([{ do: "give", id: s.carried.find((id) => s.ids[id].kind === item), to: idOf(s, (t) => t.name === who) }]));
  const old = structuredClone(g.toSave());
  delete old.S.dealings; delete old.S.letters[0].delivered; for (const p of old.past) { delete p.dealings; for (const l of p.letters) delete l.delivered; }
  const again = new Game(content, SEED, old);
  assert.match(memories(again, who).join(), /brought them the sealed letter/);
  again.undo();
  assert.equal(memories(again, who).length, 0, "taken back, it never happened");
});

test("a faction sends one letter at a time, and asks how the last one went", () => {
  const g = fresh(), f = g.data.factions.find((x) => x.goal !== "find"), others = g.data.factions.filter((x) => x !== f), item = "a sealed letter for Bram Cobble";
  for (const o of g.data.factions) g.S.factions[o.name].asked = 1;
  const asks = () => { const out = new Set(); for (let n = 0; n < 60; n++) { g.S.coming = null; g.S.quiet = 9; g.S.turn = 100 + n; g.S.min = 2 * 1440 + 600; callAtOnce(g); if (g.S.coming?.faction === f.name) out.add(g.S.coming.ask.kind); } g.S.coming = null; return [...out]; };
  assert.deepEqual(asks(), ["letter"]);
  g.S.letters.push({ item, to: "Bram Cobble", from: f.name, says: "x" }); g.S.carried.push(item);
  assert.deepEqual(asks(), ["press"], "no new letter while the player still has one of theirs");
  g.S.carried.pop(); delivered(g.S, g.S.letters[0], 2 * 1440 + 590);
  assert.ok(!asks().includes("thanks"), "nobody asks for an answer the same hour");
  g.S.letters[0].delivered -= 20 * 60;
  assert.deepEqual(asks(), ["thanks"]);
  g.S.letters[0].thanked = true;
  assert.deepEqual(asks(), ["letter"]);
  assert.ok(others.length);
});

test("the land has hills, with level ground for houses and bridges, and the page gets the same heights", () => {
  for (const seed of [SEED, 7, 8]) { const { bad, worst } = hills(seed); assert.deepEqual(bad, []); assert.ok(worst.relief > 15, `${worst.relief} m of relief`); }
  const g = fresh(), { heights } = g.ground, near = g.ground.hexAt(g.spot()), sheet = land(g, near.id).ground;
  assert.equal(sheet.h.length, sheet.n ** 2);
  for (let k = 0; k < sheet.h.length; k += 997) assert.equal(sheet.h[k], Math.round(heights.node(sheet.i0 + (k % sheet.n), sheet.j0 + Math.floor(k / sheet.n)) * 100));
  // Walking anywhere is a slope and never a step.
  for (let k = 0; k < 400; k++) { const p = [near.centre[0] - 200 + k, near.centre[1] - 150 + k / 2]; assert.ok(Math.abs(heights.at(p) - heights.at([p[0] + 0.5, p[1]])) < 0.4); }
});

test("a hill hides what is behind it, and a tall thing shows over a low one", () => {
  const g = fresh(), { heights } = g.ground, at = heights.at.bind(heights);
  heights.at = ([x]) => (Math.abs(x - 20) < 4 ? 5 : 0);
  assert.ok(!heights.sees([0, 0], [40, 0], 1.7));
  assert.ok(heights.sees([0, 0], [40, 0], 12));
  assert.ok(heights.sees([0, 0], [14, 0], 1.7));
  // The game master is not told of a door behind it.
  const inn = g.ground.ofKind("inn")[0], door = g.ground.door(inn);
  heights.at = at;
  g.arrive({ at: g.ground.settle([door[0] + 25, door[1]]) }, 0);
  const has = () => Object.values(scene(g).ids).some((t) => t.building === inn.id && t.cls === "way");
  if (has()) { heights.sees = () => false; assert.ok(!has()); delete heights.sees; }
});

test("letters that look alike are each delivered once, and never forgotten for lesser things", async () => {
  const g = fresh(), who = "Sister Odelia", item = `a sealed letter for ${who}`, [a, b] = g.data.factions.map((f) => f.name);
  g.S.letters.push({ item, to: who, from: a, says: "first" }, { item, to: who, from: b, says: "second" }); g.S.carried.push(item, item);
  for (let n = 0; n < 2; n++) { const s = meet(g, who); await g.turn("I give her a letter", says([{ do: "give", id: s.carried.find((id) => s.ids[id].kind === item), to: idOf(s, (t) => t.name === who) }])); }
  assert.ok(g.S.letters.every((l) => l.delivered !== undefined));
  assert.deepEqual([a, b].map((n) => g.S.factions[n].feel), [1, 1]);
  for (let n = 0; n < 8; n++) g.S.dealings.push({ who, text: `the player gave them trinket ${n}`, min: g.S.min + n });
  g.S.min += 90;
  assert.match(memories(g, who).join(), /it says: first.*it says: second/);
});

test("a letter held out and not taken is waited for, but not for ever", () => {
  const g = fresh(), f = g.data.factions.find((x) => x.goal !== "find"), item = "a sealed letter for Bram Cobble";
  for (const o of g.data.factions) g.S.factions[o.name].asked = 1;
  g.S.min = 2 * 1440 + 600;
  g.S.letters.push({ item, to: "Bram Cobble", from: f.name, says: "x", min: g.S.min - 60 }); g.S.offers[f.members[0]] = [item];
  const comes = () => { for (let n = 0; n < 60; n++) { g.S.coming = null; g.S.quiet = 9; g.S.turn = 100 + n; callAtOnce(g); if (g.S.coming?.faction === f.name && g.S.coming.ask.kind === "letter") return true; } return false; };
  assert.ok(!comes());
  g.S.min += 1440;
  assert.ok(comes());
});

/** The Commander's own scene: a secret letter handed over in the street, with half the village standing by. */
function street() {
  const g = fresh(), guild = g.data.factions.find((f) => f.members.includes("Gideon Ash")), crowd = ["Bram Cobble", "Sister Odelia", "Huck Briar", "Willa Rook"].filter((n) => !guild.members.includes(n));
  for (const f of g.data.factions) Object.assign(g.S.factions[f.name], { asked: 1, came: { help: 2 * 1440 + 600, letter: 0 } });
  g.S.min = 2 * 1440 + 11 * 60; g.S.coming = null;
  g.arrive({ at: g.ground.settle(g.ground.door(g.ground.ofKind("inn")[0])) }, 0);
  for (const n of crowd) g.S.people[n].post = { node: { ...g.S.node }, until: g.S.min + 99999 };
  g.S.letters.push({ item: "a sealed letter for Huck Briar", to: "Huck Briar", from: guild.name, says: "x", min: 100 });
  delivered(g.S, g.S.letters[0], g.S.min);
  return { g, guild, crowd };
}
/** Everybody who would come over so many tries, by faction and errand. */
function callers(g) { const out = new Set(); for (let n = 0; n < 80; n++) { g.S.coming = null; g.S.quiet = 9; g.S.turn = 500 + n; callAtOnce(g); if (g.S.coming) out.add(`${g.S.coming.faction}: ${g.S.coming.ask.kind}`); } g.S.coming = null; return [...out]; }

test("nobody comes for an answer at once, nor about a secret while others can hear", () => {
  const { g, guild, crowd } = street(), thanks = `${guild.name}: thanks`;
  assert.ok(!callers(g).includes(thanks), "two minutes later, in a crowd");
  g.S.min += 26 * 60;
  assert.ok(!callers(g).some((c) => /thanks|letter|demand|warning/.test(c)), "a day later, but still in a crowd");
  for (const n of crowd) g.S.people[n].post = { node: { room: g.ground.hall(g.ground.building(g.S.people[n].home)).id }, until: g.S.min + 99999 };
  assert.ok(callers(g).includes(thanks), "a day later, and alone");
});

test("a visitor with a secret who finds others there asks for a word apart, and has it later", async () => {
  const { g, guild, crowd } = street(), who = "Gideon Ash";
  g.S.min += 26 * 60; g.S.known.people.push(who);
  g.S.coming = { stage: 0, who, faction: guild.name, isQuiet: true, ask: { kind: "thanks", to: "Huck Briar", text: "to thank the player for taking the letter to Huck Briar" }, from: null };
  g.tellPlainly();
  const facts = briefing(g, scene(g), g.weather(), null), fresh1 = facts.split("NEW, MUST BE TOLD")[1].split("BACKGROUND")[0];
  assert.match(fresh1, /ask for a word alone/);
  assert.doesNotMatch(fresh1, /Huck Briar|letter to/);
  await g.turn(undefined, says([], { telling: "\"A word, surveyor, when you have a moment alone.\"" }));
  assert.ok(g.S.coming.hushed && !g.S.letters[0].thanked);
  assert.ok(look(g).folk.find((f) => f.name === who) && !look(g).isAwaited, "he is simply there now");
  assert.match(briefing(g, scene(g), g.weather(), null), /wants a word with the player alone/);
  // While the others stand there nothing more is said; once they have gone it is.
  sendSomebody(g);
  assert.ok(g.S.coming.hushed);
  for (const n of crowd) g.S.people[n].post = { node: { room: g.ground.hall(g.ground.building(g.S.people[n].home)).id }, until: g.S.min + 99999 };
  for (const p of g.first.people) if (p.name !== who && !crowd.includes(p.name)) g.S.people[p.name].post = { node: { room: g.ground.hall(g.ground.building(g.S.people[p.name].home)).id }, until: g.S.min + 99999 };
  sendSomebody(g);
  assert.ok(!g.S.coming.hushed);
  if (g.S.coming.stage === 0) g.tellPlainly();
  assert.match(briefing(g, scene(g), g.weather(), null), /They have come from .*to thank the player for taking the letter/);
});

test("the same faction does not come twice about the same thing in a day, in old saves too", async () => {
  const { g } = street(), poachers = g.data.factions.find((f) => f.goal === "find"), help = `${poachers.name}: help`;
  g.S.min += 24 * 60;
  for (const p of g.data.people) g.S.people[p.name].post = null;
  assert.ok(callers(g).includes(help));
  g.S.coming = { stage: 1, who: poachers.members[0], faction: poachers.name, ask: { kind: "help", text: `to ask, on behalf of ${poachers.name}, whether` }, from: null };
  g.welcome();
  assert.ok(!callers(g).includes(help));
  const old = structuredClone(g.toSave()); for (const f of Object.values(old.S.factions)) delete f.came;
  assert.ok(!callers(new Game(content, SEED, old)).includes(help), "read from the journal");
});

test("directions read properly however the marker was used", () => {
  const g = fresh(), s = { where: { w1: "to the north-east", e1: "from the west" }, ids: {}, news: [], lines: [], people: [] }, said = (telling) => finish(g, s, { needs: [], can: "yes", telling }).telling;
  assert.equal(said("He comes from {w1}, slowly."), "He comes from the north-east, slowly.");
  assert.equal(said("He comes {e1}."), "He comes from the west.");
  assert.equal(said("It lies to the {w1}."), "It lies to the north-east.");
});

/** A story in which everybody is plain, so that one test can say who is not. */
const honest = () => { const g = fresh(); for (const m of Object.values(g.S.masks)) Object.assign(m, { nature: "plain", heart: null }); return g; };

test("every story has liars and somebody who serves another side, and its data may name them", () => {
  const seen = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    const masks = newMasks(content.data, seed), all = Object.entries(masks), agents = all.filter(([n, m]) => m.heart && content.data.factions.some((f) => f.members.includes(n) && f.name !== m.heart));
    assert.equal(agents.length, 1, `seed ${seed}`);
    assert.ok(all.filter(([, m]) => m.nature === "false").length >= 2 && all.filter(([, m]) => m.nature === "plain").length > all.length / 3);
    seen.add(agents[0][0]);
  }
  assert.ok(seen.size > 4, "not the same person every time");
  const data = structuredClone(content.data); Object.assign(data.people[0], { nature: "false", heart: data.factions[1].name });
  assert.deepEqual(newMasks(data, 1)[data.people[0].name], { nature: "false", heart: data.factions[1].name });
});

test("a lie is told as news, the truth stays to be heard, and then the liar can be faced with it", async () => {
  const g = honest(), f = g.data.factions.find((x) => x.members.length > 1), [doer, liar] = f.members, other = g.data.people.find((p) => !g.factionOf(p.name)).name;
  g.S.masks[liar].nature = "false";
  g.S.events.length = 0; g.S.pending = []; g.S.marks = [];
  record(g, { faction: f.name, who: doer, building: g.ground.buildings[0].id, kind: "step", loud: true, text: `${doer} broke the shutters for ${f.name}` });
  g.S.min += 2000; g.S.coming = null;
  let s = meet(g, liar); const lie = idOf(s, (t) => t.cls === "lie");
  assert.ok(lie, "the liar has a lie to tell");
  assert.ok(!s.ids[lie].text.includes(doer) && !s.ids[lie].text.includes(f.name) && s.ids[lie].text.includes(f.enemy));
  assert.match(briefing(g, s, g.weather(), null), /knows that this "news" is false/);
  await g.turn("Who did it?", says([{ do: "tell", id: lie }]));
  assert.match(g.S.journal.at(-1).text, / says: .*broke the shutters/);
  assert.equal(g.S.events[0].heard, null, "nobody has heard the truth yet");
  assert.ok(!Object.values(meet(g, liar).ids).some((t) => t.cls === "lie"), "not the same lie twice");
  // Somebody else tells it as it was.
  s = meet(g, other); const news = idOf(s, (t) => t.cls === "news");
  await g.turn("And you, what did you see?", says([{ do: "tell", id: news }]));
  assert.ok(g.S.journal.at(-1).text.includes(doer));
  assert.match(briefing(g, meet(g, liar), g.weather(), null), /has lied to the player.*faced with it they squirm/s);
  assert.deepEqual(faults(g), []);
});

test("a double agent speaks for one side and acts for the other, and can be found out", async () => {
  const g = honest(), f = g.data.factions.find((x) => x.members.length > 1), agent = f.members[0], heart = f.enemy;
  g.S.masks[agent] = { nature: "false", heart }; g.S.known.people.push(agent);
  for (let day = 2; day < 30 && !g.S.events.some((e) => e.kind === "meeting" && e.witness); day++) { g.S.min = day * 1440 + 19 * 60; g.S.coming = null; advance(g, 5 * 60); }
  const seen = g.S.events.find((e) => e.kind === "meeting" && e.witness);
  assert.ok(seen && seen.who === agent && g.factionOf(seen.about) === heart, "they do meet the other side");
  assert.ok(seen.witness && ![f.name, heart].includes(g.factionOf(seen.witness)), "and somebody outside it saw");
  // Their own side knows nothing; the witness can say.
  const mate = f.members.find((n) => n !== agent);
  assert.ok(!knowsOf(g, mate, seen) && knowsOf(g, seen.witness, seen));
  g.S.coming = null; g.S.min += 600;
  const before = briefing(g, meet(g, agent), g.weather(), null);
  assert.match(before, /truly serves/);
  assert.ok(!Object.values(scene(g).ids).some((t) => t.cls === "heart"), "no owning up without proof");
  g.S.known.members.push(agent); g.S.known.factions.push(f.name);
  assert.ok(!JSON.stringify([view(g), look(g)]).includes("truly serves"));
  let s = meet(g, seen.witness);
  g.hear(seen, "told", seen.witness);
  for (g.S.turn = 900; g.S.turn < 960 && !(s = meet(g, agent)).rolls.charm.normal; g.S.turn++);
  const id = idOf(s, (t) => t.cls === "heart");
  assert.ok(id, "faced with it, they may");
  await g.turn("You were seen.", says([{ do: "tell", id }]));
  assert.ok(g.S.known.hearts.includes(agent));
  assert.match(g.S.journal.at(-1).text, /owned up/);
  assert.deepEqual(faults(g), []);
});

test("a spy's friends come to know the plans of the side they spy on, and nobody else does", () => {
  const g = honest(), f = g.data.factions.find((x) => x.members.length > 1), agent = f.members[0], friend = g.faction(f.enemy).members[0], stranger = g.data.factions.find((x) => x !== f && x.name !== f.enemy).members[0];
  const plan = record(g, { faction: f.name, who: f.members[1], building: g.ground.buildings[0].id, kind: "step", loud: false, text: "a quiet plan" });
  g.S.min += 300;
  assert.ok(!knowsOf(g, friend, plan));
  g.S.masks[agent] = { nature: "false", heart: f.enemy };
  assert.ok(knowsOf(g, friend, plan) && !knowsOf(g, stranger, plan));
});

test("a promise that is not meant is sold, and an old save gets its liars without a word changed", async () => {
  const g = honest(), who = g.data.factions[0].members[0];
  g.S.masks[who].nature = "false"; g.S.coming = null;
  g.S.deals.push({ with: who, what: "say nothing of the map", min: g.S.min, meant: false });
  assert.match(briefing(g, meet(g, who), g.weather(), null), /does not mean to keep their own side/);
  g.S.people[who].post = null; g.arrive({ at: g.S.node.at ?? g.ground.settle(g.ground.world.sketch.start.at) }, 0);
  advance(g, 9 * 60); g.S.coming = null;
  assert.ok(g.S.events.some((e) => e.kind === "sold" && e.who === who));
  const old = structuredClone(g.toSave()), story = JSON.stringify([old.S.story, old.S.journal]); delete old.S.masks; delete old.S.lies; delete old.S.known.hearts;
  const again = new Game(content, SEED, old);
  assert.ok(Object.keys(again.S.masks).length === g.data.people.length);
  assert.equal(JSON.stringify([again.S.story, again.S.journal]), story);
});

test("nobody false gives themselves away unasked", () => {
  const g = honest(), f = g.data.factions.find((x) => x.members.length > 1), agent = f.members[0], heart = f.enemy, short = heart.replace(/^the /, "");
  g.S.masks[agent] = { nature: "false", heart }; g.S.known.factions.push(heart); g.S.coming = null; g.S.pending = [];
  const s = meet(g, agent), wrong = (telling, changes = []) => finish(g, s, { needs: [], can: "yes", telling, changes }).wrong.join();
  assert.match(wrong(`"If you must know, I serve the ${short}," she says.`), /gave away whom they serve/);
  assert.equal(wrong(`"I never worked for the ${short} in my life," she says.`), "");
  assert.equal(wrong(`"The ${short} are a plague on this place," she says.`), "");
});

test("a secret is only ever seen by somebody who was there", () => {
  const g = honest(), f = g.data.factions.find((x) => x.members.length > 1), agent = f.members[0];
  g.S.masks[agent] = { nature: "false", heart: f.enemy }; let met = 0;
  for (let day = 2; day < 40; day++) for (const hour of [20, 22]) {
    g.S.min = day * 1440 + hour * 60 - 1; g.S.coming = null; for (const p of g.data.people) g.S.people[p.name].post = null;
    const n = g.S.events.length; g.S.min++; serve(g, g.S.min / 120);
    for (const e of g.S.events.slice(n).filter((x) => x.kind === "meeting" && x.witness)) { met++; const w = whereIs(g, e.witness), at = w.at ?? g.ground.door(g.ground.building(w.room)), door = g.ground.door(g.ground.building(e.building)); assert.ok(Math.hypot(at[0] - door[0], at[1] - door[1]) < 95, `${e.witness} was elsewhere`); }
  }
  assert.ok(met > 0);
  // Nor does the agent let it slip as if it were ordinary business.
  g.S.known.people.push(agent); g.S.min = 45 * 1440 + 600;
  const s = meet(g, agent);
  assert.ok(!Object.values(s.ids).some((t) => t.cls === "news" && g.S.events[t.event - 1].secret));
  // A bargain is never sold in front of the player.
  const who = g.data.factions[0].members[0], hall = { room: g.ground.hall(g.ground.building(g.S.people[who].work)).id };
  g.S.deals.push({ with: who, what: "x", min: 0, meant: false }); g.S.people[who].post = null; g.arrive(hall, 0); g.S.people[who].post = { node: { at: g.ground.settle(g.ground.world.sketch.start.at) }, until: g.S.min + 30 };
  serve(g, 1);
  assert.ok(!g.S.events.some((e) => e.kind === "sold"));
});

test("one lie is told once, blames nobody who was wronged, and a visitor left behind lets others come", () => {
  const g = honest(), f = g.data.factions.find((x) => x.members.length > 1), [doer, liar] = f.members, victim = g.faction(f.enemy).members[0];
  g.S.masks[liar].nature = "false";
  const e = record(g, { faction: f.name, who: doer, about: victim, building: g.ground.buildings[0].id, kind: "brawl", loud: true, text: `${doer} and ${victim} came to blows over ${f.name} and ${f.enemy}` });
  const text = lieAbout(g, liar, e);
  assert.ok(text.includes(victim) && text.includes(f.enemy) && !text.includes(doer) && !text.includes(f.name), text);
  g.believe({ by: liar, event: e.n, text }); g.believe({ by: liar, event: e.n, text });
  assert.equal(g.S.lies.length, 1);
  g.S.coming = { stage: 1, who: doer, faction: f.name, isQuiet: false, ask: { kind: "survey", text: "x" }, from: null };
  g.S.people[doer].post = { node: { at: g.ground.settle(g.ground.door(g.ground.buildings[3])) }, until: g.S.min + 999 };
  g.S.quiet = 0; sendSomebody(g);
  assert.equal(g.S.coming, null);
  const old = structuredClone(g.toSave()); old.S.coming = { stage: 1, who: doer, faction: f.name, ask: { kind: "letter", to: victim, says: "x", text: "x" }, from: null };
  assert.equal(new Game(content, SEED, old).S.coming.isQuiet, true);
});

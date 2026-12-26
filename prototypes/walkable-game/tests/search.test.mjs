// Containers, locks and searching by hand: node --test tests/search.test.mjs     No model calls.
import assert from "node:assert/strict";
import test from "node:test";
import { applyAll } from "../src/changes.mjs";
import { Game, Refusal } from "../src/game.mjs";
import { holdingFaults } from "../src/holding.mjs";
import { knowsOf } from "../src/people.mjs";
import { briefing, memories, scene } from "../src/scene.mjs";
import { look, view } from "../src/view.mjs";
import { region } from "./boxes.mjs";
import { content, faults } from "./check.mjs";

const SEED = 10001, idOf = (s, t) => Object.keys(s.ids).find((i) => t(s.ids[i])), copy = (x) => JSON.parse(JSON.stringify(x));
const fresh = () => new Game(content, SEED);
const all = (g) => g.ground.buildings.flatMap((b) => g.holding.of(b).pieces);
/** Everybody is sent off, so that nobody sees. */
const alone = (g) => { for (const p of g.data.people) g.S.people[p.name].post = { node: { at: g.ground.door(g.ground.buildings[0]) }, until: 1e9 }; g.S.coming = null; };
const into = (g, piece) => g.arrive({ room: piece.room }, 0);
const put = (g, name) => { g.S.people[name].post = { node: { ...g.S.node }, until: 1e9 }; };
const boxOn = (g, id) => look(g).room.furniture.find((f) => f.piece === id).box;

test("a shut chest tells the page nothing of what is in it, and an open one tells it all", async () => {
  const g = fresh(), p = all(g).find((x) => x.rule && !x.key && x.things.length > 1); alone(g); into(g, p);
  assert.equal(boxOn(g, p.id).state, "shut"); assert.equal(boxOn(g, p.id).things, undefined);
  const told = briefing(g, scene(g), g.weather(), null); assert.match(told, /you do not know what is in it/); for (const t of p.things) if (!scene(g).loose.some((i) => scene(g).ids[i].kind === t)) assert.ok(!told.includes(t), `the game master was told of ${t}`);
  await g.open(p.id);
  assert.deepEqual(boxOn(g, p.id).things.map((t) => t.kind), p.things);
  assert.deepEqual(faults(g), []);
});

test("things come out and go back, and nothing is lost or doubled, even over a save", async () => {
  const g = fresh(), p = all(g).find((x) => x.rule && !x.key && x.things.length > 1); alone(g); into(g, p); await g.open(p.id);
  const carried = [...g.S.carried], [first] = p.things;
  await g.takeOut(p.id, first);
  assert.deepEqual(g.S.carried, [...carried, first]); assert.ok(!boxOn(g, p.id).things.some((t) => t.kind === first));
  await assert.rejects(g.takeOut(p.id, first), Refusal);
  assert.equal(g.S.boxes[p.id].things.includes(first), false);
  await g.putIn(p.id, first);
  assert.deepEqual(g.S.carried, carried); assert.equal(boxOn(g, p.id).things.find((t) => t.kind === first).isTheirs, true, "putting it back does not make it the player's");
  await g.putIn(p.id, carried[0]);
  assert.equal(boxOn(g, p.id).things.find((t) => t.kind === carried[0]).isTheirs, false, "what the player put in is still theirs");
  const again = new Game(content, 0, copy(g.toSave()));
  assert.deepEqual(copy(look(again).room), copy(look(g).room));
  await g.undo(); assert.deepEqual(g.S.carried, carried);
});

test("a locked chest stays shut until its key is found, and the key can be found by hand", async () => {
  const g = fresh(), p = all(g).find((x) => x.key && g.ground.rooms(g.ground.building(x.id)).some((r) => g.holding.hiddenIn(r.id).some((h) => h.kind === x.key))); alone(g); into(g, p);
  await assert.rejects(g.open(p.id), /locked/); assert.equal(boxOn(g, p.id).state, "locked");
  const spot = g.ground.rooms(g.ground.building(p.id)).flatMap((r) => g.holding.hiddenIn(r.id)).find((h) => h.kind === p.key), piece = g.holding.inRoom(spot.room).find((x) => spot.how.endsWith(` the ${x.kind}`));
  g.arrive({ room: spot.room }, 0);
  for (let n = 0; n < 3 && !g.S.loose[g.S.key].includes(p.key); n++) await g.search(piece.id);
  assert.ok(g.S.loose[g.S.key].includes(p.key));
  await g.take(p.key); into(g, p); assert.equal(boxOn(g, p.id).hasKey, true);
  await g.open(p.id); assert.equal(boxOn(g, p.id).state, "open");
});

test("three looks miss nothing, each costs its time, and a fourth is refused", async () => {
  for (let seed = 1; seed <= 3; seed++) {
    const g = new Game(content, seed); alone(g);
    for (const b of g.ground.buildings.slice(0, 12)) for (const r of g.ground.rooms(b)) {
      g.arrive({ room: r.id }, 0); g.S.coming = null;
      const spots = new Set(Object.values(scene(g).ids).filter((t) => t.cls === "secret" && t.at).map((t) => t.at));
      for (const spot of spots) {
        for (const minutes of content.holding.looking) { const was = g.S.min; await g.search(spot); assert.ok(g.S.min - was >= minutes); }
        await assert.rejects(g.search(spot), /nothing more to find/);
      }
      assert.deepEqual(Object.values(scene(g).ids).filter((t) => t.cls === "secret"), [], `${r.id} still hides something`);
      assert.deepEqual(faults(g), []);
    }
  }
});

test("a search that finds nothing says so, takes no undo, and gives nothing away", async () => {
  const g = fresh(), room = g.ground.rooms(g.ground.buildings[0])[0]; alone(g); g.arrive({ room: room.id }, 0);
  const spots = Object.values(scene(g).ids).filter((t) => t.cls === "secret").map((t) => t.at), hard = Object.values(scene(g).ids).find((t) => t.cls === "secret" && t.hard > 1), empty = g.holding.inRoom(room.id).find((p) => !spots.includes(p.id));
  const past = g.past.length, turn = g.S.turn; await g.search(empty.id);
  assert.equal(g.past.length, past); assert.equal(g.S.turn, turn); assert.equal(view(g).notice, `Nothing yet. A closer look at the ${empty.kind} would take 5 minutes.`);
  // The words are the same where there is something still to find.
  for (let seed = 1, seen = 0; seen < 2 && seed < 9; seed++) {
    const h = new Game(content, seed); alone(h);
    const spot = h.ground.buildings.flatMap((b) => h.ground.rooms(b)).map((r) => { h.arrive({ room: r.id }, 0); return Object.values(scene(h).ids).find((t) => t.cls === "secret" && t.hard === 3 && t.at && !t.at.endsWith("floor")); }).find(Boolean);
    if (!spot) continue;
    seen++; h.arrive({ room: spot.at.split("#")[0] }, 0); await h.search(spot.at);
    if (!h.S.story.at(-1)?.telling.startsWith("You search")) assert.match(view(h).notice, /^Nothing yet\. A closer look at the .* would take 5 minutes\.$/);
  }
  assert.ok(hard === undefined || hard.isFound !== undefined);
  await assert.rejects(g.search("building:9,9:9/g0#0"), Refusal); g.arrive({ at: g.ground.door(g.ground.buildings[0]) }, 0); await assert.rejects(g.search(empty.id), Refusal);
});

test("taking what is somebody's is only a deed if somebody sees it, and one theft is not three", async () => {
  const g = fresh(), home = g.data.people.find((p) => all(g).some((x) => x.id.startsWith(`${g.S.people[p.name].home}/`) && x.rule && !x.key && x.things.length > 1)).name;
  const p = all(g).find((x) => x.id.startsWith(`${g.S.people[home].home}/`) && x.rule && !x.key && x.things.length > 1), deeds = () => g.S.events.filter((e) => e.who === "you");
  alone(g); into(g, p); await g.open(p.id);
  assert.equal(boxOn(g, p.id).things[0].isTheirs, true);
  await g.takeOut(p.id, p.things[0]); assert.equal(deeds().length, 0); assert.equal(g.S.people[home].feel ?? 0, 0);
  g.undo(); put(g, home);
  await g.takeOut(p.id, p.things[0]); await g.takeOut(p.id, p.things[1]);
  assert.equal(deeds().length, 1); assert.match(deeds()[0].text, /^the surveyor took .* from the .* at the /); assert.equal(g.S.people[home].feel, -1);
  assert.equal(memories(g, home).filter((m) => /which is not the player's/.test(m)).length, 2);
  assert.deepEqual(faults(g), []);
});

test("whoever is in the room remembers that the player went through it", async () => {
  const g = fresh(), who = g.data.people[0].name, room = g.ground.hall(g.ground.building(g.S.people[who].home)).id; alone(g); g.arrive({ room }, 0); put(g, who);
  const [a, b] = g.holding.inRoom(room); await g.search(a.id); await g.search((b ?? a).id);
  assert.equal(memories(g, who).filter((m) => /went through the/.test(m)).length, 1);
});

test("the player's own thing stays theirs however often it goes in and out, even beside one just like it", async () => {
  const g = fresh(), p = all(g).find((x) => x.rule && !x.key && x.things.length && g.data.people.some((q) => x.id.startsWith(`${g.S.people[q.name].home}/`))); alone(g); into(g, p); await g.open(p.id);
  const own = g.S.carried[0], [kind] = p.things, of = (k) => boxOn(g, p.id).things.filter((t) => t.kind === k).map((t) => t.isTheirs).sort();
  for (let n = 0; n < 3; n++) { await g.putIn(p.id, own); assert.deepEqual(of(own), [false]); await g.takeOut(p.id, own, false); }
  g.S.carried.push(kind); await g.putIn(p.id, kind); assert.deepEqual(of(kind), [false, true]);
  await g.takeOut(p.id, kind, false); assert.deepEqual(of(kind), [true]); await assert.rejects(g.takeOut(p.id, kind, false), Refusal);
});

test("somebody who was not there does not know of a theft at once", async () => {
  const g = fresh(), b = g.ground.buildings.find((x) => g.data.people.filter((q) => [g.S.people[q.name].home, g.S.people[q.name].work].includes(x.id)).length && g.holding.of(x).pieces.some((q) => q.rule && !q.key && q.things.length)), p = g.holding.of(b).pieces.find((q) => q.rule && !q.key && q.things.length);
  const owner = g.data.people.find((q) => [g.S.people[q.name].home, g.S.people[q.name].work].includes(b.id)).name, other = g.data.people.find((q) => ![g.S.people[q.name].home, g.S.people[q.name].work].includes(b.id)).name;
  alone(g); into(g, p); put(g, other); await g.open(p.id); await g.takeOut(p.id, p.things[0]);
  const e = g.S.events.at(-1); assert.equal(e.who, "you"); assert.equal(knowsOf(g, owner, e), false); g.S.min += 500; assert.equal(knowsOf(g, owner, e), true);
});

test("no key can be had as a gift, and a search told by the game master is remembered too", async () => {
  const g = fresh(), p = all(g).find((x) => x.key), who = g.data.people[0].name; alone(g); into(g, p); put(g, who); let s = scene(g);
  assert.match(applyAll(g, s, [{ do: "receive", id: idOf(s, (t) => t.name === who), what: p.key }]).reason, /cannot be had/);
  const spot = g.ground.buildings.flatMap((b) => g.ground.rooms(b)).find((r) => { g.arrive({ room: r.id }, 0); return Object.values(scene(g).ids).some((t) => t.cls === "secret" && t.at); });
  g.arrive({ room: spot.id }, 0); put(g, who); s = scene(g); const id = idOf(s, (t) => t.cls === "secret" && t.at); s.ids[id].isFound = true;
  assert.equal(applyAll(g, s, [{ do: "reveal", id }], { isSpoken: true }).reason, undefined); assert.equal(memories(g, who).filter((m) => /went through the/.test(m)).length, 1);
});

test("the game master works by the same rules: it opens without knowing, code tells what is inside, and open ones can be used", async () => {
  const g = fresh(), p = all(g).find((x) => x.rule && !x.key && x.things.length); alone(g); into(g, p);
  let s = scene(g); const f = idOf(s, (t) => t.piece?.id === p.id);
  assert.match(applyAll(g, s, [{ do: "drop", id: "c1", to: f }]).reason, /opened first/);
  const told = await g.turn("I open it", async () => ({ answer: { needs: [], can: "yes", why: "", telling: "The lid lifts.", gist: "They opened it.", changes: [{ do: "open", id: f }] } }));
  assert.equal(told.telling, `The lid lifts. In the ${p.kind}: ${p.things.join(", ")}.`);
  const own = g.S.carried[1]; await g.turn("I shut it", async () => ({ answer: { needs: [], can: "yes", why: "", telling: "It shuts.", gist: "", changes: [{ do: "close", id: idOf(scene(g), (t) => t.piece?.id === p.id) }] } }));
  const both = await g.turn("I look in and shut it, putting something in", async () => { const now = scene(g), box = idOf(now, (t) => t.piece?.id === p.id); return { answer: { needs: [], can: "yes", why: "", telling: "You peep in.", gist: "", changes: [{ do: "open", id: box }, { do: "drop", id: idOf(now, (t) => t.kind === own), to: box }, { do: "close", id: box }] } }; });
  assert.equal(both.telling, `You peep in. In the ${p.kind}: ${p.things.join(", ")}.`, "what was seen is told, even if it is shut again, and without what was put in");
  await g.open(p.id); await g.takeOut(p.id, own); s = scene(g); const [id] = s.stored, one = structuredClone(g.S);
  assert.match(applyAll(g, s, [{ do: "take", id }, { do: "take", id }]).reason, /taken already/); g.S = one;
  assert.equal(applyAll(g, s, [{ do: "take", id }]).reason, undefined); s = scene(g);
  assert.match(applyAll(g, s, [{ do: "drop", id: "c1", to: "f99" }]).reason, /opens/);
  assert.equal(applyAll(g, s, [{ do: "drop", id: "c1", to: f }]).reason, undefined); assert.deepEqual(faults(g), []);
});

test("the lost thing can be put away in a chest and is still in one place", async () => {
  const g = fresh(); alone(g); const p = all(g).find((x) => x.rule && !x.key); g.S.thing.found = true; g.S.thing.holder = "you"; g.S.carried.push(g.thingName);
  into(g, p); await g.open(p.id); await g.putIn(p.id, g.thingName); assert.deepEqual(faults(g), []); assert.equal(g.S.thing.holder, null);
  await g.takeOut(p.id, g.thingName); assert.deepEqual(faults(g), []); assert.equal(g.S.thing.holder, "you");
});

test("a save from before there were containers still opens", () => {
  const g = fresh(), old = copy(g.toSave()); for (const k of ["boxes", "searched", "notice", "stole"]) delete old.S[k];
  const again = new Game(content, 0, old); assert.deepEqual(faults(again), []); assert.deepEqual(again.S.boxes, {});
});

test("keys are never lost, doubled or locked in, and a world's list is checked", () => {
  for (const seed of [1, 2, 3]) assert.deepEqual(region(seed).bad, []);
  const bad = structuredClone(content.holding); bad.holds[0].store = "attic"; bad.looking = [1]; bad.stores.chest = ["a thing nobody drew"];
  assert.match(holdingFaults(bad, () => false).join(), /no such store.*three lengths.*nobody drew has no shape/s);
});

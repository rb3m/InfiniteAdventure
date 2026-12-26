// Containers, locks and searching by hand: node --test tests/search.test.mjs     No model calls.
import assert from "node:assert/strict";
import test from "node:test";
import { applyAll } from "../src/changes.mjs";
import { Game, Refusal } from "../src/game.mjs";
import { holdingFaults } from "../src/holding.mjs";
import { finish } from "../src/master.mjs";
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
  assert.match(briefing(g, scene(g), g.weather(), null), new RegExp(`what is in f\\d+ \\(tell it only if they open it now\\): ${p.things[0]}`));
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

test("the game master works by the same rules: shut things stay secret, and open ones can be used", () => {
  const g = fresh(), p = all(g).find((x) => x.rule && !x.key && x.things.length); alone(g); into(g, p);
  let s = scene(g); const f = idOf(s, (t) => t.piece?.id === p.id), bare = p.things[0].replace(/^an? /, ""), answer = (telling, changes = []) => ({ needs: [], can: "yes", telling, changes });
  assert.match(finish(g, s, answer(`You peer at it and see ${bare}.`)).wrong.join(), /while it is shut/);
  assert.deepEqual(finish(g, s, answer(`You open it on ${bare}.`, [{ do: "open", id: f }])).wrong, []);
  assert.match(applyAll(g, s, [{ do: "drop", id: "c1", to: f }]).reason, /opened first/);
  assert.equal(applyAll(g, s, [{ do: "open", id: f }]).reason, undefined);
  s = scene(g); const [id] = s.stored;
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

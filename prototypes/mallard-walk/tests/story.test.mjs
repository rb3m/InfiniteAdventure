import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildLayout, fingerprint, KIND_NAMES, walkRoute } from "../src/layout.js";
import { describe, judge, PORTABLE, replay, surroundings } from "../src/story.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url)));
const vocab = read("vocab.json"), world = read("worlds/city/world.json"), mallard = read("worlds/mallard/world.json");
const fresh = (w = world) => Object.assign(buildLayout(w), { words: vocab.settings[w.setting] });
const gate = fresh().doors[0];
const atGate = { x: gate.x - 1.2, z: gate.z, yaw: -Math.PI / 2 };
const farAway = { x: fresh().spawn.x, z: fresh().spawn.z, yaw: 0 };
const ids = (layout, viewer, type) => surroundings(layout, viewer).found.filter((f) => f.type === type).map((f) => f.id);

test("a shut gate stops feet and eyes, and opening it lets both through", () => {
  const layout = fresh(), inside = { x: gate.x + 5, y: gate.y + 1, z: gate.z }, eye = { ...atGate, y: gate.y + 1.2 };
  assert.equal(walkRoute(layout), null);
  assert.ok(!layout.canSee(eye, inside));
  assert.deepEqual(judge(layout, atGate, [{ op: "open", id: gate.id }], 19), { kept: [{ op: "open", id: gate.id }], rejected: [] });
  assert.ok(walkRoute(layout));
  assert.ok(layout.canSee(eye, inside));
});

test("the gate can be seen while shut, from both sides", () => {
  const layout = fresh();
  assert.ok(ids(layout, atGate, "door").includes(gate.id));
  assert.ok(ids(layout, { x: gate.x + 2.2, z: gate.z, yaw: Math.PI / 2 }, "door").includes(gate.id));
  assert.match(describe(layout, atGate), new RegExp(`${gate.id} .*SHUT`));
});

test("changes the world does not allow are refused, with a reason", () => {
  const cases = [
    [farAway, { op: "open", id: gate.id }, /not in sight/],
    [{ x: gate.x - 4.5, z: gate.z, yaw: -Math.PI / 2 }, { op: "open", id: gate.id }, /out of reach/],
    [atGate, { op: "close", id: gate.id }, /already shut/],
    [atGate, { op: "open", id: "gate_99" }, /not in sight/],
    [atGate, { op: "explode", id: gate.id }, /not a kind of change/],
    [atGate, { op: "constructor" }, /not a kind of change/],
    [atGate, { op: "add", kind: "steam_main" }, /cannot be added/],
    [atGate, { op: "move", id: "Barnaby Clout", to: "away" }, /not in sight/],
    [atGate, null, /not a kind of change/],
  ];
  for (const [viewer, change, reason] of cases) {
    const layout = fresh(), before = fingerprint(layout), { kept, rejected } = judge(layout, viewer, [change], 19);
    assert.deepEqual(kept, []);
    assert.match(rejected[0], reason);
    assert.equal(fingerprint(layout), before);
  }
  assert.deepEqual(judge(fresh(), atGate, "nonsense", 19), { kept: [], rejected: [] });
});

test("a door does not shut on whoever is standing in it", () => {
  const layout = fresh(), viewer = { x: gate.x + 0.4, z: gate.z, yaw: Math.PI / 2 };
  layout.setDoor(layout.doors[0], false);
  assert.match(judge(layout, viewer, [{ op: "close", id: gate.id }], 19).rejected[0], /standing in/);
});

test("fixtures cannot be carried off, but portable things can", () => {
  const layout = fresh(), near = surroundings(layout, atGate).found.filter((f) => f.type === "prop" && f.distance < 4);
  const fixed = near.find((f) => !PORTABLE.includes(f.thing.kind)), loose = near.find((f) => PORTABLE.includes(f.thing.kind));
  const { kept, rejected } = judge(layout, atGate, [{ op: "remove", id: fixed.id }, { op: "remove", id: loose.id }], 19);
  assert.match(rejected[0], /cannot be carried/);
  assert.deepEqual(kept, [{ op: "remove", id: loose.id }]);
  assert.ok(!layout.props.some((p) => p.id === loose.id));
});

test("replaying the kept changes rebuilds exactly the scene the turn left", () => {
  const layout = fresh(), lamp = surroundings(layout, atGate).found.find((f) => f.thing.kind === "lamp" && f.distance < 4);
  const { kept, rejected } = judge(layout, atGate, [
    { op: "open", id: gate.id }, { op: "douse", id: lamp.id },
    { op: "add", kind: "crate", material: "timber", note: "The specimen box, ticking." },
  ], 19);
  assert.deepEqual(rejected, []);
  const again = replay(fresh(), JSON.parse(JSON.stringify(kept)));
  const state = (l) => JSON.stringify([l.props, l.people, l.doors, l.colliders]);
  assert.equal(state(again), state(layout));
  assert.notEqual(fingerprint(again), fingerprint(fresh()));
  assert.ok(walkRoute(again), "something dropped by the player must not seal the route");
  assert.match(describe(again, atGate), /UNLIT/);
});

test("people go only where there is a way, and a shut door holds them", () => {
  const layout = fresh(), walkway = layout.places[3], watchman = layout.people.find((p) => p.place === walkway.id);
  const viewer = { x: watchman.x - 1, z: watchman.z, yaw: -Math.PI / 2 };
  const { kept, rejected } = judge(layout, viewer, [
    { op: "move", id: watchman.name, to: layout.places[0].id }, { op: "move", id: watchman.name, to: layout.places[4].id },
  ], 19);
  assert.match(rejected[0], /cannot get to/);
  assert.equal(kept.length, 1);
  const moved = layout.people.find((p) => p.name === watchman.name);
  assert.equal(moved.place, layout.places[4].id);
  const next = judge(layout, { ...atGate, yaw: 0 }, [{ op: "move", id: watchman.name, to: layout.places[5].id }], 20);
  assert.match(next.rejected[0], /is shut in front of/);
});

test("the tavern door works by the same rules", () => {
  const layout = fresh(mallard), [door] = layout.doors, viewer = { x: door.x, z: door.z - 1.5, yaw: Math.PI };
  assert.ok(walkRoute(layout));
  assert.equal(judge(layout, viewer, [{ op: "close", id: door.id }], 11).kept.length, 1);
  assert.equal(walkRoute(layout), null);
});

test("everything portable is something the world can make", () => {
  assert.deepEqual(PORTABLE.filter((kind) => !KIND_NAMES.includes(kind)), []);
});

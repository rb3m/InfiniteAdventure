import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildLayout, fingerprint, KIND_NAMES, walkRoute } from "../src/layout.js";

const read = (name) => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url)));
const vocab = read("vocab.json");
// These are about the ground, not the story, so every door stands open.
const opened = (world) => ({ ...world, edges: world.edges.map((e) => ({ ...e, shut: false })) });
const worlds = { mallard: opened(read("worlds/mallard/world.json")), city: opened(read("worlds/city/world.json")) };
const layouts = Object.fromEntries(Object.entries(worlds).map(([name, world]) => [name, buildLayout(world)]));
const BULKY = { country: ["cart", "sty", "crate", "table"], city: ["cart", "kiosk", "crate", "bench"] };

for (const [name, world] of Object.entries(worlds)) {
  const layout = layouts[name], ids = world.places.map((p) => p.id);

  test(`${name}: the whole route can be walked, through every place in order`, () => {
    const path = walkRoute(layout);
    assert.ok(path, "no way through");
    assert.deepEqual([...new Set(path.map((p) => layout.placeAt(p.x, p.z).id))], ids);
  });

  test(`${name}: a separate process builds the same world`, () => {
    const url = (file) => JSON.stringify(new URL(`../${file}`, import.meta.url).href);
    const script = `import { buildLayout, fingerprint } from ${url("src/layout.js")};
      import { readFileSync } from "node:fs";
      console.log(fingerprint(buildLayout(JSON.parse(readFileSync(new URL(${url(`worlds/${name}/world.json`)}))))));`;
    const other = execFileSync(process.execPath, ["--input-type=module", "-e", script], { encoding: "utf8" }).trim();
    assert.equal(other, fingerprint(layout));
  });

  test(`${name}: other seeds build other worlds that can still be walked`, () => {
    for (const seed of [1, 7, 42, 1993]) {
      const other = buildLayout({ ...structuredClone(world), seed });
      assert.notEqual(fingerprint(other), fingerprint(layout));
      assert.ok(walkRoute(other), `seed ${seed} is shut`);
    }
  });

  test(`${name}: redressing one place leaves the others exactly as they were`, () => {
    const changed = structuredClone(world);
    changed.places[1].props = [{ kind: "cart", count: 1, zone: "centre", material: "timber", note: "" }];
    const others = (l) => l.props.filter((p) => p.place !== ids[1] && p.kind !== "icicles").map((p) => [p.kind, p.x, p.y, p.z]);
    assert.deepEqual(others(buildLayout(changed)), others(layout));
  });

  test(`${name}: a set dresser trying to block the way through cannot`, () => {
    const hostile = structuredClone(world);
    for (const place of hostile.places) {
      place.props = BULKY[world.setting].map((kind) => (
        { kind, count: 12, zone: kind === "crate" ? "entrance" : "centre", material: "timber", note: "" }));
    }
    assert.ok(walkRoute(buildLayout(hostile)), "props shut the route");
  });

  test(`${name}: solid things do not stand inside each other`, () => {
    const bad = [], c = layout.colliders;
    for (let i = layout.walls.length; i < c.length; i++) for (let j = i + 1; j < c.length; j++) {
      const a = c[i], b = c[j];
      if (a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0) bad.push([a, b]);
    }
    assert.deepEqual(bad, []);
  });

  test(`${name}: everything asked for was placed, and everyone present is somewhere they can be reached`, () => {
    assert.deepEqual(layout.dropped, []);
    assert.equal(layout.people.length, world.places.flatMap((p) => p.people).length);
  });
}

test("the Mallard is still the world it was before the city", () => {
  assert.equal(fingerprint(layouts.mallard), "f12c0f22");
});

test("the layout knows every kind agy may ask for", () => {
  const asked = new Set(Object.values(vocab.settings).flatMap((s) => s.kinds));
  assert.deepEqual([...asked].filter((kind) => !KIND_NAMES.includes(kind)), []);
});

test("mallard: sight goes through the open door and not through walls or the culvert's brickwork", () => {
  const { canSee, groundAt } = layouts.mallard, eye = (x, z) => ({ x, y: groundAt(x, z) + 1.65, z });
  assert.ok(canSee(eye(0, 3), eye(0, 12)), "out of the door");
  assert.ok(!canSee(eye(-3, 3), eye(-3, 12)), "through the tavern wall");
  assert.ok(canSee(eye(20, 24), eye(65, 24)), "down the culvert");
  assert.ok(!canSee(eye(20, 24), { x: 40, y: 0.5, z: 27.5 }), "into the brickwork");
});

test("mallard: walking in any direction from the taproom never goes through a wall", () => {
  const { places, spawn, canStep } = layouts.mallard, { rect } = places[0], door = places[0].exits[0];
  for (let i = 0; i < 360; i++) {
    let { x, z } = spawn;
    const dx = Math.cos((i * Math.PI) / 180) * 0.04, dz = Math.sin((i * Math.PI) / 180) * 0.04;
    for (let step = 0; step < 400 && canStep(x, z, x + dx, z + dz); step++) { x += dx; z += dz; }
    const left = x < rect.x0 || x > rect.x1 || z < rect.z0 || z > rect.z1;
    assert.ok(!left || Math.abs(door.x - spawn.x - (dx / dz) * (door.z - spawn.z)) < 0.7, `left at ${i} degrees`);
  }
});

test("city: the route climbs to the streets and back down, with no step too high", () => {
  const { groundAt } = layouts.city, heights = walkRoute(layouts.city).map((p) => groundAt(p.x, p.z));
  assert.ok(heights[0] < -3 && Math.max(...heights) === 0 && heights.at(-1) < -3);
  assert.ok(Math.max(...heights.slice(1).map((h, i) => Math.abs(h - heights[i]))) < 0.4);
});

test("city: you cannot see from the lane down into the flue", () => {
  const { canSee, places } = layouts.city, eye = (p) => ({ x: (p.rect.x0 + p.rect.x1) / 2, y: p.floor + 1.5, z: (p.rect.z0 + p.rect.z1) / 2 });
  assert.ok(!canSee(eye(places[1]), eye(places[5])));
  assert.ok(canSee(eye(places[4]), { ...eye(places[5]), y: places[5].floor + 1 }), "through the open hatch");
});

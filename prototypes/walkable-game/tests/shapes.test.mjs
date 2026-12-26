// node --test tests/shapes.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as T from "../../mallard-walk/vendor/three.module.js";
import { entryFor, shaper } from "../eye/shapes.js";
import { lookFaults, prompt } from "../shapes/write.mjs";
import { content } from "./check.mjs";

const { build, faults } = shaper(T), read = (f) => JSON.parse(readFileSync(new URL(`../shapes/${f}`, import.meta.url))), iron = (...parts) => ({ stuff: "iron", colour: "#777777", parts });
const triangles = (r) => build(r).placed.reduce((n, p) => n + (p.geometry.index ? p.geometry.index.count : p.geometry.attributes.position.count) / 3, 0);

test("every chosen recipe passes the checks, rests on the ground and is light", () => {
  for (const { thing, recipe } of read("chosen.json").things) {
    assert.deepEqual(faults(recipe), [], thing);
    const lowest = Math.min(...build(recipe).placed.map((p) => { p.geometry.computeBoundingBox(); return p.geometry.boundingBox.min.y; }));
    assert.ok(Math.abs(lowest) < 1e-6 && triangles(recipe) < 4500, thing);
  }
});

const BAD = {
  "no parts": [{}, /no parts/], "an unknown way of making": [iron({ op: "melted" }), /op must be/], "an unknown stuff": [{ stuff: "cheese", colour: "#777777", parts: [{ op: "lump", size: [3, 3, 3] }] }, /stuff must be/],
  "an outline that crosses itself": [iron({ op: "plate", outline: [[0, 0], [4, 4], [4, 0], [0, 4]] }), /crosses itself/], "a hole outside": [iron({ op: "plate", outline: [[0, 0], [4, 0], [4, 4], [0, 4]], holes: [[9, 9, 1]] }), /not inside/],
  "a part that floats": [iron({ op: "rod", path: [[0, 0, 0], [3, 0, 0]] }, { op: "lump", size: [2, 2, 2], at: [30, 0, 0] }), /floats apart/], "something far too big": [iron({ op: "lump", size: [300, 20, 20] }), /between 1 and 45/],
  "a colour that is none": [{ stuff: "iron", colour: "red", parts: [{ op: "lump", size: [3, 3, 3] }] }, /colour/], "nonsense for a path": [iron({ op: "rod", path: "along" }), /path needs/], "something from everything's own nature": [iron({ op: "constructor" }), /op must be/],
};
test("bad recipes are refused in words, never by a crash", () => { for (const [name, [recipe, words]] of Object.entries(BAD)) assert.match(faults(recipe).join("; "), words, name); assert.ok(faults(null).length && faults({ parts: [null] }).length); });

test("the same recipe always gives the same shape, and a dish sinks in the middle", () => {
  const lump = iron({ op: "lump", size: [6, 4, 5], cuts: 9 }), points = (r) => [...build(r, 3).placed[0].geometry.attributes.position.array];
  assert.deepEqual(points(lump), points(lump));
  const at = build(iron({ op: "plate", round: 3, thick: 0.4, dish: 1 })).placed[0].geometry.attributes.position; let middle = Infinity, edge = Infinity;
  for (let i = 0; i < at.count; i++) { const r = Math.hypot(at.getX(i), at.getZ(i)) * 100; if (r < 0.6) middle = Math.min(middle, at.getY(i)); if (r > 2.7) edge = Math.min(edge, at.getY(i)); }
  assert.ok(edge - middle > 0.007);
});

test("the shape tools and the prompt know none of the ten things by name", () => {
  const words = read("things.json").flatMap((t) => t.split(" ").slice(-1)), tools = readFileSync(new URL("../eye/shapes.js", import.meta.url), "utf8"), asked = prompt(["a thing"]);
  for (const w of words) assert.ok(!new RegExp(`\\b${w}\\b`, "i").test(tools.replace(/coal:|"coal"/g, "")) && !new RegExp(`"an? [a-z ]*\\b${w}\\b`).test(asked), w);
});

test("every small thing in the story has a shape and a description, whatever it is called", () => {
  const kinds = [...content.life.loose.indoors, ...content.life.loose.outdoors, ...content.life.player.carries, "a purse of county silver", "the brass parish marker", "a flint arrowhead", "the key of the pine door at the inn", "a sealed letter for somebody"];
  for (const kind of kinds) { const e = entryFor(content.things, kind); assert.ok(e?.recipe && e.look, kind); assert.deepEqual(faults(e.recipe), [], kind); }
  assert.equal(entryFor(content.things, "a heel of bread"), null);
  assert.equal(entryFor(undefined, "a heel of bread"), null, "a story without such data still plays");
});

test("a description may not invent an owner, a clue or a story", () => {
  for (const bad of ["It is cold and heavy, and the initials H.B. are scratched on the back of the handle.", "Somebody has cleaned it recently, and it smells of soap and lamp oil and old rope.", "Short."]) assert.notEqual(lookFaults(bad).length, 0, bad);
  for (const [kind, e] of Object.entries(content.things.things)) assert.deepEqual(lookFaults(e.look), [], kind);
});

test("a piece moved into place twice is put right", () => {
  const post = { op: "rod", path: [[4, 0, 0], [4, 8, 0]], thick: 0.3 }, plate = { op: "plate", round: 4.5, thick: 0.5 };
  const wide = (r) => build(iron(plate, r)).size[0];
  assert.ok(wide({ ...post, ring: { n: 4, radius: 4 } }) < 10);
  assert.ok(wide({ op: "lump", size: [1, 1, 1], at: [4, 0.4, 0], ring: { n: 6, radius: 4 } }) < 10);
});

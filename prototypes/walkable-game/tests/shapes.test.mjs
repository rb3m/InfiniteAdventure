// node --test tests/shapes.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as T from "../../mallard-walk/vendor/three.module.js";
import { shaper } from "../eye/shapes.js";
import { prompt } from "../shapes/write.mjs";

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

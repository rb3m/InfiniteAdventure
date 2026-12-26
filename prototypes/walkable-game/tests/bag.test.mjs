// node --test tests/bag.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import test from "node:test";
import { arrange, sortFaults, sortOf } from "../eye/bag.js";
import { entryFor } from "../eye/shapes.js";
import { content } from "./check.mjs";

const known = content.things, lookOf = (kind) => entryFor(known, kind)?.look;
const BAG = ["a sodden pine cone", "a sealed letter for Caleb Moss", "the key of the warped oak panel door at the inn", "a folded linen map", "a sodden pine cone", "a sealed letter for Nora Peat", "a heel of rye", "a sodden pine cone"];
const named = (options) => arrange(BAG, { known, lookOf, ...options }).flatMap((g) => g.things.map((t) => t.words));

test("things are grouped by what they are, and anything unknown is an odd or an end", () => {
  const want = { "the key of the ledger desk at the mill": "Keys", "a sealed letter for Huck Briar": "Letters and papers", "a purse of county silver": "Money and valuables", "a tin tallow lantern": "Light and fire", "a horn-handled pocketknife": "Tools", "a withered apple": "Food and herbs", "two loaves of nothing much": "Odds and ends", "a rusted iron hinge": "Odds and ends", "a monkey": "Odds and ends" };
  for (const [kind, sort] of Object.entries(want)) assert.equal(sortOf(known, kind), sort, kind);
  assert.equal(sortOf(undefined, "a key"), "Odds and ends", "a world without sorts still plays");
});

test("alike things share a line, and nothing is lost or doubled in any order", () => {
  for (const by of ["sort", "name", "newest"]) {
    const things = arrange(BAG, { by, known, lookOf }).flatMap((g) => g.things);
    assert.deepEqual(things.flatMap((t) => Array(t.n).fill(t.kind)).sort(), [...BAG].sort(), by);
    assert.equal(things.find((t) => /pine cone/.test(t.kind)).n, 3);
  }
});

test("by name leaves the article out, and newest puts the last thing taken first", () => {
  assert.deepEqual(named({ by: "name" }), ["folded linen map", "heel of rye", "key of the warped oak panel door at the inn", "sealed letter for Caleb Moss", "sealed letter for Nora Peat", "sodden pine cone"]);
  assert.deepEqual(named({ by: "newest" }).slice(0, 3), ["sodden pine cone", "heel of rye", "sealed letter for Nora Peat"]);
});

test("the search looks in names and descriptions, for every word, and one or many", () => {
  assert.deepEqual(named({ seek: "letter" }), ["sealed letter for Caleb Moss", "sealed letter for Nora Peat"]);
  assert.deepEqual(named({ seek: " LETTERS nora " }), ["sealed letter for Nora Peat"]);
  assert.deepEqual(named({ seek: "keys" }), ["key of the warped oak panel door at the inn"]);
  assert.deepEqual(arrange(["a tin box"], { seek: "rattles", lookOf: () => "It rattles." }).flatMap((g) => g.things.map((t) => t.kind)), ["a tin box"]);
  assert.deepEqual(named({ seek: "(" }), [], "signs are only signs");
  assert.deepEqual(arrange([], { known }), []);
});

test("a world's bad list of sorts is refused in words", () => {
  assert.deepEqual([sortFaults(known), sortFaults({}), sortFaults(undefined)], [[], [], []]);
  assert.match(sortFaults({ sorts: [{ name: "Keys", words: "key(" }] })[0], /"Keys"/);
  assert.match(sortFaults({ sorts: [null] })[0], /sort 1 needs/); assert.match(sortFaults({ sorts: "keys" })[0], /must be a list/);
});

// Every house and piece of furniture of every kit is built without a browser: node --test tests/draw.test.mjs
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import test from "node:test";

// The page finds "three" by an import map, and node by this.
const THREE_AT = new URL("../../mallard-walk/vendor/three.module.js", import.meta.url).href, LIB = (n) => new URL(`../../mallard-walk/src/${n}`, import.meta.url).href;
registerHooks({ resolve: (name, context, next) => (name === "three" ? { url: THREE_AT, shortCircuit: true } : /^\/lib\//.test(name) ? { url: LIB(name.slice(5)), shortCircuit: true } : next(name, context)) });
const { Batch } = await import(LIB("build.js")), { house, FORM_NAMES, EXTRA_NAMES } = await import("../eye/houses.js"), { thing, isDrawn, ruleOf } = await import("../eye/things.js"), { kit, kitNames } = await import("../src/kits.mjs"), { random } = await import("../../walkable-tests/world/src/geometry.js");

console.warn = () => {}; // three.js says so whenever a shape has no index already
const SURFACES = new Set("mud peat cobble brick ashlar plaster timber thatch slate iron cloth grass copper soot rock pane daylight water-dark glow plastic lamp metal tile stucco out".split(" "));
/** Builds something and says what is wrong with it: a surface nobody has, or a point that is nowhere. */
function built(draw) {
  const used = new Map(), batch = new Batch((name) => name), add = batch.add.bind(batch);
  batch.add = (geometry, surface, o) => { assert.ok(SURFACES.has(surface), `there is no surface called ${surface}`); used.set(surface, (used.get(surface) ?? 0) + geometry.attributes.position.count); for (const v of [o?.x, o?.y, o?.z, o?.sx, o?.sy, o?.sz]) assert.ok(v === undefined || Number.isFinite(v), "a piece is nowhere"); assert.ok(geometry.attributes.position.array.every(Number.isFinite), "a piece has no shape"); return add(geometry, surface, o); };
  draw(batch); const n = [...used.values()].reduce((a, b) => a + b, 0); assert.ok(n > 0 && n < 60000, `${n} points`);
}

test("every building of every kit can be drawn, small and with an upper floor", () => {
  for (const name of kitNames()) {
    const k = kit(name);
    for (const b of Object.values(k.land.kinds).flatMap((x) => x.buildings)) {
      const s = k.look.buildings[b.kind]; assert.ok(!s.shape || FORM_NAMES.includes(s.shape), `${b.kind}: ${s.shape}`); for (const e of [s.extra ?? []].flat()) assert.ok(EXTRA_NAMES.includes(e), `${b.kind}: ${e}`);
      for (const upper of [true, false]) built((batch) => house(batch, { w: b.size[0], d: b.size[1], upper, front: { x: b.size[0] * 0.4, kind: k.land.doors.front[0] }, back: upper ? { x: 2, kind: k.land.doors.back[0] } : null }, s, random(b.kind)));
    }
  }
});

test("every piece of furniture has a drawing of its own, or next to every one", () => {
  for (const name of kitNames()) {
    const { land } = kit(name), all = new Set([...Object.values(land.furniture).flat(), ...land.cellar_rooms.flatMap((c) => c.furniture), ...Object.values(land.kinds).flatMap((x) => x.open.flatMap((o) => o.holds))]), plain = [...all].filter((f) => !isDrawn(f));
    for (const f of all) for (const [w, d] of [[1.6, 0.6], [0.5, 1.4]]) built((batch) => thing(batch, f, w, d, random(f)));
    assert.ok(plain.length <= all.size * 0.1, `${name}: ${plain.length} of ${all.size} are plain crates: ${plain.join(", ")}`);
  }
});

test("a word inside another word never decides what a thing looks like", () => {
  const same = (a, b) => assert.equal(ruleOf(a), ruleOf(b), `${a} is not drawn like ${b}`), apart = (a, b) => assert.notEqual(ruleOf(a), ruleOf(b), `${a} is drawn like ${b}`);
  same("scrubbed elm table", "table"); apart("scrubbed elm table", "rope bed"); same("scrubbed settle", "oak settle"); same("two iron beds", "rope bed"); same("carved oak bedstead", "rope bed");
  same("woven resting mat", "rush mat"); apart("woven basket", "brick bread oven"); same("woven basket", "willow basket"); same("pewter-topped counter", "coin counter"); same("pewter-laden sideboard", "oak dresser");
  same("heavy oak workbench", "table"); apart("heavy oak workbench", "long oak bench"); same("bright clock workbench", "table"); same("oak bale shelving", "plank shelving"); same("curtained rope bed", "cot");
  // Whatever any kit calls a table is one.
  for (const name of kitNames()) for (const f of Object.values(kit(name).land.furniture).flat()) if (/\b(table|desk)s?$/.test(f)) same(f, "table");
});

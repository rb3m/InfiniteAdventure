// Worlds where the sun never rises, under an open sky: node --test tests/night.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bareWorld, Creation, draftOf, finished, mixFrom, mixPrompt, worldPrompt } from "../src/creation.mjs";
import { Game } from "../src/game.mjs";
import { compose, kit, kitNames } from "../src/kits.mjs";
import { DAY } from "../src/people.mjs";
import { briefing, clock, isDark, scene } from "../src/scene.mjs";
import { toldIn } from "../src/tongues.mjs";
import { wideParts } from "../src/trek.mjs";
import { region, view } from "../src/view.mjs";
import { worldFaults } from "../serve.mjs";
import { faults, wander } from "./check.mjs";

const OPEN = kitNames().filter((k) => !kit(k).land.region.closed), CLOSED = kitNames().filter((k) => kit(k).land.region.closed), SUN = /\bsun(?!g)|\bsol\b/i;
const world = (name, seed, language = "en", isDarkToo = true) => { const made = { kit: name, mix: {}, also: [], ...(isDarkToo ? { isDark: true } : {}) }, d = draftOf({ begins: "town", language, you: { name: "Ana Paz" } }); return finished(made, d, bareWorld(made, d, seed), null, null, seed); };
const told = (g) => briefing(g, scene(g), g.weather(), null), at = (g, hour) => { g.S.min = 2 * DAY + hour * 60; return g; };

test("where the sun never rises it is dark at noon, and the clock goes on", () => {
  for (const language of ["en", "es"]) for (const name of OPEN) {
    const w = world(name, 11, language); assert.deepEqual(worldFaults(w), [], name); const g = new Game(JSON.parse(JSON.stringify(w)), 11); assert.deepEqual(faults(g), [], name); assert.equal(region(g).isDark, true);
    g.arrive({ at: g.ground.settle(g.ground.door(g.ground.buildings[0])) }, 0);
    for (const hour of [0, 6, 12, 18]) { at(g, hour); assert.ok(isDark(g)); const { sky, feel } = g.weather(); assert.doesNotMatch(`${sky} ${feel}`, SUN); assert.match(told(g), /The sun never rises/); const c = view(g).clock; assert.equal(c.dark, true); assert.equal(c.isLamplit, hour === 12 || hour === 18); assert.equal(c.part, clock(g.S.min).part); }
    g.arrive({ room: g.ground.hall(g.ground.buildings[0]).id }, 0); assert.match(told(at(g, 12)), /The lamps are lit in here/); assert.doesNotMatch(told(at(g, 1)), /The lamps are lit/);
  }
});

test("any other world is as it was, and a roof makes no difference to the setting", () => {
  for (const name of OPEN) { const g = new Game(world(name, 5, "en", false), 5); assert.equal(isDark(at(g, 12)), false); assert.equal(isDark(at(g, 23)), true); assert.doesNotMatch(told(g), /never rises/); assert.deepEqual(view(g).clock, clock(g.S.min)); assert.deepEqual(compose({ kit: name, isDark: false }), compose({ kit: name })); }
  for (const name of CLOSED) { assert.deepEqual(compose({ kit: name, isDark: true }), compose({ kit: name })); const g = new Game(world(name, 5), 5); assert.equal(isDark(at(g, 12)), false); assert.doesNotMatch(told(g), /never rises/); }
});

test("a dark world is told whole in Spanish, and so is the empty land beyond it", () => {
  for (const name of OPEN) {
    const left = new Set(), made = { kit: name, isDark: true }, parts = toldIn("es", compose(made), made, left); assert.deepEqual([...left], [], name);
    const w = world(name, 3, "es"); if (w.wide) { const far = wideParts(w); assert.equal(far.recipe.region.isDark, true); assert.doesNotMatch(JSON.stringify(far.life.weather), SUN); }
    assert.ok(parts.life.weather.length >= 4);
  }
});

test("the player may say so outright, or in their own words, and other places are dark as well", async () => {
  const run = async (asked, isSaid) => { const seen = [], maker = new Creation({ roll: () => 8, ask: async (text) => { seen.push(text); return { answer: /choose the parts/.test(text) ? { kit: "victorian", mix: {}, also: [], isDark: isSaid } : null, tokens: 1, seconds: 0 }; } }), drawn = await maker.draw(asked); return { maker, drawn, seen, is: maker.preview(drawn).isDark }; };
  const idea = "un mundo steampunk donde siempre es de noche";
  for (const [asked, isSaid, want] of [[{ idea }, true, true], [{ idea }, false, false], [{ idea, isDark: false }, true, false], [{ idea, isDark: true }, false, true], [{ archetypes: ["frontier"], isDark: true }, false, true], [{ archetypes: ["frontier"] }, true, false], [{ archetypes: ["station"], isDark: true }, false, false]]) {
    const { maker, drawn, seen, is } = await run(asked, isSaid); assert.equal(is, want, JSON.stringify(asked));
    if (asked.idea) assert.match(seen[0], /darkness is no reason to choose land under a roof/);
    const asking = worldPrompt(drawn.draft, drawn.bare); assert.equal(/ALWAYS NIGHT HERE/.test(asking), want);
    // Made again with a wish of the player's, it is still dark.
    assert.equal(maker.preview(await maker.draw({ ...asked, changes: ["fewer quarrels"] }, drawn)).isDark, want);
    const whole = await maker.finish(asked, drawn); for (const z of whole.passages ?? []) if (want && !kit(z.kit).land.region.closed) assert.equal((await maker.place(z, { ...whole, made: { ...whole.made, isPlain: true } })).recipe.region.isDark, true, z.kit);
  }
  assert.equal(draftOf({ isDark: "yes" }).isDark, null); assert.deepEqual(mixFrom({ kit: "victorian", isDark: "very" }).made, { kit: "victorian", mix: {}, also: [] }); assert.match(mixPrompt(draftOf({ idea, isDark: true })), /the player wants that, and they do/);
});

test("one can live in the dark as anywhere", async () => {
  for (const [name, language] of [["victorian", "es"], ["mesoamerica", "en"]]) { const { found } = await wander(6, 90, faults, "dark", world(name, 6, language)); assert.deepEqual(found, [], name); }
});

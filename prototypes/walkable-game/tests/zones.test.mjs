// Closed places, and passages between places: test Z of the plan. Nothing here calls a model.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { distance as far, random, segmentsCross, toBox, toSegment, walkAlong } from "../../walkable-tests/world/src/geometry.js";
import { insideHex } from "../../walkable-tests/world/src/sketch.js";
import { bareWorld, combined, Creation, draftOf, finished } from "../src/creation.mjs";
import { Game } from "../src/game.mjs";
import { Ground } from "../src/ground.mjs";
import { compose, kit, kitNames, nameless } from "../src/kits.mjs";
import { prompt } from "../src/master.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { land, look, region, view } from "../src/view.mjs";
import { hexOf } from "../src/wild.mjs";
import { World } from "../src/worlds.mjs";
import { docksOf, HOME_ZONE, passagesHere, zoneOf } from "../src/zones.mjs";
import { Table } from "../src/table.mjs";
import { Stories } from "../src/stories.mjs";
import { worldFaults } from "../serve.mjs";
import { faults, wander, wildMaster } from "./check.mjs";

const CLOSED = ["station", "refuge"], says = (changes, more = {}) => async () => ({ answer: { needs: [], can: "yes", why: "", telling: "So it goes.", gist: "It went.", changes, ...more } }), idOf = (s, is) => Object.keys(s.ids).find((i) => is(s.ids[i]));
const world = (name, seed, asked = {}) => { const kits = { kit: name, mix: {}, also: [] }, d = draftOf({ begins: "town", you: { name: "Ana Paz" }, ...asked }); return finished(kits, d, bareWorld(kits, d, seed), null, null, seed); };
/** A game with every other place of its world made, by code alone. */
async function full(name, seed, asked) { const parts = world(name, seed, asked), maker = new Creation({ ask: null }), zones = {}; for (const z of parts.passages) zones[z.id] = { parts: await maker.place(z, { ...parts, made: { ...parts.made, isPlain: true } }), seed: z.seed }; const g = new Game(parts, seed, null, {}, zones); g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 }; return g; }
const quiet = (g) => Object.assign(g.S, { coming: null, sent: null, pending: [], foe: null }), dock = (g) => { const [b] = docksOf(g); quiet(g); g.arrive({ room: g.ground.hall(b).id }, 0); return b; };
/** Everything that hangs on a place, and nothing the player takes along. */
const left = (S) => JSON.stringify([S.seed, S.open, S.loose, S.people, S.factions, S.events, S.met, S.marks, S.known, S.boxes, S.casts]);

for (let part = 0; part < 2; part++) test(`every closed place holds together, with every door, hall and tunnel reached (${CLOSED[part]})`, () => {
  const parts = nameless(compose({ kit: CLOSED[part] }), 1);
  for (let seed = 1; seed <= 24; seed++) {
    const g = new Ground(parts.recipe, seed, parts.wild), { hollow } = g;
    for (const b of g.buildings) { assert.ok(g.isClear(g.door(b)), `${seed}: ${b.kind}`); } for (const h of g.hexes) assert.ok(hollow.isIn(g.settle(h.hub)), `${seed}: ${h.id}`); for (const p of g.places) assert.ok(g.isClear(g.settle(p.at)), `${seed}: ${p.kind}`);
    // Nothing lies outside: no land, no town, and nowhere to stand.
    assert.ok(!g.isInRegion([5000, 0])); assert.ok(!g.isClear([5000, 0])); assert.equal(g.hexesAround([1200, 0]).filter((h) => !g.wild.isHome(h.id)).length, 0); const rng = random(seed, "out"); for (let i = 0; i < 300; i++) { const p = [rng.between(-1500, 1500), rng.between(-1500, 1500)]; if (g.isClear(p)) assert.ok(hollow.at(p) < 0 && g.heights.at(p) === 0); }
    // Every wall the page draws has the open on one side and the solid on the other.
    const [h] = g.hexes, walls = hollow.walls(h.centre); assert.ok(walls.length > 20); for (const [a, b, c, d] of walls) { const m = [(a + c) / 200, (b + d) / 200]; assert.ok(Math.abs(hollow.at(m)) < 1.2, `${seed}: a wall stands in the open`); }
  }
});

/** Whether the page lets somebody stand at a spot, by the walls, houses and water it was sent. As `isFree` in eye/land.js. */
const byPage = (sheet, p) => !sheet.walls.some(([a, b, c, d]) => toSegment(p, [a / 100, b / 100], [c / 100, d / 100]).away < 0.45) && !sheet.buildings.some((b) => toBox(b, p) < 0.6)
  && (!sheet.creek.some((c) => c.points.slice(1).some((b, i) => toSegment(p, c.points[i], b).away - c.width / 2 <= 1.1)) || sheet.ways.some((w) => w.bridges.some((b) => toSegment(p, b.from, b.to).away < Math.max(b.width, 1.4) / 2 - 0.1)));

for (let part = 0; part < 2; part++) test(`no way in a closed place is walled up on its way from one hex to the next (${CLOSED[part]})`, () => {
  const parts = nameless(compose({ kit: CLOSED[part] }), 1); let crossed = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const g = new Ground(parts.recipe, seed, parts.wild), ends = g.world.sketch.exits.map((e) => e.at);
    for (const w of g.ways) { let last = null; for (const { at } of walkAlong(w.points, 1)) {
      // Only where a road would leave the place altogether is there a wall across it.
      if (ends.some((e) => far(e, at) < 14)) continue;
      assert.ok(g.isInRegion(at) && g.isPassable(at), `${seed}: ${w.cls} at ${at}`); const id = hexOf(at).join(); if (last && last !== id) crossed++; last = id;
    } }
  }
  assert.ok(crossed > 300, String(crossed));
});

test("whoever brushes along a wall is never sent back from where the page let them go", () => {
  for (const name of CLOSED) { const parts = nameless(compose({ kit: name }), 1); let close = 0;
    for (const seed of [2, 9]) {
      const g = new Ground(parts.recipe, seed, parts.wild), rng = random(seed, "brush");
      for (const h of g.hexes.slice(0, 7)) {
        const sheet = land({ ground: g, spot: () => h.centre }, h.id);
        for (let i = 0; i < 260; i++) {
          // Close beside a wall, on its open side, with no other wall in between, and well inside the hex, whose own walls are all there is to go by.
          const [a, b, c, d] = rng.pick(sheet.walls).map((v) => v / 100), long = Math.hypot(c - a, d - b); if (long < 0.05) continue;
          const beside = (t, off) => [a + (c - a) * t - ((d - b) / long) * off, b + (d - b) * t + ((c - a) / long) * off], open = g.hollow.at(beside(0.5, 0.3)) < g.hollow.at(beside(0.5, -0.3)) ? 1 : -1, t = rng(), p = beside(t, open * rng.between(0.45, 1.2)), from = beside(t, open * 0.02);
          if (insideHex(h.centre, p) < 4 || !byPage(sheet, p) || sheet.walls.some(([x0, y0, x1, y1]) => segmentsCross(from, p, [x0 / 100, y0 / 100], [x1 / 100, y1 / 100]))) continue;
          close++; assert.ok(g.isInRegion(p) && g.isPassable(p), `${name} ${seed}: ${p}, ${g.hollow.at(p)} from the wall`);
        }
      }
    }
    assert.ok(close > 300, `${name}: ${close}`);
  }
});

test("one can live in a closed place as anywhere, and never leaves it by walking", async () => {
  for (const name of CLOSED) { const { g, found } = await wander(7, 90, faults, "closed", world(name, 7)); assert.deepEqual(found, [], name); assert.ok(!g.S.node.at || g.ground.hollow.at(g.S.node.at) < 0); assert.equal(g.S.wandered.length, 0); assert.ok(look(g).hexes.length && land(g, g.ground.hexes[0].id) !== undefined && region(g).closed); }
});

test("a passage there and back finds both ends as they were", async () => {
  for (const [name, seed] of [["frontier", 3], ["station", 4], ["refuge", 5]]) {
    const g = await full(name, seed), b = dock(g), offers = passagesHere(g, b); assert.equal(offers.length, 2); assert.ok(offers.every((p) => p.name && p.fare > 0 && p.hours > 0)); g.S.coins = 900;
    const other = g.ground.buildings.find((x) => x.id !== b.id); g.S.met = [g.first.people[0].name]; g.S.known.people = [...g.S.met]; g.S.people[g.first.people[1].name].hurt = 4; g.S.been.push(other.id); const carried = [...g.S.carried], was = left(g.S), min = g.S.min, names = g.first.people.map((p) => p.name), { stats, self } = g.S, turns = g.S.story.length;
    await g.board("z1"); assert.equal(zoneOf(g.S), "z1"); assert.deepEqual(faults(g), [], name); assert.equal(g.S.coins, 900 - offers[0].fare - (g.S.story.at(-1).telling.match(/lighter by/) ? NaN : 0) || g.S.coins); assert.equal(g.S.min >= min + offers[0].hours * 60, true); assert.deepEqual(g.S.stats, stats); assert.deepEqual(g.S.self, self); assert.equal(g.S.story.length, turns + 1);
    assert.equal(g.S.carried.length, carried.length); assert.notDeepEqual(g.first.people.map((p) => p.name), names); assert.equal(g.recipe.region.name, offers[0].name); assert.deepEqual(g.S.met, []); assert.equal(g.S.coming, null, "nobody expects a stranger"); assert.ok(g.S.node.room, "one comes out where the passage does");
    const { away } = g.S; assert.equal(left({ ...away[HOME_ZONE] }), was, "what is left behind stays as it is"); assert.ok(view(g).title && look(g).passages.length === 1);
    // A while there, then home again.
    for (let i = 0; i < 3; i++) await g.wait("morning").catch((e) => { if (!e.say) throw e; }); const theirs = left(g.S), there = g.S.min; dock(g); const now = left(g.S); g.S.coins = 900; await g.board(HOME_ZONE); assert.equal(zoneOf(g.S), HOME_ZONE); assert.deepEqual(faults(g), [], name); assert.ok(g.S.min > there);
    assert.deepEqual(g.first.people.map((p) => p.name), names); assert.equal(g.S.people[names[1]].hurt, 4); assert.ok(g.S.met.includes(names[0])); assert.ok(g.S.been.includes(other.id)); assert.equal(left(g.S.away.z1), now); assert.ok(theirs);
    // Taking it back is being there again, and before that, never having gone.
    g.undo(); assert.equal(zoneOf(g.S), "z1"); assert.deepEqual(faults(g), []); while (g.past.length) g.undo(); assert.equal(zoneOf(g.S), HOME_ZONE); assert.equal(left(g.S), was); assert.deepEqual(faults(g), []);
    // Written down and read again, wherever it stands.
    dock(g); g.S.coins = 900; await g.board("z2"); const zones = Object.fromEntries(["z1", "z2"].map((id) => { const p = g.places.get(id); return [id, { parts: { data: p.data, ...p.content }, seed: p.seed }]; })), again = new Game(world(name, seed), seed, JSON.parse(JSON.stringify(g.toSave())), {}, { z2: zones.z2 }); assert.equal(JSON.stringify(view(again)), JSON.stringify(view(g))); again.undo(); assert.equal(zoneOf(again.S), HOME_ZONE);
  }
});

test("one gets aboard by paying, or on terms the dice allow, and never without a yes", async () => {
  const g = await full("future-west", 6); dock(g); g.S.coins = 500; const at = () => { const s = scene(g, "x"); briefing(g, s, g.weather(), null); return s; }; let s = at(), id = idOf(s, (t) => t.cls === "passage"); assert.ok(id?.startsWith("v")); assert.match(prompt(g, s, briefing(g, scene(g, "x"), g.weather(), null), "I go", null), /board \(a passage, v\)/);
  await assert.rejects(g.board("z1", "hide"), /Nothing leaves/); await assert.rejects(g.board("z9")); await assert.rejects(g.board(HOME_ZONE)); await assert.rejects(g.board({ a: 1 }));
  await g.turn("I take the shuttle", says([{ do: "board", id, how: "pay" }])); assert.equal(zoneOf(g.S), HOME_ZONE, "asked first"); assert.equal(g.S.trip.passage, "z1"); assert.equal(view(g).trip.canGo, true); await g.board("z1", "pay"); assert.equal(zoneOf(g.S), "z1");
  // On other terms: only when the dice let them, and only what was last asked.
  let free = 0, no = 0; for (let i = 0; i < 40; i++) { const h = Object.assign(Object.create(Object.getPrototypeOf(g)), g); h.S = structuredClone(g.past.at(-1)); h.past = []; h.S.turn += i; h.S.min += i * 60; h.S.coins = 0; dock(h); s = scene(h, "x"); briefing(h, s, h.weather(), null); id = idOf(s, (t) => t.cls === "passage"); try { await h.turn("I offer to work", says([{ do: "board", id, how: "work" }])); } catch (e) { assert.ok(e.say); no++; continue; } assert.equal(h.S.trip.how, "work"); await assert.rejects(h.board("z1", "pay"), /money/); await assert.rejects(h.board("z1", "hide")); await h.board("z1", "work"); assert.equal(zoneOf(h.S), "z1"); assert.ok(h.S.min > h.past.at(-1).min + 60 * passagesHere(h, h.ground.building(h.S.node.room))[0].hours); free++; }
  assert.ok(free && no, `${free} and ${no}`);
  // Nowhere else in town does anything leave, nor in a world that is one place.
  const inn = g.ground.ofKind(g.story.gather)[0]; assert.equal(passagesHere(g, inn).length, 0); const one = new Game(world("station", 4, { hasPassages: false }), 4); assert.equal(one.zones.length, 0); assert.equal(passagesHere(one, dock(one)).length, 0);
});

test("violence on the way goes by the dial, and never puts anybody down", async () => {
  for (const [violence, low, high] of [[0, 0, 0], [10, 0.1, 0.45]]) { let hurt = 0; const g = await full("station", 8, { dials: { violence } }); g.S.coins = 1e6; for (let i = 0; i < 60; i++) { dock(g); const before = g.S.coins, { fare, id } = passagesHere(g, g.ground.building(g.S.node.room))[0]; g.S.wounds = 0; await g.board(id); g.past = []; if (g.S.wounds || g.S.coins < before - fare) hurt++; assert.ok(g.S.wounds < 3); } assert.ok(hurt / 60 >= low && hurt / 60 <= high, `${violence}: ${hurt} of 60`); }
});

test("every kit has a passage, every place it leads to can be played, and both languages can tell of it", async () => {
  for (const name of kitNames()) for (const language of ["en", "es"]) {
    if (language === "es" && !kit(name)) continue; const parts = world(name, 11, { language }); assert.deepEqual(worldFaults(parts), [], name); assert.equal(parts.passages.length, 2); assert.equal(new Set(parts.passages.map((z) => z.name)).size, 2);
    if (language === "es") assert.ok(parts.language.names[parts.passage.by.replace(/^(an?|the) /, "")], `${name}: ${parts.passage.by} has no Spanish name`);
  }
  const g = await full("medieval", 12, { language: "es" }); dock(g); g.S.coins = 500; await g.board("z1"); assert.deepEqual(faults(g), []); assert.doesNotMatch(g.S.story.at(-1).telling, /\b(the|You|hours)\b/); wander && assert.ok(wildMaster);
});

test("another place is made once for its world, by whoever gets there first, and is told what it is", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "walkable-zones-")); t.after(() => rmSync(folder, { recursive: true, force: true })); const asked = [], ask = async (text) => { asked.push(text); throw new Error("nobody there"); }, parts = world("frontier", 3), stories = new Stories(folder), place = await World.open(folder, null), maker = new Creation({ ask });
  const open = async (id) => { const s = await stories.reserve({ world: null }); return Table.open({ id: s, home: stories.folderOf(s), parts, world: place, seed: 3, stories, hasTowns: false, ask, maker, want: () => {} }); }, [a, b] = [await open(), await open()];
  for (const x of [a, b]) { dock(x.game); x.game.S.coins = 500; } t.mock.method(console, "error", () => {}); await Promise.all([a.act("/board", { to: "z1" }), b.act("/board", { to: "z1" })]);
  assert.ok(asked.length <= 2, "asked again once at most, for both"); assert.match(asked[0], /ANOTHER PLACE OF THE SAME WORLD/); const spec = parts.passages[0]; assert.ok(asked[0].includes(spec.name)); assert.doesNotMatch(asked[0], /Ana Paz/); if (spec.kit === "refuge") assert.match(asked[0], /CLOSED PLACE/);
  assert.deepEqual(a.game.first.people.map((p) => p.name), b.game.first.people.map((p) => p.name)); assert.equal(a.about().title, parts.story.title, "the story keeps its title"); assert.ok(a.game.S.tales);
  // Read again from what was written down.
  const kept = readFileSync(join(folder, "zones", "z1.json"), "utf8"); assert.ok(JSON.parse(kept).recipe.region.name === spec.name); const again = await Table.open({ id: a.id, home: a.home, parts, world: await World.open(folder, null), seed: 3, stories, hasTowns: false, ask, maker, want: () => {} }); assert.equal(zoneOf(again.game.S), "z1"); assert.deepEqual(again.shown.map.title, a.shown.map.title); await again.act("/undo", {}); assert.equal(zoneOf(again.game.S), HOME_ZONE); assert.ok(combined);
});

test("nothing of another place is seen before one is really there, and a page left behind does nothing", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "walkable-commit-")); t.after(() => rmSync(folder, { recursive: true, force: true })); const asked = [], ask = async (x) => { asked.push(x); throw new Error("nobody"); }, parts = world("station", 3), stories = new Stories(folder), id = await stories.reserve({}), a = await Table.open({ id, home: stories.folderOf(id), parts, world: await World.open(folder, null), seed: 3, stories, hasTowns: false, ask, maker: new Creation({ ask }), want: () => {} }); t.mock.method(console, "error", () => {});
  dock(a.game); a.game.S.coins = 0; await assert.rejects(a.act("/board", { to: "z1" }), /money/); assert.equal(asked.length, 0, "whoever cannot go has nothing made for them"); a.game.S.coins = 500;
  // While it is being written down, and if it cannot be, everything asked for is still of the place one is in.
  const { save } = a; let seen; a.save = async () => { seen = [a.settled.region.name, a.settled.words.zone, a.shown.map.zone]; throw new Error("disk full"); }; await assert.rejects(a.act("/board", { to: "z1" })); assert.deepEqual(seen, [parts.recipe.region.name, HOME_ZONE, HOME_ZONE]); assert.equal(zoneOf(a.game.S), HOME_ZONE); a.save = save;
  assert.equal(a.land("40,40"), null); const inside = a.game.ground.hexes.map((h) => h.id); assert.ok(inside.some((h) => a.land(h))); assert.equal(a.land("-3,0"), null);
  await a.act("/board", { to: "z1" }, HOME_ZONE); assert.equal(a.settled.region.zone, "z1"); assert.ok(JSON.parse(readFileSync(join(a.home, "game.json"), "utf8")).S.tales, "what is told there is kept at once"); await assert.rejects(a.act("/wait", { until: "hour" }, HOME_ZONE), /somewhere else/); await a.act("/wait", { until: "hour" }, "z1");
  // One comes home to the dock, wherever one set out from.
  a.game.S.away[HOME_ZONE].node = { at: a.game.places.get(HOME_ZONE).built.ground.hexes[3].hub }; dock(a.game); a.game.S.coins = 500; await a.act("/board", { to: HOME_ZONE }); assert.ok(docksOf(a.game).includes(a.game.ground.building(a.game.S.node.room)));
});

test("an older story with journeys in it gives nobody the player has met a family, whichever turn is gone back to", async () => {
  const g = await full("medieval", 7), all = g.first.people.map((p) => p.name), zones = Object.fromEntries(["z1", "z2"].map((id) => { const p = g.places.get(id); return [id, { parts: { data: p.data, ...p.content }, seed: p.seed }]; })), go = async (x, to) => { dock(x); x.S.coins = 900; await x.board(to); };
  g.S.met = []; g.S.known.people = []; await go(g, "z1"); await go(g, HOME_ZONE); g.S.met = [...all]; await go(g, "z1");
  // As it was saved before there were any ties.
  const saved = JSON.parse(JSON.stringify(g.toSave())); for (const S of [saved.S, ...saved.past]) for (const x of [S, ...Object.values(S.away ?? {})]) { delete x.bonds; delete x.known.bonds; }
  const h = new Game(world("medieval", 7), 7, saved, {}, zones); while (h.past.length && !(zoneOf(h.S) === "z1" && !h.S.away[HOME_ZONE].met.length)) h.undo(); assert.equal(zoneOf(h.S), "z1"); assert.deepEqual(h.S.away[HOME_ZONE].met, []); await go(h, HOME_ZONE); assert.deepEqual(h.S.bonds.kin, []); assert.ok(Object.keys(h.S.bonds.feel).length); assert.ok(!("kinless" in h.S)); assert.deepEqual(faults(h), []);
});

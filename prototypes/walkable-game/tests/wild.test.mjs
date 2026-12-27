// The land beyond the first region: node --test tests/wild.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import test from "node:test";
import { Game, Refusal } from "../src/game.mjs";
import { far, Ground } from "../src/ground.mjs";
import { prompt } from "../src/master.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { land, look, region, view } from "../src/view.mjs";
import { beside, hexOf, Wild, wildFaults } from "../src/wild.mjs";
import { centre } from "../../walkable-tests/world/src/sketch.js";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { content, faults, wildMaster } from "./check.mjs";

const at = (id) => centre(...id.split(",").map(Number)), away = (g) => { g.S.coming = null; g.S.pending = []; g.S.quiet = 0; };
/** The first few hexes along the first road out. */
const roadOut = (g) => [...g.ground.wild.near.ways.values()][0];
const says = (changes = []) => async () => ({ answer: { needs: [], can: "yes", why: "", telling: "So it goes.", gist: "It went.", changes } });
/** Goes to a hex somewhere, as if on foot. */
const put = (g, id) => { const h = g.ground.hex(id); g.arrive({ at: g.ground.settle(h.hub ?? h.centre) }, 5); away(g); return h; };

test("a point belongs to the hex whose middle is nearest", () => {
  const rng = random("hexes");
  for (let i = 0; i < 500; i++) { const p = [rng.between(-9000, 9000), rng.between(-9000, 9000)], id = hexOf(p).join(); for (const n of beside(id)) assert.ok(far(at(id), p) <= far(at(n), p) + 1e-6); assert.ok(!id.includes("-0")); }
});

test("a hex is the same whenever it is made, and whichever way one came", () => {
  const a = new Game(content, 22).ground.wild, b = new Game(content, 22).ground.wild, [start] = [roadOut({ ground: { wild: a } })[3]], ids = [start, ...beside(start)];
  const first = ids.map((id) => JSON.stringify(a.hex(id))); assert.deepEqual([...ids].reverse().map((id) => JSON.stringify(b.hex(id))).reverse(), first);
  a.hexes.map.clear(); a.plans.map.clear(); a.levels.map.clear(); a.flows.map.clear(); assert.deepEqual(ids.map((id) => JSON.stringify(a.hex(id))), first);
});

test("the first region is left as it was", () => {
  const g = new Game(content, 22).ground, sk = g.world.sketch;
  assert.equal(g.around([0, 0]).buildings, g.buildings); assert.equal(g.hexes.length, 19);
  for (const h of g.hexes) assert.equal(g.hexAt(h.centre), h);
  for (const e of sk.exits) assert.ok(Math.abs(g.heights.at(e.at) - g.heights.at([e.at[0] * 1.002, e.at[1] * 1.002])) < 1.5, "no step at the way out");
});

test("roads and creeks that leave the first region go on from the very same spot", () => {
  for (const seed of [1, 22, 10001]) {
    const g = new Game(content, seed).ground, w = g.wild, sk = g.world.sketch, end = sk.creek[0].points.at(-1);
    for (const [gate, way] of w.near.ways) { const leg = w.plan(gate.hex).paths.find((p) => p.ends[1] === "home"); assert.ok(leg, `${seed} ${gate.to}`); assert.ok(far(leg.points[0], gate.at) < 0.02); assert.equal(w.townName(way.at(-1)), gate.to); assert.equal(w.kind(way.at(-1)), "town"); }
    const out = w.plan(w.outlet.hex).creek.find((c) => c.id.endsWith(":home")); assert.ok(far(out.points[0], end) < 0.02 && Math.abs(out.points[0][2] - end[2]) < 0.02); for (const [i, p] of out.points.entries()) if (i) assert.ok(p[2] <= out.points[i - 1][2] + 0.02);
  }
});

test("somebody can walk out by the road, a pace at a time, past where the map used to end", async () => {
  const g = new Game(content, 22), { ground } = g, [gate, way] = [...ground.wild.near.ways][0], inner = ground.ways.find((w) => far(w.points.at(-1), gate.at) < 0.1), line = [...inner.points.slice(-4), ...ground.wild.plan(way[0]).paths.find((p) => p.ends[1] === "home").points.slice(1), ...ground.wild.plan(way[0]).paths.find((p) => p.ends[1] === way[1]).points.slice().reverse().slice(1), ...ground.wild.plan(way[1]).paths.find((p) => p.ends[1] === way[0]).points.slice(1)];
  g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 }; g.S.node = { at: ground.settle(line[0]) }; g.S.key = g.keyOf(g.S.node); let here = g.S.node.at, steps = [], walked = 0;
  for (const p of line) while (far(here, p) > 0.5) { const d = far(here, p), k = Math.min(1, 2.4 / d); here = [here[0] + (p[0] - here[0]) * k, here[1] + (p[1] - here[1]) * k]; steps.push(here); walked += Math.min(d, 2.4); }
  for (let i = 0; i < steps.length; i += 60) { await g.stride({ path: steps.slice(i, i + 60) }); if (!g.S.foe) away(g); }
  assert.ok(walked > 600 && g.S.wandered.length >= 2); assert.ok(far(g.S.node.at, line.at(-1)) < 1); assert.deepEqual(faults(g), []);
  // And back again by any of it, since every spot was real.
  await g.stride({ path: steps.slice(-60).reverse() }); assert.deepEqual(faults(g), []);
});

test("every kind of move works far from home, and the page is told no more than it was", async () => {
  for (const seed of [22, 10001]) {
    const g = new Game(content, seed), town = roadOut(g).at(-1), rng = random(seed, "far"); g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 };
    for (const id of [roadOut(g)[2], town]) {
      const h = put(g, id); if (id === town) assert.equal(h.kind, "town");
      for (let i = 0; i < 45; i++) {
        const s = scene(g), roll = rng(), p = g.spot();
        try { if (roll < 0.35) await g.turn("I try something", wildMaster(g, rng)); else if (roll < 0.7 && s.ways.length) await g.walk({ way: rng.pick(s.ways).id }); else if (roll < 0.8) await g.walk({ at: [p[0] + rng.between(-200, 200), p[1] + rng.between(-200, 200)] }); else if (roll < 0.9 && g.S.node.room) await g.search(`${g.S.node.room}#floor`); else await g.wait("hour"); } catch (e) { if (!(e instanceof Refusal)) throw e; }
        assert.deepEqual(faults(g), []); if (g.ground.wild.outBy(g.spot()) > 5000) assert.ok(!g.S.coming || g.castOf(g.S.coming.who)?.isNear(g.spot()), "nobody comes after them from so far");
      }
    }
    const again = new Game(content, 0, JSON.parse(JSON.stringify(g.toSave()))); assert.deepEqual(look(again), look(g)); assert.ok(g.S.been.some((id) => g.ground.building(id).isWild));
  }
});

test("the game master is told where they are, and what water is there", () => {
  const g = new Game(content, 10001), told = () => { const s = scene(g, "x"); return prompt(g, s, briefing(g, s, g.weather(), null), "x"); }, town = roadOut(g).at(-1);
  put(g, roadOut(g)[2]); assert.match(told(), /beyond Alderweir and off the player's own map, some \d+ km to the \S+ of Weirford/);
  put(g, town); assert.match(view(g).title, new RegExp(g.ground.wild.townName(town))); const [b] = g.ground.hex(town).built.buildings; g.arrive({ room: g.ground.hall(b).id }, 1); away(g); assert.match(told(), /Indoors[\s\S]*beyond Alderweir/);
  assert.ok(region(g).towns.some((t) => t.name === g.ground.wild.townName(town))); assert.ok(region(g).hexes.length > 19);
  const home = new Game(content, 10001); assert.doesNotMatch(((h) => { const s = scene(h, "x"); return prompt(h, s, briefing(h, s, h.weather(), null), "x"); })(home), /off the player's own map/); assert.equal(region(home).hexes.length, 19);
});

test("the sea and lakes stop somebody on foot, and say so", async () => {
  let sea = 0, lakes = 0;
  for (const seed of [10001, 7, 3]) {
    const g = new Game(content, seed), w = g.ground.wild; g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 };
    outer: for (let ring = 4; ring < 26; ring++) for (let k = -ring; k <= ring; k += 2) for (const id of [`${ring},${-k}`, `${-ring},${k}`]) {
      if (w.isHome(id)) continue;
      if (!lakes) for (const x of beside(id)) if (!lakes && !w.isHome(x) && w.flow(x) && !w.isSea(x) && !w.drains(x)) { const id = x; const { pool } = w.plan(id); assert.ok(g.ground.isUnder(pool.at)); assert.ok(!g.ground.isClear(pool.at)); put(g, id); await assert.rejects(g.walk({ at: pool.at }), /too deep/); { const out = pool.r * 1.32 + 14, [x, y] = pool.at, [p, q] = [[x - out, y], [x + out, y]]; if (g.ground.isClear(p) && g.ground.isClear(q)) { g.arrive({ at: p }, 1); away(g); await assert.rejects(g.walk({ at: q }), /water in between/); } } const s = land(g, id); assert.ok(s.pool.reach > pool.r); lakes++; }
      if (w.isSea(id) && beside(id).some((n) => !w.isSea(n))) {
        const dry = beside(id).find((n) => !w.isSea(n)), a = at(dry), b = at(id); let shore = null; for (let t = 0; t < 1; t += 0.004) { const p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; if (g.ground.isUnder(p)) { shore = t; break; } }
        if (!shore) continue;
        const p = [a[0] + (b[0] - a[0]) * (shore - 0.03), a[1] + (b[1] - a[1]) * (shore - 0.03)]; if (!g.ground.isClear(p)) continue;
        g.arrive({ at: p }, 1); away(g); assert.match(scene(g).water, /grey sea.*too deep and wide to wade/); assert.ok([dry, id].some((x) => land(g, x).isShore)); assert.deepEqual(faults(g), []); sea++; break outer;
      }
    }
  }
  assert.ok(sea >= 1, `${sea} seas`); assert.ok(lakes >= 1, `${lakes} lakes`);
});

test("keys tell one town's houses from another's, and a lone house in the wild locks nothing it cannot name", () => {
  const g = new Game(content, 10001), towns = [...g.ground.wild.near.ways.values()].map((w) => w.at(-1)); let locked = 0;
  for (const id of towns) for (const b of g.ground.hex(id).built.buildings) for (const p of g.holding.of(b).pieces) if (p.key) { locked++; assert.ok(p.key.endsWith(` in ${b.town}`)); }
  assert.ok(locked > 0); for (const b of g.ground.hex(roadOut(g)[1]).built.buildings) if (!b.town) assert.ok(g.holding.of(b).pieces.every((p) => !p.key));
});

test("no two towns within a long walk share a name, and a hex has one name only", () => {
  for (const words of [content.wild, undefined]) {
  const w = new Game({ ...content, wild: words }, 22).ground.wild, seen = new Map(), R = words ? 8 : 5;
  for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const id = w.site(i, j); if (!id) continue; const name = w.townName(id); assert.ok(name && !seen.has(name), `${name}: ${seen.get(name)} and ${id}`); seen.set(name, id); }
  assert.ok(seen.size > R * R, `${seen.size}`);
  }
  const g = new Game(content, 22); for (const id of ["00,01", "-0,1", "1", "1,2,3", "x,y", "999999,0"]) assert.equal(land(g, id), null, id);
});

test("a long walk leaves nothing behind but what was touched, and no far-off land is made for a wild guess", async () => {
  const g = new Game(content, 22), [, , a, b] = roadOut(g); for (const id of [a, b]) for (let k = 0; k < 12; k++) { const [x, y] = g.ground.plan(id).hub; g.arrive({ at: g.ground.settle([x + k * 30, y]) }, 1); away(g); }
  assert.ok(Object.keys(g.S.loose).length < 6, `${Object.keys(g.S.loose).length}`);
  const [thing] = g.S.loose[g.S.key], spot = g.S.node; await g.take(thing); g.arrive({ at: g.ground.settle(g.ground.plan(a).hub) }, 1); away(g); g.arrive(spot, 1); assert.ok(!g.S.loose[g.S.key].includes(thing) || g.S.loose[g.S.key].length === 1);
  const made = g.ground.wild.hexes.map.size; await assert.rejects(g.stride({ path: [[836000, 800000]] }), /long/); assert.equal(g.ground.wild.hexes.map.size, made);
  for (const bad of [[1e308, 0], [NaN, 0], ["0", 0]]) await assert.rejects(g.stride({ path: [bad] }), Refusal);
});

test("a world may leave the wild without words, and faults in them are found", () => {
  const g = new Game({ ...content, wild: undefined }, 22); put(g, roadOut(g)[2]); assert.ok(view(g).title); assert.deepEqual(wildFaults(undefined), []); assert.deepEqual(wildFaults(content.wild), []);
  for (const bad of [[], { ground: { forest: "x" } }, { water: { sea: "" } }, { towns: { starts: [], ends: ["ton"] } }, { towns: { starts: ["Ash"], ends: ["ton"] } }]) assert.ok(wildFaults(bad).length, JSON.stringify(bad));
  assert.ok(new Wild(content.recipe, new Ground(content.recipe, 5).world.sketch).townName("9,0"));
});

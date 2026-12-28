// Dungeons: test AE of the plan. Nothing here calls a model.     node --test tests/delve.test.mjs
import { isConcealed } from "../src/fame.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { distance as far, random, segments, segmentsCross, toBox, toSegment } from "../../walkable-tests/world/src/geometry.js";
import { passable, step, clip } from "../../walkable-tests/world/src/inside.js";
import { bareWorld, Creation, draftOf, finished } from "../src/creation.mjs";
import { delveFaults, delveInside, delvesOf, hasLight, isBlind, isLight, levelsOf, nearTown } from "../src/delve.mjs";
import { Game } from "../src/game.mjs";
import { Ground } from "../src/ground.mjs";
import { compose, kit, kitNames, nameless } from "../src/kits.mjs";
import { join, part, tell } from "../src/party.mjs";
import { whereIs } from "../src/people.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { land, look, region, view } from "../src/view.mjs";
import { hexOf } from "../src/wild.mjs";
import { worldFaults } from "../serve.mjs";
import { content, faults, wander } from "./check.mjs";

const OPEN = kitNames().filter((k) => !kit(k).land.region.closed), DATA = JSON.parse(readFileSync(new URL("../data/delves.json", import.meta.url), "utf8"));
const landOf = (name, seed, delves) => { const p = nameless(compose({ kit: name }), 1); return new Ground({ ...p.recipe, region: { ...p.recipe.region, ...(delves === undefined ? {} : { delves }) } }, seed, p.wild, new Set(), delvesOf(name)); };
const world = (name, seed, asked = {}) => { const made = { kit: name, mix: {}, also: [] }, d = draftOf({ begins: "town", delves: 10, you: { name: "Ana Paz" }, ...asked }); return finished(made, d, bareWorld(made, d, seed), null, null, seed); };
/** A game whose first land has a dungeon, with the player before it. */
function before(name, seed, asked) { const g = new Game(JSON.parse(JSON.stringify(world(name, seed, asked))), seed), [b] = g.ground.delves; Object.assign(g.S, { coming: null, sent: null, pending: [], foe: null, stats: { might: 5, wits: 5, charm: 5, guile: 5 } }); g.arrive({ at: g.ground.settle(g.ground.door(b)) }, 0); return { g, b }; }
const quiet = (g) => Object.assign(g.S, { coming: null, sent: null, pending: [], foe: null }), told = (g) => briefing(g, scene(g), g.weather(), null);

for (let part = 0; part < 4; part++) test(`every room of a dungeon can be reached, and no key lies behind its own lock (${part + 1} of 4)`, () => {
  const sorts = [...DATA.anywhere, ...Object.values(DATA.kits).flatMap((k) => k.sorts)], levels = new Set();
  for (let n = part; n < 1000; n += 4) {
    const sort = sorts[n % sorts.length], b = { id: `building:${n % 40},${n % 7}:delve`, seed: n, sort, front: { x: 3.5, y: 0, kind: sort.front, to: "ground:0,0" } }, { rooms, links } = delveInside(b), why = `${n}, ${sort.kind}`;
    assert.deepEqual(delveInside(b), { id: b.id, rooms, links }, why); levels.add(levelsOf(b)); assert.equal(new Set(rooms.map((r) => r.floor)).size, levelsOf(b), why); assert.equal(new Set(rooms.map((r) => r.id)).size, rooms.length);
    // From outside, and with only such keys as could be picked up by then.
    const open = new Set([b.front.to]); for (let grew = true; grew;) { grew = false; for (const l of links) if ((!l.lock || open.has(l.lock.key)) && open.has(l.ends[0]) !== open.has(l.ends[1])) { l.ends.forEach((e) => open.add(e)); grew = true; } }
    assert.ok(rooms.every((r) => open.has(r.id)), `${why}: not every room is reached`); assert.ok(!links.find((l) => l.id.endsWith("/front")).lock, why); const locked = links.filter((l) => l.lock).map((l) => l.kind); assert.equal(new Set(locked).size, locked.length, `${why}: one key for two doors`);
    for (const f of new Set(rooms.map((r) => r.floor))) { const list = rooms.filter((r) => r.floor === f); list.forEach((p, i) => list.slice(i + 1).forEach((q) => assert.ok(p.rect.x >= q.rect.x + q.rect.w - 1e-9 || q.rect.x >= p.rect.x + p.rect.w - 1e-9 || p.rect.y >= q.rect.y + q.rect.d - 1e-9 || q.rect.y >= p.rect.y + p.rect.d - 1e-9, `${why}: two rooms in one place`))); }
    for (const r of rooms) {
      const mine = links.filter((l) => l.ends.includes(r.id)); assert.ok(mine.length, why);
      for (const l of mine) if (l.at) { const [x, y] = l.at, { rect: q } = r, isOn = l.upright ? (Math.abs(x - q.x) < 1e-9 || Math.abs(x - q.x - q.w) < 1e-9) && y > q.y && y < q.y + q.d : (Math.abs(y - q.y) < 1e-9 || Math.abs(y - q.y - q.d) < 1e-9) && x > q.x && x < q.x + q.w; assert.ok(isOn, `${why}: a door that is in no wall of ${r.kind}`); }
      const targets = [...mine.filter((l) => l.at).map((l) => step({ x: l.at[0], y: l.at[1] })), ...mine.filter((l) => l.rect).map((l) => l.stand[r.id])].map((t) => clip(t, r.rect));
      assert.ok(passable(r.rect, [...mine.filter((l) => l.rect).map((l) => l.rect), ...r.furniture], targets), `${why}: one cannot get through the ${r.kind}`);
    }
  }
  assert.deepEqual([...levels].sort(), [1, 2, 3]);
});

for (const [part, name] of OPEN.entries()) test(`an entrance stands clear, off a way, and can be walked up to (${name})`, () => {
  let n = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const g = landOf(name, seed + part * 10, 10), wild = []; for (const [i, j] of [[1, 0], [0, 1], [-1, 1]]) { const site = g.wild.site(i, j), one = site && g.under.near(site); if (one) wild.push(one.building); }
    for (const b of [...g.delves, ...wild]) {
      n++; const id = b.id.split(":")[1], hex = g.hex(id), near = g.around(b.at), door = g.door(b), why = `${name} ${seed} ${b.id}`; assert.equal(hexOf(b.at).join(), id, why); assert.equal(hex.built.delves[0].id, b.id, why); assert.equal(g.building(b.id).id, b.id); assert.ok(near.buildings.some((x) => x.id === b.id), why);
      assert.ok(!hex.built.buildings.some((x) => x.isDelve) && !g.buildings.some((x) => x.isDelve), "it is counted among the houses");
      assert.ok(g.isClear(door), `${why}: its door is in something`); for (const o of [...hex.built.buildings, ...hex.built.yards, ...hex.built.places]) assert.ok(toBox(b, o.at) > 2, why); for (const x of hex.built.scatter) assert.ok(toBox(b, x.at) > x.r, `${why}: a ${x.kind} grows out of it`);
      const lines = near.ways.flatMap((w) => segments(w.points)), way = lines.map(([p, q]) => ({ ...toSegment(door, p, q), p, q })).sort((x, y) => x.away - y.away)[0]; assert.ok(way.away < 80, `${why}: no way comes near it`);
      const to = [way.p[0] + (way.q[0] - way.p[0]) * way.t, way.p[1] + (way.q[1] - way.p[1]) * way.t]; assert.ok(!near.creek.some((c) => segmentsCross(door, to, c.a, c.b)), `${why}: water lies before it`);
      // It lies level, so that nobody has to climb in.
      const at = [g.heights.at(b.at), g.heights.at(door)]; assert.ok(Math.abs(at[0] - at[1]) < 0.4, `${why}: ${at}`);
    }
  }
  assert.ok(n >= 12, String(n));
});

test("the dial says how many there are, and older worlds have none near what is known", async () => {
  const count = (dial) => { let n = 0, of = 0; for (let seed = 1; seed <= 4; seed++) { const g = landOf("old-country", seed, dial); for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const site = g.wild.site(i, j); if (site) { of++; if (g.under.near(site)) n++; } } } return n / of; };
  const [none, few, some, all] = [0, 3, 5, 10].map(count); assert.equal(none, 0); assert.ok(few > 0.05 && few < 0.32, String(few)); assert.ok(some > few && some < 0.55, String(some)); assert.ok(all > 0.9, String(all)); assert.equal(nearTown(10), 1);
  assert.equal(landOf("old-country", 2, 0).delves.length, 0); let home = 0; for (let seed = 1; seed <= 16; seed++) home += landOf("frontier", seed, 3).delves.length; assert.ok(home > 3 && home < 13, String(home));
  // A world made before there were any says nothing of them.
  const old = landOf("old-country", 2); assert.equal(old.delves.length, 0); assert.equal(old.under.dial, 3);
  const g = new Game(content, 3), site = [[1, 0], [0, 1], [-1, 0], [1, -1], [0, -1], [-1, 1], [2, 0], [0, 2], [-2, 0], [2, -1]].map(([i, j]) => g.ground.wild.site(i, j)).find((x) => x && g.ground.under.near(x)); assert.ok(site); const { hex, building } = g.ground.under.near(site), saved = g.toSave(); assert.equal(g.ground.delves.length, 0); assert.ok(g.ground.building(building.id));
  delete saved.S.undelved; saved.S.wandered = [hex]; const again = new Game(content, 3, JSON.parse(JSON.stringify(saved))); assert.equal(again.ground.building(building.id), undefined); assert.ok(again.S.undelved.includes(hex)); assert.deepEqual(again.ground.hex(hex).built.delves, []); assert.deepEqual(faults(again), []);
  // For somebody else in the same world it is where it always was, and not somewhere else for those who had been there.
  assert.deepEqual(again.ground.under.near(site), g.ground.under.near(site));
});

test("one goes in and out, sees little without a light, and the map draws itself", async () => {
  for (const [name, language] of [["old-country", "en"], ["frontier", "es"], ["mesoamerica", "es"], ["future-west", "en"]]) {
    const { g, b } = before(name, 4, { language }), s = (g.S.min = 2 * 1440 + 600, isConcealed(g, b) && await g.seek(b.id), quiet(g), scene(g)), door = Object.keys(s.ids).find((i) => s.ids[i].building === b.id); assert.ok(door, name); assert.ok(land(g, b.id.split(":")[1]).buildings.some((x) => x.form === b.form && x.walls)); assert.equal(land(g, b.id.split(":")[1]).buildings.filter((x) => x.form).length, 1);
    await g.walk({ way: door }); quiet(g); assert.equal(g.S.node.room, g.ground.hall(b).id, name); const lit = look(g); assert.ok(lit.room.dug.isLit); assert.equal(lit.hasLight, false); assert.ok(g.S.loose[g.S.key].includes(g.lantern)); assert.match(told(g), /Daylight reaches in here/); assert.equal(view(g).inside.floor, "Level 1");
    const out = (r) => scene(g).ways.map((w) => ({ id: w.id, t: scene(g).ids[w.id] })).find((x) => (r ? x.t.link.id.endsWith("/front") : !x.t.link.id.endsWith("/front") && x.t.state !== "locked"));
    const day = g.S.min; g.S.min = 2 * 1440 + 60; assert.ok(isBlind(g)); assert.match(told(g), /pitch dark/); assert.equal(look(g).room.dug.isLit, false); g.S.min = day;
    const kept = structuredClone(g.S), further = out(false); assert.ok(further, name); await g.walk({ way: further.id }); quiet(g); assert.ok(isBlind(g)); assert.match(told(g), /pitch dark, and the player has no light/); assert.equal(look(g).room.dug.isLit, false); await assert.rejects(g.search(`${g.S.node.room}#floor`), /too dark/); assert.equal(view(g).inside.rooms.length, 2); assert.ok(view(g).inside.rooms.every((r) => r.rect.x >= 0 && r.rect.y >= 0));
    if (language === "es") for (const w of [view(g).title, ...scene(g).ways.map((x) => g.named(scene(g).ids[x.id].kind))]) assert.doesNotMatch(String(g.shown(String(w))), /\bthe\b|vault|drift|porch|passage/i);
    g.S = kept; await g.take(g.lantern); assert.ok(hasLight(g.S)); await g.walk({ way: out(false).id }); quiet(g); assert.ok(!isBlind(g)); assert.match(told(g), /but for the light the player carries/); await g.search(`${g.S.node.room}#floor`);
    g.arrive({ room: g.ground.hall(b).id }, 0); quiet(g); await g.walk({ way: out(true).id }); assert.ok(g.S.node.at && far(g.S.node.at, g.ground.door(b)) < 3, name); assert.ok(look(g).known.some((x) => x.id === b.id)); assert.deepEqual(faults(g), [], name);
  }
});

test("nobody comes looking for the player down there, and whoever goes along comes too", () => {
  const { g, b } = before("medieval", 4), rooms = g.ground.rooms(b), [p] = g.first.people; g.S.people[p.name].hurt = 0; join(g, p.name); g.arrive({ room: rooms[3].id }, 1); quiet(g);
  assert.ok(scene(g).people.some((id) => scene(g).ids[id].name === p.name)); g.S.quiet = 99; g.S.lastSeen = { at: g.spot(), min: g.S.min };
  for (let i = 0; i < 60; i++) { g.S.turn++; g.S.min += 20; g.S.lastSeen = { at: g.spot(), min: g.S.min }; g.S.quiet = 99; g.arrive({ room: rooms[i % rooms.length].id }, 5); assert.equal(g.S.coming, null); }
});

test("an animal left waiting down there comes out by itself, where it went in", () => {
  const { g, b } = before("medieval", 4), rooms = g.ground.rooms(b), [pet] = g.S.tame; join(g, pet.name); g.arrive({ room: rooms[2].id }, 1); quiet(g); tell(g, pet.name, "wait"); const inn = g.ground.door(g.ground.buildings[0]); g.arrive({ at: g.ground.settle(inn) }, 0); part(g, pet.name, "left");
  const { at } = whereIs(g, pet.name); assert.ok(far(at, g.ground.door(b)) < 6); assert.ok(far(at, g.S.node.at) > 20);
});

test("what is written of dungeons is whole, and drawn", () => {
  assert.deepEqual(delveFaults(), []); for (const k of ["a tin tallow lantern", "a pitch-pine torch", "a pocket work lamp", "a beeswax candle"]) assert.ok(isLight(k)); for (const k of ["a flask of clear lamp oil", "an iron rushlight clip", "a lampshade maker's card"]) assert.ok(!isLight(k), k);
  for (const name of kitNames()) assert.equal(Boolean(delvesOf(name)), OPEN.includes(name)); assert.equal(draftOf({}).delves, 3); assert.equal(draftOf({ delves: 11 }).delves, 3); assert.equal(draftOf({ delves: 0 }).delves, 0); assert.equal(world("station", 3).recipe.region.delves, undefined); assert.deepEqual(worldFaults(world("victorian", 3)), []);
});

test("one can live beside a dungeon as anywhere", async () => { for (const [name, seed, language] of [["old-country", 5, "en"], ["victorian", 6, "es"]]) { const { found } = await wander(seed, 80, faults, "delve", world(name, seed, { language })); assert.deepEqual(found, [], name); } });

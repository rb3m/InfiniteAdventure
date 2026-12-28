// What people make of a dungeon: node --test tests/fame.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bareWorld, draftOf, finished } from "../src/creation.mjs";
import { isLight } from "../src/delve.mjs";
import { eavesdrop, fameOf, isConcealed, isHidden, meetBelow, usersOf, withOutfit } from "../src/fame.mjs";
import { Game } from "../src/game.mjs";
import { SOUVENIRS } from "../src/hoard.mjs";
import { kitNames } from "../src/kits.mjs";
import { presentAt, whereIs } from "../src/people.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { wouldCome } from "../src/party.mjs";
import { shopsHere } from "../src/trade.mjs";
import { land, look, view } from "../src/view.mjs";
import { worldFaults } from "../serve.mjs";
import { content, faults, wander } from "./check.mjs";

const DAY = 1440, kept = new Map();
const world = (name, seed, asked = {}) => { const key = JSON.stringify([name, seed, asked]); if (!kept.has(key)) { const made = { kit: name, mix: {}, also: [] }, d = draftOf({ begins: "town", you: { name: "Ana Paz" }, delves: 10, ...asked }); kept.set(key, JSON.stringify(finished(made, d, bareWorld(made, d, seed), null, null, seed))); } return JSON.parse(kept.get(key)); };
const calm = (g) => Object.assign(g.S, { coming: null, sent: null, pending: [], foe: null });
/** The people of the first town share out into two factions, as in a world that somebody wrote. */
function sided(parts) { const p = structuredClone(parts), g = new Game(structuredClone(parts), 1), names = g.first.people.map((x) => x.name), kinds = g.first.people.map((x) => g.ground.building(g.S.people[x.name].work).kind); p.data = { people: g.first.people, factions: [["the Lamp Row", 0], ["the Wharf Hands", 4]].map(([name, i], n, all) => ({ name, sign: "a lamp", goal: "hold", target: kinds[i], members: names.slice(i, i + 4), enemy: all[1 - n][0], grudge: "an old debt", why: "it was theirs before" })) }; return p; }
function game(want, { name = "medieval", asked = {}, isSided = false, from = 1 } = {}) { for (let seed = from; seed < from + 60; seed++) { const parts = world(name, seed, asked), g = new Game(isSided ? sided(parts) : parts, seed), [b] = g.ground.delves; if (!b || !want(b, g)) continue; g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 }; g.S.min = 2 * DAY + 600; calm(g); return { g, b }; } throw new Error("no such dungeon"); }
const outside = (g, b) => { g.arrive({ at: g.ground.settle(g.ground.door(b)) }, 0); calm(g); g.asides = []; }, below = (g, room) => { if (!g.S.carried.some(isLight)) g.S.carried.push(g.lantern); g.arrive({ room }, 0); };
const say = (telling, changes = []) => async () => ({ answer: { needs: [], can: "yes", why: "", telling, gist: "It went on.", changes } }), told = (g) => briefing(g, scene(g), g.weather(), null);
const meet = (g, name) => { const w = whereIs(g, name); g.S.people[name].post = { node: w.room ? { room: w.room } : { at: g.ground.settle(w.at) }, until: g.S.min + DAY }; g.arrive(structuredClone(g.S.people[name].post.node), 0); calm(g); };

test("a famous one is known to the town, and can be asked the way to", async () => {
  const { g, b } = game((x) => !isHidden(x)); let n = 0; const seen = new Set();
  for (const p of g.first.people.slice(0, 8)) { meet(g, p.name); const s = scene(g), text = told(g), id = s.people.find((i) => s.ids[i].name === p.name), k = s.delves[b.id]; if (!id) continue; assert.match(text, new RegExp(`${k}: the .*\\(the player does not know of it; people here do\\)`)); const m = new RegExp(`${id}: ${p.name}.*knows of the .*${k}, as people here do.*?: ([^;]*)`).exec(text); if (m) { n++; seen.add(m[1].split(".")[0]); } }
  assert.ok(n >= 6, `${n}`); assert.ok(seen.size >= 2, [...seen].join("|")); const s = scene(g), k = s.delves[b.id]; await g.turn("Where is it?", say("Over there.", [{ do: "tell", id: k }])); assert.ok(g.S.known.places.includes(b.id)); assert.ok(g.S.journal.some((j) => /You were told where to find/.test(j.text) && !/label|\{/.test(j.text))); assert.ok(view(g).map.buildings.some((x) => x.id === b.id && x.isNotable)); assert.ok(look(g).known.some((x) => x.id === b.id)); assert.doesNotMatch(told(g), new RegExp(`${k}: .*does not know of it`)); assert.deepEqual(faults(g), []);
});

test("a hidden one looks like nothing, and is told of by nobody who should not", async () => {
  const { g, b } = game((x) => isHidden(x)); outside(g, b); const text = told(g), [open, secret] = text.split("SECRET"), s = scene(g); assert.doesNotMatch(open, new RegExp(b.kind)); assert.match(open, /overgrown mound/); assert.match(secret, new RegExp(`under the overgrown mound is the way into the ${b.kind}`)); assert.ok(!s.ways.some((w) => s.ids[w.id].building === b.id)); assert.ok(!g.S.been.includes(b.id) && !g.S.seen.buildings.includes(b.id));
  const hex = b.id.split(":")[1], drawn = land({ ground: g.ground, spot: () => g.spot(), fame: fameOf(g) }, hex); const h = drawn.buildings.find((x) => x.id === b.id); assert.deepEqual([h.form, h.kind, h.isHid, h.front.kind, drawn.rev], ["mound", "overgrown mound", true, "", "h"]); assert.ok(!JSON.stringify(drawn).includes(b.kind)); const v = JSON.stringify(look(g)); assert.ok(!v.includes(b.kind), "the page is told"); assert.equal(look(g).hexes.find((x) => x.id === hex).rev, "h");
  // One can look under it, and then it is a place like any other.
  await assert.rejects(g.walk({ building: b.id }), /./); await g.seek(b.id); assert.ok(!isConcealed(g, b)); assert.match(g.S.story.at(-1).telling, /pull the brush away/); assert.ok(scene(g).ways.some((w) => scene(g).ids[w.id].building === b.id)); assert.equal(look(g).hexes.find((x) => x.id === hex).rev, ""); await assert.rejects(g.seek(b.id)); assert.deepEqual(faults(g), []); g.undo(); assert.ok(isConcealed(g, b));
  g.S.min = 3 * DAY + 60; g.S.carried = g.S.carried.filter((k) => !isLight(k)); await assert.rejects(g.seek(b.id), /dark/); g.arrive({ at: g.ground.settle(g.first.people.length ? g.ground.door(g.ground.buildings[0]) : [0, 0]) }, 0); await assert.rejects(g.seek(b.id));
  // Said in words, the dice decide.
  const h2 = game((x) => isHidden(x)).g, c = h2.ground.delves[0]; for (let i = 0; i < 80; i++) { outside(h2, c); const z = scene(h2), id = Object.keys(z.ids).find((k) => z.ids[k].key === c.id); if (!z.ids[id].isFound) { h2.S.turn++; continue; } await h2.turn("I pull at the brush", say("There is something under it.", [{ do: "reveal", id }])); break; } assert.ok(!isConcealed(h2, c)); assert.ok(h2.S.known.places.includes(c.id));
});

test("a few know of a hidden one, and only a friend is told", async () => {
  const { g, b } = game((x) => isHidden(x)); const who = []; for (const p of g.first.people) { meet(g, p.name); const s = scene(g), text = told(g); assert.doesNotMatch(text.split("SECRET")[0], new RegExp(b.kind)); if (new RegExp(`knows that under an overgrown mound.*${b.kind}`).test(text)) who.push(p.name); assert.ok(!Object.keys(s.delves).length); }
  assert.ok(who.length >= 2 && who.length <= 6, who.length); meet(g, who[0]); const s = scene(g), k = Object.keys(s.ids).find((i) => s.ids[i].isHush); await assert.rejects(g.turn("Take me there", say("Come.", [{ do: "travel", id: k }]))); await g.turn("Tell me, as a friend", say("Under the mound.", [{ do: "tell", id: k }])); assert.ok(!isConcealed(g, b)); assert.ok(g.S.known.places.includes(b.id)); assert.deepEqual(faults(g), []);
});

test("where strangers come for it, shops sell what one needs, and there may be a stand", async () => {
  for (const name of kitNames()) { const g = new Game(world(name, 2, { delves: 8 }), 2), quiet = new Game(world(name, 2, { delves: 3 }), 2); if (!g.lantern || g.ground.closed) continue; assert.ok(Object.values(g.trade.traders).some((t) => t.sells[g.lantern]), name); assert.deepEqual(worldFaults({ ...g.parts }), [], name); assert.ok(quiet); }
  const { g, b } = game((x) => !isHidden(x), { asked: { dials: { humour: 9 } } }); outside(g, b); assert.deepEqual(g.S.stands, [b.id]); const [p] = g.S.dwell; assert.equal(p.role, SOUVENIRS.role); g.arrive(structuredClone(g.S.people[p.name].post.node), 0); calm(g); assert.ok(presentAt(g, g.S.node).includes(p.name)); assert.ok(shopsHere(g).includes(p.name)); assert.match(told(g), /sells souvenirs of the place/); g.S.coins = 50; const shop = look(g).shops[0]; assert.deepEqual(shop.wares.map((w) => w.kind).sort(), [...SOUVENIRS.kinds].sort());
  await g.deal(g.numberOf(p.name), SOUVENIRS.kinds[0], false); assert.ok(g.S.carried.includes(SOUVENIRS.kinds[0])); const hex = b.id.split(":")[1]; assert.equal(look(g).hexes.find((x) => x.id === hex).rev, "s"); assert.ok(land({ ground: g.ground, spot: () => g.spot(), fame: fameOf(g) }, hex).buildings.find((x) => x.id === b.id).hasStand); assert.deepEqual(faults(g), []); outside(g, b); assert.equal(g.S.stands.length, 1); assert.ok(g.ground.isPassable(g.S.people[p.name].post.node.at));
  for (const dials of [{ humour: 5 }, { humour: 9 }]) { const x = game((q) => (dials.humour === 5 ? !isHidden(q) : isHidden(q)), { asked: { dials } }); outside(x.g, x.b); assert.equal(x.g.S.stands.length, 0); }
  const plain = content; assert.equal(withOutfit(plain, "a tin tallow lantern"), plain);
});

/** A night on which a faction really meets below. */
function council(from = 1) { const { g, b } = game((x, y) => isHidden(x) && usersOf(y, x), { isSided: true, from, asked: { dials: { violence: 6 } } }); outside(g, g.ground.buildings[0]); for (let day = 3; day < 40; day++) { g.S.min = day * DAY + 1320; g.S.council = null; calm(g); g.S.council = null; meetBelow(g); if (g.S.council) return { g, b, c: g.S.council, f: g.faction(g.S.council.faction) }; } throw new Error("nobody ever met"); }

test("a faction with a dungeon to itself really meets there, and it can be overheard", async () => {
  const { g, b, c, f } = council(), there = presentAt(g, { room: c.room }); assert.ok(there.length >= 2 && there.every((n) => f.members.includes(n))); const e = g.S.events[c.event - 1]; assert.equal(e.kind, "council"); assert.ok(e.secret && e.heard === null && e.text.includes(f.name)); assert.ok(!g.S.pending.length); assert.deepEqual(faults(g), []);
  const next = g.ground.links(b_(g, c)).find((l) => l.ends.includes(c.room)).ends.find((x) => x !== c.room); g.S.found.push(b.id); below(g, next); assert.notEqual(e.heard, null); assert.match(g.asides.join(" "), /Voices come through from the next room.*what they are after/); assert.ok(g.S.known.factions.includes(f.name)); assert.equal(g.S.dens[b.id].who.length, 0, "it is theirs alone"); g.asides = []; eavesdrop(g); assert.equal(g.asides.length, 0); assert.deepEqual(faults(g), []);
  // The same meeting on another night is no news, and one day after it nobody is there.
  const n = g.S.events.length; for (let day = 45; day < 70; day++) { g.S.min = day * DAY + 1320; g.S.council = null; calm(g); meetBelow(g); } assert.equal(g.S.events.filter((x) => x.kind === "council" && x.text === e.text).length, 1); assert.ok(g.S.events.length >= n); g.S.min += 400; meetBelow(g); assert.equal(g.S.council, null); assert.equal(presentAt(g, { room: c.room }).length, 0);
});
const b_ = (g, c) => g.ground.building(c.building);

test("whoever walks in on it is asked what they want there, or made room for", async () => {
  for (const feel of [0, 3, -2]) {
    const { g, c, f } = council(); g.S.factions[f.name].feel = feel; g.S.carried = g.S.carried.filter((k) => !isLight(k)); g.S.found.push(c.building); g.arrive({ room: c.room }, 0); assert.equal(scene(g).isBlind, false); assert.match(told(g), /lamplight in here/); assert.equal(g.S.coming.ask.kind, feel >= 2 ? "council" : "caught"); const { who } = g.S.coming, before = g.S.factions[f.name].feel;
    await g.turn(undefined, say('"What are you doing here?" one of them asks.')); assert.equal(g.S.coming, null); assert.ok(g.S.known.factions.includes(f.name)); const now = g.S.factions[f.name].feel; if (feel >= 2) { assert.equal(now, before); assert.notEqual(g.S.events[c.event - 1].heard, null); assert.equal(g.S.foe, null); } else { assert.equal(now, before - 1); assert.equal(Boolean(g.S.foe), feel === -2); if (g.S.foe) assert.equal(g.S.foe.who, who); } assert.deepEqual(faults(g), []);
  }
});

test("somebody may stand at the door meanwhile, and lets nobody by unasked", async () => {
  let n = 0; for (let from = 1; from < 50 && !n; from += 7) { const { g, b, c } = council(from); if (!c.guard) continue; n++; g.S.found.push(b.id); outside(g, b); const s = scene(g), way = s.ways.find((w) => s.ids[w.id].building === b.id); assert.ok(s.ids[way.id].guard); await assert.rejects(g.walk({ way: way.id })); g.S.min = c.until + 1; g.S.people[c.guard].post = null; meetBelow(g); assert.ok(!scene(g).ways.some((w) => scene(g).ids[w.id].guard)); } assert.equal(n, 1);
});

test("what a second reader found stays mended", async () => {
  // A dungeon near a town nobody has come near yet is as hidden as any, to the page and to whoever looks.
  const g = new Game(world("medieval", 4), 4); let found = null; for (let q = -14; q <= 14 && !found; q++) for (let r = -14; r <= 14 && !found; r++) { const id = `${q},${r}`; if (g.ground.wild.isHome(id)) continue; const b = g.ground.under.at(id); if (b && isHidden(b)) found = { id, b }; }
  const { id, b } = found, drawn = land({ ground: g.ground, spot: () => b.at, fame: fameOf(g) }, id).buildings.find((x) => x.id === b.id); assert.equal(drawn.form, "mound"); assert.equal(drawn.walls, undefined); assert.ok(!JSON.stringify(drawn).includes(b.kind)); g.S.casts = []; g.S.node = { at: g.ground.settle(g.ground.door(b)) }; g.S.key = g.keyOf(g.S.node); g.S.min = 2 * DAY + 700; calm(g); await g.seek(b.id); assert.ok(!isConcealed(g, b)); assert.deepEqual(faults(g), []);
  // What an older save had seen stays seen, and one without any of this can go on.
  const o = game((x) => isHidden(x)); o.g.S.known.places.push(o.b.id); assert.ok(!isConcealed(o.g, o.b)); delete o.g.S.stands; delete o.g.S.council; outside(o.g, o.b); o.g.rest(1000); assert.deepEqual(faults(o.g), []);
  // Whoever waits next door when it begins hears it; nobody is called away from it, by talk or by their own side.
  const { g: k, b: d, c } = council(), e = k.S.events[c.event - 1]; for (const n of c.who) { k.S.people[n].post = null; } k.S.council = null; k.S.events = k.S.events.filter((x) => x !== e); const next = k.ground.links(d).find((l) => l.ends.includes(c.room)).ends.find((x) => x !== c.room); k.S.found.push(d.id); below(k, next); calm(k); k.asides = []; meetBelow(k);
  if (k.S.council?.room === c.room) { assert.match(k.asides.join(" "), /Voices come through/); assert.ok(k.S.pending.every((p) => p.event !== k.S.council.event)); assert.ok(!k.S.journal.at(-1).text.includes("low voices")); } assert.ok(k.S.council); k.S.council.isMet = true; calm(k); k.arrive({ room: k.S.council.room }, 0); calm(k); const inside = k.S.council.who.filter((n) => presentAt(k, k.S.node).includes(n)); await k.turn("Go on, I am listening", say("They look at each other.")); assert.ok(inside.every((n) => k.S.people[n].post.until === k.S.council.until));
  // Whoever is at a meeting is not to be taken along from it, and waiting next door stops when there is something to hear.
  const m = council(); m.g.arrive({ room: m.c.room }, 0); calm(m.g); m.c.isMet = true; const [one] = m.c.who; m.g.S.people[one].hurt = 0; assert.match(wouldCome(m.g, scene(m.g), one).why, /other things in mind/);
  const v = council(5), day = Math.floor(v.g.S.min / DAY), door = v.g.ground.links(v.b).find((l) => l.ends.includes(v.c.room)).ends.find((x) => x !== v.c.room); for (const n of v.c.who) v.g.S.people[n].post = null; v.g.S.council = null; v.g.S.events = v.g.S.events.filter((x) => x.kind !== "council"); v.g.S.found.push(v.b.id); v.g.S.min = day * DAY + 1270; below(v.g, door); calm(v.g); v.g.asides = []; v.g.rest(500); if (v.g.asides.some((x) => /Voices come/.test(x))) assert.equal(v.g.S.min, day * DAY + 1320);
  // The seller shuts for the night, and minds the stand rather than go along.
  const { g: s, b: w } = game((x) => !isHidden(x), { asked: { dials: { humour: 9 } } }); outside(s, w); const [p] = s.S.dwell; s.S.min = 3 * DAY + 1380; s.arrive(structuredClone(s.S.people[p.name].post.node), 0); calm(s); assert.match(told(s), /they trade right here, from 7/); assert.match(wouldCome(s, scene(s), p.name).why, /other things in mind/);
});

test("nothing changes in a story that was under way, and one can live with it all", async () => {
  const g = new Game(content, 3); assert.equal(g.ground.delves.length, 0); assert.deepEqual(fameOf(g).stands, []); const bare = { S: structuredClone(g.S), past: [] }; delete bare.S.council; delete bare.S.stands; assert.deepEqual(faults(new Game(content, 3, bare)), []);
  for (const [name, asked, isSided] of [["medieval", { dials: { humour: 9, violence: 5 } }, true], ["victorian", { language: "es", dials: { humour: 9 } }, false]]) { const parts = world(name, 7, asked), { found } = await wander(7, 60, faults, "fame", isSided ? sided(parts) : parts); assert.deepEqual(found, [], name); }
});

test("in Spanish it is all in Spanish", async () => {
  const { g, b } = game((x) => isHidden(x), { asked: { language: "es" } }); outside(g, b); await g.seek(b.id); assert.match(g.S.story.at(-1).telling, /^Quitas la maleza del montículo\. Debajo está la entrada (de la|del|de los|de las) /); for (const k of [...SOUVENIRS.kinds, SOUVENIRS.role]) assert.notEqual(g.named(k), k);
});

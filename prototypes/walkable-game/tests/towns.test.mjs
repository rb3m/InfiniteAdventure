// People belong to places: node --test tests/towns.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import test from "node:test";
import { castsOf, folkFaults, folkNear, plainFolk, settle } from "../src/casts.mjs";
import { advance, sendSomebody } from "../src/factions.mjs";
import { Game, Refusal } from "../src/game.mjs";
import { far, PACE } from "../src/ground.mjs";
import { prompt } from "../src/master.mjs";
import { knowsOf, presentAt, whereIs } from "../src/people.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { lessonsFrom } from "../src/skills.mjs";
import { priceOf, shopsHere } from "../src/trade.mjs";
import { look, view } from "../src/view.mjs";
import { unique } from "../src/wild.mjs";
import { content, faults, wildMaster } from "./check.mjs";
import { random } from "../../walkable-tests/world/src/geometry.js";

const kept = new Map(), start = (seed = 10001) => { if (!kept.has(seed)) kept.set(seed, new Game(content, seed).toSave()); const g = new Game(content, seed, structuredClone(kept.get(seed))); g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 }; return g; };
const quiet = (g) => Object.assign(g.S, { coming: null, sent: null, pending: [], foe: null }), told = (g, words = "x") => { const s = scene(g, words); return prompt(g, s, briefing(g, s, g.weather(), null), words); };
const townOf = (g, n = 0) => [...g.ground.wild.near.ways.values()][n].at(-1);
/** The player in the middle of a town beyond, at ten in the morning. */
const visit = (seed, n = 0) => { const g = start(seed), id = townOf(g, n); quiet(g); g.S.min = 2 * 1440 + 600; g.arrive({ at: g.ground.settle(g.ground.plan(id).hub) }, 0); quiet(g); return { g, id, cast: castsOf(g).all.find((c) => c.id === id) }; };

test("a town beyond has people of its own, with homes, trades and names nobody else has", () => {
  for (const seed of [10001, 22, 7]) {
    const { g, cast } = visit(seed); assert.ok(cast && cast.people.length >= 5, `${cast?.people.length} people`); assert.equal(new Set(g.data.people.map((p) => p.name)).size, g.data.people.length);
    for (const p of cast.people) { const one = g.S.people[p.name]; assert.equal(g.ground.building(one.work).town, cast.name); assert.equal(g.castOf(p.name), cast); assert.equal(g.factionOf(p.name), null); assert.ok(g.S.masks[p.name] && whereIs(g, p.name)); assert.ok(p.wears.every((w) => !w.includes("{"))); }
    assert.ok(cast.people.some((p) => p.role === "innkeeper")); assert.ok(look(g).folk.length >= 1); assert.deepEqual(faults(g), []);
  }
});

test("a town is filled the same whichever way one comes, and only while the player is near", () => {
  const { g, id, cast } = visit(10001), again = start(10001); assert.deepEqual(plainFolk(again, id), cast.people); assert.equal(start(10001).S.casts.length, 0);
  // Left far behind with nothing said, it is forgotten, and comes back the same.
  g.arrive({ at: g.ground.settle([20_000, 20_000]) }, 1); assert.ok(!g.S.casts.some((c) => c.id === id)); assert.ok(!cast.people.some((p) => g.S.people[p.name] || g.S.masks[p.name])); g.arrive({ at: g.ground.settle(g.ground.plan(id).hub) }, 1); assert.deepEqual(g.S.casts.find((c) => c.id === id).people, cast.people); assert.deepEqual(faults(g), []);
  // Somebody the player has met stays as they were left.
  g.S.met.push(cast.people[0].name); g.S.people[cast.people[0].name].feel = 2; quiet(g); g.arrive({ at: g.ground.settle([20_000, 20_000]) }, 1); assert.equal(g.S.people[cast.people[0].name].feel, 2);
});

test("only those who could be about are looked at, and nobody is in two towns", () => {
  const { g, cast } = visit(10001), names = folkNear(g, g.spot()).filter((p) => !p.isTame).map((p) => p.name); assert.deepEqual([...names].sort(), cast.people.map((p) => p.name).sort());
  const home = start(10001); assert.deepEqual(folkNear(home, home.spot()).filter((p) => !p.isTame), content.data.people);
});

test("the people of another town know their own houses, and trade and teach at prices of their own", async () => {
  const { g, cast } = visit(10001), smith = cast.people.find((p) => p.role === "blacksmith") ?? cast.people.find((p) => p.role === "innkeeper"), room = { room: g.ground.hall(g.ground.building(g.S.people[smith.name].work)).id };
  g.S.people[smith.name].post = { node: room, until: 1e9 }; g.arrive(room, 0); quiet(g); assert.ok(shopsHere(g).includes(smith.name)); assert.ok(lessonsFrom(g, smith.name).length);
  const text = told(g); assert.match(text, new RegExp(`This is the town of ${cast.name}`)); assert.match(text, new RegExp(`${smith.name}, ${smith.role}`)); assert.doesNotMatch(text, /Vane Tolliver can usually be found/); assert.match(text, new RegExp(`of the ${g.ground.building(g.S.people[smith.name].work).kind} \\(`));
  const shop = look(g).shops[0]; assert.ok(shop.wares.length); const was = g.S.coins; g.S.coins = 500; await g.deal(Number(shop.who.slice(1)), shop.wares[0].kind, false, shop.wares[0].price); assert.equal(g.S.coins, 500 - shop.wares[0].price); assert.ok(was >= 0); assert.deepEqual(faults(g), []);
  // Some things are dearer here than at home and some cheaper, and the same trader still never pays what they ask.
  const role = smith.role, kinds = Object.keys(content.trade.traders[role].sells), mine = content.data.people.find((p) => p.role === role).name; let differ = 0;
  for (const k of kinds) { const here = priceOf(g, smith.name, k), there = priceOf(g, mine, k); if (here && there && here !== there) differ++; g.S.carried.push(k); const pays = priceOf(g, smith.name, k, true); if (here && pays) assert.ok(pays <= here); } assert.ok(differ > 0);
});

/** The player at a spot, with everybody at home by day and one faction eager. */
function eager(at, seen) { const g = start(10001); quiet(g); g.S.min = 3 * 1440 + 600; g.S.node = { at: g.ground.settle(at) }; g.S.key = g.keyOf(g.S.node); g.S.lastSeen = seen && { at: g.ground.settle(seen), min: g.S.min }; return g; }
const tries = (g, n = 60) => { const out = []; for (let i = 0; i < n; i++) { g.S.turn++; g.S.quiet = 9; quiet(g); for (const p of Object.values(g.S.people)) p.errand = null; sendSomebody(g); const c = g.S.sent ?? g.S.coming; if (c?.faction) out.push(c); } return out; };

test("nobody is sent beyond their range, nor to where the player has not been seen", () => {
  const town = start(10001).ground.hexes.find((h) => h.kind === "town").hub;
  assert.ok(tries(eager(town, town)).length > 20); assert.equal(tries(eager(town, null)).length, 0);
  const g = eager(town, town); for (const c of tries(g)) { const { long } = g.castOf(c.who).routes.between(c.from, g.S.lastSeen.at); assert.ok(far(c.from, g.S.lastSeen.at) <= 60 * PACE * 2.5 / 1.25 + 1, `${c.who} came ${long} m`); }
  // Ten kilometres off, and forty, there is nobody who would come.
  for (const d of [10_000, 40_000]) { const w = start(10001).ground.wild, dry = Array.from({ length: 24 }, (_, i) => [Math.cos(i / 4) * d, Math.sin(i / 4) * d]).find((p) => w.land(p) > 8); assert.equal(tries(eager(dry, dry), 25).length, 0, `${d}`); }
  // What was seen half a day ago is of no use to anybody.
  const old = eager(town, town); old.S.lastSeen.min -= 7 * 60; assert.equal(tries(old).length, 0);
});

test("whoever is sent walks every step, and is there no sooner than their feet allow", () => {
  const g = eager([0, 0], null), town = g.ground.hexes.find((h) => h.kind === "town").hub, spot = g.spot(); g.S.lastSeen = { at: spot, min: g.S.min };
  let c = null; for (let i = 0; i < 200 && !c; i++) { g.S.turn++; g.S.quiet = 9; sendSomebody(g); if (g.S.sent && g.S.sent.due - g.S.min > 6) c = g.S.sent; else { quiet(g); for (const p of Object.values(g.S.people)) p.errand = null; } }
  assert.ok(c, "nobody had far to walk"); assert.ok(town); const from = g.S.min; let last = whereIs(g, c.who).at, steps = 0;
  while (g.S.sent && g.S.min < from + 200) { g.S.min += 1; const w = whereIs(g, c.who); if (g.S.sent && w.at) { assert.ok(far(last, w.at) < PACE * 2.2, `a leap of ${far(last, w.at)}`); last = w.at; steps++; } sendSomebody(g); }
  assert.ok(steps >= 5); assert.equal(g.S.coming?.who, c.who); assert.ok(g.S.min >= Math.floor(c.due) || presentAt(g, g.S.node).includes(c.who)); assert.equal(g.S.people[c.who].errand, null);
});

test("whoever finds the player gone is put right if they are close by, and otherwise goes home", () => {
  const send = () => { const g = eager([0, 0], null); g.S.lastSeen = { at: g.spot(), min: g.S.min }; for (let i = 0; i < 200; i++) { g.S.turn++; g.S.quiet = 9; sendSomebody(g); if (g.S.sent && g.S.sent.due - g.S.min > 6) return g; quiet(g); for (const p of Object.values(g.S.people)) p.errand = null; } throw new Error("nobody was sent"); };
  let g = send(), { who, due, to } = g.S.sent; g.S.node = { at: g.ground.settle([to[0] + 1500, to[1] + 700]) }; g.S.key = g.keyOf(g.S.node); g.S.min = due + 1; g.S.quiet = 0; sendSomebody(g); assert.deepEqual([g.S.sent, g.S.coming], [null, null]); assert.ok(far(whereIs(g, who).at, to) < 5); g.S.min += 300; assert.ok(whereIs(g, who)); assert.deepEqual(faults(g), []);
  // Hiding away unseen close by is hiding all the same.
  g = send(); ({ who, due, to } = g.S.sent); g.S.node = { at: g.ground.settle([to[0] + 200, to[1]]) }; g.S.key = g.keyOf(g.S.node); g.S.min = due + 1; g.S.quiet = 0; sendSomebody(g); assert.deepEqual([g.S.sent, g.S.coming], [null, null]);
  g = send(); ({ who, due, to } = g.S.sent); g.S.node = { at: g.ground.settle([to[0] + 200, to[1]]) }; g.S.key = g.keyOf(g.S.node); g.S.min = due + 1; g.S.lastSeen = { at: g.spot(), min: g.S.min - 1 }; sendSomebody(g); assert.equal(g.S.sent.isPutRight, true); g.S.min = g.S.sent.due + 1; sendSomebody(g); assert.equal(g.S.coming.who, who);
});

test("whoever is on the way arrives in the middle of a wait, and turns back if the player is somebody else by then", async () => {
  const send = () => { const g = eager([0, 0], null); g.S.lastSeen = { at: g.spot(), min: g.S.min }; for (let i = 0; i < 300; i++) { g.S.turn++; g.S.quiet = 9; sendSomebody(g); if (g.S.sent && g.S.sent.due - g.S.min > 6 && g.S.sent.due - g.S.min < 50 && g.S.sent.ask.kind === "survey") return g; quiet(g); for (const p of Object.values(g.S.people)) p.errand = null; } throw new Error("nobody was sent"); };
  const g = send(), { who, due } = g.S.sent; await g.wait("hour"); assert.equal(g.S.coming.who, who); assert.ok(g.S.min < due + 2, `${g.S.min - due} minutes late`); assert.deepEqual(faults(g), []);
  // Put right on the way, they still come within the same wait.
  const r = send(), first = r.S.sent; r.S.node = { at: r.ground.settle([first.to[0] + 150, first.to[1]]) }; r.S.key = r.keyOf(r.S.node); r.S.lastSeen = { at: r.spot(), min: r.S.min + 1 }; await r.wait("hour"); assert.ok(!r.S.sent || r.S.sent.due > r.S.min, "somebody is overdue"); assert.deepEqual(faults(r), []);
  // A fight, or somebody waiting for a word apart, holds up whoever is on the way, and nothing else.
  for (const busy of [(x) => { x.S.foe = { who: x.S.sent.who, until: 1e9, at: x.S.node, isMine: true }; }, (x) => { x.S.coming = { stage: 1, hushed: true, until: 1e9, who: "Bram Cobble", faction: null, ask: { kind: "letter" } }; }]) { const b = send(); busy(b); const { min } = b.S; advance(b, 60, true); assert.ok(b.S.min > min); }
  const h = send(); await h.become({ who: "A hunter.", called: "the hunter" }); assert.equal(h.S.sent, null); assert.deepEqual(faults(h), []);
});

test("who lives in a town does not hang on which town came first, nor on the player's own name, and numbers stay with people", async () => {
  const a = start(10001), b = start(10001), [one, two] = [townOf(a, 0), townOf(a, 1)], go = (g, id) => { quiet(g); g.arrive({ at: g.ground.settle(g.ground.plan(id).hub) }, 1); }, of = (g, id) => g.S.casts.find((c) => c.id === id).people;
  go(a, one); go(a, two); go(b, two); go(b, one); assert.deepEqual([of(a, one), of(a, two)], [of(b, one), of(b, two)]);
  const c = start(10001), [first] = plainFolk(c, one); quiet(c); await c.become({ name: first.name }); go(c, one); assert.ok(!of(c, one).some((p) => p.name === first.name));
  // Two towns so far apart that their people share names are full all the same, and nobody has another's number.
  const d = start(10001), far_ = [...Array(40).keys()].map((k) => d.ground.wild.site(k * 15 + 1, 1)).filter(Boolean).slice(0, 2); assert.equal(far_.length, 2); go(d, far_[0]); d.S.met.push(of(d, far_[0])[0].name); go(d, far_[1]); assert.ok(of(d, far_[1]).length >= 5); assert.deepEqual(faults(d), []);
  const met = of(a, two)[0].name, n = a.numberOf(met); a.S.met.push(met); quiet(a); a.arrive({ at: a.ground.settle([20_000, 20_000]) }, 1); assert.ok(!a.S.casts.some((x) => x.id === one)); assert.equal(a.numberOf(met), n); assert.equal(a.personAt(n).name, met);
});

test("being seen is what makes the player easy to find", async () => {
  const g = start(10001); quiet(g); g.S.lastSeen = null; g.S.min = 3 * 1440 + 600; for (const p of g.data.people) g.S.people[p.name].post = { node: { room: g.ground.hall(g.ground.ofKind("dovecote")[0]).id }, until: 1e9 };
  const [x, y] = g.spot(); await g.walk({ at: [x + 60, y + 20] }); assert.equal(g.S.lastSeen, null); g.S.people["Bram Cobble"].post = { node: { ...g.S.node }, until: 1e9 }; await g.wait("hour"); g.arrive(g.S.node, 0); assert.ok(far(g.S.lastSeen.at, g.spot()) < 1);
});

test("news goes about on foot", () => {
  const { g, cast } = visit(10001), smithy = g.ground.ofKind("smithy")[0], e = { who: "you", loud: true, min: g.S.min, building: smithy.id, faction: null }, near = "Bram Cobble", away = cast.people[0].name;
  assert.ok(!knowsOf(g, near, e)); g.S.min += 60; assert.ok(knowsOf(g, near, e) && !knowsOf(g, away, e)); g.S.min += 3 * 1440; assert.ok(knowsOf(g, away, e));
});

test("a lone house has a name of its own, and none is like what somebody at home lives by", () => {
  const g = start(10001), { wild } = g.ground, names = new Set(); let houses = 0; const lived = new Set(content.data.people.flatMap((p) => [p.home, p.work]));
  for (let q = -9; q <= 9; q++) for (let r = -9; r <= 9; r++) { const id = `${q},${r}`; if (wild.isHome(id) || ["town", "sea"].includes(wild.kind(id))) continue; for (const b of wild.hex(id).built.buildings) { houses++; const n = g.ground.nameOf(b); assert.ok(n.endsWith(` ${b.kind}`) && n !== b.kind); names.add(`${n}`); if (content.recipe.kinds[b.ground].buildings[b.recipe].how_many === "one") assert.ok(!lived.has(b.kind), `another ${b.kind}`); } }
  assert.ok(houses > 60); assert.ok(names.size > houses * 0.95, `${names.size} names for ${houses} houses`); assert.deepEqual(unique(["a", "b", "c", "d"], [0, 0]), unique(["a", "b", "c", "d"], [2, 0]));
});

test("a town may be given factions, which act among their own and leave the first town's as they were", () => {
  const g = start(10001), id = townOf(g), before = start(10001); for (const x of [g, before]) { quiet(x); x.S.min = 3 * 1440; } const people = plainFolk(g, id), inn = "inn";
  settle(g, id, { people, factions: [{ name: "the Salt Wardens", goal: "hold", target: inn, members: people.slice(0, 2).map((p) => p.name), why: "It is theirs.", sign: "a knot of rope", survey: "Nothing." }] }); assert.equal(g.castOf("the Salt Wardens").id, id); assert.equal(g.factionOf(people[0].name), "the Salt Wardens");
  // Only a town the player is about in acts, so both stand in the middle of it.
  for (const x of [g, before]) { x.arrive({ at: x.ground.settle(x.ground.plan(id).hub) }, 0); quiet(x); }
  for (const x of [g, before]) for (let i = 0; i < 40; i++) x.arrive(x.S.node, 120); const own = (x) => x.S.events.filter((e) => e.faction !== "the Salt Wardens").map((e) => e.text); assert.ok(g.S.events.some((e) => e.faction === "the Salt Wardens" && g.ground.building(e.building).town)); assert.deepEqual(own(g), own(before)); assert.deepEqual(faults(g), []);
});

test("a walk to the next town and about in it holds together, and is saved whole", async () => {
  for (const seed of [10001, 22]) {
    const { g, cast } = visit(seed), rng = random(seed, "town"); let talked = 0; g.S.min = 2 * 1440 + 19.5 * 60; g.arrive({ room: g.ground.hall(cast.inn).id }, 0); quiet(g);
    for (let i = 0; i < 60; i++) { const s = scene(g), roll = i < 6 ? 0 : rng(), p = g.spot(); try { if (roll < 0.4) { if (s.people.length) talked++; await g.turn("I try something", wildMaster(g, rng)); } else if (roll < 0.75 && s.ways.length) await g.walk({ way: rng.pick(s.ways).id }); else if (roll < 0.85) await g.walk({ at: [p[0] + rng.between(-120, 120), p[1] + rng.between(-120, 120)] }); else await g.wait(rng.pick(["hour", "evening", "morning"])); } catch (e) { if (!(e instanceof Refusal)) throw e; } assert.deepEqual(faults(g), []); }
    const again = new Game(content, 0, JSON.parse(JSON.stringify(g.toSave()))); assert.deepEqual(look(again), look(g)); assert.ok(talked > 0 && cast); assert.ok(view(g));
  }
});

test("an older save goes on with the land it knew, and fills the towns it comes to", () => {
  const old = start(10001).toSave(); for (const k of ["rules", "casts", "sent", "lastSeen"]) delete old.S[k]; const g = new Game(content, 10001, old); assert.deepEqual([g.S.casts, g.S.sent, g.S.lastSeen], [[], null, null]); assert.ok(g.ground.building("building:-3,1:0").kind === "tollhouse"); assert.equal(g.ground.nameOf(g.ground.building("building:-3,1:0")), "tollhouse"); assert.ok(!start(10001).ground.hex("-3,1").built.buildings.some((b) => b.kind === "tollhouse"));
  quiet(g); g.arrive({ at: g.ground.settle(g.ground.plan(townOf(g)).hub) }, 1); assert.ok(g.S.casts.length);
});

test("a world may leave its other towns empty, and faults in its plain folk are found", () => {
  const g = new Game({ ...content, folk: undefined }, 10001), id = townOf(g); g.arrive({ at: g.ground.settle(g.ground.plan(id).hub) }, 1); assert.equal(g.S.casts.length, 0); assert.deepEqual(folkFaults(undefined), []); assert.deepEqual(folkFaults(content.folk), []);
  for (const change of [(f) => { f.women = []; }, (f) => { f.colours.russet = "red"; }, (f) => { delete f.trades; }, (f) => { f.trades.inn.hat = "crown"; }, (f) => { f.houses.ends = [3]; }]) { const f = structuredClone(content.folk); change(f); assert.ok(folkFaults(f).length); } assert.equal(folkFaults([]).length, 1);
});

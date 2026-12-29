// Danger on the way (test V, the part that code can answer): node --test tests/road.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import test from "node:test";
import { ARCHETYPES, bareWorld, combined, draftOf, finished } from "../src/creation.mjs";
import { Game } from "../src/game.mjs";
import { far, PACE } from "../src/ground.mjs";
import { kit, kitNames } from "../src/kits.mjs";
import { finish, prompt } from "../src/master.mjs";
import { presentAt, whereIs } from "../src/people.mjs";
import { appear, fightShare, oftenFor, roadFaults, stopOnTheWay, tend } from "../src/road.mjs";
import { briefing, scene, strangerWords } from "../src/scene.mjs";
import { look, view } from "../src/view.mjs";
import { worldFaults } from "../serve.mjs";
import { content, faults, wander, wildMaster } from "./check.mjs";
import { random } from "../../walkable-tests/world/src/geometry.js";

const DAY = 1440, kept = new Map();
function world(id, violence, language = "en", seed = 5) { const key = [id, violence, language, seed].join(); if (!kept.has(key)) { const m = combined([id], seed), d = draftOf({ language, dials: { violence } }); kept.set(key, finished(m, d, bareWorld(m, d, seed), null, null, seed)); } return kept.get(key); }
/** The player out in the country at ten in the morning, some way from any house, with nothing going on. */
function out(id, violence, language, hour = 10) { const g = new Game(world(id, violence, language), 5); Object.assign(g.S, { stats: { might: 5, wits: 5, charm: 5, guile: 5 }, min: 3 * DAY + hour * 60, coming: null, sent: null, pending: [], coins: 40 }); g.S.road = { last: -1e6, now: null, people: [], n: 0 }; g.S.quiet = -1e6; const at = clear(g); g.S.node = { at }; g.arrive({ at }, 0); return g; }
function clear(g) { const rng = random(3, "clear"); for (let i = 0; i < 400; i++) { const a = rng() * 6.28, d = 1400 + rng() * 900, p = [Math.cos(a) * d, Math.sin(a) * d]; if (!g.ground.isClear(p) || g.ground.around(p).buildings.some((b) => far(b.at, p) < 150)) continue; if ([0, 1, 2, 3].every((k) => { const q = [p[0] + Math.cos(k * 1.57) * 95, p[1] + Math.sin(k * 1.57) * 95]; return g.ground.isClear(q) && g.ground.heights.sees(p, q, 1.6); })) return p; } throw new Error("no clear spot"); }
/** Somebody of the wanted sort stands ahead. */
function met(g, want) { for (let n = 0, was = g.S.road.people; n < 600; n++) { g.S.road = { last: -1e6, now: null, people: was, n }; if (n) was = g.S.road.people; g.asides = []; const [x, y] = g.S.node.at; if (appear(g, [x - 5, y])) { const { now } = g.S.road, p = g.person(now.who); if (want(p, now)) return p; delete g.S.people[p.name]; delete g.S.masks[p.name]; } } throw new Error("nobody like that"); }
const toward = async (g, name, stop) => { for (let i = 0; i < 80 && whereIs(g, name); i++) { const at = g.S.node.at, to = whereIs(g, name).at, d = far(at, to); if (d <= stop || g.S.coming || g.S.foe) return; await g.stride({ path: [1, 2].map((k) => [at[0] + ((to[0] - at[0]) / d) * Math.min(2 * k, d - stop + 0.1), at[1] + ((to[1] - at[1]) / d) * Math.min(2 * k, d - stop + 0.1)]) }); } };

test("the dial means what it was agreed to mean, over a thousand journeys", () => {
  assert.equal(oftenFor(0), null); const said = {};
  for (const [dial, hours, gap] of [[0, null], [2, 20, 480], [5, 5, 120], [8, 2, 40], [10, 0.75, 10]]) {
    const g = out("frontier", dial), hub = [0, 0], at = g.S.node.at, met = []; g.S.road.last = g.S.min; let foot = 0, meetings = 0; const start = g.S.min;
    // Journeys of an hour, one after another by day, along the same clear country, so that only the dice differ.
    for (let i = 0; i < 1000; i++) { let left = 60; g.S.min = start + i * DAY; g.S.road.last = i ? g.S.road.last + DAY - 60 : g.S.road.last; const to = [at[0] + 40, at[1]]; while (left > 0) { const stop = stopOnTheWay(g, at, to, left); if (!stop) { g.S.min += left; foot += left; left = 0; break; } g.S.min += stop.minutes; foot += stop.minutes; left -= stop.minutes; meetings++; met.push(g.S.min - g.S.road.last); g.S.road.last = g.S.min; } }
    if (hours === null) { assert.equal(meetings, 0); continue; }
    said[dial] = foot / 60 / meetings; assert.ok(said[dial] > hours * 0.75 && said[dial] < hours * 1.3, `at ${dial}, trouble every ${said[dial].toFixed(1)} hours`); assert.ok(Math.min(...met) >= gap - 5, `at ${dial}, ${Math.min(...met)} minutes after the last`); assert.ok(hub);
  }
  assert.ok(fightShare(2) < 0.2 && fightShare(5) < 0.35 && fightShare(10) <= 0.5);
});

test("a world with no violence asked for, or from before there was any on the road, has none", async () => {
  for (const [w, seed] of [[world("medieval", 0), 5], [content, 22]]) { const { g, found } = await wander(seed, 60, faults, "calm", w); assert.deepEqual(found, []); assert.ok(!g.S.road?.n); }
  assert.equal(world("medieval", 0).story.robbery, undefined);
});

test("who is there can be seen from afar, and is only what anybody would see", async () => {
  const g = out("frontier", 6), p = met(g, (x) => !x.beast), at = whereIs(g, p.name).at; assert.ok(far(at, g.S.node.at) >= 45); assert.match(g.asides.join(), new RegExp(`some \\d+ m off, .*${p.doing}`));
  assert.ok(!g.asides.join().includes(p.name) && !g.asides.join().includes(p.role)); g.asides = [];
  const v = look(g), one = v.folk.find((f) => f.words === strangerWords(g, p)); assert.ok(one && one.name === null && one.role === null); assert.doesNotMatch(JSON.stringify(v), /isHostile|"takes"|"asks"/); assert.deepEqual(faults(g), []);
});

test("whoever is let be stays where they are, and is forgotten once the player is gone", async () => {
  const g = out("medieval", 6), p = met(g, (x, now) => !x.beast && now.isHostile), was = whereIs(g, p.name).at; g.asides = []; assert.ok(!g.S.coming && !g.S.foe);
  for (let i = 0; i < 3; i++) await g.stride({ path: [[g.S.node.at[0] - 2, g.S.node.at[1]]] }); assert.deepEqual(whereIs(g, p.name).at, was);
  g.arrive({ at: g.ground.settle([g.S.node.at[0] - 400, g.S.node.at[1]]) }, 5); assert.equal(g.S.road.now, null); assert.equal(g.S.people[p.name], undefined); assert.ok(!g.data.people.some((x) => x.name === p.name)); assert.deepEqual(faults(g), []);
  // And there is quiet after it.
  assert.equal(g.S.road.last, g.S.min);
});

test("somebody who only wants something speaks when the player comes close, and does not fight over it", async () => {
  const g = out("frontier", 6), p = met(g, (x, now) => !x.beast && !now.isHostile); g.asides = []; await toward(g, p.name, 8);
  assert.equal(g.S.coming?.ask.kind, "road"); const s = scene(g), facts = briefing(g, s, g.weather(), null); assert.match(facts, /whom the player has come up to on the way, speaks first/); assert.match(facts, /They will not use force over it/); assert.ok(prompt(g, s, facts, "Hello."));
  const id = s.people.find((x) => s.ids[x].name === p.name); await g.turn(undefined, async () => ({ answer: { needs: [], can: "yes", why: "", telling: '"You there," says the stranger.', gist: "Somebody spoke to you.", changes: [] } })); assert.equal(g.S.foe, null); assert.equal(g.S.coming, null); assert.ok(id); assert.deepEqual(faults(g), []);
  assert.ok(presentAt(g, g.S.node).includes(p.name)); g.arrive({ at: g.ground.settle([g.S.node.at[0] - 60, g.S.node.at[1]]) }, 1); assert.equal(g.S.road.now, null); assert.ok(g.person(p.name), "somebody the player spoke with is kept");
});

const say = (telling, changes = []) => async () => ({ answer: { needs: [], can: "yes", why: "", telling, gist: "It went on.", changes } });
test("somebody who means it can be talked round, paid, fought, or run from", async () => {
  const begin = async (id = "victorian", want = (x, now) => !x.beast && now.isHostile, night) => { const g = out(id, 8, "en", night); const p = met(g, want); g.asides = []; await toward(g, p.name, 2); assert.ok(["holdup", "beast"].includes(g.S.coming?.ask.kind), g.S.coming?.ask.kind); await g.turn(undefined, say(`"Your money," says the stranger; ${p.name} comes closer.`)); assert.equal(g.S.foe?.who, p.name); assert.ok(g.S.foe.isRoad); assert.deepEqual(faults(g), []); return { g, p }; };
  { const { g, p } = await begin(); await g.pay(); assert.equal(g.S.foe, null); assert.ok(g.S.coins < 40); assert.doesNotMatch(g.S.notice, /dark/); assert.ok(whereIs(g, p.name), "they vanished on the spot"); }
  { const { g, p } = await begin(); let i = 0; while (!scene(g).rolls.charm.normal && i++ < 50) g.S.turn++; const s = scene(g), id = s.people.find((x) => s.ids[x].name === p.name); await g.turn("I talk them round.", say('"Go on, then," they say.', [{ do: "calm", id }])); assert.equal(g.S.foe, null); }
  { const { g } = await begin(); const at = g.S.node.at; await g.walk({ at: [at[0] - 60, at[1]] }); assert.equal(g.S.foe, null); assert.ok(g.S.wounds <= 1); }
  { const { g, p } = await begin(); for (let i = 0; i < 12 && g.S.foe; i++) { const s = scene(g), id = s.people.find((x) => s.ids[x].name === p.name); g.S.wounds = 0; await g.turn("I hit them.", say("You hit out.", [{ do: "strike", id, with: "hands" }])); } assert.equal(g.S.foe, null); assert.equal(g.S.people[p.name].hurt, 3); assert.ok(g.S.events.at(-1).who === "you" && !/dark/.test(g.S.events.at(-1).text)); assert.deepEqual(faults(g), []); }
  // A beast cannot be paid, is nobody to talk of, and keeps the picture of its kind when it is hurt.
  { const { g, p } = await begin("medieval", (x, now) => x.beast && now.isHostile); await assert.rejects(g.pay()); const s = scene(g), n = g.S.events.length, facts = briefing(g, s, g.weather(), null); assert.match(facts, /a beast/); assert.match(facts, /back off slowly/); assert.doesNotMatch(facts, /gives them \d+/); const id = s.people.find((x) => s.ids[x].name === p.name); for (let i = 0; i < 12 && g.S.foe; i++) { g.S.wounds = 0; await g.turn("I hit it.", say("You hit out.", [{ do: "strike", id, with: "hands" }])); } assert.equal(g.S.events.length, n); assert.ok(!g.S.known.people.includes(p.name)); assert.ok(g.S.people[p.name].hurt); assert.equal(view(g).people.find((x) => x.isBeast)?.portrait, `/portrait/${g.numberOf(p.name)}`); }
});

test("what a second reader found stays mended", async () => {
  // A long trip over water, somebody lingering when a robber is about, and one beast after another.
  const far_ = new Game(world("frontier", 10, "en", 5), 5); far_.S.min += 600; far_.S.node = { at: far_.ground.settle([-7071, 7071]) }; far_.S.road = { last: far_.S.min, now: null, people: [], n: 0 }; assert.doesNotThrow(() => far_.walkTo(far_.ground.door(far_.ground.buildings[0])));
  const g = out("frontier", 8, "en", 22), p = met(g, (x, now) => !x.beast && !now.isHostile); g.S.road.now.isMet = true; g.S.met.push(p.name); g.arrive({ at: g.ground.settle([whereIs(g, p.name).at[0] - 40, g.S.node.at[1]]) }, 1); assert.equal(g.S.road.now, null); for (let i = 0; i < 60; i++) { g.S.min += 7; Object.assign(g.S, { coming: null, sent: null, quiet: 9, robbedAt: null }); g.arrive(g.S.node, 0); }
  const b = out("medieval", 8), wolf = met(b, (x) => x.beast); b.S.met.push(wolf.name); b.arrive({ at: b.ground.settle([b.S.node.at[0] - 400, b.S.node.at[1]]) }, 1); b.S.min += 200; assert.ok(met(b, (x) => x.name === wolf.name)); assert.deepEqual(faults(b), []);
  // Waiting about does not leave anybody hanging in the air.
  const w = out("frontier", 6), q = met(w, (x, now) => !x.beast && !now.isHostile); w.asides = []; await toward(w, q.name, 8); assert.ok(w.S.coming); await w.wait("evening"); assert.ok(!w.S.coming && !w.S.road.now); assert.deepEqual(faults(w), []);
  // The same in words, with whoever spoke gone by the time it is written down.
  const v = out("frontier", 6), r = met(v, (x, now) => !x.beast && !now.isHostile); v.asides = []; await toward(v, r.name, 8); await v.turn("I wait here.", say('"Suit yourself," says the stranger.', [{ do: "wait", until: "evening" }])); assert.ok(!v.S.road.now); assert.deepEqual(faults(v), []); assert.ok(view(v));
  const m = out("medieval", 8, "es"), beast = met(m, (x, now) => x.beast && now.isHostile); m.asides = []; await toward(m, beast.name, 2); const news = scene(m).news.find((n) => n.kind === "visitor"); assert.ok(!news.isTold("el cielo esta despejado"));
});

test("a trip is a walk: it may be stopped on the way, and is never stopped for nothing", async () => {
  let stopped = 0; const g = out("frontier", 10), was = structuredClone(g.S); for (let k = 0; k < 40; k++) { g.S = structuredClone(was); g.S.min += k * 35; const from = g.S.node.at, to = [from[0] + 900, from[1] + 100]; g.asides = []; const min = g.S.min; g.walkTo(to); const at = g.S.node.at; if (g.S.road.now) { stopped++; assert.ok(far(at, g.ground.settle(to)) < 1 || g.asides.some((x) => /You stop where you are/.test(x))); assert.ok(far(at, from) < 900 + 40); } else assert.ok(far(at, g.ground.settle(to)) < 1); assert.ok(g.S.min > min && g.S.min - min < 40); assert.deepEqual(faults(g), []); }
  assert.ok(stopped > 2 && stopped < 38, `${stopped} of 40`); assert.ok(PACE);
});

test("every kit has somebody and something on its roads, which can be drawn, dressed and told in Spanish", () => {
  for (const name of kitNames()) assert.ok(kit(name).road.folk.length > 2 && kit(name).road.beasts.length > 1, name);
  for (const { id } of ARCHETYPES) for (const language of ["en", "es"]) { const w = world(id, 7, language); assert.deepEqual(worldFaults(JSON.parse(JSON.stringify(w))), [], id); const g = new Game(w, 5); if (language === "es") for (const x of [...w.road.folk.map((y) => y.role), ...w.road.beasts.map((y) => y.name)]) assert.match(g.named(x), /^un/, x); }
  const bad = structuredClone(world("frontier", 7).road); delete bad.folk[0].role; bad.beasts[0].shape.colour = "brown"; bad.folk[1].mettle = "huge"; assert.equal(roadFaults(bad).length >= 3, true); assert.deepEqual([roadFaults(undefined).length, roadFaults([]).length], [0, 1]);
});

test("in Spanish, what is seen on the way and what comes of it are Spanish", async () => {
  const g = out("medieval", 8, "es"), p = met(g, (x, now) => x.beast && now.isHostile); assert.match(p.name, /^el /); assert.match(g.asides.join(), /^Al \S+, a unos \d+ m, un /); g.asides = []; await toward(g, p.name, 2); const s = scene(g); assert.equal(g.S.coming.ask.kind, "beast"); assert.ok(s.news.some((n) => n.kind === "visitor" && n.isTold(`${p.name} enseña los dientes`)));
  assert.deepEqual(finish(g, s, { needs: [], can: "yes", telling: `${p.name} gruñe.`, changes: [] }).wrong, []);
});

test("worlds full of danger hold together", async () => {
  for (const [id, language] of [["frontier", "en"], ["future-west", "es"], ["mesoamerica", "en"]]) { let n = 0; const w = world(id, 10, language), rng = random(9, id), g = out(id, 10, language); g.S.road.last = g.S.min - 100; assert.ok(w);
    for (let i = 0; i < 90; i++) { const at = g.spot(), roll = rng(); try { if (g.S.coming?.stage === 1 && rng() < 0.7) await g.turn(undefined, wildMaster(g, rng)); else if (roll < 0.5 && g.S.node.at) await g.walk({ at: [at[0] + rng.between(-300, 300), at[1] + rng.between(-100, 300)] }); else if (roll < 0.7) await g.turn("I try something", wildMaster(g, rng)); else if (roll < 0.75) await g.wait("hour"); else if (roll < 0.8) g.undo(); else if (g.S.node.at) await g.stride({ path: Array.from({ length: 15 }, (_, k) => [at[0] + 1.5 * (k + 1), at[1] + 0.8 * (k + 1)]) }); } catch (e) { if (!e.say) throw e; } if (g.S.wounds > 1) g.S.wounds = 0; n = Math.max(n, g.S.road.n); assert.deepEqual(faults(g), [], `${id}, move ${i}`); }
    assert.ok(n > 1, `${id}: ${n} met`); assert.deepEqual(look(new Game(w, 5, JSON.parse(JSON.stringify(g.toSave())))).folk, look(g).folk); assert.ok(g.S.people && tend); }
});

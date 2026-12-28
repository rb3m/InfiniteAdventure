// Sounds with somebody behind them, what people know of each other, ways of saying no, and questions to the game master:
//   node --test tests/telling.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bareWorld, draftOf, finished } from "../src/creation.mjs";
import { Game } from "../src/game.mjs";
import { far } from "../src/ground.mjs";
import { whereabouts } from "../src/ken.mjs";
import { kitNames } from "../src/kits.mjs";
import { prompt } from "../src/master.mjs";
import { whereIs } from "../src/people.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { isToMaster, noLines, soundHere } from "../src/telling.mjs";
import { look, view } from "../src/view.mjs";
import { content, faults } from "./check.mjs";

const DAY = 1440, copy = (x) => structuredClone(x), [MAREN, BRAM, GIDEON, TAMSIN, HUCK] = ["Maren Holt", "Bram Cobble", "Gideon Ash", "Tamsin Reed", "Huck Briar"];
const world = (name, seed, asked = {}) => { const made = { kit: name, mix: {}, also: [] }, d = draftOf({ begins: "town", you: { name: "Ana Paz" }, ...asked }); return JSON.parse(JSON.stringify(finished(made, d, bareWorld(made, d, seed), null, null, seed))); };
const calm = (g) => { Object.assign(g.S, { coming: null, sent: null, pending: [], foe: null }); g.asides = []; };
function game(seed = 7, hour = 10) { const g = new Game(copy(content), seed); g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 }; g.S.min = 3 * DAY + hour * 60; for (const { name } of g.first.people) Object.assign(g.S.people[name], { hurt: 0, post: null, errand: null, leftFor: null }); g.S.tame = []; calm(g); return g; }
const put = (g, name, node) => { g.S.people[name].post = { node, until: g.S.min + DAY }; }, doorOf = (g, kind) => g.ground.settle(g.ground.door(g.ground.ofKind(kind)[0])), hallOf = (g, kind) => g.ground.hall(g.ground.ofKind(kind)[0]).id;
const away = (g, ...not) => { for (const p of g.first.people) if (!not.includes(p.name)) put(g, p.name, { room: hallOf(g, "watermill") }); };
/** Everything that may be heard where the player stands, over a good many turns. */
const heard = (g) => { const out = new Set(); for (let i = 0; i < 90; i++) { g.S.turn++; const x = soundHere(g, scene(g)); if (x) out.add(x.text); } return [...out]; };
const say = (telling, more = {}) => async () => ({ answer: { needs: [], can: "yes", why: "", telling, gist: "They spoke.", changes: [], ...more } });

test("a workplace is only heard while somebody is at work in it, and an inn while there is company", () => {
  const g = game(); away(g); g.arrive({ at: doorOf(g, "smithy") }, 0); calm(g); assert.ok(!heard(g).some((x) => /hammer/.test(x)), "nobody is at the smithy"); put(g, GIDEON, { room: hallOf(g, "smithy") }); assert.ok(heard(g).some((x) => /hammer/.test(x)));
  put(g, GIDEON, { at: g.S.node.at }); assert.ok(!heard(g).some((x) => /hammer/.test(x)), "the smith stands before the player"); put(g, GIDEON, { room: hallOf(g, "smithy") }); g.S.people[GIDEON].hurt = 3; assert.ok(!heard(g).some((x) => /hammer/.test(x)));
  const h = game(7, 20); away(h); h.arrive({ at: doorOf(h, "inn") }, 0); calm(h); put(h, BRAM, { room: hallOf(h, "inn") }); assert.ok(!heard(h).some((x) => /voices from the inn/.test(x)), "one man does not talk to himself"); put(h, HUCK, { room: hallOf(h, "inn") }); assert.ok(heard(h).some((x) => /voices from the inn/.test(x)));
});

test("a sound comes from where it is made, seldom, and not the same again and again", () => {
  const g = game(); away(g); put(g, GIDEON, { room: hallOf(g, "smithy") }); g.arrive({ at: g.ground.settle([doorOf(g, "smithy")[0] + 20, doorOf(g, "smithy")[1] + 8]) }, 0); calm(g); let n = 0;
  for (let i = 0; i < 90; i++) { g.S.turn++; const s = scene(g), x = soundHere(g, s); if (!x) continue; n++; if (/hammer/.test(x.text)) assert.match(s.where[x.id], /^from the (north|south|east|west)/); assert.match(briefing(g, s, g.weather(), x), /sound: .*It is really there/); g.S.sounds.push(x.text); } assert.ok(n > 0 && n <= 30, String(n)); assert.equal(new Set(g.S.sounds.slice(-3)).size, Math.min(3, g.S.sounds.length));
});

test("in a house one hears whoever else is really in it", () => {
  const g = game(); away(g); const b = g.ground.buildings.find((x) => g.ground.rooms(x).some((r) => r.floor === "u") && x.kind !== "watermill"), hall = g.ground.hall(b), up = g.ground.rooms(b).find((r) => r.floor === "u"); g.arrive({ room: hall.id }, 0); calm(g); assert.ok(!heard(g).some((x) => /overhead/.test(x))); put(g, MAREN, { room: up.id }); assert.ok(heard(g).some((x) => /overhead/.test(x)));
  g.S.min = 3 * DAY + 120; assert.ok(!heard(g).some((x) => /overhead/.test(x)), "people sleep");
});

test("every kit has its sounds in both languages, and nothing is left unsaid in them", () => {
  for (const name of kitNames()) { const g = new Game(world(name, 3, { language: "es" }), 3); g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 }; g.S.min = 3 * DAY + 660; let n = 0; for (const b of g.ground.buildings.slice(0, 5)) { g.arrive({ at: g.ground.settle(g.ground.door(b)) }, 0); calm(g); for (const x of heard(g)) { n++; assert.doesNotMatch(x, /sound\.|\{|undefined/, x); } } assert.ok(n, name); }
});

test("somebody asked after another says what they see, what they expect, or that they do not know", () => {
  const g = game(); away(g); const at = doorOf(g, "inn"); g.S.bonds = { ...g.S.bonds, feel: { [MAREN]: { [TAMSIN]: 14 } }, kin: [] }; put(g, MAREN, { at }); put(g, BRAM, { at }); g.arrive({ at }, 0); calm(g); g.S.known.people.push(TAMSIN);
  const text = (words) => briefing(g, scene(g, words), g.weather(), null); assert.doesNotMatch(text("Good morning."), /asked where/); let told = text("Have you seen Tamsin?");
  assert.match(told, /Maren Holt[^\n]*asked where Tamsin Reed is: has not seen Tamsin Reed today; knows their ways, and would look for them at the [^;]+ at this hour, but does not know it/); assert.match(told, /Bram Cobble[^\n]*supposes that they are at the/); assert.doesNotMatch(told, /asked where Tamsin Reed is[^;\n]*watermill/, "where she really is, nobody knows");
  const near = [[14, 0], [0, 14], [-14, 0], [0, -14], [10, 10], [-10, 10]].map((d) => g.ground.settle([at[0] + d[0], at[1] + d[1]])).find((p) => far(p, at) > 9 && g.ground.heights.sees(at, p, 1.7)); put(g, TAMSIN, { at: near }); const s = scene(g, "Where is Tamsin Reed?"); if (!s.people.some((i) => s.ids[i].name === TAMSIN)) assert.match(whereabouts(g, s, BRAM, TAMSIN), /can see Tamsin Reed from here, \{e\d+\}/);
  put(g, TAMSIN, { room: hallOf(g, "watermill") }); g.S.people[TAMSIN].isAway = true; const z = scene(g, "Tamsin?"); assert.match(whereabouts(g, z, MAREN, TAMSIN), /has missed Tamsin Reed/); assert.match(whereabouts(g, z, BRAM, TAMSIN), /has not seen Tamsin Reed about lately/); delete g.S.people[TAMSIN].isAway; g.S.people[TAMSIN].hurt = 4; assert.match(whereabouts(g, scene(g), BRAM, TAMSIN), /wonders at it/); assert.ok(whereIs(g, MAREN));
});

test("a no follows from why, goes round, and does not begin as the last ones did", () => {
  const g = game(); away(g); g.arrive({ at: doorOf(g, "smithy") }, 0); calm(g); const alone = noLines(g, scene(g)); assert.doesNotMatch(alone, /somebody here|whoever it concerns|people will not have it: null/); assert.match(alone, /it is locked, shut, too heavy or barred: \w/); assert.match(alone, /Never tell of the player pausing/);
  put(g, MAREN, { at: g.S.node.at }); g.S.turn = 5; const ways = new Set(); let last = ""; for (let i = 0; i < 8; i++) { const s = scene(g); const [first] = noLines(g, s).split("\n"); assert.notEqual(first, last); last = first; ways.add(first); g.S.story.push({ n: g.S.turn, min: g.S.min, action: "x", telling: `You reach for the rope number ${i} and there is none to be had.`, can: "no", gist: "", place: "", people: [] }); }
  assert.ok(ways.size >= 5); const text = prompt(g, scene(g), "FACTS", "I jump", null); assert.match(text, /It was last said like this, so begin and end otherwise: .*You reach for the rope number 7…/); assert.match(text, /THE LAST ONES BEGAN LIKE THIS.*rope number 7"/); assert.doesNotMatch(text, /undefined|: null$/m);
});

test("the game master can be asked something, and nothing happens in the story", async () => {
  const g = game(); away(g, BRAM); put(g, BRAM, { at: doorOf(g, "inn") }); g.arrive({ at: doorOf(g, "inn") }, 0); calm(g); g.S.known.people.push(BRAM); g.S.pending = []; const before = copy(g.S); let got = "";
  await g.turn("Gamemaster, have I met Willa yet?", async (text) => { got = text; return { answer: { telling: "No, not yet." } }; }); const t = g.S.story.at(-1); assert.ok(t.isAside); assert.equal(t.telling, "No, not yet."); assert.equal(t.action, "Gamemaster, have I met Willa yet?"); assert.equal(g.S.min, before.min); assert.deepEqual([g.S.people, g.S.carried, g.S.events, g.S.met], [before.people, before.carried, before.events, before.met]); assert.deepEqual(faults(g), []); assert.ok(look(g).story.some((x) => x.telling === "No, not yet."));
  // It is told nothing that the player does not know.
  assert.match(got, /Bram Cobble/); for (const p of g.data.people) if (!g.S.known.people.includes(p.name)) assert.ok(!got.includes(p.name), p.name); for (const e of g.S.events) if (e.heard === null) assert.ok(!got.includes(e.text)); for (const f of g.data.factions) if (!g.S.known.factions.includes(f.name)) assert.ok(!got.includes(f.name)); assert.doesNotMatch(got, /SECRET|Private wish|undefined|\[object/); if (g.S.thing) assert.ok(!got.includes(g.S.thing.how));
  // The next telling knows nothing of it, and it can be taken back.
  let next = ""; await g.turn("Hello, Bram.", async (text) => { next = text; return say('"Morning."')(); }); assert.doesNotMatch(next, /No, not yet/); g.undo(); g.undo(); assert.equal(g.S.story.length, before.story.length); await assert.rejects(g.turn("GM: well?", async () => ({ answer: {} })), /./); assert.equal(g.S.story.length, before.story.length);
  g.S.foe = { who: BRAM, faction: null, at: copy(g.S.node), until: g.S.min + 60, isMine: true }; await g.turn("Game master, how do I run?", async () => ({ answer: { telling: "Walk away." } })); assert.equal(g.S.wounds, 0, "nobody strikes meanwhile"); assert.ok(view(g).foe);
});

test("only what is said to the game master is taken for it, in both languages", () => {
  const g = game(), es = new Game(world("medieval", 3, { language: "es" }), 3); for (const x of ["Gamemaster, do I have a letter for Corin?", "game master: what day is it", "GM, who is Vane?", "Hey GM, remind me", "Hey, GM, what day is it?", "GM what am I carrying", "Narrator what time is it?"]) assert.ok(isToMaster(g, x), x); for (const x of ["I ask the game master of the inn", "I look for the narrator", "Good morning, Bram", "Dmitri, come here", '"Narrator, read on," I say', "Narrator and friends gather"]) assert.ok(!isToMaster(g, x), x);
  for (const x of ["Máster, ¿ya conozco a Willa?", "Oye, narrador, ¿qué llevo?", "Director de juego: ¿qué día es?", "¿Game master?", "Oye máster qué llevo?", "¿Narrador qué llevo?"]) assert.ok(isToMaster(es, x), x); for (const x of ["Maestro, enséñeme a forjar", "Le pregunto al narrador", '"Narrador, sigue leyendo", le digo', "Buenos días"]) assert.ok(!isToMaster(es, x), x);
});

test("what a second reader found of the telling", async () => {
  // A question leaves the next dice, an offer and a waiting visitor as they were.
  const g = game(); away(g, BRAM); put(g, BRAM, { at: doorOf(g, "inn") }); g.arrive({ at: doorOf(g, "inn") }, 0); calm(g); g.S.trip = { building: g.ground.buildings[0].id, canGo: true, line: ["trip.road"] }; g.S.coming = { stage: 0, who: HUCK, faction: g.factionOf(HUCK), ask: { kind: "help", text: "to ask" }, isQuiet: false, from: null }; const was = copy(g.S), dice = scene(g).dice; g.S.story.push({ n: g.S.turn - 0.5, min: 0, action: "x", telling: "You wait.", gist: "SECRET ENTRANCE under the mound", can: "yes", place: "", people: [] });
  let got = ""; await g.turn("GM, what time is it?", async (t) => { got = t; return { answer: { telling: "Ten." } }; }); assert.deepEqual(scene(g).dice, dice); assert.deepEqual([g.S.trip, g.S.coming, g.S.turn], [was.trip, was.coming, was.turn]); assert.doesNotMatch(got, /SECRET ENTRANCE/); assert.match(got, /You wait\./); assert.ok(g.S.story.at(-1).n > g.S.story.at(-2).n && g.S.story.at(-1).n < g.S.turn); assert.ok(look(g).story.at(-1).isAside);
  // Two letters that look alike, of which one is carried.
  const [a, b] = g.data.factions.map((f) => f.name); g.S.letters.push({ item: "a letter for X", to: BRAM, from: a, says: "", min: 0 }, { item: "a letter for X", to: BRAM, from: b, says: "", min: 0 }); g.S.carried.push("a letter for X"); await g.turn("GM, what letters?", async (t) => { got = t; return { answer: { telling: "One." } }; }); assert.match(got, new RegExp(`a letter to Bram Cobble, still carried, from one of these, and there is no telling which: ${a}, ${b}`)); g.S.carried.push("a letter for X"); await g.turn("GM, what letters?", async (t) => { got = t; return { answer: { telling: "Two." } }; }); assert.equal(got.match(/a letter to Bram Cobble from [^,]+, still carried/g).length, 2);
  // Names with a hyphen or an apostrophe.
  const parts = copy(content), p = parts.data.people.find((x) => x.name === HUCK); const renamed = JSON.parse(JSON.stringify(parts).replaceAll(HUCK, "Ah-Ying O'Dell")); assert.ok(p); renamed.data.bonds = { feel: [[MAREN, "Ah-Ying O'Dell", 15]] }; const h = new Game(renamed, 7); h.S.min = 3 * DAY + 600; put(h, MAREN, { at: doorOf(h, "inn") }); h.S.people["Ah-Ying O'Dell"].post = { node: { room: hallOf(h, "watermill") }, until: h.S.min + DAY }; h.arrive({ at: doorOf(h, "inn") }, 0); calm(h); await h.turn("Where is Ah-Ying?", say('"Not here."')); assert.match(briefing(h, scene(h, "Where is Ah-Ying?"), h.weather(), null), /asked where Ah-Ying O'Dell is/);
  // Knowing of somebody is not knowing that they are dead.
  const k = game(); away(k, BRAM); put(k, BRAM, { at: doorOf(k, "inn") }); k.arrive({ at: doorOf(k, "inn") }, 0); k.S.people[TAMSIN].hurt = 4; const event = { min: k.S.min - DAY, who: "you", about: TAMSIN, kind: "deed", loud: true, faction: null, heard: 0, building: k.ground.buildings[0].id, text: "x" }; k.S.events.push({ ...event, n: k.S.events.length + 1 }); assert.match(whereabouts(k, scene(k), BRAM, TAMSIN), /wonders at it/); k.S.events.push({ ...event, n: k.S.events.length + 1, isDeath: true }); assert.match(whereabouts(k, scene(k), BRAM, TAMSIN), /knows that Tamsin Reed is dead/);
  const old = game(); away(old, BRAM); put(old, BRAM, { at: doorOf(old, "inn") }); old.arrive({ at: doorOf(old, "inn") }, 0); old.S.people[TAMSIN].hurt = 4; old.S.events.push({ ...event, n: old.S.events.length + 1, text: old.say.fill(old.story.deeds.killed, { you: "the surveyor", who: TAMSIN }) }); assert.match(whereabouts(old, scene(old), BRAM, TAMSIN), /knows that Tamsin Reed is dead/, "an older story");
  // A smith at the door hammers nothing.
  const f = game(); away(f); const at = doorOf(f, "smithy"); f.arrive({ at: f.ground.settle([at[0] + 40, at[1]]) }, 0); calm(f); put(f, GIDEON, { at }); assert.ok(!heard(f).some((x) => /hammer/.test(x)));
});

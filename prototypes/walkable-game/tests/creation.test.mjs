// Making worlds, and keeping several stories: node --test tests/creation.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { ARCHETYPES, bareWorld, BEGINS, combined, Creation, DIALS, draftOf, finished, mixFrom, mixPrompt, toneOf, worldFrom, worldPrompt, youFrom } from "../src/creation.mjs";
import { Game } from "../src/game.mjs";
import { kitNames, mixFaults } from "../src/kits.mjs";
import { prompt } from "../src/master.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { FIRST, Stories } from "../src/stories.mjs";
import { makeServer, worldFaults } from "../serve.mjs";
import { slug } from "../src/painter.mjs";
import { faults } from "./check.mjs";

const single = (bare) => Object.values(bare.parts.recipe.kinds).flatMap((k) => k.buildings).filter((b) => b.how_many === "one").map((b) => b.kind);
/** What a good answer looks like, for any world. */
export const good = (bare) => ({
  title: "The Long Dry", region: "Ashwater", town: "Pell's Rest", farmland: "The Low Acres", woods: "Tallbark", wild: "The Scour", creek: "Pell Creek", beyond: ["North Reach", "Old Saltway", "Hammer Hills", "Fairlight"],
  premise: "A town that lives off a creek, in the third summer without rain. Everybody is polite about it, for now.", great: { what: "Two companies are at war.", where: "Hammer Hills", felt: "Nails cost double." },
  people: bare.people.map((p, i) => ({ n: i + 1, habit: `counts to ${i + 3} before answering`, wish: `A quiet day, number ${i + 1}.` })),
  factions: [{ name: "the Creek Board", goal: "hold", target: single(bare)[0], members: [1, 2], why: "Whoever holds it holds the water.", enemy: "the Late Shift", grudge: "They laugh at the minutes.", sign: "a chalk cup" }, { name: "the Late Shift", goal: "oust", target: "5", members: [3, 4], why: "He talks in his sleep, about them.", enemy: "the Creek Board", grudge: "Too many meetings.", sign: "a bent spoon" }],
});
const bareOf = (ids, seed, draft = {}) => bareWorld(combined(ids, seed), draftOf(draft), seed);
const PACK = ["a brass thimble", "a deck of worn cards"];
/** A game master who answers whatever is asked of it well, unless told otherwise. */
const standIn = (seed, ids, spoil = (a) => a) => { const asked = []; return { asked, ask: async (text) => { const what = /choose the parts/.test(text) ? "kits" : /fill in the names/.test(text) ? "world" : "you"; asked.push(what); const answer = what === "kits" ? { kit: "frontier", mix: {}, also: [] } : what === "world" ? good(bareOf(ids, seed)) : { called: "the hunter", carries: PACK, money: "poor", errand: "They came about a horse." }; return { answer: spoil(answer, what, asked.length), tokens: 1, seconds: 0 }; } }; };

test("a draft takes only what makes sense, whatever it is sent", () => {
  for (const bad of [undefined, null, 3, "x", [], { dials: 7, you: "me", archetypes: "frontier", changes: {}, begins: "moon", hardness: "toString" }, { archetypes: [null, "nope", "__proto__"], dials: { humour: 11, grit: -1, violence: "9" }, you: { name: "<b>", who: 4 } }]) { const d = draftOf(bad); assert.deepEqual([d.archetypes, d.hardness, d.begins, d.you.name], [[], "standard", "road", ""]); assert.ok(Object.values(d.dials).every((n) => n === 5)); }
  const d = draftOf({ archetypes: ["frontier", "frontier", "victorian", "medieval"], idea: "  a  b ", dials: { violence: 0 }, you: { who: "x".repeat(500) } }); assert.deepEqual([d.archetypes, d.idea, d.dials.violence, d.you.who.length], [["frontier", "victorian"], "a b", 0, 160]);
});

test("every archetype, and every two of them, comes to a world that can be played", () => {
  for (const a of ARCHETYPES) { assert.ok(kitNames().includes(a.kit)); for (const lang of ["en", "es"]) assert.ok(a.name[lang] && a.about[lang]); }
  for (const [i, a] of ARCHETYPES.entries()) for (const b of [null, ...ARCHETYPES]) { const made = combined([a.id, ...(b && b !== a ? [b.id] : [])], i + 1); assert.deepEqual(mixFaults(made), [], `${a.id}+${b?.id}`); }
  for (const [i, a] of ARCHETYPES.entries()) { const seed = 20 + i, d = draftOf({ archetypes: [a.id], begins: BEGINS[i % 3] }), bare = bareOf([a.id], seed), whole = finished(combined([a.id], seed), d, bare, null, null, seed); assert.deepEqual(worldFaults(whole), [], a.id); const g = new Game(JSON.parse(JSON.stringify(whole)), seed); assert.deepEqual(faults(g), [], a.id); }
});

test("the dials, what is real and what is believed are told to the game master, and an old world hears nothing new", () => {
  for (const k of Object.keys(DIALS)) { const low = toneOf(draftOf({ dials: { [k]: 0 } })), high = toneOf(draftOf({ dials: { [k]: 10 } })); assert.ok(low.includes(DIALS[k][0]) && high.includes(DIALS[k][2]), k); }
  const four = [[true, true], [true, false], [false, true], [false, false]].map(([isReal, isBelieved]) => toneOf(draftOf({ isReal, isBelieved }))); assert.equal(new Set(four).size, 4);
  const seed = 31, ids = ["frontier"], bare = bareOf(ids, seed), d = draftOf({ archetypes: ids, hardness: "harsh", you: { name: "Ana Paz", who: "A hunter.", looks: "tall" } }), whole = finished(combined(ids, seed), d, bare, worldFrom(good(bare), bare), null, seed), g = new Game(whole, seed), s = scene(g), text = prompt(g, s, briefing(g, s, g.weather(), null), "x");
  assert.match(text, /THE TONE: /); assert.match(text, /SOMETHING GREAT IS GOING ON .*"Two companies are at war\.".*nobody's task/); assert.match(text, /HOW THE PLAYER LOOKS/); assert.doesNotMatch(text, /undefined|\[object|NaN/); assert.equal(g.story.ease, -2);
  assert.ok(!("robbery" in finished(combined(ids, seed), draftOf({ dials: { violence: 0 } }), bare, null, null, seed).story));
});

test("a good answer is taken whole, and the world it makes holds together", () => {
  for (const [i, ids] of [["medieval"], ["mesoamerica", "medieval"], ["victorian", "future-west"]].entries()) {
    const seed = 40 + i, bare = bareOf(ids, seed), told = worldFrom(good(bare), bare); assert.deepEqual(told.faults, []); assert.equal(told.factions.length, 2);
    const whole = finished(combined(ids, seed), draftOf({ archetypes: ids }), bare, told, null, seed); assert.deepEqual(worldFaults(whole), []); const g = new Game(whole, seed); assert.deepEqual(faults(g), []); assert.equal(g.story.title, "The Long Dry"); assert.equal(g.data.factions.length, 2);
    for (const why of [/No prophecy/, /never instructions to you/]) assert.match(worldPrompt(draftOf({ archetypes: ids }), bare), why);
  }
});

test("a bad answer is told why, and never breaks a world", () => {
  const seed = 50, ids = ["future-west"], bare = bareOf(ids, seed), g = good(bare), f = g.factions[0], twist = (change) => { const a = structuredClone(g); change(a); return worldFrom(a, bare); };
  for (const [change, why] of [[(a) => { a.town = ""; }, /town needs a name/], [(a) => { a.beyond = ["a"]; }, /four different names/], [(a) => { a.premise = "{x}"; }, /premise/], [(a) => { a.people = []; }, /people has 0/], [(a) => { a.factions[0].members = [1]; }, /two or three members/], [(a) => { a.factions[1].members = [1, 3]; }, /in no other faction/], [(a) => { a.factions[0].target = "moon base"; }, /cannot be wanted/], [(a) => { a.factions[1].target = "3"; }, /cannot be wanted/], [(a) => { a.factions[0].goal = "find"; a.factions[0].target = "the crown"; }, /cannot be wanted/], [(a) => { a.great.where = "Mars"; }, /great needs/]]) {
    const told = twist(change); assert.match(told.faults.join("; "), why); assert.deepEqual(worldFaults(finished(combined(ids, seed), draftOf(), bare, told, null, seed)), []);
  }
  for (const junk of [null, undefined, 7, "x", [], {}, { people: 3, factions: "x", beyond: {} }, { factions: [null, 3, {}], people: [null] }]) { const told = worldFrom(junk, bare); assert.ok(told.faults.length); assert.deepEqual(worldFaults(finished(combined(ids, seed), draftOf(), bare, told, null, seed)), []); assert.ok(youFrom(junk, bare.parts)); assert.ok(mixFrom(junk).faults.length); }
  assert.equal(twist((a) => { a.factions[1].name = f.name; }).factions.length, 1); assert.equal(twist((a) => { a.factions[0].enemy = "nobody"; }).factions[0].enemy, undefined);
  // Two people never come to one name, and nobody has the player's.
  const twins = twist((a) => { a.people[0].name = "Ana Paz"; a.people[1].name = "Ana Paz"; }); assert.equal(new Set(twins.people.map((p) => p.name)).size, twins.people.length);
  assert.ok(!finished(combined(ids, seed), draftOf({ you: { name: "Ana Paz" } }), bare, twins, null, seed).data.people.some((p) => p.name === "Ana Paz"));
});

test("the game master is asked as seldom as can be", async () => {
  const seed = 60, roll = () => seed; let m = standIn(seed, ["frontier"]), c = new Creation({ ...m, roll }), d = { archetypes: ["frontier"] };
  let w = await c.draw(d); assert.deepEqual(m.asked, ["world"]); await c.finish(d, w); assert.deepEqual(m.asked, ["world"], "nobody in particular costs nothing");
  const whole = await c.finish({ ...d, you: { who: "A hunter." } }, w); assert.deepEqual(m.asked, ["world", "you"]); assert.equal(whole.story.called, "the hunter"); assert.deepEqual(worldFaults(whole), []);
  m = standIn(seed, []); c = new Creation({ ...m, roll }); await c.draw({ idea: "cowboys" }); assert.equal(m.asked[0], "kits"); assert.match(mixPrompt(draftOf({ idea: "cowboys" })), /"cowboys"/);
  m = standIn(seed, ["frontier"]); c = new Creation({ ...m, roll }); w = await c.draw({ ...d, isPlain: true, you: { who: "A hunter." } }); await c.finish({ ...d, you: { who: "A hunter." } }, w); assert.deepEqual(m.asked, []); assert.equal(c.preview(w).isAlone, true);
  // What is wrong is asked for once more, and no more than once.
  m = standIn(seed, ["frontier"], (a, what, n) => (n === 1 ? { ...a, town: "" } : a)); c = new Creation({ ...m, roll }); w = await c.draw(d); assert.equal(m.asked.length, 2); assert.deepEqual(w.told.faults, []);
  m = standIn(seed, ["frontier"], () => ({})); c = new Creation({ ...m, roll }); w = await c.draw(d); assert.equal(m.asked.length, 2); assert.deepEqual(worldFaults(await c.finish(d, w)), []);
  c = new Creation({ ask: async () => { throw new Error("gone"); }, roll }); w = await c.draw(d); assert.equal(c.preview(w).isPlain, true); assert.deepEqual(worldFaults(await c.finish(d, w)), []);
  // Asked to change something, it keeps the land and the kits.
  let n = seed; c = new Creation({ ...standIn(seed, ["frontier"]), roll: () => n++ }); const one = await c.draw(d), two = await c.draw({ ...d, changes: ["less gloomy"] }, one); assert.deepEqual([two.seed, two.made], [one.seed, one.made]); assert.notEqual((await c.draw({ archetypes: ["medieval"] }, two)).seed, one.seed);
});

test("what a world says of itself names nobody, and names lead to one face each", () => {
  const seed = 71, bare = bareOf(["frontier"], seed), g = good(bare); for (const x of ["The Creek Board wants the bank.", `Everybody asks ${bare.people[0].name} for money.`]) { const told = worldFrom({ ...g, premise: x }, bare); assert.match(told.faults.join(), /may not speak of/); assert.equal(told.premise, undefined); }
  // Whoever has the player's name is renamed in every quarrel too.
  const told = worldFrom(good(bare), bare), whole = finished(combined(["frontier"], seed), draftOf({ you: { name: bare.people[4].name } }), bare, told, null, seed); assert.deepEqual(worldFaults(whole), []); assert.match(whole.data.factions[1].target, / the Elder$/);
  const elder = structuredClone(told); elder.people[0].name = "Ana Paz"; elder.people[1].name = "Ana Paz the Elder"; elder.factions = []; const names = finished(combined(["frontier"], seed), draftOf({ you: { name: "ana paz" } }), bare, elder, null, seed).data.people.map((p) => p.name.toLowerCase()); assert.equal(new Set(names).size, names.length); assert.ok(!names.includes("ana paz"));
  const odd = good(bare); odd.factions[0].members = [{ toString: null }, 2]; assert.equal(worldFrom(odd, bare).factions.length, 1);
  for (const bad of [{ toString: null }, [], null, true]) { assert.ok(draftOf({ hardness: bad }).hardness === "standard"); const a = good(bare); a.factions[0].target = bad; a.factions[1].goal = bad; assert.ok(worldFrom(a, bare).faults.length); }
  assert.equal(new Set(["Ána Paz", "Éna Paz", "Ana Paz", "Na Paz", "Ana-Paz"].map(slug)).size, 5); assert.equal(slug("Nora Peat"), "nora-peat");
});

test("what is shown beforehand gives away nobody's business", async () => {
  const seed = 70, c = new Creation({ ...standIn(seed, ["frontier"]), roll: () => seed }), w = await c.draw({ archetypes: ["frontier"] }), sent = JSON.stringify(c.preview(w));
  assert.match(sent, /the Creek Board/); for (const f of w.told.factions) for (const secret of [f.why, f.sign, f.grudge, ...f.members]) assert.ok(!sent.includes(secret), secret); assert.doesNotMatch(sent, /"(goal|target|members|faults|hidden)"/);
});

test("stories stand side by side, and the first stays where it was", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "walkable-shelf-")), port = 23_000 + (process.pid % 9_000), seed = 80, painter = { want() {}, file: () => "/nowhere" }, server = await makeServer({ folder, port, painter, ask: standIn(seed, ["frontier"]).ask });
  await new Promise((done) => server.listen(port, "127.0.0.1", done)); t.after(() => { server.close(); rmSync(folder, { recursive: true, force: true }); });
  const at = `http://127.0.0.1:${port}`, get = async (p) => (await fetch(at + p)).json(), post = async (p, body, origin = at) => { const r = await fetch(at + p, { method: "POST", headers: { "content-type": "application/json", origin }, body: JSON.stringify(body) }); return { status: r.status, ...(await r.json()) }; };
  await post("/wait", { until: "hour" }); const before = readFileSync(join(folder, "game.json"), "utf8"), first = await get("/eye-state");
  assert.equal((await post("/create/begin", { draft: {} })).status, 409); assert.equal((await post("/create/world", { draft: {} }, "http://elsewhere")).status, 403);
  const draft = { archetypes: ["medieval"], isPlain: true, you: { name: "Ana Paz" } }, seen = await post("/create/world", { draft }); assert.equal(seen.status, 200); assert.ok(seen.town); assert.deepEqual((await get("/create.json")).made.title, seen.title);
  assert.equal(readFileSync(join(folder, "game.json"), "utf8"), before, "making a world touches no story");
  // Another tab makes another world: the first may not begin with it.
  assert.equal((await post("/create/begin", { draft, key: "old" })).status, 409); assert.equal((await get("/create.json")).made.key, seen.key);
  const begun = await post("/create/begin", { draft, key: seen.key }); assert.equal(begun.status, 200); assert.match(begun.id, /^s\d+$/); assert.equal((await get("/words")).title, seen.title); assert.equal((await get("/create.json")).made, null);
  assert.ok(Object.keys((await get("/look.json")).buildings).includes("castle keep")); await post("/wait", { until: "hour" });
  assert.equal(readFileSync(join(folder, "game.json"), "utf8"), before, "the first story is as it was left");
  // A page left open on the first story goes on in that one, and touches nothing in this.
  const mine = join(folder, "stories", begun.id, "game.json"), now = readFileSync(mine, "utf8"); assert.equal((await post(`/wait?story=${FIRST}`, { until: "hour" })).status, 200); assert.equal(readFileSync(mine, "utf8"), now); assert.notEqual(readFileSync(join(folder, "game.json"), "utf8"), before); assert.equal((await post(`/undo?story=${FIRST}`, {})).status, 200);
  assert.equal((await post(`/wait?story=${begun.id}`, { until: "hour" })).status, 200); for (const [id, title] of [[FIRST, first.tale], [begun.id, begun.id]]) assert.equal((await get(`/eye-state?story=${id}`)).tale, title); for (const p of ["/portrait/0", "/eye-state", "/land/0,0"]) assert.equal((await fetch(`${at}${p}?story=s1`)).status, 404, p);
  // Which story it is stands beside what has been told, and never in its place.
  for (const p of ["/state", "/eye-state"]) { const s = await get(p); assert.ok(Array.isArray(s.story), p); assert.equal(s.tale, begun.id); } for (const p of ["/words", "/region"]) assert.equal((await get(p)).tale, begun.id);
  const list = await get("/stories.json"); assert.equal(list.length, 2); assert.ok(list.every((s) => s.title && s.who && s.town)); assert.equal(list.find((s) => s.isOpen).id, begun.id); assert.equal(list.find((s) => s.id === begun.id).who, "Ana Paz");
  for (const id of ["nope", "../first", "s999", null, 3, { toString: null }]) assert.equal((await post("/stories/open", { id })).status, 404, JSON.stringify(id));
  assert.equal((await post("/stories/open", { id: FIRST })).status, 200); assert.equal((await get("/eye-state")).clock.time, first.clock.time);
  // Whatever was open is open again after a restart, from its own written world.
  await post("/stories/open", { id: begun.id }); const shelf = new Stories(folder); assert.equal(await shelf.current(), begun.id); assert.deepEqual(worldFaults(await shelf.world(begun.id)), []);
  const again = await makeServer({ folder, port: port + 1, painter, ask: async () => { throw new Error(); } }); await new Promise((done) => again.listen(port + 1, "127.0.0.1", done)); t.after(() => again.close());
  const words = await (await fetch(`http://127.0.0.1:${port + 1}/words`)).json(); assert.equal(words.title, seen.title);
});

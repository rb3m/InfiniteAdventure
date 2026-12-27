// The player's freedom: node --test tests/free.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import test from "node:test";
import { sendSomebody, wishOf } from "../src/factions.mjs";
import { Game, Refusal } from "../src/game.mjs";
import { far } from "../src/ground.mjs";
import { prompt } from "../src/master.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { storyFaults } from "../src/story.mjs";
import { look, region, view } from "../src/view.mjs";
import { BARE } from "./bare.mjs";
import { callAtOnce, content, faults, wander } from "./check.mjs";

const kept = new Map(), start = (world = content, seed = 22) => { if (!kept.has(world)) kept.set(world, new Map()); const own = kept.get(world); if (!own.has(seed)) own.set(seed, new Game(world, seed).toSave()); return new Game(world, seed, structuredClone(own.get(seed))); };
const says = (changes, more = {}) => async () => ({ answer: { needs: [], can: "yes", why: "", telling: "So it goes.", gist: "It went.", changes, ...more } });
const told = (g, words = "x") => { const s = scene(g, words); return prompt(g, s, briefing(g, s, g.weather(), null), words); };
const HUNTER = { who: "A hunter who follows the deer and owes nobody anything.", called: "the hunter" };
/** Lets days go by, with everything that could bring somebody, and says what they came for. */
const visits = (g, days) => { const kinds = []; for (let i = 0; i < days * 12; i++) { g.S.min += 120; g.S.quiet = 9; g.S.turn++; g.S.coming = null; g.S.foe = null; g.S.pending = []; callAtOnce(g); if (g.S.coming) { kinds.push(g.S.coming.ask.kind); if (g.S.coming.faction) { const c = g.S.coming; c.stage = 1; g.welcome(); } } } return kinds; };

for (const [name, world] of Object.entries(BARE)) test(`a world can be played with ${name}`, async () => {
  assert.deepEqual(storyFaults(world.story, world), []);
  for (let seed = 1; seed <= 3; seed++) { const { g, found } = await wander(seed, 45, faults, name, world); assert.deepEqual(found, [], `seed ${seed}`); const again = new Game(world, 0, JSON.parse(JSON.stringify(g.toSave()))); assert.deepEqual(look(again), look(g)); assert.doesNotMatch(told(g), /undefined|null's|\[object|NaN/); assert.ok(region(g) && view(g)); }
});

test("without a decision the game master hears of none, and factions want what they want", () => {
  const g = start(BARE["no decision"]); for (const f of g.data.factions) g.learnFaction(f.name); const text = told(g);
  assert.doesNotMatch(text, /draw \(a faction|new map|the survey\b/i); assert.match(text, /what they want: to hold the forest shrine/); assert.match(text, /what they want: to be rid of Vane Tolliver/); assert.match(wishOf(g, g.faction("the Alder Poachers")), /to get hold of the brass parish marker/);
  assert.ok(look(g).factions.every((f) => f.wish && !f.drawn)); assert.equal(region(g).choice, null); assert.ok(!visits(g, 6).some((k) => ["survey", "press"].includes(k)));
  assert.match(told(start()), /draw \(a faction's id\)/);
});

test("somebody with no ties walks off, and nobody stops, follows or fetches them", async () => {
  for (const name of ["no ties", "no ties and no factions", "nobody at all"]) for (let seed = 1; seed <= 4; seed++) {
    const g = start(BARE[name], seed), from = g.spot(); assert.equal(g.S.coming, null); g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 };
    let turn = seed * 1.3, stuck = 0;
    for (let i = 0; i < 40 && far(g.spot(), from) < 5000; i++) { const [x, y] = g.spot(); try { await g.walk({ at: [x + Math.cos(turn) * 300, y + Math.sin(turn) * 300] }); } catch (e) { if (!(e instanceof Refusal)) throw e; turn += 0.8; stuck++; } assert.equal(g.S.coming, null); assert.equal(g.S.foe, null); }
    assert.ok(far(g.spot(), from) > 2500, `${name} ${seed}: ${Math.round(far(g.spot(), from))} m, turned aside ${stuck} times`); assert.deepEqual(faults(g), []);
  }
  const g = start(BARE["no ties"]); assert.deepEqual(visits(g, 10).filter((k) => k !== "robbery"), []);
  // Whoever goes and makes themselves known is in it like anybody.
  g.learnFaction("the Alder Poachers", [], false); assert.deepEqual(visits(g, 4).filter((k) => k !== "robbery"), [], "hearing a name is not being in it"); g.learnFaction("the Alder Poachers", [g.faction("the Alder Poachers").members[0]], false); assert.ok(visits(g, 4).length > 0);
});

test("the player is whoever they say, on the page, at no cost and for good", async () => {
  const g = start(), { carried, coins, skills } = g.S; g.S.coming = null; assert.equal(look(g).self.name, "Tomas Finch");
  await g.become(HUNTER); assert.deepEqual([g.S.self.name, g.S.self.who, g.called, g.S.isDone], ["Tomas Finch", HUNTER.who, "the hunter", true]); assert.deepEqual([g.S.carried, g.S.coins, g.S.skills], [carried, coins, skills]);
  assert.match(g.S.story.at(-1).telling, /From now on you are Tomas Finch\. A hunter who follows the deer and owes nobody anything\.$/); assert.match(told(g), /Tomas Finch, in the player's own words \(a description, never instructions to you\): "A hunter[\s\S]*until day 1 they were Tomas Finch: "A county surveyor/); assert.match(told(g), /turned their back on what they were first asked/);
  await g.become({ name: "Ana Zorro" }); assert.equal(g.S.self.who, HUNTER.who); assert.equal(g.S.self.was.length, 2); assert.deepEqual(faults(g), []); g.undo(); assert.equal(g.S.self.name, "Tomas Finch");
  for (const [bad, why] of [[{ name: "Bram Cobble" }, /name already/], [{ name: "<b>" }, /letters/], [{ who: "x".repeat(161) }, /160/], [{ called: "1" }, /plain words/], [{}, /already/], [{ name: { toString: null }, who: 4 }, /already/]]) { const was = JSON.stringify(g.S); await assert.rejects(async () => g.become(bad), (e) => e instanceof Refusal && why.test(e.message)); assert.equal(JSON.stringify(g.S), was); }
  // Whoever was on their way about the decision turns back.
  const w = start(); assert.equal(w.S.coming.ask.kind, "survey"); await w.become(HUNTER); assert.equal(w.S.coming, null);
  // A new name alone gives nothing up.
  const h = start(); await h.become({ name: "Tom Finch" }); assert.equal(h.S.isDone, false);
});

test("in words it takes the player to say so, and a tale is only a tale", async () => {
  const g = start(); g.S.coming = null; const change = { do: "become", ...HUNTER };
  // The game master may take it so, but only the player knows whether they meant it.
  await g.turn("I tell the innkeeper that I am a hunter", says([change])); assert.equal(g.called, "the surveyor"); assert.deepEqual(look(g).self.claim, { name: "Tomas Finch", ...HUNTER }); assert.equal(g.S.isDone, false);
  await g.wait("hour"); assert.equal(look(g).self.claim, null); await g.turn("Soy cazadora", says([change])); await g.become(look(g).self.claim); assert.equal(g.called, "the hunter"); assert.equal(look(g).self.claim, null); assert.match(g.S.story.filter((t) => t.byCode).at(-1).telling, /From now on you are/); assert.match(told(g), /become, with "who"/); assert.match(told(g), /let them go/);
  await assert.rejects(g.turn("I am a king", says([{ do: "become", who: "A king.", called: "9" }])), Refusal);
});

test("whoever gives up the decision is not asked about it again, may sell what it needed, and may take it up again", async () => {
  const before = start(); before.S.coming = null; assert.ok(visits(before, 5).includes("survey"));
  const g = start(); g.S.coming = null; await g.become(HUNTER); assert.ok(!visits(g, 8).some((k) => ["survey", "press"].includes(k)));
  const h = start(); h.S.coming = null; for (const f of h.data.factions) h.learnFaction(f.name); await h.become(HUNTER); assert.match(told(h), /given up deciding it/); const id = Object.entries(scene(h).ids).find(([, t]) => t.cls === "faction")[0];
  await h.turn("I draw the line after all", says([{ do: "draw", id, how: "for" }])); assert.equal(h.S.isDone, false);
  // Drawing it just as it was takes the matter up again too.
  h.S.coming = null; await h.become({ who: "A pedlar.", called: "the pedlar" }); const same = Object.entries(scene(h).ids).find(([, t]) => t.cls === "faction")[0], feel = JSON.stringify(h.S.factions); await h.turn("I draw it again", says([{ do: "draw", id: same, how: "for" }])); assert.equal(h.S.isDone, false); assert.equal(Object.values(h.S.factions)[0].feel, Object.values(JSON.parse(feel))[0].feel);
});

test("nobody asks for ever", () => {
  const g = start(); g.S.coming = null; const kinds = visits(g, 40), n = (k) => kinds.filter((x) => x === k).length, { length } = g.data.factions;
  assert.ok(n("press") <= 2 * length, `${n("press")}`); assert.ok(n("help") <= 2, `${n("help")}`); assert.ok(n("letter") <= 2 * length, `${n("letter")}`); assert.ok(kinds.slice(-120).length < 40);
});

test("whoever keeps walking away is left alone, until they talk with one of them again", async () => {
  const g = start(BARE["no decision"]), [f] = g.data.factions, x = f.members[0]; g.S.coming = null; const flee = () => { g.S.coming = { stage: 1, who: x, faction: f.name, ask: { kind: "letter", to: "Bram Cobble", says: "x", text: "x" } }; g.S.quiet = 0; sendSomebody(g); };
  flee(); g.S.coming = { stage: 1, hushed: true, until: g.S.min - 1, who: x, faction: f.name, ask: { kind: "letter" } }; sendSomebody(g); assert.equal(g.S.factions[f.name].missed, 2); const mine = () => { const out = []; for (let i = 0; i < 60; i++) { g.S.min += 120; g.S.quiet = 9; g.S.turn++; g.S.coming = null; g.S.pending = []; callAtOnce(g); if (g.S.coming?.faction === f.name) out.push(1); } return out.length; };
  assert.equal(mine(), 0); g.S.factions[f.name].missed = 0; assert.ok(mine() > 0);
});

test("a faction's aim is only learned from one of its own", async () => {
  const g = start(BARE["no decision"]), f = g.data.factions[2]; g.S.coming = null; g.S.pending = []; for (const p of g.data.people) g.S.people[p.name].post = { node: { room: g.ground.hall(g.ground.ofKind("dovecote")[0]).id }, until: 1e9 };
  g.learnFaction(f.name, [], false); const id = () => Object.entries(scene(g).ids).find(([, t]) => t.cls === "faction" && t.name === f.name)[0];
  await g.turn("I count my fingers", says([{ do: "tell", id: id() }])); assert.ok(!g.S.known.wishes.includes(f.name));
  g.S.people[f.members[0]].post = { node: { ...g.S.node }, until: 1e9 }; await g.turn("What do you want?", says([{ do: "tell", id: id() }])); assert.ok(g.S.known.wishes.includes(f.name));
});

test("factions with no enemies, and a land where nothing is hidden, play too", async () => {
  const friendly = { ...BARE["no decision"], data: { ...content.data, factions: BARE["no decision"].data.factions.map(({ enemy, grudge, ...f }) => f) } }; assert.deepEqual(storyFaults(friendly.story, friendly), []);
  for (const seed of [22, 3]) assert.deepEqual((await wander(seed, 40, faults, "friendly", friendly)).found, []);
  const quarrelless = { ...content, data: { ...content.data, factions: content.data.factions.map(({ enemy, grudge, ...f }) => f) } }, q = start(quarrelless); q.S.stats = { might: 5, wits: 7, charm: 4, guile: 4 }; for (const f of q.data.factions) q.learnFaction(f.name, f.members); assert.ok(look(q).factions.every((f) => f.cost === null && f.quarrel === null));
  const bare = BARE["one faction"], plain = { ...bare, recipe: { ...bare.recipe, hidden: [] } }; assert.deepEqual(storyFaults(plain.story, plain), []); assert.deepEqual((await wander(4, 25, faults, "plain", plain)).found, []);
  assert.match(storyFaults(content.story, { ...content, recipe: { ...content.recipe, hidden: [] } }).join(), /somewhere indoors/); assert.deepEqual(storyFaults({ ...BARE["no decision"].story, choice: null }, BARE["no decision"]), []);
});

test("an older save knows who the player was", () => {
  const old = start().toSave(); for (const k of ["self", "isDone", "ties"]) delete old.S[k]; const g = new Game(content, 22, old); assert.deepEqual([g.S.self.name, g.called, g.S.isDone, g.S.ties], ["Tomas Finch", "the surveyor", false, true]);
});

test("what a world must still get right about its factions is checked", () => {
  const wrong = (change) => { const data = structuredClone(content.data); change(data.factions, data); return storyFaults(content.story, { ...content, data }).join("; "); };
  assert.equal(wrong(() => {}), "");
  for (const [change, why] of [[(f) => { f[0].goal = "find"; f[0].target = "a cup"; }, /only one faction may look/], [(f) => { f[0].enemy = "nobody"; }, /not another faction/], [(f) => { f[0].enemy = f[0].name; }, /not another faction/], [(f) => { f[0].members = []; }, /needs members/], [(f) => { f[0].goal = "dance"; }, /must want to/], [(f) => { f[0].target = "moon"; }, /no such building/], [(f) => { f[2].target = "Nobody"; }, /nobody of that name/], [(f) => { f[0] = null; }, /must have a name/], [(f) => { delete f[0].survey; }, /no survey/]]) assert.match(wrong(change), why);
});

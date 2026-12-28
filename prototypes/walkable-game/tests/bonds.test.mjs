// What people are to each other, and what they do about it: node --test tests/bonds.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bondFaults, feelingOf, HATE, hearWord, isDearTo, LOVE, loveTold, moveFeeling, namedTies, newBonds, NOTHING, rewriteBonds, stir, wordOf } from "../src/bonds.mjs";
import { bareWorld, draftOf, finished } from "../src/creation.mjs";
import { sendSomebody } from "../src/factions.mjs";
import { Game } from "../src/game.mjs";
import { kitNames } from "../src/kits.mjs";
import { lieAbout } from "../src/masks.mjs";
import { presentAt, whereIs } from "../src/people.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { look, view } from "../src/view.mjs";
import { content, faults } from "./check.mjs";

const DAY = 1440, AGES = { young: 0, middle: 1, old: 2 }, copy = (x) => structuredClone(x);
const world = (name, seed, asked = {}) => { const made = { kit: name, mix: {}, also: [] }, d = draftOf({ begins: "town", you: { name: "Ana Paz" }, ...asked }); return JSON.parse(JSON.stringify(finished(made, d, bareWorld(made, d, seed), null, null, seed))); };
const calm = (g) => { Object.assign(g.S, { coming: null, sent: null, pending: [], foe: null, quiet: 0 }); g.asides = []; };
/** Weirford, with the ties a test wants and no others. `feel` is [[who, whom, number]]. */
function tied(feel, kin = [], more = {}) { const parts = copy(content); parts.data.bonds = { feel, kin }; const g = new Game(parts, 7); Object.assign(g.S, more); g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 }; for (const m of Object.values(g.S.masks)) Object.assign(m, { nature: "plain", heart: null }); g.S.min = 3 * DAY + 600; for (const { name } of g.first.people) Object.assign(g.S.people[name], { hurt: 0, post: null, errand: null, feel: 0, leftFor: null }); calm(g); return g; }
const place = (g, name, node, minutes = DAY) => { g.S.people[name].post = { node, until: g.S.min + minutes }; };
/** Out in the road with these people and nobody else. */
function among(g, ...names) { const at = g.ground.settle(g.ground.door(g.ground.ofKind("inn")[0])); for (const p of g.first.people) place(g, p.name, { room: g.ground.hall(g.ground.ofKind("watermill")[0]).id }); for (const n of names) place(g, n, { at }); g.arrive({ at }, 0); calm(g); return at; }
const told = (g) => briefing(g, scene(g), g.weather(), null), idOf = (g, s, name) => s.people.find((i) => s.ids[i].name === name);
const say = (changes, telling = '"So that is how it is."') => async () => ({ answer: { needs: [], can: "yes", why: "", telling, gist: "They talked.", changes } });
/** Goes on until the dice of the turn are as they should be. */
const until = (g, test) => { for (let i = 0; i < 200; i++) { const s = scene(g); if (test(s.rolls)) return s; g.S.turn++; } throw new Error("the dice never came"); };
const [MAREN, BRAM, GIDEON, TAMSIN, CORIN, HUCK] = ["Maren Holt", "Bram Cobble", "Gideon Ash", "Tamsin Reed", "Corin Marsh", "Huck Briar"];

test("in a hundred stories nobody has two feelings for one person, or a family that cannot be", () => {
  let kin = 0, loves = 0, returned = 0, sour = 0, spouses = 0, n = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const { people, factions } = content.data, B = newBonds(people, factions, seed), of = (name) => people.find((p) => p.name === name), pairs = new Set(); n += people.length;
    assert.deepEqual(newBonds(people, factions, seed), B, "the same seed gives the same ties");
    for (const [a, all] of Object.entries(B.feel)) for (const [b, v] of Object.entries(all)) { assert.ok(of(a) && of(b) && a !== b); assert.ok(Number.isInteger(v) && v >= HATE && v <= LOVE && v !== NOTHING, `${a} ${b} ${v}`); if (v < 5) sour++; }
    for (const k of B.kin) {
      const key = [k.a, k.b].sort().join(); assert.ok(!pairs.has(key), `${key} are two things to each other`); pairs.add(key); kin++;
      if (k.kind === "parent") assert.ok(AGES[of(k.a).age] > AGES[of(k.b).age], `${k.a} is too young to be a parent of ${k.b}`);
      if (k.kind === "spouse") spouses++; for (const x of [k.a, k.b]) assert.doesNotMatch(`${x} ${of(x).role}`, /Sister|hermit/);
    }
    for (const p of people) { assert.ok(B.kin.filter((k) => k.kind === "parent" && k.b === p.name).length < 2); assert.ok(B.kin.filter((k) => ["spouse", "betrothed"].includes(k.kind) && [k.a, k.b].includes(p.name)).length < 2, `${p.name} is married twice`); }
    // Nobody is in love with their own blood, however far round.
    const clan = (x) => { const out = new Set([x]); for (const y of out) for (const k of B.kin) if (k.a === y || k.b === y) { out.add(k.a); out.add(k.b); } return out; };
    for (const [a, all] of Object.entries(B.feel)) for (const [b, v] of Object.entries(all)) if (v >= 14 && !pairs.has([a, b].sort().join())) { loves++; if (B.feel[b]?.[a] >= 14) returned++; assert.ok(!clan(a).has(b), `${a} loves ${b}, who is family`); }
  }
  assert.ok(kin > 300 && spouses > 40 && sour > 300 && loves > 250 && returned > 20, JSON.stringify({ kin, spouses, sour, loves, returned, n }));
});

for (const language of ["en", "es"]) test(`every kit's towns have ties in ${language}, the married share a house, and what goes on breaks no promise`, () => {
  for (const name of kitNames()) {
    const g = new Game(world(name, 3, { language }), 3), B = g.S.bonds; assert.ok(Object.keys(B.feel).length > 2, name); assert.ok(B.kin.length, name);
    for (const k of B.kin.filter((x) => x.kind === "spouse")) assert.equal(g.S.people[k.a].home, g.S.people[k.b].home);
    g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 }; for (let i = 0; i < 12; i++) { g.rest(600); calm(g); } assert.deepEqual(faults(g), [], `${name} ${language}`);
    for (const e of g.S.events.filter((x) => ["courting", "revenge"].includes(x.kind))) { assert.doesNotMatch(e.text, /\{|undefined|bond\./); }
    const moved = g.S.bonds.moved; assert.ok(moved.every((m) => m.what && m.by && Number.isInteger(m.min)), "a feeling moved for no reason");
  }
});

test("an older story gets feelings, but no family that the player's people never spoke of", () => {
  const g = new Game(copy(content), 5), saved = copy(g.toSave()); delete saved.S.bonds; delete saved.S.known.bonds; const met = g.first.people.slice(0, 9).map((p) => p.name); saved.S.met = met; saved.past = [copy(saved.S)]; saved.past[0].met = met.slice(0, 3); const homes = JSON.stringify(Object.values(saved.S.people).map((p) => p.home));
  const h = new Game(copy(content), 5, saved); assert.ok(Object.keys(h.S.bonds.feel).length > 2); assert.ok(h.S.bonds.kin.every((k) => !met.includes(k.a) && !met.includes(k.b))); assert.equal(JSON.stringify(Object.values(h.S.people).map((p) => p.home)), homes); assert.deepEqual(h.past[0].bonds, h.S.bonds, "taking a turn back changes who people are"); assert.deepEqual(faults(h), []);
});

test("the game master is told who is who; the page only what the player has been told", async () => {
  const g = tied([[MAREN, TAMSIN, 16], [TAMSIN, MAREN, 13], [CORIN, BRAM, 2, 1]], [{ a: MAREN, b: TAMSIN, kind: "parent" }]); among(g, MAREN, CORIN); for (const n of [MAREN, CORIN]) g.S.known.people.push(n);
  let text = told(g); assert.match(text, /Tamsin Reed is their daughter; they love them above anybody \(they go by another surname, which is only spoken of if the player asks\)/); assert.match(text, /cannot stand Bram Cobble \(a debt was never paid back\)/);
  const sent = () => JSON.stringify([view(g), look(g)]); assert.doesNotMatch(sent(), /daughter|cannot stand|bonds/);
  const s = scene(g), r = Object.keys(s.ids).find((i) => s.ids[i].cls === "bond" && s.ids[i].by === MAREN && s.ids[i].of.includes(TAMSIN)); assert.ok(r); await g.turn("Have you any family?", say([{ do: "tell", id: r }], '"Tamsin is my daughter."'));
  assert.ok(g.S.journal.some((j) => /Maren Holt.*Tamsin Reed is Maren Holt's daughter/.test(j.text))); assert.match(sent(), /Tamsin Reed is Maren Holt's daughter/); assert.doesNotMatch(told(g), /Tamsin Reed is their daughter[^;]*;[^;]*\(tell/); g.undo(); assert.equal(g.S.known.bonds.length, 0);
});

test("love is a secret, and is owned to only when it is drawn out", async () => {
  const g = tied([[MAREN, HUCK, 15]]); among(g, MAREN);
  until(g, (r) => !r.charm.hard); let [open, secret] = told(g).split("SECRET:"); assert.doesNotMatch(open, /loves/); assert.match(secret, /loves Huck Briar, who has not noticed.*they would deny it/);
  g.S.people[MAREN].feel = 2; const s = until(g, (r) => r.charm.normal); assert.match(told(g), /they may own to it if it is drawn out of them gently/); const r = Object.keys(s.ids).find((i) => s.ids[i].cls === "bond"); await g.turn("You like him, don't you?", say([{ do: "tell", id: r }], '"I love Huck. There."')); assert.ok(g.S.known.bonds.some((x) => x.text === "Maren Holt loves Huck Briar"));
});

test("whoever loves somebody lingers, and it may be seen; it makes nobody out to be a traitor", () => {
  let seen = 0, both = 0; for (let seed = 1; seed <= 6; seed++) { const g = tied([[MAREN, HUCK, 15], [CORIN, TAMSIN, 15], [TAMSIN, CORIN, 15]]); g.S.seed = seed; for (let d = 0; d < 20; d++) { g.rest(600); calm(g); } const all = g.S.events.filter((e) => e.kind === "courting"); seen += all.filter((e) => e.witness).length; both += all.filter((e) => /closer than either/.test(e.text)).length; for (const e of all) { assert.ok(e.secret && e.about); assert.equal(e.faction, g.factionOf(e.who)); } assert.ok(feelingOf(g, HUCK, MAREN) < 14, "nobody falls in love by being waited for"); assert.deepEqual(faults(g), []); }
  assert.ok(seen > 2 && both > 0, `${seen} ${both}`);
  const g = tied([[MAREN, HUCK, 15]]); g.S.masks[MAREN] = { nature: "false", heart: "the Weirford Vestry" }; g.S.events.push({ n: g.S.events.length + 1, min: g.S.min, who: MAREN, about: HUCK, kind: "courting", secret: true, loud: false, faction: g.factionOf(MAREN), heard: g.S.min, building: g.ground.buildings[0].id, text: "Maren Holt hung about" }); among(g, MAREN); until(g, (r) => r.charm.normal); assert.doesNotMatch(told(g), /faces them with what is known/);
});

test("somebody dear is shielded: the plain keep quiet, and the others lie", () => {
  const g = tied([[BRAM, HUCK, 14]], [{ a: BRAM, b: HUCK, kind: "sibling" }]); among(g, BRAM); const n = g.S.events.length + 1; for (const e of g.S.events) e.heard = 0;
  g.S.events.push({ n, min: g.S.min - DAY, who: HUCK, about: CORIN, kind: "step", loud: true, faction: g.factionOf(HUCK), heard: null, building: g.ground.buildings[0].id, text: "Huck Briar of the Alder Poachers broke into the tannery" }); g.S.bonds.upTo = n;
  until(g, (r) => r.charm.normal); let [open, secret] = told(g).split("SECRET:"); assert.doesNotMatch(open, /broke into/); assert.match(secret, /to shield Huck Briar, who is dear to them; it comes out only if the player presses them hard \(then tell r\d+\)/); until(g, (r) => !r.charm.normal); assert.match(told(g), /to shield Huck Briar.*on another day/);
  g.S.masks[BRAM].nature = "guarded"; const lie = lieAbout(g, BRAM, g.S.events[n - 1]); assert.ok(lie && !lie.includes(HUCK)); [open, secret] = told(g).split("SECRET:"); assert.ok(open.includes(lie)); assert.match(secret, /in truth Huck Briar/); assert.equal(lieAbout(g, MAREN, g.S.events[n - 1]), null);
});

test("hurting somebody is held against the player by those who care, once word reaches them", async () => {
  const g = tied([[BRAM, TAMSIN, 15], [CORIN, TAMSIN, 2], [HUCK, TAMSIN, 9]], [{ a: BRAM, b: TAMSIN, kind: "spouse" }]); among(g, TAMSIN); g.S.known.people.push(TAMSIN); g.S.carried.push("a rusty sword"); let s = until(g, () => { const x = scene(g); return x.dice.blow >= 19; });
  await g.turn("I hit her", say([{ do: "strike", id: idOf(g, s, TAMSIN) }], "You hit her.")); assert.ok(g.S.people[TAMSIN].hurt); assert.equal(g.S.people[BRAM].feel, 0, "he has not heard"); const [w] = g.S.bonds.words; assert.equal(w.about, TAMSIN); assert.ok(w.weight >= 2);
  g.S.min += DAY; hearWord(g); assert.ok(g.S.people[BRAM].feel <= -2, String(g.S.people[BRAM].feel)); assert.equal(g.S.people[CORIN].feel, 1); assert.equal(g.S.people[HUCK].feel, 0); const again = g.S.people[BRAM].feel; hearWord(g); assert.equal(g.S.people[BRAM].feel, again, "it is counted once");
  g.S.foe = null; among(g, BRAM, CORIN); const text = told(g); assert.match(text, /HOLDS IT AGAINST THE PLAYER that they (struck Tamsin Reed|beat Tamsin Reed senseless)\. Tamsin Reed is their wife/); assert.match(text, /is quietly glad that the player (struck Tamsin Reed|beat Tamsin Reed senseless)/);
});

test("somebody who saw it needs no telling, and a kindness is heard of as well", () => {
  const g = tied([[BRAM, TAMSIN, 15], [MAREN, TAMSIN, 13]]); among(g, TAMSIN, BRAM); wordOf(g, TAMSIN, 2, "struck {who}"); hearWord(g); assert.equal(g.S.people[BRAM].feel, -2); assert.equal(g.S.people[MAREN].feel, 0); g.S.min += 180; hearWord(g); assert.equal(g.S.people[MAREN].feel, -2);
  const h = tied([[MAREN, TAMSIN, 13]]); among(h, TAMSIN); wordOf(h, TAMSIN, -1, "saw to the wounds of {who}"); h.S.min += 180; hearWord(h); assert.equal(h.S.people[MAREN].feel, 1); among(h, MAREN); assert.match(told(h), /is grateful that the player saw to the wounds of Tamsin Reed/);
});

test("they come to have it out, once, and by how violent the world is", async () => {
  for (const [weight, kind] of [[2, "grievance"], [3, "vengeance"]]) {
    const g = tied([[GIDEON, TAMSIN, 15]], [{ a: GIDEON, b: TAMSIN, kind: "parent" }]); g.person(GIDEON).mettle = "able"; among(g); place(g, GIDEON, { at: g.ground.door(g.ground.ofKind("smithy")[0]) }); wordOf(g, TAMSIN, weight, weight > 2 ? "beat {who} senseless" : "struck {who}"); g.S.min += 200; hearWord(g); assert.ok(g.S.people[GIDEON].feel <= -2); g.S.min += 90; g.S.lastSeen = { at: g.spot(), min: g.S.min }; g.S.quiet = 9; sendSomebody(g);
    const c = g.S.sent ?? g.S.coming; assert.equal(c?.who, GIDEON); assert.equal(c.ask.kind, kind); assert.equal(c.faction, null); Object.assign(g.S, { sent: null, coming: { ...c, stage: 1 } }); g.S.people[GIDEON].errand = null; place(g, GIDEON, copy(g.S.node));
    assert.match(told(g), /Nobody sent them: they have come because the player (struck Tamsin Reed|beat Tamsin Reed senseless)\. Tamsin Reed is their daughter/); await g.turn("", say([], '"I am Gideon Ash. You hurt Tamsin, and I will have your teeth for it."'));
    assert.ok(g.S.known.people.includes(GIDEON)); assert.ok(g.S.journal.some((j) => /Gideon Ash came to have it out with you over Tamsin Reed/.test(j.text))); assert.deepEqual(faults(g), []);
    if (kind === "vengeance") { assert.ok(g.S.foe?.isOwn && g.S.foe.faction === null); g.S.coins = 500; assert.equal(look(g).foe.purse, null); await assert.rejects(g.pay()); assert.match(told(g), /No money settles it/); } else assert.equal(g.S.foe, null);
    g.S.foe = null; g.S.quiet = 9; g.S.min += 60; g.S.lastSeen = { at: g.spot(), min: g.S.min }; place(g, GIDEON, { at: g.ground.door(g.ground.ofKind("smithy")[0]) }); calm(g); g.S.quiet = 9; sendSomebody(g); assert.notEqual((g.S.sent ?? g.S.coming)?.ask.kind, kind, "they come twice");
  }
});

test("feelings move with what happens and with what the player says, slowly", async () => {
  const g = tied([[BRAM, TAMSIN, 15]]); const all = new Set(g.first.people.map((p) => p.name)), n = g.S.events.length + 1; g.S.bonds.upTo = n - 1; g.S.events.push({ n, min: g.S.min, who: CORIN, about: TAMSIN, kind: "brawl", loud: true, faction: g.factionOf(CORIN), heard: null, building: g.ground.buildings[0].id, text: "Corin Marsh fought Tamsin Reed" }); stir(g, 1, all, () => false);
  assert.equal(feelingOf(g, TAMSIN, CORIN), 6); assert.equal(feelingOf(g, BRAM, CORIN), 7); assert.equal(feelingOf(g, CORIN, TAMSIN), NOTHING); stir(g, 2, all, () => false); assert.equal(feelingOf(g, TAMSIN, CORIN), 6);
  among(g, TAMSIN); g.S.known.people.push(CORIN); let s = until(g, (r) => !r.charm.normal); await assert.rejects(g.turn("He is sorry", say([{ do: "bond", id: idOf(g, s, TAMSIN), to: CORIN, how: "better" }]))); s = until(g, (r) => r.charm.normal); await g.turn("He is sorry", say([{ do: "bond", id: idOf(g, s, TAMSIN), to: CORIN, how: "better" }])); assert.equal(feelingOf(g, TAMSIN, CORIN), 7); assert.ok(g.S.dealings.some((d) => d.who === TAMSIN && /spoke well of Corin/.test(d.text)));
  for (const bad of [{ to: "Nobody Atall" }, { to: TAMSIN }, { to: MAREN }]) { s = until(g, (r) => r.charm.normal); await assert.rejects(g.turn("x", say([{ do: "bond", id: idOf(g, s, TAMSIN), how: "better", ...bad }]))); }
  for (let i = 0; i < 20; i++) moveFeeling(g, MAREN, HUCK, 1, "x"); assert.equal(feelingOf(g, MAREN, HUCK), 13, "friends do not turn into lovers"); for (let i = 0; i < 40; i++) moveFeeling(g, MAREN, HUCK, -1, "x"); assert.equal(feelingOf(g, MAREN, HUCK), HATE); assert.ok(g.S.bonds.moved.length <= 80);
});

test("a betrayal found out costs more than ill words", async () => {
  const g = tied([[TAMSIN, "Alden Pike", 13]]); among(g, TAMSIN); g.S.known.people.push("Alden Pike"); g.S.masks["Alden Pike"] = { nature: "false", heart: "the Alder Poachers" }; g.S.known.hearts.push("Alden Pike"); const s = until(g, (r) => r.charm.normal); await g.turn("He sold you out", say([{ do: "bond", id: idOf(g, s, TAMSIN), to: "Alden Pike", how: "worse" }])); assert.equal(feelingOf(g, TAMSIN, "Alden Pike"), 9); assert.ok(!isDearTo(g, TAMSIN, "Alden Pike"));
});

test("whoever hurts one of the town may answer to those who care for them", () => {
  let n = 0; for (let seed = 1; seed <= 12; seed++) { const g = tied([[BRAM, TAMSIN, 15]]); g.S.seed = seed; g.S.events.push({ n: g.S.events.length + 1, min: g.S.min, who: CORIN, about: TAMSIN, kind: "brawl", loud: true, faction: g.factionOf(CORIN), heard: null, building: g.ground.buildings[0].id, text: "Corin Marsh fought Tamsin Reed" }); for (let i = 0; i < 8; i++) { g.rest(600); calm(g); } n += g.S.events.filter((e) => e.kind === "revenge" && e.who === BRAM && e.about === CORIN && /had it out with Corin Marsh over what was done to Tamsin Reed/.test(e.text)).length; assert.deepEqual(faults(g), []); } assert.ok(n > 1, String(n));
});

test("somebody mourns the dead and worries for the hurt; and a world may say who is who", () => {
  const g = tied([[BRAM, TAMSIN, 15]], [{ a: BRAM, b: TAMSIN, kind: "spouse" }]); among(g, BRAM); g.S.events.push({ n: g.S.events.length + 1, min: g.S.min - 600, who: "you", about: TAMSIN, kind: "deed", loud: true, faction: null, heard: null, building: g.ground.buildings[0].id, isDeath: true, text: "x" }); g.S.people[TAMSIN].hurt = 1; assert.match(told(g), /is worried about them: they are hurt/); g.S.people[TAMSIN].hurt = 4; assert.match(told(g), /mourns Tamsin Reed, their wife, who is dead/);
  assert.deepEqual(bondFaults({ kin: [{ a: BRAM, b: TAMSIN, kind: "spouse" }], feel: [[BRAM, TAMSIN, 15]] }, content.data.people), []); assert.equal(bondFaults({ kin: [{ a: BRAM, b: BRAM, kind: "spouse" }], feel: [[BRAM, TAMSIN, 17], [BRAM, "Nobody", 3]] }, content.data.people).length, 3); assert.ok(presentAt(g, g.S.node).includes(BRAM)); assert.ok(whereIs(g, BRAM));
});

test("what a second reader found: nothing is let out, and nothing happens twice", async () => {
  // Love told without leave sends the telling back; a no does not.
  const g = tied([[MAREN, HUCK, 15]]); among(g, MAREN); until(g, (r) => !r.charm.hard); await assert.rejects(g.turn("Well?", say([], '"I love Huck, there."'))); await g.turn("Well?", say([], '"Love Huck? I do not love Huck."')); assert.doesNotMatch(JSON.stringify([view(g).journal, look(g).people]), /loves/);
  // A tie told of without a name is not written down.
  const h = tied([[MAREN, TAMSIN, 15]], [{ a: MAREN, b: TAMSIN, kind: "parent" }]); among(h, MAREN); const s = scene(h), r = Object.keys(s.ids).find((i) => s.ids[i].cls === "bond"); await h.turn("Family?", say([{ do: "tell", id: r }], '"A daughter."')); assert.equal(h.S.known.bonds.length, 0); await h.turn("Family?", say([{ do: "tell", id: Object.keys(scene(h).ids).find((i) => scene(h).ids[i].cls === "bond") }], '"Tamsin is my girl."')); assert.equal(h.S.known.bonds.length, 1);
  // Two blows are one quarrel, and whoever is away hears of neither.
  const k = tied([[GIDEON, TAMSIN, 15], [BRAM, TAMSIN, 15]]); among(k, TAMSIN); k.S.people[BRAM].isAway = true; wordOf(k, TAMSIN, 2, "struck {who}"); wordOf(k, TAMSIN, 3, "beat {who} senseless"); k.S.min += 200; hearWord(k); assert.deepEqual(k.S.bonds.turned.map((x) => [x.who, x.weight, x.came]), [[GIDEON, 3, false]]); assert.equal(k.S.people[BRAM].feel, 0); k.S.bonds.turned[0].came = true; k.S.min += DAY; wordOf(k, TAMSIN, 3, "beat {who} senseless"); k.S.min += 200; hearWord(k); assert.deepEqual(k.S.bonds.turned.map((x) => x.came), [true, false], "a new wrong on another day is a new quarrel");
  // Quiet work of their own side is kept quiet about too, if somebody dear did it.
  const q = tied([[HUCK, "Willa Rook", 15]], [{ a: HUCK, b: "Willa Rook", kind: "sibling" }]); among(q, HUCK); for (const e of q.S.events) e.heard = 0; q.S.events.push({ n: q.S.events.length + 1, min: q.S.min - DAY, who: "Willa Rook", about: null, kind: "step", loud: false, faction: q.factionOf(HUCK), heard: null, building: q.ground.buildings[0].id, text: "Willa Rook hid the twigs" }); assert.doesNotMatch(told(q), /hid the twigs/);
  // Family that turns out to be none is not romance.
  const f = tied([[MAREN, TAMSIN, 16], [TAMSIN, MAREN, 15]], [{ a: MAREN, b: TAMSIN, kind: "parent" }]); rewriteBonds(f.S, [{ ...f.person(MAREN), wants: "To see her son again." }]); assert.equal(f.S.bonds.kin.length, 0); assert.equal(feelingOf(f, MAREN, TAMSIN), 13); assert.equal(feelingOf(f, TAMSIN, MAREN), 13);
  assert.equal(bondFaults({ kin: {} }, content.data.people).length, 1);
});

test("what counts as owning to a love, in both languages", () => {
  for (const [language, yes, no] of [["en", ["No doubt about it, I love NAME.", "I am in love with NAME"], ["I do not love NAME.", "Love NAME?", "NAME is a fine baker.", "I love the NAMEual fair."]], ["es", ["No puedo ocultarlo, amo a NAME.", "La verdad, quiero a NAME"], ["No amo a NAME.", "¿Que si amo a NAME?", "NAME hornea bien."]]]) {
    const g = new Game(world("medieval", 3, { language }), 3), [a, b] = g.first.people.map((p) => p.name), first = b.split(" ")[0], s = { people: ["p1"], ids: { p1: { cls: "person", name: a }, r1: { cls: "bond", key: `${a}>${b}:love`, by: a, of: [a, b] } } }; g.S.bonds.feel = { [a]: { [b]: 15 } }; g.S.bonds.kin = [];
    for (const t of yes) { const x = `"${t.replaceAll("NAME", first)}"`; assert.deepEqual(loveTold(g, s, x, () => false), ["p1"], x); assert.deepEqual(loveTold(g, s, x, () => true), [], x); assert.equal(namedTies(g, s, [{ do: "tell", id: "r1" }], x).length, 1, x); }
    for (const t of no) assert.deepEqual(loveTold(g, s, `"${t.replaceAll("NAME", first)}"`, () => false), [], t);
    assert.equal(namedTies(g, s, [{ do: "tell", id: "r1" }, { do: "take", id: "t1" }], `"${first} es de por aqui."`).length, 1);
  }
});

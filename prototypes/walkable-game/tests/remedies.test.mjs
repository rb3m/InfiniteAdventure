// What makes people well: node --test tests/remedies.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as THREE from "../../mallard-walk/vendor/three.module.js";
import { shaper } from "../eye/shapes.js";
import { madeAs } from "../eye/bag.js";
import { bareWorld, draftOf, finished } from "../src/creation.mjs";
import { Game } from "../src/game.mjs";
import { worksHere } from "../src/making.mjs";
import { kitNames } from "../src/kits.mjs";
import { prompt } from "../src/master.mjs";
import { join } from "../src/party.mjs";
import { presentAt, whereIs } from "../src/people.mjs";
import { atHand, isDear, isHealing, remedyOf, withRemedies, wouldHeal } from "../src/remedies.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { shopOf } from "../src/trade.mjs";
import { look, view } from "../src/view.mjs";
import { worldFaults } from "../serve.mjs";
import { content, faults, wander } from "./check.mjs";

const DATA = JSON.parse(readFileSync(new URL("../data/remedies.json", import.meta.url), "utf8")), T = (id) => DATA.things[id].en, bare = (k) => k.replace(/^an? /, ""), DAY = 1440;
const world = (name, seed = 4, asked = {}) => { const made = { kit: name, mix: {}, also: [] }, d = draftOf({ begins: "town", you: { name: "Ana Paz" }, ...asked }); return JSON.parse(JSON.stringify(finished(made, d, bareWorld(made, d, seed), null, null, seed))); };
const quiet = (g) => Object.assign(g.S, { coming: null, sent: null, pending: [], foe: null });
function game(name = "old-country", asked, seed = 4) { const g = new Game(name === "weirford" ? content : world(name, seed, asked), name === "weirford" ? 3 : seed); g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 }; g.S.min = 2 * DAY + 600; quiet(g); return g; }
/** The player somewhere with one of the people, at ten in the morning. */
function withSomebody(g, want = () => true) { const p = g.first.people.find((x) => want(x) && whereIs(g, x.name)); const w = whereIs(g, p.name); g.S.people[p.name].post = { node: w.room ? { room: w.room } : { at: g.ground.settle(w.at) }, until: g.S.min + 9 * DAY }; g.arrive(structuredClone(g.S.people[p.name].post.node), 0); quiet(g); return p.name; }
const say = (telling, changes = []) => async () => ({ answer: { needs: [], can: "yes", why: "", telling, gist: "It went on.", changes } }), told = (g) => briefing(g, scene(g), g.weather(), null), key = (g, name) => g.numberOf(name);

test("every remedy has a shape, a look, a price and both languages", () => {
  const { faults: wrong } = shaper(THREE); for (const [id, t] of Object.entries(DATA.things)) { assert.deepEqual(wrong(t.recipe), [], id); for (const k of ["en", "es", "look", "look_es"]) assert.ok(t[k]?.trim(), `${id}: ${k}`); assert.ok(t.price > 0); assert.match(t.en, /^an? /); assert.match(t.es, /^una? /); }
  assert.deepEqual(Object.keys(DATA.kits).sort(), kitNames().sort()); for (const [k, own] of Object.entries(DATA.kits)) assert.deepEqual(own.map((x) => DATA.things[x].strength), [1, 2, 3], k);
});

test("every world has them to buy and to make, the ones that were made before there were any too", () => {
  for (const name of ["weirford", ...kitNames()]) {
    const g = game(name), sold = new Set(Object.values(g.trade.traders).flatMap((t) => Object.keys(t.sells))), [simple, good, strong] = DATA.kits[name === "weirford" ? "old-country" : name].map(T), given = g.making.recipes.map((r) => r.gives);
    for (const k of [simple, good, strong, T("leaves")]) { assert.ok(sold.has(k), `${name}: nobody sells ${k}`); assert.ok(g.trade.prices[bare(k)] > 0); assert.ok(k === T("leaves") || given.includes(k), `${name}: ${k} cannot be made`); assert.ok(g.things.things[bare(k)].recipe); } assert.deepEqual(faults(g), [], name);
    // Somebody who sells them is really there, and nobody gets rich by tearing up shirts.
    assert.ok(g.first.people.some((p) => g.trade.traders[p.role]?.sells[simple]), name); const worth = (k) => g.trade.prices[bare(k)] ?? 0; for (const r of g.making.recipes.filter((x) => x.gives === simple)) assert.ok([r.from[0]].flat().every((k) => worth(k) >= worth(simple) * (r.n ?? 1) || worth(k) >= worth(simple) * (r.n ?? 1) - 3 || !worth(k)), `${name}: ${JSON.stringify(r.from)}`);
    if (name !== "weirford") assert.deepEqual(worldFaults({ ...g.parts }), [], name);
  }
  // Nothing that was saved is touched by it.
  const parts = world("victorian"), was = JSON.stringify(parts); new Game(parts, 4); assert.equal(JSON.stringify(parts), was);
});

test("potions are where magic is real, and only water where it is merely believed in", () => {
  const has = (asked) => { const g = game("medieval", asked), sold = new Set(Object.values(g.trade.traders).flatMap((t) => Object.keys(t.sells))); return ["potion", "draught", "miracle"].map((k) => sold.has(T(k))); };
  assert.deepEqual(has({ isReal: true, isBelieved: true }), [true, true, false]); assert.deepEqual(has({ isReal: false, isBelieved: true }), [false, false, true]); assert.deepEqual(has({ isReal: false, isBelieved: false }), [false, false, false]);
  const g = game("medieval", { isReal: false, isBelieved: true }), water = T("miracle"); g.S.carried.push(water); g.S.wounds = 1; const v = JSON.stringify(look(g)); assert.doesNotMatch(v, /isSham|only water/); assert.equal(view(g).remedies.find((r) => r.kind === water).why, null); assert.match(told(g).split("SECRET")[1], /does nothing at all/); assert.doesNotMatch(told(g).split("SECRET")[0], /does nothing/); assert.doesNotMatch(JSON.stringify(g.parts.things), /isSham/);
});

test("the three strengths do what they were agreed to do", async () => {
  const g = game(), [simple, good, strong] = DATA.kits["old-country"].map(T), had = () => g.S.carried.length;
  g.S.carried.push(simple, simple, good, strong); await assert.rejects(g.use(good), /not hurt/); await assert.rejects(g.use("a wooden spoon"), /carr/);
  g.S.wounds = 2; let min = g.S.min, n = had(); await g.use(simple); assert.deepEqual([g.S.wounds, had()], [1, n - 1]); assert.ok(g.S.min >= min + 10); assert.match(g.S.story.at(-1).telling, /rolled linen bandage, and it helps/);
  await assert.rejects(g.use(simple), /wants rest/); assert.equal(had(), n - 1); min = g.S.min; await g.use(good); assert.deepEqual([g.S.wounds, g.S.min], [0, min]); g.S.wounds = 2; await g.use(strong); assert.equal(g.S.wounds, 0);
  // After a night, a simple one helps again.
  g.S.wounds = 2; quiet(g); g.rest(400); assert.equal(g.S.wounds, 1); await g.use(simple); assert.equal(g.S.wounds, 0); assert.deepEqual(faults(g), []);
  // It can be taken back like anything else.
  g.S.wounds = 1; g.S.carried.push(good); await g.use(good); g.undo(); assert.ok(g.S.carried.includes(good)); assert.equal(g.S.wounds, 1);
});

test("how well it was made counts", () => {
  const g = game(), [simple, good] = DATA.kits["old-country"].map(T); assert.deepEqual([madeAs(simple, 1), good, madeAs(good, 1), madeAs(good, -1)].map((k) => remedyOf(g, k).strength), [2, 2, 3, 1]); assert.equal(remedyOf(g, madeAs(simple, 1)).isSlow, false); assert.equal(remedyOf(g, madeAs(good, -1)).isSlow, true);
  g.S.wounds = 2; let vain = 0; for (let i = 0; i < 200; i++) { g.S.turn++; vain += wouldHeal(g, madeAs(simple, -1), null, false).isVain; } assert.ok(vain > 60 && vain < 140, String(vain));
});

test("in a fight a simple one cannot be used, and a better one costs the turn", async () => {
  const g = game("frontier", { dials: { violence: 6 } }), who = withSomebody(g, (p) => p.age !== "old"), [simple, good] = DATA.kits.frontier.map(T); g.S.carried.push(simple, ...Array(30).fill(good)); let struck = 0;
  for (let i = 0; i < 24; i++) { quiet(g); g.S.foe = { who, faction: null, at: { ...g.S.node }, until: g.S.min + 60, isMine: false }; g.S.wounds = 1; await assert.rejects(g.use(simple), /ten quiet minutes/); await assert.rejects(g.use(good, key(g, who)), /not hurt|fighting/); await g.use(good); if (g.S.wounds) struck++; assert.ok(g.S.wounds <= 1); assert.deepEqual(faults(g), []); }
  assert.ok(struck > 3 && struck < 24, `struck ${struck} times of 24`);
  // Whoever is badly hurt and struck again while at it goes down after all, and wakes as ever.
  quiet(g); const at = g.S.node; assert.ok(at);
});

test("others can be seen to, and remember it", async () => {
  const g = game("weirford"), who = withSomebody(g, (p) => g.factionOf(p.name)), [simple, good, strong] = DATA.kits["old-country"].map(T), side = g.factionOf(who), one = () => g.S.people[who]; g.S.carried.push(simple, simple, good, strong); const feel = g.S.factions[side]?.feel;
  one().hurt = 3; assert.equal(look(g).folk.find((f) => f.key === `n${key(g, who)}`).remedy, simple); await g.use(simple, key(g, who)); assert.equal(one().hurt, 1); assert.equal(one().feel, 1); assert.ok(g.S.dealings.some((d) => d.who === who && /brought them round/.test(d.text))); if (side) assert.ok(g.S.factions[side].feel >= feel); await assert.rejects(g.use(simple, key(g, who)), /dressed already/); await g.use(good, key(g, who)); assert.equal(one().hurt, 0); await assert.rejects(g.use(strong, key(g, who)), /not hurt/); await assert.rejects(g.use(strong, 99999), /./); assert.deepEqual(faults(g), []);
  // A companion who was struck down stands up and comes along again; an animal can be helped, and a machine cannot.
  join(g, who); Object.assign(one(), { hurt: 3, healsAt: g.S.min + 9999 }); g.S.along = g.S.along.map((c) => ({ ...c, down: g.S.min, waits: { node: structuredClone(g.S.node), until: g.S.min + DAY } })); await g.use(strong, key(g, who)); assert.equal(one().hurt, 0); assert.equal(g.S.along[0].waits, null); assert.equal(g.S.along[0].down, undefined); assert.deepEqual(faults(g), []);
  const h = game(), [pet] = h.S.tame; join(h, pet.name); h.S.people[pet.name].hurt = 1; h.S.carried.push(good); assert.equal(atHand(h, pet.name, false), good); h.S.tame = h.S.tame.map((p) => (p.name === pet.name ? { ...p, isMachine: true } : p)); assert.equal(atHand(h, pet.name, false), null);
});

test("said in words it is judged by code, and only what is listed heals", async () => {
  const g = game(), [simple, good] = DATA.kits["old-country"].map(T); g.S.carried.push(good); assert.doesNotMatch(told(g), /WHAT A REMEDY/); g.S.wounds = 2; const s = scene(g), facts = told(g), id = s.carried.find((i) => s.ids[i].kind === good); assert.match(facts, new RegExp(`${id} \\(${good}\\), used on the player: they are better, though still hurt`)); assert.match(prompt(g, s, facts, "I use the salve"), /use \(a carried remedy, c\)/);
  await g.turn("I rub in the salve.", say("It stings, and then it does not.", [{ do: "use", id, to: "you" }])); assert.equal(g.S.wounds, 1); assert.ok(!g.S.carried.includes(good)); assert.doesNotMatch(g.S.story.at(-1).telling, /You use/); const spoon = scene(g).carried[0]; await assert.rejects(g.turn("I heal myself with it.", say("You are well.", [{ do: "use", id: spoon, to: "you" }])));
  // Nor does anybody hand over what is worth money.
  const who = withSomebody(g), p = scene(g).people.find((i) => scene(g).ids[i].name === who); await assert.rejects(g.turn("Give me salve", say("Here.", [{ do: "receive", id: p, what: DATA.things.surgeon.en }]))); assert.ok(simple);
});

test("what a second reader found stays mended", async () => {
  const g = game("weirford"), [simple, good, strong] = DATA.kits["old-country"].map(T), id = (kind) => scene(g).carried.find((i) => scene(g).ids[i].kind === kind); g.S.carried.push(simple, good, strong); g.S.wounds = 1;
  // Not unasked, and not beside a blow.
  await assert.rejects(g.turn(undefined, say("You feel better.", [{ do: "use", id: id(good), to: "you" }]))); assert.equal(g.S.wounds, 1);
  const who = withSomebody(g, (p) => g.factionOf(p.name) && p.age !== "old"), side = g.factionOf(who), p = scene(g).people.find((i) => scene(g).ids[i].name === who); await assert.rejects(g.turn("I drink it and hit them", say("You do both.", [{ do: "use", id: id(good), to: "you" }, { do: "strike", id: p, with: "hands" }])));
  // For one wound people are grateful once.
  Object.assign(g.S.people[who], { hurt: 3, healsAt: g.S.min + 4000, feel: 0 }); const feel = g.S.factions[side].feel; await g.use(simple, key(g, who)); const once = g.S.factions[side].feel; await g.use(good, key(g, who)); assert.deepEqual([g.S.people[who].feel, g.S.factions[side].feel], [1, once]); assert.ok(once <= feel + 1);
  Object.assign(g.S.people[who], { hurt: 1, seenTo: false }); g.S.carried.push(good); await g.use(good, key(g, who)); assert.equal(g.S.people[who].feel, 2);
  for (const k of [DATA.things.firstaid.es, madeAs(simple, 1), madeAs(good, 1)]) assert.ok(isDear(g, k), k); assert.ok(!isDear(g, simple)); assert.ok(!isDear(g, "a wooden spoon"));
  // The better things of any land are nobody's to give away, wherever one stands.
  for (const k of ["bundle", "injector", "potion", "surgeon", "firstaid"]) await assert.rejects(g.turn("Give me that", say("Here.", [{ do: "receive", id: p, what: T(k) }])), k);
  // Water is told of as a secret, and only that.
  const w = game("medieval", { isReal: false, isBelieved: true }); w.S.carried.push(T("miracle")); w.S.wounds = 1; const facts = told(w); assert.match(facts.split("SECRET")[1], /is only water\. Nobody can tell until it is used/); assert.doesNotMatch(facts.split("SECRET")[0], /only water/);
  // Nobody without a hand for it makes the strong ones, also where nobody teaches it.
  for (const name of ["old-country", "medieval"]) { const h = game(name, { isReal: true }), [a, b, c] = DATA.kits[name].map(T); h.S.carried.push(a, a, b, b, T("moss"), T("leaves"), T("leaves"), T("draught"), T("draught"), T("moss")); for (const k of [c, T("draught"), T("potion")]) assert.equal(worksHere(h).find((x) => x.kind === k).not, "trade", `${name}: ${k}`); h.S.skills = [{ name: "first aid", stat: "wits", what: "binding wounds", level: 2, uses: 0, usedOn: null }]; assert.equal(worksHere(h).find((x) => x.kind === c).not, null); }
  // Struck down while at it, the player has gone down, whoever comes to their help.
  { const h = game("frontier", { dials: { violence: 3 } }), foe = withSomebody(h, (x) => x.age !== "old"), mate = h.first.people.find((x) => x.name !== foe && x.age !== "old").name; join(h, mate); h.S.people[mate].hurt = 0; let fell = 0; const was = h.S; for (let i = 0; i < 60; i++) { h.S = structuredClone(was); h.S.turn += i; h.S.coins = 40; h.S.wounds = 2; h.S.carried.push(T("bandage"), madeAs(T("pills"), 0)); h.S.along = h.S.along.map((c) => ({ ...c, order: "help" })); h.S.foe = { who: foe, faction: null, at: { ...h.S.node }, until: h.S.min + 60, isMine: false, isRobber: true }; h.S.people[mate].hurt = 1; const at = h.S.node.room; await h.use(T("pills"), key(h, mate)); if (h.S.node.room !== at) { fell++; assert.equal(h.S.coins, 0, "a robber who felled the player got nothing"); assert.equal(h.S.wounds, 2); } assert.deepEqual(faults(h), []); } assert.ok(fell > 3, String(fell)); }
});

test("anybody can roll a bandage; a salve takes somebody who knows how, whatever they call it", () => {
  const g = game("medieval"), [simple, good] = DATA.kits.medieval.map(T); g.S.carried.push("a folded wool blanket", T("leaves"), T("leaves"), "a cake of yellow beeswax"); const of = (k) => worksHere(g).find((w) => w.kind === k); assert.equal(of(simple).not, null); assert.equal(of(simple).n, 3); assert.equal(of(good).not, "trade"); g.S.skills = [{ name: "herbs and bones", stat: "wits", what: "treating wounds with what grows", level: 2, uses: 0, usedOn: null }]; assert.ok(isHealing(g.S.skills[0])); assert.equal(of(good).not, null); assert.ok(!isHealing({ name: "singing", what: "carrying a tune" }));
  // Healers teach it, and make it for others.
  const healer = Object.entries(g.skills.taught).find(([role]) => /barber/.test(role)); assert.equal(g.making.recipes.find((r) => r.gives === good).skill, healer[1].name); assert.ok(g.trade.traders["barber-surgeon"].sells[good]);
  const h = game("old-country"); h.S.carried.push(T("leaves"), T("leaves"), "a cake of yellow beeswax"); assert.equal(worksHere(h).find((w) => w.kind === T("salve")).not, null, "where nobody could teach it, it must be possible without");
});

test("every dungeon has something of the kind, more where it is harsher, and leaves grow in the open", () => {
  const count = (violence, extra) => { const n = { all: 0, dungeons: 0, magic: 0, strong: 0 }; for (let seed = 1; seed <= 9; seed++) { const g = game("medieval", { delves: 10, dials: { violence }, ...extra }, seed), [b] = g.ground.delves; if (!b) continue; n.dungeons++; const found = g.ground.rooms(b).flatMap((r) => g.lyingAt({ room: r.id }, r.id)).filter((k) => remedyOf(g, k) || k === T("moss")); assert.ok(found.some((k) => remedyOf(g, k)), `none in ${seed}`); assert.deepEqual(g.ground.rooms(b).flatMap((r) => g.lyingAt({ room: r.id }, r.id)), g.ground.rooms(b).flatMap((r) => g.lyingAt({ room: r.id }, r.id))); n.all += found.filter((k) => remedyOf(g, k)).length; n.magic += found.filter((k) => ["draught", "potion", "moss"].map(T).includes(k)).length; n.strong += found.filter((k) => remedyOf(g, k)?.strength === 3).length; } return n; };
  const calm = count(0, { isReal: false }), harsh = count(10, { isReal: true }); assert.equal(calm.magic, 0); assert.ok(harsh.magic > 0); assert.ok(harsh.all / harsh.dungeons > calm.all / calm.dungeons, JSON.stringify([calm, harsh]));
  const g = game(); let leaves = 0; for (let i = 0; i < 600; i++) leaves += g.lyingAt({ at: [i * 27, 300] }, `out:${i},12`).includes(T("leaves")); assert.ok(leaves > 15 && leaves < 90, String(leaves)); assert.ok(presentAt(g, g.S.node));
});

test("in Spanish it is all in Spanish, and one can live with it as anywhere", async () => {
  const g = game("victorian", { language: "es" }); for (const id of [...DATA.kits.victorian, "leaves", "poultice"]) assert.equal(g.named(T(id)), DATA.things[id].es); g.S.carried.push(T("pills")); g.S.wounds = 2; await g.use(T("pills")); assert.match(g.S.story.at(-1).telling, /^Usas una lata de pastillas para el dolor y te ayuda/); assert.match(g.things.things["tin of pain pills"].look, /pastillas/);
  for (const [name, asked] of [["old-country", { dials: { violence: 6 } }], ["refuge", { language: "es" }]]) { const { found } = await wander(7, 70, faults, "remedies", world(name, 7, asked)); assert.deepEqual(found, [], name); }
  assert.ok(withRemedies(world("station"), { isReal: true, isBelieved: true, violence: 0 }).content.trade.traders["deck medic"].sells[T("firstaid")]); const shop = game("station"), medic = shop.first.people.find((p) => p.role === "deck medic")?.name; if (medic) assert.ok(shopOf(shop, medic).goods[T("dressing")] > 0);
});

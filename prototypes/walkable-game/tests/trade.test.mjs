// node --test tests/trade.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import test from "node:test";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { entryFor } from "../eye/shapes.js";
import { Game, Refusal } from "../src/game.mjs";
import { prompt } from "../src/master.mjs";
import { meetings } from "../src/memory.mjs";
import { throwDice } from "../src/fight.mjs";
import { briefing, memories, scene } from "../src/scene.mjs";
import { buy, haggled, offerIn, priceOf, sell, settleTerms, shopOf, shopsHere, sumsIn, tradeFaults, worth } from "../src/trade.mjs";
import { look } from "../src/view.mjs";
import { content, faults } from "./check.mjs";

const SMITH = "Gideon Ash", CHANDLER = "Tamsin Reed", CANDLE = "a beeswax candle", SHIRT = "a folded linen shirt";
const says = (changes, more = {}) => async () => ({ answer: { needs: [], can: "yes", why: "", telling: "So it goes.", gist: "It went.", changes, ...more } });
const kept = new Map(), start = (seed) => { if (!kept.has(seed)) kept.set(seed, new Game(content, seed).toSave()); return new Game(content, seed, structuredClone(kept.get(seed))); };
/** The player alone with a trader, at their place of work, by day, with all of their goods in. */
function shop(name = CHANDLER, seed = 22) {
  const g = start(seed); g.S.coming = null; g.S.min = 2 * 1440 + 600;
  for (const p of g.data.people) g.S.people[p.name].post = { node: { room: g.ground.hall(g.ground.ofKind("dovecote")[0]).id }, until: 1e9 };
  const node = { room: g.ground.hall(g.ground.building(g.S.people[name].work)).id };
  g.S.people[name].post = { node, until: 1e9 }; g.arrive(node, 0); Object.assign(g.S, { pending: [], coming: null, quiet: 0 });
  g.S.trade[name] = { ...shopOf(g, name), goods: { ...g.trade.traders[g.person(name).role].sells } };
  return g;
}
const at = (g, test) => { const s = scene(g); briefing(g, s, g.weather(), null); return Object.keys(s.ids).find((i) => test(s.ids[i])); };
const ware = (g, kind) => at(g, (t) => t.cls === "ware" && t.kind === kind), mine = (g, kind) => at(g, (t) => t.cls === "carried" && t.kind === kind), body = (g, name) => at(g, (t) => t.cls === "person" && t.name === name);
const charm = (g, tier) => { for (let n = 0; n < 4000; n++, g.S.turn++) { const r = throwDice(g).rolls.charm; if ((r.hard ? 3 : r.normal ? 2 : r.easy ? 1 : 0) === tier) return; } throw new Error("the dice never fell that way"); };
const wealth = (g) => g.S.coins + g.S.bank + Object.values(g.S.trade).reduce((n, t) => n + t.till, 0) + Object.values(g.S.purses).reduce((a, b) => a + b, 0);
const goods = (g) => [...g.S.carried, ...Object.values(g.S.trade).flatMap((t) => Object.entries(t.goods).flatMap(([k, n]) => Array(n).fill(k)))].sort().join();

test("the purse becomes counted money, in new stories and old saves alike", () => {
  const g = shop(); assert.equal(g.S.coins, content.trade.coin.start); assert.ok(!g.S.carried.includes(content.story.money));
  const old = JSON.parse(JSON.stringify(g.toSave())); delete old.S.coins; delete old.S.trade; delete old.S.purses; old.S.carried.push(content.story.money, "a worn copper penny"); old.past = [structuredClone(old.S)];
  const again = new Game(content, 22, old); assert.equal(again.S.coins, 61); assert.equal(again.past[0].coins, 61); assert.ok(!again.S.carried.some((k) => /purse|penny/.test(k)));
  assert.equal(new Game(content, 22, JSON.parse(JSON.stringify(again.toSave()))).S.coins, 61, "only once");
});

test("sums of money are read from words", () => {
  const g = shop(), sums = { "I'll give you three pence for it": [3], "a shilling and two pence": [14], "Twenty-five pence!": [25], "not 9 pence, 4 pence": [4], "a dozen pence or 2 groats": [12, 8], "a penny for the lot": [1], "nothing at all": [] };
  for (const [words, want] of Object.entries(sums)) assert.deepEqual(sumsIn(g, words), want, words);
  const offers = { "Would you take 4?": 4, "four for the candle": 4, "I want two candles": null, "I'll have this one.": null, "what about 3 or 5?": null, "two candles at 3 each": 3 };
  for (const [words, want] of Object.entries(offers)) assert.equal(offerIn(g, words), want, words);
});

test("buying and selling move goods and money together, or not at all", async () => {
  const g = shop(), before = [wealth(g), goods(g)], price = priceOf(g, CHANDLER, CANDLE), who = g.data.people.findIndex((p) => p.name === CHANDLER);
  await g.deal(who, CANDLE, false);
  assert.deepEqual([g.S.coins, g.S.carried.includes(CANDLE), shopOf(g, CHANDLER).goods[CANDLE]], [60 - price, true, 3]); assert.match(g.S.notice, /You buy a beeswax candle for 6 pence. You have 54 pence left/);
  await g.deal(who, CANDLE, true); assert.ok(g.S.coins < 60); assert.deepEqual([wealth(g), goods(g)], before);
  g.S.coins = 2; const poor = JSON.stringify(g.S);
  await assert.rejects(g.deal(who, CANDLE, false), /have not the money/); assert.equal(JSON.stringify(g.S), poor);
  await assert.rejects(g.deal(who, "an old short sword", false), Refusal); await assert.rejects(g.deal(99, CANDLE, false), Refusal);
  g.undo(); g.undo(); assert.equal(g.S.coins, 60); assert.deepEqual(faults(g), []);
});

test("in 10,000 random trades nothing appears or vanishes, and nobody gets rich by going round in circles", () => {
  const g = start(5), rng = random("market"), names = g.data.people.filter((p) => g.trade.traders[p.role]).map((p) => p.name); g.S.min = 3 * 1440;
  g.S.carried.push(SHIRT, "a pale amber bead", "a brass thimble"); for (const n of names) g.S.trade[n] = structuredClone(shopOf(g, n));
  for (const kind of Object.keys(g.trade.prices)) for (const a of names) for (const b of names) for (const [fa, fb] of [[3, 3], [-1, 3], [0, 0]]) {
    g.S.people[a].feel = fa; g.S.people[b].feel = fb; const v = `a ${kind}`, dice = { rolls: { charm: { easy: true, normal: true, hard: true } } };
    g.S.trade[a].goods[v] = (g.S.trade[a].goods[v] ?? 0) + 1;
    const cheapest = Math.min(...[null, ...Array.from({ length: worth(g, v) }, (_, i) => i + 1)].map((o) => haggled(g, dice, a, v, false, o).price)), dearest = Math.max(0, ...[null, ...Array.from({ length: worth(g, v) }, (_, i) => i + 1)].map((o) => haggled(g, dice, b, v, true, o)?.price ?? 0));
    assert.ok(dearest <= cheapest, `${v}: bought for ${cheapest}, sold for ${dearest}`); g.S.trade[a].goods[v]--;
  }
  for (const n of names) g.S.people[n].feel = rng.whole(-1, 3);
  g.S.coins = 50000; for (const n of names) { g.S.trade[n].till = 50000; for (const k of Object.keys(g.S.trade[n].goods)) g.S.trade[n].goods[k] = 60; }
  let done = 0; const want = [wealth(g), goods(g)];
  for (let i = 0; i < 10000; i++) {
    const name = rng.pick(names), s = throwDice({ S: { ...g.S, turn: i } }), isSale = rng() < 0.5, kind = isSale ? rng.pick([...g.S.carried, "a nothing"]) : rng.pick(Object.keys(shopOf(g, name).goods));
    if (rng() < 0.3) settleTerms(g, s, name, kind, isSale, rng() < 0.5 ? null : rng.whole(1, 40));
    const why = isSale ? sell(g, name, kind) : buy(g, name, kind, rng() < 0.3 ? [rng.pick(g.S.carried)] : []); if (!why) done++;
    if (i % 50 === 0 || i > 9990) assert.deepEqual([wealth(g), goods(g)], want); assert.ok(g.S.coins >= 0 && Object.values(g.S.trade).every((t) => t.till >= 0 && Object.values(t.goods).every((n) => n >= 0)));
  }
  assert.ok(done > 1000, `${done}`);
});

test("haggling goes as the dice, Charm and liking have it, and stands for the day", async () => {
  const g = shop(SMITH), HATCHET = "a woodcutter's hatchet", s = (tier) => ({ rolls: { charm: { easy: tier > 0, normal: tier > 1, hard: tier > 2 } } }), at_ = (tier, offer) => { const h = haggled(g, s(tier), SMITH, HATCHET, false, offer); return [h.how, h.price]; };
  assert.deepEqual([at_(0, 25), at_(0, 5), at_(3, 25), at_(3, 20), at_(3, 9), at_(3, null), at_(1, null), at_(3, 40)], [["firm", 30], ["insult", 30], ["taken", 25], ["moved", 27], ["insult", 30], ["moved", 27], ["moved", 29], ["taken", 30]]);
  g.S.people[SMITH].feel = 2; assert.equal(priceOf(g, SMITH, HATCHET), 27, "a friend asks less"); g.S.people[SMITH].feel = 0;
  charm(g, 3); await g.turn("I'll give you 25 pence for the hatchet", says([{ do: "haggle", id: ware(g, HATCHET) }, { do: "buy", id: ware(g, HATCHET) }]));
  assert.equal(g.S.coins, 35); assert.ok(g.S.carried.includes(HATCHET)); assert.match(g.S.story.at(-1).telling, /You buy a woodcutter's hatchet for 25 pence/);
  assert.match(memories(g, SMITH).join(), /bought a woodcutter's hatchet from them for 25 pence/);
  const KNIFE = "a horn-handled pocketknife"; charm(g, 0); await g.turn("Would you take 15 pence for the knife?", says([{ do: "haggle", id: ware(g, KNIFE) }]));
  charm(g, 3); assert.equal(haggled(g, throwDice(g), SMITH, KNIFE, false, 15).how, "said", "asking again the same day is no use");
  g.S.min += 1440; assert.equal(haggled(g, throwDice(g), SMITH, KNIFE, false, 15).how, "taken");
});

test("nobody is made to pay more than they offered, or to buy what is not there", async () => {
  const g = shop(), refuse = async (words, make) => { const was = JSON.stringify(g.S); await assert.rejects(g.turn(words, (...a) => says(make())(...a)), Refusal); assert.equal(JSON.stringify(g.S), was); };
  charm(g, 0); await refuse("Four pence for the candle, no more", () => [{ do: "haggle", id: ware(g, CANDLE) }, { do: "buy", id: ware(g, CANDLE) }]);
  await refuse("I buy it", () => [{ do: "buy", id: "q99" }]); await refuse("I buy it", () => [{ do: "buy", id: body(g, CHANDLER) }]);
  await refuse("I ask for a candle", () => [{ do: "receive", id: body(g, CHANDLER), what: "a beeswax candle" }]); await refuse("Lend me money", () => [{ do: "receive", id: body(g, CHANDLER), what: "ten shillings" }]);
  await refuse("Here is 5 pence", () => [{ do: "pay", id: body(g, CHANDLER), amount: 50 }]);
  await g.turn("Here is 5 pence for your trouble", says([{ do: "pay", id: body(g, CHANDLER), amount: 5 }])); assert.deepEqual([g.S.coins, g.S.purses[CHANDLER]], [55, 5]);
});

test("a named sum is all that is paid, and a gift is not sold on", async () => {
  const buys = async (words, n, more = {}) => { const g = shop(), was = g.S.coins, id = ware(g, CANDLE); let ok = true; try { await g.turn(words, says(Array(n).fill({ do: "buy", id, ...more }))); } catch (e) { assert.ok(e instanceof Refusal); ok = false; } return ok ? was - g.S.coins : null; };
  assert.deepEqual([await buys("6 pence for one candle", 2), await buys("I'll take a candle", 2), await buys("I'll take two candles", 2), await buys("Two candles at 6 pence each", 2), await buys("12 pence for two candles", 2), await buys("Two candles for 10 pence", 2)], [null, null, 12, 12, 12, null]);
  const g = shop(), rope = ware(g, "a coil of hemp rope"), swap = says([{ do: "buy", id: rope, with: [mine(g, "a tin tallow lantern")] }]); await assert.rejects(g.turn("A penny and my lantern for the rope, no more", swap), Refusal); await g.turn("Two pence and my lantern for the rope", swap); assert.equal(g.S.coins, 58);
  await assert.rejects(g.turn("5 pence for you", says([{ do: "pay", id: body(g, CHANDLER), amount: 5 }, { do: "pay", id: body(g, CHANDLER), amount: 5 }])), Refusal);
  await g.turn("Any string to spare?", says([{ do: "receive", id: body(g, CHANDLER), what: "a bundle of dried thyme" }])); assert.equal(priceOf(g, CHANDLER, "a bundle of dried thyme", true), null); g.S.carried.push("a bundle of dried thyme"); assert.equal(priceOf(g, CHANDLER, "a bundle of dried thyme", true), 1);
  await assert.rejects(g.deal(g.data.people.findIndex((p) => p.name === CHANDLER), CANDLE, false, 5), /price has changed/);
  g.S.trade[CHANDLER].goods["a folded linen map"] = 1; assert.equal(priceOf(g, CHANDLER, "a folded linen map"), null);
  await g.turn("How much is the candle?", says([], { telling: '"The candle? Ninety pence."' })); assert.match(g.S.story.filter((t) => t.action).at(-1).telling, /As it stands: a beeswax candle, 6 pence/);
});

test("things can be swapped, and what is dear, private or theirs is not bought", async () => {
  const g = shop(), LANTERN = "a tin tallow lantern", was = wealth(g); g.S.carried.push("a ball of twine", `a sealed letter for ${SMITH}`); g.S.letters.push({ item: `a sealed letter for ${SMITH}`, to: SMITH, from: "x", says: "x" });
  assert.equal(priceOf(g, CHANDLER, LANTERN, true), 12);
  await g.turn("My lantern for the rope", says([{ do: "buy", id: ware(g, "a coil of hemp rope"), with: [mine(g, LANTERN)] }]));
  assert.deepEqual([g.S.coins, g.S.carried.includes(LANTERN), g.S.carried.includes("a coil of hemp rope"), wealth(g)], [58, false, true, was]); assert.match(g.S.story.at(-1).telling, /for a tin tallow lantern and 2 pence/);
  for (const kind of [`a sealed letter for ${SMITH}`, "a folded linen map", g.thingName, "the key of the oak door at the inn"]) assert.equal(priceOf(g, CHANDLER, kind, true), null, kind);
  const box = g.holding.of(g.ground.building(g.S.people[CHANDLER].work)).pieces[0]; g.S.boxes[box.id] = { things: [], mine: [], gone: ["a ball of twine"] };
  assert.equal(priceOf(g, CHANDLER, "a ball of twine", true), null, "they know their own goods");
});

test("traders deal at their own place, by day, with people they can stand; stock and money come back with the days", () => {
  const g = shop(); assert.deepEqual(shopsHere(g), [CHANDLER]); assert.equal(look(g).shops[0].wares[0].price > 0, true);
  g.S.people[CHANDLER].feel = -2; assert.deepEqual(shopsHere(g), []); g.S.people[CHANDLER].feel = 0;
  g.S.min += 13 * 60; assert.deepEqual(shopsHere(g), [], "shut at night"); g.S.min -= 13 * 60;
  g.arrive({ room: g.ground.hall(g.ground.ofKind("dovecote")[0]).id }, 0); assert.ok(!shopsHere(g).includes(SMITH), "a trader away from their goods has none");
  const h = shop(); for (let i = 0; i < 4; i++) { h.S.coins = 60; assert.equal(buy(h, CHANDLER, CANDLE), null); } assert.equal(priceOf(h, CHANDLER, CANDLE), null, "sold out");
  h.S.min += 1440; assert.equal(shopOf(h, CHANDLER).goods[CANDLE], 1); assert.equal(shopOf(h, CHANDLER).till, 48); h.S.min += 1440 * 9; assert.equal(shopOf(h, CHANDLER).goods[CANDLE], 4);
});

test("the game master is told every price and what haggling would come to, and may name no other", async () => {
  const g = shop(), ask = (words) => { const s = scene(g, words), facts = briefing(g, s, g.weather(), null); return prompt(g, s, facts, words); }; charm(g, 3);
  const told = ask("Five pence for the candle?"); assert.match(told, /q\d+: a beeswax candle, 4 left, sold by p1 for 6 pence; if haggled over now, the trader agrees to 5 pence/); assert.match(told, /buy \(a ware's id/); assert.match(told, /the player has 60 pence/);
  let tries = 0; await g.turn("How much is a candle?", async () => { tries++; return says([], { telling: tries === 1 ? '"Eleven pence," she says.' : '"Six pence," she says.' })(); }); assert.equal(tries, 2);
  const away = start(22); assert.ok(!/buy \(a ware's id/.test(prompt(away, scene(away), briefing(away, scene(away), away.weather(), null), "Hello")), "nothing of buying where nobody sells");
});

test("a strong impression lasts for good, small talk fades, and being reminded brings it back", async () => {
  const g = shop(), who = body(g, CHANDLER);
  await g.turn("You have lovely eyes", says([], { gist: "Tomas flirted by the tallow jars.", strong: [who, "p77", 5] })); assert.deepEqual(g.S.story.filter((t) => t.action).at(-1).strong, [CHANDLER]);
  await g.turn("About turnips", says([], { gist: "They spoke of turnips and rain." }));
  for (let i = 0; i < 60; i++) g.S.story.push({ n: g.S.turn++, min: g.S.min += 5, gist: `Idle talk ${i}.`, action: "x", telling: "x", place: "the taproom of the inn", people: [CHANDLER], strong: [] });
  const now = memories(g, CHANDLER).join("\n"); assert.match(now, /made a strong impression\) Tomas flirted/); assert.ok(!/turnips/.test(now)); assert.ok(now.split("\n").length < 14);
  assert.match(memories(g, CHANDLER, "Remember the turnips?").join(), /turnips/); assert.match(meetings(g, CHANDLER).join(), /shopfront/); assert.match(meetings(g, CHANDLER).join(), /taproom of the inn/);
  for (let i = 0; i < 40; i++) g.S.story.push({ n: g.S.turn++, min: g.S.min += 2000, gist: `Promise ${i}.`, action: "x", telling: "x", place: "the chapel", people: [CHANDLER], strong: [CHANDLER] });
  g.S.min += 1440 * 400; const later = memories(g, CHANDLER).join(); assert.match(later, /Promise 0\..*Promise 39\./); assert.match(later, /flirted/); assert.ok(!/Idle talk/.test(later)); assert.match(meetings(g, CHANDLER)[0], /day 2/);
  await g.turn("Hm", says([], { strong: "nonsense" })); assert.deepEqual(g.S.story.filter((t) => t.action).at(-1).strong, []);
});

test("a world's list of prices is checked, and a world may do without money", async () => {
  const parts = { ...content, thingName: "the brass parish marker" }, shape = (k) => entryFor(content.things, k); assert.deepEqual(tradeFaults(content.trade, parts, shape), []); assert.deepEqual(tradeFaults(undefined), []);
  const broken = structuredClone(content.trade); broken.coin.start = 0; broken.prices["beeswax candle"] = 1.5; broken.traders.wizard = { sells: { "a wand": 1 }, buys: "(", till: 5 };
  const all = tradeFaults(broken, parts, shape).join("; "); for (const x of [/coin.start/, /beeswax candle needs a price/, /no wizard/, /cannot be read/, /a wand has no price/, /a wand has no shape/]) assert.match(all, x);
  for (const bad of [null, [], { coin: 1 }]) assert.ok(tradeFaults(bad).length);
  const { trade: _, ...plain } = content, g = new Game(plain, 22); assert.ok(g.S.carried.includes(content.story.money)); assert.equal(look(g).purse, null); assert.deepEqual(look(g).shops, []); await g.wait("hour"); assert.deepEqual(faults(g), []);
});

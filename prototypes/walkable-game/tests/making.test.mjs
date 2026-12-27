// Making, mending and having things made: node --test tests/making.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import test from "node:test";
import { gradeOf, isBulky, madeAs, nameIn, plainly, qualityOf, sortOf } from "../eye/bag.js";
import { entryFor } from "../eye/shapes.js";
import { namer } from "../lang/words.js";
import { squareUp, throwDice } from "../src/fight.mjs";
import { Game, Refusal } from "../src/game.mjs";
import { makingFaults, ordersFrom, worksHere } from "../src/making.mjs";
import { prompt } from "../src/master.mjs";
import { briefing, memories, scene } from "../src/scene.mjs";
import { buy, priceOf, sell, shopsHere, worth } from "../src/trade.mjs";
import { look } from "../src/view.mjs";
import { storyWords } from "../src/words.mjs";
import { content, faults } from "./check.mjs";

const SMITH = "Gideon Ash", CHANDLER = "Tamsin Reed", TANNER = "Corin Marsh", KNIFE = "a horn-handled pocketknife", TWIG = "a carved alder twig", TOP = "a wooden spinning top", IRON = "a bar of wrought iron", HAMMER = "a forging hammer", STONE = "a grey whetstone", HIDE = "a piece of tanned hide", POUCH = "a small leather pouch";
const { things } = content, kept = new Map(), start = (seed = 22) => { if (!kept.has(seed)) kept.set(seed, new Game(content, seed).toSave()); const g = new Game(content, seed, structuredClone(kept.get(seed))); g.S.coming = null; return g; };
const away = (g, but) => { for (const p of g.data.people) if (p.name !== but) g.S.people[p.name].post = { node: { room: g.ground.hall(g.ground.ofKind("dovecote")[0]).id }, until: 1e9 }; };
/** The player alone, or with whoever works there, in the room of a building that has a piece of furniture. */
function at(kind, words, who = null) {
  const g = start(); away(g, who); g.S.min = 3 * 1440 + 600; const b = g.ground.ofKind(kind)[0], room = g.ground.rooms(b).find((r) => r.furniture.some((f) => new RegExp(words).test(f.kind)));
  if (who) g.S.people[who].post = { node: { room: room.id }, until: 1e9 };
  g.arrive({ room: room.id }, 0); Object.assign(g.S, { pending: [], coming: null, quiet: 0, stats: { might: 6, wits: 6, charm: 4, guile: 4 } }); return g;
}
const learned = (name, stat, level) => ({ name, stat, what: "a trade", level, uses: 0, usedOn: null }), smith = (level) => learned("smithing", "might", level);
const until = (g, stat, roll) => { for (let n = 0; n < 4000; n++, g.S.turn++) if (throwDice(g).dice[stat] === roll) return; throw new Error("the dice never fell that way"); };
const work = (g, kind) => worksHere(g).find((w) => w.kind === kind), has = (g, kind) => g.S.carried.filter((k) => k === kind).length, last = (g) => g.S.story.filter((t) => t.byCode).slice(-3).map((t) => t.telling).join(" ");
const says = (changes, more = {}) => async () => ({ answer: { needs: [], can: "yes", why: "", telling: "So it goes.", gist: "It went.", changes, ...more } });
const idOf = (g, test, words = "x") => { const s = scene(g, words); briefing(g, s, g.weather(), null); return Object.keys(s.ids).find((i) => test(s.ids[i])); };
const told = (g, words = "x") => { const s = scene(g, words); return prompt(g, s, briefing(g, s, g.weather(), null), words); };

test("how well a thing is made is part of its name and changes nothing else about it", () => {
  assert.deepEqual([madeAs(TOP, 1), madeAs(TOP, 0), madeAs("an old short sword", -1)], ["a finely made wooden spinning top", TOP, "a poorly made old short sword"]);
  const fine = madeAs("an old short sword", 1);
  assert.deepEqual([plainly(fine), qualityOf(fine), madeAs(fine, 0), madeAs(fine, 1), nameIn(things, fine)], ["an old short sword", 1, "an old short sword", fine, "old short sword"]);
  assert.deepEqual([gradeOf(things, fine), isBulky(things, fine), sortOf(things, fine)], [2, true, "Weapons"]); assert.ok(entryFor(things, fine).look);
  const { full } = namer({ "an old short sword": "una vieja espada corta" }, storyWords("es")); assert.equal(full(fine), "una vieja espada corta de muy buena factura"); assert.equal(namer({}, storyWords("en")).full(fine), fine);
});

test("the dice and the skill say how it turns out, and materials and time are spent but tools are not", async () => {
  for (const [skill, roll, quality] of [[null, 1, -1], [null, 3, -1], [null, 4, 0], [null, 20, 0], [2, 7, 0], [2, 8, 1], [3, 1, -1]]) {
    const g = at("inn", "hearth"); g.S.carried.push(TWIG); if (skill) g.S.skills.push(learned("felling and carving", "wits", skill)); until(g, "wits", roll);
    const { min } = g.S, w = work(g, TOP); assert.equal(w.not, null); await g.make(w.id);
    assert.deepEqual([has(g, madeAs(TOP, quality)), has(g, TWIG), has(g, KNIFE)], [1, 0, 1], `${skill} ${roll}`); assert.ok(g.S.min >= min + 30 && g.S.min < min + 45); assert.match(last(g), /spinning top/); assert.equal(g.S.notice.includes("spinning top"), true); assert.deepEqual(faults(g), []);
    if (skill) assert.equal(g.S.skills.at(-1).uses, 1);
    g.undo(); assert.equal(has(g, TWIG), 1);
  }
});

test("a thing needs its place, its materials, its tools and sometimes its trade", async () => {
  const no = (g, id, test) => assert.rejects(async () => g.make(id), (e) => e instanceof Refusal && test.test(e.message));
  let g = at("inn", "hearth"); assert.equal(work(g, "a heavy fire iron"), undefined); await no(g, "10", /cannot be made here/); assert.deepEqual(work(g, "a beeswax candle").lacking.length, 2); await no(g, work(g, TOP).id, /all that it takes/);
  g = at("smithy", "forge"); g.S.carried.push(IRON, HAMMER); assert.equal(work(g, "a heavy fire iron").not, "trade"); await no(g, work(g, "a heavy fire iron").id, /trade you have not learned: smithing/);
  g.S.skills.push(smith(1)); assert.equal(work(g, "a heavy fire iron").not, null); g.S.carried = g.S.carried.filter((k) => k !== HAMMER); assert.deepEqual(work(g, "a heavy fire iron").tools, [HAMMER]);
  g = at("smithy", "forge", SMITH); g.S.people[SMITH].feel = -1; g.S.skills.push(smith(1)); g.S.carried.push(IRON, HAMMER); await no(g, work(g, "a heavy fire iron").id, /will not let you work/);
  g = at("inn", "hearth", CHANDLER); g.S.carried.push(TWIG); squareUp(g, CHANDLER); await no(g, work(g, TOP).id, /at their throat/);
  // Any of several things may do, and one thing cannot do for two.
  g = at("smithy", "forge"); g.S.skills.push(smith(1)); g.S.carried.push("a rusted iron hinge", "a rusted iron horseshoe"); assert.equal(work(g, IRON).lacking.length, 1); g.S.carried.push("a rusted iron hinge"); until(g, "might", 15); await g.make(work(g, IRON).id); assert.equal(g.S.carried.filter((k) => /rusted/.test(k)).length, 0); assert.ok(g.S.carried.some((k) => plainly(k) === IRON));
});

test("a blade is bettered a step at a time, stays in the hand, and hits a little harder", async () => {
  const g = at("inn", "hearth"), poor = madeAs(KNIFE, -1), fine = madeAs(KNIFE, 1); g.S.carried = [poor, STONE]; g.S.held = poor;
  until(g, "might", 2); await g.make(work(g, poor).id); assert.equal(has(g, poor), 1); assert.match(last(g), /no better than it was/);
  until(g, "might", 19); await g.make(work(g, poor).id); assert.deepEqual([g.S.held, has(g, KNIFE)], [KNIFE, 1]);
  // Without the trade nobody gets beyond what is sound by making, but patience with a stone does.
  until(g, "might", 19); await g.make(work(g, KNIFE).id); assert.deepEqual([g.S.held, has(g, fine)], [fine, 1]); assert.equal(work(g, fine), undefined);
  assert.deepEqual([worth(g, poor), worth(g, KNIFE), worth(g, fine)], [9, 18, 27]); assert.deepEqual(faults(g), []);
});

test("a craftsman does it for money while the player waits, better for a friend", async () => {
  const g = at("tannery", "vat|tan-pit|fleshing", TANNER), n = g.data.people.findIndex((p) => p.name === TANNER), order = () => ordersFrom(g, TANNER).find((w) => w.kind === POUCH);
  assert.equal(order().not, "lacking"); await assert.rejects(async () => g.make(order().id, n, order().price), /all that it takes/);
  g.S.carried.push(HIDE); assert.equal(order().price, 4); await assert.rejects(async () => g.make(order().id, n, 1), /price/i);
  const all = g.S.coins + (g.S.purses[TANNER] ?? 0); await g.make(order().id, n, 4); assert.deepEqual([g.S.coins, has(g, POUCH), has(g, HIDE), g.S.coins + g.S.purses[TANNER]], [56, 1, 0, all]); assert.match(memories(g, TANNER).join(), /they made a small leather pouch for the player/);
  g.S.people[TANNER].feel = 2; g.S.carried.push(HIDE); assert.equal(order().price, 2); await g.make(order().id, n, 2); assert.equal(has(g, madeAs(POUCH, 1)), 1);
  g.S.carried.push(HIDE); g.S.coins = 0; await assert.rejects(async () => g.make(order().id, n, 2), /money/);
  g.S.people[TANNER].feel = -1; assert.deepEqual(ordersFrom(g, TANNER), []); assert.deepEqual(faults(g), []);
  assert.ok(look(g).shops.every((s) => Array.isArray(s.orders)));
});

test("nothing can be made and sold for endless profit", () => {
  const g = at("tannery", "vat|tan-pit|fleshing", TANNER), fine = madeAs(POUCH, 1); g.S.made.push("small leather pouch"); g.S.coins = 0;
  let sold = 0; for (let day = 0; day < 300; day++) { g.S.min = (day + 4) * 1440 + 600; g.S.carried.push(fine); assert.ok(shopsHere(g).includes(TANNER)); if (!sell(g, TANNER, fine)) sold++; }
  assert.equal(sold, 3); assert.equal(priceOf(g, TANNER, POUCH, true), null); assert.match(told(g), /wants no more of this: a finely made small leather pouch/);
  // What was never made by the player is bought as it always was.
  const other = at("tannery", "vat|tan-pit|fleshing", TANNER); for (let day = 0; day < 6; day++) { other.S.min = (day + 4) * 1440 + 600; other.S.carried.push(POUCH); assert.equal(sell(other, TANNER, POUCH), null); }
});

test("in words, known work goes by its own rules and is paid for only if agreed to", async () => {
  let g = at("tannery", "vat|tan-pit|fleshing", TANNER); g.S.carried.push(HIDE, TWIG); const forHire = (t) => t.cls === "work" && t.by === TANNER;
  assert.match(told(g), /h\d+: a wooden spinning top, using up a carved alder twig; 30 minutes/); assert.match(told(g), /would do it for the player: a small leather pouch, using up a piece of tanned hide, for 4 pence/); assert.match(told(g, "I forge a hatchet"), /WHAT CAN BE MADE/);
  await assert.rejects(g.turn("Make it for 2 pence", says([{ do: "make", id: idOf(g, forHire) }])), Refusal); assert.equal(g.S.coins, 60);
  await g.turn("Yes, make me one, please", says([{ do: "make", id: idOf(g, forHire) }])); assert.deepEqual([g.S.coins, has(g, POUCH)], [56, 1]); assert.match(g.S.story.at(-1).telling, /You pay 4 pence for the work\. The work turns out well enough: a small leather pouch\./);
  until(g, "wits", 15); await g.turn("I whittle the twig into a top", says([{ do: "make", id: idOf(g, (t) => t.cls === "work" && !t.by) }])); assert.equal(has(g, TOP), 1); assert.deepEqual(faults(g), []);
  g = at("inn", "hearth"); assert.match(told(g, "I make a candle"), /a beeswax candle cannot be made now: the player lacks a half-burned beeswax stub/);
});

test("anything else can be tried, but not a way round prices, locks or weapons", async () => {
  const fresh = () => { const g = at("inn", "hearth"); g.S.carried.push("a green glass bottle shard", "a half-burned beeswax stub", "a ball of twine"); until(g, "wits", 15); return g; }, id = (g, kind) => idOf(g, (t) => t.cls === "carried" && t.kind === kind);
  const craft = (g, what, from, more = {}) => g.turn("I try to put it together", says([{ do: "craft", what, from: from.map((k) => id(g, k)), stat: "wits", skill: null, ...more }]));
  let g = fresh(); await craft(g, "bottle-glass lantern", ["a green glass bottle shard", "a half-burned beeswax stub"]); assert.equal(has(g, "a bottle-glass lantern"), 1); assert.equal(has(g, "a green glass bottle shard"), 0); assert.equal(worth(g, "a bottle-glass lantern"), 0); assert.deepEqual(faults(g), []);
  g = fresh(); until(g, "wits", 2); await craft(g, "a finely made snare", ["a ball of twine"]); assert.equal(has(g, "a poorly made snare"), 1);
  for (const [what, from] of [["a beeswax candle", ["a ball of twine"]], ["a sharp sword", ["a green glass bottle shard"]], ["a roll of bent lockpicks", ["a ball of twine"]], ["a set of lockpicks", ["a ball of twine"]], ["a purse of money", ["a ball of twine"]], ["the key of the oak door at the inn", ["a ball of twine"]], ["a bow", []], ["<b>x</b>", ["a ball of twine"]], ["a paper hat", ["a folded linen map"]]]) { g = fresh(); const was = [...g.S.carried]; await assert.rejects(craft(g, what, from), Refusal, what); assert.deepEqual(g.S.carried, was); }
  g = fresh(); await assert.rejects(craft(g, "a snare", ["a ball of twine"], { stat: "luck" }), Refusal);
});

test("a full pair of arms loses nothing, and an older save plays on", async () => {
  const g = at("inn", "hearth"), WOOD = "a billet of seasoned ash", STOOL = "a three-legged stool"; g.S.stats = { might: 2, wits: 6, charm: 6, guile: 6 }; g.S.carried.push(WOOD, "an old short sword"); until(g, "wits", 15);
  await g.turn("I knock a stool together", says([{ do: "craft", what: STOOL, from: [idOf(g, (t) => t.kind === WOOD)], stat: "wits", skill: null }])); assert.ok(g.S.loose[g.S.key].includes(STOOL)); assert.equal(has(g, STOOL), 0); assert.deepEqual(faults(g), []);
  const old = start().toSave(); delete old.S.made; delete old.S.sales; const h = new Game(content, 22, old); assert.deepEqual([h.S.made, h.S.sales], [[], {}]);
  const plain = new Game({ ...content, making: undefined }, 22); assert.equal(look(plain).making, null); assert.doesNotMatch(told(plain), /MADE HERE|craft, with/);
});

test("nothing gets round the rules by being bettered, bartered, paid for twice or begun in time", async () => {
  // A smith knows their own sword again.
  const SWORD = "an old short sword"; let g = at("smithy", "forge", SMITH); g.S.carried.push(SWORD, STONE); g.S.boxes[`${g.S.people[SMITH].work}/x#0`] = { things: [], mine: [], gone: [SWORD] };
  const real = g.ground.building.bind(g.ground); g.ground.building = (id) => real(id.split("/x")[0]); assert.equal(priceOf(g, SMITH, SWORD, true), null); until(g, "might", 19); await g.make(work(g, SWORD).id); assert.equal(priceOf(g, SMITH, madeAs(SWORD, 1), true), null); g.ground.building = real;
  // Things swapped count like things sold, one by one.
  g = at("smithy", "forge", SMITH); g.S.made.push("horn-handled pocketknife"); g.S.sales[SMITH] = { "horn-handled pocketknife": 2 }; g.S.carried.push(KNIFE); const was = structuredClone(g.S);
  assert.match(buy(g, SMITH, "a heavy fire iron", [KNIFE, KNIFE]), /do not want/); assert.deepEqual(g.S, was); assert.equal(buy(g, SMITH, "a heavy fire iron", [KNIFE]), null); assert.equal(g.S.sales[SMITH]["horn-handled pocketknife"], 3);
  // One sum named is one sum paid.
  g = at("tannery", "vat|tan-pit|fleshing", TANNER); g.S.carried.push(HIDE); const hire = idOf(g, (t) => t.cls === "work" && t.by === TANNER), him = idOf(g, (t) => t.cls === "person");
  await assert.rejects(g.turn("I give you 4 pence in all, and you make the pouch", says([{ do: "pay", id: him, amount: 4 }, { do: "make", id: hire }])), Refusal); assert.equal(g.S.coins, 60);
  // Whoever has come for a fight does not stand by for an hour and a half.
  g = at("inn", "hearth", TANNER); g.S.carried.push(TWIG); g.S.coming = { who: TANNER, faction: g.factionOf(TANNER), stage: 1, ask: { kind: "reckoning", text: "to settle it" } }; assert.equal(work(g, TOP).not, "foe"); await assert.rejects(async () => g.make(work(g, TOP).id), Refusal);
  // Where a hinge or a horseshoe will do, the hinge is kept for what needs a hinge.
  g = at("inn", "hearth"); g.making = { places: {}, recipes: [{ gives: TOP, from: [["a rusted iron hinge", "a rusted iron horseshoe"], "a rusted iron hinge"], stat: "wits", hard: "easy", minutes: 5 }] }; g.S.carried.push("a rusted iron hinge", "a rusted iron horseshoe"); assert.equal(work(g, TOP).not, null); assert.equal(work(g, TOP).uses.length, 2);
  // Nor is a tool used up as a material, nor the thing itself while it is being bettered. A real key is nobody's scrap.
  g.making = { places: {}, recipes: [{ gives: TOP, from: [["a rusted iron hinge", "a rusted iron horseshoe"]], tools: ["a rusted iron hinge"], stat: "wits", hard: "easy", minutes: 5 }, { improves: [KNIFE], from: [KNIFE], stat: "wits", hard: "easy", minutes: 5 }, { gives: "a wooden scoop", from: ["a door key"], stat: "wits", hard: "easy", minutes: 5 }] };
  g.S.carried.push("the key of the iron-bound chest at the inn"); assert.deepEqual([work(g, TOP).not, work(g, TOP).uses], [null, ["a rusted iron horseshoe"]]); assert.deepEqual(work(g, KNIFE).lacking, [KNIFE]); assert.equal(work(g, "a wooden scoop").not, "lacking");
  // A sum named for all of it covers what is bought as well.
  g = at("tannery", "vat|tan-pit|fleshing", TANNER); g.S.carried.push(HIDE); await assert.rejects(g.turn("The awl and the pouch, 5 pence in all", says([{ do: "buy", id: idOf(g, (t) => t.cls === "ware" && t.kind === "a leather awl") }, { do: "make", id: idOf(g, (t) => t.cls === "work" && t.by === TANNER) }])), Refusal); assert.equal(g.S.coins, 60);
  // A lock is opened by whatever this world says opens one, with an article or without.
  g = at("inn", "hearth"); g.skills = { ...g.skills, secret: [{ ...g.skills.secret[0], tools: "a bent wire" }] }; g.S.carried.push("a ball of twine"); await assert.rejects(g.turn("I bend a wire", says([{ do: "craft", what: "bent wire", from: [idOf(g, (t) => t.kind === "a ball of twine")], stat: "wits" }])), Refusal);
  // Nonsense from the game master is refused like anything else.
  g = at("inn", "hearth"); for (const odd of [{ what: { toString: null }, from: [] }, { what: "a snare", from: [{ toString: null }] }, { what: "a snare", from: ["c1"], skill: { toString: null } }, { what: "a snare", from: "c1" }, { id: { toString: null }, what: "a snare", from: [] }]) await assert.rejects(g.turn("I try", says([{ do: "craft", stat: "wits", ...odd, ...(odd.skill ? { stat: "luck" } : {}) }])), Refusal);
  assert.deepEqual([plainly(madeAs("some grey yarn", 1)), plainly(madeAs("an hourglass", -1)), madeAs("some grey yarn", 1)], ["some grey yarn", "an hourglass", "some finely made grey yarn"]);
});

test("a world's list is checked before it is played", () => {
  const hasShape = (k) => Boolean(entryFor(things, k)), wrong = (change) => { const m = structuredClone(content.making); change(m); return makingFaults(m, content, hasShape).join("; "); };
  assert.equal(wrong(() => {}), ""); assert.deepEqual(makingFaults(undefined), []); assert.equal(makingFaults([], content, hasShape).length, 1); assert.equal(makingFaults(null, content, hasShape).length, 1);
  for (const kind of [content.story.money, "the key of the iron-bound chest at the inn", "a roll of bent lockpicks", "a folded linen map", "", `a poorly made ${content.story.money.replace(/^an? /, "")}`, "a door key", "the bronze statue"]) assert.notEqual(wrong((m) => { m.recipes[0].gives = kind; }), "", kind);
  for (const [change, says] of [[(m) => { m.recipes[0].gives = "a brass moon"; }, /no shape/], [(m) => { m.recipes[0].at = "a kiln"; }, /no such place/], [(m) => { m.recipes[0].skill = "sorcery"; }, /nobody can learn/], [(m) => { m.recipes[0].hard = "trivial"; }, /easy, normal, hard/], [(m) => { m.recipes[0].minutes = 0; }, /minutes/], [(m) => { m.recipes[0].from = []; }, /from something/], [(m) => { m.recipes[0].from = ["a loaf of brown bread"]; }, /from itself/], [(m) => { delete m.recipes[0].stat; }, /lean on/], [(m) => { m.recipes[0].from = 3; }, /list of names/], [(m) => { m.recipes[0] = null; }, /what it gives/], [(m) => { m.recipes[0].at = { toString: null }; }, /no such place/], [(m) => { m.recipes[0].skill = { toString: null }; }, /nobody can learn/], [(m) => { m.recipes[0].hard = { toString: null }; }, /must be one of/], [(m) => { m.recipes[1].from = ["a door key"]; }, /cannot be part/], [(m) => { m.places["a fire"] = "("; }, /cannot be read/], [(m) => { m.recipes[0].from = ["a worn copper penny"]; }, /cannot be part/]]) assert.match(wrong(change), says);
});

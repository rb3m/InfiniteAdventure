// node --test tests/fight.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import test from "node:test";
import { gradeOf, isBulky } from "../eye/bag.js";
import { armful, armsOf, blow, chance, fightFaults, mettleOf, passes, sheetFault, squareUp, throwDice } from "../src/fight.mjs";
import { Game, Refusal } from "../src/game.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { look, view } from "../src/view.mjs";
import { content, faults, callAtOnce } from "./check.mjs";

const SHEET = { might: 4, wits: 7, charm: 5, guile: 4 }, fresh = (seed = 22) => { const g = new Game(content, seed); g.S.coming = null; return g; };
const says = (changes, telling = "So it goes.") => async () => ({ answer: { needs: [], can: "yes", why: "", telling, gist: "It went.", changes } });
/** Puts the player alone with somebody, in that person's own place of work. */
function meet(g, name) {
  for (const p of g.data.people) g.S.people[p.name].post = { node: { room: g.ground.hall(g.ground.ofKind("dovecote")[0]).id }, until: 1e9 };
  const node = { room: g.ground.hall(g.ground.building(g.S.people[name].work)).id };
  g.S.people[name].post = { node, until: 1e9 }; g.arrive(node, 0); g.S.pending = []; g.S.coming = null; g.S.quiet = 0;
  return scene(g);
}
const id = (g, name) => { const s = scene(g); return s.people.find((i) => s.ids[i].name === name); }, carriedId = (g, kind) => { const s = scene(g); return s.carried.find((i) => s.ids[i].kind === kind); };
/** Turns the clock of the dice until they fall as wanted. */
const until = (g, test) => { for (let n = 0; n < 4000; n++, g.S.turn++) if (test(throwDice(g))) return; throw new Error("the dice never fell that way"); };
const ABLE = "Vane Tolliver", STRONG = "Huck Briar";

test("the odds are the ones promised, and never certain or hopeless", () => {
  const table = [10, 14, 18].map((need) => [0, 2, 4].map((edge) => Math.round(chance(5 + edge, need) * 100)));
  assert.deepEqual(table, [[80, 90, 95], [60, 70, 80], [40, 50, 60]]);
  for (let bonus = -5; bonus <= 20; bonus++) for (const need of [8, 14, 22]) assert.equal(chance(bonus, need), Array.from({ length: 20 }, (_, i) => passes(i + 1, bonus, need)).filter(Boolean).length / 20);
  assert.deepEqual([blow(20, -9, 30), blow(1, 30, 10), blow(5, 5, 11), blow(5, 5, 20)], [{ them: 2, you: 0 }, { them: 0, you: 1 }, { them: 0, you: 0 }, { them: 0, you: 2 }]);
});

test("points are shared out once, add up, and outlast taking things back", async () => {
  const g = fresh();
  for (const bad of [null, {}, { ...SHEET, might: 5 }, { ...SHEET, might: 0, wits: 11 }, { ...SHEET, might: 4.5, wits: 6.5 }, { ...SHEET, luck: 1 }, { might: "4", wits: 7, charm: 5, guile: 4 }]) assert.ok(sheetFault(bad) && assert.throws(() => g.choose(bad), Refusal) === undefined);
  await g.wait("hour");
  g.choose(SHEET);
  g.undo();
  assert.deepEqual(g.S.stats, SHEET, "going back does not ask again");
  assert.throws(() => g.choose(SHEET), /settled/);
  assert.deepEqual(new Game(content, 22, JSON.parse(JSON.stringify(g.toSave()))).S.stats, SHEET);
});

test("stats turn the dice: a clever player finds more, a strong one breaks more, and wounds only tell on the body", () => {
  const count = (stats, key, wounds = 0) => { const g = fresh(); g.S.stats = stats; g.S.wounds = wounds; let n = 0; for (g.S.turn = 1; g.S.turn < 400; g.S.turn++) n += throwDice(g).rolls[key].normal; return n / 399; };
  const dull = { might: 9, wits: 1, charm: 5, guile: 5 }, bright = { might: 1, wits: 9, charm: 5, guile: 5 };
  assert.ok(Math.abs(count(dull, "might") - 0.8) < 0.07 && Math.abs(count(dull, "wits") - 0.4) < 0.07 && Math.abs(count(bright, "wits") - 0.8) < 0.07);
  assert.ok(count(dull, "might", 2) < count(dull, "might") && count(dull, "charm", 2) === count(dull, "charm"));
});

test("who is dangerous follows from their trade and years, or from the story's word", () => {
  const g = fresh(), one = { ...g.data.people[0], name: "X", role: "clerk", age: "young" }, as = (p) => { const h = Object.create(g); h.person = () => ({ ...one, ...p }); return mettleOf(h, "X"); };
  assert.deepEqual([as({}), as({ age: "old" }), as({ role: "tanner" }), as({ role: "tanner", age: "old" }), as({ mettle: "dangerous", age: "old" })], [1, 0, 2, 1, 2]);
  const plain = Object.create(g); plain.story = { ...g.story, folk: undefined }; assert.equal(mettleOf(plain, STRONG), 1, "a story that says nothing still plays");
});

test("a blow does what the dice say, whatever the game master claims", async () => {
  const g = fresh(); meet(g, ABLE);
  until(g, (s) => s.dice.blow === 2);
  await g.turn("I hit him", says([{ do: "strike", id: id(g, ABLE) }]));
  assert.deepEqual([g.S.people[ABLE].hurt, g.S.wounds, g.S.foe.who, g.S.foe.isMine], [0, 1, ABLE, true]);
  until(g, (s) => s.dice.blow === 14);
  await g.turn("Again", says([{ do: "hurt", id: id(g, ABLE) }]));
  assert.equal(g.S.people[ABLE].hurt, 1);
  until(g, (s) => s.dice.blow === 16);
  const before = briefing(g, scene(g), g.weather(), null);
  assert.match(before, /goes down senseless/);
  await g.turn("Again", says([{ do: "strike", id: id(g, ABLE) }]));
  assert.deepEqual([g.S.people[ABLE].hurt, g.S.foe], [3, null]);
  assert.deepEqual(faults(g), []);
});

test("nobody dies unless the player means it", async () => {
  const g = fresh(); meet(g, ABLE);
  await assert.rejects(g.turn("I kill him", says([{ do: "kill", id: id(g, ABLE) }])), /muddle/);
  until(g, (s) => s.dice.blow === 20);
  await g.turn("I hit him", says([{ do: "strike", id: id(g, ABLE) }]));
  assert.equal(g.S.people[ABLE].hurt, 3);
  await assert.rejects(g.turn("And again", says([{ do: "strike", id: id(g, ABLE) }])), /muddle/);
  assert.equal(g.S.people[ABLE].hurt, 3, "a fight stops when somebody goes down");
  for (const words of ["I look around", "I will not kill him. I check his pulse.", "I don't finish him"]) await assert.rejects(g.turn(words, says([{ do: "kill", id: id(g, ABLE) }])), /muddle/);
  assert.equal(g.S.people[ABLE].hurt, 3, "the game master cannot decide it alone");
  await g.turn("I finish him off", says([{ do: "kill", id: id(g, ABLE) }]));
  assert.equal(g.S.people[ABLE].hurt, 4);
  assert.ok(g.S.bodies.some((b) => b.about === ABLE));
  assert.ok(!g.S.events.some((e) => e.isDeath && e.about === ABLE));
});

test("a weapon must be carried, helps, stays in hand, and is dropped by whoever is beaten", async () => {
  const g = fresh(), smith = "Gideon Ash"; meet(g, smith);
  assert.equal(armsOf(g, smith), "a forging hammer");
  await assert.rejects(g.turn("With my sword", says([{ do: "strike", id: id(g, smith), with: "c99" }])), /muddle/);
  g.S.carried.push("an old short sword");
  until(g, (s) => s.dice.blow === 20);
  await g.turn("With my sword", says([{ do: "strike", id: id(g, smith), with: carriedId(g, "an old short sword") }]));
  assert.equal(g.S.held, "an old short sword");
  assert.ok(g.S.loose[g.S.key].includes("a forging hammer") && armsOf(g, smith) === null, "and it is not two hammers");
  await g.lay("an old short sword"); assert.equal(view(g).held, null);
  assert.deepEqual(["a fallen crow feather", "a heavy fire iron", "a woodcutter's hatchet", "a sealed letter for Rose Sword", "the key of the axe chest at the inn"].map((k) => gradeOf(content.things, k)), [0, 1, 2, 0, 0]);
});

/** Somebody sent by a faction has said their piece, and squares up. */
function beset(seed) { const g = fresh(seed); g.S.stats = SHEET; meet(g, STRONG); g.S.factions[g.factionOf(STRONG)].feel = -2; g.S.known.people.push(STRONG); squareUp(g, STRONG); return g; }

test("a fight somebody else started can be talked down, paid off, run from, fought or lost", async () => {
  let g = beset(22);
  await assert.rejects(g.wait("hour"), /means to fight/); await assert.rejects(g.search(`${g.S.node.room}#floor`), /means to fight/);
  until(g, (s) => !s.rolls.charm.normal);
  await assert.rejects(g.turn("Peace", says([{ do: "calm", id: id(g, STRONG) }])), /muddle/);
  until(g, (s) => s.rolls.charm.normal);
  await g.turn("Peace", says([{ do: "calm", id: id(g, STRONG) }]));
  assert.equal(g.S.foe, null); assert.equal(g.S.factions[g.factionOf(STRONG)].feel, -1);

  g = beset(22);
  await g.pay();
  assert.ok(!g.S.foe && g.S.coins === content.trade.coin.start - content.trade.coin.peace); assert.match(g.S.story.at(-1).telling, /15 pence/); assert.deepEqual(faults(g), []);
  await assert.rejects(g.pay(), /Nobody here/);

  for (const isLucky of [true, false]) {
    g = beset(22); until(g, (s) => (isLucky ? s.dice.dodge === 20 : s.dice.dodge === 1));
    const way = scene(g).ways.find((w) => g.ground.room(g.S.node.room) && scene(g).ids[w.id].state !== "locked").id;
    await g.walk({ way });
    assert.deepEqual([g.S.foe, g.S.wounds], [null, isLucky ? 0 : 1]); assert.match(g.S.story.map((t) => t.telling).join(" "), isLucky ? /get clear of/ : /catches you a blow/);
    g.undo(); assert.equal(g.S.foe.who, STRONG, "and it can be taken back");
  }

  g = beset(22); until(g, (s) => s.dice.blow === 20);
  await g.turn("Have it then", says([{ do: "strike", id: id(g, STRONG) }]));
  assert.ok(g.S.events.some((e) => /had come from .* to give them a beating/.test(e.text))); assert.equal(g.S.factions[g.factionOf(STRONG)].feel, -2, "those who sent them have no new grievance");

  g = beset(22); g.S.wounds = 2; until(g, (s) => s.dice.dodge === 1);
  await g.turn("I look at the ceiling", says([{ do: "struck", id: id(g, STRONG) }]));
  assert.deepEqual([g.S.foe, g.S.wounds > 0 && g.S.wounds < 3, g.S.coins], [null, true, content.trade.coin.start], "a beating costs no money"); assert.match(g.S.story.map((t) => t.telling).join(" "), /found senseless/);
  assert.equal(g.S.factions[g.factionOf(STRONG)].feel, -1, "they have had what they came for"); assert.deepEqual(faults(g), []);
});

const LANDS = Array.from({ length: 14 }, (_, i) => fresh(i + 1));
test("a fighter strikes even if the game master forgets, once a turn, and never from afar", async () => {
  let g = beset(22); until(g, (s) => s.dice.dodge === 1);
  await g.turn("I look up", says([]));
  assert.equal(g.S.wounds, 1); assert.match(g.S.story.map((t) => t.telling).join(" "), /Huck Briar lands a blow on you/);
  g = beset(22); until(g, (s) => s.dice.dodge === 1); const s = scene(g), way = s.ways.find((w) => s.ids[w.id].state !== "locked").id;
  await g.turn("I run", says([{ do: "struck", id: id(g, STRONG) }, { do: "go", id: way }]));
  assert.deepEqual([g.S.wounds, g.S.foe], [1, null], "one blow, not two");
  g = beset(22); g.S.people[STRONG].post = { node: { room: g.ground.hall(g.ground.ofKind("dovecote")[0]).id }, until: 1e9 }; g.arrive(g.S.node, 1);
  assert.equal(g.S.foe, null); await g.wait("hour");
  // Bare hands are bare, whatever is held.
  g = beset(22); g.S.carried.push("an old short sword"); await g.hold("an old short sword"); until(g, (x) => x.dice.blow === 14);
  await g.turn("I punch him", says([{ do: "strike", id: id(g, STRONG), with: "hands" }])); assert.equal(g.S.people[STRONG].hurt, 0);
  g = beset(22); g.S.carried.push("an old short sword"); await g.hold("an old short sword"); until(g, (x) => x.dice.blow === 14);
  await g.turn("I punch him with my bare hands", says([{ do: "strike", id: id(g, STRONG) }])); assert.equal(g.S.people[STRONG].hurt, 0);
  await g.lay("an old short sword"); await g.take("an old short sword"); assert.equal(g.S.held, null, "what is laid down is not in hand when picked up again");
});

test("somebody only comes for a fight after a warning that has had time to sink in", () => {
  const ask = (change) => {
    const kinds = {};
    for (const land of LANDS) {
      const g = Object.assign(Object.create(Game.prototype), land, { S: structuredClone(land.S), asides: [] }); g.arrive({ at: g.ground.settle([g.spot()[0] + 1, g.spot()[1]]) }, 0);
      const { S } = g; S.min = 3 * 1440 + 12 * 60; S.quiet = 9; S.pending = []; S.wounds = 0;
      for (const f of Object.values(S.factions)) Object.assign(f, { feel: -2, asked: 1, stirred: S.min - 300, came: { survey: 1440, warning: S.min - 600 } });
      change(S); callAtOnce(g);
      if (S.coming) { kinds[S.coming.ask.kind] = 1; if (S.coming.ask.kind === "reckoning") assert.ok(mettleOf(g, S.coming.who) > 0, "nobody sends the frail"); }
    }
    return kinds;
  }, every = (S, x) => { for (const f of Object.values(S.factions)) Object.assign(f, x(S)); };
  assert.ok(ask(() => {}).reckoning);
  for (const [why, change] of Object.entries({
    "never warned": (S) => every(S, () => ({ came: { survey: 1440 } })), "warned an hour ago": (S) => every(S, () => ({ came: { warning: S.min - 60 } })), "nothing new, and not a day yet": (S) => every(S, () => ({ stirred: S.min - 700 })),
    "word has not reached them": (S) => every(S, () => ({ stirred: S.min - 30 })), "they only dislike the player": (S) => every(S, () => ({ feel: -1 })), "they came yesterday": (S) => every(S, () => ({ came: { warning: S.min - 600, reckoning: S.min - 1440 } })), "the player is badly hurt": (S) => { S.wounds = 2; }, "middle of the night": (S) => { S.min += 13 * 60; },
  })) assert.ok(!ask(change).reckoning, why);
});

test("whoever comes for a fight says so first, and the page hears of it", async () => {
  const g = fresh(); meet(g, STRONG);
  g.S.coming = { stage: 1, who: STRONG, faction: g.factionOf(STRONG), ask: { kind: "reckoning", text: "because" }, isQuiet: false, from: null };
  assert.match(briefing(g, scene(g), g.weather(), null), /they do not strike this turn/);
  assert.equal(look(g).foe, null);
  await assert.rejects(g.turn(undefined, says([{ do: "struck", id: id(g, STRONG) }], `"You were warned."`)), /muddle/);
  await assert.rejects(new Game(content, 22, structuredClone(g.toSave())).turn(undefined, async () => ({ answer: null })), /muddle/);
  assert.ok(!scene(g).news.at(-1).isTold('"hello, sorry to bother you," says huck.'), "a greeting is no challenge");
  await g.turn(undefined, says([], `"You were warned," says Huck Briar.`));
  const { foe, folk } = look(g);
  assert.equal(foe.who, STRONG); assert.equal(foe.purse, "15 pence"); assert.match(folk.find((p) => p.key === foe.key).match, /match|take them/); assert.deepEqual(faults(g), []);
});

test("only bulky things count, Might says how many, and being full loses nothing", async () => {
  const g = fresh(); g.S.stats = SHEET; meet(g, ABLE);
  assert.deepEqual(armful(g), { has: 0, limit: 2 });
  assert.ok(isBulky(content.things, "a cask of nails") && !isBulky(content.things, "a sealed letter for Sue Barrel") && !isBulky(content.things, "a thing nobody has described") && !isBulky({}, "an anvil"));
  g.S.carried.push("an oak stool", "an old short sword"); g.S.loose[g.S.key] = ["an iron bucket", "a pewter spoon"];
  await assert.rejects(g.take("an iron bucket"), /arms are full/); await g.take("a pewter spoon");
  assert.match(briefing(g, scene(g), g.weather(), null), /arms are full/);
  await g.turn("Thank you", says([{ do: "receive", id: id(g, ABLE), what: "a small cask" }]));
  assert.ok(g.S.loose[g.S.key].includes("a small cask") && !g.S.carried.includes("a small cask"));
  await g.lay("an oak stool"); await g.take("an iron bucket"); assert.deepEqual(faults(g), []);
  // A story already over the limit keeps what it has.
  g.S.carried.push("an anvil", "a sack of flour"); const again = new Game(content, 22, JSON.parse(JSON.stringify(g.toSave()))); assert.equal(again.S.carried.length, g.S.carried.length); await again.lay("an anvil");
});

test("a face is read once a day, and only ever hints", () => {
  const g = fresh(); g.S.stats = { might: 1, wits: 10, charm: 5, guile: 4 }; meet(g, ABLE);
  const line = () => /if the player studies p1 for signs of a lie: ([^\n]+)/.exec(briefing(g, scene(g), g.weather(), null))[1], seen = {};
  for (const nature of ["plain", "guarded", "false"]) { g.S.masks[ABLE] = { nature, heart: null }; seen[nature] = new Set(); for (let d = 0; d < 30; d++) { g.S.min = d * 1440 + 600; g.S.people[ABLE].post.until = 1e9; const now = line(); g.S.turn++; assert.equal(line(), now, "the same all day"); seen[nature].add(now); } }
  for (const [nature, words] of [["plain", /mean what they say/], ["guarded", /holding something back/], ["false", /rings false/]]) { assert.match([...seen[nature]].join(), words); assert.match([...seen[nature]].join(), /cannot tell/); assert.equal(seen[nature].size, 2); }
});

test("an old save gets the new parts, and nonsense in a story is refused in words", () => {
  const g = fresh(), old = JSON.parse(JSON.stringify(g.toSave())); for (const S of [old.S, ...old.past]) { delete S.stats; delete S.held; delete S.foe; }
  const again = new Game(content, 22, old); assert.deepEqual([again.S.stats, again.S.held, again.S.foe], [null, null, null]); assert.equal(view(again).stats.isChosen, false); assert.deepEqual(faults(again), []);
  assert.deepEqual(fightFaults(content.story), []); assert.deepEqual(fightFaults({}), []);
  for (const [bad, words] of [[{ stats: {} }, /name and a what/], [{ suggested: { might: 20 } }, /suggested/], [{ folk: 3 }, /folk/], [{ folk: { strong: "(" } }, /folk\.strong/], [{ folk: { arms: { smith: 4 } } }, /folk\.arms/]]) assert.match(fightFaults(bad).join(), words);
});

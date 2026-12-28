// Robbers, the bank, skills, lessons and locks: node --test tests/skills.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import test from "node:test";
import { entryFor } from "../eye/shapes.js";
import { sendSomebody } from "../src/factions.mjs";
import { squareUp, throwDice } from "../src/fight.mjs";
import { Game, Refusal } from "../src/game.mjs";
import { prompt } from "../src/master.mjs";
import { briefing, memories, scene } from "../src/scene.mjs";
import { lessonsFrom, lockLook, practise, skillFaults, throwWith } from "../src/skills.mjs";
import { bankHere, shopsHere } from "../src/trade.mjs";
import { look, view } from "../src/view.mjs";
import { content, faults } from "./check.mjs";

const SMITH = "Gideon Ash", CHANDLER = "Tamsin Reed", KEEPER = "Bram Cobble", HERMIT = "Old Swithin", ROBBER = "Huck Briar", LOCKS = "lock-picking", PICKS = "a roll of bent lockpicks";
const kept = new Map(), start = (seed = 22) => { if (!kept.has(seed)) kept.set(seed, new Game(content, seed).toSave()); const g = new Game(content, seed, structuredClone(kept.get(seed))); g.S.coming = null; return g; };
const says = (changes, more = {}) => async () => ({ answer: { needs: [], can: "yes", why: "", telling: "So it goes.", gist: "It went.", changes, ...more } });
const away = (g, but = []) => { for (const p of g.data.people) if (!but.includes(p.name)) g.S.people[p.name].post = { node: { room: g.ground.hall(g.ground.ofKind("dovecote")[0]).id }, until: 1e9 }; };
/** The player alone with somebody at their place of work, on the morning of the third day. */
function meet(name, seed) {
  const g = start(seed); away(g); g.S.min = 3 * 1440 + 600;
  const node = { room: g.ground.hall(g.ground.building(g.S.people[name].work)).id }; g.S.people[name].post = { node, until: 1e9 };
  g.arrive(node, 0); Object.assign(g.S, { pending: [], coming: null, quiet: 0 }); return g;
}
const at = (g, test) => { const s = scene(g); briefing(g, s, g.weather(), null); return Object.keys(s.ids).find((i) => test(s.ids[i])); };
const body = (g, name) => at(g, (t) => t.cls === "person" && t.name === name), lesson = (g) => at(g, (t) => t.cls === "lesson"), told = (g, words = "x") => { const s = scene(g, words); return prompt(g, s, briefing(g, s, g.weather(), null), words); };
const numberOf = (g, name) => g.data.people.findIndex((p) => p.name === name), last = (g) => g.S.story.slice(-4).map((t) => t.telling).join(" ");
const until = (g, test) => { for (let n = 0; n < 4000; n++, g.S.turn++) if (test(throwDice(g))) return; throw new Error("the dice never fell that way"); };
/** All money there is, wherever it is. */
const wealth = (g) => g.S.coins + g.S.bank + Object.values(g.S.purses).reduce((a, b) => a + b, 0);
const nextDay = (g, name) => { g.S.min = (Math.floor(g.S.min / 1440) + 1) * 1440 + 600; Object.assign(g.S, { coming: null, pending: [], foe: null }); if (name) g.S.people[name].post = { node: { ...g.S.node }, until: 1e9 }; };

test("only a robber takes money, and what was taken is somewhere and can be got back", async () => {
  const beset = (isRobber) => { const g = meet(ROBBER); g.S.carried.push("an old short sword"); squareUp(g, ROBBER, isRobber); g.S.wounds = 2; return g; };
  let g = beset(false); until(g, (d) => d.dice.dodge === 1); await g.turn("Hm", says([])); assert.equal(g.S.coins, 60); assert.ok(!/gone/.test(last(g)));
  let lostSword = 0;
  for (let i = 0; i < 12; i++) {
    g = beset(true); g.S.turn += i * 40; until(g, (d) => d.dice.dodge === 1); const was = wealth(g); await g.turn("Hm", says([]));
    assert.deepEqual([g.S.coins, g.S.purses[ROBBER], wealth(g)], [0, 60, was]); assert.match(last(g), /carried to the inn; 60 pence( and an? .*)? are gone/); assert.ok(g.S.carried.includes("a folded linen map"));
    if (!g.S.carried.includes("an old short sword")) { lostSword++; const [id, box] = Object.entries(g.S.boxes).find(([, b]) => b.mine.includes("an old short sword")); assert.equal(g.ground.building(id).id, g.S.people[ROBBER].home); assert.ok(box.things.includes("an old short sword")); }
    assert.match(memories(g, ROBBER).join(), /robbed the player in the dark, and got 60 pence/); assert.deepEqual(faults(g), []);
  }
  assert.ok(lostSword > 1 && lostSword < 11, `${lostSword}`);
  const node = { room: g.ground.hall(g.ground.building(g.S.people[ROBBER].work)).id }; g.S.people[ROBBER].post = { node, until: 1e9 }; g.arrive(node, 0); g.S.coming = null; g.S.pending = []; assert.match(told(g), /once robbed the player, and still has 60/);
  until(g, (d) => d.dice.blow === 20); await g.turn("Give it back", says([{ do: "strike", id: body(g, ROBBER) }])); assert.equal(g.S.coins, 60); assert.match(g.S.story.map((t) => t.telling).join(), /still had what they took from you: 60 pence/); assert.deepEqual(faults(g), []);
});

test("a robber can be paid with everything, and not with less", async () => {
  let g = meet(ROBBER); squareUp(g, ROBBER, true); assert.equal(look(g).foe.purse, "60 pence"); assert.match(told(g), /has stopped the player to rob them/); await g.pay(); assert.deepEqual([g.S.foe, g.S.coins, g.S.loot[ROBBER].coins], [null, 0, 60]); assert.match(last(g), /hand over 60 pence/); assert.deepEqual(faults(g), []);
  g = meet(ROBBER); squareUp(g, ROBBER, true); until(g, (d) => d.dice.dodge === 20); await g.turn("Take 5 pence and go", says([{ do: "pay", id: body(g, ROBBER), amount: 5 }])); assert.equal(g.S.foe.isRobber, true); await g.turn("Take all of it", says([{ do: "pay", id: body(g, ROBBER), amount: 55 }])); assert.deepEqual([g.S.foe, g.S.coins, g.S.loot[ROBBER].coins], [null, 0, 60]);
});

test("a robber only comes in the dark, to somebody alone out of doors with money, and seldom", () => {
  const comes = (change) => { const g = start(); let n = 0; for (let h = 0; h < 400; h++) { away(g); Object.assign(g.S, { coming: null, pending: [], foe: null, wounds: 0, coins: 60, quiet: 0, robbedAt: null, min: 4 * 1440 + 22 * 60 + h * 1440, node: { at: g.ground.settle(g.ground.door(g.ground.ofKind("inn")[0])) } }); for (const p of Object.values(g.S.people)) p.feel = 0; change(g); sendSomebody(g); if (g.S.coming?.ask.kind === "robbery") { n++; assert.match(g.person(g.S.coming.who).role, /charcoal|wood|turf|tanner|farmer/); } } return n; };
  const n = comes(() => {}); assert.ok(n > 20 && n < 80, `${n} in 400`);
  for (const [why, change] of Object.entries({ "by day": (g) => { g.S.min -= 10 * 60; }, "no money": (g) => { g.S.coins = 10; }, "not long after another": (g) => { g.S.robbedAt = g.S.min - 1440; }, "in company": (g) => { g.S.people[SMITH].post = { node: g.S.node, until: 1e9 }; }, "indoors": (g) => { g.S.node = { room: g.ground.hall(g.ground.ofKind("inn")[0]).id }; }, "everybody is a friend": (g) => { for (const p of Object.values(g.S.people)) p.feel = 1; }, "badly hurt": (g) => { g.S.wounds = 2; } })) assert.equal(comes(change), 0, why);
  const plain = start(); plain.story = { ...plain.story, robbery: undefined }; plain.S.min = 9 * 1440 + 1380; assert.doesNotThrow(() => sendSomebody(plain));
});

test("a robber says so before anything happens, and is fought like anybody", async () => {
  const g = meet(ROBBER); g.S.coming = { stage: 1, who: ROBBER, faction: null, ask: { kind: "robbery", text: content.story.robbery.ask }, isQuiet: false, from: null };
  assert.match(told(g), /steps out of the dark/); await g.turn(undefined, says([], { telling: '"Your purse. Now," says the man.' })); assert.equal(g.S.foe.isRobber, true); assert.deepEqual(faults(g), []);
  until(g, (d) => d.dice.blow === 20); await g.turn("No", says([{ do: "strike", id: body(g, ROBBER) }])); assert.ok(g.S.events.some((e) => /had tried to rob them/.test(e.text))); assert.equal(g.S.coins, 60);
});

test("money put by is safe, and comes out again to the penny", async () => {
  const g = meet(KEEPER), who = numberOf(g, KEEPER); assert.equal(bankHere(g), KEEPER); await g.save(who, 45); assert.deepEqual([g.S.coins, g.S.bank], [15, 45]); assert.match(g.S.notice, /put 45 pence into the strongbox/);
  await assert.rejects(g.save(who, 16), /not carry so much/); await assert.rejects(g.save(who, -46), /not so much put by/); await assert.rejects(g.save(numberOf(g, SMITH), 1), Refusal);
  assert.match(told(g), /keeps money safe for people in a strongbox.*45 pence there/); assert.match(told(g), /bank \(the id/);
  await g.turn("I take out 20 pence", says([{ do: "bank", id: body(g, KEEPER), amount: 20, how: "out" }])); assert.deepEqual([g.S.coins, g.S.bank], [35, 25]);
  await assert.rejects(g.turn("How is my money?", says([{ do: "bank", id: body(g, KEEPER), amount: 5, how: "out" }])), Refusal); await g.turn("Keep all of it for me", says([{ do: "bank", id: body(g, KEEPER), amount: 35, how: "in" }])); assert.equal(g.S.bank, 60);
  g.S.people[KEEPER].feel = -3; assert.deepEqual([shopsHere(g), bankHere(g)], [[], KEEPER], "a grudge does not keep the player from their own money"); g.S.min += 13 * 60; assert.equal(bankHere(g), null);
  g.S.people[KEEPER].hurt = 4; const next = g.data.people.find((p) => content.trade.traders[p.role] && g.S.people[p.name].hurt < 4).name, h = meet(next); h.S.people[KEEPER].hurt = 4; assert.equal(bankHere(h), next, "it is not lost with its keeper");
});

test("the player says what they are good at, once, in their own words, but not what must be learned here", async () => {
  const g = start(); assert.deepEqual([view(g).skills.isChosen, view(g).skills.suggested.length], [false, 3]); await g.wait("hour");
  const mine = { name: "Whistling", stat: "charm", what: "tunes, bird calls and signals" };
  for (const bad of [[], null, [mine, mine], [mine, mine, mine, mine], [{ ...mine, stat: "luck" }], [{ ...mine, name: "x".repeat(50) }], [{ ...mine, what: "" }], [{ ...mine, name: "smithing" }], [{ ...mine, name: "burglary" }], [{ ...mine, what: "opening locks" }], [5]]) assert.throws(() => g.chooseSkills(bad), Refusal, JSON.stringify(bad));
  g.chooseSkills([mine, content.skills.own[0]]); assert.deepEqual(g.S.skills.map((s) => [s.name, s.level]), [["whistling", 2], ["measuring land", 2]]); assert.throws(() => g.chooseSkills([mine]), /settled/); g.undo(); assert.equal(g.S.skills.length, 2, "going back does not ask again");
  const old = JSON.parse(JSON.stringify(g.toSave())); for (const S of [old.S, ...old.past]) for (const k of ["skills", "hasOwn", "lessons", "picked", "knacks", "bank", "loot", "robbedAt"]) delete S[k]; delete old.S.known.adepts;
  const again = new Game(content, 22, old); assert.deepEqual([again.S.skills, again.S.hasOwn, again.S.bank], [[], false, 0]); assert.deepEqual(faults(again), []);
});

test("a skill helps the dice, only when the game master names one the player has, and use makes better", async () => {
  const g = meet(HERMIT); g.chooseSkills([{ name: "whistling", stat: "charm", what: "tunes and bird calls" }]); const [w] = g.S.skills; let plain = 0, better = 0;
  for (let i = 0; i < 400; i++) { g.S.turn++; const d = throwDice(g); plain += d.rolls.charm.normal; better += throwWith(g, d.dice, w).normal; } assert.ok(better - plain > 40, `${plain} and ${better}`);
  assert.match(told(g), /m1: whistling \(able\): tunes and bird calls. Within it, easy/); const id = at(g, (t) => t.cls === "skill");
  await g.turn("I whistle to the bees", says([], { skill: id })); assert.equal(g.S.story.filter((t) => t.action).at(-1).skill, "whistling"); assert.equal(w.name, "whistling"); assert.equal(g.S.skills[0].uses, 1);
  for (const skill of ["m9", null, 4, "p1"]) { await g.turn("I hum", says([], { skill })); assert.equal(g.S.story.filter((t) => t.action).at(-1).skill, undefined); } await g.turn("I whistle", says([], { skill: id })); assert.equal(g.S.skills[0].uses, 1, "once a day");
  for (let i = 0; i < 14; i++) { nextDay(g); practise(g, "whistling"); } assert.equal(g.S.skills[0].level, 3);
});

test("a trade is learned in three lessons on three days, for money, a favour or friendship", async () => {
  let g = meet(CHANDLER); const who = numberOf(g, CHANDLER), was = wealth(g); assert.match(told(g), /could teach the player candle-making .*: lesson 1 of 3, two hours, for 10 pence, or for a favour .*\(teach l1\)/);
  await g.learn(who, "candle-making", 10); assert.deepEqual([g.S.coins, wealth(g), g.S.min], [50, was, 3 * 1440 + 720]); assert.match(last(g), /lesson 1 of 3/); await assert.rejects(g.learn(who, "candle-making", 10), Refusal);
  nextDay(g, CHANDLER); await assert.rejects(g.learn(who, "candle-making", 3), /price has changed/); await g.learn(who, "candle-making", 10); nextDay(g, CHANDLER); g.S.people[CHANDLER].feel = 1; await g.learn(who, "candle-making", 5); assert.deepEqual([g.S.coins, g.S.skills.map((s) => [s.name, s.level]), g.S.lessons], [35, [["candle-making", 1]], {}]); assert.deepEqual(lessonsFrom(g, CHANDLER), []); assert.deepEqual(faults(g), []);
  g = meet(CHANDLER); const teach = (how, more = []) => says([...more, { do: "teach", id: lesson(g), how }]), promise = [{ do: "deal", id: body(g, CHANDLER), what: "to bring her beeswax" }];
  await assert.rejects(g.turn("Teach me for nothing", teach("free")), Refusal); await assert.rejects(g.turn("4 pence for a lesson", teach("pay")), Refusal); await assert.rejects(g.turn("I'll owe you", teach("favour")), Refusal); assert.equal(g.S.coins, 60);
  await g.turn("I'll bring you beeswax for it", teach("favour", promise)); assert.equal(g.S.coins, 60); nextDay(g, CHANDLER); assert.equal(lessonsFrom(g, CHANDLER)[0].price, 0, "one favour covers the rest"); assert.match(memories(g, CHANDLER).join(), /lesson in candle-making, number 1 of 3, for a favour promised/);
  g.S.people[CHANDLER].feel = -1; await assert.rejects(g.learn(who, "candle-making", 0), Refusal); g = meet(CHANDLER); g.S.people[CHANDLER].feel = 2; assert.equal(look(g).shops[0].lessons[0].price, 0); await g.turn("Show me?", says([{ do: "teach", id: lesson(g), how: "free" }])); assert.equal(g.S.lessons["candle-making"].n, 1);
});

test("people have pastimes nobody wrote down, and those can be learned too, but never locks", async () => {
  const g = meet(HERMIT), id = body(g, HERMIT), knack = (x) => says([{ do: "knack", id, name: "carving spoons", stat: "wits", what: "whittling spoons from green wood", ...x }]);
  for (const bad of [{ name: "lock-picking" }, { name: "thieving" }, { what: "getting past locks" }, { stat: "luck" }, { name: "smithing" }, { name: undefined }]) await assert.rejects(g.turn("What else do you do?", knack(bad)), Refusal, JSON.stringify(bad));
  await g.turn("What else do you do?", knack({})); assert.deepEqual(lessonsFrom(g, HERMIT).map((l) => l.skill.name), ["bee-keeping", "carving spoons"]); await assert.rejects(g.turn("And?", knack({ name: "juggling" })), Refusal);
});

/** Whoever knows about locks in this world. A test may know. */
const adept = (seed) => start(seed).first.people.map((p) => p.name).find((n) => { const g = meet(n, seed); g.S.people[n].feel = 2; return / hides it\. If the player asks/.test(told(g, "locks?")); });
test("a secret skill is hidden from the page, denied to strangers, and taught to those who are trusted", async () => {
  const WHO = adept(22), g = meet(WHO); assert.ok(WHO); assert.match(told(g, "Do you know about locks?"), /denies it, whoever asks/); for (const words of ["Hello", "I check the lock on my bag."]) assert.ok(!told(g, words).includes(LOCKS), "it is not brought up"); assert.ok(!JSON.stringify([view(g), look(g)]).includes(LOCKS)); await assert.rejects(g.learn(numberOf(g, WHO), LOCKS, 0), Refusal);
  g.S.people[WHO].feel = 2; const asked = "Between us, do you know locks?", tell = () => { const s = scene(g, asked); return Object.keys(s.ids).find((i) => s.ids[i].cls === "adept"); };
  const other = g.data.people.find((p) => p.name !== WHO).name, spot = g.S.people[other].post; g.S.people[other].post = { node: g.S.node, until: 1e9 }; assert.match(told(g, asked), /With others here, p\d+ denies it/); g.S.people[other].post = spot; g.arrive(g.S.node, 0); Object.assign(g.S, { coming: null, pending: [] });
  await g.turn(asked, says([{ do: "tell", id: tell() }])); assert.deepEqual(g.S.known.adepts, [LOCKS]); assert.ok(g.S.journal.some((j) => j.text.includes(`knowing ${LOCKS}`)));
  for (let i = 0; i < 3; i++) { if (i) nextDay(g, WHO); const one = lessonsFrom(g, WHO).find((l) => l.skill.name === LOCKS); assert.equal(one.price, 0); await g.learn(numberOf(g, WHO), LOCKS, 0); }
  assert.ok(g.S.carried.includes(PICKS)); assert.equal(g.S.skills.at(-1).opensLocks, true); assert.deepEqual(faults(g), []);
  assert.ok(new Set([1, 2, 3, 4, 5, 6].map((seed) => adept(seed))).size > 2, "it is somebody else in another world");
});

test("a lock opens only with the skill and the tools, once a day, by the dice", async () => {
  const g = start(); away(g); const piece = g.ground.buildings.flatMap((b) => g.holding.of(b).pieces).find((p) => p.key && g.ground.building(p.id).kind !== "dovecote"); g.arrive({ room: piece.room }, 0); g.S.coming = null; g.S.pending = [];
  const box = () => look(g).room.furniture.find((f) => f.piece === piece.id).box, skill = { name: LOCKS, stat: "guile", what: "locks", level: 1, uses: 0, usedOn: null, opensLocks: true, tools: "lockpicks?" };
  await assert.rejects(g.pick({ piece: piece.id }), /no skill at locks/); assert.match(told(g), /pick the lock: it cannot be done, since the player has no skill/); g.S.skills.push(skill); await assert.rejects(g.pick({ piece: piece.id }), /not the tools/); assert.equal(box().canPick, undefined); g.S.carried.push(PICKS); assert.equal(box().canPick, true);
  until(g, () => !lockLook(g, throwDice(g).dice, piece.id).opens); await g.pick({ piece: piece.id }); assert.equal(box().state, "locked"); assert.match(g.S.notice, /will not give today/); await assert.rejects(g.pick({ piece: piece.id }), /tried that lock today/);
  nextDay(g); until(g, () => lockLook(g, throwDice(g).dice, piece.id).opens); const events = g.S.events.filter((e) => e.who === "you").length; await g.pick({ piece: piece.id }); assert.equal(box().state, "open"); assert.equal(g.S.events.filter((e) => e.who === "you").length, events, "nobody saw"); assert.equal(g.S.skills[0].uses, 2); assert.deepEqual(faults(g), []);
  const h = start(); h.S.skills.push({ ...skill, level: 3 }); h.S.carried.push(PICKS); away(h); h.arrive({ room: piece.room }, 0); Object.assign(h.S, { coming: null, pending: [] }); h.S.people[SMITH].post = { node: h.S.node, until: 1e9 }; until(h, () => lockLook(h, throwDice(h).dice, piece.id).opens);
  await h.turn("I pick the lock", says([{ do: "pick", id: at(h, (t) => t.piece?.id === piece.id) }])); assert.ok(h.S.unlocked.includes(piece.id)); assert.ok(h.S.events.some((e) => /seen picking the lock/.test(e.text))); assert.match(memories(h, SMITH).join(), /saw the player picking the lock/);
});

test("a front door can be picked at night, and is only unlocked by it", async () => {
  const g = start(); away(g); g.S.min = 3 * 1440 + 1380; g.S.robbedAt = g.S.min; g.S.skills.push({ name: LOCKS, stat: "guile", what: "locks", level: 3, uses: 0, usedOn: null, opensLocks: true, tools: "lockpicks?" }); g.S.carried.push(PICKS);
  const b = g.ground.buildings.find((x) => g.ground.links(x).some((l) => l.lock && l.id.endsWith("/front"))); g.arrive({ at: g.ground.settle(g.ground.door(b)) }, 0); Object.assign(g.S, { coming: null, pending: [] });
  const door = () => look(g).doors.find((d) => d.building === b.id); assert.deepEqual([door().state, door().canPick], ["locked", true]); until(g, () => lockLook(g, throwDice(g).dice, `${b.id}/front`).opens); await g.pick({ way: door().id }); assert.equal(door().state, "shut");
  g.S.unlocked = []; g.S.picked = {}; g.arrive({ at: g.ground.settle([g.S.node.at[0] + 14, g.S.node.at[1] + 6]) }, 0); Object.assign(g.S, { coming: null, pending: [] }); const far = door(); if (far) { assert.equal(far.canPick, undefined); await assert.rejects(g.pick({ way: far.id }), /Step closer/); } assert.deepEqual(faults(g), []);
});

test("terms are what the player agreed to, and a sum named in passing moves no money", async () => {
  let g = meet(CHANDLER); g.S.people[CHANDLER].feel = 1; const teach = (how, more = []) => says([...more, { do: "teach", id: lesson(g), how }]);
  await assert.rejects(g.turn("5 pence for a lesson", teach("pay", [{ do: "cross", id: body(g, CHANDLER) }])), Refusal, "the price went up on the way"); await assert.rejects(g.turn("What do you teach?", teach("favour", [{ do: "deal", id: body(g, CHANDLER), what: "nothing" }])), Refusal); await assert.rejects(g.turn("I'll take a candle. What do you teach?", teach("favour", [{ do: "deal", id: body(g, CHANDLER), what: "nothing" }])), Refusal); assert.deepEqual([g.S.coins, g.S.lessons], [60, {}]);
  g.S.people[CHANDLER].feel = 2; await assert.rejects(g.turn("Show me", teach("favour", [{ do: "cross", id: body(g, CHANDLER) }])), Refusal, "what was free is no favour owed"); assert.deepEqual(g.S.lessons, {});
  g = meet(KEEPER); await g.save(numberOf(g, KEEPER), 30); await assert.rejects(g.turn("Could I put in 10 pence?", says([{ do: "bank", id: body(g, KEEPER), amount: 10, how: "out" }])), Refusal); for (const words of ["I want to put in 10 pence", "Take these 10 pence and keep them safe"]) await assert.rejects(g.turn(words, says([{ do: "bank", id: body(g, KEEPER), amount: 10, how: "out" }])), Refusal, words); await assert.rejects(g.turn("Give me 10 pence back", says([{ do: "bank", id: body(g, KEEPER), amount: 10, how: "in" }])), Refusal); assert.equal(g.S.bank, 30);
  for (const [words, how, n] of [["Take these 10 pence and keep them safe", "in", 40], ["I need 10 pence out of the strongbox", "out", 30], ["Could I have 10 pence back?", "out", 20], ["I want to put 10 pence back in", "in", 30], ["I leave 10 pence with you", "in", 40]]) { await g.turn(words, says([{ do: "bank", id: body(g, KEEPER), amount: 10, how }])); assert.equal(g.S.bank, n, words); }
  const lone = new Game({ ...content, trade: { ...content.trade, traders: {} } }, 22); lone.S.people[KEEPER].hurt = 4; const [heir] = lone.data.people.filter((p) => p.name !== KEEPER), node = { room: lone.ground.hall(lone.ground.building(lone.S.people[heir.name].work)).id }; lone.S.min = 3 * 1440 + 600; lone.S.coming = null; lone.S.people[heir.name].post = { node, until: 1e9 }; lone.S.node = node; assert.equal(bankHere(lone), heir.name);
});

test("a robber is nobody in particular until they speak, and is gone by daylight", async () => {
  const g = start(); away(g); g.S.known.people.push(ROBBER); g.S.min = 4 * 1440 + 5 * 60; const node = { at: g.ground.settle(g.ground.door(g.ground.ofKind("inn")[0])) }; g.arrive(node, 0); g.S.pending = []; g.S.people[ROBBER].post = { node: g.S.node, until: g.S.min + 300 };
  g.S.coming = { stage: 1, who: ROBBER, faction: null, ask: { kind: "robbery", text: "x" }, isQuiet: false, from: null }; const one = look(g).folk.find((p) => p.isComing); assert.deepEqual([one.name, one.key, one.portrait], [null, "shadow", ""]); assert.ok(!JSON.stringify(look(g).folk).includes(ROBBER)); assert.match(one.figure.coat, /cloak/);
  const h = new Game(content, 22, structuredClone(g.toSave())); await assert.rejects(h.turn("I wait an hour", says([{ do: "wait", until: "hour" }], { telling: '"Your purse. Now."' })), Refusal);
  await g.wait("hour"); assert.ok(g.S.coming); g.S.min += 40; await g.wait("hour"); assert.notEqual(g.S.coming?.ask.kind, "robbery");
});

test("a visitor who has gone by the end of the turn that told of them breaks nothing", async () => {
  const g = meet(SMITH), who = g.data.people.find((p) => g.factionOf(p.name) && p.name !== SMITH).name; g.S.people[who].post = { node: g.S.node, until: g.S.min + 20 };
  g.S.coming = { stage: 1, who, faction: g.factionOf(who), ask: { kind: "survey", text: "to put their case" }, isQuiet: false, from: null };
  await g.turn("I wait", says([{ do: "wait", until: "evening" }], { telling: `"I am ${who}, of ${g.factionOf(who)}."` })); assert.deepEqual(faults(g), []);
});

test("a world's skills are checked, and a world may do without them, or without robbers and a bank", async () => {
  const shape = (k) => entryFor(content.things, k); assert.deepEqual(skillFaults(content.skills, content, shape), []); assert.deepEqual(skillFaults(undefined), []); for (const bad of [null, [], { own: 1 }, { own: [null], taught: {}, secret: [null] }, { own: [{ name: "burgling", stat: "guile", what: "locks", opensLocks: true }], taught: {}, secret: content.skills.secret }]) assert.ok(skillFaults(bad).length);
  const broken = structuredClone(content.skills); broken.own[0].stat = "luck"; broken.own[1] = structuredClone(broken.secret[0]); broken.taught.wizard = { name: "spells", stat: "wits", what: "x", fee: 0 }; broken.secret[0].tools = "("; broken.secret[0].gives = "a wand"; broken.taught.miller.name = "smithing";
  const all = skillFaults(broken, content, shape).join("; "); for (const x of [/lean on one of/, /no wizard/, /fee that is/, /tools of lock-picking/, /wand has no shape/, /same name/, /cannot be the player's own/]) assert.match(all, x);
  const { skills: _, ...plain } = content, { bank: __, ...trade } = content.trade, g = new Game({ ...plain, trade }, 22); assert.deepEqual([view(g).skills, view(g).bank], [null, null]); assert.ok(!/SKILLED IN|pick the lock|knack/.test(told(g))); await g.wait("hour"); assert.deepEqual(faults(g), []);
});

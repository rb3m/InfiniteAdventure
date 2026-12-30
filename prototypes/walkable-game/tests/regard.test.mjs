// The clock and the witnesses are set by hand. Nothing here asks a model.
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { applyAll } from "../src/changes.mjs";
import { sendSomebody, turnAway } from "../src/factions.mjs";
import { squareUp, strike as landBlow } from "../src/fight.mjs";
import { Game } from "../src/game.mjs";
import { ordersFrom } from "../src/making.mjs";
import { DAY, hasHeardDeed, knowsOf, talkOfYou } from "../src/people.mjs";
import { wouldCome } from "../src/party.mjs";
import { PEOPLES } from "../src/peoples.mjs";
import { bloodPrice, feelFor, heardDeeds, HUNTED, playerBlow, rememberDeed, standsAt, stepOf, TURNED, weightFor } from "../src/regard.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { peoplesView } from "../src/standing.mjs";
import { lessonsFrom } from "../src/skills.mjs";
import { shopsHere } from "../src/trade.mjs";
import { storyWords } from "../src/words.mjs";
import { content } from "./check.mjs";

const seed = 22, part = { ...content, data: structuredClone(content.data), peoples: { dial: 4, list: PEOPLES.peoples } };
const [victim, witness, stranger] = ["Vane Tolliver", "Huck Briar", content.data.people.find((p) => !["Vane Tolliver", "Huck Briar"].includes(p.name)).name];
const g = new Game(part, seed), start = structuredClone(g.S), base = 4 * DAY + 12 * 60;
let active;
function fresh(violence = 0) {
  g.S = structuredClone(start);
  Object.assign(g.S, { min: base, coming: null, sent: null, foe: null, pending: [], wounds: 0, wrongs: [], deals: [], quiet: 5, ties: false });
  g.made = { draft: { dials: { violence } } };
  g.spared = new Set();
  for (const p of g.first.people) Object.assign(g.S.people[p.name], { hurt: 0, feel: 0, isAway: false, awayUntil: 0, post: null });
  g.S.bonds.feel = {};
  const { ground } = g, house = ground.building(g.S.people[victim].home);
  const node = { room: ground.hall(house).id }, away = { room: ground.hall(ground.ofKind("dovecote")[0]).id };
  for (const p of g.first.people) g.S.people[p.name].post = { node: away, until: 1e9 };
  g.arrive(node, 0);
  g.S.lastSeen = { at: g.spot(), min: base };
  put(victim);
  active = scene(g);
}
function put(name) { g.S.people[name].post = { node: g.S.node, until: 1e9 }; }
const id = (s, name) => s.people.find((i) => s.ids[i].name === name);
const changes = (s, c, words = "") => applyAll(g, s, [c], { words }).reason;
const strike = (s = active) => { s.dice.blow = 20; assert.equal(changes(s, { do: "strike", id: id(s, victim) }), undefined); };
const kill = (s = active) => assert.equal(changes(s, { do: "kill", id: id(s, victim) }, "I kill him"), undefined);
const wrong = (n = 3, by = witness, at = active.at) => rememberDeed(g, { ...active, at, people: by ? ["w"] : [], ids: { w: { name: by } } }, victim, n > 1 ? "killed" : n < 0 ? "tended" : "beaten", n);
const add = (n) => { for (let i = 0; i < n; i++) wrong(); };

test("a senseless victim remembers who began, through each sort of fight", () => {
  fresh(); strike(); kill();
  assert.deepEqual(g.S.wrongs.map((d) => d.weight), [1, 3]);
  for (const kind of ["reckoning", "robbery", "holdup", "vengeance", "blood-fight", "struck first"]) {
    fresh();
    if (kind === "struck first") squareUp(g, victim);
    else g.S.coming = { stage: 1, who: victim, faction: null, ask: { kind } };
    strike();
    assert.deepEqual(g.S.wrongs, [], kind);
    assert.equal(playerBlow(g, victim).isSent, true, kind);
    g.S.coming = null;
    g.S.min += 15;
    kill();
    assert.deepEqual(g.S.wrongs.map((d) => d.weight), [1], kind);
  }
});

test("a murder is one deed of three, five of them are hunted and four are not, and a night's body is found that morning", () => {
  fresh(); strike(); kill();
  put(witness); g.S.wrongs.forEach((d) => { d.saw = [witness]; d.people = "human"; });
  assert.equal(weightFor(g, witness), 3);
  // Whoever only knows of the beating still holds that against them.
  g.S.wrongs[1].saw = []; g.S.wrongs[1].knownFrom = null;
  assert.equal(weightFor(g, witness), 1);
  assert.deepEqual([4, 5].map((n) => stepOf(3 * n)), [TURNED, HUNTED]);
  for (const [hour, days] of [[2, 0], [6.9, 0], [7, 1], [15, 1]]) {
    fresh(); g.S.min = 4 * DAY + hour * 60; wrong(3, null);
    assert.equal(g.S.wrongs[0].knownFrom, (4 + days) * DAY + 7 * 60, String(hour));
  }
});

test("seeing to another's serious wounds counts once, and your own blow earns nothing", () => {
  for (const isMine of [false, true]) {
    fresh();
    if (isMine) strike();
    else g.S.people[victim].hurt = 3;
    g.S.carried.push("a rolled linen bandage", "a rolled linen bandage");
    const s = scene(g), remedy = s.carried.find((i) => s.ids[i].kind === "a rolled linen bandage");
    const c = { do: "use", id: remedy, to: id(s, victim) };
    assert.equal(changes(s, c), undefined);
    assert.deepEqual(g.S.wrongs.map((d) => d.weight), isMine ? [1] : [-2]);
    g.S.min += DAY;
    assert.equal(changes(s, c), undefined);
    assert.equal(g.S.wrongs.length, 1);
  }
});

test("witnesses and victims know first, and word goes no farther than news", () => {
  fresh(); put(witness); active = scene(g); strike(); kill();
  const [beating, death] = g.S.wrongs;
  assert.equal(death.knownFrom, base);
  assert.ok(hasHeardDeed(g, witness, death));
  assert.ok(!hasHeardDeed(g, stranger, death));
  assert.ok(!talkOfYou(g, stranger).some((e) => e.isDeath));
  assert.ok(hasHeardDeed(g, witness, beating));
  g.S.min += DAY;
  assert.ok(hasHeardDeed(g, stranger, death));
  assert.ok(talkOfYou(g, stranger).some((e) => e.isDeath));
  assert.ok(!hasHeardDeed(g, stranger, { ...death, zone: "elsewhere", saw: [stranger] }));
  assert.ok(!hasHeardDeed(g, stranger, { ...death, at: [1e5, 1e5] }));
  fresh(); strike();
  assert.ok(hasHeardDeed(g, victim, g.S.wrongs[0]));
  assert.equal(g.S.wrongs[0].knownFrom, base + 120);
});

test("a body by a road is found next morning, but a wild or buried one stays unknown", () => {
  fresh();
  const road = g.ground.ways.find((w) => w.cls === "road") ?? g.ground.ways[0];
  g.S.node = { at: road.points[0] };
  rememberDeed(g, { ...active, at: road.points[0], building: null, people: [] }, victim, "killed", 3);
  const d = g.S.wrongs[0];
  assert.equal(d.knownFrom, 5 * DAY + 7 * 60);
  g.S.min = d.knownFrom;
  assert.equal(hasHeardDeed(g, stranger, d), false);
  g.S.min += DAY;
  assert.equal(hasHeardDeed(g, stranger, d), true);
  g.S.node = { at: [1e5, 1e5] };
  rememberDeed(g, { ...active, at: g.S.node.at, building: null, people: [] }, victim, "killed", 3);
  assert.equal(g.S.wrongs.at(-1).knownFrom, null);
  g.S.node = { room: "below" };
  rememberDeed(g, { ...active, building: { isDelve: true }, people: [] }, victim, "killed", 3);
  assert.equal(g.S.wrongs.at(-1).knownFrom, null);
});

test("the briefing leaves an unfound killing out even when old loud news reaches somebody", () => {
  fresh(); strike(); kill();
  g.S.wrongs.at(-1).knownFrom = null;
  g.S.min += DAY;
  put(stranger);
  const e = g.S.events.findLast((x) => x.isDeath), s = scene(g);
  assert.ok(knowsOf(g, stranger, e));
  assert.ok(!talkOfYou(g, stranger).includes(e));
  assert.doesNotMatch(briefing(g, s, g.weather(), null), /the player killed|has heard about the player: .*killed/i);
  const d = g.S.wrongs.at(-1);
  g.S.wrongs.push({ ...d, saw: [stranger] });
  const asked = scene(g), told = briefing(g, asked, g.weather(), null);
  assert.match(told, /before anything else .* asks about/);
  const question = Object.keys(asked.ids).find((i) => asked.ids[i].cls === "regard" && asked.ids[i].by === stranger);
  assert.equal(changes(asked, { do: "tell", id: question }), undefined);
  assert.doesNotMatch(briefing(g, scene(g), g.weather(), null), /before anything else .* asks about/);
  g.S.regardAsked = {};
  g.S.people[stranger].feel = 2;
  assert.match(briefing(g, scene(g), g.weather(), null), /asks for the player's side first, as a troubled friend/);
});

test("the steps read the sum, friends keep their feeling, and a foe of the victim leaves it out", () => {
  fresh();
  assert.deepEqual([0, 2, 3, 5, 6, 9, 10, 14, 15].map(stepOf), [0, 0, 1, 1, 2, 2, 3, 3, 4]);
  wrong();
  assert.equal(standsAt(g, witness), 1);
  assert.equal(feelFor(g, witness), -1);
  g.S.people[witness].feel = 1;
  assert.equal(feelFor(g, witness), 0);
  wrong();
  assert.equal(feelFor(g, witness), -2);
  assert.ok(!shopsHere(g).includes(witness));
  add(3);
  assert.equal(standsAt(g, witness), HUNTED);
  g.S.people[witness].feel = 2;
  assert.equal(feelFor(g, witness), 2);
  assert.equal(standsAt(g, witness), 0);
  assert.equal(weightFor(g, witness), 15);
  g.S.bonds.feel[witness] = { [victim]: 4 };
  assert.equal(weightFor(g, witness), 0);
});

test("shut folk refuse trade, lessons, making and company", () => {
  fresh();
  const worker = stranger, b = g.ground.building(g.S.people[worker].work);
  g.arrive({ room: g.ground.hall(b).id }, 0);
  put(worker);
  g.S.people[worker].feel = 2;
  for (let n = 0; n < 2; n++) wrong(3, worker);
  const s = scene(g);
  assert.ok(shopsHere(g).includes(worker));
  assert.ok(lessonsFrom(g, worker).some((l) => !l.not));
  assert.equal(typeof wouldCome(g, s, worker).wage, "number");
  g.S.people[worker].feel = 1;
  assert.ok(!shopsHere(g).includes(worker));
  assert.ok(lessonsFrom(g, worker).every((l) => l.not === "cold"));
  assert.match(wouldCome(g, s, worker).why, /wants nothing/);
  const craft = g.first.people.find((p) => p.work === "tannery").name;
  const shop = g.ground.building(g.S.people[craft].work);
  g.arrive({ room: g.ground.hall(shop).id }, 0);
  put(craft);
  assert.ok(ordersFrom(g, craft).length);
  for (let n = 0; n < 2; n++) wrong(3, craft);
  assert.deepEqual(ordersFrom(g, craft), []);
});

test("a different people does not add a deed to its own, and a beast is no victim", () => {
  fresh();
  const name = PEOPLES.peoples[0].id, p = g.person(victim), other = g.person(witness);
  try {
    p.people = name;
    wrong();
    assert.equal(g.S.wrongs[0].people, name);
    assert.equal(weightFor(g, witness), 0);
    other.people = name;
    assert.equal(weightFor(g, witness), 3);
    g.S.met = [witness];
    assert.equal(peoplesView(g)[0].name, PEOPLES.peoples[0].en.many);
    p.beast = {};
    wrong();
    assert.equal(g.S.wrongs.length, 1);
  } finally { delete p.people; delete other.people; delete p.beast; }
});

test("a companion's blow is the player's, and an unarmed demand never gets a blow back", () => {
  fresh();
  const out = { recall() {}, sway() {}, deed() {}, by: { name: witness, them: 2 } };
  landBlow(g, active, victim, null, out);
  assert.deepEqual(g.S.wrongs.map((d) => d.weight), [1]);
  fresh(3);
  g.S.coming = { stage: 1, who: victim, ask: { kind: "blood-demand" } };
  active.dice.blow = 1;
  assert.equal(changes(active, { do: "strike", id: id(active, victim) }), undefined);
  assert.equal(g.S.wounds, 0);
  assert.equal(g.S.foe, null);
});

test("time wears down the whole, kindness counts, and only full payment clears a blood price", () => {
  fresh(); put(witness); add(4);
  g.S.min += 10 * DAY; assert.equal(weightFor(g, witness), 11);
  g.S.min += 100 * DAY; assert.equal(weightFor(g, witness), 6);
  wrong(-2); assert.equal(weightFor(g, witness), 4);
  const s = scene(g), price = bloodPrice(g, witness), amount = price.sum;
  const pay = { do: "pay", id: id(s, witness), amount, for: "blood" };
  assert.equal(amount, 4 * g.trade.coin.peace);
  g.S.coins = amount - 1;
  assert.match(changes(s, pay), /has not the money/);
  g.S.coins = amount * 2;
  assert.match(changes(s, { ...pay, amount: amount - 1 }), /paid in full/);
  assert.equal(changes(s, pay), undefined);
  assert.equal(g.S.coins, amount);
  assert.equal(weightFor(g, witness), 0);
  assert.equal(g.S.wrongs.at(-1).what, "paid");
  wrong();
  assert.equal(weightFor(g, witness), 3);
  assert.equal(bloodPrice(g, witness), null);
  g.S.min += 5 * DAY;
  assert.equal(bloodPrice(g, witness).points, 3);
  const trade = g.trade;
  try { g.trade = null; assert.equal(bloodPrice(g, witness), null); } finally { g.trade = trade; }
});

test("a town can ask once in a day, but only on entry and from a majority that has heard", () => {
  fresh();
  g.arrive({ room: g.ground.hall(g.ground.ofKind(g.story.gather)[0]).id }, 0);
  put(witness);
  add(1);
  turnAway(g, null); assert.equal(g.S.coming ?? g.S.sent, null);
  add(3);
  assert.equal(standsAt(g, witness), TURNED);
  turnAway(g, null);
  assert.equal((g.S.coming ?? g.S.sent)?.ask.kind, "turn-away");
  g.S.sent = g.S.coming = null;
  turnAway(g, null); assert.equal(g.S.coming ?? g.S.sent, null);
  g.S.min += DAY;
  turnAway(g, null); assert.equal((g.S.coming ?? g.S.sent)?.ask.kind, "turn-away");
});

test("hunted visitors obey the violence dial, time, health and the other constraints", () => {
  for (const [violence, kind] of [[0, undefined], [3, "blood-demand"], [8, "blood-fight"]]) {
    fresh(violence); put(witness); add(5);
    g.S.wounds = 1;
    sendSomebody(g); assert.equal(g.S.huntedAt, undefined);
    g.S.wounds = 0; g.S.trek = {};
    sendSomebody(g); assert.equal(g.S.huntedAt, undefined);
    delete g.S.trek;
    g.S.coming = { stage: 0, who: stranger, ask: { kind: "road" } };
    sendSomebody(g); assert.equal(g.S.huntedAt, undefined);
    g.S.coming = null;
    sendSomebody(g);
    assert.equal((g.S.coming ?? g.S.sent)?.ask.kind, kind);
    if (!kind) continue;
    const c = g.S.coming ?? g.S.sent;
    assert.ok(heardDeeds(g, c.who).length);
    g.S.coming = c; g.S.sent = null;
    g.welcome();
    assert.equal(Boolean(g.S.foe?.isBlood), violence === 8);
    g.S.foe = null;
    for (const elapsed of [DAY, 2 * DAY]) {
      g.S.min = base + elapsed; g.S.lastSeen = { at: g.spot(), min: g.S.min };
      sendSomebody(g);
      assert.equal((g.S.coming ?? g.S.sent)?.ask.kind, elapsed === DAY ? undefined : kind);
    }
  }
});

test("a spoken blood demand is settled as news and starts no fight", async () => {
  fresh(3); put(witness); add(5);
  sendSomebody(g);
  g.tellPlainly();
  const who = g.S.coming.who, { sum } = bloodPrice(g, who);
  const turn = await g.turn("", async (prompt) => {
    assert.match(prompt, /asks for the blood price/);
    return { answer: { needs: [], changes: [], telling: `“I am ${who}. Pay ${sum} pence for what you did.”`, gist: "", can: "yes" } };
  });
  assert.match(turn.telling, /Pay .* pence/);
  assert.equal(g.S.foe, null);
  assert.equal(g.S.coming, null);
  assert.match(g.S.journal.at(-1).text, /blood price/);
});

test("the existing pay button settles a blood fight, and taking it back restores it", async () => {
  fresh(8); put(witness); add(5);
  sendSomebody(g);
  g.welcome();
  const who = g.S.foe.who, { sum } = bloodPrice(g, who);
  g.S.coins = sum - 1;
  await assert.rejects(g.pay());
  assert.equal(g.S.foe.who, who);
  assert.equal(g.S.wrongs.length, 5);
  g.S.coins = sum;
  await g.pay();
  assert.equal(g.S.foe, null);
  assert.equal(weightFor(g, who), 0);
  assert.match(g.S.notice, /accepts the blood price/);
  g.undo();
  assert.equal(g.S.foe.who, who);
  assert.equal(weightFor(g, who), 15);
});

test("a real turn can be undone, and both old and new saves load", async () => {
  fresh(); put(witness);
  await g.attempt(() => { strike(); kill(); });
  assert.equal(g.S.wrongs.length, 2);
  const save = JSON.parse(JSON.stringify(g.toSave()));
  const loaded = new Game(part, seed, save);
  assert.deepEqual(loaded.S.wrongs, g.S.wrongs);
  g.undo();
  assert.equal(g.S.wrongs.length, 0);
  delete save.S.wrongs;
  assert.deepEqual(new Game(part, seed, save).S.wrongs, []);
  const old = new Game(content, seed);
  rememberDeed(old, active, victim, "killed", 3);
  assert.ok(!Object.hasOwn(old.S, "wrongs"));
  assert.equal(weightFor(old, witness), 0);
});

test("300 histories keep their feelings, can be mended, and only informed folk can hunt", () => {
  fresh(8); put(witness);
  const saved = structuredClone(g.S), rng = random(seed, "deed tests");
  for (let trial = 0; trial < 300; trial++) {
    g.S = structuredClone(saved);
    for (let n = 0, limit = rng.whole(1, 24); n < limit; n++) {
      wrong(rng.pick([-2, 1, 3]), rng.pick([null, stranger, witness, witness]));
      g.S.min += rng.whole(0, 12) * DAY;
    }
    const feelings = Object.fromEntries(Object.entries(g.S.people).map(([n, p]) => [n, p.feel]));
    g.S.lastSeen = { at: g.spot(), min: g.S.min };
    sendSomebody(g);
    const c = g.S.coming ?? g.S.sent;
    if (c?.ask.kind === "blood-fight") assert.equal(standsAt(g, c.who), HUNTED);
    for (const name of [witness, stranger]) {
      const score = weightFor(g, name), price = bloodPrice(g, name);
      assert.ok(score >= 0);
      if (!price) { assert.equal(score, 0); continue; }
      const before = g.S.wrongs.length;
      g.S.coins = price.sum;
      const s = { at: g.spot(), people: ["p"], ids: { p: { cls: "person", name } } };
      assert.equal(changes(s, { do: "pay", id: "p", for: "blood", amount: price.sum }), undefined);
      assert.equal(weightFor(g, name), 0);
      g.S.wrongs.length = before;
    }
    assert.deepEqual(Object.fromEntries(Object.entries(g.S.people).map(([n, p]) => [n, p.feel])), feelings);
  }
});

test("the page uses met folk and Wits, and every new story and page sentence has Spanish", () => {
  fresh(); wrong();
  g.S.stats = { wits: 7 };
  assert.deepEqual(peoplesView(g), []);
  g.S.met = [stranger];
  assert.equal(peoplesView(g)[0].feeling.say[0], "regard.unknown");
  g.S.met.push(witness);
  assert.equal(peoplesView(g)[0].feeling.say[0], "regard.wary");
  g.S.stats.wits = 1;
  assert.equal(peoplesView(g)[0].feeling.say[0], "regard.unknown");
  const page = (lang) => JSON.parse(readFileSync(new URL(`../lang/${lang}/interface.json`, import.meta.url)));
  const en = page("en"), es = page("es");
  for (const key of ["heading", "humans", "unknown", "clear", "wary", "shut", "turned", "hunted", "asked", "uneasy"]) {
    assert.notEqual(en[`regard.${key}`], es[`regard.${key}`]);
    assert.ok(es[`regard.${key}`]);
  }
  for (const key of ["paid", "turn-away", "blood-demand", "blood-fight"]) {
    assert.notEqual(storyWords("en").line(`regard.${key}`), storyWords("es").line(`regard.${key}`));
    assert.ok(storyWords("es").line(`regard.${key}`));
  }
});

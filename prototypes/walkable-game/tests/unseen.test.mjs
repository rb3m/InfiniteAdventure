// Bodies, witnesses and answers, by the game's clock. The game master is a stub.
import assert from "node:assert/strict";
import test from "node:test";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { knowsDead } from "../src/bonds.mjs";
import { applyAll } from "../src/changes.mjs";
import { advance, noticePlayer, sendSomebody } from "../src/factions.mjs";
import { Game } from "../src/game.mjs";
import { whereabouts } from "../src/ken.mjs";
import { prompt } from "../src/master.mjs";
import { DAY, knowsOf } from "../src/people.mjs";
import { PEOPLES } from "../src/peoples.mjs";
import { heardDeeds } from "../src/regard.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { alibisFor, answerKind, answerWhere, askWhere, causeToAsk, confess, deathsOn, endSighting, leaveQuestions, meetQuestions, namesKiller, noteSighting, unseenKilling } from "../src/unseen.mjs";
import { view } from "../src/view.mjs";
import { readingOf, storyWords } from "../src/words.mjs";
import { content } from "./check.mjs";

const victim = "Vane Tolliver", witness = "Huck Briar";
const other = content.data.people.find((p) => ![victim, witness].includes(p.name)).name;
const seed = 22, noon = 4 * DAY + 12 * 60, dawn = 5 * DAY + 7 * 60;
const peoples = { dial: 4, list: PEOPLES.peoples };
const plain = new Game(content, seed), start = structuredClone(plain.S);
const group = new Game({ ...content, peoples }, seed), groupStart = structuredClone(group.S);
const roomOf = (g, id) => ({ room: g.ground.hall(g.ground.building(id)).id });
function put(g, name, node = g.S.node) {
  g.S.people[name].post = { node, until: 1e9 };
}
function fresh(hasPeoples = false, min = noon) {
  const g = hasPeoples ? group : plain;
  g.S = structuredClone(hasPeoples ? groupStart : start);
  Object.assign(g.S, { min, coming: null, sent: null, foe: null, pending: [], wounds: 0, quiet: 0, ties: false,
    sightings: [], bodies: [], blows: [] });
  g.past = []; g.asides = []; g.receipts = [];
  for (const p of g.data.people) {
    Object.assign(g.S.people[p.name], { hurt: 0, feel: 0, isAway: false, awayUntil: 0, errand: null });
    put(g, p.name, roomOf(g, g.ground.ofKind("dovecote")[0].id));
  }
  g.S.bonds.feel = { [witness]: { [victim]: 13 } };
  g.arrive(roomOf(g, g.S.people[victim].home), 0);
  put(g, victim);
  return g;
}
const idOf = (s, name) => s.people.find((id) => s.ids[id].name === name);
const blow = (g) => {
  const s = scene(g);
  s.dice.blow = 20;
  assert.equal(applyAll(g, s, [{ do: "strike", id: idOf(s, victim) }]).reason, undefined);
};
const kill = (g, words = "I kill him") => {
  g.S.people[victim].hurt = 3;
  const s = scene(g);
  assert.equal(applyAll(g, s, [{ do: "kill", id: idOf(s, victim) }], { words }).reason, undefined);
  return g.S.bodies.at(-1);
};
const moveClock = (g, min, isHere = false) => { g.S.min = min; deathsOn(g, isHere); };
const dice = (hard) => ({ guile: { hard } });
const say = (telling, changes = []) => async () => ({ answer: { needs: [], can: "yes", telling, gist: telling, changes } });
const clean = (g) => {
  const s = scene(g);
  return prompt(g, s, briefing(g, s, g.weather(), null), "Hello", null);
};
function seenAt(g, name, at, min = g.S.min) {
  g.S.min = min;
  noteSighting(g, [name], at);
  endSighting(g.S);
}

test("only a seen killing changes faction feeling or puts the killer in the news", () => {
  for (const hasPeoples of [false, true]) {
    const g = fresh(hasPeoples), f = g.factionOf(victim), state = g.S.factions[f], feel = state.feel;
    put(g, witness);
    assert.equal(kill(g), undefined);
    const e = g.S.events.findLast((e) => e.isDeath);
    assert.ok(e.loud && e.retold);
    assert.equal(e.who, "you"); assert.equal(state.feel, Math.max(-3, feel - 2));
    if (hasPeoples) assert.ok(heardDeeds(g, witness).some((d) => d.what === "killed"));
    fresh(hasPeoples);
    const before = structuredClone(g.S.factions), word = g.S.bonds.words.length;
    const body = kill(g);
    assert.equal(g.S.people[victim].hurt, 4);
    assert.deepEqual(g.S.factions, before);
    assert.equal(g.S.bonds.words.length, word);
    assert.ok(!g.S.events.some((e) => e.isDeath && e.about === victim));
    assert.ok(!g.S.wrongs?.length && !body.saw.length);
    put(g, witness);
    assert.match(whereabouts(g, scene(g), witness, victim), /has not seen/);
    assert.doesNotMatch(clean(g), /the player killed Vane/i);
  }
});

test("a companion sees the killing and takes it to heart, and the word goes no farther", () => {
  const g = fresh(true);
  g.S.along.push({ name: witness, since: g.S.min, upset: [] });
  const body = kill(g), [d] = g.S.wrongs;
  assert.deepEqual(body.saw, [witness]); assert.deepEqual(d.saw, [witness]);
  assert.equal(d.knownFrom, null);
  assert.ok(knowsDead(g, witness, victim));
  assert.equal(g.S.along[0].upset[0]?.what, "killing");
  assert.ok(!heardDeeds(g, other).length);
});

test("unseen recent blows are retracted by their actual changes, even at both limits", () => {
  for (const hasPeoples of [false, true]) {
    const g = fresh(hasPeoples), f = g.factionOf(victim), rival = g.faction(f).enemy;
    const own = g.S.factions[f], enemy = g.S.factions[rival];
    own.feel = -2; enemy.feel = 3;
    blow(g);
    const e = g.S.events.at(-1);
    assert.equal(own.feel, -3); assert.equal(enemy.feel, 3);
    assert.ok(g.S.bonds.words.some((w) => w.event === e.n));
    kill(g);
    assert.equal(own.feel, -2); assert.equal(enemy.feel, 3);
    assert.equal(own.swayed?.filter((x) => x.blow).length, 0);
    assert.ok(e.secret && !e.loud && !e.retold);
    assert.ok(!g.S.wrongs?.length);
    assert.ok(!g.S.bonds.words.some((w) => w.event === e.n));

    fresh(hasPeoples); put(g, witness); blow(g);
    const seen = g.S.events.at(-1);
    put(g, witness, roomOf(g, g.ground.ofKind("dovecote")[0].id));
    kill(g);
    assert.ok(seen.loud && !seen.secret);
    moveClock(g, dawn + DAY);
    assert.equal(causeToAsk(g, witness, g.S.bodies[0]), "quarrel");
  }
});

test("a blow more than two hours ago is not retracted, and words already told are kept", () => {
  const g = fresh();
  blow(g);
  const e = g.S.events.at(-1), word = g.S.bonds.words.find((w) => w.event === e.n);
  word.told.push(witness);
  kill(g);
  assert.ok(e.secret && g.S.bonds.words.includes(word));
  fresh();
  blow(g);
  const old = g.S.events.at(-1);
  g.S.min += 120;
  kill(g);
  assert.ok(old.loud && !old.secret);
});

test("a house and a road yield a body next morning, the wilds and a dungeon never do", async () => {
  for (const [hour, day] of [[2, 4], [6.9, 4], [7, 5], [14, 5]]) {
    const g = fresh(false, 4 * DAY + hour * 60);
    assert.equal(kill(g).found.due, day * DAY + 7 * 60);
  }
  const g = fresh(false, 4 * DAY + 22 * 60);
  const body = kill(g);
  g.S.lastSeen = null;
  for (let n = 0; n < 10 && g.S.min < dawn; n++) {
    await g.wait("morning");
    // News can wake the player. Set it aside and go back to sleep.
    g.S.pending = [];
  }
  const found = g.S.events[g.S.bodies[0].event - 1];
  assert.deepEqual([found.min, found.who, found.about, found.isDeath, found.loud], [body.found.due, victim, victim, true, true]);
  assert.ok(!found.retold);
  assert.match(g.S.journal.at(-1).text, /was found dead/);
  moveClock(g, dawn + DAY);
  assert.equal(g.S.events.filter((e) => e.kind === "found-dead").length, 1);
  assert.ok(knowsDead(g, witness, victim));
  put(g, witness);
  assert.match(briefing(g, scene(g), g.weather(), null), /mourns Vane Tolliver/);

  fresh();
  const road = g.ground.ways.find((w) => w.cls === "road") ?? g.ground.ways[0];
  g.S.node = { at: road.points[0] }; put(g, victim);
  assert.equal(kill(g).found.due, dawn);
  const field = fresh();
  field.S.node = { at: [1e5, 1e5] };
  assert.equal(unseenKilling(field, { at: field.S.node.at, people: [], ids: {} }, victim, 3), true);
  assert.equal(field.S.bodies[0].found, null);
  fresh();
  unseenKilling(g, { at: g.spot(), building: { isDelve: true }, people: [], ids: {} }, victim, 3);
  assert.equal(g.S.bodies[0].found, null);
});

test("a discovery on a long trip brings no news to the page until somebody tells", () => {
  const g = fresh();
  const body = kill(g);
  g.arrive({ at: [body.at[0] + 200, body.at[1] + 200] }, DAY);
  assert.ok(body.event);
  assert.ok(!g.S.pending.some((p) => p.event === body.event));
  assert.doesNotMatch(JSON.stringify(view(g)), /was found dead/);
  assert.ok(knowsOf(g, witness, g.S.events[body.event - 1]));
});

test("sightings join, expire, and count only at the place and time somebody saw", () => {
  const g = fresh(), at = scene(g).at;
  put(g, witness);
  noticePlayer(g);
  g.S.min += 20; noticePlayer(g);
  assert.deepEqual(g.S.sightings.at(-1).saw, [victim, witness].sort());
  assert.equal(g.S.sightings.at(-1).to - g.S.sightings.at(-1).from, 20);
  moveClock(g, g.S.min + 3 * DAY + 1);
  assert.deepEqual(g.S.sightings, []);
  for (const [gap, min, who, reason] of [[150, noon - 60, witness, "near"], [150, noon + 299, witness, "near"],
    [151, noon, witness, null], [150, noon - 61, witness, null], [150, noon + 300, witness, null], [0, noon, victim, null]]) {
    fresh(false, Math.min(noon, min));
    seenAt(g, who, [at[0] + gap, at[1]], min);
    g.S.min = noon;
    const body = kill(g);
    assert.equal(causeToAsk(g, other, body), null);
    moveClock(g, dawn + DAY + 5 * 60);
    assert.equal(causeToAsk(g, other, body), reason);
  }
});

test("an alibi can hold even alongside a nearby sighting, and needs a living witness", () => {
  const g = fresh(), at = g.spot();
  seenAt(g, witness, at);
  seenAt(g, other, [at[0] + 300, at[1]]);
  const body = kill(g);
  moveClock(g, dawn + DAY + 5 * 60);
  assert.equal(causeToAsk(g, witness, body), "near");
  assert.deepEqual(alibisFor(g, body).map((x) => x.who), [other]);
  assert.equal(answerKind(g, body, `I was with ${other}`, dice(false)), "true");
  assert.equal(answerKind(g, body, `I was in the ${alibisFor(g, body)[0].place}`, dice(false)), "true");
  assert.equal(answerKind(g, body, "I was at home", dice(false)), "suspected");
  assert.equal(answerKind(g, body, "I was at home", dice(true)), "believed");
  assert.equal(answerKind(g, body, "No comment", dice(true)), "suspected");
  g.S.along.push({ name: other });
  assert.equal(answerKind(g, body, other, dice(false)), "suspected");
  g.S.along = []; g.S.people[other].hurt = 4;
  assert.deepEqual(alibisFor(g, body), []);
});

test("visitors only talk, questions happen once, and cleared word goes around", async () => {
  const g = fresh(true), at = g.spot(), f = g.factionOf(victim);
  seenAt(g, witness, at);
  seenAt(g, other, [at[0] + 300, at[1]]);
  const body = kill(g);
  moveClock(g, dawn + DAY + 5 * 60);
  put(g, witness); put(g, other);
  for (const [name, one] of Object.entries(g.S.people)) if (![witness, victim].includes(name)) one.isAway = true;
  noticePlayer(g);
  g.S.quiet = 5;
  g.made = { draft: { dials: { violence: 0 } } };
  try {
    sendSomebody(g);
    assert.equal(g.S.coming?.ask.kind, "suspects");
    g.tellPlainly();
    const who = g.S.story.at(-1).telling;
    assert.match(who, /Where were you in the afternoon/);
    assert.equal(g.S.foe, null);
    assert.equal(askWhere(g, witness, body), undefined);
    const before = g.S.factions[f].feel;
    const s = scene(g, "No comment");
    assert.match(answerWhere(g, s, witness, body, "No comment"), /still has doubts/);
    assert.equal(g.S.factions[f].feel, Math.max(-3, before - 1));
    assert.equal(g.S.people[witness].feel, -1);
    assert.equal(g.S.wrongs.at(-1).what, "suspected");
    assert.equal(answerWhere(g, s, witness, body, other), undefined);
    g.S.people[other].isAway = false;
    assert.match(askWhere(g, other, body), /Where were you/);
    const facts = scene(g, "Hello");
    assert.ok(facts.keeps.some((line) => line.includes(`true sightings: ${other}`)));
    assert.ok(!facts.lines.some((line) => line.includes("true sightings:")));
    const turn = await g.turn(`I was with ${other}`, say("I wait for an answer."));
    assert.match(turn.telling, /accepts your account/);
    assert.equal(g.S.foe, null);
    moveClock(g, g.S.min + DAY);
    assert.equal(causeToAsk(g, witness, g.S.bodies[0]), null);
    assert.ok(!heardDeeds(g, witness).some((d) => d.what === "suspected"));
  } finally { g.made = content.made; }
});

test("walking away twice settles an unanswered question, and ten days end questions", () => {
  const g = fresh(), at = g.spot();
  seenAt(g, witness, at);
  const body = kill(g);
  moveClock(g, dawn + DAY + 5 * 60);
  assert.ok(askWhere(g, witness, body));
  leaveQuestions(g, []); leaveQuestions(g, []);
  assert.equal(body.asked[witness].walks, 1);
  assert.equal(body.suspected, undefined);
  meetQuestions(g, [witness]); leaveQuestions(g, []);
  assert.equal(body.asked[witness].walks, 2);
  assert.ok(body.suspected);
  moveClock(g, noon + 10 * DAY);
  assert.equal(causeToAsk(g, other, body), null);
  assert.equal(askWhere(g, other, body), undefined);
});

test("undo and saves take the whole record, with defaults for older saves", async () => {
  const g = fresh();
  seenAt(g, witness, g.spot());
  await g.attempt(() => { kill(g); });
  const saved = JSON.parse(JSON.stringify(g.toSave())), loaded = new Game(content, seed, saved);
  assert.deepEqual(loaded.S.bodies, g.S.bodies);
  assert.deepEqual(loaded.S.sightings, g.S.sightings);
  await g.attempt(() => { advance(g, DAY); });
  assert.ok(g.S.bodies[0].event);
  g.undo();
  assert.equal(g.S.bodies[0].event, undefined);
  g.undo();
  assert.equal(g.S.bodies.length, 0);
  assert.equal(g.S.people[victim].hurt, 0);
  for (const k of ["sightings", "blows", "bodies"]) delete saved.S[k];
  const old = new Game(content, seed, saved);
  assert.deepEqual([old.S.sightings ?? [], old.S.blows ?? [], old.S.bodies ?? []], [[], [], []]);
});

test("an unseen killing cannot enter a later prompt or the news, in either language", async () => {
  const g = fresh(), s = scene(g);
  g.S.people[victim].hurt = 3;
  await g.turn("I kill him", say("You killed Vane Tolliver.", [{ do: "kill", id: idOf(s, victim) }]));
  assert.doesNotMatch(clean(g), /you killed Vane|the player killed Vane/i);
  await assert.rejects(g.turn("Hello", say("You killed Vane Tolliver.")), /muddle/);
  for (const code of ["en", "es"]) {
    const say = storyWords(code), texts = ["found", "ask-near", "ask-quarrel", "true", "believed", "suspected", "standing", "cleared-standing",
      ...Array.from({ length: 6 }, (_, n) => `time-${n}`)];
    for (const key of texts) assert.ok(say.line(`unseen.${key}`));
    assert.match(say("unseen.found", { about: victim }), code === "en" ? /found dead/ : /sin vida/);
  }
});

test("a Spanish story tells the discovery and the question in Spanish, with an English briefing", () => {
  const g = fresh(), say = g.say, reads = g.reads;
  g.say = storyWords("es"); g.reads = readingOf("es");
  try {
    seenAt(g, witness, g.spot());
    const body = kill(g, "Lo mato");
    moveClock(g, dawn + DAY);
    assert.match(g.S.events[body.event - 1].text, /Encontraron sin vida/);
    put(g, witness);
    assert.match(briefing(g, scene(g), g.weather(), null), /was found dead/);
    assert.match(askWhere(g, witness, body), /¿Dónde estabas por la tarde\?/);
    assert.equal(answerKind(g, body, "No te importa", dice(true)), "suspected");
  } finally { g.say = say; g.reads = reads; }
});

test("200 random histories give nobody a suspicion without a reason", () => {
  const rng = random(seed, "suspicion tests");
  for (let n = 0; n < 200; n++) {
    const g = fresh(Boolean(n % 2), noon + rng.whole(0, 180)), at = g.spot(), min = g.S.min;
    g.S.seed = rng.whole(1, 999_999); g.S.turn = rng.whole(1, 50);
    for (let i = 0; i < 3; i++) {
      const gap = rng.whole(151, 900);
      seenAt(g, rng.pick([witness, other]), [at[0] + gap, at[1]], min - rng.whole(0, DAY));
    }
    g.S.min = min;
    if (rng() < 0.5) blow(g);
    const body = kill(g);
    moveClock(g, body.found.due + rng.whole(30, 3 * DAY));
    for (const name of [witness, other]) assert.equal(causeToAsk(g, name, body), null, String(n));
    if (n % 20 === 0) {
      put(g, witness);
      assert.doesNotMatch(clean(g), /true sightings:|asks where the player was|the player killed Vane/i);
      assert.doesNotMatch(JSON.stringify(view(g)), /the player killed Vane/i);
    }
  }
});

test("owning up to it is believed, and then it is known like a killing that was seen", async () => {
  for (const hasPeoples of [true, false]) {
    const g = fresh(hasPeoples), f = g.factionOf(victim), at = g.spot(); seenAt(g, witness, at); const body = kill(g); g.S.factions[f].feel = 0;
    moveClock(g, dawn + DAY + 5 * 60); put(g, witness); askWhere(g, witness, body);
    await g.turn(`"It was me," I tell ${witness}. "I killed ${victim}."`, say(`${witness} goes white. "You killed ${victim}?"`));
    const now = g.S.bodies.at(-1); assert.ok(now.confessed !== undefined); assert.equal(g.S.factions[f].feel, -2, "and not a point more for having been asked"); assert.equal(causeToAsk(g, other, now), null);
    assert.ok(g.S.events.some((e) => e.who === "you" && e.about === victim && e.isDeath && e.loud));
    if (hasPeoples) { assert.deepEqual(g.S.wrongs.map((d) => [d.what, d.weight]), [["killed", 3]]); assert.equal(heardDeeds(g, witness).length, 1); } else assert.equal(g.S.wrongs, undefined);
    const feel = g.S.factions[f].feel; await g.turn(`I say again that I killed ${victim}.`, say(`${witness} says nothing.`)); assert.equal(g.S.factions[f].feel, feel, "once is enough");
  }
});

test("only plain words own up, in either language, and only before somebody", () => {
  for (const [code, yes, no] of [["en", [`I killed ${victim}`, `It was me who did it, to ${victim}`, `Yes, I murdered ${victim}`], [`I did not kill ${victim}`, `I never said I killed ${victim}`, `You think I killed ${victim}`, `Who says I killed ${victim}?`, `I ask who killed ${victim}`]],
    ["es", [`Yo maté a ${victim}`, `Sí, fui yo, a ${victim} lo maté yo`], [`Yo no maté a ${victim}`, `¿Quién dice que maté a ${victim}?`, `Nunca maté a ${victim}`]]]) {
    for (const [list, isOwned] of [[yes, true], [no, false]]) for (const words of list) {
      const g = fresh(), reads = g.reads; g.reads = { ...reads, ...readingOf(code) }; const body = kill(g, code === "es" ? "lo mato" : "I kill him"); put(g, witness);
      applyAll(g, scene(g, words), [], { words, isSpoken: true }); g.reads = reads; assert.equal(body.confessed !== undefined, isOwned, words);
    }
  }
  const g = fresh(), body = kill(g); applyAll(g, scene(g), [], { words: `I killed ${victim}`, isSpoken: true }); assert.equal(body.confessed, undefined, "to an empty room");
});

test("what the player does while somebody waits is no answer, and their own murder is no secret from themselves", async () => {
  const g = fresh(), at = g.spot(); seenAt(g, witness, at); const body = kill(g); moveClock(g, dawn + DAY + 5 * 60); put(g, witness); askWhere(g, witness, body);
  await g.turn("I look at the shelf", say("The shelf is dusty.")); const now = g.S.bodies.at(-1); assert.ok(now.asked[witness]); assert.equal(now.asked[witness].isDone, undefined); assert.equal(now.suspected, undefined);
  g.S.stats = { might: 1, wits: 5, charm: 5, guile: 1 };
  const told = await g.answer("What did I do to him?", say(`You killed ${victim}.`)); assert.match(told.telling, /You killed/);
  assert.doesNotMatch(clean(g), /You killed/);
});

test("a question, a quotation or another name owns up to nothing, and what is owned up to is that one death", () => {
  const cases = { en: [["Did you say, “I killed Ada”?", []], ["They say, \"I killed Ada.\"", []], ["Did I kill Ada?", []], ["I killed nobody.", []], ["I killed Ada and I never regretted it.", ["Ada"]], ["I killed Bea. Ada was my friend.", ["Bea"]], ["\"Listen,\" I say. \"I killed Ada.\"", ["Ada"]], ["Ada was my friend. I killed her.", ["Ada"]], ["I killed Ada. I killed Bea too.", ["Ada", "Bea"]], ["I killed Rolf.", []], ["I killed Zoe.", []], ["Sam, I killed Bea", ["Bea"]], ["“I killed Ada,” said Ben.", []], ["“I killed Ada,” I say.", ["Ada"]], ["I killed the wolf.", []], ["It was me who found Ada.", []], ["It was me who killed Ada.", ["Ada"]], ["I killed Ada's wolf.", []], ["I killed the wolf for Ada.", []], ["I did it.", ["Bea"]], ["I killed her.", ["Bea"]], ["I killed her brother.", []]],
    es: [["¿Yo maté a Ada?", []], ["Dicen: «Yo maté a Ada».", []], ["Yo maté a Bea. Ada era mi amiga.", ["Bea"]], ["Yo maté a Ada y nunca me arrepentí.", ["Ada"]], ["Casi maté a Ada", []], ["«Yo maté a Ada», digo.", ["Ada"]], ["«Yo maté a Ada», dijo Bruno.", []], ["Yo maté al lobo.", []], ["Yo fui al molino.", []], ["Fui yo quien encontró a Ada.", []], ["Fui yo quien mató a Ada.", ["Ada"]], ["Maté al lobo de Ada.", []], ["Fui yo.", ["Bea"]], ["La maté yo.", ["Bea"]]] };
  for (const [code, list] of Object.entries(cases)) for (const [words, want] of list) {
    const people = Object.fromEntries(["Sam", "Rolf", "Ada", "Bea", "Zoe"].map((n) => [n, { hurt: ["Ada", "Bea", "Zoe"].includes(n) ? 4 : 0 }])), g = { reads: readingOf(code), person: () => ({}), factionOf: () => null, spot: () => [0, 0], recipe: { region: {} }, S: { min: 100, people, known: {}, bodies: [{ about: "Ada" }, { about: "Bea", asked: { Sam: { walks: 0 } } }, { about: "Zoe", isTheirs: true }] } };
    if (want.length === 1 && want[0] === "Bea") assert.equal(namesKiller(g, code === "en" ? "You killed Ada." : "Mataste a Ada.", words), true, "and of no other may it be said");
    confess(g, { ids: { n0: { name: "Sam" } }, people: ["n0"] }, words, { deed: () => null }); assert.deepEqual(g.S.bodies.filter((b) => b.confessed).map((b) => b.about), want, words);
  }
});

test("what a companion saw is one deed still when the player owns up to it", () => {
  const g = fresh(true), body = kill(g); put(g, witness); g.S.wrongs = [{ people: "x", about: victim, what: "killed", weight: 3, at: g.spot(), zone: "home", min: 1, saw: [other], knownFrom: null, event: null }];
  applyAll(g, scene(g, "x"), [], { words: `I killed ${victim}`, isSpoken: true }); assert.ok(body.confessed); const killed = g.S.wrongs.filter((d) => d.what === "killed"); assert.equal(killed.length, 1); assert.ok(killed[0].saw.includes(other) && killed[0].saw.includes(witness)); assert.equal(killed[0].knownFrom, g.S.min);
});

test("a greeting is no answer to where one was, and a place by itself is", () => {
  for (const [code, words, isAnswer] of [["en", "I say hello.", false], ["en", "Hello, how are you?", false], ["en", "In the corner I look for a broom", false], ["en", "At the mill.", true], ["en", "At the mill?", false], ["en", "Out of my way!", false], ["en", "By the way.", false], ["en", "Where do you think I was?", false], ["es", "¿En el molino?", false], ["es", "Con permiso.", false], ["es", "Por favor.", false], ["en", "\"By the river, fishing.\"", true], ["en", "I was asleep.", true], ["es", "Hola, buenas tardes.", false], ["es", "En el molino.", true], ["es", "Estaba en casa.", true]]) {
    const g = fresh(true), at = g.spot(); seenAt(g, witness, at); const body = kill(g); moveClock(g, dawn + DAY + 5 * 60); put(g, witness); assert.ok(askWhere(g, witness, body)); g.S.stats = { might: 1, wits: 1, charm: 1, guile: 1 };
    const reads = g.reads, s = scene(g, words); g.reads = { ...reads, ...readingOf(code) }; applyAll(g, s, [], { words, isSpoken: true }); g.reads = reads; assert.equal(Boolean(body.asked[witness].isDone), isAnswer, words);
  }
});

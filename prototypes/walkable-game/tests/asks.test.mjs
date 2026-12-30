// What those who are found out ask of the player, and that doing it does something. No game master.
import assert from "node:assert/strict";
import test from "node:test";
import { askHands, isWatchedOver } from "../src/asks.mjs";
import { applyAll } from "../src/changes.mjs";
import { bareWorld, combined, draftOf, finished } from "../src/creation.mjs";
import { advance } from "../src/factions.mjs";
import { far } from "../src/ground.mjs";
import { Game } from "../src/game.mjs";
import { letOut, NATURES, tendNatures } from "../src/natures.mjs";
import { presentAt, whereIs } from "../src/people.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { view } from "../src/view.mjs";
import { readingOf } from "../src/words.mjs";

const DAY = 1440, seed = 23, d = draftOf({ begins: "town", archetypes: ["old-country"], dials: { violence: 5, magic: 8 }, delves: 0 }), made = combined(d.archetypes, seed), parts = finished(made, d, bareWorld(made, d, seed), null, null, seed), base = new Game(parts, seed), start = structuredClone(base.S), RID = /tell (r\d+)/;
/** Somebody the player has found out, who wants `aim`. */
function known(aim, { harm = false } = {}) {
  const g = base; g.S = structuredClone(start); g.past = []; g.asides = []; g.receipts = []; g.isBlowDone = false; const r = NATURES.natures.find((n) => n.aims.some((a) => a.id === aim)), [p, other, third] = g.first.people, name = p.name;
  g.natures = { dial: 10, only: null }; g.S.masks[name].hidden = { id: r.id, animal: r.animals[0]?.kind ?? null, aim, other: other.name }; g.S.night = { [name]: { town: "home", ...(harm ? { harmed: third.name } : {}) } };
  g.S.known.natures = [name]; g.S.known.people.push(name); g.S.coming = g.S.sent = g.S.foe = null; g.S.bonds.feel = {}; g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 };
  return { g, name, other: other.name, third: third.name, home: { room: g.ground.hall(g.ground.building(g.S.people[name].home)).id }, door: g.ground.door(g.ground.building(g.S.people[name].home)) };
}
const meet = ({ g, name, home }, day, hour) => { g.S.min = day * DAY + hour * 60; for (const p of g.first.people) if (p.name !== name) g.S.people[p.name].post = { node: { room: g.ground.hall(g.ground.ofKind("dovecote")[0] ?? g.ground.buildings.at(-1)).id }, until: g.S.min + 60 }; g.S.people[name].post = { node: home, until: g.S.min + 60 }; g.arrive(home, 0); g.S.coming = g.S.foe = null; g.asides = []; };
/** What the game master would list: the id it is given in the line that says `about`. */
const list = (x, about, words = "Yes, I will.") => { const s = scene(x.g, words), line = briefing(x.g, s, x.g.weather(), null).split("\n").find((l) => l.includes("SECRET") || about.test(l)), text = briefing(x.g, s, x.g.weather(), null), at = text.search(about); assert.ok(at >= 0, `${about} in ${line}`); const id = RID.exec(text.slice(at))?.[1]; assert.ok(id, String(about)); return applyAll(x.g, s, [{ do: "tell", id }], { words, isSpoken: true, isAsked: true }).reason; };
const agree = (x) => assert.equal(list(x, /If the player agrees in plain words/), undefined);
const ask = ({ g, name }) => g.S.night[name]?.ask;

test("bolted in before the moon rises, they stay in, whatever they say; and it can be done again", async () => {
  const x = known("lock"), { g, name, door } = x; meet(x, 12, 15); agree(x); assert.equal(askHands(g).length, 0, "not by day"); assert.ok(g.S.deals.some((y) => y.isAsk && /bolt them in/.test(y.what)));
  for (const [n, day] of [13, 14, 15].entries()) {
    meet(x, day, 20); assert.deepEqual(askHands(g).map((y) => y.how), ["bolt-in"]); assert.deepEqual(view(g).asks.map((y) => y.label), ["asks.bolt-in"]);
    await g.ownNature("bolt-in", g.numberOf(name)); assert.equal(whereIs(g, name), null); assert.ok(far(g.S.node.at, door) < 40); const told = [];
    while (g.S.min < (day + 1) * DAY + 360) { g.S.coming = null; advance(g, 30, false, true); told.push(...g.asides.splice(0)); assert.ok(!g.S.night[name].isAnimal, "no wolf"); assert.ok(!presentAt(g, g.S.node).includes(name) || g.S.min >= (day + 1) * DAY + 300); }
    assert.equal(told.filter((t) => /shed comes a voice|against the boards|claws on wood/.test(t)).length, 3); assert.ok(told.some((t) => /It is light/.test(t))); assert.equal(ask(x).kept, n + 1); assert.equal(Boolean(g.S.deals.find((y) => y.isAsk).done), n === 2, "three nights were promised");
  }
  assert.ok(g.S.people[name].feel >= 2); assert.ok(g.S.deals.find((y) => y.isAsk).done);
});

test("opened too soon, what comes out is not them; and not coming is remembered", async () => {
  const x = known("lock"), { g, name } = x; meet(x, 12, 15); agree(x); meet(x, 13, 20); await g.ownNature("bolt-in", g.numberOf(name));
  await assert.rejects(g.ownNature("open-up", g.numberOf(name)), /./, "nothing to open for before the change"); advance(g, 13 * DAY + 1350 - g.S.min, false, true); g.S.coming = null; assert.deepEqual(askHands(g).map((y) => y.how), ["open-up"]);
  await g.ownNature("open-up", g.numberOf(name)); assert.equal(g.S.night[name].isAnimal, true); assert.equal(g.S.coming?.ask.kind ?? g.S.foe?.who, g.S.coming ? "beast" : g.S.night[name].beast); assert.ok(g.S.people[name].feel <= -2);
  const y = known("lock"); meet(y, 12, 15); agree(y); y.g.arrive({ at: y.g.ground.settle([y.door[0] + 300, y.door[1]]) }, 0); while (y.g.S.min < 14 * DAY + 420) { y.g.S.coming = y.g.S.foe = null; advance(y.g, 60, false, true); } assert.ok(ask(y).missed); assert.equal(y.g.S.people[y.name].feel, -1);
});

test("the strongest remedy cures, a weaker one does not, and then there is nothing more to them", () => {
  for (const [kind, isCured] of [["a vial of healing potion", true], ["a rolled linen bandage", false]]) {
    const x = known("cure"), { g, name } = x; meet(x, 5, 15); g.S.carried.push(kind); const s = scene(g, "take this"), id = s.carried.find((i) => s.ids[i].kind === kind);
    assert.equal(applyAll(g, s, [{ do: "give", id, to: s.people.find((i) => s.ids[i].name === name) }], { words: "take this", isSpoken: true, isAsked: true }).reason, undefined);
    assert.equal(Boolean(g.S.masks[name].hidden), !isCured, kind); if (!isCured) continue; assert.equal(g.S.people[name].feel, 3); assert.equal(view(g).people[0].nature, undefined);
    while (g.S.min < 16 * DAY) { g.S.coming = g.S.foe = null; advance(g, 120, false, true); } assert.ok(!(g.S.nightBeasts ?? []).length, "no wolf that month");
  }
});

test("told of that night, they breathe easier, or want to be locked in", () => {
  for (const harm of [false, true]) {
    const x = known("know", { harm }), { g, name } = x; meet(x, 16, 15); assert.match(briefing(g, scene(g, "x"), g.weather(), null), /has heard nothing of those nights/);
    g.S.events.push({ n: g.S.events.length + 1, min: 14 * DAY, kind: "nature-sign", sign: "howl", heard: g.S.min, text: "HOWL", textEn: "HOWL", who: null, about: null, secret: true, loud: false, building: g.S.people[name].home, at: x.door, ready: 0 }); g.S.night[name].signs = [g.S.events.length];
    assert.equal(list(x, /The player has heard: HOWL/), undefined); assert.equal(g.S.masks[name].hidden.aim, harm ? "lock" : "know"); assert.equal(Boolean(ask(x)?.done), !harm);
  }
});

test("three lessons on three nights, and it is the player's to take or leave", async () => {
  const x = known("teach"), { g, name } = x; meet(x, 4, 15); agree(x); assert.match(briefing(g, scene(g, "x"), g.weather(), null), /only by night/);
  for (const day of [4, 5, 6]) { meet(x, day, 21); assert.equal(list(x, /They can teach the player tonight/), undefined); assert.match(briefing(g, scene(g, "x"), g.weather(), null), day < 6 ? /They teach only by night/ : /offer to hand it on/); }
  assert.equal(g.S.ownNature, undefined, "nothing befalls the player"); assert.deepEqual(askHands(g).map((y) => y.how), ["take-on"]);
  await g.ownNature("take-on", g.numberOf(name)); assert.equal(g.S.ownNature.id, "nahual"); assert.ok(g.S.ownNature.animal); assert.ok(view(g).ownNature); assert.equal(g.S.night[name], undefined); assert.equal(g.S.people[name].feel, 3);
  g.arrive({ at: g.ground.settle([x.door[0] + 400, x.door[1] + 400]) }, 0); const again = new Game(parts, seed, JSON.parse(JSON.stringify(g.toSave()))); assert.equal(again.S.ownNature.id, "nahual");
});

test("word of another sends them off, and brings back a friend", () => {
  const x = known("kin"), { g, name, third } = x; meet(x, 5, 21); assert.doesNotMatch(briefing(g, scene(g, "x"), g.weather(), null), /knows of another/);
  g.S.masks[third].hidden = { ...g.S.masks[name].hidden }; g.S.night[third] = { town: "far" }; g.S.known.natures.push(third); assert.equal(list(x, /The player knows of another/), undefined);
  assert.equal(whereIs(g, name), null); assert.equal(g.S.people[name].feel, 3); g.S.min += 11 * DAY; assert.ok(whereIs(g, name));
});

test("silence kept for a week does what it was for, and silence broken does not", () => {
  for (const aim of ["settle", "family", "peace", "watch"]) for (const isKept of [true, false]) {
    const x = known(aim), { g, name, other } = x; meet(x, 4, 21); agree(x); assert.equal(isWatchedOver(g), aim === "watch"); if (!isKept) g.S.night[name].spoken = { min: g.S.min, at: x.door, by: other };
    while (g.S.min < 12 * DAY) { g.S.coming = g.S.foe = null; advance(g, 240, false, true); }
    assert.equal(Boolean(ask(x)?.done), isKept, `${aim} ${isKept}`); const seen = g.S.events.filter((e) => e.kind === "mended"); assert.equal(seen.length, isKept && ["settle", "family"].includes(aim) ? 1 : 0); assert.ok(isKept ? g.S.people[name].feel >= 2 : g.S.people[name].feel < 0);
  }
});

test("nobody the player has not found out asks anything, and nothing sent says that somebody might", () => {
  for (const aim of ["lock", "teach", "watch"]) { const x = known(aim), { g, name } = x; meet(x, 13, 20); g.S.known.natures = []; g.S.night[name].ask = { agreed: 1, done: 1 }; assert.deepEqual(askHands(g), []); assert.equal(view(g).asks, undefined); assert.equal(isWatchedOver(g), false); assert.doesNotMatch(briefing(g, scene(g, "x"), g.weather(), null), /If the player agrees|bolt them/); }
});

test("one promise is written down once, in whichever order the game master lists it", () => {
  for (const isFirst of [true, false]) {
    const x = known("lock"), { g, name } = x; meet(x, 12, 15); const s = scene(g, "I will"), text = briefing(g, s, g.weather(), null), id = RID.exec(text.slice(text.search(/If the player agrees in plain words/)))[1], p = s.people.find((i) => s.ids[i].name === name);
    const two = [{ do: "tell", id }, { do: "deal", id: p, what: "bolt him in" }]; assert.equal(applyAll(g, s, isFirst ? two : two.toReversed(), { words: "I will", isSpoken: true, isAsked: true }).reason, undefined); assert.deepEqual(g.S.deals.filter((y) => y.with === name).map((y) => Boolean(y.isAsk)), [true]);
  }
});

test("a no is no promise, a yes is one, and nothing else agreed in the same breath is lost", () => {
  const says = (aim, words, extra = []) => { const x = known(aim), { g, name } = x; meet(x, 12, aim === "lock" ? 15 : 21); const s = scene(g, words), text = briefing(g, s, g.weather(), null), id = RID.exec(text.slice(text.search(/If the player agrees in plain words/)))[1], p = s.people.find((i) => s.ids[i].name === name);
    applyAll(g, s, [...extra.map((what) => ({ do: "deal", id: p, what })), { do: "tell", id }], { words, isSpoken: true, isAsked: true }); return { x, isAgreed: Boolean(ask(x)?.agreed) }; };
  for (const words of ["No. I refuse.", "No.", "I won't do it.", "Not a chance.", "\"No,\" I say.", "I won't bolt you in.", "Of course not.", "Yes, I understand, but I won't lock you in the shed."]) assert.equal(says("lock", words).isAgreed, false, words);
  for (const words of ["Yes.", "I will, no problem.", "No, don't worry, I'll do it.", "You can count on me.", "I refuse to leave you out here. I'll bolt you in.", "I won't let anybody hurt you."]) assert.equal(says("lock", words).isAgreed, true, words);
  assert.equal(says("peace", "No, I won't tell anybody.").isAgreed, true); assert.equal(says("peace", "I won't keep your secret.").isAgreed, false);
  const both = says("lock", "I'll bolt you in and repair the roof.", ["bolt you in and repair the roof"]).x.g.S.deals; assert.ok(both.some((d) => /roof/.test(d.what)) && both.some((d) => d.isAsk));
  const { reads } = base; try { base.reads = { ...reads, ...readingOf("es") }; for (const [aim, words, isYes] of [["lock", "No te voy a encerrar.", false], ["lock", "No, sí te voy a encerrar.", true], ["lock", "No te encerraré.", false], ["lock", "Claro, cuenta conmigo.", true], ["lock", "Ni hablar.", false], ["peace", "No se lo diré a nadie.", true], ["lock", "No te preocupes, yo te encierro.", true]]) assert.equal(says(aim, words).isAgreed, isYes, words); } finally { base.reads = reads; }
  const { x } = says("lock", "I'll bolt you in, and I'll repair the roof.", ["bolt you in", "repair the roof"]); assert.deepEqual(x.g.S.deals.map((d) => d.what), ["repair the roof", "bolt them in before each full moon"]);
});

test("a night let go by is counted by itself, and the promise is not kept until it is over", async () => {
  const x = known("lock"), { g, name, door } = x; meet(x, 12, 15); agree(x); meet(x, 13, 20); await g.ownNature("bolt-in", g.numberOf(name));
  assert.match(briefing(g, scene(g, "x"), g.weather(), null), /is bolted into the shed outside this house/);
  const until = (min) => { while (g.S.min < min) { g.S.coming = g.S.foe = null; advance(g, 30, false, true); } }; until(14 * DAY + 360); assert.doesNotMatch(briefing(g, scene(g, "x"), g.weather(), null), /bolted into the shed/);
  meet(x, 14, 20); await g.ownNature("bolt-in", g.numberOf(name)); until(14 * DAY + 1350); g.S.coming = null; await g.ownNature("open-up", g.numberOf(name)); g.S.coming = g.S.foe = null;
  g.arrive({ at: g.ground.settle([door[0] + 300, door[1]]) }, 0); until(17 * DAY); assert.deepEqual(ask(x).nights, { 13: "kept", 14: "opened", 15: "missed" }); assert.equal(g.S.deals.find((y) => y.isAsk).done, undefined);
});

test("nobody out cold gives lessons or a nature away, and one found out in another land is word enough", async () => {
  const x = known("teach"), { g, name } = x; meet(x, 4, 21); g.S.night[name].ask = { agreed: 1, done: 1 }; assert.equal(askHands(g).length, 1); g.S.people[name].hurt = 3; assert.deepEqual(askHands(g), []);
  const y = known("kin"); meet(y, 5, 21); y.g.S.away = { z1: { known: { natures: ["Rosa Nieve"] }, people: { "Rosa Nieve": { hurt: 0 } }, masks: { "Rosa Nieve": { hidden: { ...y.g.S.masks[y.name].hidden } } }, night: { "Rosa Nieve": {} } } };
  assert.equal(list(y, /The player knows of another: Rosa Nieve/, "Rosa Nieve is like you."), undefined); assert.equal(y.g.S.people[y.name].feel, 3); y.g.S.away = {};
});

test("the moon does not wait until the player looks away: they go out, and come in with the light", () => {
  const x = known("lock"), { g, name, home } = x; meet(x, 13, 20); g.S.known.natures = []; const told = [];
  for (const p of g.first.people) if (p.name !== name) g.S.people[p.name].awayUntil = 20 * DAY;
  while (g.S.min < 14 * DAY + 420) { g.S.coming = g.S.foe = null; if (g.S.min < 13 * DAY + 1260) g.S.people[name].post = { node: home, until: g.S.min + 60 }; advance(g, 30, false, true); told.push(...g.asides.splice(0)); if (g.S.min === 14 * DAY + 60) { assert.equal(g.S.night[name].isAnimal, true); assert.equal(whereIs(g, name), null); } }
  assert.equal(told.filter((t) => /out of the door without a coat/.test(t)).length, 1); assert.equal(told.filter((t) => /comes in barefoot/.test(t)).length, 1); assert.equal(g.S.night[name].isAnimal, false); assert.ok(!told.some((t) => /wolf/i.test(t)));
});

test("a wolf harms whoever is at home, and nobody who is away", () => {
  for (const isAway of [false, true]) {
    let harmed = 0;
    for (let world = 0; world < 24; world++) {
      const x = known("lock"), { g, name, other, door } = x, was = g.worldSeed; meet(x, 13, 20); g.S.night[name].ask = { agreed: 1 }; g.S.night[name].shut = { day: 13, until: 15 * DAY }; g.S.min = 14 * DAY + 210; g.arrive({ at: g.ground.settle(door) }, 0); letOut(g, name);
      for (const p of g.first.people) if (![name, other].includes(p.name)) g.S.people[p.name].hurt = 1;
      const b = g.ground.building(g.S.people[other].home), at = g.ground.door(b); Object.assign(g.S.people[other], isAway ? { awayUntil: 20 * DAY } : { post: { node: { room: g.ground.hall(b).id }, until: 15 * DAY } });
      g.S.night[name].shut = null; g.S.people[g.S.night[name].beast].post = { node: { at }, until: 15 * DAY }; g.arrive({ at: g.ground.settle([at[0] + 180, at[1]]) }, 0); g.S.coming = g.S.foe = null; g.S.min = 14 * DAY + 240; g.worldSeed = world; tendNatures(g); g.worldSeed = was; harmed += g.S.people[other].hurt > 0;
    }
    assert.equal(harmed > 0, !isAway, `${harmed} of 24`);
  }
});

test("whoever knows of the player and is there can bolt them in, by a button", async () => {
  const x = known("lock"), { g, name } = x; meet(x, 13, 20); g.S.ownNature = { id: "werewolf", known: { home: { [name]: { min: g.S.min, hasProof: true, isKept: true } } } };
  const [b] = view(g).ownNature.buttons; assert.deepEqual([b.how, b.no, b.label], ["bolt", undefined, "own-nature.bolt-by-button"]); await g.ownNature("bolt", g.numberOf(name)); assert.equal(g.S.ownNature.bolt.by, name);
});

test("nights spent far away are missed too, and daylight ends the wolf even before whoever sat up at the door", async () => {
  const x = known("lock"), { g, name } = x; meet(x, 12, 15); agree(x); meet(x, 13, 20); await g.ownNature("bolt-in", g.numberOf(name)); while (g.S.min < 14 * DAY + 360) { g.S.coming = null; advance(g, 30, false, true); }
  g.S.min = 16 * DAY + 600; g.S.coming = g.S.foe = null; advance(g, 30, false, true); assert.deepEqual(ask(x).nights, { 13: "kept", 14: "missed", 15: "missed" }); assert.equal(g.S.deals.find((y) => y.isAsk).done, undefined);
  const y = known("lock"), was = y.g.wonders; meet(y, 13, 20); y.g.S.people[y.name].post = null; y.g.arrive({ at: y.g.ground.settle(y.door) }, 0); const told = [];
  try { y.g.wonders = { ...was, violence: 0 }; while (y.g.S.min < 14 * DAY + 420) { y.g.S.coming = y.g.S.foe = null; advance(y.g, 30, false, true); told.push(...y.g.asides.splice(0)); if (y.g.S.min === 14 * DAY) assert.equal(y.g.S.night[y.name].isAnimal, true); } } finally { y.g.wonders = was; }
  assert.equal(y.g.S.night[y.name].isAnimal, false); assert.ok(whereIs(y.g, y.name)); assert.ok(!told.some((t) => t.includes(y.name) && /animal|wolf/.test(t)));
});

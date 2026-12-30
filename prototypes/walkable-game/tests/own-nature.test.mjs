// These stories run on the same clock and dice as play, with no game master.
import assert from "node:assert/strict";
import test from "node:test";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { Creation, youPrompt } from "../src/creation.mjs";
import { DAY } from "../src/day.mjs";
import { isBlind } from "../src/delve.mjs";
import { advance } from "../src/factions.mjs";
import { armful, statOf } from "../src/fight.mjs";
import { Game } from "../src/game.mjs";
import { join } from "../src/party.mjs";
import { NATURES, natureFaults, natureLeaks } from "../src/natures.mjs";
import { crossingMoon, isAnimal, isSunWeak, knowsNature, natureAction, natureChoice, natureClock, natureRegard, natureView, natureWords, seesDark } from "../src/own-nature.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { talesOf } from "../src/tales.mjs";
import { Telemetry } from "../src/telemetry.mjs";
import { look, region, view } from "../src/view.mjs";
import { readingOf, storyWords } from "../src/words.mjs";
import { cross } from "../src/zones.mjs";

const [shifter, drinker, wolf] = ["nights", null, "full-moon"].map((turns) => NATURES.natures.find((r) => r.turns === turns));
const seed = 23, bad = async () => assert.fail("no game master");
const maker = new Creation({ ask: bad, roll: () => seed }), built = new Map();
const form = (r) => ({ id: r.id, ...(r.turns === "nights" ? { animal: r.animals[0].kind } : {}) });
async function world(sun = "usual", violence = 0, language = "en") {
  const key = [sun, violence, language].join();
  if (!built.has(key)) built.set(key, await maker.draw({ archetypes: ["old-country"], sun, dials: { violence }, language, isPlain: true, peoples: 0, natures: 0 }));
  return built.get(key);
}
async function fixture(r, sun, violence, language) {
  const parts = await maker.finish(r ? { you: { nature: form(r) } } : {}, await world(sun, violence, language));
  const g = new Game(parts, seed);
  Object.assign(g.S, { coming: null, sent: null, pending: [], foe: null });
  return { g, parts };
}
const clock = (g, day, hour) => { g.S.min = day * DAY + hour * 60; };
const reload = (g, parts, zones) => new Game(parts, seed, JSON.parse(JSON.stringify(g.toSave())), {}, zones);
const elsewhere = (g) => { const h = g.ground.hexes.reduce((a, b) => b.centre[0] > a.centre[0] ? b : a); g.arrive({ at: g.ground.settle(h.centre) }, 0); };
const quietRoom = (g) => {
  const b = g.ground.buildings.find((b) => g.ground.hall(b).id && !Object.values(g.S.people).some((p) => p.home === b.id || p.work === b.id)) ?? g.ground.buildings[0];
  for (const one of Object.values(g.S.people)) one.awayUntil = g.S.min + DAY;
  g.arrive({ room: g.ground.hall(b).id }, 0);
  return b;
};
const visitor = (g, name) => Object.assign(g.S.people[name], { awayUntil: 0, post: { node: structuredClone(g.S.node), until: g.S.min + DAY } });

test("the choice is checked, kept in the story and reserved for play", async () => {
  const basis = await world(), { g, parts } = await fixture(shifter);
  assert.deepEqual(natureFaults(NATURES), []);
  assert.equal(natureChoice({ id: shifter.id }), undefined);
  await assert.rejects(maker.finish({ you: { nature: { id: drinker.id, animal: "spider" } } }, basis), /Choose a nature/);
  assert.equal(parts.made.draft.you.nature, undefined);
  assert.equal(g.S.self.nature, undefined);
  assert.equal(g.homeNatures, undefined);
  const d = { ...basis.draft, you: { ...basis.draft.you, nature: form(shifter) } };
  assert.equal(youPrompt(d, parts, parts.data.people), youPrompt(basis.draft, parts, parts.data.people));
  const facts = briefing(g, scene(g), g.weather(), null);
  assert.ok(!facts.split("SECRET:")[0].includes(shifter.en.one));
  assert.ok(facts.split("SECRET:")[1].includes(shifter.en.one));
  assert.deepEqual(view(g).ownNature.words, shifter.you);
  const old = await fixture(null);
  assert.equal(view(reload(old.g, old.parts)).ownNature, undefined);
  const zones = { next: { parts: old.parts, seed: 24 } };
  g.addZone("next", old.parts, 24);
  await g.attempt(() => cross(g, "next", { hours: 0 }));
  assert.equal(reload(g, parts, zones).S.ownNature.id, shifter.id);
  g.undo();
  assert.equal(g.S.zone ?? "home", "home");
});

test("an animal walks and pushes doors, keeps its gear, and returns at dawn", async () => {
  const { g, parts } = await fixture(shifter);
  clock(g, 2, 20);
  const room = quietRoom(g), [name] = g.first.people.map((p) => p.name);
  const gear = [...g.S.carried];
  visitor(g, name);
  await assert.rejects(g.ownNature("change"), /awake can see/);
  g.S.people[name].awayUntil = g.S.min + DAY;
  const time = g.S.min;
  await g.ownNature("change");
  assert.equal(natureView(g).eye, shifter.animals[0].shape.high);
  assert.equal(natureView(g).pace, 1.5);
  assert.equal(g.S.min, time);
  assert.equal(isAnimal(reload(g, parts)), true);
  await assert.rejects(g.take(gear[0]), /cannot do that in this body/);
  await assert.rejects(g.turn("I read a note", bad), /cannot do that in this body/);
  const s = scene(g), way = s.ways.find((w) => s.ids[w.id].state !== "locked");
  assert.ok(way);
  await g.walk({ way: way.id });
  assert.deepEqual(g.S.carried, gear);
  assert.equal(g.S.sightings?.some((mark) => mark.to >= time) ?? false, false);
  clock(g, 3, 6.4);
  await g.attempt(() => advance(g, 10));
  assert.equal(isAnimal(g), false);
  assert.deepEqual(g.S.carried, gear);
  g.undo(); assert.equal(isAnimal(g), true);
  await g.attempt(() => { g.S.wounds = 3; g.carriedHome(); });
  assert.equal(isAnimal(g), false);
  assert.equal(g.S.wounds, 2);
  assert.deepEqual(g.S.carried, gear);
  assert.ok(room);
});

test("a companion waits through the change and the bulky part of the load stays owned", async () => {
  const { g } = await fixture(shifter);
  clock(g, 2, 20); quietRoom(g);
  const name = g.first.people[0].name;
  visitor(g, name); join(g, name, 0);
  const bulky = Object.keys(g.things.things).find((k) => armful(g, [k]).has);
  assert.ok(bulky);
  g.S.carried = Array(armful(g).limit).fill(bulky);
  const gear = [...g.S.carried];
  await g.ownNature("change");
  assert.equal(g.S.along[0].waits.isForNature, true);
  assert.deepEqual(g.S.carried, gear);
  clock(g, 3, 6.4);
  await g.attempt(() => advance(g, 10));
  assert.equal(g.S.along[0].waits, null);
  assert.deepEqual(g.S.carried, gear);
});

test("endless skies and the roof change the gifts without trapping anybody", async () => {
  const { g: dark } = await fixture(shifter, "never");
  quietRoom(dark); await dark.ownNature("change"); clock(dark, 3, 14);
  await dark.attempt(() => advance(dark, 60));
  assert.equal(isAnimal(dark), true);
  await dark.ownNature("change");
  const { g: day } = await fixture(shifter, "always");
  quietRoom(day); clock(day, 3, 22);
  await assert.rejects(day.ownNature("change"), /at night/);
  const { g } = await fixture(drinker, "always");
  clock(g, 3, 22); elsewhere(g);
  assert.equal(isSunWeak(g), true);
  assert.equal(statOf(g, "might"), 2);
  quietRoom(g);
  assert.equal(isSunWeak(g), false);
  assert.equal(statOf(g, "might"), 5);
  assert.equal(seesDark(g), true); assert.equal(isBlind(g), false);
  await assert.rejects(g.turn("I eat some bread", bad), /do nothing/);
});

test("feeding honours consent, hunger and failed guile, and can be undone", async () => {
  const { g } = await fixture(drinker);
  clock(g, 6, 20); quietRoom(g);
  assert.equal(natureView(g).state, "starving");
  assert.equal(statOf(g, "might"), 5);
  assert.equal(statOf(g, "wits"), 3);
  const [name] = g.first.people.map((p) => p.name), who = g.numberOf(name);
  visitor(g, name);
  await assert.rejects(g.ownNature("feed", who), /cannot feed/);
  g.S.people[name].feel = 2;
  await g.turn(`I am a ${drinker.id}. Please keep my secret.`, bad);
  assert.equal(knowsNature(g, name), true);
  await g.turn("May I drink your blood?", bad);
  const min = g.S.min;
  await g.ownNature("feed", who);
  assert.equal(g.S.min, min + 10);
  assert.ok(g.S.people[name].paleUntil > g.S.min);
  assert.equal(g.S.people[name].hurt, 0);
  assert.equal(natureView(g).state, "fed");
  g.undo(); assert.equal(natureView(g).state, "starving");
  assert.equal(g.S.people[name].paleUntil, undefined);
  await g.turn("Do you remember my secret?", bad);
  assert.match(g.S.story.at(-1).telling, /remembers|secret/);
  elsewhere(g); await g.ownNature("hunt");
  await assert.rejects(g.ownNature("hunt"), /already hunted/);
  assert.equal(natureView(g).state, "fed");

  const { g: rough } = await fixture(drinker, "usual", 5);
  clock(rough, 4, 1);
  const victim = rough.first.people[0].name, home = rough.ground.building(rough.S.people[victim].home);
  quietRoom(rough); rough.arrive({ room: rough.ground.hall(home).id }, 0); visitor(rough, victim);
  assert.equal(natureAction(rough, "feed", victim, { rolls: { guile: { normal: false } } }, (n) => { rough.S.min += n; }), undefined);
  assert.equal(knowsNature(rough, victim), true);
  assert.equal(rough.S.people[victim].paleUntil, undefined);
});

test("a moon warning stops the clock; the wolf cannot leave the game stuck", async () => {
  const { g, parts } = await fixture(wolf);
  clock(g, 13, 20); quietRoom(g);
  assert.equal(statOf(g, "might"), 9);
  await g.wait("morning");
  assert.equal(g.S.min, 13 * DAY + 20 * 60 + 55);
  await g.ownNature("bolt");
  const back = reload(g, parts);
  const gear = [...g.S.carried];
  await back.wait("morning");
  assert.equal(back.S.min, 14 * DAY + 5 * 60);
  assert.deepEqual(back.S.carried, gear);
  assert.equal(natureView(back).isTired, true);
  assert.equal(Object.values(back.S.people).some((p) => p.hurt), false);
  await back.wait("hour");
  assert.equal(back.S.min, 14 * DAY + 6 * 60);
  back.undo(); back.undo();
  assert.equal(back.S.ownNature.bolt.room, g.S.ownNature.bolt.room);
});

test("telling gives knowledge to the listener, and proof changes how news is received", async () => {
  const { g } = await fixture(drinker, "usual", 8, "es");
  g.wonders.isBelieved = false;
  clock(g, 4, 21); quietRoom(g);
  const [name, other] = g.first.people.map((p) => p.name);
  visitor(g, name);
  assert.equal(natureWords(g, `Soy ${drinker.es.one}.`), true);
  assert.equal(knowsNature(g, name), true);
  assert.equal(knowsNature(g, other), false);
  assert.equal(natureRegard(g, name), 1);
  const one = g.S.ownNature.known.home[name];
  one.hasProof = true;
  assert.equal(natureRegard(g, name), 4);
  clock(g, 35, 21);
  assert.equal(natureRegard(g, name), 1);
  g.S.people[name].feel = 2;
  assert.equal(natureRegard(g, name), 0);
});

test("the same kind may confide in private, with no earlier page, tales or telemetry leak", async () => {
  const { g } = await fixture(drinker);
  clock(g, 3, 20); quietRoom(g);
  const [name] = g.first.people.map((p) => p.name); visitor(g, name);
  const before = [view(g), look(g), talesOf(g)];
  g.natures = { dial: 10, only: [drinker.id] };
  g.S.night = { [name]: { town: "home" } };
  g.S.masks[name].hidden = { id: drinker.id, aim: "kin", other: null };
  assert.deepEqual([view(g), look(g), talesOf(g)], before);
  assert.ok(natureLeaks(g, scene(g), `"${name} is a vampire."`).length);
  const telemetry = new Telemetry("/tmp/own-nature-unused", region(g));
  telemetry.now = view(g); const bare = JSON.stringify(telemetry.snapshot());
  assert.ok(!bare.includes(drinker.id));
  const ask = async () => ({ answer: { needs: [], telling: "They nod once.", can: "yes", changes: [] } });
  await g.turn("I nod.", ask);
  assert.equal(g.S.known.natures, undefined);
  await g.turn("I nod again.", ask);
  assert.equal(g.S.known.natures, undefined);
  const room = structuredClone(g.S.node);
  elsewhere(g); g.arrive(room, 0);
  await g.turn("I greet them again.", ask);
  assert.ok(g.S.known.natures.includes(name));
  assert.equal(knowsNature(g, name), true);
  assert.equal(natureRegard(g, name), 0);
  telemetry.update(view(g));
  const after = JSON.stringify(telemetry.snapshot());
  assert.ok(!after.includes(drinker.id));
  assert.ok(!after.includes("In private"));
});

function model(r, seed, dial) {
  const at = [0, 0], room = "hall", b = { id: "house", at };
  const residents = ["Ada", "Beto", "Cora"].map((name) => ({ name }));
  const people = Object.fromEntries(residents.map(({ name }) => [name, { home: b.id, hurt: 0, post: { node: { room }, until: 100 * DAY } }]));
  const cast = { id: "home", isNear: () => true, centre: at, people: residents, factions: [] };
  const data = { people: residents, factions: [] }, S = { seed, min: DAY + 480, isPlaying: true, ownNature: { ...form(r), fed: DAY + 480 },
    casts: [], people, masks: {}, road: { people: [] }, tame: [], dwell: [], nightBeasts: [], known: { people: [] }, node: { at: [750, 0] }, along: [], wounds: 0, carried: ["a coat", "a purse"], events: [], marks: [] };
  return { S, data, first: data, casted: { all: [cast], list: S.casts, n: 0, met: [], tame: [], dwell: [], beasts: [] },
    factionOf: () => null, person: (name) => residents.find((p) => p.name === name), spot: () => S.node.at ?? at,
    ground: { around: () => ({ buildings: [b] }), door: () => at, building: () => b, hall: () => ({ id: room }), buildings: [b], isInRegion: () => true, isClear: () => true },
    wonders: { violence: dial }, recipe: { region: {} }, reads: readingOf("en"), say: storyWords("en"), asides: [] };
}

test("a long crossing resolves full moons with at most one wound and no lost gear", () => {
  for (const dial of [0, 10]) {
    const g = model(wolf, 12, dial), { S } = g;
    S.min = 13 * DAY + 20 * 60;
    const end = 16 * DAY + 2 * 60, gear = structuredClone(S.carried);
    assert.equal(crossingMoon(g, end, () => { S.foe = null; }), 16 * DAY + 5 * 60);
    assert.equal(S.wounds, dial ? 1 : 0);
    assert.deepEqual(S.carried, gear);
    assert.equal(S.events.length, 0);
  }
});

test("300 seeded months per nature without a model, with every transition saveable", () => {
  for (const r of [shifter, drinker, wolf]) for (let seed = 1; seed <= 300; seed++) {
    const rng = random(seed, "player nature test"), dial = seed % 11, g = model(r, seed, dial), { S } = g;
    const gear = structuredClone(S.carried), move = (node) => { S.node = node; };
    const go = (n) => natureClock(g, n, (dt) => { S.min += dt; }, move, () => { S.foe = null; });
    for (let day = 1; day <= 30; day++) {
      const until = day * DAY + 20 * 60;
      while (S.min < until) go(until - S.min);
      if (r === shifter) assert.equal(natureAction(g, "change"), undefined);
      if (r === drinker && rng() < 0.4) {
        move({ at: [750, 0] });
        assert.equal(natureAction(g, "hunt", null, null, go), undefined);
      }
      if (r === wolf) move({ at: rng() < 0.5 ? [0, 0] : [750, 0] });
      const saved = JSON.parse(JSON.stringify(S.ownNature));
      assert.deepEqual(saved, S.ownNature);
      const dawn = (day + 1) * DAY + 420;
      while (S.min < dawn) {
        const min = S.min;
        go(dawn - S.min);
        assert.ok(S.min > min);
      }
      assert.equal(isAnimal(g), false);
      assert.ok(S.wounds < 3);
      assert.deepEqual(S.carried, gear);
      assert.ok(dial >= 8 || Object.values(S.people).every((p) => p.hurt < 4));
      assert.ok(dial >= 4 || Object.values(S.people).every((p) => p.hurt === 0));
      assert.deepEqual(S.ownNature.known ?? {}, {});
      assert.ok(Object.values(S.people).filter((p) => p.hurt >= 4).length <= 1);
      move({ at: [750, 0] });
      g.asides.length = 0;
    }
  }
});

test("whoever the wolf kills is found in the morning, and one a month at most", async () => {
  const { g } = await fixture(wolf, "usual", 10), start = structuredClone(g.S), home = g.first.people.find((p) => p.ground === "town").name; let killed = 0;
  for (let n = 0; n < 60 && !killed; n++) {
    g.S = structuredClone(start); g.S.seed = 900 + n; clock(g, 13, 20); g.S.ownNature.warned = 13 * DAY;
    g.arrive({ at: g.ground.settle(g.ground.door(g.ground.building(g.S.people[home].home))) }, 0); g.S.coming = g.S.foe = null;
    const were = g.first.people.filter((p) => g.S.people[p.name].hurt === 4).length;
    // They wake at five, and the rest of the morning is theirs to live.
    const on = (min) => { while (g.S.min < min) advance(g, min - g.S.min, false, true); };
    on(14 * DAY + 600); const dead = g.first.people.map((p) => p.name).filter((x) => g.S.people[x].hurt === 4); if (dead.length === were) continue;
    killed++; assert.equal(dead.length - were, 1); assert.ok(g.S.events.some((e) => e.kind === "found-dead" && dead.includes(e.about)), "found");
    clock(g, 14, 20); g.S.ownNature.warned = 14 * DAY; g.S.coming = g.S.foe = null; on(15 * DAY + 600);
    assert.equal(g.first.people.filter((p) => g.S.people[p.name].hurt === 4).length, dead.length, "not a second one");
  }
  assert.ok(killed);
});

// Peoples in plain and written worlds. The game master here is only a set of answers.
import assert from "node:assert/strict";
import test from "node:test";
import { newBonds } from "../src/bonds.mjs";
import { plainFolk, plainFirst } from "../src/casts.mjs";
import { bareWorld, combined, Creation, draftOf, finished, worldFrom, worldPrompt } from "../src/creation.mjs";
import { Game } from "../src/game.mjs";
import { figureOf, looksOf, portrait } from "../src/looks.mjs";
import { PEOPLES, peopleFaults, peopleOf, peoplesFor, townPeople, townShare, travellingPerson } from "../src/peoples.mjs";
import { briefing, scene, strangerWords } from "../src/scene.mjs";
import { townPrompt } from "../src/towns.mjs";
import { view } from "../src/view.mjs";
import { storyWords } from "../src/words.mjs";
import { worldFaults } from "../serve.mjs";

const seed = 313, ids = ["medieval"], made = combined(ids, seed), catalogue = PEOPLES.peoples;
const part = (dial) => ({ dial, list: catalogue });
const folk = Array.from({ length: 16 }, (_, i) => ({ name: `Person ${i}`, sex: i % 2 ? "woman" : "man", age: ["young", "middle", "old"][i % 3], role: "baker", wears: ["linen shirt"], coat: "#8c4a2b", hat: null }));
const d = draftOf({ archetypes: ids, peoples: 7, language: "es", wishes: "gente gato y enanos, sin orcos", delves: 0 });
const bare = bareWorld(made, d, seed);

test("the dial hears whole words in either language and heeds refusals", () => {
  for (const idea of ["Elves by the creek", "brave half-orcs", "mountains with dwarves", "Enanos y elfas", "duendes debajo del pueblo", "extraterrestres", "fox-folk"]) assert.equal(draftOf({ idea }).peoples, 3, idea);
  for (const wishes of ["no elves", "elves are not wanted here, without elves", "without any orcs", "sin orcos", "nada de elfos", "ni enanos", "sin alienígenas", "shelves and sorcery", "galaxias y duendecitos"]) assert.equal(draftOf({ wishes }).peoples, 0, wishes);
  assert.equal(draftOf({ idea: "orcs", peoples: 0 }).peoples, 0);
  assert.equal(draftOf({ wishes: "enanos", peoples: null }).peoples, 3);
  assert.equal(draftOf({ peoples: 11 }).peoples, 0);
  assert.equal(draftOf({ peoples: 1 }).peoples, 1);
  assert.deepEqual(peoplesFor(d, true).list.map((p) => p.id), ["dwarf", "own"]);
  assert.deepEqual(peoplesFor(d).list.map((p) => p.id), ["dwarf"]);
  assert.equal(peoplesFor(draftOf({ peoples: 10 })).list.length, 4);
  assert.equal(peoplesFor(draftOf({ peoples: 10, idea: "without orcs" })).list.length, 3);
  assert.equal(peoplesFor(draftOf({ peoples: 0, idea: "elves" })), undefined);
});

test("town shares follow the dial, and only depend on the town and seed", () => {
  for (const dial of [0, 3, 7, 10]) {
    let many = 0, mostly = 0, mixed = 0;
    for (let n = 0; n < 2000; n++) {
      const id = `${n},0`, share = townShare(part(dial), seed, id);
      assert.deepEqual(share, townShare(part(dial), seed, id));
      if (!share.chance) { assert.deepEqual(share.list, []); continue; }
      many++;
      if (share.chance === 0.85) { mostly++; assert.equal(share.list.length, 1); continue; }
      mixed++;
      assert.equal(share.chance, 0.2 + 0.04 * dial);
      assert.equal(share.list.length, dial >= 7 ? 3 : 2);
    }
    assert.ok(Math.abs(many / 2000 - Math.min(1, 0.11 * dial)) < 0.04);
    if (many) assert.ok(Math.abs(mostly / many - 0.25) < 0.05 && mixed > 0);
  }
  assert.equal(townPeople(folk, undefined, seed, "home", true), folk);
  for (let n = 0; n < 80; n++) {
    const people = townPeople(folk, part(1), n, "home", true);
    assert.ok(people.some((p) => p.people) && people.some((p) => !p.people));
  }
});

test("the name and the body belong to the same people, and their work and clothes stay", () => {
  const used = new Set(), seen = new Set();
  for (let n = 0; n < 24; n++) {
    const people = townPeople(folk, part(10), seed, `${n},0`, false, [...used]);
    people.forEach((p, i) => {
      if (!p.people) { assert.equal(p, folk[i]); return; }
      assert.ok(!used.has(p.name)); used.add(p.name); seen.add(p.people);
      const record = peopleOf(part(10), p.people), f = figureOf(p, seed, part(10));
      assert.ok(record[p.sex === "woman" ? "women" : "men"].some((first) => record.surnames.some((last) => p.name === `${first} ${last}`)));
      assert.ok(record.body.skins.some((c) => c.hex === f.skin) && record.body.hairs.some((c) => c.hex === f.hair));
      assert.equal(f.kin.tall, record.body.tall); assert.equal(f.kin.ears, record.body.ears);
      assert.equal(f.wears, folk[i].wears); assert.equal(p.role, folk[i].role);
      assert.match(portrait(p, seed, "Ink.", part(10)), /adult .*?, a baker/);
      assert.ok(looksOf(p, seed, part(10)).includes(record.body.skins.find((c) => c.hex === f.skin).en));
    });
  }
  assert.equal(seen.size, catalogue.length);
  let travellers = 0;
  for (let n = 0; n < 600; n++) {
    const g = { peoples: part(6), S: { seed, people: {}, self: { name: "A Name" } } }, p = travellingPerson(g, folk[0], "road", n);
    assert.deepEqual(travellingPerson(g, folk[0], "road", n), p);
    if (p.people) travellers++;
  }
  assert.ok(Math.abs(travellers / 600 - 0.3) < 0.05);
});

test("a town is the same for every player, and nobody in it shares a first name", () => {
  const kinds = Object.keys(bare.parts.folk.trades), hex = { built: { buildings: kinds.map((kind) => ({ kind })) } };
  const g = { ...bare.parts, first: { people: bare.people }, S: { seed, people: {}, self: { name: "Ana Luna" } },
    ground: { hex: () => hex, wild: { cellOf: () => [6, 0] } } };
  const id = "6,0", before = plainFolk(g, id), one = before.find((p) => p.people);
  assert.ok(one);
  // Another player has met somebody of that name elsewhere: it changes nothing about who lives here.
  g.S.people[one.name] = {}; g.S.self.name = one.name;
  assert.deepEqual(plainFolk(g, id), before);
  for (let n = 0; n < 60; n++) {
    const firsts = plainFolk({ ...g, S: { ...g.S, seed: n } }, id).map((p) => p.name.split(" ")[0]);
    assert.equal(new Set(firsts).size, firsts.length, firsts.join(", "));
  }
});

test("blood relations stay within a people, and couples can cross", () => {
  const people = folk.map((p, i) => i % 4 < 2 ? { ...p, people: catalogue[0].id } : p);
  let hasMixedCouple = false, hasBlood = false;
  const blood = ["parent", "sibling", "cousin"];
  for (let n = 0; n < 80; n++) for (const { a, b, kind } of newBonds(people, [], n).kin) {
    const isSame = people.find((p) => p.name === a).people === people.find((p) => p.name === b).people;
    if (blood.includes(kind)) { assert.ok(isSame); hasBlood = true; } else if (!isSame) hasMixedCouple = true;
  }
  assert.ok(hasBlood && hasMixedCouple);
  const [a, b] = [people[0].name, people[2].name];
  assert.deepEqual(newBonds(people, [], seed, { own: { kin: [{ a, b, kind: "sibling" }, { a, b, kind: "spouse" }] } }).kin, [{ a, b, kind: "spouse" }]);
});

const own = {
  ...structuredClone(catalogue[0]), id: "own", words: "cat-folk|gente gato", en: { man: "cat-person", woman: "cat-person", many: "cat-folk", courtesy: "to wait for an answer", offence: "to interrupt a song" },
  es: { man: "un hombre gato", woman: "una mujer gato", many: "la gente gato", courtesy: "esperar la respuesta", offence: "interrumpir una canción" },
  women: catalogue[0].women.slice(0, 12), men: catalogue[0].men.slice(0, 12), surnames: catalogue[0].surnames.slice(0, 14),
};
const response = {
  title: "La Sierra", region: "La Cañada", town: "El Molino", farmland: "La Milpa", woods: "El Monte", wild: "El Llano", creek: "Arroyo Seco", beyond: ["Valle Alto", "La Vega", "El Paso", "Sierra Azul"],
  premise: "El pueblo vive de la feria de los domingos.", people: bare.people.map((p, i) => ({ n: i + 1, habit: "cuenta los pasos", wish: "dormir un rato más" })), factions: [], peoples: own,
};

test("the answer writes the own people, or leaves ordinary people in their places", () => {
  assert.deepEqual(peopleFaults(PEOPLES), []);
  const told = worldFrom(response, bare);
  assert.deepEqual(told.faults, []);
  assert.deepEqual(peopleFaults(told.peoples), []);
  assert.notEqual(told.peoples.list.at(-1), own);
  const i = bare.people.findIndex((p) => p.people === "own"), p = told.people[i];
  assert.ok(own[p.sex === "woman" ? "women" : "men"].includes(p.name.split(" ")[0]));
  const renamed = structuredClone(response); renamed.people[i].name = "Canela Luna";
  assert.equal(worldFrom(renamed, bare).people[i].name, "Canela Luna");
  for (const spoil of [
    (p) => { p.id = "other"; }, (p) => { p.body.tall = 0.5; }, (p) => { p.body.broad = 2; }, (p) => { p.body.skins[0].hex = "green"; },
    (p) => { p.body.ears = "square"; }, (p) => { p.women[0] = "2 cats"; }, (p) => { p.surnames.pop(); }, (p) => { p.words = "("; },
    (p) => { p.es.offence = "Una frase. Otra frase."; }, (p) => { p.en.man = "a cat-person"; }, (p) => { p.temper = "hostile"; },
  ]) {
    const bad = structuredClone(response); spoil(bad.peoples);
    const read = worldFrom(bad, bare); assert.ok(read.faults.length);
    assert.equal(read.people[i].people, undefined);
    assert.equal(read.people[i].name, bare.people[i].name);
    assert.equal(peopleOf(read.peoples, "own"), undefined);
  }
  assert.match(worldFrom({}, bare).faults.join(" "), /own people/);
});

test("a bad own people is asked for a second time, and plain places keep the world's peoples", async () => {
  const prompts = [], c = new Creation({ roll: () => seed, ask: async (text) => { prompts.push(text); return { answer: { ...response, peoples: null } }; } });
  const asked = { archetypes: ids, language: "es", wishes: d.wishes, delves: 0 };
  const basis = await c.draw(asked), whole = await c.finish(asked, basis);
  assert.equal(prompts.length, 2); assert.match(prompts[1], /LAST ANSWER WAS REFUSED.*own people/);
  assert.ok(!whole.peoples.list.some((p) => p.id === "own") && !whole.data.people.some((p) => p.people === "own"));
  const plain = await c.draw({ ...asked, isPlain: true });
  assert.equal(prompts.length, 2); assert.ok(!plain.bare.parts.peoples.list.some((p) => p.id === "own"));
  const written = finished(made, d, bare, worldFrom(response, bare), null, seed);
  const zone = await c.place({ kit: made.kit, name: "Sierra Azul", seed: 93, hours: 5 }, { ...written, made: { ...written.made, isPlain: true } });
  assert.deepEqual(zone.peoples, written.peoples);
  const g = new Game(written, seed);
  const { peoples, ...place } = zone; g.addZone("z1", place, 93);
  g.bind("z1"); assert.deepEqual(g.peoples, peoples);
});

test("Spanish words go to the page, and the game master hears who is here and their customs", () => {
  const whole = finished(made, d, bare, worldFrom(response, bare), null, seed), g = new Game(JSON.parse(JSON.stringify(whole)), seed);
  assert.deepEqual(worldFaults(whole), []);
  const p = g.first.people.find((p) => p.people === "own"), record = peopleOf(g.peoples, p.people);
  assert.ok(p.wears.length && figureOf(g.person(p.name), seed).kin);
  for (const age of ["young", "middle", "old"]) {
    const who = { ...p, age }, words = strangerWords(g, who);
    assert.ok(words.startsWith(record.es[p.sex])); assert.doesNotMatch(words, /cat-person|woman|young|middle-aged|old|undefined/);
  }
  assert.match(strangerWords({ ...g, say: storyWords("en"), named: (x) => x }, { ...p, age: "old" }), /^an old cat-person (man|woman) in a /);
  const room = g.ground.buildings.flatMap((b) => g.ground.rooms(b)).find((r) => r.floor === "g"), node = { room: room.id };
  g.S.node = node; g.S.people[p.name].post = { node, until: g.S.min + 30 };
  const s = scene(g), text = briefing(g, s, g.weather(), null);
  assert.match(text, /cat-person/); assert.match(text, /temper, aims or honesty/);
  assert.equal(text.split(record.en.courtesy).length, 2); assert.match(text, /to interrupt a song/);
  assert.ok(view(g).people.some((who) => who.people === record.es[p.sex]));
  const world = worldPrompt(d, bare); assert.match(world, /the player's own people/); assert.match(world, /"peoples"/); assert.match(world, /12 different first names/);
  assert.match(world, /Factions may be of one people or of several/);
  const english = draftOf({ ...d, language: "en" });
  assert.match(worldPrompt(english, { ...bare, parts: { ...bare.parts, language: undefined } }), /in English and also/);
  const hex = g.ground.hexes.find((h) => h.kind === "town"), town = townPrompt(g, hex.id, [p]);
  assert.match(town, /cat-person/); assert.match(town, /No people is good or bad/);
});

test("an older world and save still have ordinary people", () => {
  const draft = draftOf({ archetypes: ids, peoples: 0 }), old = bareWorld(made, draft, seed), whole = finished(made, draft, old, null, null, seed), g = new Game(whole, seed);
  assert.equal(whole.peoples, undefined);
  assert.deepEqual(worldFaults(whole), []);
  const people = plainFirst(g, g.ground, seed);
  assert.deepEqual(people, g.first.people);
  assert.ok(people.every((p) => !p.people && !figureOf(p, seed).kin));
  const back = new Game(whole, seed, { S: structuredClone(g.S) });
  assert.deepEqual(back.first.people, people);
  assert.doesNotMatch(worldPrompt(draft, old), /Factions may be of one people|"peoples"/);
  assert.doesNotMatch(townPrompt(g, g.ground.hexes.find((h) => h.kind === "town").id, people), /Factions may be of one people/);
  const id = g.ground.hexes.find((h) => h.kind === "town" && h.built?.buildings.length)?.id;
  if (id) assert.ok(plainFolk(g, id).every((p) => !p.people));
});

test("a people with a word for each needs no other word beside it", () => {
  const own = structuredClone(catalogue[1]); Object.assign(own, { id: "own", en: { ...own.en, man: "otterman", woman: "otterwoman" } }); const say = storyWords("en"), named = (x) => x;
  const words = (people, sex) => strangerWords({ peoples: { dial: 3, list: [own, ...catalogue] }, say, named }, { people, sex, age: "old", wears: ["green coat"] });
  assert.equal(words("own", "woman"), "an old otterwoman in a green coat"); assert.equal(words("own", "man"), "an old otterman in a green coat"); assert.equal(words("orc", "woman"), "an old orc woman in a green coat");
});

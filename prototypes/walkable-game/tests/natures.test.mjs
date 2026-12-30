// The clock and the secrets are code, so no game's words need to be asked for.
import assert from "node:assert/strict";
import test from "node:test";
import { settle, plainFolk, writeIn } from "../src/casts.mjs";
import { applyAll } from "../src/changes.mjs";
import { bareWorld, combined, draftOf, finished, worldFrom } from "../src/creation.mjs";
import { Game } from "../src/game.mjs";
import { finish } from "../src/master.mjs";
import { NATURES, isNightBeast, natureFaults, natureIn, natureLeaks, naturesFor, shareWounds, speakOfNature, tendNatures } from "../src/natures.mjs";
import { whereIs } from "../src/people.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { moonOf, moonTonight, moonWords } from "../src/sky.mjs";
import { Telemetry } from "../src/telemetry.mjs";
import { cross } from "../src/zones.mjs";
import { talesOf } from "../src/tales.mjs";
import { asidePrompt } from "../src/telling.mjs";
import { look, region, view } from "../src/view.mjs";

const DAY = 1440, seed = 23, built = new Map();
function world(language = "en", sun = "usual", violence = 0) {
  const key = [language, sun, violence].join();
  if (!built.has(key)) {
    const d = draftOf({ language, sun, begins: "town", archetypes: ["old-country"], dials: { violence }, delves: 0 }), made = { ...combined(d.archetypes, seed), ...(sun === "usual" ? {} : { sun }) };
    built.set(key, finished(made, d, bareWorld(made, d, seed), null, null, seed));
  }
  return built.get(key);
}

function fixture(id, { language, sun, violence } = {}) {
  const parts = world(language, sun, violence), g = new Game(parts, seed), [p, other] = g.first.people;
  const name = p.name, r = NATURES.natures.find((n) => n.id === id);
  g.natures = { dial: 10, only: [id] };
  g.S.masks[name].hidden = { id, animal: r.animals[0]?.kind ?? null, aim: r.aims[0].id, other: other.name };
  g.S.night = { [name]: { town: "home" } };
  g.S.coming = g.S.sent = null;
  const home = g.ground.building(g.S.people[name].home);
  const hall = { room: g.ground.hall(home).id };
  return { g, name, home, hall, parts: { ...parts, natures: g.natures } };
}

test("the dial is separate, and an explicit zero wins", () => {
  assert.deepEqual(natureFaults(NATURES), []);
  assert.deepEqual(natureFaults(undefined), []);
  assert.ok(natureFaults({ dial: 11, only: ["anything"] }).length);
  assert.equal(draftOf({}).natures, null);
  assert.equal(naturesFor(draftOf({ idea: "without vampires", wishes: "sin licántropos" })), undefined);
  assert.equal(naturesFor(draftOf({ idea: "vampires", natures: 0 })), undefined);
  assert.deepEqual(naturesFor(draftOf({ idea: "un nahual, sin vampiros" })), { dial: 3, only: ["nahual"] });
  assert.deepEqual(naturesFor(draftOf({ natures: 8 })), { dial: 8, only: null });
});

test("shares rise by the dial, and a roster has at most one", () => {
  const people = Array.from({ length: 10 }, () => ({ age: "middle", ground: "town" }));
  people[0].age = "young";
  function count(dial) {
    let n = 0;
    for (let i = 0; i < 2400; i++) {
      const part = { dial, only: null }, town = `${i},0`, own = natureIn(part, seed, town, "old-country", people);
      if (!own) continue;
      n++;
      assert.notEqual(own.i, 0);
      assert.deepEqual(own, natureIn(part, seed, town, "old-country", people.map((p) => ({ ...p, name: "a different name" }))));
    }
    return n;
  }
  assert.equal(count(0), 0);
  assert.ok(count(5) > 170);
  assert.ok(count(10) > 410);
  assert.equal(natureIn({ dial: 10, only: ["vampire"] }, seed, "home", "old-country", people, () => true), null);
});

test("the lunar month follows the story clock", () => {
  for (let i = 0; i < 60; i++) assert.deepEqual(moonOf(i * DAY + 500), { phase: i % 28 });
  const { g, hall } = fixture("vampire");
  g.S.min = 14 * DAY + 22 * 60;
  assert.equal(moonWords(g), "full");
  g.S.node = hall;
  assert.equal(moonWords(g), null);
  assert.equal(view(g).moon.phase, 14);
});

for (const id of ["nahual", "werewolf", "vampire"]) test(`${id} occupies only one body over sixty days`, () => {
  const { g, name, home } = fixture(id);
  let changed = 0;
  for (let h = 0; h < 60 * 24; h++) {
    g.S.min = h * 60;
    tendNatures(g);
    const night = g.S.night[name], person = whereIs(g, name), beast = night.beast && whereIs(g, night.beast);
    assert.ok(!(person && beast));
    if (beast) { changed++; assert.ok(isNightBeast(g, night.beast)); assert.equal(g.S.people[night.beast].home, null); }
    if (id === "vampire" && h % 24 === 12) assert.equal(g.ground.building(person.room).id, home.id);
  }
  assert.equal(changed > 0, id !== "vampire");
  const signs = g.S.events.filter((e) => e.kind === "nature-sign" && e.min < 28 * DAY);
  assert.ok(signs.length >= 3, signs.map((e) => e.sign).join(", "));
  assert.ok(signs.some((e) => e.text.includes(name)));
  for (const e of signs) {
    const h = e.min % DAY / 60;
    assert.ok(e.when === "day" ? h >= 7 && h < 19.5 : e.when === "morning" ? h >= 5 && h < 12 : h < 5 || h >= 19.5);
  }
  assert.ok(Object.values(g.S.people).every((p) => !p.hurt && !p.paleUntil));
});

test("a wound crosses both ways and a killed animal leaves a body at home", () => {
  const { g, name, home } = fixture("werewolf");
  for (const p of g.first.people) if (p.name !== name) g.S.people[p.name].isAway = true;
  g.S.node = { room: g.ground.hall(g.ground.buildings.find((b) => b.id !== home.id)).id };
  g.S.min = 13 * DAY + 21 * 60;
  tendNatures(g);
  const { beast } = g.S.night[name];
  assert.ok(beast);
  Object.assign(g.S.people[beast], { hurt: 1, healsAt: g.S.min + DAY });
  shareWounds(g, beast);
  assert.equal(g.S.people[name].hurt, 1);
  g.S.people[name].hurt = 3;
  shareWounds(g, name);
  assert.equal(g.S.people[beast].hurt, 3);
  g.S.people[beast].hurt = 4;
  shareWounds(g, beast);
  assert.equal(g.S.people[name].hurt, 4);
  assert.equal(whereIs(g, beast), null);
  assert.deepEqual(g.S.bodies.at(-1).saw, []);
  assert.equal(g.S.bodies.at(-1).found.building, home.id);
});

test("vampires stay home by day, even on land with no sunset", () => {
  for (const sun of ["usual", "always", "never"]) {
    const { g, name, hall } = fixture("vampire", { sun });
    g.S.min = 720;
    assert.deepEqual(g.recipe.region.sun ?? "usual", sun);
    if (sun !== "never") assert.deepEqual(whereIs(g, name), hall);
    g.S.min = 1170;
    tendNatures(g);
    if (sun === "always") assert.deepEqual(whereIs(g, name), hall);
  }
});

test("daytime payloads and aside prompts are the same before a nature has an observable effect", () => {
  const { g, name, parts } = fixture("werewolf"), saved = structuredClone(g.toSave());
  delete saved.S.night;
  delete saved.S.masks[name].hidden;
  const { natures, ...plain } = parts, control = new Game(plain, seed, saved);
  const telemetry = new Telemetry(null, region(g)), plainTelemetry = new Telemetry(null, region(control));
  plainTelemetry.session = telemetry.session;
  for (let i = 0; i < 40; i++) {
    g.S.min = control.S.min = Math.floor(i / 10) * DAY + 7 * 60 + i % 10 * 60;
    const v = view(g), other = view(control);
    assert.deepEqual(v, other);
    assert.deepEqual(look(g), look(control));
    assert.deepEqual(region(g), region(control));
    assert.deepEqual(talesOf(g), talesOf(control));
    telemetry.update(v);
    plainTelemetry.update(other);
    const { written_at: _, events, ...snapshot } = telemetry.snapshot(), { written_at: _plain, events: plainEvents, ...otherSnapshot } = plainTelemetry.snapshot();
    assert.deepEqual(snapshot, otherSnapshot);
    assert.deepEqual(events.map(({ at, ...e }) => e), plainEvents.map(({ at, ...e }) => e));
    assert.equal(asidePrompt(g, v, "", "What do you know?"), asidePrompt(control, other, "", "What do you know?"));
  }
});

for (const language of ["en", "es"]) test(`only SECRET names the nature, and code checks owning up in ${language}`, () => {
  const { g, name, hall, parts } = fixture("werewolf", { language });
  g.S.min = 720;
  g.S.node = hall;
  const one = g.S.people[name];
  one.post = { node: hall, until: 780 };
  for (const p of g.first.people) if (p.name !== name) g.S.people[p.name].isAway = true;
  g.S.known.people.push(name);
  const question = language === "en" ? `Is ${name} a werewolf?` : `¿${name} es licántropo?`, s = scene(g, question);
  const facts = briefing(g, s, g.weather(), null), secret = facts.indexOf("SECRET:");
  assert.ok(secret >= 0);
  assert.doesNotMatch(facts.slice(0, secret), /werewolf|licantropo|licántropo/i);
  assert.match(facts.slice(secret), /a werewolf/);
  const claim = language === "en" ? `${name} is a werewolf.` : `${name} es licántropo.`;
  const answer = (telling) => ({ telling, needs: [], can: "yes", changes: [] });
  assert.ok(finish(g, s, answer(claim)).wrong.length);
  assert.deepEqual(finish(g, s, answer(question)).wrong, []);
  g.past.push(structuredClone(g.S));
  g.S.night[name].hasSeen = true;
  const faced = scene(g, question), id = Object.keys(faced.ids).find((k) => faced.ids[k].cls === "nature");
  assert.ok(id);
  assert.equal(applyAll(g, faced, [{ do: "tell", id }], { isAsked: true, words: question }).reason, undefined);
  assert.ok(g.S.known.natures.includes(name));
  const again = new Game(parts, seed, structuredClone(g.toSave()));
  assert.equal(view(again).people.find((p) => p.name === name).nature, language === "en" ? "a werewolf" : "licántropo");
  assert.ok(!new Game(parts, seed, { ...g.toSave(), S: { ...g.S, known: { ...g.S.known, natures: undefined } } }).S.known.natures);
  g.undo();
  assert.equal(g.S.known.natures, undefined);
  assert.equal(g.S.masks[name].hidden.id, "werewolf");
});

test("a secret can be kept, doubted or carried at the pace of news", () => {
  const { g, name, hall } = fixture("werewolf");
  const other = g.first.people.find((p) => p.name !== name).name;
  g.wonders = { ...g.wonders, isBelieved: false };
  const night = g.S.night[name], one = g.S.people[name], listener = g.S.people[other];
  for (const p of g.first.people) if (p.name !== name && p.name !== other) g.S.people[p.name].isAway = true;
  g.S.min = DAY + 720;
  g.S.node = hall;
  one.post = { node: hall, until: g.S.min + 60 };
  listener.isAway = true;
  g.S.known.natures = [name];
  speakOfNature(g, scene(g), "I promise to keep your secret.", true);
  assert.ok(night.promise);
  assert.equal(g.S.deals.at(-1).with, name);
  g.S.min += 8 * DAY;
  tendNatures(g);
  assert.ok(night.hasKept);
  assert.ok(one.feel >= 2);
  one.isAway = true;
  listener.isAway = false;
  listener.post = { node: hall, until: g.S.min + 60 };
  const tell = `I tell you ${name} is a werewolf.`;
  speakOfNature(g, scene(g), tell, true);
  assert.equal(night.spoken, undefined);
  assert.equal(listener.feel, -1);
  night.hasSeen = true;
  speakOfNature(g, scene(g), tell, true);
  assert.ok(night.spoken);
  assert.equal(night.isBetrayed, undefined);
  one.isAway = false;
  g.S.min += 2 * DAY;
  tendNatures(g);
  assert.equal(night.isBetrayed, true);
  assert.equal(one.feel, -1);
});

test("a visible beast has ordinary public looks and keeps its address across a save", () => {
  const { g, name, home, parts } = fixture("werewolf");
  g.S.node = { room: g.ground.hall(g.ground.buildings.find((b) => b.id !== home.id)).id };
  for (const p of g.first.people) if (p.name !== name) g.S.people[p.name].isAway = true;
  g.S.min = 13 * DAY + 21 * 60;
  tendNatures(g);
  const { beast } = g.S.night[name];
  g.S.min += 60;
  const { at } = whereIs(g, beast);
  g.S.node = { at };
  const v = look(g), seen = v.folk.find((p) => p.isBeast);
  assert.ok(seen?.figure.beast);
  assert.equal(seen.words, "a huge wolf");
  assert.doesNotMatch(JSON.stringify(seen), /werewolf|hidden|aim|other/i);
  assert.ok(!JSON.stringify(seen).includes(name));
  const loaded = new Game(parts, seed, structuredClone(g.toSave()));
  assert.equal(look(loaded).folk.find((p) => p.isBeast).portrait, seen.portrait);
});

test("crossing leaves the nature with its own town", () => {
  const { g, name } = fixture("vampire");
  g.homeNatures = g.natures;
  const other = world("en", "always");
  g.addZone("another", other, seed + 1);
  cross(g, "another", { hours: 1 });
  assert.equal(g.S.away.home.masks[name].hidden.id, "vampire");
  assert.equal(g.S.away.home.night[name].town, "home");
  cross(g, "home", { hours: 1 });
  assert.equal(g.S.masks[name].hidden.id, "vampire");
  assert.equal(g.S.night[name].town, "home");
});

test("rewriting a town keeps its mask and does not assign another", () => {
  const g = new Game(world(), seed), { wild } = g.ground;
  const id = Array.from({ length: 34 }, (_, n) => n + 6).flatMap((n) => [`${n},0`, `0,${n}`, `${n},${-n}`]).find((id) => !wild.isHome(id) && wild.isTown(id) && wild.kind(id) === "town");
  const people = plainFolk(g, id);
  settle(g, id, { people });
  const [p, other] = g.S.casts.at(-1).people;
  const hidden = { id: "vampire", animal: null, aim: "peace", other: other.name };
  g.S.masks[p.name].hidden = hidden;
  g.towns[id] = { people: { [p.name]: { habit: "folds their arms" } }, factions: [] };
  writeIn(g);
  assert.deepEqual(g.S.masks[p.name].hidden, hidden);
  assert.equal(Object.values(g.S.masks).filter((m) => m.hidden).length, 1);
  assert.equal(g.person(p.name).manner, "folds their arms");
});

test("a world may whisper of vampires, and says of nobody that they are one", () => {
  const seed = 40, made = combined(["victorian"], seed), d = draftOf({ archetypes: ["victorian"], idea: "a town that is afraid of vampires" }), bare = bareWorld(made, d, seed);
  assert.equal(d.natures, null);
  const told = worldFrom({ title: "Gaslight", premise: "Everybody bolts the shutters, and says it is the fog. Some say vampires.", people: bare.people.map((p, i) => ({ n: i + 1, habit: i ? `counts to ${i}` : "sleeps by day, being a vampire", wish: i === 1 ? "To stop being a werewolf." : "A quiet day." })) }, { ...bare, draft: d });
  assert.match(told.premise, /vampires/); assert.equal(told.people[2].manner, "counts to 2"); assert.ok(told.people.every((p) => !/vampire|werewolf/.test(`${p.manner} ${p.wants}`)));
  assert.match(told.faults.join("; "), /nobody's habit or wish/);
});

test("the moon of a night is one moon until morning", () => {
  for (const [day, hour, phase] of [[13, 23, 13], [14, 3, 13], [14, 22, 14], [16, 4, 15], [16, 22, 16]]) assert.equal(moonTonight(day * DAY + hour * 60).phase, phase, `${day} ${hour}`);
});

test("people may gossip as they like, and nobody says it of the one who is", () => {
  for (const language of ["en", "es"]) {
    const { g, name, hall } = fixture("vampire", { language }), other = g.first.people.find((p) => p.name !== name && p.name.split(" ")[0] !== name.split(" ")[0]).name, [P, Q] = [name, other].map((n) => n.split(" ")[0]);
    g.S.min = DAY + 1230; for (const n of [name, other]) g.S.people[n].post = { node: hall, until: 1e9 }; g.arrive(hall, 0); g.S.coming = null; const s = scene(g, "x");
    const fine = { en: [`${Q} lowers their voice. "There is a vampire in this town, I swear it."`, `"Vampires are a tale for children," laughs ${Q}.`, `${P} laughs. "A vampire? Me? You have been reading too much."`, `"My grandmother said vampires sleep by day," says ${Q}.`, `"I am no vampire," says ${P}, and pours you a cup.`, `${Q} shows you a string of garlic. "Against vampires."`, `"People say all sorts of things. Vampires, wolves, the taxman," says ${P}.`, `"${P} has heard stories about vampires," says ${Q}.`, `The book tells the true story of ${P} hunting vampires.`, `${P} shrugs. "Vampires are the least of our troubles."`],
    es: [`${Q} baja la voz. «Hay un vampiro en este pueblo, te lo juro».`, `«Los vampiros son cosa de niños», se ríe ${Q}.`, `${P} se ríe. «¿Vampiro yo? Has leído demasiado».`, `«Mi abuela decía que los vampiros duermen de día», dice ${Q}.`, `«Yo no soy ningún vampiro», dice ${P}.`, `«${P} ha oído historias de vampiros», dice ${Q}.`, `«Los chupasangres no existen», dice ${P}.`, `${P} se encoge de hombros. «Los vampiros son el menor de nuestros problemas».`] }[language];
    const leaks = { en: [`${P} is a vampire.`, `"I am a vampire," says ${P} quietly.`, `${P} looks at you with the eyes of a vampire.`, `You realise that ${P}, the vampire, has not blinked.`, `${P} smiles. They are a vampire, and they know that you know.`, `"${P} is a vampire," whispers ${Q}.`, `The rumour is true: ${P} is a vampire.`, `"She is one of the vampires," whispers ${Q}, pointing straight at ${P}.`, `There is a vampire in this room.`, `${P} was made a vampire long ago.`, `The vampire pours you a cup.`],
    es: [`${P} es vampiro.`, `«Soy vampiro», dice ${P} en voz baja.`, `${P}, el vampiro, no ha parpadeado.`, `«${P} es un vampiro», susurra ${Q}.`, `«Soy chupasangres», dice ${P}.`, `El rumor es cierto: ${P} es vampiro.`, `Hay un vampiro en este cuarto.`, `El vampiro te sirve una taza.`, `${P} te mira con ojos de vampiro.`] }[language];
    for (const t of fine) assert.deepEqual(natureLeaks(g, s, t), [], t);
    for (const t of leaks) assert.equal(natureLeaks(g, s, t).length, 1, t);
  }
});

test("what somebody saw themselves is told before the talk of the town", () => {
  const { g, hall } = fixture("werewolf"), saw = g.first.people[2].name; g.S.min = 20 * DAY + 900; g.S.people[saw].post = { node: hall, until: 1e9 }; g.arrive(hall, 0); g.S.coming = null;
  // Somebody plain, with nobody to shield: they tell things as they are.
  g.S.masks[saw] = { nature: "plain", heart: null }; g.S.bonds.feel = {}; g.S.bonds.kin = [];
  const b = g.ground.building(g.S.people[saw].home), at = g.ground.door(b), old = { n: 1, min: 14 * DAY, kind: "nature-sign", sign: "dawn", building: b.id, at, who: saw, witness: saw, about: null, faction: null, loud: false, secret: true, heard: null, text: "SEEN", textEn: "SEEN", ready: 14 * DAY };
  g.S.events = [old, ...[2, 3, 4, 5].map((n) => ({ n, min: 18 * DAY + n * 60, kind: "brawl", building: b.id, who: g.first.people[3].name, about: g.first.people[4].name, faction: null, loud: true, heard: null, text: `BRAWL ${n}` }))];
  const told = briefing(g, scene(g, "x"), g.weather(), null).split("\n").find((l) => l.includes(`: ${saw},`)); assert.match(told, /SEEN/); assert.match(told, /BRAWL 5/); assert.doesNotMatch(told, /BRAWL 4/);
});

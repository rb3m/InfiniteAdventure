// Stories told in Spanish: node --test tests/spanish.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import test from "node:test";
import { applyAll } from "../src/changes.mjs";
import { ARCHETYPES, bareWorld, combined, Creation, draftOf, finished, worldFrom, worldPrompt, youFrom } from "../src/creation.mjs";
import { Game } from "../src/game.mjs";
import { compose, kitNames } from "../src/kits.mjs";
import { finish, prompt, untold } from "../src/master.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { boxesOf, glossary, toldIn } from "../src/tongues.mjs";
import { countIn, limitIn, offerIn, sumsIn } from "../src/trade.mjs";
import { look, region, view } from "../src/view.mjs";
import { readingOf, TELLS } from "../src/words.mjs";
import { namer } from "../lang/words.js";
import { worldFaults } from "../serve.mjs";
import { faults, wander } from "./check.mjs";

const es = readingOf("es"), draft = (d = {}) => draftOf({ language: "es", ...d }), made = (id, seed) => combined([id], seed);
/** A Spanish world of plain folk, with two factions at odds and a lost thing, as a game master would write them. */
function world(id, seed) {
  const kits = made(id, seed), bare = bareWorld(kits, draft(), seed), told = worldFrom(good(bare), bare);
  assert.deepEqual(told.faults, [], id);
  return finished(kits, draft(), bare, told, null, seed);
}
const single = ({ parts }) => Object.values(parts.recipe.kinds).flatMap((k) => k.buildings).filter((b) => b.how_many === "one").map((b) => b.kind);
const good = (bare) => ({
  title: "La sequía larga", region: "Agua de Ceniza", town: "Paso del Norte", farmland: "Los Bajos", woods: "Corteza Alta", wild: "El Raspadero", creek: "Arroyo Pelón", beyond: ["Tierra Caliente", "Salitre Viejo", "Lomas del Martillo", "Luz Buena"],
  premise: "Un pueblo que vive de un arroyo, en el tercer verano sin lluvia. Por ahora todos se hablan con cortesía.", great: null,
  people: bare.people.map((_, i) => ({ n: i + 1, habit: `cuenta hasta ${i + 3} antes de contestar`, wish: `Un día tranquilo, el número ${i + 1}.` })),
  factions: [{ name: "los del Arroyo", goal: "hold", target: `${single(bare)[0]} (con su nombre en español)`, members: [1, 2], why: "Quien lo tenga tendrá el agua.", enemy: "los del Último Turno", grudge: "Se burlan de las actas.", sign: "una taza de tiza" }, { name: "los del Último Turno", goal: "oust", target: "5", members: [3, 4], why: "Habla dormido, y de ellos.", enemy: "los del Arroyo", grudge: "Demasiadas juntas.", sign: "una cuchara doblada" }],
});

test("every kit can be told in every language there are stories in", () => {
  assert.deepEqual(TELLS, ["en", "es"]);
  for (const code of TELLS.filter((c) => c !== "en")) for (const kit of kitNames()) {
    const left = new Set(); toldIn(code, compose({ kit }), { kit }, left); assert.deepEqual([...left], [], `${code}, ${kit}`);
  }
});

test("a name in Spanish has its article, and no two things in one kit share one", () => {
  for (const [kit, box] of Object.entries(boxesOf("es"))) for (const [group, words] of Object.entries(box.names)) {
    if (group === "colours" || kit === "common") continue;
    for (const [k, v] of Object.entries(words)) assert.match(v, /^(un|una|unos|unas) \S.*[^.\s]$/, `${kit}: ${k}`);
    if (["things", "buildings", "furniture"].includes(group)) assert.equal(new Set(Object.values(words)).size, Object.keys(words).length, `${kit}: ${group}`);
  }
});

test("every archetype makes a whole world in Spanish, and is not drawn otherwise for it", () => {
  for (const { id } of ARCHETYPES) {
    const w = world(id, 11), english = finished(made(id, 11), draftOf({}), bareWorld(made(id, 11), draftOf({}), 11), null, null, 11);
    assert.deepEqual(worldFaults(JSON.parse(JSON.stringify(w))), [], id);
    // Everything that is drawn, sorted or weighed goes by the same English names.
    const drawn = (x) => JSON.stringify([x.look, x.holding, x.recipe.furniture, x.recipe.hidden, x.trade.prices, x.trade.traders, x.making.places, Object.keys(x.things.things)]);
    assert.equal(drawn({ ...w, recipe: { ...w.recipe, hidden: 0 } }), drawn({ ...english, recipe: { ...english.recipe, hidden: 0 } }), id);
    assert.equal(w.language.code, "es"); assert.equal(english.language, undefined);
  }
});

/** Words that are in the English names or lines of a world, and in none of the Spanish ones. */
function onlyEnglish() {
  const words = (x) => x.toLowerCase().match(/\p{L}{3,}/gu) ?? [], boxes = Object.values(boxesOf("es")), pairs = boxes.flatMap((b) => [...Object.values(b.names), ...Object.values(b.texts ?? {})]).filter((x) => typeof x === "object").flatMap(Object.entries);
  const own = new Set([...pairs.flatMap(([, v]) => words(v)), ...boxes.flatMap((b) => words(JSON.stringify([b.towns, b.houses, b.people, b.story, b.coin] ?? "")))]);
  return new Set(["the", "with", "you", "and", "from", "somebody", ...pairs.flatMap(([k]) => words(k))].filter((w) => !own.has(w)));
}
const kinds = [["old-country", "frontier"], ["medieval", "mesoamerica"], ["future-west", "victorian"], ["steampunk", "other-history"], ["station", "refuge"]];
for (const pair of kinds) test(`nothing the player reads is left in English: ${pair.join(" and ")}`, async () => {
  const english = onlyEnglish();
  for (const id of pair) {
    const w = world(id, 23), { shown } = namer(w.language.names, new Game(w, 23).say), left = new Map(), people = new Set(w.folk.surnames.concat(w.folk.women, w.folk.men, w.data.people.map((p) => p.name)).join(" ").toLowerCase().split(/[^\p{L}]+/u));
    const check = (what, text) => { for (const x of String(text ?? "").toLowerCase().match(/\p{L}{3,}/gu) ?? []) if (english.has(x) && !people.has(x)) left.set(`${id}, ${what}: ${x}`, String(text).slice(0, 140)); };
    let told = 0;
    const { found, step } = await wander(23, 60, (g) => {
      const v = view(g), e = look(g);
      for (const k of ["title", "look", "notice"]) check(k, v[k]);
      check("weather", `${v.weather.sky} ${v.weather.feel}`); check("money", v.purse.words);
      for (const p of [...v.people, ...v.met]) { check("person", p.words); check("trade", p.role && shown(p.role)); }
      for (const kind of [...v.carried, ...v.loose, ...v.offered, ...(e.room?.furniture ?? []).flatMap((f) => [f.kind, ...(f.box?.things ?? []).map((x) => x.kind)]), ...v.ways.map((x) => x.kind), ...v.map.buildings.map((b) => b.kind), ...v.map.places.map((p) => p.kind), ...e.shops.flatMap((s) => s.wares.map((x) => x.kind)), ...(e.making?.list ?? []).map((x) => x.kind), ...(e.making?.elsewhere ?? [])]) check("name", g.shown(kind));
      for (const x of g.S.story.filter((y) => y.byCode)) { told++; check("telling", x.telling); }
      for (const j of g.S.journal) if (!/(a heel of bread|A hunter|A pedlar|the hunter|the pedlar)/.test(j.text)) check("journal", j.text);
      for (const ev of g.S.events) if (!/the (hunter|pedlar)/.test(ev.text)) check("event", ev.text);
      for (const f of v.factions) { check("wish", f.wish); for (const x of f.past) check("why", x.why); }
      for (const s of v.skills?.list ?? []) check("skill", `${s.name} ${s.what} ${s.stat}`);
      return faults(g);
    }, "es", w);
    assert.deepEqual(found, [], `${id}, move ${step}`); assert.ok(told > 5, id);
    // What the stand-in for the game master writes is English, and so is whoever it says the player has become.
    assert.deepEqual([...left].filter(([, t]) => !/something comes of it|heel of bread|hunter|pedlar|rag doll|sharp sword|snare of twine|whistling|knot-tying/i.test(t)).slice(0, 10), [], id);
  }
});

const coins = { reads: es, trade: { coin: { one: "maravedí", many: "maravedíes", units: { "maravedi(?:es|s)?": 1, "cuartos?": 4, "real(?:es)?": 12 } } } };
test("sums and offers are read in Spanish, with accents or without", () => {
  for (const [text, sums] of [["Te doy treinta y cinco maravedíes", [35]], ["te doy un real y dos cuartos", [20]], ["Dos reales por la llave", [24]], ["ciento veinte maravedis", [120]], ["Nunca diez maravedíes", []], ["veintidós maravedíes, ni uno más", [22]], ["una docena de cuartos", [48]], ["No te doy cinco maravedíes", []], ["Te doy seiscientos veinte maravedíes", [620]], ["No, te doy cinco maravedíes", [5]], ["Está bien.", []]]) assert.deepEqual(sumsIn(coins, text), sums, text);
  for (const [text, offer] of [["Te doy ocho.", 8], ["¿Me lo dejas en veinticinco?", 25], ["Quiero dos llaves", null], ["Una cosa, amigo", null], ["treinta y uno por el hacha", 31], ["un cuarto", 4]]) assert.equal(offerIn(coins, text), offer, text);
  assert.equal(countIn(coins, "Me llevo tres panes"), 3); assert.equal(countIn(coins, "Me los llevo todos"), Infinity); assert.equal(countIn(coins, "Me llevo el pan"), 1);
  assert.equal(limitIn(coins, "dos panes a 3 maravedíes cada uno"), 6); assert.equal(limitIn(coins, "Dos panes a seiscientos veinte maravedíes cada uno"), 1240); assert.equal(limitIn(coins, "No pago más de cinco maravedíes"), 5); assert.equal(limitIn(coins, "te doy 6 maravedíes por el pan"), 6);
});

test("what the player means is read in Spanish", () => {
  const all = (rule, yes, no) => { for (const x of yes) assert.ok(rule(es.fold(x)), x); for (const x of no) assert.ok(!rule(es.fold(x)), x); };
  all(es.saysDeath, ["Lo mato.", "Le corto la garganta", "Acabo con él", "La remato de un tiro", "Voy a matarlo", "Le clavo el cuchillo en el corazón", "Le corto el pescuezo", "Lo mataré", "Lo mato sin hacer ruido", "La mato"], ["No lo mato.", "Le doy un golpe", "Me voy sin matarlo", "Miro la matanza de lejos y sigo", "La mata de romero huele bien", "Lo dejo vivir", "¿Está muerto?", "Disparo al aire", "Disparo sin apuntar a nadie.", "Me muero de hambre", "El sol me mata"]);
  all((x) => es.PROMISES.test(x), ["Te lo prometo", "Mañana te traeré leña", "Voy a ayudarte", "Te debo una", "a cambio de un favor", "Lo haré", "Vendré mañana", "Te lo pago con trabajo"], ["¿Qué quieres?", "La torre es de mi madre", "Buen aire", "No quiere", "No te prometo nada", "No te ayudaré", "¿Me haré cargo?", "Quiero aprender", "Enséñame"]);
  all(es.isTakingOut, ["Quiero sacar diez", "Dame mis ahorros", "Vengo a retirar cinco", "¿Me deja sacar cinco maravedíes?"], ["Guárdame diez", "Quiero dejar esto a salvo", "Deposito cinco y me voy", "No quiero sacar cinco maravedíes", "¿Me das cinco maravedíes por el pan?", "¿Y si no retiro cinco maravedíes?"]);
  all((x) => es.PUTS_IN.test(x), ["Guárdame diez", "Quiero dejar cinco", "pon esto con lo demás", "¿No me guarda diez reales?"], ["Quiero sacar diez", "No deposites cinco maravedíes"]);
  all((x) => es.UNARMED.test(x), ["Le doy un puñetazo", "a mano limpia", "le doy una patada"], ["le pego con el hacha"]);
  all((x) => es.ASKS.test(x), ["¿Quién abre cerraduras?", "Enséñame a abrir cerraduras"], ["Esa cerradura es vieja"]);
  assert.ok(es.NOTHING.test("nada") && !es.NOTHING.test("nadar contigo"));
});

function at(g, name) { const w = g.ground.hall(g.ground.building(g.S.people[name].work)); g.arrive({ room: w.id }, 0); }
const reply = (telling, more = {}) => ({ needs: [], can: "yes", why: "", telling, gist: "Algo pasó.", changes: [], ...more });

test("the telling is checked in Spanish: directions, secrets and whoever plays double", () => {
  const g = new Game(world("medieval", 31), 31), s = scene(g), wrong = (t, m) => finish(g, s, reply(t, m)).wrong.join("; ");
  const [id, where] = Object.entries(s.where).find(([, w]) => /^to the/.test(w));
  assert.equal(finish(g, s, reply(`La torre queda hacia {${id}}.`)).telling, `La torre queda ${g.say.label("where", where).replace(/^al /, "hacia el ")}.`);
  assert.equal(finish(g, s, reply(`Está al {${id}}, dice.`)).telling, `Está ${g.say.label("where", where)}, dice.`);
  for (const t of ["Vas al norte.", "El camino sale al este.", "Viene del suroeste.", "Al este de la plaza hay humo.", "Vas al este con cuidado.", "En el este se alza una torre."]) assert.match(wrong(t), /compass/, t);
  for (const t of ["Este hombre no sabe nada.", "Mira a este y luego al otro.", "En Paso del Norte nadie pregunta eso."]) assert.equal(wrong(t), "", t);
  // A faction is not named before the player has heard of it, whichever way it is written.
  const [f] = g.data.factions; g.S.known.factions = []; for (const e of g.S.events) e.heard = 0; at(g, f.members[0]); g.S.people[f.members[0]].post = { node: g.S.node, until: g.S.min + 60 };
  const t = scene(g); assert.match(finish(g, t, reply("Aquí mandan LOS DEL ARROYO, dice.")).wrong.join(), /named without tell/);
  // Somebody who serves the other side never owns to it unasked.
  const [name] = f.members, other = g.data.factions[1]; g.S.masks[name] = { nature: "false", heart: other.name }; g.S.known.factions = g.data.factions.map((x) => x.name);
  const u = scene(g); assert.match(finish(g, u, reply('"La verdad es que sirvo a los del Último Turno", dice.')).wrong.join(), /gave away/);
  assert.match(finish(g, u, reply('"En realidad colaboro con los del Último Turno", confiesa.')).wrong.join(), /gave away/);
  assert.match(finish(g, u, reply('"No lo niego: colaboro con los del Último Turno", confiesa.')).wrong.join(), /gave away/);
  for (const x of ['"Yo no trabajo para los del Último Turno", dice.', '"Los del Último Turno rompieron la puerta", dice.']) assert.doesNotMatch(finish(g, u, reply(x)).wrong.join(), /gave away/, x);
});

test("news counts as told when the telling speaks of it in Spanish", () => {
  const g = new Game(world("victorian", 31), 31), s = scene(g), b = g.ground.buildings[0];
  g.S.events.push({ n: g.S.events.length + 1, min: g.S.min, loud: true, heard: null, about: null, faction: null, who: g.data.people[0].name, kind: "brawl", building: b.id, text: "Rosa y Ada se agarraron a golpes afuera del molino" });
  g.S.pending = [{ event: g.S.events.length, how: "seen", key: g.S.key }];
  const t = scene(g); assert.equal(untold(g, t, { telling: "Dos mujeres se dan de golpes, agarradas del pelo." }).length, 0); assert.equal(untold(g, t, { telling: "No pasa nada." }).length, 1); assert.ok(s);
});

test("the game master is told what things are called, and only what comes up", () => {
  const g = new Game(world("mesoamerica", 5), 5), s = scene(g, "hola"), facts = briefing(g, s, g.weather(), null), text = prompt(g, s, facts, "hola");
  assert.match(text, /THE STORY IS TOLD IN Spanish as it is spoken in Mexico/);
  for (const kind of g.S.carried) assert.ok(text.includes(`= ${g.named(kind)}`), kind);
  assert.ok(glossary(g, facts).length < 150); assert.deepEqual(glossary(g, "nothing at all"), []);
  const english = new Game(finished(made("mesoamerica", 5), draftOf({}), bareWorld(made("mesoamerica", 5), draftOf({}), 5), null, null, 5), 5), e = scene(english, "hi");
  assert.doesNotMatch(prompt(english, e, briefing(english, e, english.weather(), null), "hi"), /STORY IS TOLD IN|"called" ?:? ?the same/);
});

test("a thing somebody thinks of gets a name in both languages, and keeps it", () => {
  const g = new Game(world("old-country", 9), 9), [name] = g.data.people.map((p) => p.name); at(g, name); g.S.people[name].post = { node: g.S.node, until: g.S.min + 60 };
  const s = scene(g), id = s.people.find((x) => s.ids[x].name === name), hand = (c) => applyAll(g, scene(g), [{ do: "receive", id, ...c }], { isSpoken: true, words: "gracias" }).reason;
  assert.match(hand({ what: "a blue handkerchief" }), /"called" must say/); assert.match(hand({ what: "a blue handkerchief", called: "blue handkerchief" }), /"called" must say/);
  assert.match(hand({ what: "a little pouch", called: "una bolsa con tres reales" }), /money/);
  assert.equal(hand({ what: "a blue handkerchief", called: "Un pañuelo azul." }), undefined);
  assert.deepEqual([g.named("a blue handkerchief"), g.shown("a blue handkerchief"), g.say.form("the", g.named("a blue handkerchief"))], ["un pañuelo azul", "un pañuelo azul", "el pañuelo azul"]);
  assert.equal(view(g).named["blue handkerchief"], "un pañuelo azul"); assert.equal(look(g).named["blue handkerchief"], "un pañuelo azul");
  assert.match(hand({ what: "a red ribbon", called: "un pañuelo  azul" }), /called .* already/);
  const again = new Game(world("old-country", 9), 9, structuredClone(g.toSave())); assert.equal(again.named("a blue handkerchief"), "un pañuelo azul");
});

test("a name goes when the turn that gave it is taken back, or never held", async () => {
  const g = new Game(world("old-country", 9), 9), [name] = g.data.people.map((p) => p.name); at(g, name); g.S.people[name].post = { node: g.S.node, until: g.S.min + 60 }; g.S.coming = null; g.S.sent = null; g.S.quiet = 0;
  const id = (() => { const s = scene(g); return s.people.find((x) => s.ids[x].name === name); })(), give = (called, more = []) => ({ answer: reply("Te tiende algo.", { changes: [{ do: "receive", id, what: "an old rag", called }, ...more] }) });
  const answers = [give("un trapo viejo", [{ do: "open", id: "x9" }]), give("un paño rojo")]; await g.turn("¿Me das algo?", async () => answers.shift());
  assert.equal(g.named("an old rag"), "un paño rojo"); g.undo(); assert.equal(g.named("an old rag"), "an old rag");
});

test("a hidden way is not spoken of before it is found, and is found in Spanish", () => {
  const g = new Game(world("old-country", 9), 9), way = g.ground.buildings.flatMap((b) => g.ground.links(b)).find((l) => l.cls === "concealed door"), room = way.ends.find((e) => !e.endsWith("/tunnel")); g.arrive({ room }, 0);
  const s = scene(g), [id, t] = Object.entries(s.ids).find(([, x]) => x.cls === "secret" && !x.gives);
  assert.match(finish(g, s, reply("Notas una puerta oculta que lleva a un túnel.")).wrong.join(), /without being found/); assert.doesNotMatch(finish(g, s, reply("Notas una puerta oculta.", { changes: [{ do: "reveal", id }] })).wrong.join(), /without being found/);
  assert.match(g.named(t.text), /^una puerta oculta que da a un/);
});

test("deeds are told to the player and to others in words that fit each", () => {
  const g = new Game(world("frontier", 9), 9), f = g.data.factions[0], [name] = f.members; at(g, name); g.S.people[name].post = { node: g.S.node, until: g.S.min + 60 }; g.S.people[name].hurt = 3;
  // Somebody has to see it, or nobody ever tells of it.
  const other = g.data.people.find((p) => p.name !== name).name; g.S.people[other].post = { node: g.S.node, until: g.S.min + 60 };
  const s = scene(g), id = s.people.find((x) => s.ids[x].name === name);
  assert.equal(applyAll(g, s, [{ do: "kill", id }], { isSpoken: true, words: "Lo mato" }).reason, undefined);
  assert.equal(g.S.factions[f.name].swayed.at(-1).why, `Mataste a ${name}`); assert.equal(g.S.events.at(-1).text, `alguien de paso mató a ${name}`);
});

/** The page finds "three" by an import map, and node by this. */
async function marksOf() {
  const { registerHooks } = await import("node:module"), at = (p) => new URL(`../../mallard-walk/${p}`, import.meta.url).href;
  registerHooks({ resolve: (name, context, next) => (name === "three" ? { url: at("vendor/three.module.js"), shortCircuit: true } : /^\/lib\//.test(name) ? { url: at(`src/${name.slice(5)}`), shortCircuit: true } : next(name, context)) });
  return import("../eye/houses.js");
}
test("what is left at a door is drawn the same in any language", async () => {
  const { MARKS } = await marksOf(), w = world("frontier", 9), english = JSON.parse(JSON.stringify(compose({ kit: "frontier" }).story));
  for (const [goal, steps] of Object.entries(w.story.moves)) steps.forEach((s, i) => { if (s.mark) { const by = (x) => MARKS.findIndex(([t]) => t.test(x)); assert.equal(by(s.markAs), by(english.moves[goal][i].mark.replace("{sign}", "a sign")), s.mark); } });
  const g = new Game(w, 9); for (const m of g.S.marks) { assert.ok(m.as, m.text); m.noticed = true; g.S.seen.buildings.push(m.building); g.S.known.places.push(m.building); }
  assert.ok(g.S.marks.length); for (const m of look(g).marks) { assert.equal(m.drawn.length, m.texts.length); assert.doesNotMatch(m.drawn.join(), /[áéíóúñ]/); }
});

test("a house elsewhere, a lone house and a woman's trade are named as people name them", () => {
  const g = new Game(world("old-country", 9), 9);
  assert.equal(g.named("inn in Cerro Hondo"), "una posada de Cerro Hondo"); assert.equal(g.shown("Casa del Tejón farmhouse"), g.say.form("bare", `${g.named("farmhouse")} de Casa del Tejón`));
  assert.match(g.named("the key of the oak chest at the inn in Cerro Hondo"), /^la llave .* de la posada de Cerro Hondo$/);
  const p = g.data.people.find((x) => g.language.women[x.role]); for (const [sex, want] of [["woman", g.language.women[p.role]], ["man", p.role]]) { p.sex = sex; assert.equal(g.roleOf(p.name), want); }
  assert.equal(region(g).language, "es");
});

test("the making of a world in Spanish asks for Spanish, and takes nothing else", async () => {
  const bare = bareWorld(made("medieval", 4), draft(), 4), text = worldPrompt(draft(), bare);
  assert.match(text, /THE STORY IS TOLD IN Spanish/); assert.match(text, /los del Molino/); assert.doesNotMatch(worldPrompt(draftOf({}), bareWorld(made("medieval", 4), draftOf({}), 4)), /Spanish|los del/);
  const a = good(bare); a.factions[0].name = "The Creek Board"; assert.match(worldFrom(a, bare).faults.join(), /plural, beginning with los or las/);
  // A target may be named in either language.
  const b = good(bare), own = bare.parts.language.names[single(bare)[0]]; for (const aim of [own, own.replace(/^\S+ /, "")]) { b.factions[0].target = aim; assert.equal(worldFrom(b, bare).factions[0].target, single(bare)[0], aim); }
  assert.equal(youFrom({ called: "la cazadora", carries: [] }, bare.parts).called, "la cazadora"); assert.equal(youFrom({ called: "The Hunter", carries: [] }, bare.parts).called, null);
  const asked = [], c = new Creation({ roll: () => 4, ask: async (x) => { asked.push(x); return { answer: /start in life/.test(x) ? { called: "la cazadora", carries: [], money: "fair", errand: "Vino a cobrar una deuda." } : good(bareWorld(made("medieval", 4), draft(), 4)) }; } });
  const drawn = await c.draw({ language: "es", archetypes: ["medieval"] }), p = c.preview(drawn); assert.equal(p.language, "es"); assert.ok(p.houses.every((h) => !single(bare).includes(h)), p.houses.join());
  const w = await c.finish({ you: { who: "Una cazadora", want: "Dormir bien" }, hasTies: true }, drawn);
  assert.equal(w.life.player.who, "Una cazadora. Quiere esto: Dormir bien. Vino a cobrar una deuda."); assert.equal(w.story.called, "la cazadora"); assert.deepEqual(worldFaults(w), []);
  // Another language is another world.
  assert.equal((await c.draw({ language: "en", archetypes: ["medieval"], isPlain: true }, drawn)).bare.parts.language, undefined);
});

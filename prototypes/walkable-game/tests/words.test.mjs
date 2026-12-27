// The languages: node --test tests/words.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { gapsIn, namer, speaker } from "../lang/words.js";
import { Game } from "../src/game.mjs";
import { look, region, view } from "../src/view.mjs";
import { DEFAULT, languageFaults, LANGUAGES, learn, message, storyWords } from "../src/words.mjs";
import { content, faults, wander } from "./check.mjs";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), json = (path) => JSON.parse(read(path));
const PARTS = ["interface", "story"], english = Object.fromEntries(PARTS.map((p) => [p, json(`lang/${DEFAULT}/${p}.json`)]));

test("every language has every sentence, with the same gaps in it", () => {
  for (const code of Object.keys(LANGUAGES)) for (const part of PARTS) {
    const own = json(`lang/${code}/${part}.json`);
    assert.deepEqual(Object.keys(own).sort(), Object.keys(english[part]).sort(), `${code}/${part}`);
    for (const [name, line] of Object.entries(own)) {
      assert.ok(line.trim(), `${code}: ${name} is empty`);
      const known = new Set(gapsIn(english[part][name])); for (const gap of gapsIn(line)) assert.ok(known.has(gap), `${code}: ${name} has the gap ${gap}, which nobody fills`);
      if (!/^taken\./.test(name)) for (const gap of known) assert.ok(gapsIn(line).includes(gap), `${code}: ${name} leaves out ${gap}`);
    }
  }
  assert.deepEqual(readdirSync(new URL("../lang", import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort(), Object.keys(LANGUAGES).sort());
});

test("every sentence the code asks for is there", () => {
  const files = ["src", "eye"].flatMap((d) => readdirSync(new URL(`../${d}`, import.meta.url)).map((f) => `${d}/${f}`)).concat("serve.mjs", "index.html", "walk.html", "stories.html", "door.html", "house.html", "lang/page.js"), all = { ...english.interface, ...english.story }, groups = new Set(Object.keys(all).map((n) => n.split(".")[0]));
  let n = 0;
  for (const f of files) {
    const code = read(f);
    for (const [, name] of code.matchAll(/["'`]([a-z]+\.[a-z][a-z0-9-]*)["'`]/g)) if (groups.has(name.split(".")[0]) && !/\.(js|json|jsonl|html|txt)$/.test(name) && !/^(deeds|visits|errand|events|choice|waking|where\.place)/.test(name)) { n++; assert.ok(all[name] !== undefined, `${f} asks for ${name}`); }
    for (const [, name] of code.matchAll(/data-t(?:-\w+)?="([^"]+)"/g)) { n++; assert.ok(english.interface[name] !== undefined, `${f} asks for ${name}`); }
  }
  assert.ok(n > 300, `only ${n} were looked at`);
});

test("the pages have no words of their own", () => {
  // Names of classes and the like, which nobody reads.
  const QUIET = /[#.\[\]:<>=]|px|^(paper gone|plain waiting|footer span|flex-|sr-only)|^[\w-]*-[\w-]*( [\w-]*-[\w-]*)*$/;
  for (const f of ["eye/main.js", "index.html", "walk.html"]) {
    const code = read(f).replace(/<style>[\s\S]*?<\/style>/g, "").replace(/<!--[\s\S]*?-->/g, "").replace(/^\s*(\/\/|\*|\/\*).*$/gm, ""), said = [...code.matchAll(/"([^"\n]{4,160})"|`([^`\n]{4,200})`/g)].map((m) => (m[1] ?? m[2]).replace(/\$\{[^}]*\}/g, " ").trim());
    assert.deepEqual(said.filter((x) => /[a-z]{2,} [a-z]{2,}/i.test(x) && !QUIET.test(x)), [], f);
    // And whatever stands between two tags in the page itself.
    if (f.endsWith(".html")) assert.deepEqual([...code.replace(/<script[\s\S]*?<\/script>/g, "").matchAll(/>([^<>]*[a-z]{3,}[^<>]*)</gi)].map((m) => m[1].replace(/&\w+;/g, "").trim()).filter((x) => x).filter((x) => !["Walk", "Map", "Enter"].includes(x)), [], f);
  }
});

test("words bend to their sentence", () => {
  const es = storyWords("es"), { full, shown } = namer({ "toll chest": "un arcón de peaje", "iron door": "una puerta de hierro", inn: "una posada", "a sealed letter for {to}": "una carta sellada para {to}", "an axe": "un hacha" }, es);
  assert.equal(es("told.empty", { piece: full("toll chest") }), "El arcón de peaje no tiene nada dentro.");
  assert.equal(es("lock.opens", { thing: full("toll chest") }), "La cerradura del arcón de peaje cede con un clic.");
  assert.equal(full("the key of the iron door at the inn"), "la llave de la puerta de hierro de la posada");
  assert.deepEqual([full("a sealed letter for Vane"), shown("toll chest"), shown("an axe"), shown("a thing nobody named")], ["una carta sellada para Vane", "arcón de peaje", "un hacha", "a thing nobody named"]);
  assert.equal(es.list(["queso", "hilo"]), "queso e hilo"); assert.equal(es.list(["agua", "hierro"]), "agua y hierro");
  assert.equal(String(message("trip.go", { place: "inn", n: 1 })), "Go to the inn? It is about 1 minute on foot.");
  const say = speaker("es", json("lang/es/interface.json")); assert.match(say("sheet.left", { n: 1 }), /^Queda 1 punto$/); assert.match(say("sheet.left", { n: 3 }), /^Quedan 3 puntos$/);
  assert.equal(say("trip.lies", { place: "posada", n: 4, where: { label: ["where", "to the north"] } }), "Todavía no has estado en este lugar (posada), así que tienes que llegar por tu cuenta. Queda al norte, a unos 4 minutos a pie.");
});

// --- A made-up language, in which whatever was not translated stands out ---

const mark = (line) => { const gaps = []; const bare = line.replace(/\{[^{}]*\}/g, (g) => `\u0001${gaps.push(g) - 1}\u0002`); return `«${bare.replace(/[a-z]/gi, "x").replace(/\u0001(\d+)\u0002/g, (_, i) => gaps[i].replace(/#.*\}/, "#x|x}"))}»`; };
const marked = (texts) => Object.fromEntries(Object.entries(texts).map(([k, v]) => [k, mark(v)]));
learn("zz", { interface: marked(english.interface), story: marked(english.story) }, { forms: { bare: (w) => w, the: (w) => w } });
/** Alderweir as if it had been written in that language: every line of its own marked, and every fixed name given another. */
function foreign() {
  const world = structuredClone(content), KEYS = new Set(["who", "near", "ground", "when", "kind", "gather", "about", "refuges", "outOfTheWay", "needs", "strong", "frail", "arms", "sent", "mettle", "money", "suggested"]);
  // The words stay readable inside the marks, since the game looks for some of them, as in what a quarrel is about.
  const wrap = (line) => `«${line}»`, lines = (o) => { for (const [k, v] of Object.entries(o)) if (!KEYS.has(k)) o[k] = typeof v === "string" ? wrap(v) : v && typeof v === "object" ? (lines(v), v) : v; };
  lines(world.story); world.story.errand.item = content.story.errand.item; world.story.errand.word = content.story.errand.word;
  for (const p of world.data.people) p.gait = wrap(p.gait);
  for (const f of world.data.factions) for (const k of ["grudge", "survey", "sign", "why"]) f[k] = wrap(f[k]);
  const names = new Proxy({}, { getOwnPropertyDescriptor: (_, k) => (typeof k === "string" && !/^the key of the /.test(k) ? { configurable: true, enumerable: true, value: mark(k) } : undefined), get: (_, k) => (typeof k === "string" ? mark(k) : undefined), ownKeys: () => [] });
  world.language = { code: "zz", names };
  return world;
}
const inside = /«[^«»]*»/g, strip = (t) => { let was; do { was = t; t = t.replace(inside, " "); } while (t !== was); return t; };

test("in another language nothing the game tells is left in English", async () => {
  const world = foreign(), own = new Set([...content.data.people.flatMap((p) => p.name.split(" ")), ...content.data.factions.flatMap((f) => [f.name, f.target].join(" ").split(/[^\p{L}]+/u)), ...Object.values(content.recipe.kinds).flatMap((k) => k.name.split(" ")), content.trade.coin.one, content.trade.coin.many, "xx"]);
  const skills = Object.values(content.skills.taught).concat(content.skills.secret, content.skills.own).flatMap((s) => s.name.split(/[^\p{L}]+/u)); for (const w of skills) own.add(w);
  const left = new Map(), check = (what, text) => { for (const w of strip(String(text ?? "")).match(/\p{L}{2,}/gu) ?? []) if (!own.has(w)) left.set(`${what}: ${w}`, String(text).slice(0, 160)); };
  let told = 0;
  await Promise.all([22, 301, 77].map(async (seed) => {
    const { found, step } = await wander(seed, 70, (g) => {
      const v = view(g);
      check("title", v.title); check("notice", v.notice); for (const p of [...v.people, ...v.met]) check("person", p.words);
      for (const x of g.S.story.filter((y) => y.byCode)) { told++; check("telling", x.telling); }
      for (const j of g.S.journal) check("journal", j.text);
      for (const f of v.factions) for (const x of f.past) check("why", x.why);
      return faults(g);
    }, "zz", world);
    assert.deepEqual(found, [], `seed ${seed}, move ${step}`);
  }));
  assert.ok(told > 50); assert.deepEqual([...left].slice(0, 12), []);
});

test("what is sent holds nothing the sentence does not say", async () => {
  assert.deepEqual(message("trip.unknown", { place: "inn", n: 4, where: "north" }).say, ["trip.unknown", { place: "inn" }]);
  // What the server puts as a sentence is never shown as it comes.
  for (const f of ["eye/main.js", "index.html"]) for (const [all] of read(f).matchAll(/.{0,16}(?:trip\??\.words|\(insight|p\.standing|way\.text|\bw\.text|\bl\.why)\)/g)) assert.match(all, /told\(/, `${f}: ${all}`);
});

test("a world's language is checked before it is played", () => {
  assert.deepEqual([languageFaults(undefined), languageFaults({ code: "es" }), languageFaults({ code: "es", names: { inn: "una posada" } })], [[], [], []]);
  for (const bad of [null, {}, { code: "xx" }, { code: ["es"] }, { code: { toString: null } }, { code: "es", names: null }, { code: "es", names: ["inn"] }, { code: "es", names: { inn: 3 } }]) assert.equal(languageFaults(bad).length, 1, JSON.stringify(bad));
});

test("a story keeps its language, and the page is told which", () => {
  const g = new Game(foreign(), 22); assert.equal(region(g).language, "zz"); assert.equal(region(new Game(content, 22)).language, DEFAULT);
  assert.equal(new Game(foreign(), 22, structuredClone(g.toSave())).say.code, "zz");
});

test("what is kept, drawn and weighed goes by its English name whatever it is called", () => {
  const g = new Game(foreign(), 22); assert.deepEqual(g.S.carried, new Game(content, 22).S.carried); assert.deepEqual(view(g).carried, g.S.carried);
});

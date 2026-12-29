// Whose picture is whose: a named animal has its own, and any other beast shares one with its kind. Nothing here paints or calls a model.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Game } from "../src/game.mjs";
import { portrait, sitterOf } from "../src/looks.mjs";
import { Painter } from "../src/painter.mjs";
import { Table } from "../src/table.mjs";
import { makeServer } from "../serve.mjs";
import { content } from "./check.mjs";

const SEED = 10001, STYLE = "Ink.", painter = new Painter("/pictures");
const SALAMANDER = { name: "la salamandra ciega y blanca", kind: "una salamandra ciega y blanca", role: "una salamandra ciega y blanca", beast: { long: 1.4, high: 0.34, thick: 0.14, isLizard: true, colour: "#d9c6bd" }, isRoad: true, wears: [] };
const TURKEY = { name: "Zarzamora", kind: "one-eyed turkey", role: "one-eyed turkey", beast: { long: 0.55, high: 0.62, thick: 0.19, isBird: true, colour: "#3b3a45" }, isTame: true, wears: [] };
const fileOf = (p, folder) => { const s = sitterOf(p, folder); return painter.file(s.folder, s.person.name); };
/** A table with only what painting needs. */
const tableOf = (people, hurt = {}, more = {}) => { const asked = [], t = Object.assign(Object.create(Table.prototype), { id: "s1", isShared: true, world: { painter }, want: (one, folder, isHurt = false) => asked.push([one.name, folder, isHurt]), game: { seed: SEED, person: (n) => people.find((p) => p.name === n), S: { people: Object.fromEntries(people.map((p) => [p.name, { hurt: hurt[p.name] ?? 0 }])) } }, ...more }); return { t, asked }; };

test("all of a kind share one picture, wherever they are met, and a named animal has its own", () => {
  const other = { ...SALAMANDER, name: `${SALAMANDER.name} que no para un momento` };
  assert.equal(fileOf(SALAMANDER, 1), fileOf(other, "2-s9"));
  assert.notEqual(fileOf(SALAMANDER, 1), fileOf({ ...SALAMANDER, kind: "un oso de las cavernas" }, 1));
  assert.notEqual(fileOf(TURKEY, 1), fileOf({ ...TURKEY, name: "Canela" }, 1));
  assert.notEqual(fileOf(TURKEY, 1), fileOf({ ...TURKEY, isTame: false }, 1), "one with a name is not its kind");
  const person = content.data.people[0]; assert.deepEqual(sitterOf(person, 7), { person, folder: 7 });
});

test("a beast is painted as a beast, and a named one with a mark that stays the same", () => {
  for (const p of [SALAMANDER, TURKEY]) { const words = portrait(sitterOf(p, 1).person, 1, STYLE); assert.ok(words.startsWith(STYLE) && words.includes(p.kind) && words.includes(p.beast.colour)); assert.doesNotMatch(words, /adult|Wearing|undefined/); assert.equal(words, portrait(sitterOf(p, 1).person, 1, STYLE)); }
  const marks = new Set(["Canela", "Nuez", "Dedal", "Frijol", "Galleta", "Pimienta"].map((name) => portrait({ ...TURKEY, name }, 1, STYLE))); assert.ok(marks.size > 1, "all of them look the same");
  assert.match(portrait(content.data.people[0], 1, STYLE), /Portrait of an adult/);
});

test("a hurt beast keeps its picture, and a hurt person is painted again", () => {
  const person = content.data.people[0], { t, asked } = tableOf([SALAMANDER, TURKEY, person], { [SALAMANDER.name]: 1, [TURKEY.name]: 2, [person.name]: 1 }); t.paint([SALAMANDER.name, TURKEY.name, person.name, "nobody"]);
  assert.deepEqual(asked, [[SALAMANDER.kind, "kinds", false], ["Zarzamora the one-eyed turkey", SEED, false], [person.name, SEED, false], [person.name, SEED, true]]);
  assert.equal(t.face(SALAMANDER.name, false), painter.file("kinds", SALAMANDER.kind));
});

test("an animal in town has its picture painted and served once the player has met it", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "walkable-faces-")), port = 26_000 + (process.pid % 9_000), wanted = [], file = (seed, name) => join(folder, `${seed}-${name}.jpg`), g = new Game(content, SEED), [animal] = g.S.tame;
  g.arrive({ at: g.ground.settle(g.S.people[animal.name].post.node.at) }, 0); Object.assign(g.S, { coming: null, sent: null, pending: [], foe: null }); writeFileSync(join(folder, "game.json"), JSON.stringify(g.toSave()));
  const server = await makeServer({ folder, port, seed: SEED, hasTowns: false, painter: { want: (p, seed) => wanted.push([p.name, seed]), file }, ask: async () => ({ answer: { needs: [], can: "yes", why: "", telling: "It looks at you.", gist: "It looked.", changes: [] } }) });
  await new Promise((done) => server.listen(port, "127.0.0.1", done)); t.after(() => { server.close(); rmSync(folder, { recursive: true, force: true }); });
  const at = `http://127.0.0.1:${port}`, post = (path, body) => fetch(at + path, { method: "POST", headers: { origin: `http://localhost:${port}`, "content-type": "application/json" }, body: JSON.stringify(body) }), url = `/portrait/${g.numberOf(animal.name)}`;
  assert.equal((await fetch(at + url)).status, 404); assert.equal(wanted.length, 0, "painted before it was met");
  assert.equal((await post("/turn", { words: "I say hello to the animal" })).status, 200);
  const seen = (await (await fetch(`${at}/eye-state`)).json()).folk.find((p) => p.isBeast); assert.deepEqual([seen.portrait, seen.isMet], [url, true]);
  const own = `${animal.name} the ${animal.kind}`; assert.ok(wanted.some(([name, seed]) => name === own && seed === SEED));
  // One that was met before there were any is asked for when it is looked at.
  wanted.length = 0; assert.equal((await fetch(at + url)).status, 404); assert.deepEqual(wanted, [[own, SEED]]);
  writeFileSync(file(SEED, own), "x"); assert.equal((await fetch(at + url)).status, 200);
});

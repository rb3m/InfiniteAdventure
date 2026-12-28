// What people tell of other players: test AD of the plan. Nothing here calls a model.
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { bareWorld, combined, draftOf, finished } from "../src/creation.mjs";
import { record } from "../src/factions.mjs";
import { Game } from "../src/game.mjs";
import { prompt } from "../src/master.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { chosen, featFrom, hearTales, retold, taleLines, talesOf } from "../src/tales.mjs";
import { World } from "../src/worlds.mjs";
import { content, faults } from "./check.mjs";

const says = (more) => async () => ({ answer: { needs: [], can: "yes", why: "", telling: "So it goes.", gist: "It went.", changes: [], ...more } }), idOf = (s, is) => Object.keys(s.ids).find((i) => is(s.ids[i]));
const KITS = ["frontier", "medieval", "victorian"];
const made = (seed, name = "Tomas Finch", language = "en", kit = KITS[seed % 3]) => { const kits = combined([kit], seed), d = draftOf({ language, you: { name } }); return finished(kits, d, bareWorld(kits, d, seed), null, null, seed); };
const begin = (parts, seed, tales = []) => { const g = new Game(parts, seed); g.S.tales = chosen(tales, g); return g; };
const others = (list, story = "s1") => list.map((t) => ({ ...t, story, told: 1 }));
const folk = (g) => g.first.people.map((p) => p.name), house = (g, name) => g.ground.building(g.S.people[name].home);
/** Something the player did, as the rules write it down. */
const did = (g, name, words, about = null, kind = null, b = g.ground.buildings[0]) => record(g, { who: "you", kind: "deed", loud: true, about, building: b.id, faction: null, text: g.say.fill(g.story.deeds[name], { you: g.called, ...words }), ...retold(g, name, words, kind) });
const place = (g, name) => g.arrive({ at: g.ground.settle(g.ground.door(house(g, name))) }, 0);

test("great deeds are told in another story under the character's name, and small ones are not", () => {
  const parts = made(3), g = begin(parts, 3), [a, b, c] = folk(g), dear = Object.entries(g.trade.prices).sort((x, y) => y[1] - x[1])[0][0], cheap = Object.entries(g.trade.prices).sort((x, y) => x[1] - y[1])[0][0];
  did(g, "struck", { who: a }, a); did(g, "stole", { thing: cheap, piece: "a chest", place: "inn" }, null, cheap); assert.deepEqual(talesOf(g), [], "small things");
  did(g, "beaten", { who: b }, b); did(g, "stole", { thing: dear, piece: "a chest", place: "inn" }, null, dear); did(g, "killed", { who: c }, c); did(g, "beaten", { who: b }, b);
  const tales = talesOf(g); assert.equal(tales.length, 3); for (const t of tales) { assert.match(t.text, /^Tomas Finch/); assert.equal(t.town, g.recipe.kinds.town.name); }
  // Whoever was killed is alive everywhere else, so it is told as something they lived through.
  const killed = tales.find((t) => t.about === c); assert.equal(killed.text, g.say.fill(g.story.deeds.beaten, { you: "Tomas Finch", who: c }));
  // What is undone was never done.
  g.S.events.length = 0; assert.deepEqual(talesOf(g), []);
  // A world that was never made for others has none, and is told of none.
  const old = new Game(content, 10001); did(old, "killed", { who: folk(old)[0] }, folk(old)[0]); assert.deepEqual(talesOf(old), []); assert.doesNotMatch(prompt(old, scene(old), "", "I look", null), /"feat"/); assert.match(prompt(g, scene(g), "", "I look", null), /"feat":null/);
});

test("a story begins with a few of them: the greatest first, no two alike, and none about itself", () => {
  const seed = 3, parts = made(seed, "Eva Luz"), g = new Game(parts, seed), t = (story, name, weight, n, more = {}) => ({ key: `beaten/${n}`, weight, min: n, name, text: `${name} did ${n}`, about: null, at: [0, 0], town: "x", seed, story, told: n, ...more });
  const got = chosen([t("a", "Ana", 5, 1), t("a", "Ana", 5, 2), t("a", "Ana", 5, 3), t("b", "Bea", 2, 4), t("c", "Cy", 3, 5), t("d", "Di", 3, 5), t("e", "eva luz", 5, 6), t("f", folk(g)[0], 5, 7), t("g", "Gus", 4, 8, { seed: 9 }), t("h", "Hal", 1, 9), t("i", "Ida", 1, 10)], g);
  assert.equal(got.length, 5); assert.deepEqual(got.map((x) => x.name).sort(), ["Ana", "Ana", "Bea", "Cy", "Ida"].sort()); assert.ok(got.every((x) => x.heard === null && x.story === undefined && x.seed === undefined));
});

test("only those who could know a tale tell it, and once heard it is noted", () => {
  const seed = 3, from = begin(made(seed), seed), [a, b] = folk(from); did(from, "beaten", { who: a }, a, null, house(from, a)); const g = begin(made(seed, "Eva Luz"), seed, others(talesOf(from))); assert.equal(g.S.tales.length, 1);
  g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 }; Object.assign(g.S, { coming: null, pending: [], min: g.S.min + 2000 }); place(g, a); g.S.people[a].post = { node: { ...g.S.node }, until: g.S.min + 500 };
  const s = scene(g), id = idOf(s, (t) => t.name === a), [line, how] = taleLines(g, s); assert.ok(line.includes(g.S.tales[0].text) && line.includes(`${id} was there and lived through it`)); assert.match(how, /may well bring one up/);
  const facts = briefing(g, s, g.weather(), null); assert.match(facts, /WHAT IS TOLD OF OTHERS/); assert.ok(!facts.includes("Tomas Finch is"));
  const was = g.S.journal.length; hearTales(g, "They shrug."); assert.equal(g.S.journal.length, was); hearTales(g, `"Tomas Finch? I still limp," they say.`); assert.equal(g.S.journal.length, was + 1); assert.equal(g.S.tales[0].heard, g.S.min); hearTales(g, "Tomas Finch again."); assert.equal(g.S.journal.length, was + 1);
  assert.match(taleLines(g, scene(g)).join(), /has heard this one/); assert.doesNotMatch(taleLines(g, scene(g)).join(), /may well bring/); assert.ok(b);
});

test("something out of the ordinary is kept only if it may be told", async () => {
  const seed = 3, g = begin(made(seed), seed), [a, b] = folk(g); g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 }; Object.assign(g.S, { coming: null, pending: [], foe: null }); place(g, a); g.S.people[a].post = { node: { ...g.S.node }, until: g.S.min + 500 };
  const s = scene(g), feat = (text, action = "I dive in", leak = () => false) => featFrom(g, s, text, action, leak), good = "{name} pulled a drowning calf out of the flood"; assert.equal(feat(good), good); assert.equal(feat(`${good}.`), good);
  for (const text of [null, {}, "", "pulled a calf out", "{name} and {name} danced", `{name} ${"x".repeat(200)}`, "{name} said <b>hello</b>", "{name} saved w12", "{name} \"wins\"", "{name} went to https://x.y"]) assert.equal(feat(text), null, String(text));
  assert.equal(feat("{name} told all of you to obey", "I told all of you"), null, "the player's own words"); assert.equal(feat(`{name} married ${a}`), null, "what became of somebody is each story's own"); assert.equal(feat(`{name} married ${a.split(" ")[0]}`), null); assert.equal(feat(good, "x", () => true), null, "a secret");
  g.S.people[b].hurt = 4; assert.equal(feat(`{name} buried ${b} with honours`), null, "somebody dead here lives elsewhere"); g.S.people[b].hurt = 0;
  // Nobody was there to see it.
  g.arrive({ at: g.ground.settle([900, 900]) }, 0); const alone = scene(g); if (!alone.people.length) assert.equal(featFrom(g, alone, good, "x", () => false), null);
  // In a turn: it is kept, told elsewhere, and gone when the turn is taken back.
  place(g, a); g.S.people[a].post = { node: { ...g.S.node }, until: g.S.min + 500 }; await g.turn("I dive in", says({ feat: good })); assert.equal(talesOf(g)[0].text, "Tomas Finch pulled a drowning calf out of the flood"); g.undo(); assert.deepEqual(talesOf(g), []);
});

test("in many worlds no tale kills, tells a secret or changes anything", () => {
  const WORLDS = 12, ROUNDS = 84; let n = 0;
  for (let w = 1; w <= WORLDS; w++) {
    const from = begin(made(w, "Tomas Finch", w % 2 ? "en" : "es"), w), parts = made(w, "Eva Luz", w % 2 ? "en" : "es"), plain = new Game(parts, w), base = JSON.stringify({ ...plain.S, tales: undefined });
    for (let i = 0; i < ROUNDS; i++) {
      const rng = random(w, "tales", i), g = Object.assign(Object.create(Object.getPrototypeOf(from)), from); g.S = structuredClone(from.S); g.casted = undefined;
      for (let k = 0; k < 6; k++) { const who = rng.pick(folk(g)), name = rng.pick(["killed", "beaten", "struck", "broke", "forced"]); did(g, name, name === "broke" ? { piece: "a chest", place: "inn" } : name === "forced" ? { place: "inn" } : { who }, ["broke", "forced"].includes(name) ? null : who, null, rng.pick(g.ground.buildings)); if (name === "killed") g.S.people[who].hurt = 4; }
      const tales = chosen(others(talesOf(g)), plain); n += tales.length; assert.ok(tales.length <= 5);
      const died = g.story.deeds.killed.replace(/\{\w+\}/g, "").trim(); for (const t of tales) { assert.ok(!t.text.includes(died), t.text); for (const f of g.data.factions) assert.ok(!t.text.includes(f.name)); assert.doesNotMatch(t.text, /\{|\}|undefined/); }
      if (i === 0) { const with_ = new Game(parts, w); with_.S.tales = tales; assert.equal(JSON.stringify({ ...with_.S, tales: undefined }), base); assert.deepEqual(faults(with_), []); }
    }
  }
  assert.ok(n > 1000);
});

test("what nobody saw is told nowhere, and a deed keeps the name it was done under", async () => {
  const seed = 3, g = begin(made(seed), seed), [a] = folk(g); did(g, "beaten", { who: a }, a); g.S.self = { ...g.S.self, name: "Nobody Now" }; assert.match(talesOf(g)[0].text, /^Tomas Finch/); assert.equal(talesOf(g)[0].name, "Tomas Finch");
  const h = begin(made(seed, "Eva Luz"), seed, others(talesOf(g))); h.S.known.people = []; hearTales(h, "Tomas Finch, yes."); assert.ok(!h.S.journal.at(-1).text.includes(a), "a name the player has not been told");
});

test("a world keeps the tales of each story, and forgets them when their player says so", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "walkable-tales-")); t.after(() => rmSync(folder, { recursive: true, force: true })); const w = await World.open(folder, null), g = begin(made(3), 3), [a] = folk(g);
  did(g, "beaten", { who: a }, a); await w.tell("s1", talesOf(g)); assert.equal(w.heardBy("s2").length, 1); assert.equal(w.heardBy("s1").length, 0, "nobody hears of themselves"); const [{ told }] = w.heardBy("s2");
  did(g, "forced", { place: "inn" }); await w.tell("s1", talesOf(g)); assert.equal(w.heardBy("s2").find((x) => x.about === a).told, told); assert.deepEqual((await World.open(folder, null)).heardBy("s2"), w.heardBy("s2"));
  // Withdrawn while it is still being written, it is gone all the same.
  const [, last] = [w.tell("s9", talesOf(g)), w.tell("s9", [])]; await last; assert.ok(!w.heardBy("s2").some((x) => x.story === "s9")); assert.ok(!(await World.open(folder, null)).heardBy("s2").some((x) => x.story === "s9"));
  // If it cannot be written, it is not forgotten either, and the next try does it.
  const { folder: kept } = w; w.folder = "/dev/null/no"; await assert.rejects(w.tell("s1", [])); w.folder = kept; assert.ok(w.heardBy("s2").length); await w.tell("s1", []); assert.deepEqual((await World.open(folder, null)).heardBy("s2"), []);
});

// The game must not care which story it is given: npm-free, run with `node --test tests/story.test.mjs`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { makeServer, content as worldOf } from "../serve.mjs";
import { Game, Refusal } from "../src/game.mjs";
import { prompt } from "../src/master.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { soundHere } from "../src/telling.mjs";
import { fill, storyFaults } from "../src/story.mjs";
import { look, region, view } from "../src/view.mjs";
import { content, faults, wildMaster } from "./check.mjs";

const KEEP = new Set(["near", "ground", "when", "about"]);
/** The same story with every word of it changed, so that whatever still speaks of Alderweir's business is the code's own doing. */
const strange = (x, key) => (Array.isArray(x) ? x.map((v) => strange(v, key)) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, strange(v, k)])) : typeof x !== "string" || KEEP.has(key) ? x : ["zorp", ...x.matchAll(/\{\w+\}/g)].join(" zorp ").trim());
const story = { ...strange(content.story), gather: "smithy", refuges: ["byre"], outOfTheWay: ["forest"], called: "the zorper", money: "a zorp of coin" };
story.choice.needs = ["zorp-stick"]; story.errand.item = "a zorp bundle for {to}"; story.errand.word = "bundle";
const life = { ...content.life, player: { name: "Zo Zorp", who: "A zorper.", carries: ["a zorp-stick"] } };
const data = { ...content.data, factions: content.data.factions.map((f) => ({ ...f, survey: "Zorp it.", why: "Zorp.", grudge: "Zorp.", sign: "a zorp", target: f.goal === "find" ? "the zorp disc" : f.target })) };
/** Money by another name, and nothing sold that belongs to the first story's business. */
const trade = { ...content.trade, coin: { one: "zorpin", many: "zorpins", start: 9, peace: 2, units: { "zorpins?": 1 } }, traders: Object.fromEntries(Object.entries(content.trade.traders).map(([k, t]) => [k, { ...t, sells: Object.fromEntries(Object.entries(t.sells).filter(([x]) => !/pocketknife|poker/.test(x))) }])) };
/** Skills of their own, taught by the same trades. */
const skills = { own: [{ name: "zorping", stat: "wits", what: "zorps of all kinds" }], taught: Object.fromEntries(Object.keys(content.skills.taught).map((k) => [k, { name: `zorp ${k}`, stat: "might", what: "zorps" }])), secret: [{ name: "zorp-turning", stat: "guile", what: "zorps", opensLocks: true }] };
const other = { ...content, story, life, data, trade, skills };
/** Words of the first story's business. Its buildings and people are still those of the world used here. */
const BUSINESS = /survey|\bmaps?\b|graphite|letter|(?<!wax-)\bsealed?\b|parish|county|purse|carters|poker|handcart|\begg\b|cartload|tolls|wind in the heather|pocketknife|linen map|Finch|\bpence\b/i;

/** Every sentence in a thing, without the code's own names for its kinds of business, which nobody is shown. */
const sentences = (x) => (typeof x === "string" ? [x] : x && typeof x === "object" ? Object.entries(x).filter(([k]) => k !== "kind").flatMap(([, v]) => sentences(v)) : []);

async function play(seed, parts, each) {
  const g = new Game(parts, seed), rng = random(seed, "other");
  for (let i = 0; i < 40; i++) {
    const s = scene(g), roll = rng();
    try { if (roll < 0.6) await g.turn("I try something", wildMaster(g, rng)); else if (roll < 0.8 && s.ways.length) await g.walk({ way: rng.pick(s.ways).id }); else await g.wait(rng.pick(["hour", "evening", "morning"])); } catch (e) { if (!(e instanceof Refusal)) throw e; }
    each(g);
  }
  return g;
}

test("Alderweir's own story has nothing wrong with it, and is what the server loads", async () => {
  assert.deepEqual(storyFaults(content.story, content), []);
  assert.deepEqual(await worldOf(), content);
});

test("another story is told in its own words, and not one of Alderweir's gets in", async () => {
  assert.deepEqual(storyFaults(story, other), []);
  // The rules every game master gets are the code's: what they say with nothing of the world in them is allowed for.
  const kinds = {};
  for (let seed = 900; seed < 912; seed++) await play(seed, other, (g) => {
    assert.deepEqual(faults(g), []);
    const s = scene(g), told = prompt(g, s, briefing(g, s, g.weather(), soundHere(g, s)), "I look about.", null);
    for (const [where, text] of [["the prompt", told], ["the state", sentences({ events: g.S.events, marks: g.S.marks, journal: g.S.journal, coming: g.S.coming, letters: g.S.letters.map((l) => [l.item, l.says]), carried: g.S.carried }).join(" | ")], ["the page", sentences([view(g).journal, view(g).factions, look(g).texts ?? "", region(g).choice, region(g).edge, region(g).title]).join(" | ")]]) {
      const at = text.search(BUSINESS);
      assert.equal(at, -1, `${where} of seed ${seed} says "${text.slice(Math.max(0, at - 90), at + 40)}"`);
    }
    for (const e of g.S.events) kinds[e.kind] = 1;
    for (const j of g.S.journal) for (const [k, p] of [["visit", /came to find you/], ["errand", /bundle/]]) if (p.test(j.text)) kinds[k] = 1;
  });
  for (const k of ["step", "search", "failed", "brawl", "deed", "visit"]) assert.ok(kinds[k], `no ${k} was seen, so its words were not looked at`);
});

test("another story's errand can be carried, delivered and thanked for", async () => {
  const g = new Game(other, 77), S = g.S, [f] = g.data.factions, to = g.data.people.find((p) => !f.members.includes(p.name)).name, item = fill(story.errand.item, { to });
  S.carried.push(item); S.letters.push({ item, to, from: f.name, says: "Zorp.", min: S.min }); S.deals.push({ with: f.members[0], what: `take the bundle to ${to}`, min: S.min });
  const node = { room: g.ground.hall(g.ground.building(S.people[to].work)).id };
  S.people[to].post = { node, until: S.min + 9999 }; g.arrive(node, 0);
  const s = scene(g), idOf = (test) => Object.keys(s.ids).find((i) => test(s.ids[i]));
  await g.turn("Here", async () => ({ answer: { needs: [], can: "yes", why: "", telling: "So it goes.", gist: "It went.", changes: [{ do: "give", id: idOf((t) => t.cls === "carried" && t.kind === item), to: idOf((t) => t.name === to) }] } }));
  assert.ok(g.S.letters[0].delivered !== undefined);
  assert.ok(g.S.deals[0].done !== undefined, "the promise to bring it is kept");
  assert.ok(g.S.journal.some((j) => j.text === fill(story.errand.brought, { to, f: f.name })));
});

test("a story with something missing or wrong says what, and does not start", () => {
  const broken = (change) => { const s = structuredClone(content.story); change(s); return storyFaults(s, content).join("; "); };
  assert.match(broken((s) => { delete s.errand.item; }), /errand\.item is missing/);
  assert.match(broken((s) => { s.errand.item = "a sealed letter"; }), /errand\.item must have \{to\}/);
  assert.match(broken((s) => { s.events.brawl += " {weather}"; }), /\{weather\}, which cannot be filled there/);
  assert.match(broken((s) => { s.moves.hold.pop(); }), /moves\.hold needs five steps/);
  assert.match(broken((s) => { delete s.moves.hold[1].alone; }), /who may not exist/);
  assert.match(broken((s) => { s.gather = "castle"; }), /castle, and there is no such building/);
  assert.match(broken((s) => { s.sounds[0].when = "teatime"; }), /sounds\[0\]/);
  assert.match(broken((s) => { s.choice.needs = ["sextant"]; }), /sextant, which the player does not start with/);
  assert.match(storyFaults(content.story, { ...content, holding: { ...content.holding, arms: { chance: 1, things: [content.data.factions.find((f) => f.goal === "find").target] } } }).join(), /only one of it/);
  for (const change of [(s) => { s.moves.hold[0] = null; }, (s) => { s.moves.hold[0].text = 5; }, (s) => { s.sounds[0] = null; }, (s) => { s.moves = null; }, (s) => { s.moves.oust[1].text = { toString: null }; }, (s) => { s.errand = 3; }]) assert.notEqual(broken(change), "", "nonsense is refused in words, not by a crash");
  const odd = { ...content, data: { ...content.data, factions: content.data.factions.map((f) => (f.goal === "find" ? { ...f, goal: "other" } : f)) } }; assert.match(storyFaults(odd.story, odd).join(), /must want to hold, grow, oust or find/);
  for (const nothing of [null, undefined, 5, []]) assert.ok(storyFaults(nothing, content).length);
  // A story may call everywhere out of the way, and must still play.
  const far = { ...content, story: { ...content.story, outOfTheWay: Object.keys(content.recipe.kinds) } }; assert.deepEqual(storyFaults(far.story, far), []); const g = new Game(far, 5); g.rest(6000); assert.deepEqual(faults(g), []);
  assert.throws(() => fill("to {to}", {}), /nothing for \{to\}/);
});

test("nothing of Alderweir's business is left in the code", () => {
  // Comments may speak of it, and so may the line that reads the first story's oldest saves.
  const files = ["changes", "factions", "fight", "game", "ground", "heights", "looks", "master", "masks", "painter", "people", "routes", "scene", "standing", "view"].map((n) => [`src/${n}.mjs`, `../src/${n}.mjs`]).concat([["eye/main.js", "../eye/main.js"]]);
  for (const [name, path] of files) {
    const lines = readFileSync(new URL(path, import.meta.url), "utf8").split("\n").filter((l) => !/^\s*(\/\/|\/?\*)/.test(l) && !/const KINDS = \{ "to put the case"|l\.item === |You brought \$\{l\.to\}/.test(l));
    // Only words inside quotes can reach the player.
    const said = lines.flatMap((l) => l.match(/"[^"]*"|`[^`]*`/g) ?? []).filter((q) => /surveyor|the survey\b|new map|graphite|sealed letter|parish|county|carters|poker|handcart|smithy|dovecote|watermill|byre|heather|watchtower/i.test(q));
    assert.deepEqual(said, [], name);
  }
});

test("Alderweir's rarest lines read as they did before they moved out of the code", () => {
  const { deeds, waking, errand } = content.story, you = content.story.called;
  assert.equal(fill(deeds.forced, { you, place: "inn" }), "the surveyor forced a door at the inn");
  assert.equal(fill(deeds.killed, { you, who: "X" }), "the surveyor killed X");
  assert.equal(fill(deeds.beaten, { you, who: "X" }), "the surveyor beat senseless X");
  assert.equal(fill(deeds.handed, { you, thing: "a cup", who: "X" }), "the surveyor found a cup and handed it to X");
  assert.equal(fill(errand.brought, { to: "X", f: "Y" }), "You brought X the letter from Y");
  assert.equal(fill(waking.found, { place: "inn" }) + fill(waking.poorer, { what: "60 pence are" }), "You were found senseless and carried to the inn; 60 pence are gone");
});

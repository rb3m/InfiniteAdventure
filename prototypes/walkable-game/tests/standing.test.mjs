// node --test tests/standing.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import test from "node:test";
import { Game } from "../src/game.mjs";
import { sway } from "../src/changes.mjs";
import { chainOf, factionsView, hearQuarrels, inBrief, insight, placeFaults, shift } from "../src/standing.mjs";
import { storyFaults } from "../src/story.mjs";
import { look } from "../src/view.mjs";
import { content } from "./check.mjs";

const first = new Game(content, 22);
/** A fresh game each time, with these Wits. */
const withWits = (wits, data = content.data) => { const g = new Game({ ...content, data }, 22, structuredClone(first.toSave())); g.S.stats = { might: 5, wits, charm: 5, guile: 5 }; return g; };
const VESTRY = "the Weirford Vestry", KIN = "the Heath & Turf Kin", of = (g, name) => factionsView(g).find((f) => f.name === name);

test("the clever read a faction exactly, others roughly, and the dull hardly at all", () => {
  const at = (wits, feel) => { const g = withWits(wits); g.learnFaction(VESTRY); g.S.factions[VESTRY].feel = feel; return of(g, VESTRY); };
  assert.deepEqual([at(7, 1).feeling, at(7, 1).step], ["Friendly", 1]);
  assert.deepEqual([at(5, 1).feeling, at(5, 1).step], ["They seem to like you", null]);
  assert.equal(at(5, 1).feeling, at(5, 3).feeling, "how much is not given away");
  assert.equal(at(2, 1).feeling, at(2, -1).feeling);
  assert.notEqual(at(2, 3).feeling, at(2, -3).feeling, "love and hate show to anybody");
  assert.equal(insight(withWits(7)), null); assert.match(String(insight(withWits(5))), /rough idea/); assert.match(String(insight(withWits(2))), /notice little/);
});

test("somebody who has been warned knows it, whatever their Wits", () => {
  const g = withWits(1); g.learnFaction(VESTRY); g.S.factions[VESTRY].feel = -2; g.S.factions[VESTRY].came.warning = g.S.min;
  assert.equal(of(g, VESTRY).feeling, "They have warned you");
});

test("a quarrel is worked out by the clever, and known to anybody who was told", () => {
  const dull = withWits(5), bright = withWits(6);
  for (const g of [dull, bright]) { g.S.known.quarrels = []; g.learnFaction(VESTRY); }
  assert.equal(of(bright, VESTRY).quarrel.with, KIN);
  assert.deepEqual([of(dull, VESTRY).quarrel, of(dull, VESTRY).cost], [null, null]);
  hearQuarrels(dull, "Tamsin talks of the Weirford Vestry all morning."); assert.equal(of(dull, VESTRY).quarrel, null);
  hearQuarrels(dull, "I saw the Weirford Vestry and the Heath & Turf Kin at market."); assert.equal(of(dull, VESTRY).quarrel, null, "named together is not explained");
  hearQuarrels(dull, "The Weirford Vestry cannot abide the Heath & Turf Kin, with their peat against the churchyard.");
  assert.equal(of(dull, VESTRY).quarrel.with, KIN); assert.match(of(dull, VESTRY).cost, /Heath & Turf Kin/);
});

test("big deeds reach the rival too, small ones do not, and the page says which", () => {
  const g = withWits(8); for (const f of g.data.factions) { g.learnFaction(f.name); g.S.factions[f.name].feel = 0; }
  sway(g, VESTRY, 1, "You brought X the letter from the Weirford Vestry"); assert.equal(g.S.factions[KIN].feel, 0);
  sway(g, VESTRY, 2, "You drew the new map as the Weirford Vestry wanted"); assert.equal(g.S.factions[KIN].feel, -1);
  assert.deepEqual(of(g, VESTRY).past.map((x) => x.why), ["You drew the new map as the Weirford Vestry wanted", "You brought X the letter from the Weirford Vestry"]);
  assert.deepEqual(of(g, KIN).past.map((x) => x.isGood), [false]);
  g.S.stats.wits = 5; assert.equal(of(g, VESTRY).past.length, 1, "only the big one was noticed");
  g.S.stats.wits = 2; assert.equal(of(g, VESTRY).past.length, 0);
  for (let n = 0; n < 20; n++) shift(g, VESTRY, n % 2 ? 1 : -1, "x"); assert.equal(g.S.factions[VESTRY].swayed.length, 6, "the save does not grow for ever");
});

test("nobody is given away by the page: not a member, not a name, not a false friend", () => {
  const g = withWits(9), member = g.faction(VESTRY).members[0]; g.S.known.members = []; g.S.known.people = []; g.learnFaction(VESTRY); g.S.factions[VESTRY].feel = 0;
  sway(g, VESTRY, -2, `You struck ${member}`, member);
  assert.ok(!JSON.stringify(factionsView(g)).includes(member));
  g.S.known.members.push(member); assert.ok(!JSON.stringify(factionsView(g)).includes(member), "one of theirs, but the name is not known");
  g.S.known.people.push(member); assert.match(of(g, VESTRY).past[0].why, new RegExp(member));
  g.S.known.members = []; assert.deepEqual(of(g, VESTRY).past, [], "not even that somebody was one of theirs");
  for (let seed = 1; seed < 40; seed++) {
    const [liar, mask] = Object.entries(g.S.masks).find(([, m]) => m.heart) ?? []; if (!liar) break;
    const all = (heart) => { g.S.masks[liar].heart = heart; g.S.known.members.push(liar); g.S.known.people.push(liar); return JSON.stringify([factionsView(g), look(g).factions]); };
    assert.equal(all(mask.heart), all(g.data.factions.find((f) => f.name !== mask.heart).name)); break;
  }
});

test("an older save learns its quarrels from what was already told", () => {
  const saved = structuredClone(first.toSave()); delete saved.S.known.quarrels; saved.S.story.push({ n: 1, min: 0, action: null, telling: "The Weirford Vestry and the Heath & Turf Kin are not speaking, over the peat by the churchyard.", can: "yes", gist: "", place: "", people: [] });
  assert.ok(new Game(content, 22, saved).S.known.quarrels.includes(VESTRY));
});

// Five towns, each with two factions of its own, and three with longer arms.
const TOWNS = ["Ash", "Birch", "Cedar", "Dogwood", "Elm"], places = { Ash: "Northshire", Birch: "Northshire", Cedar: "Northshire", Dogwood: "Southshire", Elm: "Southshire", Northshire: "Realm", Southshire: "Realm", Realm: "Galaxy" };
const make = (name, where, enemy) => ({ name, where, enemy, goal: "hold", members: [], target: "x", why: "w", grudge: `${enemy} did it.`, survey: "s", sign: "s" });
const factions = [...TOWNS.flatMap((t) => [make(`${t} One`, t, `${t} Two`), make(`${t} Two`, t, `${t} One`)]), make("Shire League", "Northshire", "Crown"), make("Crown", "Realm", "Shire League"), make("Star Fleet", "Galaxy", "Crown"), { ...make("Old Night", undefined, "Crown"), where: undefined }];
const world = (here) => ({ data: { factions, places, here }, story: content.story, person: () => null, named: (kind) => kind, S: { stats: { might: 5, wits: 8, charm: 5, guile: 5 }, wounds: 0, survey: {}, letters: [], deals: [], carried: [], masks: {}, factions: Object.fromEntries(factions.map((f) => [f.name, { feel: 0, came: {} }])), known: { factions: factions.map((f) => f.name), wishes: [], members: [], hearts: [], people: [], quarrels: [] } } });

test("in one town of five, its own factions come first, then the wide ones, and the rest are elsewhere", () => {
  for (const town of TOWNS) {
    const g = world(town), all = factionsView(g), here = all.filter((f) => f.isHere).map((f) => f.name), isNorth = places[town] === "Northshire";
    assert.deepEqual(here, [`${town} One`, `${town} Two`, ...(isNorth ? ["Shire League"] : []), "Crown", "Star Fleet", "Old Night"]);
    assert.equal(all.length, factions.length, "none is lost");
    assert.deepEqual(all.filter((f) => f.isWide).map((f) => f.name), here.slice(2));
    const away = all.filter((f) => !f.isHere).map((f) => f.place); assert.deepEqual(away, [...away].sort(), "kept together by place");
  }
  assert.deepEqual(factionsView(world("Northshire")).filter((f) => f.isHere).map((f) => f.name), ["Shire League", "Crown", "Star Fleet", "Old Night"], "on the road between towns");
});

test("seeing two sides come to blows explains that they quarrel, and a story without the line about cost still plays", () => {
  const g = withWits(3); g.S.known.quarrels = []; g.hear({ heard: null, kind: "brawl", faction: VESTRY, text: "They fought." }, "seen");
  assert.ok(g.S.known.quarrels.includes(VESTRY));
  const story = structuredClone(content.story); delete story.choice.page.cost; assert.deepEqual(storyFaults(story, content), []);
  g.learnFaction(VESTRY); g.story = story; assert.equal(of(g, VESTRY).cost, null);
});

test("business with a faction elsewhere is still known", () => {
  const g = world("Ash"); g.S.letters.push({ item: "a note", from: "Elm One", to: "X" }); g.S.carried.push("a note");
  assert.deepEqual(factionsView(g).find((f) => f.name === "Elm One").business.map(String), ["You carry a note"]); assert.match(String(inBrief(g, "Elm One")), /Undecided/);
});

test("a world may leave its places out, and is told when they make no sense", () => {
  assert.deepEqual(placeFaults(content.data), []); assert.deepEqual(placeFaults({ factions, places, here: "Ash" }), []); assert.deepEqual(placeFaults({ factions: [{ name: "a" }] }), []); assert.deepEqual(placeFaults(), []);
  assert.match(placeFaults({ factions, places, here: "Oak" }).join(), /here must/); assert.match(placeFaults({ factions, places }).join(), /here must/);
  assert.match(placeFaults({ factions: [make("a", "Oak", "b")], places, here: "Ash" }).join(), /no such place/);
  assert.match(placeFaults({ places: { a: "b", b: "a" }, here: "a" }).join(), /lies in itself/); assert.deepEqual(chainOf({ a: "b", b: "a" }, "a"), ["a", "b"]);
  assert.match(placeFaults({ places: [] }).join(), /which place/);
});

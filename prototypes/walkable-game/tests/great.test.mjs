// Great events: node --test tests/great.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import { test } from "node:test";
import { castsOf } from "../src/casts.mjs";
import { bareWorld, Creation, draftOf, finished, worldPrompt } from "../src/creation.mjs";
import { worldFaults } from "../serve.mjs";
import { Game } from "../src/game.mjs";
import { dearNow, GREAT, greatAsk, greatDeed, greatLines, harmDone, kindIn, levelAt, plainGreat, surpriseOf } from "../src/great.mjs";
import { far } from "../src/ground.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { haggled } from "../src/trade.mjs";
import { look } from "../src/view.mjs";
import { faults } from "./check.mjs";

/** A world where something goes on, as it would be saved. `kind` is one of them, or null for none. */
function world(kind, { kit = "medieval", seed = 4, language = "en", violence = 5, bare = false } = {}) {
  const made = { kit, mix: {}, also: [], relief: "none" }, d = draftOf({ begins: "town", language, you: { name: "Ana Paz" }, dials: { violence } }), parts = finished(made, d, bareWorld(made, d, seed), null, null, seed);
  if (kind) { parts.story.great = plainGreat(kind, parts.recipe.region.beyond[0], language); if (bare) delete parts.story.great.kind; } return JSON.parse(JSON.stringify(parts));
}
const begun = (kind, more = {}) => { const g = new Game(world(kind, more), more.seed ?? 4); g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 }; return alone(g); };
const alone = (g) => { Object.assign(g.S, { coming: null, sent: null, pending: [], foe: null }); g.asides = []; return g; };
const inn = (g) => ({ room: g.ground.hall(g.ground.ofKind(g.story.gather)[0]).id });
/** Lets days go by where the player stands, with nobody coming to see them. */
function days(g, n, each = () => {}, long = 1440) { for (let k = 0; k < n; k++) { alone(g); g.arrive(g.S.node, long); each(g, k); } return alone(g); }
/** Puts the middle of it where the player is. */
const here = (g) => { g.S.great.at = [...g.spot()]; g.S.great.wait = 9; return g; };

for (const [n, kinds] of [GREAT.slice(0, 4), GREAT.slice(4, 8), GREAT.slice(8)].entries()) test(`each kind comes, is felt, and is over in its time (${n + 1})`, () => {
  for (const [i, kind] of kinds.entries()) for (const [language, violence] of [["en", 9], ["es", 3]]) {
    const g = begun(kind, { language, violence, kit: ["medieval", "frontier", "victorian", "mesoamerica"][i % 4], seed: 5 + i }), seen = new Set(); g.arrive(inn(g), 0); const bad = [];
    days(g, 36, (x, k) => { seen.add(levelAt(x, x.spot())); if (k % 7 === 0) bad.push(...faults(x)); }, 1500); assert.deepEqual([...new Set(bad)], [], `${kind} ${language}`);
    assert.ok(g.S.great.over, kind); assert.ok(seen.has(2) || seen.has(3), `${kind}: ${[...seen]}`); assert.equal(levelAt(g, g.spot()), 0); assert.ok(g.S.great.news.some((x) => x.heard !== null)); assert.ok(g.S.wounds < 3);
    const v = look(g).great; assert.equal(v.isOver, true); assert.ok(v.news.length); assert.ok(!("strength" in v)); for (const x of g.S.great.news) assert.doesNotMatch(x.text, /[{}]|undefined|\.\./);
    assert.ok(castsOf(g).all[0].people.filter((p) => g.S.people[p.name].hurt < 4 && !(g.S.people[p.name].awayUntil > g.S.min)).length >= 2, `${kind} left nobody`);
  }
});

test("a world where nothing was asked for has nothing, and moves exactly as it did", () => { const g = begun(null); assert.equal(g.S.great, null); days(g, 5); assert.equal(g.S.great, null); assert.equal(look(g).great, null); assert.equal(dearNow(g, "a round loaf of bread"), 1); assert.equal(greatAsk(g), ""); assert.deepEqual(faults(g), []); });

test("what it does to people is what the violence dial allows, and nobody by the player's side is touched", () => {
  const cost = (violence, seed) => { const g = begun("army", { violence, seed }); g.arrive(inn(g), 0); days(g, 14); const list = Object.values(g.S.people); return { dead: list.filter((p) => p.hurt === 4).length, hurt: g.S.events.filter((e) => e.kind === "great" && / was hurt /.test(e.text)).length, burnt: g.S.marks.filter((m) => m.as === "burnt out").length, left: g.S.events.filter((e) => e.kind === "great" && /packed up/.test(e.text)).length }; };
  const sum = (violence) => [4, 5, 6].map((s) => cost(violence, s)).reduce((a, b) => Object.fromEntries(Object.keys(a).map((k) => [k, a[k] + b[k]]))), [low, mid, high] = [0, 5, 9].map(sum);
  assert.deepEqual([low.dead, low.hurt, low.burnt], [0, 0, 0]); assert.ok(low.left > 0); assert.equal(mid.dead, 0); assert.ok(mid.hurt > 0 && mid.burnt > 0); assert.ok(high.dead > 0);
});

test("a story that only ever spoke of it begins to move when it is opened, and one that means nothing by it does not", () => {
  const parts = world("army", { bare: true }), g = new Game(parts, 4); assert.equal(g.S.great.kind, "army"); const save = JSON.parse(JSON.stringify(g.toSave())); delete save.S.great; for (const s of save.past) delete s.great;
  const again = new Game(world("army", { bare: true }), 4, save); assert.equal(again.S.great.kind, "army"); assert.equal(again.S.great.began, Math.floor(again.S.min / 1440)); assert.deepEqual(faults(again), []);
  const odd = world("army", { bare: true }); odd.story.great = { what: "Everybody has begun to whistle.", where: "x", felt: "It is catching." }; const quiet = new Game(odd, 4); assert.equal(quiet.S.great, null); assert.match(greatLines(quiet), /never comes nearer/);
  for (const [words, kind] of [["The demon king's army is building up at the border", "army"], ["El ejército del rey demonio se junta", "army"], ["Una peste recorre los pueblos", "plague"], ["A dragon was seen", "beast"], ["a feast of strawberries", null], ["The gold rush", "goldrush"], ["Se perdió la cosecha", "famine"], ["toward the hills", null], ["a reward was offered", null]]) assert.equal(kindIn(words), kind, words);
});

test("the player's deeds turn it, many of them and not one, and only where it is", () => {
  const g = begun("army"); g.arrive(inn(g), 0); g.S.great.at = [60_000, 0]; assert.equal(greatDeed(g, "against", 9), false); assert.equal(greatAsk(g), ""); here(g); assert.match(greatAsk(g), /"for" or "against"/);
  const was = g.S.great.strength; assert.equal(greatDeed(g, "against", 9), true); assert.ok(g.S.great.strength < was && !g.S.great.over); assert.equal(greatDeed(g, "against", 9), false, "the same afternoon");
  let n = 1; while (!g.S.great.over && n < 40) { g.S.min += 200; g.S.great.at = [...g.spot()]; if (greatDeed(g, "against", 9, `deed ${n}`)) n++; else g.S.min += 600; } assert.ok(n >= 5 && n < 20, `${n}`); assert.deepEqual([g.S.great.over.how, g.S.great.over.isMine], ["beaten", true]); assert.match(g.S.great.news.at(-1).text, /You had a hand in it$/);
});

test("the game master may say that something was done about it, if the dice allow, and once", async () => {
  const g = here(begun("plague")); g.S.node = inn(g); g.S.key = g.keyOf(g.S.node); here(g); g.S.great.at = [...g.spot()]; g.S.great.day += 0; g.S.great.began -= 12; assert.ok(levelAt(g, g.spot()) >= 2); let counted = 0, refused = 0;
  for (let k = 0; k < 24 && !(counted && refused); k++) {
    alone(g); g.S.min += 200; const s = scene(g), can = s.rolls.wits.normal, before = g.S.great.deeds.length, sick = async () => ({ answer: { needs: [], can: "yes", why: "", telling: "You boil water, and go on boiling it.", gist: "The player boiled water for the sick.", changes: [], great: { way: "against", by: "wits", what: `boiled water for the sick, day ${k}` } } });
    // Where the dice say no the turn is told all the same, and nothing is counted.
    await g.turn("I boil water for everybody who is ill", sick); assert.equal(g.S.great.deeds.length, before + (can ? 1 : 0)); if (can) counted++; else refused++;
  }
  assert.ok(counted && refused, `${counted} ${refused}`); assert.ok(look(g).great.deeds[0].startsWith("boiled water"));
});

test("it makes things dear where it is, and is told to the game master as it is there", () => {
  const g = begun("famine"); g.arrive(inn(g), 0); g.S.great.at = [60_000, 0]; const food = Object.values(g.trade.traders).flatMap((t) => Object.keys(t.sells)).find((k) => /bread|loaf|ale|cheese|apple/.test(k)); assert.ok(food); assert.equal(dearNow(g, food), 1);
  g.S.great.began -= 14; here(g); assert.equal(levelAt(g, g.spot()), 3); assert.ok(dearNow(g, food) > 2); assert.match(greatLines(g), /in the thick of it/); const s = scene(g); assert.doesNotMatch(briefing(g, s, g.weather(), null), /undefined|NaN/);
});

test("news of it travels at a walk, and the player hears one piece of it a day", () => {
  const g = begun("army", { language: "es" }); g.arrive(inn(g), 0); g.S.great.wait = 99; g.S.great.news = [{ min: g.S.min, text: "El ejército entró en Lejos", at: [15_000, 0], heard: null }]; g.arrive(g.S.node, 60); assert.equal(g.S.great.news[0].heard, null); let heard = null;
  days(g, 6, (x, k) => { if (heard === null && x.S.great.news.find((n) => /Lejos/.test(n.text))?.heard !== null) heard = k; }); assert.ok(heard >= 1, `${heard}`); assert.ok(g.S.journal.some((j) => /ejército/.test(j.text)));
});

test("undo takes a day of it back, and another place of the world has none of it", async () => {
  const g = begun("army"); g.arrive(inn(g), 0); alone(g); const was = structuredClone(g.S.great); await g.wait("morning"); alone(g); assert.ok(g.S.great.day > was.day); g.undo(); assert.deepEqual(g.S.great, was);
  const save = JSON.parse(JSON.stringify(g.toSave())), back = new Game(world("army"), 4, save); assert.deepEqual(back.S.great, g.S.great);
});

test("creation asks about it: nothing, a surprise or the player's own words", async () => {
  const run = async (asked, great) => { const seen = [], maker = new Creation({ roll: () => 8, ask: async (text) => { seen.push(text); return { answer: great === undefined ? {} : { great, beyond: ["Aa", "Bb", "Cc", "Dd"] }, tokens: 0, seconds: 0 }; } }), drawn = await maker.draw(asked); return { shown: maker.preview(drawn).great, seen: seen.join("\n"), whole: await maker.finish(asked, drawn) }; };
  assert.equal((await run({ great: "none" }, { what: "An army.", where: "Aa", felt: "Fear." })).shown, null); assert.equal((await run({}, null)).shown, null);
  const surprise = await run({ great: "surprise", isPlain: true }); assert.ok(GREAT.includes(surprise.shown.kind)); assert.ok(new Game(JSON.parse(JSON.stringify(surprise.whole)), 8).S.great); assert.deepEqual(worldFaults(surprise.whole), []);
  const own = await run({ great: "own", greatWords: "The demon king's army is building up", isPlain: true }); assert.equal(own.shown.kind, "army"); assert.match(own.shown.what, /demon king/); const told = await run({ great: "own", greatWords: "A whale fell from the sky" }, { what: "A whale fell from the sky and is still there.", where: "Bb", felt: "It smells.", kind: "pilgrimage" }); assert.match(told.seen, /A whale fell/); if (told.shown.where === "Bb") assert.equal(told.shown.kind, "pilgrimage");
  assert.equal(draftOf({ great: "own" }).great, null); for (let seed = 1; seed < 60; seed++) { assert.ok(["goldrush", "pilgrimage", "crowning", "fair", "comet"].includes(surpriseOf({ violence: 0 }, false, seed))); assert.ok(!["flood", "winter", "comet"].includes(surpriseOf({ violence: 9 }, true, seed))); }
});

test("under a roof it is everywhere at once, and nothing breaks", () => { for (const [kit, language] of [["station", "en"], ["refuge", "es"]]) { const g = begun("plague", { kit, language, violence: 8 }); g.arrive(inn(g), 0); const seen = new Set(); days(g, 32, (x) => seen.add(levelAt(x, x.spot()))); assert.ok(seen.has(3)); assert.ok(g.S.great.over); assert.deepEqual(faults(g), []); } });

test("news not heard yet stays off the page, and what is told on arrival is no deed", async () => {
  const g = begun("army"); g.arrive(inn(g), 0); const at = [...g.spot()], here = { min: g.S.min, text: "Near news", at, heard: null }; g.S.great.news = [{ min: g.S.min - 10, text: "Far news", at: [50_000, 0], heard: null }, here]; g.S.great.talked = null;
  for (let k = 0; k < 30 && here.heard === null && !g.S.great.news[1].heard; k++) { alone(g); g.arrive(g.S.node, 60); } assert.deepEqual(look(g).great.news.map((n) => n.text), ["Near news"]);
  g.S.great.at = [...at]; g.S.great.began -= 3; alone(g); const before = g.S.great.deeds.length; await g.turn("", async () => ({ answer: { needs: [], can: "yes", why: "", telling: "You look about.", gist: "The player looked about.", changes: [], great: { way: "against", by: "might", what: "stood there" } } })); assert.equal(g.S.great.deeds.length, before);
  // Nor is what the same answer says could not be done.
  for (let k = 0; k < 30 && !scene(g).rolls.might.normal; k++) g.S.turn++; const tries = (can) => async () => ({ answer: { needs: [], can, why: "", telling: "You set your shoulder to the gate.", gist: "The player tried the gate.", changes: [], great: { way: "against", by: "might", what: "barred the way" } } }); g.S.great.at = [...g.spot()]; await g.turn("I try to bar the way", tries("no")); assert.equal(g.S.great.deeds.length, before); 
  // In and out of it on one day, the page knows each time where one is.
  const far_ = [60_000, 0]; g.S.great.wait = 9; const back = begun("army"); back.S.great.news = []; const spot = [...back.spot()], levels = []; for (const p of [spot, far_, spot]) { back.S.great.at = [...p]; alone(back); back.arrive(back.S.node, 1); levels.push(look(back).great.level); } assert.deepEqual(levels, [3, 0, 3]);
});

test("dear bread is no mint: nobody sells back for more than they paid, however they haggle", () => {
  const g = begun("famine"); g.arrive(inn(g), 0); g.S.great.began -= 14; here(g); assert.equal(levelAt(g, g.spot()), 3); let n = 0;
  for (const p of castsOf(g).all[0].people) for (const kind of Object.keys(g.trade.traders[p.role]?.sells ?? {})) { g.S.people[p.name].feel = 3; g.S.carried.push(kind); const s = { rolls: { charm: { easy: true, normal: true, hard: true } } }, buy = haggled(g, s, p.name, kind, false, null), sell = haggled(g, s, p.name, kind, true, null); if (buy && sell) { n++; assert.ok(sell.price <= buy.price, `${kind}: ${buy.price} ${sell.price}`); } g.S.carried.pop(); } assert.ok(n > 10);
});

test("a town reached late was struck in its own time, once, and is not struck again before the player's eyes", () => {
  const g = begun("army", { violence: 8 }); g.arrive(inn(g), 0); const id = "home"; g.S.great.struck[id] = { day: Math.floor(g.S.min / 1440), at: [0, 0], n: 7 }; g.S.great.day += 40; g.S.great.over = { how: "spent", day: 1, isMine: false }; g.S.min += 40 * 1440; const was = g.S.min - 40 * 1440, n = g.S.events.length; harmDone(g); const own = g.S.events.slice(n); assert.ok(own.length && own.every((e) => e.min <= was + 1440 && !e.loud)); assert.ok(Object.values(g.S.people).every((p) => !(p.awayUntil > g.S.min) && (p.hurt === 0 || p.hurt === 4))); harmDone(g); assert.equal(g.S.events.length, n + own.length);
});

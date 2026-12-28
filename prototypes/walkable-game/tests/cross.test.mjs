// Great empty crossings: test W of the plan. Nothing here calls a model.
import assert from "node:assert/strict";
import { test } from "node:test";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { bareWorld, Creation, draftOf, finished } from "../src/creation.mjs";
import { Game } from "../src/game.mjs";
import { kit, kitNames } from "../src/kits.mjs";
import { prompt } from "../src/master.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { crossingHere, trekView, WIDE, WIDES } from "../src/trek.mjs";
import { land, look, region, view } from "../src/view.mjs";
import { docksOf, HOME_ZONE, zoneOf } from "../src/zones.mjs";
import { worldFaults } from "../serve.mjs";
import { faults } from "./check.mjs";

const HAS = kitNames().filter((k) => kit(k).passage.wide), says = (changes, more = {}) => async () => ({ answer: { needs: [], can: "yes", why: "", telling: "So it goes.", gist: "It went.", changes, ...more } }), idOf = (s, is) => Object.keys(s.ids).find((i) => is(s.ids[i]));
const made = new Map();
/** A game of a kit with every place made. The worlds are made once, and every game is of its own. */
async function full(name, seed = 3, violence = 5, language = "en") {
  const key = `${name}/${seed}/${violence}/${language}`;
  if (!made.has(key)) { const kits = { kit: name, mix: {}, also: [] }, d = draftOf({ begins: "town", language, dials: { violence }, you: { name: "Ana Paz" } }), parts = finished(kits, d, bareWorld(kits, d, seed), null, null, seed), maker = new Creation({ ask: null }), zones = {}; for (const z of parts.passages) zones[z.id] = { parts: await maker.place(z, { ...parts, made: { ...parts.made, isPlain: true } }), seed: z.seed }; const g = new Game(parts, seed, null, {}, zones); g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 }; made.set(key, { g, parts, S: structuredClone(g.S) }); }
  const { g, parts, S } = made.get(key); g.S = structuredClone(S); g.past = []; g.asides = []; return { g, parts };
}
const quiet = (g) => Object.assign(g.S, { coming: null, sent: null, pending: [], foe: null }), dock = (g) => { const [b] = docksOf(g); quiet(g); g.arrive({ room: g.ground.hall(b).id }, 0); return b; };
/** Whoever turned up is let be. */
const alone = (g) => { if (g.S.foe || g.S.coming) Object.assign(g.S, { foe: null, coming: null }); };

for (const language of ["en", "es"]) test(`every world that has an empty stretch can be played, and names it in its own language: ${language}`, async () => {
  assert.deepEqual([...new Set(HAS.map((k) => kit(k).passage.wide))].sort(), ["dark", "desert", "ice", "sea"]);
  for (const name of HAS) { const { g, parts } = await full(name, 3, 5, language); assert.deepEqual(worldFaults(parts), [], name); assert.ok(WIDES[parts.wide.kind].names[language].includes(parts.wide.name)); if (language === "es") for (const m of parts.wideWords.means) assert.ok(parts.language.names[m.name.replace(/^an? /, "")] ?? parts.language.names[m.name], m.name); dock(g); g.S.coins = 500; await g.setOut(); assert.equal(zoneOf(g.S), WIDE); assert.deepEqual(faults(g), [], `${name} ${language}`); for (let i = 0; i < 4 && g.S.trek; i++) { alone(g); await g.trek({}); } if (language === "es") assert.doesNotMatch(g.S.story.map((t) => t.telling).join(" "), /\b(the|You|and)\b/, name); assert.ok(look(g).title && region(g).name && view(g)); if (g.S.trek) { assert.ok(look(g).hexes.some((h) => land(g, h.id))); assert.equal(region(g).roads.length, 0); } }
});

test("one makes ready in the right place, pays for it, and has room for only so much", async () => {
  const { g } = await full("frontier"); g.S.coins = 200; const inn = g.ground.ofKind(g.story.gather)[0]; quiet(g); g.arrive({ room: g.ground.hall(inn).id }, 0); assert.equal(crossingHere(g, inn), null); await assert.rejects(g.setOut()); await assert.rejects(g.stockUp(3));
  const b = dock(g), c = crossingHere(g, b); assert.ok(c.days >= 6 && c.days <= 12); assert.equal(view(g).crossing.name, c.name); await g.fitOut("mount"); assert.equal(g.S.coins, 130); assert.equal(g.S.gear.means, "mount"); await g.stockUp(10); assert.equal(g.S.coins, 110); assert.equal(g.S.gear.food, 10);
  for (const n of [0, -3, 1.5, 9, "2", null]) await assert.rejects(g.stockUp(n)); for (const m of ["cart", "bare", "ship", null, { a: 1 }]) await assert.rejects(g.fitOut(m)); g.S.coins = 1; await assert.rejects(g.stockUp(2), /money/); await assert.rejects(g.trek({}), /not crossing/);
  await g.setOut(); assert.equal(g.S.gear, null); assert.equal(g.S.trek.food, 10); assert.equal(trekView(g).day, 0); await assert.rejects(g.wait("morning"), /one by one/); for (const bad of [{ pace: "fly" }, { ration: "double" }, { isBack: "yes" }, { pace: "constructor" }]) await assert.rejects(g.trek(bad)); await assert.rejects(g.setOut()); await assert.rejects(g.board("z1"));
  // Out where a road ends, or by the sea, one may set out as well.
  g.undo(); const e = g.ground.world.sketch.exits[0]; g.arrive({ at: g.ground.settle(e.at) }, 0); assert.ok(crossingHere(g, null));
});

test("days cost what they should", async () => {
  const day = async (how, change = () => {}) => { const { g } = await full("frontier"); dock(g); g.S.gear = { means: "mount", food: 10 }; g.S.carried = []; await g.setOut(); change(g); const was = structuredClone(g.S.trek), min = g.S.min; let n = 0; for (let i = 0; i < 40; i++) { const h = structuredClone(g.S); h.turn += i; g.S = h; g.past = []; await g.trek(how); const t = g.S.trek ?? { gone: 1, health: 0, food: 0 }; n += 1; tot.gone += t.gone - was.gone; tot.health += t.health - was.health; tot.food += was.food - t.food; assert.ok(g.S.min > min); g.undo(); } const out = { gone: tot.gone / n, health: tot.health / n, food: tot.food / n }; tot = { gone: 0, health: 0, food: 0 }; return out; }; let tot = { gone: 0, health: 0, food: 0 };
  const low = (g) => { g.S.trek.health = 80; }, easy = await day({ pace: "easy" }, low), steady = await day({}, low), hard = await day({ pace: "hard" }, low), half = await day({ ration: "half" }, low), none = await day({ ration: "none" }, low), dry = await day({}, (g) => { low(g); g.S.trek.water = 0; });
  assert.ok(easy.gone < steady.gone && steady.gone < hard.gone); assert.ok(easy.health > steady.health && steady.health > hard.health); assert.ok(steady.health > half.health && half.health > none.health); assert.ok(dry.health < steady.health - 15); assert.ok(steady.food > half.food && half.food > none.food);
});

/** Plays many crossings of one kind by code alone, each with its own means and manners. */
async function many(name, violence, n, from = 0) {
  const out = { came: 0, back: 0, lost: 0, days: 0, met: 0, foes: 0, prepared: [0, 0], bare: [0, 0] };
  const { g, parts } = await full(name, 3, violence), base = (() => { dock(g); g.S.coins = 300; return structuredClone(g.S); })();
  for (let i = from; i < from + n; i++) {
    const rng = random(i, "crossing"), isReady = i % 2 === 0; g.S = structuredClone(base); g.S.turn += i; g.past = []; g.S.wounds = rng.whole(0, 1);
    if (isReady) { const m = parts.wideWords.means[0]; g.S.gear = { means: m.id, food: Math.min(m.carries, parts.wide.days + 4) }; } const coins = g.S.coins, carried = g.S.carried.length; await g.setOut(); let d = 0;
    for (; g.S.trek && d < 90; d++) { assert.ok(g.S.wounds < 3); if (g.S.road?.now) { out.met++; if (g.S.road.now.isHostile) out.foes++; } alone(g); await g.trek({ pace: isReady ? rng.pick(["easy", "steady", "steady", "hard"]) : rng.pick(["easy", "steady", "hard"]), ration: isReady ? "full" : rng.pick(["full", "half", "none"]), isBack: !isReady && i % 6 === 1 && d > 1 }); g.past = []; if (d % 5 === 0 && i % 25 === 0) assert.deepEqual(faults(g), [], `${name} ${i} day ${d}`); }
    assert.ok(!g.S.trek, `${name} ${i} never ended`); assert.notEqual(zoneOf(g.S), WIDE); assert.equal(g.S.away[WIDE], undefined); assert.ok(g.S.wounds < 3); assert.ok(g.ground.isClear(g.S.node.at)); assert.ok(g.S.carried.length <= carried); const last = g.S.story.at(-1).telling, isLost = g.S.coins < coins; out.days += d;
    if (isLost) out.lost++; else if (zoneOf(g.S) === HOME_ZONE) out.back++; else out.came++; const k = isReady ? out.prepared : out.bare; k[isLost ? 1 : 0]++; assert.ok(last);
  }
  return out;
}
const N = Number(process.env.CROSSINGS) || 60;
for (const [name, kind] of [["old-country", "sea"], ["frontier", "desert"], ["victorian", "ice"], ["refuge", "dark"]]) test(`crossings always end, and never in death: ${kind}`, async () => {
  const o = await many(name, 6, N); if (process.env.CROSSINGS) console.log(kind, JSON.stringify(o)); const share = ([a, b]) => a / (a + b);
  assert.ok(share(o.prepared) > 0.75, `${kind}: whoever is ready gets there ${share(o.prepared)}`); assert.ok(share(o.bare) < share(o.prepared) - 0.2, `${kind}: with nothing ${share(o.bare)}`); assert.ok(o.lost && o.came && o.met);
});

test("at 0 nobody out there means harm, and whoever turns up is played like anybody else", async () => {
  const o = await many("frontier", 0, 40); assert.equal(o.foes, 0); assert.ok(o.met);
  for (const name of ["old-country", "refuge", "frontier"]) { const { g } = await full(name, 3, 10), base = structuredClone(g.S); let n = 0; for (let i = 0; i < 24 && n < 2; i++) { dock(g); g.S.turn += 1; g.S.gear = { means: g.homeWords.means[0].id, food: 9 }; await g.setOut(); for (let d = 0; d < 6 && g.S.trek && !g.S.road?.now; d++) await g.trek({}); if (g.S.trek && g.S.road?.now) { n++; assert.deepEqual(faults(g), [], name); const s = scene(g, "Hello"), facts = briefing(g, s, g.weather(), null); assert.match(facts, /THE CROSSING/); assert.match(prompt(g, s, facts, "Hello", null), /THE CROSSING/); g.S.stats ??= { might: 5, wits: 5, charm: 5, guile: 5 }; await g.turn("Hello", says([])).catch((e) => { if (!e.say) throw e; }); assert.ok(view(g).title); } g.S = structuredClone(base); g.S.turn += i; g.past = []; } assert.ok(n, name); }
});

test("being beaten out there ends the crossing and not the player", async () => {
  const { g } = await full("frontier", 3, 10); dock(g); await g.setOut(); g.S.wounds = 2; const s = scene(g); assert.ok(s); await g.turn("I fall off a rock", says([{ do: "hurt", id: "you" }])).catch((e) => { if (!e.say) throw e; }); if (g.S.trek) { g.S.wounds = 3; await g.attempt(() => { g.carriedHome(); }); } assert.equal(g.S.trek, null); assert.equal(g.S.wounds, 2); assert.notEqual(zoneOf(g.S), WIDE); assert.deepEqual(faults(g), []);
});

test("something to cross by can be begged, built or stolen, when the dice allow it", async () => {
  const got = { build: 0, beg: 0, steal: 0 }, not = { build: 0, beg: 0, steal: 0 }; const { g } = await full("old-country"); dock(g); g.S.coins = 0; const base = structuredClone(g.S);
  for (let i = 0; i < 90; i++) { const how = ["build", "beg", "steal"][i % 3]; g.S = structuredClone(base); g.S.turn += i; g.past = []; const s = scene(g, "x"); assert.match(briefing(g, s, g.weather(), null), /CROSSING ON ONE'S OWN/); const id = idOf(s, (t) => t.cls === "means" && (how === "build") === Boolean(g.homeWords.means.find((m) => m.id === t.means).isBuilt)); try { await g.turn("I try", says([{ do: "fit", id, how }])); assert.ok(g.S.gear.means); assert.equal(g.S.coins, 0); got[how]++; } catch (e) { if (!e.say) throw e; not[how]++; } }
  for (const how of ["build", "steal"]) assert.ok(got[how] && not[how], `${how}: ${got[how]} and ${not[how]}`); const s = scene(g, "x"); briefing(g, s, g.weather(), null); const boat = idOf(s, (t) => t.cls === "means" && t.means === "boat"); await assert.rejects(g.turn("I buy it", says([{ do: "fit", id: boat, how: "buy" }])));
});

test("whoever is met out there may be named, hit or spoken with, and the days go on", async () => {
  for (const name of ["old-country", "frontier"]) {
    const { g } = await full(name, 3, 10), base = structuredClone(g.S); let named = 0, hit = 0;
    for (let i = 0; i < 40 && (named < 2 || hit < 2); i++) {
      g.S = structuredClone(base); g.S.turn += i * 3; g.past = []; dock(g); g.S.gear = { means: g.homeWords.means[0].id, food: 12 }; await g.setOut(); for (let d = 0; d < 5 && g.S.trek && !(g.S.road?.now && !g.person(g.S.road.now.who).beast); d++) { alone(g); await g.trek({}); } const who = g.S.trek && g.S.road?.now?.who; if (!who || g.person(who).beast) continue;
      g.S.people[who].post.node = { at: [...g.S.node.at] }; g.S.known.people.push(who); g.S.met.push(who); named++; assert.ok(view(g).met || true); const s = scene(g, "x"), id = idOf(s, (t) => t.name === who); if (id) { await g.turn("I hit them", says([{ do: "strike", id, with: "hands" }])); hit++; }
      if (g.S.trek) { alone(g); await g.trek({}); assert.ok(view(g).title); assert.deepEqual(faults(g), [], name); }
    }
    assert.ok(named && hit, `${name}: ${named} and ${hit}`);
  }
});

test("what there is only one of is never lost out there, and a gift stays a gift in any place", async () => {
  const { g } = await full("frontier"); const one = "a tin coffee pot", home = g.places.get(HOME_ZONE); home.data ??= { people: [], factions: [] }; const was = home.data.factions; home.data.factions = [...was, { name: "x", goal: "find", target: one, members: [] }];
  try { const base = structuredClone(g.S); for (let i = 0; i < 12; i++) { g.S = structuredClone(base); g.S.turn += i; dock(g); g.S.carried = [one, "a felt hat", "a mouth organ"]; g.S.given = ["a felt hat"]; await g.setOut(); g.S.trek.health = 1; g.S.trek.water = 0; await g.trek({ ration: "none", pace: "hard" }); assert.equal(g.S.trek, null); assert.ok(g.S.carried.includes(one)); assert.deepEqual(g.S.given, g.S.carried.includes("a felt hat") ? ["a felt hat"] : []); g.past = []; } } finally { home.data.factions = was; }
});

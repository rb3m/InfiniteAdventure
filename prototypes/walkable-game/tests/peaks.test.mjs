// Mountains, climbing and the cold: node --test tests/peaks.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bareWorld, Creation, draftOf, finished, mixFrom } from "../src/creation.mjs";
import { worldFaults } from "../serve.mjs";
import { byFire, CHILLY, chill, climb, climbLook, faceAhead, FROZEN, fuelHere, makeFire } from "../src/climbing.mjs";
import { Game } from "../src/game.mjs";
import { far, Ground } from "../src/ground.mjs";
import { scene } from "../src/scene.mjs";
import { compose, nameless } from "../src/kits.mjs";
import { CLIFF, FAR_OFF, SNOW, TREES } from "../src/peaks.mjs";
import { distant, land, look } from "../src/view.mjs";
import { faults } from "./check.mjs";
import { landWith, survey } from "./peaks.mjs";

const world = (kit, seed, language = "en", relief = "some") => { const made = { kit, mix: {}, also: [], relief }, d = draftOf({ begins: "town", language, you: { name: "Ana Paz" } }); return finished(made, d, bareWorld(made, d, seed), null, null, seed); };
const begun = (...of) => { const g = new Game(JSON.parse(JSON.stringify(world(...of))), of[1]); g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 }; g.S.min = 1440 + 600; g.S.chillAt = g.S.min; return g; };
const alone = (g) => { Object.assign(g.S, { coming: null, sent: null, pending: [], foe: null }); g.asides = []; return g; };
/** Puts the player somewhere without walking there. */
const put = (g, at) => { g.S.chillAt = g.S.min; g.arrive({ at }, 0); return alone(g); };
/** A cliff on the way up, or down, of about so many metres, near the mountain in sight of the first town: { at, way, face }. */
function cliffIn(g, isUp, least = 3, most = 60) {
  const [x, y] = g.ground.wild.peaks.near;
  for (let r = 0; r < 1500; r += 24) for (let k = 0; k < 24; k++) {
    const at = [x + r * Math.cos(k * 0.262), y + r * Math.sin(k * 0.262)]; if (!g.ground.isSteepCountry(at) || !g.ground.isClear(at)) continue;
    for (let d = 0; d < 8; d++) { const way = [Math.cos(d * 0.785), Math.sin(d * 0.785)], face = faceAhead(g, at, way); if (face && face.isUp === isUp && face.height >= least && face.height <= most) return { at, way, face }; }
  }
  throw new Error("no cliff was found");
}
/** The highest open ground of that mountain. */
function topOf(g) { const [x, y] = g.ground.wild.peaks.near; let best = null; for (let i = -900; i < 900; i += 30) for (let j = -900; j < 900; j += 30) { const p = [x + i, y + j], h = g.ground.wild.land(p); if ((!best || h > best.h) && g.ground.isClear(p)) best = { h, p }; } return best.p; }

test("a world from before there were mountains is the same as ever for a long way round", () => {
  const parts = nameless(compose({ kit: "medieval" }), 7), old = new Ground(parts.recipe, 7, parts.wild, new Set()), flat = new Ground({ ...parts.recipe, region: { ...parts.recipe.region, relief: "none" } }, 7, parts.wild, new Set());
  assert.ok(old.wild.peaks.isOld); assert.equal(flat.wild.peaks.isNone, true);
  for (let k = 0; k < 260; k++) {
    const r = 3 + (k % 37), a = k * 2.4, q = Math.round(r * Math.cos(a)), s = Math.round(r * Math.sin(a) * 1.1), id = `${q},${s}`; if (old.wild.isHome(id)) continue;
    assert.deepEqual(old.wild.plan(id), flat.wild.plan(id), id); if (k % 20 === 0) { assert.deepEqual(old.hex(id), flat.hex(id)); assert.deepEqual(old.heights.sheet(old.hex(id).centre), flat.heights.sheet(flat.hex(id).centre)); }
  }
  // Far enough out they begin, and not before.
  let near = 0, far = 0; for (let x = -60_000; x <= 60_000; x += 1500) for (let y = -60_000; y <= 60_000; y += 1500) { if (!old.wild.peaks.range([x, y])) continue; if (Math.hypot(x, y) < FAR_OFF) near++; else far++; }
  assert.equal(near, 0); assert.ok(far > 40, `${far}`);
});

test("whoever had gone further than that keeps the land they know", () => {
  const g = begun("medieval", 7, "en", null); assert.ok(!g.ground.wild.peaks.isNone);
  const save = JSON.parse(JSON.stringify(g.toSave())); save.S.wandered.push("50,3"); delete save.S.isFlat; for (const s of save.past ?? []) delete s.isFlat;
  const again = new Game(JSON.parse(JSON.stringify(world("medieval", 7, "en", null))), 7, save); assert.equal(again.S.isFlat, true); assert.equal(again.ground.wild.peaks.isNone, true); assert.deepEqual(faults(again), []);
  // In a world made with mountains nobody loses them, however far they go.
  const h = begun("medieval", 7), far = JSON.parse(JSON.stringify(h.toSave())); far.S.wandered.push("50,3"); const back = new Game(JSON.parse(JSON.stringify(world("medieval", 7))), 7, far); assert.equal(back.ground.wild.peaks.isNone, false);
});

test("a new world has a mountain in sight of its first town, and none if it wants none", () => {
  for (let seed = 1; seed <= 12; seed++) {
    const g = landWith("old-country", seed, "some"), [x, y] = g.wild.peaks.near; let top = 0; for (let i = -900; i < 900; i += 45) for (let j = -900; j < 900; j += 45) top = Math.max(top, g.wild.land([x + i, y + j]));
    assert.ok(top > 330 && top < 800, `seed ${seed}: ${top}`); assert.ok(distant({ ground: g, spot: () => [0, 0] }, 0, 0).h.some((h) => h > 300));
    const none = landWith("old-country", seed, "none"); assert.equal(distant({ ground: none, spot: () => [0, 0] }, 0, 0), null); assert.equal(none.isSteepCountry([x, y]), false);
  }
});

test("in the mountains water runs down, nobody is shut in, and what is there can be walked to", () => { for (const [kit, seed, relief] of [["medieval", 6, "many"], ["frontier", 9, "some"], ["mesoamerica", 14, "many"]]) { const out = survey(kit, seed, relief, 7); assert.deepEqual(out.faults, []); assert.ok(out.hexes >= 7); } });

test("the page and the game know the same cliffs, and nobody can stride onto one", async () => {
  const eye = readFileSync(new URL("../eye/heights.js", import.meta.url), "utf8"); assert.match(eye, new RegExp(`CLIFF = ${CLIFF};`)); assert.ok(eye.includes(`TREES = [${TREES}], SNOW = ${SNOW}`.replace(",", ", ")) || eye.includes(`TREES = [${TREES.join(", ")}], SNOW = ${SNOW}`));
  const g = begun("medieval", 3), { at, way, face } = cliffIn(g, true); put(g, at); assert.equal(land(g, g.ground.hexAt(at).id).isHigh, true);
  const steps = []; for (let d = 0.8; d < 8; d += 0.8) steps.push([at[0] + way[0] * d, at[1] + way[1] * d]);
  await assert.rejects(g.stride({ path: steps }), /./); assert.deepEqual(g.S.node.at, at); await assert.rejects(g.walk({ at: steps.find((p) => g.ground.isCliff(p)) }), /steep/i); assert.ok(face.height >= 3);
});

test("a cliff is climbed or fallen from as the dice have it, and nobody ever dies of it", async () => {
  const g = begun("medieval", 3), { at, way, face } = cliffIn(g, true, 8), seen = new Set(); let falls = 0;
  for (let k = 0; k < 120; k++) {
    put(g, at); g.S.wounds = 0; g.S.min += 7; g.S.chillAt = g.S.min; g.S.chill = 0; const { works } = climbLook(g, face), was = g.S.min; assert.equal(climb(g, face), null); seen.add(works); assert.ok(g.S.min > was); assert.ok(g.S.wounds <= 2);
    if (works) assert.deepEqual(g.S.node.at, face.to); else assert.deepEqual(g.S.node.at, at); if (g.S.wounds) falls++; assert.ok(works ? !g.S.wounds : true); g.S.skills = []; g.S.climbed = [];
  }
  assert.equal(seen.size, 2); assert.ok(falls > 3, `${falls} falls`);
  // By hand, on the page, it is the same; and it can be taken back.
  put(g, at); g.S.wounds = 0; const before = g.S.min; await g.climb(way); assert.ok(g.S.min > before && g.S.story.at(-1).telling); g.undo(); assert.deepEqual(g.S.node.at, at);
  await assert.rejects(g.climb([0, 0]), /nothing to climb/); await assert.rejects(g.climb("up"), /nothing to climb/);
  // Whoever is at the end of their strength and falls is found, and not dead.
  let isFound = false; for (let k = 0; k < 200 && !isFound; k++) { put(g, at); g.S.wounds = 2; g.S.min += 11; g.S.chillAt = g.S.min; const look = climbLook(g, face); if (look.works || look.margin >= -5) continue; await g.climb(way); isFound = true; assert.ok(g.S.node.room); assert.equal(g.S.wounds, 2); } assert.ok(isFound);
});

test("nobody walks over a cliff by way of the map, and words climb only when they say so", async () => {
  const g = begun("medieval", 3), { at, face } = cliffIn(g, true, 6); put(g, at); assert.ok(g.ground.isWalled(at, face.to)); await assert.rejects(g.walk({ at: face.to }), /cliff between/i); assert.deepEqual(g.S.node.at, at);
  const ask = (changes) => async () => ({ answer: { needs: [], can: "yes", why: "", telling: "You set about it.", gist: "The player looked about.", changes } }), k = () => { const s = scene(g); return Object.keys(s.ids).find((i) => s.ids[i].cls === "cliff"); }; assert.ok(k()); g.S.story.push({ n: 0, min: g.S.min, action: null, telling: "x", can: null, gist: "", place: "", people: [] });
  await assert.rejects(g.turn("I look at the sky", ask([{ do: "climb", id: k() }]))); assert.deepEqual(g.S.node.at, at);
  for (const words of ["I do not climb the cliff", "I do not rappel down the cliff", "I won't go up the cliff"]) await assert.rejects(g.turn(words, ask([{ do: "climb", id: k() }]))); assert.deepEqual(g.S.node.at, at);
  // What was said of it beforehand is what comes of it, even if the rope is dropped first.
  g.S.carried.push("a coil of climbing rope"); let isTold = 0; for (let n = 0; n < 40 && isTold < 6; n++) { put(g, at); g.S.wounds = 0; g.S.min += 13; g.S.chillAt = g.S.min; if (!g.S.carried.includes("a coil of climbing rope")) g.S.carried.push("a coil of climbing rope"); const s = scene(g), id = k(), { look, face: f } = s.ids[id], rope = s.carried.find((i) => s.ids[i].kind === "a coil of climbing rope"); await g.turn("I climb up the cliff", ask([{ do: "drop", id: rope }, { do: "climb", id }])); isTold++; if (look.works) assert.deepEqual(g.S.node.at, f.to); else assert.ok(far(g.S.node.at, f.to) > 0.5); } assert.equal(isTold, 6);
});

test("a fire that goes out leaves only the time after it cold", () => {
  const g = begun("medieval", 3), top = topOf(g); g.S.carried = g.S.carried.filter((k) => !/blanket|wool|cloak/.test(k)); put(g, top); g.S.chill = 0; g.S.fire = { at: [...top], until: g.S.min + 299 }; g.arrive(g.S.node, 300); assert.ok(g.S.chill < 5, `${g.S.chill}`); assert.equal(g.S.wounds, 0);
});

test("a rope and practice help, and whoever climbs on three days learns it", () => {
  const g = begun("frontier", 5), { at, face } = cliffIn(g, true, 10); const rate = () => { let n = 0; for (let k = 0; k < 300; k++) { g.S.min = 3000 + k * 13; if (climbLook(g, face).works) n++; } return n; }; put(g, at);
  const bare = rate(); g.S.carried.push("a coil of climbing rope"); const roped = rate(); g.S.skills.push({ name: "rock climbing", stat: "might", what: "getting up a cliff", level: 2, uses: 0, usedOn: null }); const able = rate(); assert.ok(bare < roped && roped < able, `${bare} ${roped} ${able}`);
  g.S.skills = []; for (let day = 3; day < 60 && !g.S.skills.length; day++) { put(g, at); g.S.wounds = 0; g.S.min = day * 1440 + 600; g.S.chillAt = g.S.min; climb(g, face); } assert.equal(g.S.skills[0]?.name, "climbing"); assert.equal(g.S.skills[0].level, 1);
});

test("the heights are cold, warm clothes and a fire put it right, and it never brings anybody down", async () => {
  for (const language of ["en", "es"]) {
    const g = begun("medieval", 3, language), top = topOf(g); g.S.carried = g.S.carried.filter((k) => !/blanket|wool|cloak/.test(k)); put(g, top); assert.ok(g.ground.heights.at(top) > 400);
    g.arrive(g.S.node, 40); assert.equal(look(g).height.chill, "cold"); assert.equal(g.asides.length, 1); assert.equal(g.S.wounds, 0);
    g.arrive(g.S.node, 1440); alone(g); assert.equal(look(g).height.chill, "frozen"); assert.equal(g.S.wounds, 2); for (let k = 0; k < 6; k++) { g.arrive(g.S.node, 700); alone(g); } assert.equal(g.S.wounds, 2);
    // A fire needs something to burn, and warms whoever sits by it for some hours.
    g.S.carried = g.S.carried.filter((k) => k !== "a stick of charcoal"); if (!fuelHere(g)) assert.equal(makeFire(g), "no.no-wood"); g.S.carried.push("a stick of charcoal"); await g.fire(); alone(g); assert.ok(byFire(g)); assert.equal(g.S.chill, 0); assert.ok(!g.S.carried.includes("a stick of charcoal")); g.arrive(g.S.node, 120); assert.equal(look(g).height.chill, null); assert.ok(look(g).height.fire);
    // Under a roof it goes away by itself, and so it does further down.
    g.S.chill = FROZEN; g.S.fire = null; const inn = g.ground.ofKind(g.story.gather)[0]; g.arrive({ room: g.ground.hall(inn).id }, 60); assert.equal(g.S.chill, 0);
    const warm = begun("medieval", 3, language); warm.S.carried.push("a sheepskin cloak"); warm.S.min = 1440 + 660; put(warm, topOf(warm)); warm.arrive(warm.S.node, 150); assert.equal(warm.S.wounds, 0); assert.deepEqual(faults(warm), []);
  }
});

test("where there is no high ground it is never cold, and nobody counts anything", () => { const g = begun("victorian", 4, "en", null); for (let k = 0; k < 5; k++) g.arrive({ at: g.ground.door(g.ground.buildings[k]) }, 600); chill(g); assert.equal(g.S.chill, 0); assert.equal(g.S.wounds, 0); });

test("every world with mountains sells something warm and a rope, by names of its own language", () => {
  for (const kit of ["medieval", "old-country", "mesoamerica", "frontier", "victorian", "future-west"]) for (const language of ["en", "es"]) {
    const w = world(kit, 3, language); assert.deepEqual(worldFaults(w), []); const g = new Game(JSON.parse(JSON.stringify(w)), 3), sold = Object.values(g.trade.traders).flatMap((t) => Object.keys(t.sells)), warm = sold.find((k) => /overcoat|cloak|cape|jacket/.test(k)); assert.ok(warm, kit); assert.ok(sold.includes("a coil of climbing rope"));
    if (language === "es") for (const k of [warm, "a coil of climbing rope"]) assert.match(g.named(k), /^(un|una) (abrigo|capa|chamarra|rollo)/); assert.deepEqual(faults(g), []);
  }
});

test("creation asks how many mountains there are, and what the player says goes first", async () => {
  const run = async (asked, isSaid) => { const maker = new Creation({ roll: () => 8, ask: async (text) => ({ answer: /choose the parts/.test(text) ? { kit: "victorian", relief: isSaid } : {}, tokens: 0, seconds: 0 }) }); return { maker, drawn: await maker.draw(asked) }; };
  for (const [asked, isSaid, want] of [[{ idea: "a land" }, "many", "many"], [{ idea: "a land" }, undefined, "some"], [{ idea: "a land", relief: "none" }, "many", "none"], [{ archetypes: [] }, null, "some"], [{ relief: "many" }, null, "many"]]) { const { maker, drawn } = await run(asked, isSaid); assert.equal(drawn.made.relief, want); if (!drawn.bare.parts.recipe.region.closed) assert.equal(maker.preview(drawn).relief, want); }
  assert.equal(draftOf({ relief: "toString" }).relief, null); assert.equal(mixFrom({ kit: "victorian", relief: "very" }).made.relief, undefined);
});

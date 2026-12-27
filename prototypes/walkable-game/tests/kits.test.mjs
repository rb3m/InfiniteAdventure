// Kits and worlds mixed out of them: node --test tests/kits.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { entryFor } from "../eye/shapes.js";
import { nameIn } from "../eye/bag.js";
import { Game } from "../src/game.mjs";
import { compose, kit, kitFaults, kitNames, laidOver, mixFaults, nameless, PARTS, worldNamed, worldOf } from "../src/kits.mjs";
import { prompt } from "../src/master.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { shopsHere } from "../src/trade.mjs";
import { look, region } from "../src/view.mjs";
import { worldFaults } from "../serve.mjs";
import { check } from "../../walkable-tests/world/check.mjs";
import { groundAt } from "../../walkable-tests/world/src/sketch.js";
import { World } from "../../walkable-tests/world/src/world.js";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { content, faults, wander } from "./check.mjs";

/** A world mixed at random out of all the kits there are. */
export function anyMix(seed) {
  const rng = random(seed, "mix"), names = kitNames(), base = rng.pick(names), mix = Object.fromEntries(PARTS.filter(() => rng() < 0.5).map((p) => [p, rng.pick(names)])), towns = names.flatMap((k) => kit(k).land.kinds.town.buildings.map((b) => b.kind));
  return { kit: base, mix, also: rng.shuffle(towns).slice(0, rng.whole(0, 3)) };
}
/** Everything a mix must hold, whatever it was mixed of. */
export function mixProblems(seed) {
  const made = anyMix(seed), parts = nameless(compose(made), seed), out = [...mixFaults(made), ...worldFaults(parts)], { things, trade, recipe, holding, making, life, folk } = parts, has = (kind) => Boolean(entryFor(things, kind));
  const goods = [...Object.values(trade.traders).flatMap((t) => Object.keys(t.sells)), ...making.recipes.flatMap((r) => [r.gives, ...(r.improves ?? [])]).filter(Boolean)];
  for (const k of goods) if (!trade.prices[nameIn(things, k)]) out.push(`${k} has no price`);
  for (const k of [...goods, ...Object.values(holding.stores).flat(), ...life.loose.indoors, ...life.loose.outdoors, ...life.player.carries, parts.story.money]) if (!has(k)) out.push(`${k} has no shape`);
  for (const b of Object.values(recipe.kinds).flatMap((k) => k.buildings)) { if (!parts.look.buildings[b.kind]) out.push(`${b.kind} has no look`); for (const r of [...b.rooms, ...b.upper]) if (!recipe.furniture[r]?.length) out.push(`the ${r} is bare`); }
  for (const b of recipe.kinds.town.buildings) if (!folk.trades[b.kind]) out.push(`nobody works in the ${b.kind}`);
  const sources = new Set([...Object.values(trade.traders).flatMap((t) => Object.keys(t.sells)), ...Object.values(holding.stores).flat(), ...(holding.arms?.things ?? []), ...life.loose.indoors, ...life.loose.outdoors, ...recipe.hidden.map((h) => h.kind), ...making.recipes.map((r) => r.gives).filter(Boolean)].map((x) => nameIn(things, x)));
  for (const r of making.recipes) for (const one of [...(r.from ?? []), ...(r.tools ?? [])]) if (![one].flat().some((x) => sources.has(nameIn(things, x)))) out.push(`${[one].flat()} cannot be come by, for ${r.gives ?? r.improves}`);
  const roles = new Set([...Object.values(folk.trades), ...Object.values(folk.outlying)].map((w) => w.role)); for (const role of [...Object.keys(parts.story.folk.arms), ...Object.keys(trade.traders), ...Object.keys(parts.skills.taught)]) if (!roles.has(role)) out.push(`there is no ${role}`);
  if (!Object.keys(trade.traders).length) out.push("nobody sells anything");
  return { made, parts, out };
}

test("each kit is whole, and Alderweir is what comes of one of them and its own story", () => {
  assert.ok(kitNames().length >= 2); for (const k of kitNames()) assert.deepEqual(kitFaults(k), [], k);
  assert.deepEqual(worldNamed("alderweir"), content); assert.deepEqual(worldFaults(content), []);
  // Nothing of one world is left in a kit.
  for (const k of kitNames()) for (const f of readdirSync(new URL(`../kits/${k}/`, import.meta.url))) assert.doesNotMatch(readFileSync(new URL(`../kits/${k}/${f}`, import.meta.url), "utf8"), /Alderweir|Weirford|Tomas|Dripwood|surveyor/, `${k}/${f}`);
  assert.doesNotMatch(readFileSync(new URL("../src/kits.mjs", import.meta.url), "utf8"), /old-country|frontier/);
});

test("a kit by itself makes a world that can be played, with people nobody wrote", async () => {
  for (const [i, k] of kitNames().entries()) {
    const world = nameless(compose({ kit: k }), 40 + i); assert.deepEqual(worldFaults(world), []); const { g, found } = await wander(40 + i, 50, faults, k, world); assert.deepEqual(found, []); assert.ok(g.first.people.length > 10); assert.equal(new Set(g.first.people.map((p) => p.name)).size, g.first.people.length);
    const twin = structuredClone(world); twin.life.player.name = g.first.people[0].name; assert.ok(!new Game(twin, 40 + i).first.people.some((p) => p.name === twin.life.player.name), "nobody has the name of the player");
    const s = scene(g), text = prompt(g, s, briefing(g, s, g.weather(), null), "x"); assert.doesNotMatch(text, /undefined|\[object|NaN/); assert.ok(region(g).title);
  }
});

test("each part can come from another kit, and brings what it needs", () => {
  const [a, b] = ["old-country", "frontier"], base = compose({ kit: a }), with_ = (mix, also) => compose({ kit: a, mix, also }), town = (w) => w.recipe.kinds.town.buildings.map((x) => x.kind);
  let w = with_({ goods: b }); assert.deepEqual(town(w), town(base)); assert.equal(w.trade.coin.many, "bits"); assert.deepEqual(w.trade.traders.innkeeper, kit(b).trade.traders.barkeeper); assert.equal(w.look.ground.heath, base.look.ground.heath);
  w = with_({ clothes: b }); assert.deepEqual(w.folk.trades.inn.wears, kit(b).folk.trades.saloon.wears); assert.equal(w.folk.trades.inn.role, "innkeeper"); assert.deepEqual(w.trade.traders, base.trade.traders);
  w = with_({ names: b }); assert.deepEqual(w.folk.surnames, kit(b).folk.surnames); assert.deepEqual(w.wild.towns, kit(b).wild.towns); assert.deepEqual(w.recipe.kinds, base.recipe.kinds);
  w = with_({ land: b }); assert.deepEqual(town(w), town(base)); assert.equal(w.look.plants.heath, "cactus"); assert.equal(w.look.street, undefined); assert.deepEqual(w.life.weather, kit(b).life.weather); assert.deepEqual(w.recipe.kinds.forest.buildings, base.recipe.kinds.forest.buildings);
  w = with_({ houses: b }); assert.deepEqual(town(w), town(compose({ kit: b }))); assert.equal(w.story.gather, "saloon"); assert.equal(w.trade.coin.many, "pence"); assert.equal(w.look.street, "mud"); assert.ok(Object.keys(w.trade.traders).includes("barkeeper"));
  w = with_({}, ["saloon", "inn"]); assert.deepEqual(town(w), [...town(base), "saloon"]); assert.ok(w.recipe.furniture.barroom && w.folk.trades.saloon && w.trade.traders.barkeeper && w.look.buildings.saloon);
  // Kits are never changed by being used.
  assert.deepEqual(compose({ kit: a }), base);
});

for (let part = 0; part < 4; part++) test(`two hundred mixed worlds hold together (${part + 1} of 4)`, () => {
  for (let seed = part * 50 + 1; seed <= part * 50 + 50; seed++) { const { made, parts, out } = mixProblems(seed); assert.deepEqual(out, [], `${seed} ${JSON.stringify(made)}`); const g = new Game(parts, seed); assert.deepEqual(faults(g), [], `${seed}`); assert.ok(look(g).title); const work = new Set(g.first.people.map((p) => p.role)); for (const b of parts.recipe.kinds.town.buildings) assert.ok(work.has(parts.folk.trades[b.kind].role), `${seed}: nobody at the ${b.kind}`); }
});

test("the land of a mixed world keeps every promise the first one did", () => {
  for (let seed = 1; seed <= 12; seed++) { const { parts } = mixProblems(seed), whole = new World(parts.recipe, seed).whole(); /* How many houses have an upper floor is for the kit to say: some peoples build low. */ assert.deepEqual(check(structuredClone(whole), (p) => groundAt(whole.sketch, p)).filter(([, what]) => !/upper floors$/.test(what)), [], `${seed}`); }
});

test("somebody can be traded with in every kit, at their own work", () => {
  for (const k of kitNames()) { const g = new Game(nameless(compose({ kit: k }), 9), 9); let n = 0; for (const p of g.data.people) { if (!g.trade.traders[p.role]) continue; g.S.min = 2 * 1440 + 600; const node = { room: g.ground.hall(g.ground.building(g.S.people[p.name].work)).id }; g.S.people[p.name].post = { node, until: 1e9 }; g.arrive(node, 0); g.S.coming = null; if (shopsHere(g).includes(p.name)) n++; } assert.ok(n >= 5, `${k}: ${n}`); }
});

test("a mix that cannot be is refused in words", () => {
  assert.deepEqual(mixFaults({ kit: "old-country" }), []);
  for (const [bad, why] of [[{ kit: "moon" }, /must be one of/], [{ kit: "frontier", mix: { hats: "frontier" } }, /no part called hats/], [{ kit: "frontier", mix: { goods: "moon" } }, /must come from/], [{ kit: "frontier", mix: [] }, /must say which/], [{ kit: "frontier", also: ["rocket"] }, /no kit has a rocket/], [{ kit: "frontier", also: "inn" }, /must be a list/], [undefined, /must say which kit/], [{ kit: "../data" }, /must be one of/]]) assert.match(mixFaults(bad).join(), why);
  assert.match(mixFaults(null).join(), /which kit/); assert.match(mixFaults({ kit: "frontier", also: [{ toString: null }] }).join(), /by name/); for (const bad of ["../data", "moon", null]) assert.match(kitFaults(bad).join(), /no such kit/);
  assert.deepEqual(compose({ kit: "old-country", also: ["saloon", "saloon"] }), compose({ kit: "old-country", also: ["saloon"] }));
  // A finished world too: whatever is wrong with it is said, and never thrown.
  const world = worldOf({ kit: "frontier" }, 3), spoilt = (change) => { const w = structuredClone(world); change(w); return worldFaults(w).join(); }; assert.equal(spoilt(() => {}), ""); assert.match(worldFaults(null).join(), /recipe is missing/); assert.match(spoilt((w) => { w.data = { people: [], factions: {} }; }), /list of factions/); assert.match(spoilt((w) => { delete w.look.buildings.saloon; }), /saloon has no look/); assert.match(spoilt((w) => { delete w.trade; }), /trade is missing/);
  assert.match(spoilt((w) => { w.data = { people: [], factions: [{ name: "The Few", goal: "find", target: 5 }] }; }), /The Few has no target/); assert.match(spoilt((w) => { w.data = { people: [null], factions: [] }; }), /each with a name/); assert.match(spoilt((w) => { w.trade.traders = null; }), /./);
  // What can be made hangs on what the player starts with, and on what the world itself adds.
  const makes = (own) => compose({ kit: "old-country", mix: { land: "frontier" }, ...own }).making.recipes.some((r) => r.gives === "a wooden spinning top"); assert.ok(!makes({})); assert.ok(makes({ life: { player: { carries: ["a carved alder twig", "a horn-handled pocketknife"] } } }));
  assert.equal(worldOf({ kit: "frontier", story: { title: "The Long Dry" } }, 3).story.title, "The Long Dry");
  assert.deepEqual(laidOver({ a: 1, b: { c: [1, 2], d: 3 } }, { b: { c: [9] } }), { a: 1, b: { c: [9], d: 3 } });
});

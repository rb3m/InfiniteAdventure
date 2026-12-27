// Everything wrong with one kit, by itself and mixed with the others: node tests/kit-check.mjs <name>     Nothing here calls a model.
import { existsSync, readFileSync } from "node:fs";
import * as THREE from "../../mallard-walk/vendor/three.module.js";
import { gradeOf, nameIn, sortOf } from "../eye/bag.js";
import { entryFor, shaper } from "../eye/shapes.js";
import { lookFaults } from "../shapes/write.mjs";
import { Game } from "../src/game.mjs";
import { compose, kit, kitFaults, kitNames, library, PARTS, worldOf } from "../src/kits.mjs";
import { look } from "../src/view.mjs";
import { worldFaults } from "../serve.mjs";
import { faults } from "./check.mjs";

const CALLINGS = ["host", "store", "smith", "faith", "baker", "wright", "hand", "farmer"], GROUNDS = ["town", "farmland", "forest", "heath"];
/** A list of what is wrong, in words. Empty is good. */
export function problems(name) {
  const out = [], loose = [], at = (file) => new URL(`../kits/${name}/${file}`, import.meta.url), say = (ok, what) => { if (!ok) out.push(what); };
  const base = kitFaults(name); if (base.length) return base;
  const k = kit(name), buildings = GROUNDS.flatMap((g) => k.land.kinds[g]?.buildings ?? []), rooms = buildings.flatMap((b) => [...b.rooms, ...(b.upper ?? [])]), known = library(), work = Object.values({ ...k.folk.trades, ...k.folk.outlying });
  for (const g of GROUNDS) say(k.land.kinds[g]?.buildings?.length >= 3 && k.land.kinds[g].open?.length >= 3, `${g} needs three kinds of building and three open places`);
  for (const c of CALLINGS) say(work.some((w) => w.calling === c), `nobody has the calling ${c}`);
  say(work.filter((w) => k.trade.traders[w.role]).length >= 7, "fewer than seven trades sell anything");
  for (const role of Object.keys(k.trade.traders)) say(work.some((w) => w.role === role), `there is a trader called ${role}, and nobody has that work`);
  for (const other of kitNames().filter((n) => n !== name)) {
    const o = kit(other), theirs = GROUNDS.flatMap((g) => o.land.kinds[g].buildings);
    for (const b of buildings) say(!theirs.some((x) => x.kind === b.kind), `${b.kind} is also a building of ${other}`);
    for (const r of rooms) say(!theirs.some((x) => [...x.rooms, ...(x.upper ?? [])].includes(r)), `${r} is also a room of ${other}`);
  }
  // Every thing has a price, a shape and a look.
  const named = [...Object.values(k.trade.traders).flatMap((t) => Object.keys(t.sells)), ...Object.values(k.holding.stores).flat(), ...(k.holding.arms?.things ?? []), ...k.life.loose.indoors, ...k.life.loose.outdoors, ...k.land.hidden.map((h) => h.kind), ...k.making.recipes.flatMap((r) => [r.gives, ...(r.improves ?? []), ...(r.from ?? []).flat(), ...(r.tools ?? []).flat()]).filter(Boolean), ...Object.values(k.words.folk.arms), k.words.folk.sent, k.words.money];
  const goods = new Set([...Object.values(k.trade.traders).flatMap((t) => Object.keys(t.sells)), ...k.making.recipes.flatMap((r) => [r.gives, ...(r.improves ?? [])]).filter(Boolean), ...Object.values(k.words.folk.arms), k.words.folk.sent]);
  for (const x of new Set(named)) { say(entryFor(known, x), `${x} has no shape`); if (goods.has(x)) say(k.trade.prices[nameIn(known, x)], `${x} has no price`); }
  for (const x of Object.values(k.trade.traders).flatMap((t) => Object.keys(t.sells))) if (sortOf(known, x) === sortOf(known, "a zzz")) loose.push(x);
  for (const x of Object.values(k.words.folk.arms)) say(gradeOf(known, x) > 0, `${x} is no weapon: add a word of its name to arms`);
  say(loose.length <= 6, `most goods should belong to a sort, and these do not: ${loose.join(", ")}`);
  if (existsSync(at("things.json"))) {
    const own = JSON.parse(readFileSync(at("things.json"), "utf8")), old = JSON.parse(readFileSync(new URL("../data/things.json", import.meta.url), "utf8")), { build, faults: shapeFaults } = shaper(THREE);
    for (const [kind, e] of Object.entries(own.things)) {
      say(!old.things[kind], `${kind} is in the library already`); say(!/^(an?|the|some) /.test(kind), `${kind} must have no article`);
      for (const f of shapeFaults(e.recipe)) out.push(`${kind}: ${f}`); for (const f of lookFaults(e.look)) out.push(`${kind}: ${f}`);
      if (!shapeFaults(e.recipe).length) { const n = build(e.recipe).placed.reduce((sum, p) => sum + (p.geometry.index ? p.geometry.index.count : p.geometry.attributes.position.count) / 3, 0); say(n < 4500, `${kind} has ${Math.round(n)} triangles, and may have 4500`); }
    }
    for (const kind of Object.keys(old.things)) { say(sortOf(old, kind) === sortOf(known, kind), `its words put ${kind} among the ${sortOf(known, kind)} and not the ${sortOf(old, kind)}`); say(gradeOf(old, kind) === gradeOf(known, kind), `its words change how good a weapon ${kind} is`); }
  }
  // By itself, and each part of it in every other kit.
  const others = kitNames().filter((n) => n !== name), mixes = [{ kit: name }, ...others.flatMap((o) => PARTS.flatMap((p) => [{ kit: name, mix: { [p]: o } }, { kit: o, mix: { [p]: name } }]))];
  for (const [i, made] of mixes.entries()) for (const f of worldFaults(worldOf(made, i + 1))) out.push(`${JSON.stringify(made)}: ${f}`);
  if (!out.length) for (const seed of [1, 2]) { const g = new Game(worldOf({ kit: name }, seed), seed); out.push(...faults(g)); if (!look(g).title) out.push("nothing to see where it begins"); }
  return [...new Set(out)];
}
if (process.argv[1] === new URL(import.meta.url).pathname) { const found = process.argv.slice(2).flatMap((n) => problems(n).map((p) => `${n}: ${p}`)); console.log(found.length ? found.slice(0, 60).join("\n") : "nothing wrong"); process.exitCode = found.length ? 1 : 0; }

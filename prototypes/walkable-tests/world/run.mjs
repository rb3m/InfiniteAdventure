// Runs test E over a range of seeds, in several processes.  node run.mjs <first> <last> <out.json> [workers]
import { fork } from "node:child_process";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { amounts, check } from "./check.mjs";
import { random } from "./src/geometry.js";
import { groundAt } from "./src/sketch.js";
import { World, fingerprint } from "./src/world.js";

const recipe = JSON.parse(fs.readFileSync(new URL("recipe.json", import.meta.url)));

/** The same region built four ways: each must come out alike. */
export function orders(seed, Region = World) {
  const rng = random("the order of asking", seed), forwards = new Region(recipe, seed), whole = forwards.whole(), ids = whole.sketch.hexes.map((h) => h.id), names = whole.insides.map((i) => i.id);
  const [backwards, shuffled, insidesFirst] = [1, 2, 3].map(() => new Region(recipe, seed));
  // Exactly the forwards order in reverse: the last inside is the very first thing asked for.
  [...names].reverse().forEach((id) => backwards.inside(id));
  [...ids].reverse().forEach((id) => backwards.hex(id));
  for (const id of rng.shuffle([...ids, ...names])) id.includes(":") ? shuffled.inside(id) : shuffled.hex(id);
  for (const id of rng.shuffle(names)) insidesFirst.has(id, "c");
  return { whole, prints: [whole, ...[backwards, shuffled, insidesFirst].map((w) => w.whole())].map(fingerprint) };
}

/** Built once only, for quick sweeps while building. Never for a deciding run. */
function once(seed) {
  const whole = new World(recipe, seed).whole();
  return { whole, prints: [fingerprint(whole)] };
}

export function trial(seed) {
  try {
    const { whole, prints } = process.env.QUICK ? once(seed) : orders(seed), bad = check(structuredClone(whole), (p) => groundAt(whole.sketch, p));
    if (new Set(prints).size > 1) bad.push([8, `built four ways, it came out as ${prints}`]);
    const h = whole.hexes, sizes = amounts({ sketch: whole.sketch, hexes: h, buildings: h.flatMap((x) => x.buildings), places: h.flatMap((x) => x.places), insides: whole.insides, tracks: h.flatMap((x) => x.tracks) });
    return { seed, print: prints[0], bad, sizes, rooms: whole.insides.reduce((n, i) => n + i.rooms.length, 0), ways: whole.insides.reduce((n, i) => n + i.links.length, 0) + h.reduce((n, x) => n + x.links.length, 0), tunnels: h.reduce((n, x) => n + x.tunnels.length, 0) };
  } catch (error) {
    return { seed, bad: [[0, `could not be built or checked: ${error.message}`]] };
  }
}

if (process.send) {
  process.on("message", (seed) => process.send(trial(seed)));
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [first, last, out, workers = 8] = process.argv.slice(2), started = Date.now(), results = [];
  let next = +first;
  await Promise.all(Array.from({ length: +workers }, () => new Promise((done) => {
    const child = fork(fileURLToPath(import.meta.url));
    const give = () => (next <= +last ? child.send(next++) : (child.kill(), done()));
    child.on("message", (r) => { results.push(r); give(); });
    give();
  })));
  results.sort((a, b) => a.seed - b.seed);
  fs.writeFileSync(out, JSON.stringify(results, null, 0).replaceAll('},{"seed"', '},\n{"seed"'));
  const broken = results.filter((r) => r.bad.length), kinds = {};
  for (const r of broken) for (const n of new Set(r.bad.map(([n]) => n))) kinds[n] = (kinds[n] ?? 0) + 1;
  console.log(`${results.length} seeds in ${Math.round((Date.now() - started) / 1000)} s; ${broken.length} broken; by promise`, kinds);
  for (const r of broken.slice(0, 12)) console.log(r.seed, r.bad.length, r.bad.slice(0, 3).map(([n, w]) => `${n}: ${w}`).join(" | "));
}

// Prints scenes and probes without calling any model: node dry.mjs <region> <seed>
import fs from "node:fs";
import { random } from "../world/src/geometry.js";
import { IMPOSSIBLE, POSSIBLE, Place } from "./probes.mjs";
const [region, seed] = process.argv.slice(2), load = (w) => JSON.parse(fs.readFileSync(`${region}.${w}.json`)), life = load("life"), p = new Place(load("recipe"), life, +seed), rng = random("dry", seed);
const inn = p.buildings.find((b) => b.cellar && b.ground === "town");
for (const node of [{ at: p.world.sketch.hexes.find((h) => h.kind === "town").hub }, { room: `${inn.id}/g0` }, { room: `${inn.id}/c0` }, ...(p.yards.length ? [{ yard: p.yards[0].id }] : [])]) {
  p.stand(node); p.invite("town", 1);
  const s = p.scene("dry", { ...life.coming.settled[0], stage: 0, from: "west" });
  console.log("=".repeat(60) + "\n" + Place.forMaster(s, life.weather[0], life.sounds.town[0]));
  for (const [k, f] of [...Object.entries(IMPOSSIBLE), ...Object.entries(POSSIBLE)]) { const x = f(s, life, rng); console.log(`  [${k}]`, x ? `${x.say} || ${x.truth}` : "-"); }
}
// Every way out, walked: does going somewhere and coming back work everywhere?
let steps = 0, failures = 0;
for (let i = 0; i < 3000; i++) {
  const s = p.scene(i, null), ways = Object.entries(s.ids).filter(([, x]) => x.cls === "way" && x.state !== "locked");
  if (!ways.length) { failures++; console.log("no way out of", s.title); p.stand({ at: p.world.sketch.start.at }); continue; }
  const [id] = rng.pick(ways), r = p.apply(s, [{ do: "go", id }]); steps++;
  if (r.reason) { failures++; console.log(s.title, r.reason); }
}
console.log(steps, "steps walked,", failures, "failures,", p.visited.size, "places");

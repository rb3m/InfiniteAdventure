// Test J, the part a script can do:  node tests/hills.mjs <first> <last>
// In every region, doors, yards, bridges and banks must sit right on the land, and nowhere may be a cliff.
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { Ground, far } from "../src/ground.mjs";
import { corners } from "../../walkable-tests/world/src/geometry.js";
import { content } from "./check.mjs";

export function region(seed) {
  const g = new Ground(content.recipe, seed), h = g.heights, bad = [], worst = { door: 0, footprint: 0, yard: 0, bridge: 0, bank: Infinity, road: 0, relief: 0 };
  const note = (name, value, limit, what) => { worst[name] = Math.max(worst[name], value); if (value > limit) bad.push(`seed ${seed}: ${what} (${value.toFixed(2)} m)`); };
  for (const b of g.buildings) {
    const floor = h.at(b.at);
    note("door", Math.abs(h.at(g.door(b)) - floor), 0.45, `the front door of ${b.id} is off the ground`);
    for (const c of corners(b)) note("footprint", Math.abs(h.at(c) - floor), 1.3, `a corner of ${b.id} hangs or is buried`);
  }
  for (const y of g.yards) { const b = g.building(y.id); note("yard", Math.max(...[...corners(y), g.gate(y).at].map((c) => Math.abs(h.at(c) - h.at(b.at)))), 1.2, `the yard of ${b.id} does not lie with its house`); }
  for (const w of g.ways) {
    for (const b of w.bridges) note("bridge", Math.abs(h.at(b.from) - h.at(b.to)), 0.4, "a bridge has ends at different heights");
    w.points.slice(1).forEach((p, i) => { const q = w.points[i], d = far(p, q); if (d > 4) { const slope = Math.abs(h.at(p) - h.at(q)) / d; worst.road = Math.max(worst.road, slope); if (slope > 0.4) bad.push(`seed ${seed}: a road climbs ${Math.round(slope * 100)}%`); } });
  }
  for (const c of g.creek) {
    const d = far(c.a, c.b) || 1, side = [-(c.b[1] - c.a[1]) / d, (c.b[0] - c.a[0]) / d];
    for (const s of [-1, 1]) { const p = [c.a[0] + side[0] * s * (c.width / 2 + 0.4), c.a[1] + side[1] * s * (c.width / 2 + 0.4)], over = h.at(p) - c.a[2]; worst.bank = Math.min(worst.bank, over); if (over < 0.1) bad.push(`seed ${seed}: the creek stands above its bank (${over.toFixed(2)} m)`); }
  }
  const all = g.hexes.flatMap((x) => [-200, 0, 200].flatMap((i) => [-200, 0, 200].map((j) => h.at([x.centre[0] + i, x.centre[1] + j]))));
  worst.relief = Math.max(...all) - Math.min(...all);
  return { bad, worst };
}

if (isMainThread && process.argv[1]?.endsWith("hills.mjs")) {
  const [first, last] = process.argv.slice(2).map(Number), seeds = Array.from({ length: last - first + 1 }, (_, i) => first + i), crew = 8;
  const all = (await Promise.all(Array.from({ length: crew }, (_, n) => new Promise((done, fail) => { const w = new Worker(new URL(import.meta.url), { workerData: seeds.filter((_, i) => i % crew === n) }); w.on("message", done); w.on("error", fail); })))).flat();
  const bad = all.flatMap((r) => r.bad); for (const b of bad.slice(0, 12)) console.log(b);
  const most = (k) => Math.max(...all.map((r) => r.worst[k])).toFixed(2);
  console.log(`${all.length} regions, ${bad.length} faults in ${all.filter((r) => r.bad.length).length}. Worst: door ${most("door")}, footprint ${most("footprint")}, yard ${most("yard")}, bridge ${most("bridge")} m; lowest bank ${Math.min(...all.map((r) => r.worst.bank)).toFixed(2)} m over the water; steepest road ${Math.round(most("road") * 100)}%; relief ${Math.min(...all.map((r) => r.worst.relief)).toFixed(0)} to ${most("relief")} m`);
  process.exitCode = bad.length ? 1 : 0;
} else if (workerData) parentPort.postMessage(workerData.map((s) => { try { return region(s); } catch (e) { return { bad: [`seed ${s}: ${e.message}`], worst: { door: 0, footprint: 0, yard: 0, bridge: 0, bank: 9, road: 0, relief: 0 } }; } }));

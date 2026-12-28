// Test K: whether mountains always make sense, by code alone.   node tests/peaks.mjs <first seed> <how many> [hexes in each]
// Water never climbs, a house is never shut in, and from every door, open place and entrance up there somebody can walk away
// without climbing anything. A way may be cut into a steep slope, but whoever is on it can walk it.
import { Ground } from "../src/ground.mjs";
import { compose, nameless } from "../src/kits.mjs";
import { delvesOf } from "../src/delve.mjs";
import { toBox } from "../../walkable-tests/world/src/geometry.js";

const KITS = ["medieval", "old-country", "mesoamerica", "frontier", "victorian", "future-west"], GRID = 7, OUT = 650, MOST = 14_000;
export const landWith = (kit, seed, relief) => { const parts = nameless(compose({ kit, relief }), seed); return new Ground(parts.recipe, seed, parts.wild, new Set(), delvesOf(kit, "en")); };

/** Whether somebody can walk so far from a spot that they are plainly not shut in, trying every way there is. */
export function isOpenFrom(g, from, out = OUT) {
  const start = [Math.round(from[0] / GRID), Math.round(from[1] / GRID)], seen = new Set([start.join()]), open = [start];
  // A creek can be waded, and its bridges are narrower than these steps. It is cliffs, lakes and walls that could shut anybody in.
  const clear = (p) => !g.isCliff(p) && !g.isUnder(p) && !g.around(p).buildings.some((b) => toBox(b, p) < 0.5);
  // The nearest first to getting away, which finds the way out quickly where there is one.
  const gap = ([i, j]) => Math.hypot(i * GRID - from[0], j * GRID - from[1]);
  // A path may squeeze through where these steps would not, so whoever stands by one has all of it to set out from.
  for (const w of g.around(from).ways) if (w.points.some((p) => gap(p.map((v) => v / GRID)) < 12)) for (const p of w.points) open.push(p.map((v) => Math.round(v / GRID)));
  while (open.length && seen.size < MOST) {
    let k = open.length - 1; for (let n = Math.max(0, open.length - 60); n < open.length; n++) if (gap(open[n]) > gap(open[k])) k = n;
    const [i, j] = open.splice(k, 1)[0]; if (gap([i, j]) > out) return true;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const id = `${i + a},${j + b}`; if (seen.has(id)) continue; seen.add(id);
      if ([0.34, 0.67, 1].every((t) => clear([(i + a * t) * GRID, (j + b * t) * GRID]))) open.push([i + a, j + b]);
    }
  }
  return false;
}

/** Goes over the mountain country of one world. Gives { hexes, ways, spots, faults }. */
export function survey(kit, seed, relief, most) {
  const g = landWith(kit, seed, relief), w = g.wild, out = { hexes: 0, ways: 0, spots: 0, faults: [] }, no = (why) => out.faults.push(`${kit}/${seed}/${relief}: ${why}`);
  for (let ring = 3; ring < 22 && out.hexes < most; ring++) for (let q = -ring; q <= ring; q++) for (let r = -ring; r <= ring && out.hexes < most; r++) {
    const id = `${q},${r}`; if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) !== ring || w.isHome(id) || !w.high(id).isHigh) continue;
    const h = g.hex(id); if (!h.paths.length && (q * 7 + r) % 3) continue; out.hexes++;
    for (const c of h.creek) for (let i = 1; i < c.points.length; i++) if (c.points[i][2] > c.points[i - 1][2] + 0.011) { no(`water climbs in ${id}`); break; }
    for (const y of [...h.paths, ...h.built.tracks]) { out.ways++; for (let i = 1; i < y.points.length; i++) { const p = y.points[i].map((v, k) => (v + y.points[i - 1][k]) / 2); if (g.isCliff(p)) no(`a cliff on ${y.id}`); } }
    const doors = [...h.built.buildings, ...(h.built.delves ?? [])].map((b) => [b.id, g.door(b)]), all = [...doors, ...h.built.places.map((p) => [p.id, p.at]), ...(h.hub && h.paths.length ? [["the hub", h.hub]] : [])];
    for (const [name, at] of doors) if (!g.isClear(at)) no(`the door of ${name} is shut in`);
    for (const [name, at] of all) { out.spots++; if (!isOpenFrom(g, g.settle(at))) no(`nobody can walk away from ${name} in ${id}`); }
  }
  return out;
}

if (process.argv[1]?.endsWith("peaks.mjs")) {
  const [first = 1, many = 6, most = 12] = process.argv.slice(2).map(Number), sum = { hexes: 0, ways: 0, spots: 0, faults: [] };
  for (let seed = first; seed < first + many; seed++) { const one = survey(KITS[seed % KITS.length], seed, seed % 3 ? "some" : "many", most); for (const k of ["hexes", "ways", "spots"]) sum[k] += one[k]; sum.faults.push(...one.faults); }
  console.log(`${many} worlds, ${sum.hexes} mountain hexes, ${sum.ways} ways, ${sum.spots} doors, places and hubs: ${sum.faults.length} faults`); sum.faults.slice(0, 12).forEach((x) => console.log(`  ${x}`));
}

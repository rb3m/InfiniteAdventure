// Test L's part for code: node tests/boxes.mjs <first> <last>      No model calls.
// In every region: each key opens one thing, is in one place, and can be come by without the lock it opens.
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { entryFor } from "../eye/shapes.js";
import { Ground } from "../src/ground.mjs";
import { Holding, holdingFaults } from "../src/holding.mjs";
import { content } from "./check.mjs";

export function region(seed) {
  const g = new Ground(content.recipe, seed), h = new Holding(g, content.holding, seed), bad = [], keys = {}, count = { pieces: 0, boxes: 0, empty: 0, things: 0, locked: 0, inBoxes: 0, hidden: 0 };
  const where = [];
  for (const b of g.buildings) {
    const { pieces, hidden } = h.of(b), again = new Holding(g, content.holding, seed).of(b);
    if (JSON.stringify(again) !== JSON.stringify({ pieces, hidden })) bad.push(`${b.id} is filled differently the second time`);
    if (new Set(pieces.map((p) => p.id)).size !== pieces.length) bad.push(`${b.id} has two pieces of one name`);
    for (const p of pieces) {
      count.pieces++;
      if (!p.rule && (p.things.length || p.key)) bad.push(`the ${p.kind} does not open and yet holds something`);
      if (!p.rule) continue;
      count.boxes++; if (!p.things.length) count.empty++;
      count.things += p.things.length;
      if (new Set(p.things).size !== p.things.length) bad.push(`${p.id} holds a thing twice`);
      if (p.key) { count.locked++; if (keys[p.key]) bad.push(`${p.key} opens two things`); keys[p.key] = { room: p.room, building: b.id, id: p.id }; }
      for (const t of p.things) if (t.startsWith("the key of ")) { count.inBoxes++; where.push({ key: t, building: b.id, isLocked: Boolean(p.key) }); }
    }
    for (const x of hidden) { count.hidden++; where.push({ key: x.kind, building: b.id, isLocked: false }); if (!g.rooms(b).some((r) => r.id === x.room)) bad.push(`${x.kind} is hidden nowhere`); if (!(x.hard >= 1 && x.hard <= 3)) bad.push(`${x.kind} can never be found`); }
    // The names of door keys must stay apart from these.
    for (const l of g.links(b)) if (keys[`the key of the ${l.kind} at the ${b.kind}`]) bad.push(`a door and a chest share a key at the ${b.kind}`);
  }
  for (const [key, lock] of Object.entries(keys)) {
    const at = where.filter((w) => w.key === key);
    if (at.length !== 1) bad.push(`${key} is in ${at.length} places`);
    else if (at[0].isLocked) bad.push(`${key} is locked in`);
    else if (at[0].building !== lock.building) bad.push(`${key} is in another building`);
  }
  for (const w of where) if (!keys[w.key]) bad.push(`${w.key} opens nothing`);
  return { seed, bad, count };
}

if (isMainThread && process.argv[1]?.endsWith("boxes.mjs")) {
  const [first, last] = process.argv.slice(2).map(Number), seeds = Array.from({ length: last - first + 1 }, (_, i) => first + i), crew = 8;
  const wrong = holdingFaults(content.holding, (kind) => entryFor(content.things, kind)); if (wrong.length) console.log(wrong.join("\n"));
  const all = (await Promise.all(Array.from({ length: crew }, (_, n) => new Promise((done, fail) => { const w = new Worker(new URL(import.meta.url), { workerData: seeds.filter((_, i) => i % crew === n) }); w.on("message", done); w.on("error", fail); })))).flat();
  const bad = all.flatMap((r) => r.bad.map((x) => `seed ${r.seed}: ${x}`)), sum = {}; for (const r of all) for (const [k, v] of Object.entries(r.count)) sum[k] = (sum[k] ?? 0) + v;
  console.log(bad.slice(0, 12).join("\n") || "nothing lost, doubled or locked in with its own key");
  console.log(`${all.length} regions, ${bad.length} faults. A region has on average ${Object.entries(sum).map(([k, v]) => `${k} ${(v / all.length).toFixed(1)}`).join(", ")}`);
  process.exitCode = bad.length || wrong.length ? 1 : 0;
} else if (workerData) parentPort.postMessage(workerData.map(region));

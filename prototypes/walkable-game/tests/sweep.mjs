// Plays many worlds without a model:  node tests/sweep.mjs <first> <last> [steps]
// Each world is also saved and reloaded half way, and played twice to see that it comes out the same.
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { content, faults, wander } from "./check.mjs";
import { Game } from "../src/game.mjs";

async function world(seed, steps) {
  const bad = [], count = { refused: 0, news: 0, moves: 0, done: 0, told: 0, visits: 0 };
  const first = await wander(seed, steps, (g, i) => {
    const found = faults(g);
    if (i === Math.floor(steps / 2)) {
      const again = new Game(content, 0, JSON.parse(JSON.stringify(g.toSave())));
      if (JSON.stringify(again.toSave()) !== JSON.stringify(g.toSave()) || faults(again).length) found.push("saving and loading changed the game");
    }
    return found;
  });
  if (first.found.length) bad.push(`seed ${seed}, step ${first.step}: ${first.found.slice(0, 3).join("; ")}`);
  const second = await wander(seed, steps, () => []);
  if (!first.found.length && JSON.stringify(first.g.S) !== JSON.stringify(second.g.S)) bad.push(`seed ${seed}: the same choices gave another story`);
  const { S } = first.g;
  count.refused = first.refused; count.news = S.journal.length; count.moves = S.events.filter((e) => e.who !== "you").length;
  count.done = Object.values(S.factions).filter((f) => f.done).length; count.told = S.story.length; count.visits = Object.values(S.factions).reduce((n, f) => n + f.asked, 0);
  return { bad, count };
}

if (isMainThread) {
  const [first, last, steps = 40] = process.argv.slice(2).map(Number), seeds = Array.from({ length: last - first + 1 }, (_, i) => first + i), crew = 8, started = Date.now();
  const all = (await Promise.all(Array.from({ length: crew }, (_, n) => new Promise((done, fail) => { const w = new Worker(new URL(import.meta.url), { workerData: { seeds: seeds.filter((_, i) => i % crew === n), steps } }); w.on("message", done); w.on("error", fail); })))).flat();
  const bad = all.flatMap((r) => r.bad), sum = {};
  for (const { count } of all) for (const [k, v] of Object.entries(count)) sum[k] = (sum[k] ?? 0) + v;
  console.log(bad.slice(0, 12).join("\n") || "no broken promise");
  console.log(`${seeds.length} worlds, ${steps} moves each, played twice: ${bad.length} broken. Totals: ${JSON.stringify(sum)}. ${Math.round((Date.now() - started) / 1000)} s`);
  process.exitCode = bad.length ? 1 : 0;
} else {
  const out = [];
  for (const seed of workerData.seeds) { try { out.push(await world(seed, workerData.steps)); } catch (error) { out.push({ bad: [`seed ${seed} crashed: ${error.stack.split("\n").slice(0, 3).join(" ")}`], count: {} }); } }
  parentPort.postMessage(out);
}

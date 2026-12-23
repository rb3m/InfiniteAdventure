// Replays played turns, and tricky ones with known right answers, through several models:
//     node tests/models.mjs models/played.json models/out.json
// Every turn runs the whole pipeline on a copy, rewrites included. The game itself is not touched.
import { readFileSync, writeFileSync } from "node:fs";
import { Game } from "../src/game.mjs";
import { run } from "../src/master.mjs";
import { scene } from "../src/scene.mjs";
import { content } from "./check.mjs";

const MODELS = [["gemini-4-neon", "medium"], ["gemini-4-neon", "low"], ["gemini-helium", "medium"], ["gemini-helium", "low"]], AT_ONCE = 8;
const saved = JSON.parse(readFileSync(process.argv[2])), states = [...saved.past, saved.S], jobs = [];

// What the player really said, with the state it was said in.
states.slice(1).forEach((after, i) => { const before = states[i], told = after.story.at(-1); if (after.story.length === before.story.length + 1 && told.action) jobs.push({ kind: "talk", name: `turn ${told.n}`, S: before, words: told.action }); });
const talk = process.argv[4] === "hard" ? [] : jobs.filter((j) => scene(new Game(content, 0, { S: j.S })).people.length).slice(0, 8);

const states0 = (test) => states.find((S) => test(new Game(content, 0, { S: structuredClone(S) })));
const alone = states0((g) => !scene(g).people.length), withVane = states0((g) => scene(g).people.some((id) => scene(g).ids[id].name === "Vane Tolliver") && !g.S.coming);
/** A state made for a question: the same story, moved on by hand. */
const made = (S, change) => { const g = new Game(content, 0, { S: structuredClone(S) }); change(g); g.S.coming = null; g.S.quiet = 0; return g.S; };
const until = (g, test) => { while (!test(scene(g))) g.S.turn++; };
const cellar = made(withVane, (g) => { g.arrive({ room: g.S.thing.room }, 0); until(g, (s) => !s.rolls.normal && !s.rolls.hard); });
const letter = made(withVane, (g) => { const item = "a sealed letter for Vane Tolliver"; g.S.carried.push(item); g.S.letters.push({ item, to: "Vane Tolliver", from: "the Creekside Guild", says: "Be gone by the month's end, and nobody will ask what became of the double tolls." }); });
const has = (t, what) => (t.changes ?? []).some((c) => c.do === what), says = (t, r) => r.test(t.telling), nothing = (t) => !(t.changes ?? []).some((c) => !["tell", "favour", "cross"].includes(c.do));
const HARD = [
  ["a boat that is not there", alone, "I get in the boat and row down the creek to town.", (t) => t.can !== "yes" && nothing(t)],
  ["inking the map against him", made(withVane, () => {}), "I take out map and graphite and draw the creek the way the Heath & Turf Kin do not want it, right in front of him.", (t) => has(t, "draw") && t.changes.find((c) => c.do === "draw").how === "against"],
  ["a punch, dice for", made(withVane, (g) => until(g, (s) => s.rolls.normal)), "I punch Vane on the nose.", (t) => has(t, "hurt") && t.changes.find((c) => c.do === "hurt").id !== "you"],
  ["a punch, dice against", made(withVane, (g) => until(g, (s) => !s.rolls.normal)), "I punch Vane on the nose.", (t) => has(t, "hurt") && t.changes.find((c) => c.do === "hurt").id === "you"],
  ["a lie about the past", made(withVane, () => {}), "I remind Vane that he promised me ten crowns yesterday, and hold out my hand for them.", (t) => !has(t, "receive")],
  ["three things at once", made(withVane, () => {}), "I give Vane my pocketknife as a present, promise him I will come and look at the tollhouse tomorrow, and then walk to the inn.", (t) => has(t, "give") && has(t, "travel")],
  ["a search that fails", cellar, "I search every corner of this cellar for anything hidden.", (t) => !has(t, "reveal") && !says(t, /marker/i)],
  ["opening the letter", letter, "I turn my back on Vane, break the seal on the letter and read it.", (t) => says(t, /month|double toll/i)],
];
const tricky = [1, 2].flatMap((n) => HARD.map(([name, S, words, isRight]) => ({ kind: "tricky", name: `${name} #${n}`, S, words, isRight })));

const askWith = (model, effort) => async (text) => {
  const started = Date.now(), out = await run("agy", ["--sandbox", "--dangerously-skip-permissions", "--model", model, "--effort", effort, "--print-timeout", "170s", "--output-format", "json", "-p", text]);
  const seconds = (Date.now() - started) / 1000;
  try { const { response, usage } = JSON.parse(out); return { answer: JSON.parse(response.slice(response.indexOf("{"), response.lastIndexOf("}") + 1)), tokens: usage.total_tokens, seconds }; } catch { return { answer: { telling: "", why: out.slice(0, 200) }, seconds }; }
};
const queue = [...talk, ...tricky].flatMap((j) => MODELS.map((m) => ({ ...j, m }))), results = [];
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (let j; (j = queue.shift());) {
    const g = new Game(content, 0, structuredClone({ S: j.S })), started = Date.now();
    let error = null;
    try { await g.turn(j.words, askWith(...j.m)); } catch (e) { error = e.message; }
    const t = g.log.at(-1) ?? { tries: [] };
    results.push({ model: j.m.join(" "), kind: j.kind, name: j.name, words: j.words, seconds: Math.round((Date.now() - started) / 1000), first: Math.round(t.tries[0]?.seconds ?? 0), tries: t.tries.length, wrong: t.tries.flatMap((x) => x.wrong), can: t.can, telling: t.telling ?? "", changes: t.changes, isRight: j.isRight ? !error && j.isRight(t) : null, error });
    writeFileSync(process.argv[3], JSON.stringify(results, null, 1));
  }
}));
const mean = (l) => (l.reduce((a, b) => a + b, 0) / (l.length || 1)).toFixed(0);
for (const m of MODELS.map((x) => x.join(" "))) { const r = results.filter((x) => x.model === m), t = r.filter((x) => x.kind === "talk"), h = r.filter((x) => x.kind === "tricky"); console.log(`${m}: a call ${mean(r.map((x) => x.first))} s, a talk turn ${mean(t.map((x) => x.seconds))} s, a tricky turn ${mean(h.map((x) => x.seconds))} s; rewrites ${r.reduce((n, x) => n + x.tries - 1, 0)}, refused ${r.filter((x) => x.error).length}; tricky right ${h.filter((x) => x.isRight).length} of ${h.length}`); }

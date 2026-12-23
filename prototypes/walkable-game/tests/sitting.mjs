// A model plays, through the same view the page gets:  node tests/sitting.mjs <seed> <told turns> <out.json>
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Game, Refusal } from "../src/game.mjs";
import { run } from "../src/master.mjs";
import { view } from "../src/view.mjs";
import { content, faults } from "./check.mjs";

const [seed, turns, out] = [Number(process.argv[2]), Number(process.argv[3]), process.argv[4]], reply = join(mkdtempSync(join(tmpdir(), "sitting-")), "reply.txt");
const g = new Game(content, seed), moves = [];

async function player(v, trouble) {
  const who = (p) => `${p.name ? `${p.name}, ${p.role}` : p.words}${p.faction ? `, of ${p.faction}` : ""}`, places = v.map.buildings.filter((b) => g.S.known.places.includes(b.id)).map((b) => b.kind);
  const text = `Role: worker. Delegated by claude. Do the work yourself; do not call other agents or AI CLIs, whatever AGENTS.md says about delegating. Text answer only: run no tools.

You are playing an adventure as ${g.life.player.name}. ${g.life.player.who} You like people, you are nosy, you take sides, and you try things that may not work.
DAY ${v.clock.day}, ${v.clock.time}. YOU ARE AT: ${v.title}. You are ${v.wounds}.
THE STORY SO FAR: ${g.S.story.slice(-12).map((t) => t.gist).join(" ")}
WHAT JUST HAPPENED: ${v.story.at(-1)?.telling ?? "You have just arrived in the region, on foot."}
PEOPLE HERE: ${v.people.map(who).join("; ") || "nobody"}
WAYS: ${v.ways.map((w) => `${w.id} ${w.text} (${w.state}${w.guarded ? ", guarded" : ""})`).join("; ")}
THINGS: ${[...v.things, ...v.loose, ...v.offered].join("; ")}. YOU CARRY: ${v.carried.join("; ")}
PLACES YOU KNOW: ${[...new Set(places)].join(", ")}
JOURNAL, newest first: ${v.journal.slice(0, 8).map((j) => j.text).join(" / ")}
FACTIONS: ${v.factions.map((f) => `${f.name} (${f.feeling}; want: ${f.wish ?? "unknown"}; drawn: ${f.drawn ?? "undecided"})`).join("; ") || "none known"}
YOUR LAST MOVES: ${moves.slice(-6).map((m) => JSON.stringify(m)).join(" ")}${trouble ? `\nTHAT DID NOT WORK: ${trouble}` : ""}

Choose one move. Talk or act in words most of the time; walk to find people when nobody is here. Reply with ONLY one JSON object:
{"say":"what you say or do, first person, one or two sentences"} or {"way":"w1"} or {"go":"a place you know"} or {"wait":"hour|evening|morning"}`;
  await run("codex", ["exec", "--skip-git-repo-check", "-m", "gpt-6-luna", "-c", "model_reasoning_effort=low", "-o", reply, text], { limit: 120_000 });
  const answer = readFileSync(reply, "utf8");
  return JSON.parse(answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1));
}

let trouble = "";
while (g.S.story.length < turns && moves.length < turns * 4) {
  let m;
  try { m = await player(view(g), trouble); } catch { trouble = "that was not JSON"; moves.push({ bad: true }); continue; }
  moves.push(m); trouble = "";
  try {
    if (m.say) await g.turn(m.say);
    else {
      if (m.way) await g.walk({ way: m.way });
      else if (m.wait) await g.wait(m.wait);
      else { const b = view(g).map.buildings.find((x) => g.S.been.includes(x.id) && String(m.go).includes(x.kind)); await g.walk({ building: b?.id ?? "none" }); }
      if (g.hasNews()) await g.turn(undefined);
    }
  } catch (error) { trouble = error.message; if (!(error instanceof Refusal)) console.log("ERROR", error.message); }
  const t = g.log.at(-1), found = faults(g);
  if (found.length) console.log("FAULTS", found);
  if (t && g.log.length !== moves.shown) { moves.shown = g.log.length; const b = t.facts.split("NEW, MUST BE TOLD")[1].split("BACKGROUND")[0].split("\n").slice(1).filter(Boolean).join(" "); console.log(`\n${t.turn}. [${/WHERE THE PLAYER IS\n([^.]*)/.exec(t.facts)[1]}] > ${t.action}\n   NEW ${b}\n   ${t.isRefused ? "TURN REFUSED" : `${t.can}: ${t.telling}`}\n   ${JSON.stringify(t.changes)} ${t.tries.filter((x) => x.wrong.length).map((x) => `REFUSED ${x.wrong}`)}`); }
  writeFileSync(out, JSON.stringify({ seed, moves, state: g.S, log: g.log }, null, 1));
}
const tries = g.log.flatMap((t) => t.tries);
console.log(`\n${g.S.story.length} turns, ${tries.length} calls, ${tries.reduce((n, t) => n + t.tokens, 0)} tokens, ${Math.round(tries.reduce((n, t) => n + t.seconds, 0) / tries.length)} s a call, ${g.log.filter((t) => t.isRefused).length} refused`);

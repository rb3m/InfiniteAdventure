// Fights played by code alone, with the game's own dice rules: node tests/fights.mjs [how many]
// Says how often the player wins, by Might, weapon and opponent. No model calls.
import { random } from "../../walkable-tests/world/src/geometry.js";
import { blow, chance } from "../src/fight.mjs";

const TOTAL = Number(process.argv[2] ?? 10_000), WHO = { weak: 10, able: 14, dangerous: 18 }, WITH = { "bare hands": 0, handy: 2, "real weapon": 4 }, MIGHTS = [1, 4, 5, 7, 10];
/** The player strikes every turn until somebody is down. */
export function fight(rng, might, edge, need) {
  let them = 0, me = 0, turns = 0;
  while (them < 2 && me < 3) { const r = blow(rng.whole(1, 20), might - me + edge, need); them += r.them; me += r.you; turns++; }
  return { isWon: them >= 2, me, turns };
}
const kinds = MIGHTS.flatMap((m) => Object.keys(WITH).flatMap((w) => Object.keys(WHO).map((o) => [m, w, o]))), each = Math.ceil(TOTAL / kinds.length), rng = random("fights"), won = {};
let turns = 0;
for (const [m, w, o] of kinds) { let n = 0; for (let i = 0; i < each; i++) { const r = fight(rng, m, WITH[w], WHO[o]); n += r.isWon; turns += r.turns; } won[`${m}/${w}/${o}`] = n / each; }
const pc = (x) => `${Math.round(x * 100)}%`.padStart(5), faults = [];
console.log(`${each * kinds.length} fights, ${(turns / each / kinds.length).toFixed(1)} turns each. One blow lands / the whole fight is won:`);
for (const m of MIGHTS) for (const w of Object.keys(WITH)) console.log(`Might ${String(m).padStart(2)}, ${w.padEnd(11)} ${Object.keys(WHO).map((o) => `${o} ${pc(chance(m + WITH[w], WHO[o]))} /${pc(won[`${m}/${w}/${o}`])}`).join("   ")}`);
const mean = (test) => { const list = Object.entries(won).filter(([k]) => test(k.split("/"))).map(([, v]) => v); return list.reduce((a, b) => a + b, 0) / list.length; };
const rises = (list, what) => { for (let i = 1; i < list.length; i++) if (!(list[i] > list[i - 1])) faults.push(`${what} does not matter`); };
rises(Object.keys(WHO).reverse().map((o) => mean(([, , x]) => x === o)), "how strong they are"); rises(Object.keys(WITH).map((w) => mean(([, x]) => x === w)), "a better weapon"); rises(MIGHTS.map((m) => mean(([x]) => +x === m)), "Might");
for (const [k, v] of Object.entries(won)) if (v === 0) faults.push(`${k} is hopeless`);
console.log(faults.length ? faults.join("\n") : "stronger people win more often, a better weapon helps, Might helps, and nothing is hopeless"); process.exitCode = faults.length ? 1 : 0;

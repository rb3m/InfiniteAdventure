// Whole worlds full of other peoples, held to every promise a world has: node tests/peoples-worlds.mjs 1 20     No model calls.
import { ARCHETYPES, bareWorld, combined, draftOf, finished } from "../src/creation.mjs";
import { Game } from "../src/game.mjs";
import { settleTowns } from "../src/casts.mjs";
import { view } from "../src/view.mjs";
import { worldFaults } from "../serve.mjs";
import { faults } from "./check.mjs";

const [from = 1, to = 20] = process.argv.slice(2).map(Number), count = {}, bad = [];
for (let seed = from; seed <= to; seed++) {
  const ids = [ARCHETYPES[seed % ARCHETYPES.length].id], d = draftOf({ archetypes: ids, language: seed % 2 ? "en" : "es", peoples: 1 + (seed % 10) }), made = combined(ids, seed), whole = finished(made, d, bareWorld(made, d, seed), null, null, seed), g = new Game(whole, seed), no = (x) => bad.push(`${seed} ${ids}: ${x}`);
  for (const x of [...worldFaults(whole), ...faults(g)]) no(x);
  const home = g.first.people, others = home.filter((p) => p.people); if (!others.length || others.length === home.length) no(`${others.length} of ${home.length} in the first town`);
  if (new Set(home.map((p) => p.name)).size !== home.length) no("two of one name");
  for (const p of home) { const f = view(g) && g.person(p.name); if (p.people && !whole.peoples.list.some((x) => x.id === f.people)) no(`${p.name} is of no people here`); count[p.people ?? "human"] = (count[p.people ?? "human"] ?? 0) + 1; }
  // A saved story opens as it was.
  const again = new Game(whole, seed, JSON.parse(JSON.stringify(g.toSave()))); if (JSON.stringify(again.first.people) !== JSON.stringify(home)) no("others after a save");
  settleTowns(again);
}
console.log(from, to, JSON.stringify(count), bad.length ? `\n${bad.join("\n")}` : "no faults"); process.exit(bad.length ? 1 : 0);

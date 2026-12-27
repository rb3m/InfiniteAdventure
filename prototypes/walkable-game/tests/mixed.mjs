// Five worlds mixed out of the kits, to walk about in: node tests/mixed.mjs     Then http://127.0.0.1:6881/walk, and so on to 6885.
// Nothing here calls a model: whatever is said is answered with one stand-in line. Nothing is kept: each starts afresh in town.
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeServer, worldFaults } from "../serve.mjs";
import { Game } from "../src/game.mjs";
import { worldOf } from "../src/kits.mjs";

const FIRST_PORT = 6881, STREET = 24, WORLDS = [
  [{ kit: "frontier" }, 11],
  [{ kit: "old-country" }, 12],
  [{ kit: "frontier", mix: { houses: "old-country" } }, 13],
  [{ kit: "old-country", mix: { houses: "frontier", names: "frontier" } }, 14],
  [{ kit: "old-country", mix: { clothes: "frontier", goods: "frontier" }, also: ["saloon", "jailhouse", "bank"] }, 15],
];
const answer = { needs: [], can: "yes", why: "", telling: "Nobody answers: this is a world to look at, with no game master in it.", gist: "Nothing came of it.", changes: [] };

for (const [i, [made, seed]] of WORLDS.entries()) {
  const parts = worldOf(made, seed), wrong = worldFaults(parts), port = FIRST_PORT + i;
  if (wrong.length) throw new Error(wrong.join("\n"));
  const g = new Game(parts, seed), b = g.ground.buildings.find((x) => x.kind === parts.story.gather), [p, q] = b.dir, folder = mkdtempSync(join(tmpdir(), "mixed-"));
  g.S.min = 1440 + 660; g.arrive({ at: g.ground.settle([b.at[0] + q * STREET, b.at[1] - p * STREET]) }, 0); g.S.coming = null; g.S.pending = []; g.past = [];
  writeFileSync(join(folder, "game.json"), JSON.stringify(g.toSave()));
  const server = await makeServer({ folder, port, seed, parts, painter: { want() {}, file: () => join(folder, "none") }, ask: async () => ({ answer }) });
  server.listen(port, "127.0.0.1", () => console.log(`http://127.0.0.1:${port}/walk  ${parts.recipe.kinds.town.name}, ${JSON.stringify(made)}`));
}

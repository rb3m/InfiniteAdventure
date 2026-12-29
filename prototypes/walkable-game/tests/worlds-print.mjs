// What worlds are, in a few letters each, so that two versions of the code can be compared: node tests/worlds-print.mjs 1 40 > before.txt
// Every kind of world, its people, two towns further out, whoever is met on the road, and all the game keeps. No model calls.
import { createHash } from "node:crypto";
import { ARCHETYPES, bareWorld, combined, draftOf, finished, worldPrompt } from "../src/creation.mjs";
import { plainFolk } from "../src/casts.mjs";
import { Game } from "../src/game.mjs";
import { appear } from "../src/road.mjs";

const [from = 1, to = 40] = process.argv.slice(2).map(Number), hash = (x) => createHash("sha256").update(typeof x === "string" ? x : JSON.stringify(x)).digest("hex").slice(0, 12);
for (let seed = from; seed <= to; seed++) {
  const ids = [ARCHETYPES[seed % ARCHETYPES.length].id, ...(seed % 3 ? [] : [ARCHETYPES[(seed * 7) % ARCHETYPES.length].id])], d = draftOf({ archetypes: [...new Set(ids)], language: seed % 4 ? "en" : "es", dials: { violence: seed % 11, magic: (seed * 3) % 11 }, wishes: "a quiet place" });
  const made = combined(d.archetypes, seed), bare = bareWorld(made, d, seed), whole = finished(made, d, bare, null, null, seed), g = new Game(whole, seed), { wild } = g.ground, towns = [];
  for (let r = 6; r < 40 && towns.length < 2 && !g.ground.closed; r++) for (const id of [`${r},0`, `0,${r}`, `${r},${-r}`]) if (towns.length < 2 && !wild.isHome(id) && wild.isTown(id) && wild.kind(id) === "town") towns.push(plainFolk(g, id));
  const start = hash(g.S), met = []; for (let n = 0; n < 3; n++) { g.S.coming = null; if (g.S.road) g.S.road.now = null; if (g.S.node.at && appear(g, [g.S.node.at[0] - 3, g.S.node.at[1]])) met.push(g.S.road.people.at(-1)); }
  // What a draft is made of may gain a new part, so what it says is compared, and not how it is kept.
  const { draft, ...rest } = whole.made;
  console.log(seed, d.archetypes.join("+"), d.language, `world ${hash({ ...whole, made: rest })} prompt ${hash(worldPrompt(d, bare))} game ${start} towns ${towns.length} ${hash(towns)} road ${met.length} ${hash(met)}`);
}

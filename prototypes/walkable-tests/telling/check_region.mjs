// Runs test E's checker on a region made from another recipe: node check_region.mjs <recipe> <first> <last>
import fs from "node:fs";
import { check } from "../world/check.mjs";
import { groundAt } from "../world/src/sketch.js";
import { World } from "../world/src/world.js";
const recipe = JSON.parse(fs.readFileSync(process.argv[2])), [first, last] = process.argv.slice(3).map(Number);
let bad = 0;
for (let s = first; s <= last; s++) {
  try {
    const w = new World(recipe, s).whole(), found = check(w, (p) => groundAt(w.sketch, p));
    if (found.length) { bad++; console.log(s, found.slice(0, 2).join(" | ")); }
  } catch (e) { bad++; console.log(s, e.message); }
}
console.log(`${first}-${last}: ${bad} broken`);

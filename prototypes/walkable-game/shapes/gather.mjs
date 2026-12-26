// Puts everything written so far into data/things.json, which the game reads:  node shapes/gather.mjs
import { readFileSync, writeFileSync } from "node:fs";
import * as T from "../../mallard-walk/vendor/three.module.js";
import { shaper } from "../eye/shapes.js";
import { lookFaults } from "./write.mjs";
const read = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url))).things, { faults } = shaper(T), bare = (k) => k.replace(/^(an?|the) /i, "");
const recipes = {}, looks = {}, out = {}, say = [];
for (const f of ["second.json", "third.json", "chosen.json"]) for (const x of read(f)) { if (x.recipe) recipes[bare(x.thing)] = x.recipe; if (x.look) looks[bare(x.thing)] = x.look; }
recipes["door key"] ??= { stuff: "iron", colour: "#6d6a66", stain: "#7a4a2a", wear: 0.35, parts: [{ op: "rod", path: [[-2, 0.5, 0], [-3.6, 0.5, 1.5], [-5, 0.5, 0], [-3.6, 0.5, -1.5]], closed: true, thick: 0.35 }, { op: "rod", path: [[-2, 0.5, 0], [5.5, 0.5, 0]], thick: [0.45, 0.38] }, { op: "turned", profile: [[0.45, 0], [0.75, 0.15], [0.75, 0.5], [0.45, 0.65]], turn: [0, 0, 90], at: [-1.2, 0.5, 0] }, { op: "plate", outline: [[3.4, 0], [3.4, 2], [4.1, 2], [4.1, 1.2], [4.6, 1.2], [4.6, 2], [5.3, 2], [5.3, 0]], thick: 0.35, at: [0, 0.32, 0] }] };
for (const k of new Set([...Object.keys(recipes), ...Object.keys(looks)])) {
  const wrong = recipes[k] ? faults(recipes[k]) : ["no recipe"], bad = lookFaults(looks[k]);
  if (wrong.length || bad.length) say.push(`${k}: ${[...wrong, ...bad].join("; ")}`);
  out[k] = { ...(wrong.length ? {} : { recipe: recipes[k] }), ...(bad.length ? {} : { look: looks[k] }) };
}
// Things whose names vary with the story are drawn and described like their kind.
writeFileSync(new URL("../data/things.json", import.meta.url), JSON.stringify({ like: [["^key of ", "door key"], ["\\bletter\\b", "sealed letter"]], things: out }, null, 1));
console.log(`${Object.keys(out).length} things, ${Object.values(out).filter((x) => x.recipe).length} with a shape, ${Object.values(out).filter((x) => x.look).length} with a look`); for (const s of say) console.log("-", s);

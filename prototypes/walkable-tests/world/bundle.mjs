// Folds the generator and the recipe into one page that opens by itself: node bundle.mjs
import fs from "node:fs";
const read = (f) => fs.readFileSync(new URL(f, import.meta.url), "utf8");
// Each file keeps its own names; only what it exports is shared.
export const code = ["geometry", "sketch", "inside", "hex", "world"].map((f) => {
  const text = read(`src/${f}.js`), names = [...text.matchAll(/^export (?:const|function|class) (\w+)/gm)].map((m) => m[1]);
  return `const { ${names.join(", ")} } = (() => {\n${text.replace(/^import .*\n/gm, "").replace(/^export /gm, "")}\nreturn { ${names.join(", ")} };\n})();`;
}).join("\n");
fs.writeFileSync(new URL("maps.html", import.meta.url), read("viewer.html").replace("/*CODE*/", () => code).replace("/*RECIPE*/null", () => read("recipe.json")));
fs.writeFileSync(new URL("prints.js", import.meta.url), `${code}\nconst recipe = ${read("recipe.json")};\nfor (let s = 1; s <= 8; s++) (globalThis.print ?? console.log)(s + " " + fingerprint(new World(recipe, s).whole()));\n`);

// Whichever file of the game is read first, it loads. They lean on each other in circles, and one constant in the wrong place breaks that.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { readdirSync } from "node:fs";
import test from "node:test";
import { promisify } from "node:util";

const src = new URL("../src/", import.meta.url), run = promisify(execFile), AT_ONCE = 4;
test("every file can be the first to load", async () => {
  const files = readdirSync(src).filter((f) => f.endsWith(".mjs")), bad = [];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let f = files.shift(); f; f = files.shift()) await run(process.execPath, ["-e", `import(${JSON.stringify(new URL(f, src).href)}).catch((e) => { console.error(e.message); process.exit(1); })`]).catch((e) => bad.push(`${f}: ${e.stderr.trim()}`)); }));
  assert.deepEqual(bad, []);
});

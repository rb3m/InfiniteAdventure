// How agy is called: node --test tests/master.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { agyArgs } from "../src/master.mjs";

test("agy is sandboxed, may use no tool that has a permission, and is never told to skip them", () => {
  const args = agyArgs("the prompt"), after = (flag) => args[args.indexOf(flag) + 1];
  assert.ok(args.includes("--sandbox") && !args.some((a) => /skip-permissions/.test(a)));
  assert.equal(after("--mode"), "auto");
  assert.equal(args.at(-1), "the prompt");
  const { permissions, allowNonWorkspaceAccess } = JSON.parse(readFileSync(after("--settings")));
  assert.equal(allowNonWorkspaceAccess, false);
  assert.deepEqual(permissions.allow ?? [], []);
  for (const tool of ["command", "write_file", "read_file", "read_url", "execute_url", "download_url", "mcp"]) assert.ok(permissions.deny.includes(`${tool}(*)`), tool);
});

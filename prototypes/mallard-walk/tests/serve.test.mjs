import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { readFileSync } from "node:fs";
import { buildLayout } from "../src/layout.js";
import { makeServer } from "../tools/serve.mjs";

const world = JSON.parse(readFileSync(new URL("../worlds/city/world.json", import.meta.url)));
const [gate] = buildLayout(world).doors, viewer = { x: gate.x - 1.2, z: gate.z, yaw: -Math.PI / 2 };
const hosts = [];
let folder, server, port, answers = [], prompts = [];

const ask = async (text) => { prompts.push(text); const next = answers.shift(); return typeof next === "function" ? next() : next; };
// Plain http rather than fetch, which will not let a test forge these headers.
const send = (path, body, headers = {}, method = "POST") => new Promise((done, fail) => {
  const text = typeof body === "string" ? body : JSON.stringify({ world: "city", ...body });
  const call = request({ port, host: "127.0.0.1", path, method, headers: { "content-type": "application/json", origin: `http://${hosts[0]}`, host: hosts[0], ...headers } }, async (reply) => {
    let all = ""; for await (const part of reply) all += part;
    done({ status: reply.statusCode, body: all.startsWith("{") ? JSON.parse(all) : all });
  });
  call.on("error", fail).end(method === "POST" ? text : undefined);
});
const openIt = { narration: "The gate shrieks open.", summary: "You opened the gate.", changes: [{ op: "open", id: gate.id }] };

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "mallard-test-"));
  server = makeServer({ folder, ask, hosts });
  await new Promise((ready) => server.listen(0, "127.0.0.1", ready));
  ({ port } = server.address());
  hosts.push(`localhost:${port}`);
});
after(async () => { server.close(); await rm(folder, { recursive: true }); });

test("a turn is played, kept on disk, remembered in the next prompt, and undone", async () => {
  prompts = []; answers = [openIt, { narration: "You listen.", summary: "You listened.", changes: [] }];
  const first = await send("/turn", { action: "turn the key", viewer });
  assert.equal(first.status, 200);
  assert.deepEqual(first.body.changes, [{ op: "open", id: gate.id }]);
  assert.match(prompts[0], new RegExp(`${gate.id} .*SHUT`));
  assert.equal(JSON.parse(await readFile(join(folder, "city.story.json"))).log.length, 1);

  await send("/turn", { action: "listen", viewer });
  assert.match(prompts[1], new RegExp(`${gate.id} .*open`));
  assert.match(prompts[1], /You opened the gate/);
  assert.equal((await send("/undo", {})).body.log.length, 1);
  assert.deepEqual((await send("/undo", {})).body, { changes: [], log: [] });
});

test("a false claim is sent back once, and the corrected telling is the one kept", async () => {
  prompts = []; answers = [{ narration: "You shut the gate.", changes: [{ op: "close", id: gate.id }] }, { narration: "It is shut already.", changes: [] }];
  const { body } = await send("/turn", { action: "shut the gate", viewer });
  assert.equal(prompts.length, 2);
  assert.match(prompts[1], /already shut/);
  assert.equal(body.log.at(-1).narration, "It is shut already.");
  await send("/undo", {});
});

test("a claim that is false twice changes nothing", async () => {
  const lie = { narration: "The kiosk flies off.", changes: [{ op: "remove", id: "kiosk_1" }] };
  answers = [lie, lie];
  assert.deepEqual((await send("/turn", { action: "throw the kiosk", viewer })).body.changes, []);
  await send("/undo", {});
});

test("a game master that fails leaves the story as it was", async () => {
  answers = [() => { throw new Error("agy fell over"); }];
  const error = console.error; console.error = () => {};
  assert.equal((await send("/turn", { action: "wait", viewer })).status, 500);
  console.error = error;
  answers = [{ changes: [] }];
  assert.equal((await send("/turn", { action: "wait", viewer })).status, 502);
  assert.deepEqual((await send("/story", {})).body.log, []);
});

test("only one turn at a time", async () => {
  let release; answers = [() => new Promise((done) => { release = () => done(openIt); })];
  const slow = send("/turn", { action: "open it", viewer });
  while (!release) await new Promise((r) => setTimeout(r, 5));
  assert.equal((await send("/turn", { action: "me too", viewer })).status, 409);
  release();
  assert.equal((await slow).status, 200);
  await send("/undo", {});
});

test("other web pages, odd requests and stray paths are turned away before agy is called", async () => {
  prompts = [];
  const turn = { action: "open it", viewer };
  assert.equal((await send("/turn", turn, { origin: "https://example.com" })).status, 403);
  assert.equal((await send("/turn", turn, { origin: "" })).status, 403);
  assert.equal((await send("/turn", turn, { host: "evil.test" })).status, 403);
  assert.equal((await send("/turn", turn, { "content-type": "text/plain" })).status, 415);
  assert.equal((await send("/turn", { ...turn, world: "../../etc" })).status, 400);
  assert.equal((await send("/turn", { ...turn, viewer: { x: 999, z: 0, yaw: 0 } })).status, 400);
  assert.equal((await send("/turn", { action: "x".repeat(5000), viewer })).status, 413);
  assert.equal((await send("/constructor", {})).status, 404);
  assert.equal((await send("/..%2f..%2fPackage.swift", "", {}, "GET")).status, 404);
  assert.equal((await send("/stories/..%2f..%2f..%2f.claude/launch.json", "", {}, "GET")).status, 404);
  assert.equal(prompts.length, 0);
});

// Keeping copies of a server's saves, and putting one back: node --test tests/ops.test.mjs
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { execFileSync } from "node:child_process";
import { symlinkSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Accounts } from "../src/accounts.mjs";
import { makeServer } from "../serve.mjs";
import { backUp as here, copies, restore, sendAbroad, wrongWith } from "../ops/backup.mjs";

/** Both copies, as the daily one makes them, but in one program. */
const backUp = async (saves, { second, ...more } = {}) => { const name = await here(saves, more); if (second) await sendAbroad(saves, name, second, more); return { name, second: Boolean(second) || null }; };
const at = (day, minute = 0) => new Date(Date.UTC(2027, 0, day, 4, 30 + minute));
function shelf() {
  const root = mkdtempSync(join(tmpdir(), "copies-")), saves = join(root, "saves"), second = join(root, "second"), put = (path, x) => { mkdirSync(join(saves, path, ".."), { recursive: true }); writeFileSync(join(saves, path), typeof x === "string" ? x : JSON.stringify(x), { mode: 0o600 }); };
  put("accounts.json", { people: [1] }); put("first-door.txt", "a link"); put("sessions.json", {}); put("telemetry.token", "a token"); put("sessions.json.77-1.new", "half a session"); put("stories/s1/link.json", { world: "w1" }); put("stories/s1/world.json", { a: 1 }); put("stories/s1/game.json", { S: { turn: 7 } }); put("worlds/w1/basis.json", {}); put("worlds/w1/portraits/1/ana.jpg", "a picture");
  return { root, saves, second, put, turn: () => JSON.parse(readFileSync(join(saves, "stories/s1/game.json"), "utf8")).S.turn, end: () => rmSync(root, { recursive: true, force: true }) };
}

test("a copy is all of it, here and on the second disk, and nobody else can read the one here", async () => {
  const x = shelf(); try {
    const { name, second } = await backUp(x.saves, { second: x.second, now: at(1) }); assert.equal(name, "20270101-0430Z"); assert.equal(second, true); const to = join(x.root, "backups", name);
    for (const f of ["accounts.json", "stories/s1/game.json", "worlds/w1/portraits/1/ana.jpg"]) assert.equal(readFileSync(join(to, f), "utf8"), readFileSync(join(x.saves, f), "utf8")); const sent = execFileSync("tar", ["-tzf", join(x.second, `${name}.tar.gz`)], { encoding: "utf8" }); assert.ok(sent.includes("accounts.json") && !/session|first-door|token|\.new/.test(sent), sent); assert.ok(existsSync(join(to, "sessions.json")) && !existsSync(join(to, "sessions.json.77-1.new"))); assert.equal(statSync(join(to, "accounts.json")).mode & 0o077, 0); assert.equal(statSync(join(x.root, "backups")).mode & 0o077, 0);
    assert.deepEqual(await copies(x.saves, x.second), { here: [name], second: [name] }); assert.equal((await backUp(x.saves, { now: at(1) })).name, `${name}-2`, "two in one minute are two");
  } finally { x.end(); }
});

test("only the last fourteen days are kept, and nothing that is not a copy is ever thrown away", async () => {
  const x = shelf(); try {
    mkdirSync(join(x.root, "backups/mine"), { recursive: true }); mkdirSync(x.second); writeFileSync(join(x.second, "holiday.tar.gz"), "x"); for (let d = 1; d <= 17; d++) await backUp(x.saves, { second: x.second, now: at(d) });
    const { here, second } = await copies(x.saves, x.second); assert.equal(here.length, 14); assert.equal(second.length, 14); assert.equal(here[0], "20270104-0430Z"); assert.ok(existsSync(join(x.root, "backups/mine")) && existsSync(join(x.second, "holiday.tar.gz")));
  } finally { x.end(); }
});

test("the program itself runs, also through a link to its folder, and a second disk that is not there is said while the copy here is made", () => {
  const x = shelf(); try {
    symlinkSync(fileURLToPath(new URL("../ops", import.meta.url)), join(x.root, "ops")); const go = (...words) => { try { return execFileSync(process.execPath, [join(x.root, "ops/backup.mjs"), x.saves, ...words], { encoding: "utf8", stdio: "pipe", env: { ...process.env, WALKABLE_SECOND: "/Volumes/No Such Disk/Backups" } }); } catch (error) { return `${error.stdout}${error.stderr}`; } };
    assert.match(go(), /NOT on the second disk: .*is not there/); assert.ok(!existsSync("/Volumes/No Such Disk")); assert.match(go("--list"), /^\d{8}-\d{4}Z {2}here$/m); const note = JSON.parse(readFileSync(join(x.root, "backup.json"), "utf8")); assert.equal(note.second, false); assert.match(go("--here-only"), /Z(-2)?$/m);
  } finally { x.end(); }
});

test("a save with a fault in it pushes no good copy out", async () => {
  const x = shelf(); try { await backUp(x.saves, { now: at(1) }); x.put("stories/s1/game.json", "{ half"); assert.match(await wrongWith(x.saves), /cannot be read/); await assert.rejects(backUp(x.saves, { now: at(2), keep: 1 }), /not whole/); rmSync(join(x.saves, "stories/s1/game.json")); await assert.rejects(backUp(x.saves, { now: at(2), keep: 1 }), /no save/); x.put("stories/s1/game.json", {}); rmSync(join(x.saves, "worlds/w1/basis.json")); await assert.rejects(backUp(x.saves, { now: at(2), keep: 1 }), /world of stories.s1 is not in it/); rmSync(x.saves, { recursive: true }); mkdirSync(x.saves); await assert.rejects(backUp(x.saves, { now: at(2), keep: 1 }), /nothing to copy/); assert.equal(await wrongWith(join(x.root, "backups/20270101-0430Z"), ["accounts.json", "stories/s9/game.json"]), "stories/s9/game.json is not in it"); assert.deepEqual((await copies(x.saves)).here, ["20270101-0430Z"]); } finally { x.end(); }
});

test("a copy is put back from either disk, and what was there is kept", async () => {
  const x = shelf(); try {
    const { name } = await backUp(x.saves, { second: x.second, now: at(1) }); x.put("stories/s1/game.json", { S: { turn: 50 } }); const { aside } = await restore(x.saves, name, { now: at(2) }); assert.equal(x.turn(), 7); assert.equal(JSON.parse(readFileSync(join(aside, "stories/s1/game.json"), "utf8")).S.turn, 50);
    x.put("stories/s1/game.json", { S: { turn: 60 } }); rmSync(join(x.root, "backups", name), { recursive: true }); await assert.rejects(restore(x.saves, name, { second: x.second, now: at(3), isFree: async () => false }), /running/); assert.equal(x.turn(), 60); await restore(x.saves, name, { second: x.second, now: at(3) }); assert.equal(x.turn(), 7); assert.ok(!existsSync(join(x.saves, "first-door.txt")) && !existsSync(join(x.saves, "sessions.json")), "no way in is left lying on the other disk"); assert.equal(statSync(join(x.saves, "accounts.json")).mode & 0o077, 0); assert.equal(readdirSync(x.root).filter((n) => /before/.test(n)).length, 2);
    for (const bad of ["20270109-0430Z", "../saves", "", "mine"]) await assert.rejects(restore(x.saves, bad, { second: x.second })); assert.equal(x.turn(), 7);
  } finally { x.end(); }
});

test("an empty server has a door and nothing else, says that it is up, tells its administrator of the last copy, and ends when it is told to", async () => {
  const root = mkdtempSync(join(tmpdir(), "server-")), folder = join(root, "saves"); mkdirSync(folder); try {
    const port = 6896, s = await makeServer({ folder, port, hosts: ["game.example.test:8445"], accounts: await Accounts.open(folder), ask: async () => { throw new Error("nothing asks here"); }, painter: { want() {}, file: () => "/nowhere" } }); await new Promise((done) => { s.listen(port, "127.0.0.1", done); });
    const at = `http://localhost:${port}`, link = readFileSync(join(folder, "first-door.txt"), "utf8").trim(); assert.match(link, /^https:\/\/game\.example\.test:8445\/door#join=/, "the link is one that works from outside"); assert.deepEqual(await (await fetch(`${at}/health`)).json(), { ok: true });
    for (const p of ["/stories.json", "/house.json", "/state"]) assert.equal((await fetch(at + p)).status, 401);
    const joined = await fetch(`${at}/door/join`, { method: "POST", headers: { origin: at, "content-type": "application/json" }, body: JSON.stringify({ token: link.split("=").at(-1), name: "Tester", password: "only for this test" }) }), headers = { cookie: joined.headers.get("set-cookie").split(";")[0] }, get = async (p) => (await fetch(at + p, { headers })).json();
    assert.deepEqual(await get("/stories.json"), []); assert.deepEqual(await get("/worlds.json"), []); assert.equal((await get("/house.json")).backup, null);
    const note = async (days, second) => { writeFileSync(join(root, "backup.json"), JSON.stringify({ name: "x", at: new Date(Date.now() - days * 86_400_000).toISOString(), second, why: "/Volumes/Secret" })); const { backup } = await get("/house.json"); assert.deepEqual(Object.keys(backup), ["at", "isLate", "second"]); return [backup.isLate, backup.second]; };
    assert.deepEqual([await note(0, true), await note(1, false), await note(3, true)], [[false, true], [false, false], [true, true]]);
    await s.finish(); await assert.rejects(fetch(`${at}/health`));
  } finally { rmSync(root, { recursive: true, force: true }); }
});

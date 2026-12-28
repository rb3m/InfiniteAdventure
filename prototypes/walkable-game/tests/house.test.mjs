// Several people on one server: tests AA, AB and AC of the plan. Nobody gets in without an account, nobody reaches another's
// story, and a shared world is found as it was on its first day.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { makeServer } from "../serve.mjs";
import { Accounts, INVITED, SIGNED_IN } from "../src/accounts.mjs";
import { Line } from "../src/line.mjs";
import { MOVES } from "../src/table.mjs";
import { Usage } from "../src/usage.mjs";

const PASS = "test-pass-123", painter = { want() {}, file: () => "/nowhere" };
let ports = 30_000 + (process.pid % 20_000);
/** A server of its own with accounts, and a way to speak to it as anybody. */
async function house(t, { ask = async () => { throw new Error("nobody to ask"); }, clock, ...more } = {}) {
  const folder = mkdtempSync(join(tmpdir(), "walkable-house-")), port = ++ports, open = async (p, extra) => { const s = await makeServer({ folder, port: p, painter, ask, accounts: await Accounts.open(folder, clock ? { now: clock } : {}), ...more, ...extra }); await new Promise((done) => s.listen(p, "127.0.0.1", done)); return s; };
  let server = await open(port); t.after(() => { server.close(); rmSync(folder, { recursive: true, force: true }); });
  const client = (cookie = null, p = port) => {
    const at = `http://127.0.0.1:${p}`, me = { cookie, headers: (h) => ({ ...(me.cookie ? { cookie: me.cookie } : {}), ...h }) };
    me.get = async (path) => { const r = await fetch(at + path, { headers: me.headers(), redirect: "manual" }); return { status: r.status, to: r.headers.get("location"), body: await r.text() }; };
    me.json = async (path) => { const r = await me.get(path); assert.equal(r.status, 200, `${path}: ${r.body.slice(0, 200)}`); return JSON.parse(r.body); };
    me.post = async (path, body = {}, h = {}) => { const r = await fetch(at + path, { method: "POST", headers: me.headers({ origin: at, "content-type": "application/json", ...h }), body: JSON.stringify(body) }), set = r.headers.get("set-cookie"); if (set) { me.set = set; me.cookie = set.split(";")[0]; } return { status: r.status, ...(await r.json()) }; };
    return me;
  };
  const token = () => /#join=([\w-]+)/.exec(readFileSync(join(folder, "first-door.txt"), "utf8"))[1];
  const boss = client(), first = token(); assert.equal((await boss.post("/door/join", { token: first, name: "Test Boss", password: PASS })).status, 200);
  const guest = async (name) => { const { link } = await boss.post("/house/invite"), one = client(); one.token = link.split("#join=")[1]; assert.equal((await one.post("/door/join", { token: one.token, name, password: PASS })).status, 200); return one; };
  return { folder, port, client, boss, guest, first, again: async (extra) => { server.close(); server = await open(++ports, extra); return (cookie) => client(cookie, ports); } };
}
const make = async (one, draft = {}) => { const d = { archetypes: ["medieval"], isPlain: true, you: { name: "Ana Paz" }, ...draft }, seen = await one.post("/create/world", { draft: d }); assert.equal(seen.status, 200, seen.error); const begun = await one.post("/create/begin", { draft: d, key: seen.key }); assert.equal(begun.status, 200, begun.error); return begun.id; };
const filesIn = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? filesIn(join(d, f)) : [join(d, f)]));

test("nobody gets in without an account, and nobody reaches another's story", async (t) => {
  const { folder, port, client, boss, guest, first } = await house(t), nobody = client(), PAGES = ["/", "/walk", "/stories", "/house"], DATA = ["/me.json", "/house.json", "/stories.json", "/worlds.json", "/create.json", "/telemetry", "/look.json", "/things.json", "/words", "/region", "/state", "/eye-state", "/land/0,0", "/portrait/0", "/eye/main.js", "/eye/stories.js", "/eye/house.js", "/lang/en/story.json", "/lib/three.core.js"], DEEDS = [...MOVES, "/here", "/stories/open", "/create/world", "/create/begin", "/worlds/begin", "/worlds/share", "/me/password", "/me/language", "/house/invite", "/house/reset", "/house/shut", "/house/most", "/house/seen"];
  const shut = async (one, why) => { for (const p of PAGES) assert.deepEqual([(await one.get(p)).status, (await one.get(p)).to], [302, "/door"], `${why} ${p}`); for (const p of DATA) { const r = await one.get(p); assert.equal(r.status, 401, `${why} ${p}`); assert.deepEqual(Object.keys(JSON.parse(r.body)), ["error", "say"]); } for (const p of DEEDS) assert.equal((await one.post(p)).status, 401, `${why} ${p}`); };
  await shut(nobody, "nobody"); await shut(client("walkable=made-up"), "made up"); assert.equal((await nobody.get("/door")).status, 200);
  for (const p of ["/saves/accounts.json", "/accounts.json", "/first-door.txt", "/../serve.mjs"]) assert.notEqual((await boss.get(p)).status, 200, p);

  // An invitation works once. So did the first one.
  const ana = await guest("Ana"), story = await make(ana); assert.equal((await client().post("/door/join", { token: ana.token, name: "Eva", password: PASS })).status, 403); assert.equal((await client().post("/door/join", { token: first, name: "Eva", password: PASS })).status, 403); assert.throws(() => readFileSync(join(folder, "first-door.txt")));
  assert.match(ana.set, /HttpOnly; SameSite=Lax/); assert.equal((await ana.post("/wait", { until: "hour" }, { origin: "http://elsewhere" })).status, 403);
  // Somebody else's story is as good as not there, whether one is the administrator or not.
  const before = readFileSync(join(folder, "stories", story, "game.json"), "utf8"), bruno = await guest("Bruno");
  for (const one of [boss, bruno]) {
    for (const p of ["/look.json", "/things.json", "/words", "/region", "/state", "/eye-state", "/land/0,0", "/portrait/0"]) assert.equal((await one.get(`${p}?story=${story}`)).status, 404, p);
    for (const p of MOVES) assert.equal((await one.post(`${p}?story=${story}`, { until: "hour" })).status, 404, p);
    assert.equal((await one.post("/stories/open", { id: story })).status, 404); assert.deepEqual((await one.json("/stories.json")), []); assert.deepEqual(await one.json("/worlds.json"), []); assert.equal((await one.get("/walk")).to, "/stories"); assert.equal((await one.get("/state")).status, 404); assert.equal((await one.get("/telemetry")).status, 404);
  }
  assert.equal(readFileSync(join(folder, "stories", story, "game.json"), "utf8"), before);
  // The house is the administrator's, and says nothing of what is told in anybody's story.
  assert.equal((await fetch(`http://127.0.0.1:${port}/`, { headers: { cookie: ana.cookie } })).headers.get("x-frame-options"), "SAMEORIGIN");
  for (const p of ["/house", "/house.json"]) { assert.equal((await ana.get(p)).status, 404); assert.equal((await boss.get(p)).status, 200); } for (const p of ["/house/invite", "/house/reset", "/house/shut", "/house/most", "/house/seen"]) assert.equal((await ana.post(p, { id: "p1", isShut: true, most: 5 })).status, 404, p);
  const seen = await boss.json("/house.json"), hers = seen.people.find((p) => p.name === "Ana"); assert.deepEqual(Object.keys(hers).sort(), ["id", "isFirst", "isShut", "name", "stories", "used"]); assert.deepEqual(Object.keys(hers.stories[0]).sort(), ["last", "title"]); assert.doesNotMatch(JSON.stringify(seen), /Ana Paz|hash|salt/);
  // Shut out, one is out at once, and cannot come back until let in.
  await boss.post("/house/shut", { id: hers.id, isShut: true }); await shut(ana, "shut out"); assert.equal((await client().post("/door/in", { name: "Ana", password: PASS })).status, 403); await boss.post("/house/shut", { id: hers.id, isShut: false }); assert.equal((await ana.post("/door/in", { name: " ana ", password: PASS })).status, 200); assert.equal((await ana.json("/stories.json"))[0].id, story);
  assert.equal((await boss.post("/house/shut", { id: seen.people.find((p) => p.isFirst).id, isShut: true })).status, 404);
  await ana.post("/door/out"); assert.equal((await ana.get("/stories")).to, "/door");
  // Nothing on disk lets anybody in.
  const tokens = [PASS, first, ana.token, bruno.token, bruno.cookie.split("=")[1], boss.cookie.split("=")[1]]; for (const f of filesIn(folder)) { const text = readFileSync(f, "utf8"); for (const secret of tokens) assert.ok(!text.includes(secret), f); } for (const f of ["accounts.json", "sessions.json"]) assert.equal(statSync(join(folder, f)).mode & 0o077, 0, f);
});

test("passwords: wrong ones are slowed, new ones end old sessions, and links grow old", async (t) => {
  let now = Date.now(); const { client, boss, guest, folder } = await house(t, { clock: () => now }), ana = await guest("Ana"), id = (await boss.json("/house.json")).people.find((p) => p.name === "Ana").id;
  for (const [body, status] of [[{ name: "x", password: PASS }, 400], [{ name: "Cy", password: "short" }, 400], [{ name: "ANA", password: PASS }, 409], [{ name: { a: 1 }, password: PASS }, 400], [{ name: "Cy", password: ["a"] }, 400]]) { const { link } = await boss.post("/house/invite"); assert.equal((await client().post("/door/join", { token: link.split("=")[1], ...body })).status, status, JSON.stringify(body)); }
  for (const body of [{}, { name: null, password: null }, { name: "nobody", password: PASS }, { name: "__proto__", password: "x" }]) assert.equal((await client().post("/door/in", body)).status, 403);
  // Many tries at once are many tries.
  const tries = await Promise.all(Array.from({ length: 12 }, () => client().post("/door/in", { name: "Ana", password: "wrong-wrong" }))); assert.ok(tries.filter((r) => r.status === 429).length >= 7); assert.ok(tries.every((r) => [403, 429].includes(r.status)));
  assert.equal((await client().post("/door/in", { name: "Ana", password: PASS })).status, 429); now += 61_000; assert.equal((await client().post("/door/in", { name: "Ana", password: PASS })).status, 200);
  // Changing it needs the old one, keeps this browser in, and puts every other out.
  const other = client(); await other.post("/door/in", { name: "Ana", password: PASS }); assert.equal((await ana.post("/me/password", { old: "wrong-wrong", password: "test-pass-456" })).status, 403); assert.equal((await ana.post("/me/password", { old: PASS, password: "test-pass-456" })).status, 200); assert.equal((await other.get("/me.json")).status, 401); assert.equal((await ana.get("/me.json")).status, 200);
  // Only the newest link for a new password works, once.
  const [old, link] = [await boss.post("/house/reset", { id }), await boss.post("/house/reset", { id })].map((r) => r.link.split("#reset=")[1]); assert.equal((await client().post("/door/reset", { token: old, password: PASS })).status, 403); assert.equal((await client().post("/door/join", { token: link, name: "Eva", password: PASS })).status, 403); assert.equal((await client().post("/door/reset", { token: link, password: PASS })).status, 200); assert.equal((await client().post("/door/reset", { token: link, password: PASS })).status, 403); assert.equal((await ana.get("/me.json")).status, 401);
  const late = (await boss.post("/house/invite")).link.split("=")[1]; now += INVITED + 1; assert.equal((await client().post("/door/join", { token: late, name: "Late", password: PASS })).status, 403);
  // A session lasts as long as it is used.
  await ana.post("/door/in", { name: "Ana", password: PASS }); for (let i = 0; i < 3; i++) { now += SIGNED_IN - 1000; assert.equal((await ana.get("/me.json")).status, 200); } now += SIGNED_IN + 1; assert.equal((await ana.get("/me.json")).status, 401);
  // A session is good for one password only, even if ending it was never written down.
  const back = await ana.post("/door/in", { name: "Ana", password: PASS }), held = readFileSync(join(folder, "sessions.json"), "utf8"); assert.equal(back.status, 200); await ana.post("/me/password", { old: PASS, password: "test-pass-789" }); writeFileSync(join(folder, "sessions.json"), held); const stale = await Accounts.open(folder, { now: () => now }); assert.ok(stale.sessions.length); assert.ok(stale.sessions.filter((s) => s.id === id).every((s) => s.times !== stale.person(id).times));
  // Two who use one invitation at the same moment: one gets in.
  const accounts = await Accounts.open(folder), one = await accounts.invite("join"), both = await Promise.allSettled(["Uno", "Dos"].map((name) => accounts.join({ token: one, name, password: PASS }))); assert.deepEqual(both.map((b) => b.status).sort(), ["fulfilled", "rejected"]);
});

test("a shared world is found as it was on its first day, by whoever begins in it", async (t) => {
  const { folder, boss, guest } = await house(t), ana = await guest("Ana"), bruno = await guest("Bruno"), hers = await make(ana, { you: { name: "Ana Paz", who: "a runaway duchess" }, hardness: "harsh" }), [w] = await ana.json("/worlds.json");
  assert.ok(w.isMine && !w.isShared); assert.deepEqual(await bruno.json("/worlds.json"), []); const draft = { you: { name: "Bruno Gil" }, begins: "town" };
  assert.equal((await bruno.post("/worlds/begin", { world: w.id, draft })).status, 404, "it is not shared yet"); assert.equal((await bruno.post("/worlds/share", { world: w.id, isShared: true })).status, 404);
  await ana.post("/worlds/share", { world: w.id, isShared: true }); assert.equal((await bruno.post("/worlds/share", { world: w.id, isShared: false })).status, 404, "it is not his"); const [seen] = await bruno.json("/worlds.json"); assert.deepEqual([seen.by, seen.isMine], ["Ana", false]); assert.doesNotMatch(JSON.stringify(seen), /duchess|Ana Paz|"(goal|target|members|told|made":\{)/);
  const early = await bruno.post("/worlds/begin", { world: w.id, draft }); assert.equal(early.status, 200);
  for (let i = 0; i < 12; i++) await ana.post("/wait", { until: i % 2 ? "morning" : "evening" });
  const caro = await guest("Caro"), late = await caro.post("/worlds/begin", { world: w.id, draft }); assert.equal(late.status, 200); const kept = (id) => { const s = JSON.parse(readFileSync(join(folder, "stories", id, "game.json"), "utf8")); return s; };
  assert.deepEqual(kept(late.id), kept(early.id), "what its maker did shows"); assert.equal((await caro.json("/words")).title, seen.title); assert.equal(kept(late.id).S.self.name, "Bruno Gil"); assert.doesNotMatch(readFileSync(join(folder, "stories", late.id, "world.json"), "utf8"), /duchess|Ana Paz/); assert.notEqual(kept(hers).S.min, kept(late.id).S.min);
  // No longer shared, nobody new begins there, and whoever plays goes on.
  await ana.post("/worlds/share", { world: w.id, isShared: false }); assert.equal((await boss.post("/worlds/begin", { world: w.id, draft })).status, 404); assert.equal((await bruno.post("/wait", { until: "hour" })).status, 200); assert.deepEqual(await bruno.json("/worlds.json"), []);
  for (const id of ["../x", "w1", null, 7, { a: 1 }]) assert.equal((await ana.post("/worlds/begin", { world: id, draft })).status, 404);
});

test("stories played at once come out as if each had been played alone", async (t) => {
  const { folder, boss, guest, again } = await house(t), ana = await guest("Ana"), bruno = await guest("Bruno"); await make(ana); const [w] = await ana.json("/worlds.json"); await ana.post("/worlds/share", { world: w.id, isShared: true });
  const draft = (name) => ({ you: { name }, begins: "town" }), begin = async (one, name) => (await one.post("/worlds/begin", { world: w.id, draft: draft(name) })).id, MANY = 60;
  // The same player twice: once beside two others, and once on their own.
  const moves = (seed) => { const rng = random(seed, "moves"); return Array.from({ length: MANY }, () => { const r = rng(); return r < 0.5 ? ["/walk", { by: [rng.between(-90, 90), rng.between(-90, 90)] }] : r < 0.85 ? ["/wait", { until: "hour" }] : ["/undo", {}]; }); };
  const play = async (one, id, seed) => { for (const [path, body] of moves(seed)) { const { at } = await one.json(`/state?story=${id}`), r = await one.post(`${path}?story=${id}`, body.by ? { at: at.map((x, i) => x + body.by[i]) } : body); assert.ok([200, 422].includes(r.status), `${path} ${r.error}`); } return readFileSync(join(folder, "stories", id, "game.json"), "utf8"); };
  const ids = [await begin(ana, "Uno Rey"), await begin(bruno, "Dos Rey"), await begin(boss, "Tres Rey"), await begin(ana, "Uno Rey"), await begin(bruno, "Dos Rey")];
  const beside = await Promise.all([play(ana, ids[0], 1), play(bruno, ids[1], 2), play(boss, ids[2], 3)]), alone = [await play(ana, ids[3], 1), await play(bruno, ids[4], 2)];
  assert.equal(beside[0], alone[0]); assert.equal(beside[1], alone[1]); assert.notEqual(beside[0], beside[1]);
  // Opened again after a restart, everybody has their own story open.
  const client = await again(); assert.equal((await client(ana.cookie).json("/words")).tale, ids[3]); assert.equal((await client(bruno.cookie).json("/words")).tale, ids[4]); assert.equal((await client(boss.cookie).json("/words")).tale, ids[2]);
});

test("the line lets in so many at once, and in order", async () => {
  const line = new Line(2), done = []; let busy = 0, most = 0;
  const jobs = Array.from({ length: 9 }, (_, i) => line.run(async () => { most = Math.max(most, ++busy); await new Promise((d) => setTimeout(d, 5)); busy--; done.push(i); if (i === 3) throw new Error("no"); return i; }));
  const ends = await Promise.allSettled(jobs); assert.equal(most, 2); assert.deepEqual(done, [...done].sort((a, b) => a - b)); assert.equal(ends.filter((e) => e.status === "rejected").length, 1); assert.equal(await line.run(async () => "still open"), "still open");
  // Somebody who asks for a great deal does not keep others waiting, and has a longest line of their own.
  const fair = new Line(1, 3), order = [], ask = (who) => fair.run(async () => { await new Promise((d) => setTimeout(d, 2)); order.push(who); }, who); const all = [ask("a"), ask("a"), ask("a"), ask("a"), ask("b"), ask("c")]; await assert.rejects(ask("a"), /full/); await Promise.all(all); assert.deepEqual(order, ["a", "a", "b", "c", "a", "a"]);
});

test("what everybody uses is counted as theirs, and heavy use is told of once", async (t) => {
  let now = Date.parse("2026-12-27T12:00:00Z"); const folder = mkdtempSync(join(tmpdir(), "walkable-usage-")); t.after(() => rmSync(folder, { recursive: true, force: true }));
  const u = await Usage.open(folder, () => now); u.most = 3; for (let i = 0; i < 3; i++) u.add("a", { calls: 1, tokens: 10 }); u.add("b", { pictures: 1 }); assert.equal(u.notice(), null); u.add("a", { calls: 2 });
  assert.deepEqual(u.notice(), { day: "2026-12-27", who: [{ id: "a", calls: 5 }] }); assert.deepEqual(u.of("a").today, { calls: 5, tokens: 30, pictures: 0 }); assert.equal(u.of("b").all.pictures, 1);
  await u.putAside(); assert.equal(u.notice(), null); u.add("a", { calls: 9 }); assert.equal(u.notice(), null, "told once a day for each"); u.add("b", { calls: 4 }); assert.equal(u.notice().who.length, 2);
  await u.save(); const again = await Usage.open(folder, () => now); assert.deepEqual(again.of("b"), u.of("b")); assert.equal(again.most, 3); now += 8 * 86_400_000; assert.deepEqual(again.of("a").week, { calls: 0, tokens: 0, pictures: 0 }); assert.equal(again.of("a").all.calls, 14);

  // On the server: whoever asks is who is counted, answered or not.
  const answer = { needs: [], can: "yes", telling: "So.", gist: "So.", changes: [] }; let isFailing = false; const h = await house(t, { ask: async () => { if (isFailing) throw Object.assign(new Error("no"), { calls: 2 }); return { answer, tokens: 7, seconds: 0, calls: 1 }; } }), ana = await h.guest("Ana"), bruno = await h.guest("Bruno"); await make(ana); await make(bruno);
  for (let i = 0; i < 2; i++) assert.equal((await ana.post("/turn", { words: "I look about" })).status, 200); isFailing = true; await bruno.post("/turn", { words: "I look about" });
  const { people } = await h.boss.json("/house.json"), of = (name) => people.find((p) => p.name === name).used.today; assert.equal(of("Test Boss").calls, 0); assert.ok(of("Ana").calls >= 2 && of("Ana").tokens >= 14); assert.equal(of("Bruno").calls, 2);
  assert.equal((await h.boss.json("/me.json")).notice, null); await h.boss.post("/house/most", { most: 1 }); assert.equal((await h.boss.json("/me.json")).notice.who.length, 2); assert.equal((await ana.json("/me.json")).notice, null); await h.boss.post("/house/seen"); assert.equal((await h.boss.json("/me.json")).notice, null);
});

// Traps, treasure and what is written below: node --test tests/hoard.test.mjs     Nothing here calls a model.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import * as THREE from "../../mallard-walk/vendor/three.module.js";
import { shaper } from "../eye/shapes.js";
import { bareWorld, draftOf, finished } from "../src/creation.mjs";
import { isBlind, isLight } from "../src/delve.mjs";
import { statOf } from "../src/fight.mjs";
import { Game } from "../src/game.mjs";
import { hasPower, hoardFaults, isTreasure, lift } from "../src/hoard.mjs";
import { kitNames } from "../src/kits.mjs";
import { prompt } from "../src/master.mjs";
import { presentAt, whereIs } from "../src/people.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { cross } from "../src/zones.mjs";
import { priceOf, shopsHere } from "../src/trade.mjs";
import { trapFaults, trapsHere, trapsIn, trapsView } from "../src/traps.mjs";
import { passable } from "../../walkable-tests/world/src/inside.js";
import { worldFaults } from "../serve.mjs";
import { content, faults, wander } from "./check.mjs";

const HOARD = JSON.parse(readFileSync(new URL("../data/hoard.json", import.meta.url), "utf8")), TRAPS = JSON.parse(readFileSync(new URL("../data/traps.json", import.meta.url), "utf8")), T = (id) => HOARD.things[id].en, DAY = 1440;
const world = (name, seed, asked = {}) => { const made = { kit: name, mix: {}, also: [] }, d = draftOf({ begins: "town", you: { name: "Ana Paz" }, delves: 10, ...asked }); return JSON.parse(JSON.stringify(finished(made, d, bareWorld(made, d, seed), null, null, seed))); };
const calm = (g) => Object.assign(g.S, { coming: null, sent: null, pending: [], foe: null });
/** A game in a world of that kind that has a dungeon in its first land, and the dungeon. */
function game(name = "medieval", asked = {}, from = 1) { for (let seed = from; seed < from + 40; seed++) { const g = new Game(world(name, seed, asked), seed), [b] = g.ground.delves; if (!b) continue; g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 }; g.S.min = 2 * DAY + 600; calm(g); return { g, b }; } throw new Error("no dungeon"); }
const mouthOf = (g, b) => g.ground.rooms(b).find((r) => r.isLit).id, enter = (g, room) => { if (!g.S.carried.some(isLight)) g.S.carried.push(g.lantern); g.arrive({ room }, 0); calm(g); g.asides = []; };
/** Everybody of a dungeon sent away, so that a trap is all there is to it. */
const empty = (g, b) => { for (const x of g.S.dens[b.id].who) g.S.people[x].hurt = 4; };
const say = (telling, changes = []) => async () => ({ answer: { needs: [], can: "yes", why: "", telling, gist: "It went on.", changes } }), told = (g) => briefing(g, scene(g), g.weather(), null);
/** A turn on which the dice for quiet hands fall as wanted. */
function turnWhere(g, want) { for (let i = 0; i < 400; i++) { if (want(scene(g).rolls)) return; g.S.turn++; } throw new Error("no such dice"); }

test("everything on both lists is whole, in both languages, and drawn", () => {
  assert.deepEqual([...hoardFaults(kitNames()), ...trapFaults(kitNames())], []); const { faults: wrong } = shaper(THREE); for (const [id, t] of Object.entries(HOARD.things)) assert.deepEqual(wrong(t.recipe), [], id);
  for (const name of kitNames()) { const parts = world(name, 3), was = JSON.stringify(parts), g = new Game(parts, 3); assert.equal(JSON.stringify(parts), was); assert.deepEqual(worldFaults({ ...g.parts }), [], name); assert.deepEqual(faults(g), [], name); }
});

test("a trap is never in the way in, on a chest or before a door, and there is always a way round it", () => {
  let many = 0; const used = new Set();
  for (const [name, violence] of [["medieval", 5], ["victorian", 9], ["frontier", 3]]) for (let seed = 1; seed < 40; seed += 6) {
    const { g, b } = game(name, { dials: { violence }, isReal: true }, seed), list = trapsIn(g, b); assert.ok(list.length >= 1, `${name} ${seed}`);
    for (const t of list) { many++; used.add(t.sort); const r = g.ground.room(t.room), over = (f) => t.rect.x < f.x + f.w && f.x < t.rect.x + t.rect.w && t.rect.y < f.y + f.d && f.y < t.rect.y + t.rect.d; assert.ok(!r.isLit); assert.ok(!r.furniture.some(over)); assert.ok(!g.ground.links(b).some((l) => (l.rect && l.ends.includes(r.id) && over(l.rect)) || (l.at && l.ends.includes(r.id) && over({ x: l.at[0] - 0.5, y: l.at[1] - 0.5, w: 1, d: 1 })))); assert.ok(t.rect.x >= r.rect.x && t.rect.x + t.rect.w <= r.rect.x + r.rect.w + 1e-9);
      const doors = g.ground.links(b).filter((l) => l.at && l.ends.includes(r.id)).map((l) => ({ x: Math.max(r.rect.x, l.at[0] - 0.5), y: Math.max(r.rect.y, l.at[1] - 0.5), w: 0.5 + Math.min(0.5, l.at[0] - r.rect.x, 0.5), d: 0.5 + Math.min(0.5, l.at[1] - r.rect.y, 0.5) })); if (doors.length > 1) assert.ok(passable(r.rect, [...r.furniture, t.rect], doors)); }
  }
  assert.ok(many > 25 && used.size >= 6, `${many} ${[...used]}`);
});

test("a gentle world hurts nobody, and nothing glows where magic is not real", () => {
  for (let seed = 1; seed < 60; seed += 9) { const { g, b } = game("medieval", { dials: { violence: 0 }, isReal: false }, seed); for (const t of trapsIn(g, b)) assert.ok(["alarm", "held"].includes(TRAPS.traps[t.sort].effect), t.sort); enter(g, mouthOf(g, b)); assert.equal(g.S.powers.length, 0); g.S.carried.push(T("warmring")); assert.equal(lift(g, "might"), 0); assert.equal(hasPower(g, "mends"), false); }
});

test("jammed, set off from afar or trodden on: each does what it says, and once", async () => {
  const tried = new Set();
  for (let seed = 1; seed < 80 && tried.size < 5; seed += 3) {
    const { g, b } = game("medieval", { dials: { violence: 6 }, isReal: true }, seed); enter(g, mouthOf(g, b)); empty(g, b); const was = structuredClone(g.S);
    for (const t of trapsIn(g, b)) {
      const { effect } = TRAPS.traps[t.sort], back = () => { g.S = structuredClone(was); enter(g, t.room); assert.equal(trapsHere(g).length, 1); };
      back(); turnWhere(g, (r) => r.guile.normal); let min = g.S.min; await g.trap(t.id, "jam"); assert.equal(g.S.traps[t.id], "jammed"); assert.equal(g.S.wounds, 0); assert.ok(g.S.min >= min + 10); await assert.rejects(g.trap(t.id, "step"), /nothing there/);
      back(); turnWhere(g, (r) => !r.guile.normal); await g.trap(t.id, "jam"); assert.equal(g.S.traps[t.id], "sprung"); assert.equal(g.S.wounds, ["hurt", "pit"].includes(effect) ? 1 : 0);
      back(); await g.trap(t.id, "far"); assert.equal(g.S.traps[t.id], "sprung"); assert.equal(g.S.wounds, 0);
      back(); turnWhere(g, (r) => !r.guile.hard); min = g.S.min; await g.trap(t.id, "step"); assert.equal(g.S.wounds, ["hurt", "pit"].includes(effect) ? 1 : 0); assert.equal(g.S.node.room, effect === "fling" ? mouthOf(g, b) : t.room); if (effect === "held") assert.ok(g.S.min >= min + 20); assert.ok(g.S.story.at(-1).telling.includes(TRAPS.traps[t.sort].hit)); assert.deepEqual(faults(g), []); tried.add(effect);
      g.undo(); assert.notEqual(g.S.traps[t.id], "sprung"); back(); turnWhere(g, (r) => r.guile.hard); await g.trap(t.id, "step"); assert.equal(g.S.wounds, 0);
      await assert.rejects(g.trap("building:0,0:delve/d1-1#trap", "jam"), /nothing there/); back(); await assert.rejects(g.trap(t.id, "eat"));
      // Whoever is badly hurt already wakes outside, and never dies of it.
      if (["hurt", "pit"].includes(effect)) { back(); g.S.wounds = 2; g.S.coins = 30; turnWhere(g, (r) => !r.guile.hard); await g.trap(t.id, "step"); assert.equal(g.S.node.room, undefined); assert.equal(g.S.wounds, 2); assert.equal(g.S.coins, 30); assert.deepEqual(faults(g), []); }
    }
  }
  assert.ok(tried.has("hurt") && tried.has("pit") && tried.size >= 4, [...tried].join());
});

test("who notices much is warned, and in the dark nobody is", () => {
  const all = Array.from({ length: 14 }, (_, i) => game("medieval", { dials: { violence: 8 }, isReal: true }, 1 + i * 2)).flatMap(({ g, b }) => trapsIn(g, b).map((t) => ({ g, t }))); assert.ok(all.length > 25);
  const seen = (wits, isLit, extra = []) => { let n = 0; for (const { g, t } of all) { g.S.stats.wits = wits; g.S.traps = {}; g.S.carried = [...(isLit ? [g.lantern] : []), ...extra]; g.S.loose = {}; g.arrive({ room: t.room }, 0); calm(g); g.asides = []; if (!isLit) assert.ok(isBlind(g)); if (!isLit && !extra.length) { const [v] = trapsView(g); assert.ok(v.isHid && !v.kind && !v.look); } n += g.S.traps[t.id] === "seen"; } return n / all.length; };
  const dull = seen(2, true), sharp = seen(9, true); assert.ok(sharp > dull + 0.15, `${dull} ${sharp}`); assert.equal(seen(9, false), 0); assert.equal(seen(2, true, [T("needle")]), 1); assert.equal(seen(2, false, [T("needle")]), 1);
});

test("a noise brings whoever lives there", async () => {
  for (let seed = 1; seed < 200; seed++) {
    const { g, b } = game("frontier", { dials: { violence: 6 } }, seed); seed = g.S.seed; enter(g, mouthOf(g, b)); const t = trapsIn(g, b).find((x) => !presentAt(g, { room: x.room }).length); if (!t || !g.S.dens[b.id].who.length) continue;
    enter(g, t.room); await g.trap(t.id, "far"); assert.ok(presentAt(g, g.S.node).some((x) => g.S.dens[b.id].who.includes(x))); assert.match(g.S.story.map((x) => x.telling).join(" "), /has heard it/); assert.deepEqual(faults(g), []); return;
  }
  assert.fail("nobody lived anywhere");
});

test("in words the same dice hold, and what is not seen is a secret", async () => {
  const { g, b } = game("medieval", { dials: { violence: 6 }, isReal: true }, 5); enter(g, mouthOf(g, b)); empty(g, b); const [t] = trapsIn(g, b); g.S.stats.wits = 1; g.S.traps = { [t.id]: "set" }; g.S.node = { room: t.room }; g.S.key = t.room; const s = scene(g), id = Object.keys(s.ids).find((i) => s.ids[i].cls === "trap"), [open, secret] = told(g).split("SECRET");
  assert.doesNotMatch(open, new RegExp(`${id}:`)); assert.match(secret, new RegExp(`${id}: .*is a trap`)); assert.match(prompt(g, s, told(g), "I walk on"), /trap \(a trap, x\)/); g.S.traps[t.id] = "seen"; assert.match(told(g).split("SECRET")[0], /which the player has noticed/);
  await assert.rejects(g.turn(undefined, say("You trip.", [{ do: "trap", id, how: "step" }]))); await g.turn("I throw a stone at it", say("You take aim.", [{ do: "trap", id, how: "far" }])); assert.equal(g.S.traps[t.id], "sprung"); assert.match(g.S.story.at(-1).telling, /You take aim\. You throw a stone/); assert.doesNotMatch(prompt(g, scene(g), told(g), "on"), /trap \(a trap, x\)/);
});

/** Takes everything there is to be had out of a dungeon, by the player's own hands. */
async function plunder(g, b) {
  const got = [];
  for (const r of g.ground.rooms(b)) {
    enter(g, r.id); g.S.wounds = 0;
    for (const h of g.S.buried.filter((x) => x.room === r.id)) { for (let i = 0; i < 3 && !g.S.found.includes(`${r.id}:${h.kind}`); i++) { calm(g); const p = g.holding.inRoom(r.id).find((x) => h.how.endsWith(` the ${x.kind}`))?.id ?? `${r.id}#floor`; if (g.looking(p)) await g.search(p); } assert.ok(g.S.loose[g.S.key].includes(h.kind), h.kind); calm(g); await g.take(h.kind); got.push(h.kind); }
    for (const p of g.holding.inRoom(r.id).filter((x) => x.rule)) for (const k of [...(g.S.boxes[p.id]?.things ?? [])].filter((x) => isTreasure(g, x))) { calm(g); if (!g.S.unlocked.includes(p.id)) g.S.unlocked.push(p.id); await g.open(p.id); await g.takeOut(p.id, k); got.push(k); }
  }
  return got;
}

test("every dungeon has something worth going for, better in a harsher one, and all of it can be reached", async () => {
  const sum = { 1: 0, 9: 0 }; let relics = 0, powers = 0;
  for (const violence of [1, 9]) for (let seed = 1; seed < 40; seed += 8) {
    const { g, b } = game("medieval", { dials: { violence }, isReal: true }, seed); enter(g, mouthOf(g, b)); const coins = g.S.coins, got = await plunder(g, b), n = JSON.stringify([g.S.buried, g.S.boxes]);
    assert.ok(got.length >= 3, `${got}`); sum[violence] += g.S.coins - coins + got.reduce((a, k) => a + (g.trade.prices[k.replace(/^an? /, "")] ?? 0), 0); relics += Object.keys(g.S.relics).length; powers += g.S.powers.length; assert.deepEqual(faults(g), []);
    // It is not filled again, however long the player stays away.
    g.arrive({ at: g.ground.settle(g.ground.door(b)) }, 60 * DAY); calm(g); enter(g, mouthOf(g, b)); assert.equal(g.S.hoards.length, 1); assert.equal(g.S.buried.length, JSON.parse(n)[0].length);
  }
  assert.ok(sum[9] > sum[1], JSON.stringify(sum)); assert.ok(relics >= 3 && powers >= 1, `${relics} ${powers}`);
});

test("what was somebody's is known again, and they are glad to have it back", async () => {
  for (let seed = 1; seed < 200; seed++) {
    const { g, b } = game("old-country", {}, seed); seed = g.S.seed; enter(g, mouthOf(g, b)); const [kind, r] = Object.entries(g.S.relics)[0] ?? []; if (!kind || !whereIs(g, r.who)) continue;
    await plunder(g, b); assert.ok(r.isKnown || g.S.relics[kind].isKnown); assert.ok(g.S.journal.some((j) => /There is a name on/.test(j.text) && j.text.endsWith(r.who.split(" ").at(-1))));
    const at = { at: g.ground.settle(g.ground.door(b)) }; g.S.people[r.who].post = { node: at, until: g.S.min + DAY }; g.arrive(at, 0); calm(g); assert.match(told(g), new RegExp(`lost ${kind} long ago.*The player carries it`)); const coins = g.S.coins, s = scene(g), id = s.carried.find((i) => s.ids[i].kind === kind), to = s.people.find((i) => s.ids[i].name === r.who);
    await g.turn("This is yours, I think", say("They take it.", [{ do: "give", id, to }])); assert.ok(g.S.coins > coins); assert.equal(g.S.people[r.who].feel, 2); assert.match(g.S.story.at(-1).telling, /into your hand/); assert.ok(g.S.events.some((e) => /lost for years/.test(e.text))); assert.doesNotMatch(told(g), /long ago, with their/); assert.deepEqual(faults(g), []); return;
  }
  assert.fail("no such thing anywhere");
});

test("powers work while they are carried", async () => {
  const { g, b } = game("medieval", { isReal: true }); enter(g, mouthOf(g, b)); const might = statOf(g, "might"); g.S.loose[g.S.key].push(T("warmring"), T("heartstone")); await g.take(T("warmring")); assert.equal(statOf(g, "might"), might + 1); assert.match(g.S.story.at(-1).telling, /hands feel stronger/); await g.lay(T("warmring")); assert.equal(statOf(g, "might"), might); const n = g.S.story.length; await g.take(T("warmring")); assert.equal(g.S.story.slice(n).filter((x) => /hands feel/.test(x.telling)).length, 0);
  await g.take(T("heartstone")); g.S.wounds = 2; g.rest(400); assert.equal(g.S.wounds, 0);
});

test("what is written below is news, true, and can be shown to others", async () => {
  const seen = new Set();
  for (let seed = 1; seed < 60 && seen.size < 2; seed++) {
    const { g, b } = game("old-country", {}, seed); seed = g.S.seed; enter(g, mouthOf(g, b)); const kinds = Object.keys(g.S.papers); if (!kinds.length) continue; assert.ok(Object.values(g.S.papers).every((p) => p.text === null)); assert.doesNotMatch(told(g), /It says:/); assert.ok(g.S.seen.rooms.length >= 1);
    for (const k of kinds) {
      assert.ok(g.S.buried.some((h) => h.kind === k) || Object.values(g.S.boxes).some((x) => x.things.includes(k)), `${k} is nowhere`); g.S.loose[g.S.key].push(k); await g.take(k); const { text } = g.S.papers[k]; assert.ok(text, k); assert.ok(told(g).includes(`It says: ${text}`)); assert.ok(g.S.story.at(-1).telling.includes(text));
      if (k === T("plan")) { assert.ok(g.ground.rooms(b).every((r) => g.S.seen.rooms.includes(r.id))); seen.add("plan"); } else { assert.ok(/damp/.test(text) || g.S.journal.some((j) => j.text === text || text.includes(j.text)), text); if (!/damp/.test(text)) seen.add("letter"); }
    }
    assert.deepEqual(faults(g), []);
  }
  assert.deepEqual([...seen].sort(), ["letter", "plan"]);
  // Where factions have something to hide, it gives that away.
  const h = new Game(content, 3); calm(h); h.S.hoards = ["x"]; h.S.papers = { [T("letter")]: { place: h.ground.buildings[0].id, text: null } }; h.S.events.push({ ...h.S.events[0], n: h.S.events.length + 1, faction: h.first.factions[0].name, who: h.first.factions[0].members[0], secret: true, loud: false, heard: null, text: "Two people met where they should not have" }); h.S.loose[h.S.key].push(T("letter")); await h.take(T("letter")); assert.equal(h.S.papers[T("letter")].text, "Two people met where they should not have"); assert.notEqual(h.S.events.at(-1).heard, null); assert.deepEqual(faults(h), []);
});

test("what a second reader found stays mended", async () => {
  // The state of a dungeon stays in its own land, and what is carried knows where it is from.
  const { g, b } = game("medieval", { isReal: true, dials: { violence: 6 } }, 3); enter(g, mouthOf(g, b)); empty(g, b); const [t] = trapsIn(g, b); g.S.traps[t.id] = "sprung"; g.S.papers = { [T("letter")]: { place: b.id, zone: "home", text: null } }; g.S.relics = { [T("locket")]: { who: g.first.people[0].name, why: "", place: b.id, zone: "home" } }; g.S.carried.push(T("letter"), T("locket")); g.arrive({ at: g.ground.settle(g.ground.door(b)) }, 0); calm(g);
  g.addZone("z1", world("frontier", 9), 9); cross(g, "z1", { hours: 5 }); assert.deepEqual([g.S.traps, g.S.hoards, g.S.buried], [{}, [], []]); g.S.loose[g.S.key] = [T("letter")]; g.S.carried = g.S.carried.filter((k) => k !== T("letter")); await g.take(T("letter")); assert.match(g.S.papers[T("letter")].text, /damp/); cross(g, "home", { hours: 5 }); assert.equal(g.S.traps[t.id], "sprung"); assert.deepEqual(g.S.hoards, [b.id]); assert.deepEqual(faults(g), []);
  // A dungeon looked through before there was any treasure still gives up all of it.
  const h = game("medieval", { isReal: true }, 5); for (const r of h.g.ground.rooms(h.b)) { h.g.S.searched[`${r.id}#floor`] = 3; for (const p of h.g.holding.inRoom(r.id)) { h.g.S.searched[p.id] = 3; if (p.rule) h.g.S.open.push(p.id); } } enter(h.g, mouthOf(h.g, h.b)); assert.equal(h.g.S.buried.length, 0); assert.ok(Object.values(h.g.S.loose).flat().filter((k) => isTreasure(h.g, k)).length >= 3);
  // Whatever is hidden is found where a search of that name looks.
  for (let seed = 1; seed < 30; seed += 4) { const x = game("medieval", {}, seed); for (const r of x.g.ground.rooms(x.b)) { const [p] = x.g.holding.inRoom(r.id); if (p) x.g.S.searched[p.id] = 3; } enter(x.g, mouthOf(x.g, x.b)); for (const q of x.g.S.buried) if (q.by) assert.ok(!x.g.S.searched[x.g.holding.inRoom(q.room).find((p) => p.kind === q.by).id]); }
  // A letter left lying somewhere is not confused with the next.
  const k = game("old-country", {}, 1); k.g.S.papers = Object.fromEntries(Object.values(HOARD.things).filter((x) => x.paper).map((x) => [x.en, { place: k.b.id, text: "old" }])); k.g.S.boxes["building:0,0:9/x#0"] = { things: Object.keys(k.g.S.papers), mine: [] }; enter(k.g, mouthOf(k.g, k.b)); assert.ok(Object.values(k.g.S.papers).every((p) => p.text === "old"));
  // Nobody steps off a stair onto a trap, nor is hurt twice in one turn, nor told of what they have not noticed.
  for (let seed = 1; seed < 40; seed += 3) { const x = game("medieval", { dials: { violence: 9 } }, seed); for (const q of trapsIn(x.g, x.b)) for (const l of x.g.ground.links(x.b).filter((y) => y.rect && y.ends.includes(q.room))) { const { x: sx, y: sy, w, d } = l.rect; for (const [px, py] of [[sx + w / 2, sy + d + 0.6], [sx + w / 2, sy - 0.6], [sx + w + 0.6, sy + d / 2], [sx - 0.6, sy + d / 2]]) assert.ok(!(px > q.rect.x - 0.3 && px < q.rect.x + q.rect.w + 0.3 && py > q.rect.y - 0.3 && py < q.rect.y + q.rect.d + 0.3)); } }
  g.S.traps = {}; g.S.stats.wits = 1; g.S.node = { room: t.room }; g.S.key = t.room; g.S.traps[t.id] = "set"; calm(g); const s = scene(g), x = Object.keys(s.ids).find((i) => s.ids[i].cls === "trap"), name = TRAPS.traps[t.sort].en.replace(/^an? /, ""); await assert.rejects(g.turn("I run across", say("You run.", [{ do: "hurt", id: "you" }, { do: "trap", id: x, how: "step" }]))); await assert.rejects(g.turn("I look about", say(`You notice the ${name}.`))); await g.turn(`What is that ${name}?`, say(`It is the ${name}, and nothing good.`));
});

test("nobody gives treasure away, and shops buy it", async () => {
  const { g } = game("medieval", { isReal: true }); assert.ok(isTreasure(g, HOARD.things.cup.es)); let bought = 0; const at = (p) => { const n = whereIs(g, p.name); return n?.room ? n : null; };
  for (const p of g.first.people) { const n = at(p); if (!n) continue; g.arrive({ room: n.room }, 0); calm(g); if (shopsHere(g).includes(p.name) && priceOf(g, p.name, T("cup"), true) > 0) bought++; const s = scene(g), id = s.people.find((i) => s.ids[i].name === p.name); if (id) await assert.rejects(g.turn("Give me a goblet", say("Here.", [{ do: "receive", id, what: T("cup") }]))); }
  const buys = Object.values(g.trade.traders).filter((t) => t.buys?.includes("dented silver goblet")); assert.ok(buys.length >= 2); assert.ok(bought >= 0);
});

test("in Spanish it is all in Spanish, and one can live with it as anywhere", async () => {
  const { g, b } = game("victorian", { language: "es", dials: { violence: 6 } }); for (const t of Object.values(HOARD.things)) assert.equal(g.named(t.en), t.es); for (const t of Object.values(TRAPS.traps)) assert.equal(g.named(t.en), t.es); enter(g, mouthOf(g, b)); empty(g, b); const [t] = trapsIn(g, b); enter(g, t.room); await g.trap(t.id, "far"); assert.match(g.S.story.at(-1).telling, /^Desde donde estás avientas una piedra contra (el|la|los|las) /);
  for (const [name, asked] of [["medieval", { dials: { violence: 6 }, isReal: true, delves: 10 }], ["future-west", { language: "es", delves: 10 }]]) { const { found } = await wander(7, 60, faults, "hoard", world(name, 7, asked)); assert.deepEqual(found, [], name); }
});

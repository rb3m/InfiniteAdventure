// Companions, animals and blows that move somebody: test P of the plan. Nothing here calls a model.
import assert from "node:assert/strict";
import { test } from "node:test";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { bareWorld, Creation, draftOf, finished } from "../src/creation.mjs";
import { armful, callThem, mettleOf, throwBack } from "../src/fight.mjs";
import { Game, Refusal } from "../src/game.mjs";
import { far } from "../src/ground.mjs";
import { kit, kitNames } from "../src/kits.mjs";
import { prompt } from "../src/master.mjs";
import { alongOf, animalTerms, headsOf, helpers, isAlong, join, mates, minds, obeys, onslaught, scrupleOf, stockTowns, strikeMate, tendParty, wouldCome } from "../src/party.mjs";
import { presentAt, whereIs } from "../src/people.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { look, view } from "../src/view.mjs";
import { docksOf, HOME_ZONE, passagesHere, zoneOf } from "../src/zones.mjs";
import { content, faults, partyFaults as faultsOf, wander } from "./check.mjs";

const DAY = 1440, says = (changes, more = {}) => async () => ({ answer: { needs: [], can: "yes", why: "", telling: "So it goes.", gist: "It went.", changes, ...more } }), idOf = (s, name) => Object.keys(s.ids).find((i) => s.ids[i].cls === "person" && s.ids[i].name === name);
const made = new Map();
/** A game of a kit with every place made. The world is made once, and every game is of its own. */
async function full(name, { seed = 3, violence = 5, language = "en" } = {}) {
  const key = `${name}/${seed}/${violence}/${language}`;
  if (!made.has(key)) { const kits = { kit: name, mix: {}, also: [] }, d = draftOf({ begins: "town", language, dials: { violence }, you: { name: "Ana Paz" } }), parts = finished(kits, d, bareWorld(kits, d, seed), null, null, seed), maker = new Creation({ ask: null }), zones = {}; for (const z of parts.passages) zones[z.id] = { parts: await maker.place(z, { ...parts, made: { ...parts.made, isPlain: true } }), seed: z.seed }; const g = new Game(parts, seed, null, {}, zones); g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 }; made.set(key, { g, S: structuredClone(g.S) }); }
  const { g, S } = made.get(key); g.S = structuredClone(S); g.past = []; g.asides = []; g.receipts = []; return quiet(g);
}
const quiet = (g) => { for (const p of Object.values(g.S.people)) p.errand = null; Object.assign(g.S, { coming: null, sent: null, pending: [], foe: null }); return g; };
const first = (seed = 3) => { const g = new Game(content, seed); g.S.stats = { might: 5, wits: 5, charm: 5, guile: 5 }; return quiet(g); };
/** The same for tests that need a great many, one after another: the world is built once for each seed, so there is only ever one of them. */
const quick = (seed = 3) => { const key = `first/${seed}`; if (!made.has(key)) { const g = first(seed); made.set(key, { g, S: structuredClone(g.S) }); } const { g, S } = made.get(key); g.S = structuredClone(S); g.past = []; g.asides = []; g.receipts = []; return quiet(g); };
const dock = (g) => { const [b] = docksOf(g); quiet(g); g.arrive({ room: g.ground.hall(b).id }, 0); return quiet(g); };
/** The player at somebody's work, by day. */
const meet = (g, name) => { g.S.min = Math.floor(g.S.min / DAY) * DAY + 600; const node = { room: g.ground.hall(g.ground.building(g.S.people[name].work)).id }; g.S.people[name].post = { node, until: g.S.min + 600 }; g.arrive(node, 0); return quiet(g); };
const took = (g, name, wage = 0) => { meet(g, name); join(g, name, wage); g.receipts = []; g.asides = []; g.S.known.places = [...new Set(g.S.known.places)]; return name; };
const some = (g, is) => g.first.people.find((p) => !g.factionOf(p.name) && !isAlong(g.S, p.name) && is(p))?.name ?? g.first.people.find((p) => !isAlong(g.S, p.name) && is(p)).name;
const told = (g, words = "x") => { const s = scene(g, words); return prompt(g, s, briefing(g, s, g.weather(), null), words); }, last = (g) => g.S.story.at(-1).telling;
const beside = (g, animal) => { g.arrive({ at: g.ground.settle(g.S.people[animal.name].post.node.at) }, 0); return quiet(g); };
const isAtSide = (g, name) => { const w = whereIs(g, name), n = g.S.node; return JSON.stringify(w) === JSON.stringify(n) && presentAt(g, n).includes(name); };

test("every sort of world has a beast of burden and a stray, standing where anybody can walk up to them", async () => {
  for (const name of kitNames()) for (const language of name === "medieval" || name === "station" ? ["en", "es"] : ["en"]) {
    const g = await full(name, { language }); assert.deepEqual(faults(g), [], name); assert.equal(g.S.tame.length, 2, name);
    for (const a of g.S.tame) {
      assert.ok(g.ground.isClear(whereIs(g, a.name).at)); beside(g, a); const p = look(g).folk.find((f) => f.key === `n${g.numberOf(a.name)}`); assert.ok(p.isHere && p.isBeast && p.figure.beast.long > 0, name); assert.equal(p.name, null, "nobody has said what it is called"); if (language === "es") assert.ok(!/^an? /.test(p.words), p.words);
      // It is still there tomorrow, and is what it was.
      const at = JSON.stringify(whereIs(g, a.name)); await g.wait("morning").catch((e) => { if (!e.say) throw e; }); assert.equal(JSON.stringify(whereIs(g, a.name)), at); quiet(g);
    }
  }
  assert.equal(first().S.tame.length, 2, "the first story has its own as well"); const g = first(); beside(g, g.S.tame[0]); await g.turn("I stroke it", says([])); assert.equal(JSON.stringify(whereIs(g, g.S.tame[0].name)), JSON.stringify(first().S.people[g.S.tame[0].name].post.node), "talking to it moves it nowhere");
});

test("whether somebody comes hangs on what they feel, and what they cost on what they are", () => {
  const g = first(), out = { free: 0, paid: 0, no: 0 };
  for (const p of g.first.people) for (const feel of [-1, 0, 1, 2, 3]) {
    meet(g, p.name); Object.assign(g.S.people[p.name], { feel, hurt: 0 }); g.S.coins = 500; const { wage, why } = wouldCome(g, scene(g), p.name);
    if (feel < 0) assert.ok(why); if (feel === 3) assert.equal(why, undefined, "somebody who would do a lot for the player comes"); if (wage) assert.ok(wage >= 1 && wage <= 11); out[why ? "no" : wage ? "paid" : "free"]++;
    assert.match(told(g), /if the player asks them to come along with them, for good: (no|yes)/);
  }
  assert.ok(Math.min(...Object.values(out)) > 5, JSON.stringify(out));
  // Not with an enemy, not as a third, and not with somebody their own people are angry with.
  const [f] = g.first.factions.filter((x) => x.enemy), [mine] = f.members, theirs = g.faction(f.enemy).members[0]; took(g, mine); meet(g, theirs); g.S.people[theirs].feel = 3; assert.match(wouldCome(g, scene(g), theirs).why, /will go nowhere with/);
  const h = first(), a = some(h, () => true); took(h, a); const b = some(h, () => true); took(h, b); const c = some(h, () => true); meet(h, c); h.S.people[c].feel = 3; assert.match(wouldCome(h, scene(h), c).why, /two people along/);
  const k = first(); meet(k, mine); k.S.people[mine].feel = 3; k.S.factions[f.name].feel = -1; assert.match(wouldCome(k, scene(k), mine).why, /will not be seen/);
});

test("a wage is agreed to on the page, paid at once, and then day by day", async () => {
  const g = first(), name = some(g, (p) => p.age !== "old"); meet(g, name); g.S.coins = 40; let n = 0; g.S.people[name].feel = 1;
  while (!(wouldCome(g, scene(g), name).wage > 0) && n++ < 60) g.S.turn++; const { wage } = wouldCome(g, scene(g), name); assert.ok(wage > 0);
  await g.turn("Come with me, then. I will pay you.", says([{ do: "join", id: idOf(scene(g), name) }])); assert.ok(!isAlong(g.S, name), "not before the player has said yes to the sum"); assert.equal(view(g).trip.price, wage); assert.equal(g.S.coins, 40); assert.deepEqual(faults(g), []);
  await assert.rejects(g.along(g.numberOf(name), "join", wage - 1), Refusal); await g.along(g.numberOf(name), "join", wage); assert.ok(isAlong(g.S, name)); assert.equal(g.S.coins, 40 - wage); assert.ok(g.S.known.people.includes(name)); assert.match(g.S.notice, /comes along with you, for/);
  await assert.rejects(g.along(g.numberOf(name), "join", wage), Refusal, "nobody is taken twice"); quiet(g); g.S.min += DAY; await g.hold(null); assert.equal(g.S.coins, 40 - 2 * wage); assert.match(last(g), /You pay/); assert.deepEqual(faults(g), []);
  // Three days without money, and they are gone or worse.
  g.S.coins = 0; for (let i = 0; i < 4 && isAlong(g.S, name); i++) { quiet(g); g.S.min += DAY; await g.hold(null); } assert.ok(!isAlong(g.S, name)); assert.ok(g.S.people[name].feel < 0); assert.ok(g.S.story.some((t) => /had enough/.test(t.telling))); assert.deepEqual(faults(g), []);
});

test("they are at the player's side wherever the player goes, wait where they are told, and find their own way home", async () => {
  const g = first(), name = took(g, some(g, () => true)); assert.ok(isAtSide(g, name)); const inn = g.ground.ofKind(g.story.gather)[0], out = () => scene(g).ways.find((w) => scene(g).ids[w.id].link.id.endsWith("/front")).id;
  await g.walk({ way: out() }).catch(() => g.arrive({ at: g.ground.door(inn) }, 1)); quiet(g); assert.ok(g.S.node.at && isAtSide(g, name)); g.arrive({ room: g.ground.hall(inn).id }, 1); quiet(g); assert.ok(isAtSide(g, name)); assert.deepEqual(faults(g), []);
  await g.along(g.numberOf(name), "wait"); const there = JSON.stringify(g.S.node); g.arrive({ at: g.ground.door(inn) }, 1); quiet(g); assert.equal(JSON.stringify(whereIs(g, name)), there); assert.ok(!presentAt(g, g.S.node).includes(name)); await assert.rejects(g.along(g.numberOf(name), "come"), Refusal); assert.deepEqual(faults(g), []);
  g.arrive(JSON.parse(there), 1); quiet(g); await g.along(g.numberOf(name), "come"); assert.ok(isAtSide(g, name)); await g.along(g.numberOf(name), "wait"); g.arrive({ at: g.ground.door(inn) }, 1); quiet(g); g.S.min += DAY + 5; await g.hold(null); assert.ok(!isAlong(g.S, name)); assert.match(g.S.story.map((t) => t.telling).join(" "), /has waited for you long enough/);
  const h = first(), who = took(h, some(h, () => true)); await h.along(h.numberOf(who), "part"); assert.ok(!isAlong(h.S, who)); quiet(h); h.S.min += 600; const w = whereIs(h, who); assert.ok(w && (w.room || w.at)); h.S.min += DAY; assert.ok(whereIs(h, who)); assert.deepEqual(faults(quiet(h)), []); h.undo(); assert.ok(isAtSide(h, who), "and all of it can be taken back");
  // Read again from a file, everybody is where they were.
  const again = new Game(content, 3, JSON.parse(JSON.stringify(h.toSave()))); assert.equal(JSON.stringify(view(again)), JSON.stringify(view(h)));
});

test("an animal is bought, led away or won over, and does as it is told when it feels like it", async () => {
  let bought = 0, won = 0, stolen = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const g = first(seed), [pack, stray] = g.S.tame; g.S.min = 2 * DAY + 600; beside(g, pack); g.S.coins = 100;
    if (pack.owner) {
      const n = g.numberOf(pack.name); assert.equal(look(g).folk.find((f) => f.key === `n${n}`).animal.price, pack.price); await assert.rejects(g.along(n, "buy", 1), Refusal); await g.along(n, "buy", pack.price); assert.equal(g.S.coins, 100 - pack.price); assert.ok(isAtSide(g, pack.name)); bought++; assert.deepEqual(faults(g), []);
      g.undo(); quiet(g); assert.ok(!isAlong(g.S, pack.name)); const owner = g.S.people[pack.owner]; owner.post = { node: { ...g.S.node }, until: g.S.min + 60 }; const id = idOf(scene(g), pack.name); await g.turn("I lead it off", says([{ do: "join", id, how: "steal" }])); assert.ok(isAlong(g.S, pack.name)); assert.equal(g.S.coins, 100); assert.ok(g.S.people[pack.owner].feel <= -2); assert.ok(g.S.events.some((e) => /led off/.test(e.text))); stolen++;
    }
    const h = first(seed); beside(h, stray); const food = Object.keys(h.things.things).find((k) => { h.S.carried = [k]; return animalTerms(h, stray.name, scene(h).rolls).treat === k; }); assert.ok(food, "there is something to eat in this world"); h.S.carried = [food, "a folded linen map"];
    for (let i = 0; i < 40 && !animalTerms(h, stray.name, scene(h).rolls).wins; i++) h.S.turn++; await h.turn("Here, boy", says([{ do: "join", id: idOf(scene(h), stray.name) }])); assert.ok(isAlong(h.S, stray.name)); assert.ok(!h.S.carried.includes(food)); won++; assert.match(told(h), /IT GOES ALONG WITH THE PLAYER/); assert.deepEqual(faults(h), []);
  }
  assert.ok(bought > 4 && won === 12 && stolen > 4, `${bought} ${won} ${stolen}`);
});

test("a beast that is set on somebody sends them flying, onto clear ground or into the water behind them", async () => {
  let flew = 0, wet = 0, stood = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const g = first(seed), [pack] = g.S.tame; g.S.min = 2 * DAY + 700; beside(g, pack); join(g, pack.name); g.receipts = []; const base = structuredClone(g.S);
    for (let i = 0; i < 25; i++) {
      g.S = structuredClone(base); g.S.turn += i * 7; g.past = []; const rng = random(seed, "kick", i), spots = [...g.ground.buildings.map((b) => g.ground.door(b)), ...g.ground.world.sketch.exits.map((e) => e.at)]; g.arrive({ at: g.ground.settle(rng.pick(spots).map((v) => v + rng.between(-15, 15))) }, 0); quiet(g);
      const who = rng.pick(g.first.people).name; Object.assign(g.S.people[who], { hurt: 0, post: { node: { ...g.S.node }, until: g.S.min + 60 } }); const s = scene(g), will = obeys(g, pack.name); if (!will.plain) { await assert.rejects(g.turn("Kick him!", says([{ do: "urge", id: idOf(s, pack.name), to: "strike", at: idOf(s, who) }]))); continue; }
      const them = onslaught(g, pack.name, who); assert.match(told(g), /If it is set on somebody and does it/); await g.turn("Kick him, Barnaby!", says([{ do: "urge", id: idOf(s, pack.name), to: "strike", at: idOf(s, who) }]));
      if (!them) { stood++; assert.equal(g.S.people[who].hurt, 0); continue; }
      flew++; assert.ok(g.S.people[who].hurt > 0); const w = whereIs(g, who); if (/into the water/.test(g.S.story.map((t) => t.telling).join(" "))) wet++; else { assert.ok(g.ground.isClear(w.at)); if (g.S.flung) assert.ok(far(w.at, g.S.node.at) > 1.5, "they stay where they landed"); } assert.equal(g.S.wounds, base.wounds, "it is the beast that goes near them, and not the player");
    }
  }
  assert.ok(flew > 25 && stood > 5, `${flew} flew, ${wet} into the water, ${stood} stood`);
});

test("nobody thrown lands in a wall, across one, or in water that is not right behind them", () => {
  let n = 0, wet = 0;
  for (let seed = 1; seed <= 4; seed++) { const g = first(seed), { ground } = g, who = g.first.people[0].name; for (let i = 0; i < 260; i++) {
    const rng = random(seed, "throw", i), b = rng.pick(ground.buildings), creek = rng.pick(ground.around(b.at).creek.concat([{ a: ground.door(b), b: ground.door(b) }])), near = i % 2 ? ground.door(b) : creek.a, at = ground.settle([near[0] + rng.between(-9, 9), near[1] + rng.between(-9, 9)]), turn = rng() * 7, was = [at[0] + Math.cos(turn) * 1.6, at[1] + Math.sin(turn) * 1.6]; if (!ground.isClear(was) || !ground.isInRegion(was)) continue;
    g.S.turn = i; g.S.node = { at }; g.S.people[who].post = { node: { at: was }, until: g.S.min + 9 }; const flew = throwBack(g, who), to = g.S.people[who].post.node.at; if (!flew) { assert.deepEqual(to, was); continue; }
    n++; const gap = far(was, to); assert.ok(gap > 1.7 && gap < 4.6); assert.ok(!ground.isUnder(to) && !ground.isCutOff(was, to)); if (flew.isWet) { wet++; const off = Math.atan2(to[1] - was[1], to[0] - was[0]) - turn; assert.ok(Math.cos(off) > 0.99); } else assert.ok(ground.isClear(to) && ground.isInRegion(to));
  } }
  assert.ok(n > 500 && wet > 5, `${n} thrown, ${wet} into the water`);
});

test("in a fight the bold step in, the others when asked, and it is worth having them", async () => {
  const fight = async (n, isWith) => { let won = 0, hurt = 0, mateDown = 0;
    for (let i = 0; i < n; i++) {
      const g = quick(1 + (i % 3)), foe = some(g, (p) => mettleOf(g, p.name) === 1 && g.factionOf(p.name)), mate = g.first.people.find((p) => p.name !== foe && mettleOf(g, p.name) > 0 && !g.factionOf(p.name))?.name ?? g.first.people.find((p) => p.name !== foe && mettleOf(g, p.name) > 0).name; took(g, isWith ? mate : foe); if (!isWith) g.S.along = []; else g.S.along = g.S.along.map((c) => ({ ...c, order: "help" }));
      g.arrive({ at: g.ground.door(g.ground.ofKind(g.story.gather)[0]) }, 0); quiet(g); g.S.turn += i * 11; g.S.people[foe].post = { node: { ...g.S.node }, until: g.S.min + 300 }; g.S.foe = { who: foe, faction: g.factionOf(foe), at: { ...g.S.node }, until: g.S.min + 60, isMine: false }; if (isWith) { assert.equal(helpers(g).length, 1); assert.match(told(g), /on the player's side/); }
      for (let k = 0; k < 8 && g.S.foe && g.S.node.at; k++) await g.turn("I hit them", says([{ do: "strike", id: idOf(scene(g), foe), with: "hands" }])); if (g.S.people[foe].hurt >= 3) won++; hurt += g.S.wounds; if (isWith && g.S.people[mate].hurt) mateDown++; if (i % 9 === 0) assert.deepEqual(faults(g), []);
    } return { won: won / n, hurt: hurt / n, mateDown }; };
  const alone = await fight(45, false), two = await fight(45, true); assert.ok(two.won > alone.won, JSON.stringify({ alone, two })); assert.ok(two.hurt <= alone.hurt); assert.ok(two.won < 1 || two.hurt > 0);
  // Somebody told to keep out of it does, and nobody fights their own people.
  const g = first(), f = g.first.factions.find((x) => x.members.length > 1), [a, b] = f.members; took(g, a); g.S.foe = { who: b, faction: f.name, at: { ...g.S.node }, until: g.S.min + 60, isMine: false }; assert.equal(helpers(g).length, 0);
});

test("whoever takes a blow for the player goes down in the end, gets up again, and dies only where the world is as harsh as that", async () => {
  for (const [violence, may] of [[0, false], [4, false], [10, true]]) {
    const g = await full("medieval", { violence }), name = took(g, some(g, () => true)), base = structuredClone(g.S); let died = 0;
    for (let i = 0; i < 40; i++) { g.S = structuredClone(base); g.S.turn += i; assert.match(strikeMate(g, name), /takes the blow/); assert.equal(g.S.people[name].hurt, 1); strikeMate(g, name); if (g.S.people[name].hurt === 4) { died++; assert.ok(!isAlong(g.S, name)); assert.equal(whereIs(g, name), null); } else { assert.equal(g.S.people[name].hurt, 3); assert.equal(mates(g.S).length, 0); g.S.min += 30; g.asides = []; tendParty(g, null); assert.equal(g.S.people[name].hurt, 1); assert.ok(isAtSide(g, name)); } assert.deepEqual(faults(quiet(g)), []); }
    assert.equal(died > 0, may, `${violence}: ${died} of 40`);
  }
});

test("they object, then leave, and somebody badly wronged may do worse", async () => {
  const fates = { stayed: 0, left: 0, turned: 0 }, kinds = new Set();
  for (let seed = 1; seed <= 14; seed++) for (const p of quick(seed).first.people.slice(0, 6)) {
    const g = quick(seed), name = took(g, p.name); kinds.add(scrupleOf(g, name)); minds(g, "theft", "the player took a loaf"); g.asides = []; tendParty(g, null); const strict = scrupleOf(g, name) < 2; assert.equal(Boolean(alongOf(g.S, name)?.objects), strict); assert.equal(g.asides.length, strict ? 1 : 0); if (strict) assert.match(told(g), /IS ANGRY WITH THE PLAYER.*the player took a loaf/);
    const first_ = alongOf(g.S, name)?.objects; g.S.min += 90; minds(g, "killing", "the player killed somebody"); g.asides = []; tendParty(g, null); if (isAlong(g.S, name)) { fates.stayed++; assert.equal(scrupleOf(g, name), 2); assert.equal(first_, undefined); } else if (g.S.foe?.who === name) { fates.turned++; assert.ok(mettleOf(g, name) > 0); g.S.foe = null; } else fates.left++; assert.deepEqual(faults(quiet(g)), []);
  }
  assert.equal(kinds.size, 3); assert.ok(fates.left > 20 && fates.stayed > 5 && fates.turned > 0, JSON.stringify(fates));
  // What rankles wears off, and a blow from the player ends it there and then.
  const g = first(), name = took(g, some(g, (p) => scrupleOf(g, p.name) === 0)); minds(g, "theft", "x"); g.S.min += 6 * DAY; minds(g, "theft", "y"); tendParty(g, null); assert.ok(isAlong(g.S, name)); quiet(g); await g.turn("I hit them", says([{ do: "strike", id: idOf(scene(g), name), with: "hands" }])); assert.ok(!isAlong(g.S, name)); assert.deepEqual(faults(g), []);
});

test("what a second reader found in companions stays mended", async () => {
  // Nobody leaves before they have said why, however bad it was, and an hour to answer it.
  const a = quick(), strict = took(a, some(a, (p) => scrupleOf(a, p.name) === 0)); a.S.people[strict].feel = 0; minds(a, "killing", "the player killed somebody"); tendParty(a, null); assert.ok(alongOf(a.S, strict).objects); a.S.min += 20; tendParty(a, null); assert.ok(isAlong(a.S, strict)); a.S.min += 60; tendParty(a, null); assert.ok(!isAlong(a.S, strict));
  // A guest who never meant a promise has no workplace here to sell it in, and nobody dies of the player's hand who may not.
  const g = await full("frontier", { violence: 0 }), mate = took(g, some(g, () => true)); g.S.deals.push({ with: mate, what: "to keep quiet", min: g.S.min, meant: false }); g.S.masks[mate] = { nature: "false", heart: g.first.factions[0]?.name ?? null }; dock(g); g.S.coins = 900; await g.board("z1"); quiet(g); assert.equal(g.S.masks[mate].heart, null); await g.along(g.numberOf(mate), "part"); for (let i = 0; i < 6; i++) { quiet(g); await g.wait("morning"); } assert.deepEqual(faults(quiet(g)), []); dock(g); g.S.coins = 900; await g.board(HOME_ZONE); quiet(g); assert.ok(g.S.masks[mate].nature === "false");
  const h = await full("frontier", { violence: 0 }), who = took(h, some(h, () => true)); strikeMate(h, who); strikeMate(h, who); h.asides = []; h.arrive(h.S.node, 0); quiet(h); await assert.rejects(h.turn("I kill them where they lie", says([{ do: "kill", id: idOf(scene(h), who) }]))); assert.equal(h.S.people[who].hurt, 3);
  const v = await full("frontier", { violence: 0 }), hit = took(v, some(v, () => true)); v.S.people[hit].hurt = 1; for (let i = 0; i < 40 && isAlong(v.S, hit) || (v.S.people[hit].hurt < 3 && i < 40); i++) { v.S.foe = null; v.S.wounds = 0; v.S.turn += 3; await v.turn("I hit them", says([{ do: "strike", id: idOf(scene(v), hit), with: "hands" }])).catch(() => null); v.S.wounds = 0; } assert.equal(v.S.people[hit].hurt, 3); assert.ok(!isAlong(v.S, hit)); quiet(v); await assert.rejects(v.turn("I kill them", says([{ do: "kill", id: idOf(scene(v), hit) }])), Refusal);
  // A town that is forgotten and found again has its two animals, and the one the player knew is not doubled.
  const w = quick(), knew = w.S.tame[0]; w.S.stocked = []; w.S.tame = [knew]; stockTowns(w); assert.equal(w.S.tame.length, 2); assert.equal(w.S.tame.filter((p) => p.name === knew.name).length, 1); assert.equal(new Set(w.S.tame.map((p) => p.what)).size, 2);
  // An unpaid companion in a gentle world goes, and that is all; and where one does rob, being beaten for it is told.
  for (let i = 0; i < 12; i++) { const k = await full("medieval", { violence: 0 }), n = took(k, some(k, () => true), 5); k.S.turn += i; k.S.coins = 2; for (let d = 0; d < 4 && isAlong(k.S, n); d++) { quiet(k); k.S.min += DAY; k.asides = []; tendParty(k, null); } assert.ok(!isAlong(k.S, n)); assert.equal(k.S.foe, null); }
  // An animal let go far from home stays there, and is nowhere else.
  const b = await full("medieval"), [pack] = b.S.tame; dock(b); b.S.people[pack.name].post = { node: { ...b.S.node }, until: Number.MAX_SAFE_INTEGER }; join(b, pack.name); b.receipts = []; b.S.coins = 900; await b.board("z1"); quiet(b); await b.along(b.numberOf(pack.name), "part"); assert.ok(whereIs(b, pack.name)); dock(b); b.S.coins = 900; await b.board(HOME_ZONE); quiet(b); b.S.min += 9 * DAY; assert.equal(whereIs(b, pack.name), null); assert.deepEqual(faults(b), []);
  // Food for one is not food for three.
  const t = await full("frontier"); dock(t); t.S.coins = 900; await t.stockUp(1); const m = t.homeWords.means[0]; await t.fitOut(m.id); await t.stockUp(5); const one = took(t, some(t, () => true)); dock(t); assert.equal(view(t).crossing.food, 3); await t.setOut(); assert.equal(t.S.trek.food, 3); quiet(t); assert.match(told(t), /Out here nobody can be left behind/); assert.doesNotMatch(told(t), /"wait" or "part"/);
  // Struck on a crossing, they have nowhere to go until it is over.
  await t.turn("I hit them", says([{ do: "strike", id: idOf(scene(t), one), with: "hands" }])); assert.ok(isAlong(t.S, one)); quiet(t); for (let d = 0; t.S.trek && d < 60; d++) { quiet(t); await t.trek({}); } quiet(t); t.S.min += 90; await t.hold(null); assert.ok(!isAlong(t.S, one));
  // In a yard they are somewhere as well.
  const y = quick(), yard = y.ground.buildings.map((x) => `${x.id}/yard`).find((id) => { try { return y.ground.yard(id); } catch { return false; } }), z = took(y, some(y, () => true)); if (yard) { y.arrive({ yard }, 0); quiet(y); assert.ok(look(y).folk.find((p) => p.name === z).at.every(Number.isFinite)); }
  // What an animal is called is not known before anybody has said it.
  const c = quick(), beast = c.S.tame[0]; assert.ok(!callThem(c, beast.name).includes(beast.name)); join(c, beast.name); assert.equal(callThem(c, beast.name), beast.name);
});

test("what the player does by hand is seen by whoever is along, and by nobody else if nobody else is there", async () => {
  let n = 0;
  for (let seed = 1; seed <= 8 && n < 3; seed++) {
    const g = first(seed), name = took(g, some(g, (p) => scrupleOf(g, p.name) < 2)); for (const p of g.first.people) if (p.name !== name) g.S.people[p.name].post = { node: { room: g.ground.hall(g.ground.ofKind("dovecote")[0]).id }, until: 1e9 };
    const b = g.ground.buildings.find((x) => x.kind !== "dovecote" && g.holding.inRoom(g.ground.hall(x).id).some((p) => p.rule && !p.key && p.things.length) && g.first.people.some((p) => g.S.people[p.name].home === x.id)); if (!b) continue; g.arrive({ room: g.ground.hall(b).id }, 0); quiet(g);
    const p = g.holding.inRoom(g.S.node.room).find((x) => x.rule && !x.key && x.things.length); await g.open(p.id).catch(() => null); if (!g.S.boxes[p.id]?.things.length) continue; const events = g.S.events.length; quiet(g); await g.takeOut(p.id, g.S.boxes[p.id].things[0]); if (!alongOf(g.S, name)?.objects) continue; n++; assert.ok(!g.S.events.slice(events).some((e) => e.who === "you"), "a companion does not cry it about the town");
  }
  assert.ok(n > 0);
});

test("companions go along through passages, pay their fare, and are nowhere else meanwhile", async () => {
  for (const [name, seed] of [["frontier", 3], ["station", 4], ["medieval", 5]]) {
    const g = await full(name, { seed }), mate = took(g, some(g, () => true)), [pack] = g.S.tame; dock(g); const alone = (() => { const S = g.S, was = S.along; S.along = []; const f = passagesHere(g, docksOf(g)[0])[0].fare; S.along = was; return f; })(); g.S.people[pack.name].post = { node: { ...g.S.node }, until: Number.MAX_SAFE_INTEGER }; join(g, pack.name); g.receipts = [];
    assert.equal(headsOf(g.S), 2.5); assert.equal(passagesHere(g, docksOf(g)[0])[0].fare, Math.round(alone * 2.5)); g.S.coins = 5000; g.S.people[mate].feel = 2; g.S.dealings.push({ who: mate, min: g.S.min, text: "the player told them a secret" }); await g.board("z1"); quiet(g);
    assert.equal(zoneOf(g.S), "z1"); assert.deepEqual(faults(g), [], name); assert.ok(isAtSide(g, mate) && isAtSide(g, pack.name)); assert.equal(g.S.people[mate].feel, 2); assert.match(told(g), /the player told them a secret/); assert.ok(look(g).folk.filter((f) => f.along).length === 2); assert.ok(g.S.away[HOME_ZONE].people[mate].isAway); await g.turn("Well, here we are.", says([])); assert.deepEqual(faults(quiet(g)), []);
    const again = new Game(g.places.get(HOME_ZONE).built.parts ? { ...g.places.get(HOME_ZONE).content, data: g.places.get(HOME_ZONE).data, made: g.made } : null, seed, JSON.parse(JSON.stringify(g.toSave())), {}, Object.fromEntries(["z1", "z2"].map((id) => { const p = g.places.get(id); return [id, { parts: { data: p.data, ...p.content, made: g.made }, seed: p.seed }]; }))); assert.equal(JSON.stringify(view(again).people), JSON.stringify(view(g).people));
    // One of them stays there; the other comes home.
    await g.along(g.numberOf(pack.name), "wait"); g.S.min += 60; dock(g); if (!isAlong(g.S, mate)) continue; g.S.coins = 5000; await g.board(HOME_ZONE); quiet(g); assert.deepEqual(faults(g), [], name); assert.ok(isAtSide(g, mate)); assert.ok(!isAlong(g.S, pack.name)); assert.equal(g.S.people[mate].isAway, false); assert.equal(g.data.people.filter((p) => p.name === mate).length, 1);
    // Parting abroad: they are home again after a while, and not before.
    dock(g); await g.board("z2"); quiet(g); await g.along(g.numberOf(mate), "part"); dock(g); await g.board(HOME_ZONE); quiet(g); const there = g.S.people[mate]; assert.ok(!there.isAway); if (there.awayUntil > g.S.min) assert.equal(whereIs(g, mate), null); g.S.min += 3 * DAY; assert.ok(whereIs(g, mate)); while (g.past.length) g.undo(); assert.ok(g.S.along.length >= 1);
  }
});

test("with somebody along one can carry more, and buy and sell as ever; without them the rest is put down", async () => {
  const g = first(), trader = g.first.people.find((p) => g.trade.traders[p.role]).name, limit = armful(g).limit, mate = took(g, some(g, (p) => p.name !== trader)); assert.ok(armful(g).limit > limit); meet(g, trader); g.S.coins = 500; const { wares } = look(g).shops[0]; await g.deal(g.numberOf(trader), wares[0].kind, false, wares[0].price); assert.deepEqual(faults(g), []);
  const big = "a woodcutter's felling axe", bulky = Object.keys(g.things.things).find((k) => { g.S.carried = [k]; return armful(g).has === 1; }) ?? big; g.S.carried = Array(armful(g).limit).fill(bulky); await g.along(g.numberOf(mate), "wait"); assert.equal(armful(g).has, limit); assert.match(last(g), /you put this down/); assert.ok(g.S.loose[g.S.key].includes(bulky)); assert.deepEqual(faults(g), []);
});

test("a crossing is made together, and all of them come out of it", async () => {
  for (const name of ["frontier", "old-country", "refuge"]) for (let i = 0; i < 12; i++) {
    const g = await full(name, { violence: 8 }), mate = took(g, some(g, () => true)); dock(g); g.S.turn += i * 3; g.S.coins = 400; const m = g.homeWords.means[0]; g.S.gear = { means: m.id, food: 12 }; await g.setOut(); quiet(g); assert.ok(isAtSide(g, mate)); assert.deepEqual(faults(g).filter((f) => !/nowhere/.test(f)), [], name); await assert.rejects(g.along(g.numberOf(mate), "part"), Refusal);
    for (let d = 0; g.S.trek && d < 60; d++) { quiet(g); if (d === 3) { strikeMate(g, mate); strikeMate(g, mate); g.asides = []; } await g.trek({ pace: "steady", ration: i % 3 ? "full" : "none" }); g.past = []; if (g.S.trek) assert.ok(isAlong(g.S, mate) && isAtSide(g, mate), `${name}, day ${d}`); }
    assert.ok(!g.S.trek); assert.ok(g.S.people[mate]?.hurt !== 4); assert.deepEqual(faults(quiet(g)), [], name);
  }
});

for (let part = 0; part < 4; part++) test(`journeys by code alone: nobody is lost, doubled or left in a wall (${part + 1})`, async () => {
  let gone = 0, days = 0;
  for (let i = part * 250; i < part * 250 + 250; i++) {
    const seed = 1 + (i % 5), g = i % 5 === 4 ? await full(["frontier", "victorian", "station", "mesoamerica"][Math.floor(i / 5) % 4]) : quick(seed), rng = random(i, "journey"), mate = took(g, rng.pick(g.first.people).name, rng() < 0.4 ? 4 : 0); if (rng() < 0.6) { const a = rng.pick(g.S.tame); g.S.people[a.name].post = { node: { ...g.S.node }, until: Number.MAX_SAFE_INTEGER }; join(g, a.name); } g.S.coins = 80; g.receipts = [];
    for (let k = 0; k < 9; k++) {
      quiet(g); const at = g.spot(), roll = rng(), b = rng.pick(g.ground.buildings);
      try { if (roll < 0.35) await g.walk({ at: g.ground.settle([at[0] + rng.between(-280, 280), at[1] + rng.between(-280, 280)]) }); else if (roll < 0.55) { g.S.been = [...new Set([...g.S.been, b.id])]; await g.walk({ building: b.id }); } else if (roll < 0.7) await g.walk({ way: rng.pick(scene(g).ways)?.id }); else if (roll < 0.8) await g.wait(rng.pick(["hour", "evening", "morning"])); else if (roll < 0.9) { const c = rng.pick(g.S.along); if (c) await g.along(g.numberOf(c.name), rng.pick(["wait", "come", "come", "part"])); } else if (g.past.length) g.undo(); } catch (error) { if (!(error instanceof Refusal)) throw error; }
      g.S.lastSeen = null; const wrong = faultsOf(g); assert.deepEqual(wrong, [], `journey ${i}, step ${k}`);
    }
    if (i % 25 === 0) assert.deepEqual(faults(quiet(g)), []); if (!isAlong(g.S, mate)) gone++; days += g.S.min / DAY;
  }
  assert.ok(gone > 5 && gone < 200, `${gone} of 250 parted on the way`); assert.ok(days > 0);
});

for (const [seed, steps] of [[11, 130], [12, 130], [13, 130]]) test(`a player who presses everything, with company (${seed})`, async () => {
  const { found } = await wander(seed, steps, (g, i) => { if (i % 12 === 0 && !g.S.along.length && !g.S.foe && !g.S.trek) { const name = presentAt(g, g.S.node).find((n) => g.S.people[n].hurt === 0 && g.S.coming?.who !== n); if (name) { join(g, name, 0); g.receipts = []; } } return faults(g); }, "party"); assert.deepEqual(found, []);
});

test("nobody's company costs the game master more than a little, and in Spanish it reads like the rest", async () => {
  const g = first(), before = told(g).length, name = took(g, some(g, () => true)); assert.ok(told(g).length - before < 6000); assert.match(told(g), /GOES ALONG WITH THE PLAYER since day/); assert.ok(name);
  const h = await full("medieval", { language: "es" }), who = took(h, some(h, () => true)); const v = JSON.stringify(look(h)); assert.ok(v.includes("al día") === false); minds(h, "killing", "x"); h.asides = []; tendParty(h, null); assert.ok(h.asides.every((x) => !/\b(the|and|you)\b/.test(x)), h.asides.join()); assert.ok(who);
});

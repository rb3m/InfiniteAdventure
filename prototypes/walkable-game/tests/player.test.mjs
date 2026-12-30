// The player's body is fixed when the story begins. All answers here are written by hand.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { isMakeshift, makeshift, qualityOf } from "../eye/bag.js";
import { namer } from "../lang/words.js";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { Accounts } from "../src/accounts.mjs";
import { Creation } from "../src/creation.mjs";
import { armful, passes } from "../src/fight.mjs";
import { Game } from "../src/game.mjs";
import { compose, kitNames } from "../src/kits.mjs";
import { improvise, make, makingLines, makingView, worksHere } from "../src/making.mjs";
import { prompt } from "../src/master.mjs";
import { can, ownPeopleFrom, PEOPLES, peopleFaults, playerPeopleLine } from "../src/peoples.mjs";
import { CLEAR, standsAt, WARY } from "../src/regard.mjs";
import { heal, remedyOf, restWounds, withRemedies, wouldHeal } from "../src/remedies.mjs";
import { appear } from "../src/road.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { become } from "../src/self.mjs";
import { Stories } from "../src/stories.mjs";
import { Telemetry } from "../src/telemetry.mjs";
import { buy, haggled, priceOf, sell, worth } from "../src/trade.mjs";
import { lookOut, trapsIn } from "../src/traps.mjs";
import { crossingHere, trekView } from "../src/trek.mjs";
import { view } from "../src/view.mjs";
import { storyWords } from "../src/words.mjs";
import { cross, docksOf } from "../src/zones.mjs";
import { makeServer } from "../serve.mjs";

const SEED = 5, [strong, frugal, wary, far] = PEOPLES.peoples;
const refuse = async () => { throw new Error("no game master in this test"); };
const maker = new Creation({ ask: refuse, roll: () => SEED });
const plain = { archetypes: ["medieval"], peoples: 10, isPlain: true };
const world = async (draft = plain, p = null) => maker.finish(p ? { you: { people: p.id } } : {}, await maker.draw(draft));
const quiet = (g) => Object.assign(g.S, { coming: null, sent: null, pending: [], foe: null });
const storySay = storyWords("en");

test("a body goes with the story through claims, zones, saves and undo", async () => {
  const whole = await world({ ...plain, language: "es" }, far), g = new Game(whole, SEED);
  assert.equal(g.playerPeople.id, far.id);
  assert.equal(g.S.self.people, undefined);
  const facts = briefing(g, scene(g), g.weather(), null);
  assert.equal(facts.split("The player is of the ").length, 2);
  assert.match(facts, /del pueblo de los elfos/);
  assert.doesNotMatch(playerPeopleLine(far, "en"), /\b(he|she|man|woman|male|female)\b/);
  assert.match(facts, /visibly false/);
  assert.equal(view(g).playerPeople.tall, far.body.tall);
  assert.equal(become(g, { who: "Soy un orco" }), null);
  assert.equal(g.S.self.who, "Soy un orco");
  assert.equal(g.playerPeople.id, far.id);
  const zone = { parts: await world({ ...plain, peoples: 0 }), seed: 9 };
  g.addZone("z1", zone.parts, zone.seed);
  await g.attempt(() => cross(g, "z1", { hours: 0 }));
  const saved = JSON.parse(JSON.stringify(g.toSave())), back = new Game(whole, SEED, saved, {}, { z1: zone });
  assert.equal(back.S.zone, "z1");
  assert.equal(back.playerPeople.id, far.id);
  back.undo();
  assert.equal(back.S.zone ?? "home", "home");
  assert.equal(back.playerPeople.id, far.id);
  assert.equal(back.S.self.who, "Soy un orco");
  const old = await world({ ...plain, peoples: 0 }), earlier = new Game(old, SEED);
  assert.equal(view(new Game(old, SEED, JSON.parse(JSON.stringify(earlier.toSave())))).playerPeople, undefined);
});

test("older peoples work and a new own people needs both effects", () => {
  const old = { ...far }; delete old.gift; delete old.limit;
  assert.deepEqual(peopleFaults({ dial: 3, list: [old] }), []);
  assert.ok(can({ playerPeople: old }, "sees-far"));
  const own = { ...old, id: "own", women: old.women.slice(0, 12), men: old.men.slice(0, 12), surnames: old.surnames.slice(0, 14) };
  assert.deepEqual(peopleFaults({ dial: 3, list: [own] }), []);
  assert.ok(!can({ playerPeople: own }, "sees-far"));
  const faults = [];
  assert.equal(ownPeopleFrom(own, (f) => faults.push(f)), undefined);
  assert.ok(faults.some((f) => f.includes("gift")) && faults.some((f) => f.includes("limit")));
  const newOwn = ownPeopleFrom({ ...own, gift: strong.gift, limit: far.limit }, assert.fail);
  assert.ok(can({ playerPeople: newOwn }, "carries-more"));
  assert.ok(can({ playerPeople: newOwn }, "heals-slowly"));
});

test("a shared world accepts another people's player and refuses a people it lacks", async (t) => {
  const folder = mkdtempSync(join(tmpdir(), "walkable-player-")), port = 23000 + process.pid % 8000;
  const accounts = await Accounts.open(folder), painter = { want() {}, file: () => "/nowhere" };
  const server = await makeServer({ folder, port, painter, ask: refuse, accounts, parts: await world({ ...plain, peoples: 0 }) });
  t.after(() => { server.close(); rmSync(folder, { recursive: true, force: true }); });
  await new Promise((ok, no) => server.once("error", no).listen(port, "127.0.0.1", ok));
  const origin = `http://127.0.0.1:${port}`;
  const client = () => {
    let cookie = "";
    return async (path, body) => {
      const r = await fetch(origin + path, { headers: { cookie, origin, "content-type": "application/json" }, ...(body ? { method: "POST", body: JSON.stringify(body) } : {}) });
      cookie = r.headers.get("set-cookie")?.split(";")[0] ?? cookie;
      return { status: r.status, data: await r.json() };
    };
  };
  const boss = client(), guest = client(), token = readFileSync(join(folder, "first-door.txt"), "utf8").trim().split("#join=")[1], password = "test-password";
  assert.equal((await boss("/door/join", { token, name: "Ana", password })).status, 200);
  const invite = (await boss("/house/invite", {})).data.link.split("#join=")[1];
  assert.equal((await guest("/door/join", { token: invite, name: "Bruno", password })).status, 200);
  const draft = { ...plain, wishes: "orcs and elves", you: { people: strong.id } };
  const shown = (await boss("/create/world", { draft })).data;
  assert.deepEqual(shown.peoples.map((p) => p.id), [strong.id, far.id]);
  for (const p of shown.peoples) assert.deepEqual(Object.keys(p).sort(), ["en", "es", "gift", "id", "limit"]);
  assert.equal((await boss("/create/begin", { key: shown.key, draft: { you: { people: wary.id } } })).status, 400);
  assert.equal((await boss("/create/begin", { key: shown.key, draft })).status, 200);
  const [made] = (await boss("/worlds.json")).data;
  await boss("/worlds/share", { world: made.id, isShared: true });
  const shelf = new Stories(folder), about = await shelf.aboutWorld(made.id);
  delete about.peoples;
  await shelf.noteWorld(made.id, about);
  const [shared] = (await guest("/worlds.json")).data;
  assert.deepEqual(shared.peoples, shown.peoples);
  assert.equal((await guest("/worlds/begin", { world: shared.id, draft: { you: { people: {} } } })).status, 400);
  assert.equal((await guest("/worlds/begin", { world: shared.id, draft: { you: { people: far.id } } })).status, 200);
  assert.equal((await boss("/state")).data.playerPeople.id, strong.id);
  assert.equal((await guest("/state")).data.playerPeople.id, far.id);
});

test("bulk and long rests change only for the relevant player", () => {
  const g = { S: { carried: [], stats: { might: 4 }, wounds: 2 } };
  assert.equal(armful(g).limit, 2);
  g.playerPeople = strong; assert.equal(armful(g).limit, 3);
  g.playerPeople = frugal; assert.equal(armful(g).limit, 1);
  g.S.stats.might = 1; assert.equal(armful(g).limit, 1);
  g.playerPeople = far;
  for (const wounds of [2, 1, 1, 0]) { restWounds(g); assert.equal(g.S.wounds, wounds); }
  g.playerPeople = undefined;
  g.S.wounds = 2; restWounds(g); assert.equal(g.S.wounds, 1);
  const kind = "an herb poultice";
  g.remedies = { "herb poultice": { strength: 2 } };
  assert.deepEqual(remedyOf(g, makeshift(kind)), remedyOf(g, "a poorly made herb poultice"));
  for (const people of [far, undefined]) {
    g.playerPeople = people; g.S.wounds = 2; g.S.carried = [kind]; g.S.given = [];
    heal(g, kind, null, wouldHeal(g, kind, null, false));
    assert.equal(g.S.wounds, 1);
  }
});

test("a trap check in darkness uses the very same roll as in light", async () => {
  const g = new Game(await world(), SEED), b = g.ground.delves[0];
  const [trap] = trapsIn(g, b); g.S.node = { room: trap.room }; g.S.isPlaying = true; g.S.carried = [];
  const roll = random(g.S.seed, "wary", trap.id).whole(1, 20);
  for (const wits of [1, 10]) for (const isLit of [false, true]) for (const p of [undefined, wary]) {
    g.playerPeople = p; g.S.stats = { wits }; g.S.traps = {};
    g.S.council = isLit ? { room: trap.room, until: g.S.min + 1 } : null;
    lookOut(g);
    assert.equal(g.S.traps[trap.id] === "seen", (isLit || p === wary) && passes(roll, wits, 12));
  }
});

test("first sight on the road reaches half as far again with a clear line", async () => {
  const g = new Game(await world(), SEED), here = [0, 0], ahead = [-10, 0];
  const start = structuredClone(g.S), open = { spare() {}, isInRegion: () => true, isClear: () => true, isApart: () => false, heights: { sees: () => true } };
  for (const [closed, hour, distance] of [[null, 12, 95], [null, 0, 32], [{}, 0, 45]]) {
    g.ground = { ...open, closed };
    for (const [p, reach] of [[undefined, distance], [far, distance * 1.5]]) {
      g.S = structuredClone(start); g.S.node = { at: here }; g.S.min = hour * 60; g.playerPeople = p;
      assert.ok(appear(g, ahead));
      assert.deepEqual(g.S.road.now.at, [reach, 0]);
    }
    g.ground.heights = { sees: () => false }; assert.equal(appear(g, ahead), false);
  }
});

test("own peoples only get the neutral trader's small welcome", () => {
  const name = "Trader", thing = "a pan", S = { min: 0, seed: 7, people: { [name]: { feel: 0 } }, trade: {}, boxes: {}, given: [], made: [], sales: {}, carried: [thing], wrongs: [] };
  const g = { S, treasures: [], trade: { prices: { pan: 100 }, traders: { smith: { sells: { [thing]: 1 }, buys: "pan", till: 200 } } }, person: () => ({ role: "smith", people: far.id }), castOf: () => ({ isHome: true }) };
  const prices = () => [priceOf(g, name, thing), priceOf(g, name, thing, true)];
  assert.deepEqual(prices(), [100, 50]);
  g.playerPeople = far;
  assert.deepEqual(prices(), [95, 53]);
  S.people[name].feel = -1; assert.deepEqual(prices(), [105, 47]);
  S.people[name].feel = 2; assert.deepEqual(prices(), [90, 56]);
  S.people[name].feel = 0;
  assert.equal(standsAt(g, name), CLEAR);
  g.peoples = { dial: 3, list: [far] };
  S.bonds = { feel: { [name]: { [name]: 6 } } };
  S.wrongs = [{ about: name, min: 0, zone: "home", weight: 3, people: far.id, knownFrom: 0, saw: [name] }];
  assert.equal(standsAt(g, name), WARY);
  assert.deepEqual(prices(), [105, 47]);
  g.playerPeople = undefined; assert.equal(standsAt(g, name), WARY);
  assert.deepEqual(prices(), [105, 47]);
});

test("making do needs every tool, gives a makeshift piece that cannot be sold or swapped over all kits", () => {
  let tried = 0;
  for (const kit of kitNames()) {
    const { content } = withRemedies({ ...compose({ kit }), made: { kit } }, { isReal: true });
    const { making, things, trade, story } = content;
    for (const [i, r] of making.recipes.entries()) {
      if (!r.gives || (r.from?.length ?? 0) < 2) continue;
      const [missing, ...from] = r.from.map((x) => [x].flat()[0]), tools = (r.tools ?? []).map((x) => [x].flat()[0]);
      const S = { node: {}, skills: [], carried: [...from, ...tools], given: [], loose: {}, made: [], sales: {}, trade: {}, boxes: {}, people: { Trader: {} }, key: "", min: 0, seed: 1 };
      const recipe = { ...r, at: undefined, isTrade: false, needsHealer: false, stat: "wits" }, g = { S, things, treasures: [], story, making: { recipes: [recipe], places: {} }, trade, say: storySay, named: (k) => k, receipts: [], arrive() {} };
      if (!worksHere(g)[0].not) continue;
      g.playerPeople = frugal;
      const work = worksHere(g)[0];
      if (work.not) continue;
      assert.ok(work.missing, `${kit} ${i} ${missing}`);
      assert.equal(makingView(g).list[0].missing, work.missing);
      assert.match(makingLines(g, { words: "", people: [], put: () => "h1" }).join(), /make do without/);
      assert.equal(make(g, work.id, { wits: 20 }), null);
      const output = [...S.carried, ...(S.loose[""] ?? [])].filter(isMakeshift);
      assert.equal(output.length, r.n ?? 1);
      assert.ok(output.every((k) => qualityOf(k) === -1));
      const name = "Trader"; g.person = () => ({ role: "trader" }); g.castOf = () => ({ isHome: true });
      const ware = "a pan";
      g.trade = { ...trade, prices: { pan: 20, ...trade.prices }, traders: { trader: { sells: { [ware]: 1 }, buys: ".*", till: 1000 } } };
      assert.ok(priceOf(g, name, ware) > 0);
      for (const k of new Set(output)) {
        assert.equal(worth(g, k), 0);
        assert.equal(priceOf(g, name, k, true), null);
        assert.equal(haggled(g, { rolls: { charm: { hard: true } } }, name, k, true, 1000), null);
        if (!S.carried.includes(k)) S.carried.push(k);
        assert.match(sell(g, name, k), /makeshift things have no price/);
        assert.match(buy(g, name, ware, [k]), /makeshift things have no price/);
        assert.ok(S.carried.includes(k));
      }
      tried++;
    }
  }
  assert.ok(tried > 15);
});

test("making do can skip a material for new work and use a makeshift tool", () => {
  const board = "a board", nail = "a nail", hammer = "a makeshift hammer", box = "a box";
  const S = { carried: [board], node: {}, skills: [], given: [], loose: {}, made: [], key: "", stats: { wits: 3 } };
  const r = { gives: box, from: [board, nail], tools: ["a hammer"], stat: "wits", hard: "normal", skill: "carving" };
  const g = { S, making: { places: {}, recipes: [r] }, things: {}, treasures: [], playerPeople: frugal, story: {}, say: storySay, named: (k) => k, reads: { needsNames: false }, arrive() {}, receipts: [] };
  assert.equal(worksHere(g)[0].not, "lacking");
  S.carried = [hammer]; assert.equal(worksHere(g)[0].not, "lacking");
  S.skills = [{ name: "carving", stat: "wits", level: 2, tools: "hammer" }];
  const made = makeshift(box);
  for (const [roll, line] of [[1, "make.poor"], [9, "make.makeshift"], [20, "make.makeshift"]]) {
    S.carried = [hammer, board];
    assert.equal(worksHere(g)[0].missing, nail);
    assert.equal(make(g, "0", { wits: roll }), null);
    assert.deepEqual(S.carried, [hammer, made]);
    assert.equal(g.receipts.at(-1), storySay(line, { thing: made }));
  }
  r.from = [box];
  assert.equal(worksHere(g)[0].not, "lacking");
  assert.match(improvise(g, { what: "a toy", from: [made], stat: "wits" }, null, { wits: 20 }), /cannot be used as materials/);
  delete r.gives; r.improves = [box]; r.from = [board, nail];
  S.carried = [hammer, made, board, nail];
  assert.deepEqual(worksHere(g), []);
  S.carried = [hammer, box, board];
  const [w] = worksHere(g);
  assert.equal(w.missing, undefined);
  assert.equal(w.not, "lacking");
  assert.ok(make(g, w.id, { wits: 20 }));
  assert.deepEqual(S.carried, [hammer, box, board]);
});

test("crafted names are plain on the page, in the briefing and in telemetry", async () => {
  const g = new Game(await world(plain, frugal), SEED), basket = "a basket";
  g.making = { places: {}, recipes: [{ gives: basket, from: ["a reed", "a cord"], stat: "wits", hard: "normal", minutes: 5 }] };
  g.S.carried = ["a reed"];
  const telemetry = new Telemetry(null, g.recipe.region);
  telemetry.update(view(g));
  assert.equal(make(g, "0", { wits: 20 }), null);
  const kind = g.S.held = g.S.carried.find((k) => k.includes("basket"));
  assert.equal(kind, "a makeshift basket");
  const page = view(g), s = scene(g), facts = briefing(g, s, g.weather(), null);
  telemetry.update(page);
  const report = telemetry.snapshot();
  assert.equal(page.held, kind);
  assert.ok(page.carried.includes(kind));
  assert.ok(report.player.carried.includes(kind));
  assert.ok(report.events.some((e) => e.kind === "took" && e.thing === kind));
  assert.match(facts, /a makeshift basket/);
  for (const sent of [JSON.stringify(page), prompt(g, s, facts, ""), JSON.stringify(report)]) {
    assert.match(sent, /a makeshift basket/);
    assert.doesNotMatch(sent, /basket[ \t]*\[/i);
  }
});

test("all qualities have their own names in both languages", () => {
  const names = { basket: "una canasta", awl: "un punzón", reeds: "unos carrizos", ropes: "unas cuerdas" };
  const en = namer({}, storySay), es = namer(names, storyWords("es"));
  const qualities = ["a poorly made basket", "a basket", "a finely made basket", "a makeshift basket"];
  assert.deepEqual(qualities.map(en.full), qualities);
  assert.deepEqual(qualities.map(es.full), ["una canasta de mala factura", "una canasta", "una canasta de muy buena factura", "una canasta improvisada"]);
  assert.equal(storyWords("es").form("the", es.full(qualities.at(-1))), "la canasta improvisada");
  assert.deepEqual(["an awl", "some reeds", "some ropes"].map((k) => es.full(makeshift(k))), ["un punzón improvisado", "unos carrizos improvisados", "unas cuerdas improvisadas"]);
});

test("crossings count the extra food and charge sea sickness on days two through five", async () => {
  const kits = { ...plain, archetypes: ["old-country"], dials: { violence: 0 } };
  const whole = await world(kits), g = new Game(whole, SEED);
  const [b] = docksOf(g); g.arrive({ room: g.ground.hall(b).id }, 0);
  const dock = structuredClone(g.S);
  for (const p of [undefined, strong, wary]) {
    g.S = structuredClone(dock); g.playerPeople = p; g.S.coins = 1000; g.S.carried = [];
    const c = crossingHere(g, b);
    assert.equal(c.foodPrice, p === strong ? 4 : 2);
    await g.stockUp(1);
    assert.equal(g.S.coins, 1000 - c.foodPrice);
    await g.setOut(); assert.equal(trekView(g).food, 1);
    if (p === strong) {
      assert.equal(g.S.trek.food, 2);
      g.S.along = [{ name: "A passenger" }];
      assert.equal(trekView(g).food, 0.67);
      g.S.along = [];
    }
    for (let d = 1; d <= 7; d++) {
      quiet(g); Object.assign(g.S.trek, { food: p === strong ? 2 : 1, water: 100, health: 100, gone: 0, days: 100 });
      await g.trek({});
      assert.equal(g.S.story.at(-1).telling.includes(storySay("trek.seasick")), p === wary && d >= 2 && d <= 5);
    }
    g.S.trek.from = "home"; g.S.trek.to = "home";
    Object.assign(g.S.trek, { food: 0, water: 0, health: 1, gone: 0 });
    await g.trek({ pace: "hard", ration: "none" });
    assert.equal(g.S.trek, null); assert.ok(g.S.wounds < 3);
  }
});

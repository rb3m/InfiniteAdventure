// Test G: serves the page and plays the turns, on this machine only.
//
//     node prototypes/walkable-game/serve.mjs [seed] [--telemetry-lan]      then http://localhost:6873
//
// With --telemetry-lan, other computers may read the telemetry, and only that, on port 6876: see TELEMETRY.md.
// The page says what the player does and nothing else. What is true is decided here.
import { randomUUID } from "node:crypto";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Game, Refusal } from "./src/game.mjs";
import { ask as askMaster } from "./src/master.mjs";
import { Painter } from "./src/painter.mjs";
import { storyFaults } from "./src/story.mjs";
import { tradeFaults } from "./src/trade.mjs";
import { ARCHETYPES, BEGINS, Creation, DIALS, HARDNESS } from "./src/creation.mjs";
import { townWanted, writeTown } from "./src/towns.mjs";
import { FIRST, Stories, writeWhole } from "./src/stories.mjs";
import { roadFaults } from "./src/road.mjs";
import { wakeTowns } from "./src/factions.mjs";
import { lookFaults, mixFaults, worldOf } from "./src/kits.mjs";
import { folkFaults, writeIn } from "./src/casts.mjs";
import { wildFaults } from "./src/wild.mjs";
import { makingFaults } from "./src/making.mjs";
import { skillFaults } from "./src/skills.mjs";
import { holdingFaults } from "./src/holding.mjs";
import { sortFaults } from "./eye/bag.js";
import { entryFor } from "./eye/shapes.js";
import { Telemetry, telemetryDoor, tokenIn } from "./src/telemetry.mjs";
import { land, look, region, view } from "./src/view.mjs";
import { languageFaults, LANGUAGES, message, TELLS } from "./src/words.mjs";

// Everything the 3D page may load, by name. Nothing else on disk is served.
const FILES = {
  "/walk": "walk.html", "/stories": "stories.html", "/eye/stories.js": "eye/stories.js",
  ...Object.fromEntries(["main", "land", "houses", "rooms", "people", "beasts", "nature", "weather", "random", "shapes", "stones", "things", "bag"].map((n) => [`/eye/${n}.js`, `eye/${n}.js`])),
  ...Object.fromEntries(["languages.json", "words.js", "page.js", ...Object.keys(LANGUAGES).flatMap((code) => ["interface.json", "story.json", "grammar.js"].map((f) => `${code}/${f}`))].map((f) => [`/lang/${f}`, `lang/${f}`])),
  ...Object.fromEntries(["three.module", "three.core"].map((n) => [`/lib/${n}.js`, `../mallard-walk/vendor/${n}.js`])),
  ...Object.fromEntries(["build", "materials"].map((n) => [`/lib/${n}.js`, `../mallard-walk/src/${n}.js`])),
};
const HERE = dirname(fileURLToPath(import.meta.url)), PORT = 6873, TELEMETRY_PORT = 6876, MOST_BODY = 8192, MOST_WAITS = 2000, SEED = 10001, WORLD = "alderweir";
const load = async (path) => JSON.parse(await readFile(join(HERE, path), "utf8"));
/** Everything that is wrong with a finished world, in words its writer can act on. */
export function worldFaults(parts) {
  const isObject = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x), shapeless = ["recipe", "life", "story", "holding", "trade", "skills", "making", "wild", "folk", "look", "things"].filter((k) => !isObject(parts?.[k])).map((k) => `${k} is missing, or is not what it should be`);
  if (parts?.data !== undefined && !(isObject(parts.data) && [parts.data.people, parts.data.factions].every((l) => Array.isArray(l) && l.every((x) => isObject(x) && typeof x.name === "string")))) shapeless.push("data needs a list of people and a list of factions, each with a name; either list may be empty");
  if (shapeless.length) return shapeless;
  // Whatever else is out of shape is still said, and not thrown at whoever asked.
  try { return [...lookFaults(parts), ...storyFaults(parts.story, parts), ...sortFaults(parts.things), ...holdingFaults(parts.holding, (kind) => entryFor(parts.things, kind)), ...tradeFaults(parts.trade, { ...parts, thingName: parts.data?.factions?.find((f) => f?.goal === "find")?.target }, (kind) => entryFor(parts.things, kind)), ...skillFaults(parts.skills, parts, (kind) => entryFor(parts.things, kind)), ...makingFaults(parts.making, parts, (kind) => entryFor(parts.things, kind)), ...wildFaults(parts.wild), ...folkFaults(parts.folk), ...roadFaults(parts.road, (kind) => entryFor(parts.things, kind)), ...languageFaults(parts.language)]; } catch (error) { return [`something in the world is not what it should be: ${error.message}`]; }
}
/** All of one world: `data/<name>.world.json` says which file each part is in. A story with something wrong in it is not started. */
export async function content(name = WORLD, seed = SEED) {
  const made = await load(`data/${name}.world.json`), mixed = mixFaults(made);
  if (mixed.length) throw new Error(`The world "${name}" cannot be put together:\n- ${mixed.join("\n- ")}`);
  const parts = worldOf(made, seed), wrong = worldFaults(parts);
  if (wrong.length) throw new Error(`The world "${name}" cannot be played yet:\n- ${wrong.join("\n- ")}`);
  return parts;
}
/** Something wrong with what was asked, by the name of the sentence that says so. */
class Fault extends Error { constructor(status, name) { const m = message(name); super(String(m)); Object.assign(this, { status, say: m.say }); } }

export async function makeServer({ folder = join(HERE, "saves"), seed = SEED, port = PORT, ask = askMaster, painter: given, world = WORLD, parts: ready, hasTowns = true } = {}) {
  const stories = new Stories(folder), hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
  /** What has been written of towns, by story: one copy for as long as the program runs, so that an answer that comes late is not lost to a story opened again. */
  const books = new Map(); let isClosed = false;
  // The story that is open: its world, its faces and its save. Another may be opened in its place at any time.
  let parts, painter, home, path, id, game, isBusy = false, shown, written;
  /** Reads a story from the shelf, all of it, before anything of the one that is open is let go. */
  async function read(which) {
    const at = stories.folderOf(which), own = which === FIRST ? ready ?? await content(world, seed) : await stories.world(which), file = join(at, "game.json"), saved = await readFile(file, "utf8").then(JSON.parse, (error) => { if (error.code === "ENOENT") return null; throw error; });
    // What was written of towns beyond is kept by the story's number and theirs, since the same world may be begun again with other land.
    if (!books.has(which)) books.set(which, await readFile(join(at, "towns.json"), "utf8").then(JSON.parse).catch(() => ({})));
    const written = books.get(which), number = saved?.S?.seed ?? own.made?.seed ?? seed;
    const next = new Game(own, number, saved, (written[number] ??= {}));
    return { parts: own, painter: given ?? new Painter(join(at, "portraits"), { style: own.story.style }), home: at, path: file, id: which, isNew: !saved, game: next, written, shown: { map: view(next), eye: look(next) } };
  }
  const open = (one) => { ({ parts, painter, home, path, id, game, shown, written } = one); };
  open(await read(await stories.current()));
  const telemetry = new Telemetry(join(folder, "telemetry.json"), region(game));
  telemetry.update(shown.map);
  /** What the list of stories says of this one. */
  const about = () => ({ title: game.story.title, who: game.S.self.name, what: game.S.self.who, town: parts.recipe.kinds.town.name, day: Math.floor(game.S.min / 1440), turn: game.S.turn, last: Date.now() });

  async function save(one) {
    await mkdir(home, { recursive: true });
    await writeWhole(path, JSON.stringify(one.toSave()));
    // The list can do without its few words; a move cannot be lost for them.
    await stories.note(id, about()).catch((error) => console.error(error));
  }
  /** What the game master was told and answered, one line a turn, for finding out why something was said. */
  async function keepLog() {
    const lines = game.log.splice(0).map((t) => `${JSON.stringify({ seed: game.seed, ...t })}\n`).join("");
    if (lines) await appendFile(join(home, "turns.jsonl"), lines).catch((error) => console.error(error));
  }
  const paintThose = (names) => { for (const n of names.filter((x) => game.person(x) && !game.person(x).beast)) { const one = game.S.people[n]; painter.want(game.person(n), game.seed); if (one.hurt) painter.want(game.person(n), game.seed, true); } };

  /** Towns nobody could be asked about since the program began: once is enough until it is begun again. */
  const unanswered = new Map();
  let isWriting = false;
  /**
   * If the player has come near a town nobody has written, the game master is asked about it while they go on. It is kept the
   * moment it comes, whatever the player has done or opened since, and put into the story as soon as that is quiet.
   */
  async function writeNear() {
    if (isWriting || !hasTowns) return;
    const g = game, mine = { home, written, id }, key = `${id}/${g.S.seed}`, given = unanswered.get(key) ?? new Set(), hex = townWanted(g, given), giveUp = () => unanswered.set(key, given.add(hex));
    if (!hex) return;
    isWriting = true;
    try {
      const told = await writeTown(g, hex, ask, (line) => mkdir(mine.home, { recursive: true }).then(() => appendFile(join(mine.home, "towns.jsonl"), `${JSON.stringify(line)}\n`)).catch((error) => console.error(error)));
      if (isClosed) return;
      if (!told) { giveUp(); return; }
      g.towns[hex] = told;
      await mkdir(mine.home, { recursive: true }); await writeWhole(join(mine.home, "towns.json"), JSON.stringify(mine.written));
      for (let n = 0; isBusy; n++) { if (n > MOST_WAITS) return; await new Promise((done) => setTimeout(done, 100)); }
      if (game !== g) return;
      isBusy = true;
      const before = g.S;
      try { g.S = structuredClone(before); writeIn(g); wakeTowns(g); const next = { map: view(g), eye: look(g) }; await save(g); shown = next; } catch (error) { g.S = before; throw error; } finally { isBusy = false; }
    } catch (error) { giveUp(); console.error(error); } finally { isWriting = false; }
    // There may be another close by.
    writeNear();
  }

  const named = (x) => { if (typeof x !== "string" || !x) throw new Fault(400, "no.name"); return x; };

  const sum = (n) => { if (!Number.isInteger(n)) throw new Fault(400, "no.price"); return n; };
  const seller = (key) => { const n = /^n(\d{1,8})$/.exec(named(key))?.[1]; if (n === undefined) throw new Fault(400, "no.person"); return Number(n); };

  const actions = {
    "/turn": async ({ words }) => {
      if (words !== undefined && (typeof words !== "string" || !words.trim())) throw new Fault(400, "no.words");
      const told = await game.turn(words, ask);
      return () => paintThose(told.people);
    },
    "/walk": async (body) => { await game.walk(body); },
    "/stride": async (body) => { await game.stride(body); },
    "/take": async ({ kind }) => { await game.take(String(kind)); },
    "/open": async ({ piece }) => { await game.open(named(piece)); },
    "/take-out": async ({ piece, kind, isTheirs }) => { await game.takeOut(named(piece), named(kind), typeof isTheirs === "boolean" ? isTheirs : null); },
    "/put-in": async ({ piece, kind }) => { await game.putIn(named(piece), named(kind)); },
    "/hold": async ({ kind }) => { await game.hold(kind === null ? null : named(kind)); },
    "/lay": async ({ kind }) => { await game.lay(named(kind)); },
    "/pay": async () => { await game.pay(); },
    "/buy": async ({ who, kind, price }) => { await game.deal(seller(who), named(kind), false, sum(price)); },
    "/sell": async ({ who, kind, price }) => { await game.deal(seller(who), named(kind), true, sum(price)); },
    "/bank": async ({ who, amount }) => { if (!Number.isInteger(amount) || !amount) throw new Fault(400, "no.sum"); await game.save(seller(who), amount); },
    "/learn": async ({ who, skill, price }) => { await game.learn(seller(who), named(skill), sum(price)); },
    "/make": async ({ id, who, price }) => { await (who === undefined ? game.make(named(id)) : game.make(named(id), seller(who), sum(price))); },
    "/pick": async ({ piece, way }) => { await game.pick(piece ? { piece: named(piece) } : { way: named(way) }); },
    "/become": async ({ name, who, called }) => { await game.become({ name, who, called }); },
    "/skills": ({ skills }) => { game.chooseSkills(skills); },
    "/stats": ({ stats }) => { game.choose(stats); },
    "/search": async ({ piece }) => { await game.search(named(piece)); },
    "/wait": async ({ until }) => { await game.wait(until); },
    "/undo": () => { game.undo(); },
    "/new": async ({ seed: wanted }) => {
      const n = wanted === undefined ? game.seed : wanted;
      if (!Number.isInteger(n) || n < 1 || n > 999_999) throw new Fault(400, "no.seed");
      const next = new Game(parts, n, null, (written[n] ??= {}));
      // The old story is kept beside the new one, never thrown away.
      await mkdir(home, { recursive: true });
      await writeFile(join(home, `game-${game.seed}-${Date.now()}.json`), JSON.stringify(game.toSave()));
      game = next;
    },
  };

  /** The world being made, until it is begun: { key, draft, made, bare, told, seed }. It is written down, since making it may have cost something. */
  const makingAt = join(folder, "making.json"), alone = async (work) => { if (isMaking) throw new Fault(409, "no.making"); isMaking = true; try { return await work(); } finally { isMaking = false; } };
  let isMaking = false, making = await readFile(makingAt, "utf8").then(JSON.parse).catch(() => null);
  const keepMaking = async (next) => { making = next; await mkdir(folder, { recursive: true }); await writeWhole(makingAt, JSON.stringify(next)); };
  /* What was written down by an older game may make no sense to this one, and is let go. */
  const shownMaking = () => { try { return making && { ...master.preview(making), key: making.key }; } catch { return null; } };
  /** Changes which story is open. The one that is open finishes what it is doing first. `before` is done once it is quiet, and gives the story to open. */
  async function turnTo(before) {
    for (let n = 0; isBusy; n++) { if (n > MOST_WAITS) throw new Fault(409, "no.busy"); await new Promise((done) => setTimeout(done, 100)); }
    isBusy = true;
    try {
      const next = await read(await before());
      // It has a save of its own before it becomes the open one, and becomes that in one stroke.
      await mkdir(next.home, { recursive: true });
      if (next.isNew) await writeWhole(next.path, JSON.stringify(next.game.toSave()));
      await stories.choose(next.id); open(next);
      telemetry.region = region(game); telemetry.update(shown.map, "/new"); await stories.note(id, about()).catch((error) => console.error(error));
    } finally { isBusy = false; }
  }
  const master = new Creation({ ask, log: (line) => mkdir(folder, { recursive: true }).then(() => appendFile(join(folder, "worlds.jsonl"), `${JSON.stringify(line)}\n`)).catch((error) => console.error(error)) });
  /** What is done with stories and not within one. */
  const shelfWork = {
    "/stories/open": async ({ id: which }) => { if (!(await stories.has(which))) throw new Fault(404, "no.story"); await turnTo(() => which); return { id }; },
    // A page says which world it is looking at, by its key: another may have been made since, in another tab.
    "/create/world": ({ draft, key }) => alone(async () => { await keepMaking({ ...(await master.draw(draft, making && making.key === key ? making : null)), key: randomUUID() }); return shownMaking(); }),
    "/create/begin": ({ draft, key }) => alone(async () => {
      if (!making) throw new Fault(409, "no.world");
      if (making.key !== key || (draft?.language !== undefined && draft.language !== making.draft.language)) throw new Fault(409, "no.world-other");
      const whole = await master.finish(draft, making), wrong = worldFaults(whole);
      if (wrong.length) { console.error(wrong); throw new Fault(500, "no.world-broke"); }
      let made = null;
      try { await turnTo(async () => (made = await stories.add(whole))); } catch (error) { if (made && id !== made) await stories.drop(made).catch(() => {}); throw error; }
      // The story is open by now, so nothing may fail it any more.
      making = null; await keepMaking(null).catch((error) => console.error(error)); return { id: made };
    }),
  };

  /** A page left open on another story may not speak for this one. */
  const sameStory = (which) => { if (which !== null && which !== id) throw new Fault(409, "no.other-story"); };

  async function post(request, name, which) {
    // Any web page can send a request to localhost, and this one starts an agent. Only our own page may.
    if (!hosts.some((host) => request.headers.origin === `http://${host}`)) throw new Fault(403, "no.stranger");
    if (!request.headers["content-type"]?.startsWith("application/json")) throw new Fault(415, "no.json-only");
    if (name !== "/here" && !Object.hasOwn(actions, name) && !Object.hasOwn(shelfWork, name)) throw new Fault(404, "no.thing");
    let text = "";
    for await (const part of request) { text += part; if (text.length > MOST_BODY) throw new Fault(413, "no.long"); }
    let body;
    try { body = JSON.parse(text || "{}"); } catch { throw new Fault(400, "no.json"); }
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Fault(400, "no.json");
    // Saying one is still there is not a move, so it may come at any time.
    if (name === "/here") { if (which === null || which === id) telemetry.here(body); return {}; }
    if (Object.hasOwn(shelfWork, name)) return shelfWork[name](body);
    if (isBusy) throw new Fault(409, "no.busy");
    sameStory(which);
    isBusy = true;
    // Nothing counts until it is on disk: if saving fails, the game in memory goes back too.
    const before = { game, S: game.S, past: game.past };
    try {
      const after = await actions[name](body);
      const next = { map: view(game), eye: look(game) };
      await save(game);
      shown = next;
      // Past this point the turn has happened, so nothing may fail it.
      try { after?.(); telemetry.update(shown.map, name); writeNear(); } catch (error) { console.error(error); }
      return shown[body.eye ? "eye" : "map"];
    } catch (error) {
      game = before.game;
      Object.assign(game, { S: before.S, past: before.past });
      throw error;
    } finally { await keepLog(); isBusy = false; }
  }

  async function get(name, which) {
    if (/^\/(portrait|land)\/|state$/.test(name)) sameStory(which);
    if (name === "/") return ["text/html", await readFile(join(HERE, "index.html"))];
    if (name === "/stories.json") return ["application/json", JSON.stringify((await stories.all()).map((s) => (s.isOpen ? { ...about(), ...s, last: undefined } : s)))];
    if (name === "/create.json") return ["application/json", JSON.stringify({ archetypes: ARCHETYPES, dials: Object.keys(DIALS), begins: BEGINS, hardness: Object.keys(HARDNESS), made: shownMaking(), isMaking, tells: Object.fromEntries(TELLS.map((code) => [code, LANGUAGES[code]])) })];
    if (name === "/telemetry") return ["application/json", JSON.stringify(telemetry.snapshot())];
    if (name === "/look.json") return ["application/json", JSON.stringify(parts.look)];
    if (name === "/things.json") return ["application/json", JSON.stringify(parts.things)];
    if (name === "/words") return ["application/json", JSON.stringify({ ...region(game, false), tale: id })];
    if (name === "/region") return ["application/json", JSON.stringify({ ...region(game), tale: id })];
    if (name === "/state") return ["application/json", JSON.stringify({ ...shown.map, tale: id, isBusy })];
    if (name === "/eye-state") return ["application/json", JSON.stringify({ ...shown.eye, tale: id, isBusy })];
    const hex = /^\/land\/(-?\d{1,5}),(-?\d{1,5})$/.exec(name);
    if (hex) { const l = land(game, `${hex[1]},${hex[2]}`); if (!l) throw new Fault(404, "no.far"); return ["application/json", JSON.stringify(l)]; }
    if (Object.hasOwn(FILES, name)) return [name.endsWith(".js") ? "text/javascript" : name.endsWith(".json") ? "application/json" : "text/html", await readFile(join(HERE, FILES[name]))];
    const face = /^\/portrait\/(\d{1,8})(-hurt)?$/.exec(name), person = face && game.personAt(+face[1]);
    // Only faces the player has met; asking for another is the same as asking for nothing.
    if (!person || !game.S.met.includes(person.name)) throw new Fault(404, "no.thing");
    try { return ["image/jpeg", await readFile(painter.file(game.seed, person.name, Boolean(face[2])))]; } catch { throw new Fault(404, "no.unpainted"); }
  }

  const server = createServer(async (request, response) => {
    const send = (status, type, body) => response.writeHead(status, { "content-type": type.startsWith("image") ? type : `${type}; charset=utf-8`, "cache-control": "no-store", "x-content-type-options": "nosniff" }).end(body);
    try {
      if (!hosts.includes(request.headers.host)) throw new Fault(403, "no.stranger");
      const { pathname, searchParams } = new URL(request.url, "http://localhost"), which = searchParams.get("story") || null;
      if (request.method === "POST") return send(200, "application/json", JSON.stringify(await post(request, pathname, which)));
      if (request.method !== "GET") throw new Fault(405, "no.method");
      return send(200, ...(await get(pathname, which)));
    } catch (error) {
      if (!(error instanceof Fault) && !(error instanceof Refusal)) console.error(error);
      const status = error.status ?? (error instanceof Refusal ? 422 : 500);
      return send(status, "application/json", JSON.stringify(error.say ? { error: error.message, say: error.say } : { error: String(message("no.broke")), say: ["no.broke"] }));
    }
  });
  server.on("close", () => { isClosed = true; });
  return Object.assign(server, { telemetry });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const words = process.argv.slice(2), at = words.indexOf("--world"), world = at < 0 ? WORLD : words[at + 1];
  if (!/^[a-z][a-z0-9-]*$/.test(world ?? "")) throw new Error("--world needs the name of a world, as in data/<name>.world.json");
  // Each world keeps its own saves; the first one has them where they have always been.
  const folder = world === WORLD ? join(HERE, "saves") : join(HERE, "saves", world), server = await makeServer({ folder, world, seed: Number(words.find((w) => /^\d+$/.test(w))) || SEED });
  server.listen(PORT, "127.0.0.1", () => console.log(`http://localhost:${PORT}`));
  if (words.includes("--telemetry-lan")) {
    const file = join(HERE, "saves/telemetry.token");
    telemetryDoor(server.telemetry, await tokenIn(file)).listen(TELEMETRY_PORT, "0.0.0.0", () => console.log(`telemetry for other computers: port ${TELEMETRY_PORT}, token in ${file}`));
  }
}

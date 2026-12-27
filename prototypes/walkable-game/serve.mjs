// Test G: serves the page and plays the turns, on this machine only.
//
//     node prototypes/walkable-game/serve.mjs [seed] [--telemetry-lan]      then http://localhost:6873
//
// With --telemetry-lan, other computers may read the telemetry, and only that, on port 6876: see TELEMETRY.md.
// The page says what the player does and nothing else. What is true is decided here.
import { appendFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Game, Refusal } from "./src/game.mjs";
import { ask as askMaster } from "./src/master.mjs";
import { Painter } from "./src/painter.mjs";
import { storyFaults } from "./src/story.mjs";
import { tradeFaults } from "./src/trade.mjs";
import { lookFaults, mixFaults, worldOf } from "./src/kits.mjs";
import { folkFaults } from "./src/casts.mjs";
import { wildFaults } from "./src/wild.mjs";
import { makingFaults } from "./src/making.mjs";
import { skillFaults } from "./src/skills.mjs";
import { holdingFaults } from "./src/holding.mjs";
import { sortFaults } from "./eye/bag.js";
import { entryFor } from "./eye/shapes.js";
import { Telemetry, telemetryDoor, tokenIn } from "./src/telemetry.mjs";
import { land, look, region, view } from "./src/view.mjs";
import { languageFaults, LANGUAGES, message } from "./src/words.mjs";

// Everything the 3D page may load, by name. Nothing else on disk is served.
const FILES = {
  "/walk": "walk.html",
  ...Object.fromEntries(["main", "land", "houses", "rooms", "people", "nature", "weather", "random", "shapes", "stones", "things", "bag"].map((n) => [`/eye/${n}.js`, `eye/${n}.js`])),
  ...Object.fromEntries(["languages.json", "words.js", "page.js", ...Object.keys(LANGUAGES).flatMap((code) => ["interface.json", "story.json", "grammar.js"].map((f) => `${code}/${f}`))].map((f) => [`/lang/${f}`, `lang/${f}`])),
  ...Object.fromEntries(["three.module", "three.core"].map((n) => [`/lib/${n}.js`, `../mallard-walk/vendor/${n}.js`])),
  ...Object.fromEntries(["build", "materials"].map((n) => [`/lib/${n}.js`, `../mallard-walk/src/${n}.js`])),
};
const HERE = dirname(fileURLToPath(import.meta.url)), PORT = 6873, TELEMETRY_PORT = 6876, MOST_BODY = 4096, SEED = 10001, WORLD = "alderweir";
const load = async (path) => JSON.parse(await readFile(join(HERE, path), "utf8"));
/** Everything that is wrong with a finished world, in words its writer can act on. */
export function worldFaults(parts) {
  const isObject = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x), shapeless = ["recipe", "life", "story", "holding", "trade", "skills", "making", "wild", "folk", "look", "things"].filter((k) => !isObject(parts?.[k])).map((k) => `${k} is missing, or is not what it should be`);
  if (parts?.data !== undefined && !(isObject(parts.data) && [parts.data.people, parts.data.factions].every((l) => Array.isArray(l) && l.every((x) => isObject(x) && typeof x.name === "string")))) shapeless.push("data needs a list of people and a list of factions, each with a name; either list may be empty");
  if (shapeless.length) return shapeless;
  // Whatever else is out of shape is still said, and not thrown at whoever asked.
  try { return [...lookFaults(parts), ...storyFaults(parts.story, parts), ...sortFaults(parts.things), ...holdingFaults(parts.holding, (kind) => entryFor(parts.things, kind)), ...tradeFaults(parts.trade, { ...parts, thingName: parts.data?.factions?.find((f) => f?.goal === "find")?.target }, (kind) => entryFor(parts.things, kind)), ...skillFaults(parts.skills, parts, (kind) => entryFor(parts.things, kind)), ...makingFaults(parts.making, parts, (kind) => entryFor(parts.things, kind)), ...wildFaults(parts.wild), ...folkFaults(parts.folk), ...languageFaults(parts.language)]; } catch (error) { return [`something in the world is not what it should be: ${error.message}`]; }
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

export async function makeServer({ folder = join(HERE, "saves"), seed = SEED, port = PORT, ask = askMaster, painter: given, world = WORLD, parts: ready } = {}) {
  const parts = ready ?? await content(world, seed), painter = given ?? new Painter(join(folder, "portraits"), { style: parts.story.style }), path = join(folder, "game.json"), hosts = [`localhost:${port}`, `127.0.0.1:${port}`];
  const saved = await readFile(path, "utf8").then(JSON.parse, (error) => { if (error.code === "ENOENT") return null; throw error; });
  let game = new Game(parts, seed, saved), isBusy = false, shown = { map: view(game), eye: look(game) };
  const telemetry = new Telemetry(join(folder, "telemetry.json"), region(game));
  telemetry.update(shown.map);

  async function save(one) {
    await mkdir(folder, { recursive: true });
    await writeFile(`${path}.new`, JSON.stringify(one.toSave()));
    await rename(`${path}.new`, path);
  }
  /** What the game master was told and answered, one line a turn, for finding out why something was said. */
  async function keepLog() {
    const lines = game.log.splice(0).map((t) => `${JSON.stringify({ seed: game.seed, ...t })}\n`).join("");
    if (lines) await appendFile(join(folder, "turns.jsonl"), lines).catch((error) => console.error(error));
  }
  const paintThose = (names) => { for (const n of names) { const one = game.S.people[n]; painter.want(game.person(n), game.seed); if (one.hurt) painter.want(game.person(n), game.seed, true); } };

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
      const next = new Game(parts, n);
      // The old story is kept beside the new one, never thrown away.
      await mkdir(folder, { recursive: true });
      await writeFile(join(folder, `game-${game.seed}-${Date.now()}.json`), JSON.stringify(game.toSave()));
      game = next;
    },
  };

  async function post(request, name) {
    // Any web page can send a request to localhost, and this one starts an agent. Only our own page may.
    if (!hosts.some((host) => request.headers.origin === `http://${host}`)) throw new Fault(403, "no.stranger");
    if (!request.headers["content-type"]?.startsWith("application/json")) throw new Fault(415, "no.json-only");
    if (name !== "/here" && !Object.hasOwn(actions, name)) throw new Fault(404, "no.thing");
    let text = "";
    for await (const part of request) { text += part; if (text.length > MOST_BODY) throw new Fault(413, "no.long"); }
    let body;
    try { body = JSON.parse(text || "{}"); } catch { throw new Fault(400, "no.json"); }
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Fault(400, "no.json");
    // Saying one is still there is not a move, so it may come at any time.
    if (name === "/here") { telemetry.here(body); return {}; }
    if (isBusy) throw new Fault(409, "no.busy");
    isBusy = true;
    // Nothing counts until it is on disk: if saving fails, the game in memory goes back too.
    const before = { game, S: game.S, past: game.past };
    try {
      const after = await actions[name](body);
      const next = { map: view(game), eye: look(game) };
      await save(game);
      shown = next;
      // Past this point the turn has happened, so nothing may fail it.
      try { after?.(); telemetry.update(shown.map, name); } catch (error) { console.error(error); }
      return shown[body.eye ? "eye" : "map"];
    } catch (error) {
      game = before.game;
      Object.assign(game, { S: before.S, past: before.past });
      throw error;
    } finally { await keepLog(); isBusy = false; }
  }

  async function get(name) {
    if (name === "/") return ["text/html", await readFile(join(HERE, "index.html"))];
    if (name === "/telemetry") return ["application/json", JSON.stringify(telemetry.snapshot())];
    if (name === "/look.json") return ["application/json", JSON.stringify(parts.look)];
    if (name === "/things.json") return ["application/json", JSON.stringify(parts.things)];
    if (name === "/words") return ["application/json", JSON.stringify(region(game, false))];
    if (name === "/region") return ["application/json", JSON.stringify(region(game))];
    if (name === "/state") return ["application/json", JSON.stringify({ ...shown.map, isBusy })];
    if (name === "/eye-state") return ["application/json", JSON.stringify({ ...shown.eye, isBusy })];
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
      const { pathname } = new URL(request.url, "http://localhost");
      if (request.method === "POST") return send(200, "application/json", JSON.stringify(await post(request, pathname)));
      if (request.method !== "GET") throw new Fault(405, "no.method");
      return send(200, ...(await get(pathname)));
    } catch (error) {
      if (!(error instanceof Fault) && !(error instanceof Refusal)) console.error(error);
      const status = error.status ?? (error instanceof Refusal ? 422 : 500);
      return send(status, "application/json", JSON.stringify(error.say ? { error: error.message, say: error.say } : { error: String(message("no.broke")), say: ["no.broke"] }));
    }
  });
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

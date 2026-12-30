// Serves the pages and plays the turns, on this machine only.
//
//     node prototypes/walkable-game/serve.mjs [seed] [--telemetry-lan] [--forgotten]      then http://localhost:6873
//
// The first time, it writes a link to `saves/first-door.txt` that makes the first administrator; everybody else needs an
// invitation from them. --forgotten writes one there for a new password of theirs.
// Other names the server goes by, behind a proxy that has a certificate, are given in WALKABLE_HOSTS, with commas.
// Saves are kept in `saves/` here, or in the folder that WALKABLE_SAVES names. `ops/` puts the game on a server.
// With --telemetry-lan, other computers may read the telemetry, and only that, on port 6876: see TELEMETRY.md.
// The page says what the player does and nothing else. What is true is decided here.
import { randomUUID } from "node:crypto";
import { realpathSync } from "node:fs";
import { appendFile, mkdir, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Accounts, SIGNED_IN } from "./src/accounts.mjs";
import { Fault } from "./src/fault.mjs";
import { Refusal } from "./src/game.mjs";
import { Line } from "./src/line.mjs";
import { ask as askMaster } from "./src/master.mjs";
import { paint, Painter } from "./src/painter.mjs";
import { storyFaults } from "./src/story.mjs";
import { tradeFaults } from "./src/trade.mjs";
import { ARCHETYPES, BEGINS, Creation, DIALS, HARDNESS, peoplesOnShelf } from "./src/creation.mjs";
import { FIRST, readJson, Stories, writeWhole } from "./src/stories.mjs";
import { MOVES, Table } from "./src/table.mjs";
import { Usage } from "./src/usage.mjs";
import { World } from "./src/worlds.mjs";
import { wideFaults } from "./src/trek.mjs";
import { passageFaults } from "./src/zones.mjs";
import { roadFaults } from "./src/road.mjs";
import { lookFaults, mixFaults, worldOf } from "./src/kits.mjs";
import { natureChoice, natureChoices } from "./src/own-nature.mjs";
import { NATURES, natureFaults } from "./src/natures.mjs";
import { PEOPLES, peopleFaults } from "./src/peoples.mjs";
import { folkFaults } from "./src/casts.mjs";
import { wildFaults } from "./src/wild.mjs";
import { makingFaults } from "./src/making.mjs";
import { skillFaults } from "./src/skills.mjs";
import { holdingFaults } from "./src/holding.mjs";
import { sortFaults } from "./eye/bag.js";
import { entryFor } from "./eye/shapes.js";
import { openDoor, Telemetry } from "./src/telemetry.mjs";
import { region } from "./src/view.mjs";
import { languageFaults, LANGUAGES, message, TELLS } from "./src/words.mjs";

// Everything the pages may load, by name. Nothing else on disk is served.
const FILES = {
  "/walk": "walk.html", "/stories": "stories.html", "/eye/stories.js": "eye/stories.js", "/door": "door.html", "/eye/door.js": "eye/door.js", "/house": "house.html", "/eye/house.js": "eye/house.js", "/eye/desk.js": "eye/desk.js",
  ...Object.fromEntries(["main", "land", "houses", "rooms", "people", "beasts", "nature", "weather", "random", "shapes", "stones", "things", "bag", "hull", "delves", "traps", "heights", "own-nature", "board"].map((n) => [`/eye/${n}.js`, `eye/${n}.js`])),
  ...Object.fromEntries(["languages.json", "words.js", "page.js", ...Object.keys(LANGUAGES).flatMap((code) => ["interface.json", "story.json", "grammar.js"].map((f) => `${code}/${f}`))].map((f) => [`/lang/${f}`, `lang/${f}`])),
  ...Object.fromEntries(["three.module", "three.core"].map((n) => [`/lib/${n}.js`, `../mallard-walk/vendor/${n}.js`])),
  ...Object.fromEntries(["build", "materials"].map((n) => [`/lib/${n}.js`, `../mallard-walk/src/${n}.js`])),
};
/** What somebody may see who has not come in yet: the door, and what it needs to speak. */
const OPEN = new Set(["/door", "/eye/door.js", "/lang/languages.json", "/lang/words.js", "/lang/page.js", ...Object.keys(LANGUAGES).flatMap((code) => [`/lang/${code}/interface.json`, `/lang/${code}/grammar.js`])]);
/** Pages that are nothing without a story. */
const NEEDS_STORY = new Set(["/", "/walk"]);
const HERE = dirname(fileURLToPath(import.meta.url)), PORT = 6873, TELEMETRY_PORT = 6876, MOST_BODY = 8192, SEED = 10001, WORLD = "alderweir";
/** How many calls to the game master, and how many pictures, may be under way at once for everybody together. */
const CALLS = Number(process.env.WALKABLE_CALLS) || 2, PICTURES = 2, WAITING = 4;
/** A story nobody has touched for so long is put away, and read again when somebody comes back to it. */
const LEFT = 30 * 60_000, SWEEP = 5 * 60_000, COOKIE = "walkable";
const load = async (path) => JSON.parse(await readFile(join(HERE, path), "utf8"));
/** Everything that is wrong with a finished world, in words its writer can act on. */
export function worldFaults(parts) {
  const isObject = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x), shapeless = ["recipe", "life", "story", "holding", "trade", "skills", "making", "wild", "folk", "look", "things"].filter((k) => !isObject(parts?.[k])).map((k) => `${k} is missing, or is not what it should be`);
  if (parts?.data !== undefined && !(isObject(parts.data) && [parts.data.people, parts.data.factions].every((l) => Array.isArray(l) && l.every((x) => isObject(x) && typeof x.name === "string")))) shapeless.push("data needs a list of people and a list of factions, each with a name; either list may be empty");
  if (parts?.peoples !== undefined && (!isObject(parts.peoples) || !Object.hasOwn(parts.peoples, "dial"))) shapeless.push("peoples needs a dial and a list of the peoples in this world");
  if (parts?.life?.player?.nature != null && !natureChoice(parts.life.player.nature)) shapeless.push("the player needs a known nature and, where it changes, a known animal");
  if (shapeless.length) return shapeless;
  // Whatever else is out of shape is still said, and not thrown at whoever asked.
  try { return [...lookFaults(parts), ...storyFaults(parts.story, parts), ...sortFaults(parts.things), ...holdingFaults(parts.holding, (kind) => entryFor(parts.things, kind)), ...tradeFaults(parts.trade, { ...parts, thingName: parts.data?.factions?.find((f) => f?.goal === "find")?.target }, (kind) => entryFor(parts.things, kind)), ...skillFaults(parts.skills, parts, (kind) => entryFor(parts.things, kind)), ...passageFaults(parts.passage, parts), ...wideFaults(parts, (kind) => entryFor(parts.things, kind)), ...makingFaults(parts.making, parts, (kind) => entryFor(parts.things, kind)), ...wildFaults(parts.wild), ...folkFaults(parts.folk), ...peopleFaults(PEOPLES), ...peopleFaults(parts.peoples), ...natureFaults(NATURES), ...natureFaults(parts.natures), ...roadFaults(parts.road, (kind) => entryFor(parts.things, kind)), ...languageFaults(parts.language)]; } catch (error) { return [`something in the world is not what it should be: ${error.message}`]; }
}
/** All of one world: `data/<name>.world.json` says which file each part is in. A story with something wrong in it is not started. */
export async function content(name = WORLD, seed = SEED) {
  const made = await load(`data/${name}.world.json`), mixed = mixFaults(made);
  if (mixed.length) throw new Error(`The world "${name}" cannot be put together:\n- ${mixed.join("\n- ")}`);
  const parts = worldOf(made, seed), wrong = worldFaults(parts);
  if (wrong.length) throw new Error(`The world "${name}" cannot be played yet:\n- ${wrong.join("\n- ")}`);
  return parts;
}
/** A player who has said nothing of themselves yet. */
const NOBODY_YET = { name: "", who: "", looks: "", want: "" };
/** The only player there is, where there are no accounts: in tests, and nowhere else. */
const ALONE = { id: null, name: null, isAdmin: true, isFirst: true };

/**
 * The server for one folder of saves. `accounts` is who may play; without it there is one player, who needs no password.
 * `hosts` are more names it goes by, reached through a proxy with a certificate.
 */
export async function makeServer({ folder = join(HERE, "saves"), seed = SEED, port = PORT, ask: master = askMaster, painter: given, world = WORLD, parts: ready, hasTowns = true, accounts = null, hosts: more = [], isForgetful = false } = {}) {
  const stories = new Stories(folder), hosts = [`localhost:${port}`, `127.0.0.1:${port}`, ...more], origins = [...hosts.map((h) => `http://${h}`), ...more.map((h) => `https://${h}`)];
  const usage = await Usage.open(folder), calls = new Line(CALLS, WAITING), pictures = new Line(PICTURES);

  /** The game master, for one person: they wait their turn, and what they use is counted as theirs. */
  const askerFor = (person) => (text, options) => calls.run(async () => {
    try { const told = await master(text, options); usage.add(person.id, { calls: told.calls ?? 1, tokens: told.tokens ?? 0 }); return told; } catch (error) { usage.add(person.id, { calls: error.calls ?? 1, tokens: error.tokens ?? 0 }); throw error; }
  }, person.id, () => new Fault(429, "no.line"));

  // --- Stories and worlds -------------------------------------------------------------------------------------------------
  /** Everything that is open, by name: what is being read counts already, so that nothing is ever open twice. */
  const tables = new Map(), worlds = new Map(), links = new Map();
  const once = (map, key, make) => { if (!map.has(key)) { const p = make(); map.set(key, p); p.catch(() => { if (map.get(key) === p) map.delete(key); }); } return map.get(key); };
  const linkOf = (id) => once(links, id, () => stories.linkOf(id));
  const firstId = () => accounts?.first?.id ?? null;
  const isTheirs = async (person, id) => { const { owner } = await linkOf(id); return owner === null ? person.isFirst : owner === person.id; };
  /** Whether a story is there for somebody. One that is not theirs is as good as not there. */
  const mayOpen = async (person, id) => (await stories.has(id)) && (id !== FIRST || !accounts || (await stories.hasFirst())) && isTheirs(person, id);
  /** Where somebody's own things are kept. The first administrator's are where they were when there was only one player. */
  const deskOf = (person) => (person.isFirst ? folder : join(folder, "desks", person.id));

  async function readTable(person, id, fresh = null) {
    const parts = fresh ?? (id === FIRST ? ready ?? await content(world, seed) : await stories.world(id)), home = await stories.homeOf(id);
    const place = await once(worlds, home, () => World.open(home, given ?? new Painter(join(home, "portraits"), { style: parts.story.style, work: (prompt, to, from, by) => pictures.run(() => { usage.add(by, { pictures: 1 }); return paint(prompt, to, from); }, by) })));
    const table = await Table.open({ id, home: stories.folderOf(id), parts, world: place, seed, stories, hasTowns, isQuiet: (await linkOf(id)).isQuiet, isShared: Boolean((await linkOf(id)).world), ask: askerFor(person), maker: makerFor(person), want: (one, number, isHurt) => place.painter.want(one, number, isHurt, person.id), moved: (name) => { if (telling === id) { telemetry.region = region(table.game); telemetry.update(table.shown.map, name); } } });
    return table;
  }
  async function tableOf(person, id) {
    if (!(await mayOpen(person, id))) throw new Fault(404, "no.story");
    const table = await once(tables, id, () => readTable(person, id)); table.last = Date.now(); return table;
  }
  /** The story somebody had open last, or null if they have none yet. */
  const current = new Map();
  async function currentOf(person) {
    if (!current.has(person.id)) { const id = await stories.current(deskOf(person)); current.set(person.id, (await mayOpen(person, id)) ? id : null); }
    return current.get(person.id);
  }
  /** The story a page speaks for: the one it names, or whatever its reader had open last. */
  async function asked(person, which) { const id = which ?? await currentOf(person); if (id === null) throw new Fault(404, "no.story-yet"); return tableOf(person, id); }

  /** Makes a story the one somebody has open. It has a save of its own before it is, and becomes that in one stroke. */
  async function choose(person, id) {
    const table = await tableOf(person, id);
    await table.keepFirst();
    await stories.choose(id, deskOf(person)); current.set(person.id, id);
    if (person.isFirst) follow(table);
    await stories.note(id, table.about()).catch((error) => console.error(error));
  }

  // A companion program is told of the first administrator's story, and of nobody else's.
  const telemetry = new Telemetry(join(folder, "telemetry.json"), {}); let telling = null;
  function follow(table) { const isOther = telling !== null && telling !== table.id; telling = table.id; telemetry.region = region(table.game); telemetry.update(table.shown.map, isOther ? "/new" : null); }

  const sweep = setInterval(async () => {
    for (const [id, coming] of tables) { const table = await coming.catch(() => null); if (table && id !== telling && table.isIdle(Date.now() - LEFT)) { table.isGone = true; tables.delete(id); } }
  }, SWEEP).unref();

  // --- Making worlds ------------------------------------------------------------------------------------------------------
  const makerFor = (person) => new Creation({ ask: askerFor(person), log: (line) => mkdir(folder, { recursive: true }).then(() => appendFile(join(folder, "worlds.jsonl"), `${JSON.stringify(line)}\n`)).catch((error) => console.error(error)) }), maker = makerFor(ALONE);
  /** What each person is making: { isMaking, making }. `making` is the world, until it is begun: { key, draft, made, bare, told, seed }. It is written down, since it may have cost something. */
  const benches = new Map();
  const benchOf = (person) => once(benches, person.id, async () => ({ isMaking: false, at: join(deskOf(person), "making.json"), making: await readJson(join(deskOf(person), "making.json")).catch(() => null) }));
  const keepMaking = async (bench, next) => { bench.making = next; await mkdir(dirname(bench.at), { recursive: true }); await writeWhole(bench.at, JSON.stringify(next)); };
  const alone = async (person, work) => { const bench = await benchOf(person); if (bench.isMaking) throw new Fault(409, "no.making"); bench.isMaking = true; try { return await work(bench); } finally { bench.isMaking = false; } };
  /* What was written down by an older game may make no sense to this one, and is let go. */
  const shownMaking = ({ making }) => { try { return making && { ...maker.preview(making), key: making.key }; } catch { return null; } };

  /** Begins a story for somebody in a world that is kept, and opens it. If it cannot be opened, there is no such story. */
  async function begin(person, worldId, basis, draft) {
    const whole = await makerFor(person).finish(draft, basis), wrong = worldFaults(whole);
    if (wrong.length) { console.error(wrong); throw new Fault(500, "no.world-broke"); }
    const id = await stories.reserve({ owner: person.id, world: worldId });
    // Nobody can find it until its first save is written.
    try { const table = await readTable(person, id, whole); await table.keepFirst(); await stories.publish(id, whole); tables.set(id, Promise.resolve(table)); await choose(person, id); } catch (error) { tables.delete(id); await stories.drop(id).catch(() => {}); throw error; }
    return id;
  }

  // Whatever the first administrator had open is open again.
  const first = accounts ? accounts.first : ALONE; if (first) { const id = await currentOf(first); if (id) follow(await tableOf(first, id)); }

  /** What everybody may know of a shared world, and its maker of their own: never who hides what, or what was asked for. */
  const shownWorld = async (person, { id, maker: by, isShared, made, ...seen }) => {
    // Shelves written before the player could choose did not list the peoples of the world.
    const peoples = seen.peoples ?? peoplesOnShelf(await stories.basis(id));
    return { ...seen, ...(peoples ? { peoples } : {}), id, made, isShared: Boolean(isShared), isMine: by === person.id, by: accounts?.person(by)?.name ?? null };
  };
  /** A world somebody may begin a story in: a shared one, or their own. */
  async function worldFor(person, id) { const about = (await stories.hasWorld(id)) ? await stories.aboutWorld(id) : null; if (!about || !(about.isShared || about.maker === person.id)) throw new Fault(404, "no.world-here"); return about; }

  /** What is done with stories and worlds, and not within a story. */
  const shelfWork = {
    "/stories/open": async (person, { id }) => { await choose(person, typeof id === "string" ? id : ""); return { id }; },
    // Only a story in a world of its own folder has others to be heard of in.
    "/stories/quiet": async (person, { id, isQuiet }) => {
      const table = await tableOf(person, typeof id === "string" ? id : ""), link = await linkOf(id); if (!link.world || typeof isQuiet !== "boolean") throw new Fault(404, "no.story");
      await stories.link(id, { ...link, isQuiet }); link.isQuiet = isQuiet; await table.keepQuiet(isQuiet); return {};
    },
    // A page says which world it is looking at, by its key: another may have been made since, in another tab.
    "/create/world": (person, { draft, key }) => alone(person, async (bench) => { await keepMaking(bench, { ...(await makerFor(person).draw(draft, bench.making && bench.making.key === key ? bench.making : null)), key: randomUUID() }); return shownMaking(bench); }),
    "/create/begin": (person, { draft, key }) => alone(person, async (bench) => {
      const { making } = bench;
      if (!making) throw new Fault(409, "no.world");
      if (making.key !== key || (draft?.language !== undefined && draft.language !== making.draft.language)) throw new Fault(409, "no.world-other");
      // The world is kept without whoever its maker plays in it: that is nobody's business, and the next player says it for themselves.
      const { key: _, ...basis } = making, { you, begins, hasTies, ...plain } = making.draft, kept = { ...basis, draft: { ...plain, you: NOBODY_YET, begins: "road", hasTies: false } };
      const worldId = await stories.addWorld(kept, { ...maker.preview(kept), maker: person.id, isShared: false, made: Date.now() });
      let id; try { id = await begin(person, worldId, kept, draft); } catch (error) { await stories.dropWorld(worldId).catch(() => {}); throw error; }
      // The story is open by now, so nothing may fail it any more.
      bench.making = null; await keepMaking(bench, null).catch((error) => console.error(error)); return { id };
    }),
    "/worlds/begin": (person, { world: id, draft }) => alone(person, async () => { await worldFor(person, id); return { id: await begin(person, id, await stories.basis(id), draft) }; }),
    // Only its maker shares a world, or stops. Whoever plays in it already goes on.
    "/worlds/share": async (person, { world: id, isShared }) => { const about = await worldFor(person, id); if (about.maker !== person.id || typeof isShared !== "boolean") throw new Fault(404, "no.world-here"); await stories.noteWorld(id, { ...about, isShared }); return {}; },
  };

  // --- People -------------------------------------------------------------------------------------------------------------
  const cookie = (request, token, isEnd = false) => `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${isEnd ? 0 : SIGNED_IN / 1000}${more.includes(request.headers.host) ? "; Secure" : ""}`;
  const tokenOf = (request) => (request.headers.cookie ?? "").split(";").map((c) => c.trim().split("=")).find(([n]) => n === COOKIE)?.[1] ?? null;
  const personOf = (request) => (accounts ? accounts.by(tokenOf(request)) : ALONE);
  const doorFile = join(folder, "first-door.txt"), linkTo = (request, kind, token) => `${request ? `${more.includes(request.headers.host) ? "https" : "http"}://${request.headers.host}` : more.length ? `https://${more[0]}` : `http://localhost:${port}`}/door#${kind}=${token}`;
  if (accounts && (!accounts.first || isForgetful)) {
    const token = accounts.first ? await accounts.invite("reset", accounts.first.id) : await accounts.invite("first");
    await writeWhole(doorFile, `${linkTo(null, accounts.first ? "reset" : "join", token)}\n`, { mode: 0o600 });
  }
  const come = (request, { person, token }) => { if (person.isFirst) rm(doorFile, { force: true }).catch(() => {}); return { body: { name: person.name, language: person.language }, cookie: cookie(request, token) }; };
  /** What can be asked for at the door, before anybody is known. */
  const doorWork = {
    "/door/in": async (request, body) => come(request, await accounts.enter(body)),
    "/door/join": async (request, body) => { const one = await accounts.join(body); if (one.person.isFirst) { const id = await currentOf(one.person); if (id) follow(await tableOf(one.person, id)); } return come(request, one); },
    "/door/reset": async (request, body) => come(request, await accounts.reset(body)),
    "/door/out": async (request) => { await accounts.leave(tokenOf(request) ?? ""); return { body: {}, cookie: cookie(request, "", true) }; },
  };
  const isBoss = (person) => { if (!person.isAdmin) throw new Fault(404, "no.thing"); };
  const houseWork = {
    "/me/password": async (person, body, request) => come(request, await accounts.change(person, body)),
    "/me/language": async (person, { language }) => { await accounts.speak(person, language); return { body: {} }; },
    "/house/invite": async (person, _, request) => { isBoss(person); return { body: { link: linkTo(request, "join", await accounts.invite("join")) } }; },
    "/house/reset": async (person, { id }, request) => { isBoss(person); const one = accounts.person(id); if (!one) throw new Fault(404, "door.nobody"); return { body: { link: linkTo(request, "reset", await accounts.invite("reset", one.id)) } }; },
    "/house/shut": async (person, { id, isShut }) => { isBoss(person); await accounts.shut(id, isShut); return { body: {} }; },
    "/house/most": async (person, { most }) => { isBoss(person); if (!Number.isInteger(most) || most < 1 || most > 100_000) throw new Fault(400, "house.number"); await usage.setMost(most); return { body: {} }; },
    "/house/seen": async (person) => { isBoss(person); await usage.putAside(); return { body: {} }; },
  };
  /** What the administrator is told when somebody has used a great deal. */
  const noticeFor = (person) => { const n = person.isAdmin && accounts ? usage.notice() : null; return n && { day: n.day, who: n.who.map((w) => ({ name: accounts.person(w.id)?.name ?? "?", calls: w.calls })) }; };
  /** When everything was last copied, where that is done, and whether it got to the second disk: { at, isLate, second }. See ops/backup.mjs. */
  async function lastCopy() { const kept = await readJson(join(dirname(folder), "backup.json")).catch(() => null), at = Date.parse(kept?.at); return Number.isFinite(at) ? { at, isLate: Date.now() - at > 2 * 86_400_000, second: kept.second === true } : null; }
  /** Everybody, with their stories by title and what they used: never a word of what is told in them. */
  async function household() {
    const all = await stories.all(), hasFirst = await stories.hasFirst();
    return { most: usage.most, backup: await lastCopy(), people: accounts.people.map((p) => ({ id: p.id, name: p.name, isFirst: p.isFirst, isShut: p.isShut, used: usage.of(p.id), stories: all.filter((s) => (s.id !== FIRST || hasFirst) && (s.owner ?? firstId()) === p.id).map(({ title, last }) => ({ title: title ?? null, last: last ?? null })) })) };
  }

  // --- Requests -----------------------------------------------------------------------------------------------------------
  async function post(request, name, which, zone) {
    // Any web page can send a request to localhost, and this one starts an agent. Only our own page may.
    if (!origins.includes(request.headers.origin)) throw new Fault(403, "no.stranger");
    if (!request.headers["content-type"]?.startsWith("application/json")) throw new Fault(415, "no.json-only");
    const isDoor = Boolean(accounts) && Object.hasOwn(doorWork, name), isHouse = Boolean(accounts) && Object.hasOwn(houseWork, name), isShelf = Object.hasOwn(shelfWork, name), person = personOf(request);
    if (!person && !isDoor) throw new Fault(401, "no.door");
    let text = "";
    for await (const part of request) { text += part; if (text.length > MOST_BODY) throw new Fault(413, "no.long"); }
    let body;
    try { body = JSON.parse(text || "{}"); } catch { throw new Fault(400, "no.json"); }
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Fault(400, "no.json");
    if (isDoor) return doorWork[name](request, body);
    if (isHouse) return houseWork[name](person, body, request);
    if (isShelf) return { body: await shelfWork[name](person, body) };
    // Saying one is still there is not a move, so it may come at any time.
    if (name === "/here") { const id = which ?? await currentOf(person); if (person.isFirst && id !== null && id === telling) telemetry.here(body); return { body: {} }; }
    if (!MOVES.has(name)) throw new Fault(404, "no.thing");

    return { body: await (await asked(person, which)).act(name, body, zone) };
  }

  const json = (x) => ["application/json", JSON.stringify(x)];
  async function get(request, name, which) {
    const person = personOf(request), isFile = Object.hasOwn(FILES, name), file = async () => [name.endsWith(".js") ? "text/javascript" : name.endsWith(".json") ? "application/json" : "text/html", await readFile(join(HERE, FILES[name]))];
    // For whatever looks after the server: it says that the game is up, and nothing else.
    if (name === "/health") return json({ ok: true });
    if (OPEN.has(name) && (accounts || name !== "/door")) return file();
    // A page sends its reader to the door; anything else says that it is shut.
    if (!person) { if (NEEDS_STORY.has(name) || (isFile && FILES[name].endsWith(".html"))) return { to: "/door" }; throw new Fault(401, "no.door"); }
    if (NEEDS_STORY.has(name) && (await currentOf(person)) === null) return { to: "/stories" };
    if (name === "/house" || name === "/house.json") { if (!accounts || !person.isAdmin) throw new Fault(404, "no.thing"); }
    if (name === "/") return ["text/html", await readFile(join(HERE, "index.html"))];
    if (isFile) return file();
    if (name === "/me.json") return json({ name: person.name, isAdmin: Boolean(accounts) && person.isAdmin, language: person.language ?? null, notice: noticeFor(person) });
    if (name === "/house.json") return json(await household());
    if (name === "/stories.json") {
      const now = await currentOf(person), hasFirst = !accounts || (await stories.hasFirst()), mine = (await stories.all()).filter((s) => (s.id !== FIRST || hasFirst) && (s.owner === null ? person.isFirst : s.owner === person.id));
      return json(await Promise.all(mine.map(async ({ owner, world: place, isQuiet, ...one }) => { const s = { ...one, ...(place ? { isQuiet } : {}) }; return (s.id === now ? { ...(await tableOf(person, s.id)).about(), ...s, last: undefined, isOpen: true } : { ...s, isOpen: false }); })));
    }
    if (name === "/worlds.json") return json(await Promise.all((await stories.allWorlds()).filter((w) => w.isShared || w.maker === person.id).map((w) => shownWorld(person, w))));
    if (name === "/create.json") { const bench = await benchOf(person); return json({ archetypes: ARCHETYPES, natures: natureChoices(), dials: Object.keys(DIALS), begins: BEGINS, hardness: Object.keys(HARDNESS), made: shownMaking(bench), isMaking: bench.isMaking, tells: Object.fromEntries(TELLS.map((code) => [code, LANGUAGES[code]])) }); }
    if (name === "/telemetry") { if (!person.isFirst || !telemetry.now) throw new Fault(404, "no.thing"); return json(telemetry.snapshot()); }

    const hex = /^\/land\/(-?\d{1,5}),(-?\d{1,5})$/.exec(name), far = /^\/far\/(-?\d{1,5}),(-?\d{1,5})$/.exec(name), face = /^\/portrait\/(\d{1,8})(-hurt)?$/.exec(name);
    if (!hex && !far && !face && !["/look.json", "/things.json", "/words", "/region", "/state", "/eye-state"].includes(name)) throw new Fault(404, "no.thing");
    const table = await asked(person, which), { id, game, shown, settled, isBusy } = table;
    if (name === "/look.json") return json(settled.parts.look);
    if (name === "/things.json") return json(settled.parts.things);
    if (name === "/words") return json({ ...settled.words, tale: id });
    if (name === "/region") return json({ ...settled.region, tale: id });
    if (name === "/state") return json({ ...shown.map, tale: id, isBusy });
    if (name === "/eye-state") return json({ ...shown.eye, tale: id, isBusy });
    if (hex) { const l = table.land(`${hex[1]},${hex[2]}`); if (!l) throw new Fault(404, "no.far"); return json(l); }
    if (far) return json(table.far(+far[1], +far[2]));
    const one = game.personAt(+face[1]);
    // Only faces the player has met; asking for another is the same as asking for nothing.
    if (!one || !game.S.met.includes(one.name) || (face[2] && !game.S.people[one.name].hurt)) throw new Fault(404, "no.thing");
    // One that is wanting is asked for, once: an animal may be bought, or have been met before animals were painted.
    try { return ["image/jpeg", await readFile(table.face(one.name, Boolean(face[2])))]; } catch { if (one.beast) table.paint([one.name]); throw new Fault(404, "no.unpainted"); }
  }

  /** How many requests that change something are being seen to. */
  let underWay = 0;
  const server = createServer(async (request, response) => {
    const send = (status, type, body, headers = {}) => response.writeHead(status, { "content-type": type.startsWith("image") ? type : `${type}; charset=utf-8`, "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "SAMEORIGIN", ...headers }).end(body);
    try {
      if (!hosts.includes(request.headers.host)) throw new Fault(403, "no.stranger");
      const { pathname, searchParams } = new URL(request.url, "http://localhost"), which = searchParams.get("story") || null;
      if (request.method === "POST" && server.isEnding) throw new Fault(503, "no.ending");
      if (request.method === "POST") underWay++;
      if (request.method === "POST") try { const { body, cookie: kept } = await post(request, pathname, which, searchParams.get("zone")); return send(200, "application/json", JSON.stringify(body), kept ? { "set-cookie": kept } : {}); } finally { underWay--; }
      if (request.method !== "GET") throw new Fault(405, "no.method");
      const found = await get(request, pathname, which);
      // The browser's own count of the days begins again whenever a page is opened.
      const token = accounts && found[0] === "text/html" && personOf(request) ? { "set-cookie": cookie(request, tokenOf(request)) } : {};
      return found.to ? send(302, "text/plain", "", { location: found.to }) : send(200, ...found, token);
    } catch (error) {
      if (!(error instanceof Fault) && !(error instanceof Refusal)) console.error(error);
      const status = error.status ?? (error instanceof Refusal ? 422 : 500);
      return send(status, "application/json", JSON.stringify(error.say ? { error: error.message, say: error.say } : { error: String(message("no.broke")), say: ["no.broke"] }));
    }
  });
  server.on("close", () => { clearInterval(sweep); for (const w of worlds.values()) w.then((x) => { x.isClosed = true; }, () => {}); if (usage.timer) usage.save().catch(() => {}); });
  /** Takes nothing more, and waits for whatever was asked for already to be told and kept, for so long at most. */
  const finish = async (most = 180_000) => {
    server.isEnding = true; const until = Date.now() + most, soon = (work) => Promise.race([work, new Promise((done) => { setTimeout(done, 5000).unref(); })]);
    while (underWay && Date.now() < until) await new Promise((done) => setTimeout(done, 100));
    await soon(usage.save().catch(() => {}));
    server.close(); server.closeAllConnections();
  };
  return Object.assign(server, { finish, telemetry, isNew: Boolean(accounts) && !accounts.first, doorFile });
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const words = process.argv.slice(2), at = words.indexOf("--world"), world = at < 0 ? WORLD : words[at + 1];
  if (!/^[a-z][a-z0-9-]*$/.test(world ?? "")) throw new Error("--world needs the name of a world, as in data/<name>.world.json");
  // Each world keeps its own saves; the first one has them where they have always been.
  const home = process.env.WALKABLE_SAVES || join(HERE, "saves"), folder = world === WORLD ? home : join(home, world), hosts = (process.env.WALKABLE_HOSTS ?? "").split(",").map((h) => h.trim()).filter(Boolean), isForgetful = words.includes("--forgotten");
  const server = await makeServer({ folder, world, hosts, isForgetful, accounts: await Accounts.open(folder), seed: Number(words.find((w) => /^\d+$/.test(w))) || SEED });
  server.listen(PORT, "127.0.0.1", () => { console.log(`http://localhost:${PORT}`); if (server.isNew || isForgetful) console.log(`the way in for the administrator is in ${server.doorFile}`); });
  // Told to go, it lets whatever is being told come to its end first.
  for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => server.finish().finally(() => process.exit(0)));
  if (words.includes("--telemetry-lan")) await openDoor(server.telemetry, join(home, "telemetry.token"), TELEMETRY_PORT);
}

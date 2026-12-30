// What the player is living through, written to one small file for a companion program (Familiar) to read.
// It is built from the same view the page is sent, so it holds nothing the player has not learned.
// TELEMETRY.md describes the file.
import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname } from "node:path";

const FORMAT = 1, KEPT = 64, GONE = 12_000, STORY = 3, LONGEST = 160, MOST_READERS = 16;
/** What the page may say is on screen, and whether somebody speaking then would be in the way. */
const SCREENS = { world: false, map: false, typing: true, waiting: true, title: true, away: true };

const nameOf = (p) => p.name ?? p.words;
const known = (v) => [...v.people, ...v.met].filter((p) => p.name);
const promises = (v) => [...v.people, ...v.met].flatMap((p) => p.deals.map((what) => ({ with: nameOf(p), what })));
const isNew = (list, before) => { const had = new Set(before.map((x) => JSON.stringify(x))); return list.filter((x) => !had.has(JSON.stringify(x))); };
/** Things carried may come twice, so they are counted off one by one. */
function without(list, taken) { const rest = [...list]; for (const x of taken) { const i = rest.indexOf(x); if (i >= 0) rest.splice(i, 1); } return rest; }

/** Everything that happened between two views, as { kind, ...details }, in the order it is best told. */
export function happened(was, now) {
  const out = [], WOUNDS = ["unhurt", "hurt", "badly hurt", "down"], last = was.story.at(-1)?.n ?? 0;
  for (const t of now.story.filter((x) => x.n > last && !x.isAside && !x.isPrivateNature)) out.push(t.can ? { kind: "turn", said: t.action, telling: t.telling, can: t.can } : { kind: "noticed", text: t.telling });
  if (now.title !== was.title) out.push({ kind: "moved", from: was.title, to: now.title, indoors: now.indoors });
  if (now.wounds !== was.wounds) out.push({ kind: WOUNDS.indexOf(now.wounds) > WOUNDS.indexOf(was.wounds) ? "hurt" : "healed", from: was.wounds, to: now.wounds });
  for (const thing of without(now.carried, was.carried)) out.push({ kind: "took", thing });
  for (const thing of without(was.carried, now.carried)) out.push({ kind: "parted_with", thing });
  for (const p of isNew(known(now).map(({ name, role }) => ({ name, role })), known(was).map(({ name, role }) => ({ name, role })))) out.push({ kind: "met", ...p });
  for (const j of now.journal.slice(0, now.journal.length - was.journal.length).filter((j) => !j.isPrivateNature).reverse()) out.push({ kind: "journal", how: j.how, text: j.text });
  for (const d of isNew(promises(now), promises(was))) out.push({ kind: "promise", ...d });
  for (const f of now.factions) {
    const old = was.factions.find((x) => x.name === f.name);
    if (old && old.feeling !== f.feeling) out.push({ kind: "feeling", faction: f.name, from: old.feeling, to: f.feeling });
    if (f.drawn && f.drawn !== old?.drawn) out.push({ kind: "survey", faction: f.name, drawn: f.drawn });
  }
  if (now.clock.part !== was.clock.part) out.push({ kind: "time", part: now.clock.part, day: now.clock.day, dark: now.clock.dark });
  return out;
}

export class Telemetry {
  constructor(file, region) { Object.assign(this, { file, region, screen: "away", looking: null, hereAt: 0, page: null, isFlat: false, writing: null, isStale: false }); this.begin(); }

  begin() { Object.assign(this, { session: randomUUID(), seq: 0, events: [], now: null }); }

  /** Takes up the state after an action. Going back is told as one event: what was undone did not happen. */
  update(v, action = null) {
    const was = this.now, isNewStory = action === "/new";
    if (isNewStory) this.begin();
    const list = !was ? [] : isNewStory ? [{ kind: "new_story" }] : action === "/undo" ? [{ kind: "taken_back" }] : happened(was, v);
    this.now = v;
    for (const e of list) this.events.push({ seq: ++this.seq, at: new Date().toISOString(), day: v.clock.day, time: v.clock.time, ...e });
    this.events = this.events.slice(-KEPT);
    if (this.isHere) this.write();
  }

  /**
   * The page says every few seconds that somebody is there, and what is on their screen. A second page left
   * open behind the one being played also calls. Its being out of sight is no news of the player, and the flat
   * map gives way to the 3D view altogether, since a browser may call a tab visible when it is not.
   */
  here({ screen, looking, page = null, isFlat = false }) {
    const isOther = page !== this.page && this.isHere && this.screen !== "away";
    if (isOther && (screen === "away" || (isFlat && !this.isFlat))) return;
    Object.assign(this, { page, isFlat: Boolean(isFlat) });
    this.screen = Object.hasOwn(SCREENS, screen ?? "") ? screen : "world";
    this.looking = typeof looking === "string" && looking ? looking.slice(0, LONGEST) : null;
    this.hereAt = Date.now();
    this.write();
    clearTimeout(this.leaving);
    this.leaving = setTimeout(() => this.write(), GONE + 100).unref();
  }

  get isHere() { return Date.now() - this.hereAt < GONE; }

  snapshot() {
    const v = this.now, { inside } = v;
    return {
      format: FORMAT, game: "infinite-adventure", session_id: this.session, written_at: new Date().toISOString(),
      connected: this.isHere, screen: this.isHere ? this.screen : "away", quiet: !this.isHere || SCREENS[this.screen],
      story: { region: this.region.name, about: this.region.sentence, seed: v.seed, turn: v.turn },
      player: { name: v.self.name, who: v.self.who, wounds: v.wounds, carried: v.carried, money: v.purse?.words ?? null },
      clock: v.clock, weather: v.weather,
      place: { title: v.title, look: v.look, indoors: v.indoors, building: inside?.kind ?? null, floor: inside?.floor ?? null, at_m: v.at },
      looking_at: this.looking,
      people_here: v.people.map((p) => ({ name: p.name, looks: p.words, role: p.role, faction: p.faction, state: p.state || null })),
      question: v.trip?.canGo ? String(v.trip.words) : null,
      recent: v.story.filter((t) => !t.isAside && !t.isPrivateNature).slice(-STORY).map((t) => ({ said: t.action, telling: t.telling, can: t.can, place: t.place, day: t.clock.day, time: t.clock.time })),
      factions: v.factions.map(({ name, feeling, wish, drawn }) => ({ name, feeling, wish, drawn })), promises: promises(v), events: this.events,
    };
  }

  /** Written beside the file and moved over it, so a reader never sees half. Trouble here never reaches the game. */
  write() {
    if (!this.now) return;
    this.isStale = true;
    this.writing ??= (async () => {
      try {
        await mkdir(dirname(this.file), { recursive: true });
        while (this.isStale) { this.isStale = false; await writeFile(`${this.file}.new`, JSON.stringify(this.snapshot(), null, 1)); await rename(`${this.file}.new`, this.file); }
      } catch (error) { console.error(`telemetry: ${error.message}`); } finally { this.writing = null; }
    })();
  }
}

/** The password for reading over the network: made once, and kept where only this user can read it. */
export async function tokenIn(file) {
  const old = await readFile(file, "utf8").catch((error) => { if (error.code === "ENOENT") return ""; throw error; });
  if (old.trim()) return old.trim();
  const token = randomBytes(24).toString("base64url");
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, `${token}\n`, { mode: 0o600 });
  return token;
}

/**
 * A door for other computers that opens on the telemetry and nothing else. The game itself stays on this
 * machine: its other addresses move the story and start an agent.
 */
export function telemetryDoor(telemetry, token) {
  const digest = (text) => createHash("sha256").update(text).digest(), wanted = digest(`Bearer ${token}`);
  const door = createServer((request, response) => {
    const send = (status, body, more = {}) => response.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff", ...more }).end(JSON.stringify(body));
    if (!timingSafeEqual(digest(request.headers.authorization ?? ""), wanted)) return send(401, { error: "A token is needed." }, { "www-authenticate": "Bearer" });
    if (request.method !== "GET") return send(405, { error: "This can only be read." }, { allow: "GET" });
    if (request.url !== "/telemetry") return send(404, { error: "Only /telemetry is here." });
    // Before there is any story there is nothing to tell. Whatever goes wrong here, the game beside it goes on.
    if (!telemetry.now) return send(503, { error: "No story is open yet." }, { "retry-after": "10" });
    try { return send(200, telemetry.snapshot()); } catch (error) { console.error(`telemetry: ${error.message}`); return send(500, { error: "This cannot be told now." }); }
  }).on("error", (error) => console.error(`telemetry for other computers: ${error.message}`));
  door.maxConnections = MOST_READERS; return door;
}

/** Opens the door, with the token kept in `file`. If it cannot be opened the log says why, and the game is played without it. */
export async function openDoor(telemetry, file, port, host = "0.0.0.0") {
  try { const door = telemetryDoor(telemetry, await tokenIn(file)); return door.listen(port, host, () => console.log(`telemetry for other computers: port ${port}, token in ${file}`)); } catch (error) { console.error(`telemetry for other computers: ${error.message}`); return null; }
}

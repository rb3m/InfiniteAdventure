// One story that is open, with everything it takes to play it. There may be as many as there are players, and none of them waits
// for another. What they share if they are played in one world is that world's towns and faces, and nothing else.
import { fameOf } from "./fame.mjs";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { wakeTowns } from "./factions.mjs";
import { Fault } from "./fault.mjs";
import { Game } from "./game.mjs";
import { sitterOf } from "./looks.mjs";
import { orNull, writeWhole } from "./stories.mjs";
import { crossingHere } from "./trek.mjs";
import { barred, HOME_ZONE, passagesHere, zoneOf } from "./zones.mjs";
import { chosen, talesOf } from "./tales.mjs";
import { townWanted } from "./towns.mjs";
import { writeIn } from "./casts.mjs";
import { distant, land, look, region, view } from "./view.mjs";

const MOST_WAITS = 2000, PAUSE = 100;
const named = (x) => { if (typeof x !== "string" || !x) throw new Fault(400, "no.name"); return x; };
const sum = (n) => { if (!Number.isInteger(n)) throw new Fault(400, "no.price"); return n; };
const seller = (key) => { const n = /^n(\d{1,8})$/.exec(named(key))?.[1]; if (n === undefined) throw new Fault(400, "no.person"); return Number(n); };

/** What can be done in a story, by the address it is asked at. What one gives back is done once the move is safely kept. */
const ACTIONS = (t) => ({
  "/turn": async ({ words }) => {
    if (words !== undefined && (typeof words !== "string" || !words.trim())) throw new Fault(400, "no.words");
    const told = await t.game.turn(words, t.ask);
    return () => t.paint(told.people);
  },
  "/nature": async ({ how, who }) => { await t.game.ownNature(how, who == null ? null : seller(who)); },
  "/walk": async (body) => { await t.game.walk(body); },
  "/stride": async (body) => { await t.game.stride(body); },
  "/take": async ({ kind }) => { await t.game.take(String(kind)); },
  "/open": async ({ piece }) => { await t.game.open(named(piece)); },
  "/take-out": async ({ piece, kind, isTheirs }) => { await t.game.takeOut(named(piece), named(kind), typeof isTheirs === "boolean" ? isTheirs : null); },
  "/put-in": async ({ piece, kind }) => { await t.game.putIn(named(piece), named(kind)); },
  "/hold": async ({ kind }) => { await t.game.hold(kind === null ? null : named(kind)); },
  "/use": async ({ kind, who }) => { await t.game.use(named(kind), who === undefined || who === null ? null : seller(who)); },
  "/climb": async ({ to }) => { await t.game.climb(to); },
  "/fire": async () => { await t.game.fire(); },
  "/trap": async ({ trap, how }) => { await t.game.trap(named(trap), named(how)); },
  "/seek": async ({ building }) => { await t.game.seek(named(building)); },
  "/lay": async ({ kind }) => { await t.game.lay(named(kind)); },
  "/pay": async () => { await t.game.pay(); },
  "/buy": async ({ who, kind, price }) => { await t.game.deal(seller(who), named(kind), false, sum(price)); },
  "/sell": async ({ who, kind, price }) => { await t.game.deal(seller(who), named(kind), true, sum(price)); },
  "/bank": async ({ who, amount }) => { if (!Number.isInteger(amount) || !amount) throw new Fault(400, "no.sum"); await t.game.save(seller(who), amount); },
  "/learn": async ({ who, skill, price }) => { await t.game.learn(seller(who), named(skill), sum(price)); },
  "/make": async ({ id, who, price }) => { await (who === undefined ? t.game.make(named(id)) : t.game.make(named(id), seller(who), sum(price))); },
  "/pick": async ({ piece, way }) => { await t.game.pick(piece ? { piece: named(piece) } : { way: named(way) }); },
  "/become": async ({ name, who, called }) => { await t.game.become({ name, who, called }); },
  "/skills": ({ skills }) => { t.game.chooseSkills(skills); },
  "/stats": ({ stats }) => { t.game.choose(stats); },
  "/search": async ({ piece }) => { await t.game.search(named(piece)); },
  "/board": async ({ to, how }) => { const { S } = t.game; if (!barred(t.game, S.node.room ? t.game.ground.building(S.node.room) : null, named(to), how ?? "pay", S.trip)) await t.ready(to); await t.game.board(to, how ?? "pay"); },
  "/fit": async ({ means }) => { await t.game.fitOut(means); },
  "/stock": async ({ days }) => { await t.game.stockUp(days); },
  "/set-out": async () => { const to = crossingHere(t.game, t.game.S.node.room ? t.game.ground.building(t.game.S.node.room) : null)?.to; if (to) await t.ready(to, true); await t.game.setOut(); },
  "/trek": async ({ pace, ration, isBack }) => { await t.game.trek({ pace, ration, isBack }); },
  "/along": async ({ who, what, price }) => { await t.game.along(seller(who), named(what), price === undefined ? null : sum(price)); },
  "/wait": async ({ until }) => { await t.game.wait(until); },
  "/undo": () => { t.game.undo(); },
  "/new": async ({ seed: wanted }) => {
    const n = wanted === undefined ? t.game.places.get(HOME_ZONE).seed : wanted;
    if (!Number.isInteger(n) || n < 1 || n > 999_999) throw new Fault(400, "no.seed");
    const next = new Game(t.first, n, null, t.world.townsOf(n));
    // The old story is kept beside the new one, never thrown away.
    await mkdir(t.home, { recursive: true });
    await writeFile(join(t.home, `game-${t.game.seed}-${Date.now()}.json`), JSON.stringify(t.game.toSave()));
    t.game = next; t.begin();
  },
});

/** Their names, to be known before there is a table. */
export const MOVES = new Set(Object.keys(ACTIONS({})));

export class Table {
  /** `ask` and `want` go through whoever plays here, so that what they use is counted as theirs. `stories` keeps the note for the list. */
  constructor(all) { Object.assign(this, { isBusy: false, isWriting: false, isGone: false, last: Date.now(), ...all }); this.actions = ACTIONS(this); if (this.isNew) this.begin(); this.shown = this.#show(); this.#settle(); }

  /** Reads a story from the shelf, all of it, before anybody is told that it is open. */
  static async open({ id, home, parts, world, seed, ...more }) {
    const saved = await readFile(join(home, "game.json"), "utf8").then(JSON.parse, orNull), number = saved?.S?.seed ?? parts.made?.seed ?? seed;
    // Every place the story has been to, whatever it stands in now: a move may be taken back.
    const been = new Set([saved?.S, ...(saved?.past ?? [])].filter(Boolean).flatMap((S) => [zoneOf(S), ...Object.keys(S.away ?? {})])), zones = {}; been.delete(HOME_ZONE);
    // Whoever is on the way to one needs it there when they arrive.
    for (const S of [saved?.S, ...(saved?.past ?? [])]) for (const id of [S?.trek?.to, S?.trek?.from]) if (id) been.add(id); been.delete(HOME_ZONE);
    for (const z of parts.passages ?? []) if (been.has(z.id)) zones[z.id] = { parts: await world.zone(z), seed: z.seed, towns: world.townsOf(z.seed) };
    const first = saved?.S?.away?.[HOME_ZONE]?.seed ?? number;
    return new Table({ ...more, id, home, first: parts, world, isNew: !saved, game: new Game(parts, first, saved, world.townsOf(first), zones) });
  }

  #show() { return { map: view(this.game), eye: look(this.game) }; }
  /** A new story begins with what others are remembered for, and that does not change under its player's feet. */
  begin() { if (this.game.made) this.game.S.tales = chosen(this.world.heardBy(this.id), this.game); }
  /** The place the player is in, as it was made. */
  get parts() { return this.game.parts; }
  /** Sees to it that a place one could go to from here is there to be gone to. */
  async ready(to, isAlone = false) {
    const { game } = this, z = game.zones.find((x) => x.id === to), b = game.S.node.room && game.ground.building(game.S.node.room);
    if (!z || game.hasZone(to) || !(isAlone || passagesHere(game, b).some((p) => p.id === to))) return;
    game.addZone(to, await this.world.zone(z, () => this.maker.place(z, this.first)), z.seed, this.world.townsOf(z.seed));
  }
  /** Whoever comes somewhere for the first time may hear of others there too. */
  #arrived(zone) { const { S } = this.game; if (zoneOf(S) !== zone && !S.tales) this.begin(); }
  /** What a page needs to know of the place itself, as it was when the last move was safely kept: a move under way may yet fail. */
  #settle() {
    const { game } = this, { S } = game, key = `${zoneOf(S)}/${S.seed}/${S.wandered.length}/${S.trek?.means ?? ""}`;
    if (this.settled?.key !== key) this.settled = { key, parts: game.parts, region: region(game), words: region(game, false) };
    Object.assign(this.settled, { ground: game.ground, spot: game.spot(), fame: fameOf(game) });
  }
  /** One piece of land as the page asks for it. */
  /** The mountains as they are seen from far off, or null where there are none. */
  far(i, j) { const { ground, spot } = this.settled; return distant({ ground, spot: () => spot }, i, j); }
  land(hex) { const { ground, spot, fame } = this.settled; return land({ ground, spot: () => spot, fame }, hex); }
  /** Whether others may come to hear of what is done here is for its player to say, at any time. */
  async keepQuiet(isQuiet) { this.isQuiet = isQuiet; await this.world.tell(this.id, isQuiet ? [] : this.tales()); }
  /** Those of the place the player is in, and of the others as they were left. */
  tales() { const { S } = this.game, left = new Set(Object.values(S.away ?? {}).map((z) => z.seed)); return [...talesOf(this.game), ...this.world.toldBy(this.id).filter((t) => t.seed !== S.seed && left.has(t.seed)).map(({ told, ...t }) => t)]; }
  /** What the list of stories says of this one. */
  about() { const { S } = this.game, { story } = this.first; return { title: story.title, who: S.self.name, what: S.self.who, town: this.parts.recipe.kinds.town.name, day: Math.floor(S.min / 1440), turn: S.turn, last: Date.now() }; }

  async save() {
    await mkdir(this.home, { recursive: true });
    await writeWhole(join(this.home, "game.json"), JSON.stringify(this.game.toSave()));
    // The list can do without its few words; a move cannot be lost for them.
    await this.stories.note(this.id, this.about()).catch((error) => console.error(error));
    try { await this.world.tell(this.id, this.isQuiet ? [] : this.tales()); } catch (error) { console.error(error); }
  }
  /** What the game master was told and answered, one line a turn, for finding out why something was said. */
  async #keepLog() {
    const { game } = this, lines = game.log.splice(0).map((t) => `${JSON.stringify({ seed: game.seed, ...t })}\n`).join("");
    if (lines) await appendFile(join(this.home, "turns.jsonl"), lines).catch((error) => console.error(error));
  }
  /** Whose picture somebody has, and where it is kept. Whoever is met on the way is of this story alone, and in another somebody else may have their name. */
  sitter(name) { const { game } = this, p = game.person(name), seed = p.seed ?? game.seed; return sitterOf(p, this.isShared && p.isRoad ? `${seed}-${this.id}` : seed); }
  face(name, isHurt) { const { person, folder } = this.sitter(name); return this.world.painter.file(folder, person.name, isHurt); }
  paint(names) {
    const { game } = this;
    // A beast is not painted again for being hurt.
    for (const n of names.filter((x) => game.person(x))) { const { person, folder } = this.sitter(n); this.want(person, folder); if (game.S.people[n].hurt && !person.beast) this.want(person, folder, true); }
  }

  /** Writes down a story that has only just begun, before anything can happen in it. */
  async keepFirst() { if (!this.isNew || !(await this.#quiet())) return; try { if (this.isNew) { await this.save(); this.isNew = false; } } finally { this.isBusy = false; } }

  /** Waits until nothing is under way here, and takes the place. */
  async #quiet() { for (let n = 0; this.isBusy; n++) { if (n > MOST_WAITS) return false; await new Promise((done) => setTimeout(done, PAUSE)); } return (this.isBusy = true); }

  /** One move, and all of it or nothing: if it cannot be kept, the game in memory goes back too. */
  async act(name, body, zone = null) {
    if (this.isBusy) throw new Fault(409, "no.busy");
    // A page still showing another place would do there what it means to do here.
    if (zone !== null && zone !== zoneOf(this.game.S)) throw new Fault(409, "no.moved");
    this.isBusy = true; this.last = Date.now();
    const before = { game: this.game, S: this.game.S, past: this.game.past }, was = zoneOf(this.game.S);
    try {
      const after = await this.actions[name](body); this.#arrived(was); const next = this.#show();
      await this.save();
      this.shown = next; this.#settle();
      // Past this point the turn has happened, so nothing may fail it.
      try { after?.(); this.moved?.(name); this.writeNear(); } catch (error) { console.error(error); }
      return next[body.eye ? "eye" : "map"];
    } catch (error) {
      this.game = before.game; Object.assign(this.game, { S: before.S, past: before.past });
      throw error;
    } finally { await this.#keepLog(); this.isBusy = false; this.last = Date.now(); }
  }

  /**
   * If the player has come near a town nobody has written, the game master is asked about it while they go on. What it says is
   * kept with the world the moment it comes, and put into this story as soon as that is quiet.
   */
  async writeNear() {
    if (this.isWriting || !this.hasTowns) return;
    const g = this.game, { seed } = g.S, hex = g.ground.closed ? null : townWanted(g, this.world.givenUp(seed));
    if (!hex) return;
    this.isWriting = true;
    try {
      if (!(await this.world.write(this.parts, seed, hex, this.ask, zoneOf(g.S) === HOME_ZONE)) || this.isGone || this.world.isClosed || !(await this.#quiet())) return;
      const before = g.S;
      try { if (this.game !== g) return; g.S = structuredClone(before); writeIn(g); wakeTowns(g); const next = this.#show(); await this.save(); this.shown = next; } catch (error) { g.S = before; throw error; } finally { this.isBusy = false; }
    } catch (error) { this.world.givenUp(seed).add(hex); console.error(error); } finally { this.isWriting = false; }
    // There may be another close by.
    this.writeNear();
  }

  /** Whether it can be put away: everything that happened is on disk, and nothing is under way. */
  isIdle(since) { return !this.isBusy && !this.isWriting && this.last < since; }
}

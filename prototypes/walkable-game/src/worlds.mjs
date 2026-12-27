// The worlds that stories are played in. A world is what was first made, and playing never changes it: it only gains the people
// of distant towns, each written once, and faces. Several stories may be going on in one world at the same time, so there is one
// of each of these for as long as the program runs, whoever asks.
import { appendFile, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { Game } from "./game.mjs";
import { writeWhole } from "./stories.mjs";
import { writeTown } from "./towns.mjs";

/** A player nobody can share a name with, since the people of a town may not hang on who comes there first. */
const NOBODY = { name: "", was: [] };

export class World {
  /** `towns` holds what was written, by the number of the land and the town's hex: the same world may be begun again with other land. */
  constructor(folder, painter, towns, tales = {}) { Object.assign(this, { folder, painter, towns, tales, keeping: Promise.resolve(), writing: new Map(), given: new Map(), isClosed: false }); }

  static async open(folder, painter) { const [towns, tales] = await Promise.all(["towns.json", "tales.json"].map((f) => readFile(join(folder, f), "utf8").then(JSON.parse).catch(() => ({})))); return new World(folder, painter, towns, tales); }

  /**
   * Keeps what is worth telling elsewhere of one story, as it stands now: a deed that was taken back is gone from it. None at all
   * if its player keeps out of it.
   */
  tell(story, tales) {
    const old = this.tales[story] ?? [], next = tales.map((t) => ({ ...t, told: old.find((o) => o.key === t.key && o.text === t.text)?.told ?? Date.now() }));
    if (JSON.stringify(old) === JSON.stringify(next)) return this.keeping;
    if (next.length) this.tales[story] = next; else delete this.tales[story];
    const work = this.keeping.then(async () => { await mkdir(this.folder, { recursive: true }); await writeWhole(join(this.folder, "tales.json"), JSON.stringify(this.tales)); });
    this.keeping = work.catch((error) => console.error(error)); return this.keeping;
  }
  /** The tales of every other story of this world. */
  heardBy(story) { return Object.entries(this.tales).filter(([id]) => id !== story).flatMap(([id, list]) => list.map((t) => ({ ...t, story: id }))); }

  /** The written towns of one land. */
  townsOf(seed) { return (this.towns[seed] ??= {}); }
  /** Towns nobody could be asked about since the program began: once is enough until it is begun again. */
  givenUp(seed) { if (!this.given.has(seed)) this.given.set(seed, new Set()); return this.given.get(seed); }

  /**
   * Has a town written, unless it is already, or is being written for somebody else: then both get the one answer. It is written
   * from the world as it was on its first day. Whoever comes near first has done things, and none of it may show.
   * Gives whether there is anything written of the town.
   */
  write(parts, seed, hex, ask) {
    const key = `${seed}/${hex}`, towns = this.townsOf(seed);
    if (towns[hex]) return Promise.resolve(true);
    if (!this.writing.has(key)) this.writing.set(key, this.#write(parts, seed, hex, ask, towns).finally(() => this.writing.delete(key)));
    return this.writing.get(key);
  }
  async #write(parts, seed, hex, ask, towns) {
    try {
      const untouched = new Game(parts, seed, null, towns); untouched.S.self = { ...untouched.S.self, ...NOBODY };
      const told = await writeTown(untouched, hex, ask, (line) => mkdir(this.folder, { recursive: true }).then(() => appendFile(join(this.folder, "towns.jsonl"), `${JSON.stringify(line)}\n`)).catch((error) => console.error(error)));
      if (this.isClosed) return false;
      if (!told) { this.givenUp(seed).add(hex); return false; }
      towns[hex] = told;
      await mkdir(this.folder, { recursive: true }); await writeWhole(join(this.folder, "towns.json"), JSON.stringify(this.towns));
      return true;
    } catch (error) { delete towns[hex]; this.givenUp(seed).add(hex); console.error(error); return false; }
  }
}

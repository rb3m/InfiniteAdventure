// Several stories side by side. Each made in the game has a folder of its own under `saves/stories/`, with its whole world, its
// save, its faces and its log. The story that was there first stays where it has always been, in `saves/` itself.
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const FIRST = "first";
const ID = /^s\d{1,16}$/, readJson = (path) => readFile(path, "utf8").then(JSON.parse), orNull = (error) => { if (error.code === "ENOENT") return null; throw error; };
/** Written beside and moved into place, so that a file is always whole. */
export async function writeWhole(path, text) { await writeFile(`${path}.new`, text); await rename(`${path}.new`, path); }

export class Stories {
  constructor(folder) { this.folder = folder; this.shelf = join(folder, "stories"); }

  folderOf(id) { if (id === FIRST) return this.folder; if (!ID.test(id)) throw new Error("that is no story's name"); return join(this.shelf, id); }
  /** The story that was open last. */
  async current() { const kept = await readJson(join(this.folder, "current.json")).catch(orNull); return kept && (await this.has(kept.id)) ? kept.id : FIRST; }
  async choose(id) { await mkdir(this.folder, { recursive: true }); await writeWhole(join(this.folder, "current.json"), JSON.stringify({ id })); }
  async has(id) { return id === FIRST || (typeof id === "string" && ID.test(id) && (await readFile(join(this.folderOf(id), "world.json")).then(() => true, orNull)) === true); }
  /** The finished world of a story, as it was when it was made. The first story has none of its own: its world comes with the game. */
  world(id) { return readJson(join(this.folderOf(id), "world.json")); }

  /** Puts a finished world on the shelf. Nothing that is there is ever written over. */
  async add(parts, now = Date.now()) {
    let id = `s${now}`; while (await this.has(id)) id = `s${++now}`;
    await mkdir(this.folderOf(id), { recursive: true }); await writeWhole(join(this.folderOf(id), "world.json"), JSON.stringify(parts));
    return id;
  }
  /** Takes back a story that was put there a moment ago and could not be opened. */
  async drop(id) { if (id !== FIRST && ID.test(id)) await rm(this.folderOf(id), { recursive: true, force: true }); }
  /** A few words on each story for the list of them, kept beside its save so that a long story need not be read for it. */
  async note(id, about) { await writeWhole(join(this.folderOf(id), "about.json"), JSON.stringify(about)); }
  async all() {
    const ids = [FIRST, ...(await readdir(this.shelf).catch((error) => orNull(error) ?? [])).filter((n) => ID.test(n))], open = await this.current();
    const list = await Promise.all(ids.map(async (id) => { const about = await readJson(join(this.folderOf(id), "about.json")).catch(orNull); return about || id === FIRST || (await this.has(id)) ? { id, isOpen: id === open, ...about } : null; }));
    return list.filter(Boolean).sort((a, b) => (b.last ?? 0) - (a.last ?? 0));
  }
}

// Several stories side by side. Each made in the game has a folder of its own under `saves/stories/`, with its whole world as its
// player knows it, its save and its log. The story that was there first stays where it has always been, in `saves/` itself.
//
// A story belongs to somebody and is played in a world, which others may play in too: both are in its `link.json`. One without it
// is from before there was more than one player. It is the first administrator's, and is a world to itself.
import { mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export const FIRST = "first";
const ID = /^s\d{1,16}$/, WORLD = /^w\d{1,16}$/;
export const readJson = (path) => readFile(path, "utf8").then(JSON.parse);
export const orNull = (error) => { if (error.code === "ENOENT") return null; throw error; };
let written = 0;
/** Written beside and moved into place, so that a file is always whole, even if two write it at once. */
export async function writeWhole(path, text, options) { const beside = `${path}.${process.pid}-${++written}.new`; try { await writeFile(beside, text, options); await rename(beside, path); } catch (error) { await rm(beside, { force: true }).catch(() => {}); throw error; } }
/** A new folder under one that is there, by the time and with a letter before it. Nothing that is there is ever written over. */
async function newFolder(under, letter, now) {
  await mkdir(under, { recursive: true });
  for (let n = now; ; n++) try { await mkdir(join(under, `${letter}${n}`)); return `${letter}${n}`; } catch (error) { if (error.code !== "EEXIST") throw error; }
}

export class Stories {
  constructor(folder) { Object.assign(this, { folder, shelf: join(folder, "stories"), worlds: join(folder, "worlds") }); }

  folderOf(id) { if (id === FIRST) return this.folder; if (!ID.test(id)) throw new Error("that is no story's name"); return join(this.shelf, id); }
  /** Whose a story is, which world it is played in, and whether it keeps its deeds to itself. An older one has neither owner nor world. */
  async linkOf(id) { return { owner: null, world: null, isQuiet: false, ...(id === FIRST ? null : await readJson(join(this.folderOf(id), "link.json")).catch(orNull)) }; }
  async link(id, link) { await writeWhole(join(this.folderOf(id), "link.json"), JSON.stringify(link)); }
  /** Where a story's world is kept, with its towns and faces: a folder of its own, or the story's. */
  async homeOf(id) { const { world } = await this.linkOf(id); return world ? this.worldAt(world) : this.folderOf(id); }

  /** The story somebody had open last. `desk` is the folder where their own things are kept. */
  async current(desk = this.folder) { const kept = await readJson(join(desk, "current.json")).catch(orNull); return kept && (await this.has(kept.id)) ? kept.id : FIRST; }
  async choose(id, desk = this.folder) { await mkdir(desk, { recursive: true }); await writeWhole(join(desk, "current.json"), JSON.stringify({ id })); }
  async has(id) { return id === FIRST || (typeof id === "string" && ID.test(id) && (await readFile(join(this.folderOf(id), "world.json")).then(() => true, orNull)) === true); }
  /** Whether anybody ever played the first story here. On a new server there is none. */
  async hasFirst() { return (await readFile(join(this.folder, "game.json")).then(() => true, orNull)) === true; }
  /** The finished world of a story, as it was when it was made. The first story has none of its own: its world comes with the game. */
  world(id) { return readJson(join(this.folderOf(id), "world.json")); }

  /** Makes room for a story. Until its world is put there as well, nobody can find it, so its first save can be written in peace. */
  async reserve({ owner = null, world = null } = {}, now = Date.now()) {
    const id = await newFolder(this.shelf, "s", now); await this.link(id, { owner, world, isQuiet: false }); return id;
  }
  /** Puts the finished world of a story beside its save, and with that the story on the shelf. */
  async publish(id, parts) { await writeWhole(join(this.folderOf(id), "world.json"), JSON.stringify(parts)); }
  /** Takes back a story that was put there a moment ago and could not be opened. */
  async drop(id) { if (id !== FIRST && ID.test(id)) await rm(this.folderOf(id), { recursive: true, force: true }); }
  /** A few words on each story for the list of them, kept beside its save so that a long story need not be read for it. */
  async note(id, about) { await writeWhole(join(this.folderOf(id), "about.json"), JSON.stringify(about)); }
  async all() {
    const ids = [FIRST, ...(await readdir(this.shelf).catch((error) => orNull(error) ?? [])).filter((n) => ID.test(n))];
    const list = await Promise.all(ids.map(async (id) => { const about = await readJson(join(this.folderOf(id), "about.json")).catch(orNull); return id === FIRST || (await this.has(id)) ? { id, ...about, ...(await this.linkOf(id)) } : null; }));
    return list.filter(Boolean).sort((a, b) => (b.last ?? 0) - (a.last ?? 0));
  }

  worldAt(id) { if (typeof id !== "string" || !WORLD.test(id)) throw new Error("that is no world's name"); return join(this.worlds, id); }
  /** Keeps a world as it was made, before anybody had begun a story in it: what it takes to finish it for one more player. */
  async addWorld(basis, about, now = Date.now()) {
    const id = await newFolder(this.worlds, "w", now), at = this.worldAt(id);
    await writeWhole(join(at, "about.json"), JSON.stringify(about)); await writeWhole(join(at, "basis.json"), JSON.stringify(basis));
    return id;
  }
  async dropWorld(id) { await rm(this.worldAt(id), { recursive: true, force: true }); }
  async hasWorld(id) { return typeof id === "string" && WORLD.test(id) && (await readFile(join(this.worldAt(id), "basis.json")).then(() => true, orNull)) === true; }
  basis(id) { return readJson(join(this.worldAt(id), "basis.json")); }
  aboutWorld(id) { return readJson(join(this.worldAt(id), "about.json")); }
  async noteWorld(id, about) { await writeWhole(join(this.worldAt(id), "about.json"), JSON.stringify(about)); }
  async allWorlds() {
    const ids = (await readdir(this.worlds).catch((error) => orNull(error) ?? [])).filter((n) => WORLD.test(n));
    return (await Promise.all(ids.map(async (id) => ((await this.hasWorld(id)) ? { id, ...(await this.aboutWorld(id)) } : null)))).filter(Boolean).sort((a, b) => b.made - a.made);
  }
}

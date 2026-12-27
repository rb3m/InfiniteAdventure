// Paints portraits in the background with Codex's own picture tool, as in test B. Every API key is taken
// out of its environment, so nothing can be billed to one. If it fails, the game goes on without a picture.
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { access, mkdir, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { bandaged, portrait } from "./looks.mjs";
import { run } from "./master.mjs";

const AT_ONCE = 2, TRIES = 2, LIMIT = 300_000, SECRET = /KEY|TOKEN|SECRET/i;
const exists = (path) => access(path).then(() => true, () => false);
/** A name as a file. One of plain letters is itself; any other has a mark after it, so that no two names come to one picture. */
export const slug = (name) => { const plain = name.toLowerCase().replace(/[^a-z]+/g, "-"); return /^[a-z]+( [a-z]+)*$/i.test(name) ? plain : `${plain}-${createHash("sha1").update(name).digest("hex").slice(0, 8)}`; };

export async function paint(prompt, to, reference) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !SECRET.test(k)));
  const brief = `Role: worker. Delegated by claude. Do the work yourself; do not call other agents or AI CLIs, whatever AGENTS.md says about delegating.
Call your built-in image generation tool exactly once, with the text between the lines as the prompt, word for word${reference ? ", and the attached picture as its reference image" : ""}. Do not look at the picture, judge it, copy it or make another. No scripts and no other tools.
---
${prompt}
---`;
  const log = await run("codex", ["exec", "--skip-git-repo-check", "--json", "-m", "gpt-6-luna", "-c", "model_reasoning_effort=low", ...(reference ? ["-i", reference] : []), "--", brief], { limit: LIMIT, env });
  const thread = /"thread_id":"([\w-]+)"/.exec(log)?.[1];
  if (!thread) throw new Error("the painter did not start");
  const folder = join(homedir(), ".codex/generated_images", thread), [made] = (await readdir(folder)).filter((f) => f.endsWith(".png")).sort();
  if (!made) throw new Error("no picture came back");
  await promisify(execFile)("sips", ["-Z", "900", "-s", "format", "jpeg", "-s", "formatOptions", "86", join(folder, made), "--out", to]);
}

export class Painter {
  constructor(folder, { work = paint, style = "" } = {}) { Object.assign(this, { folder, work, style, queue: [], busy: 0, failed: {}, wanted: new Set(), making: new Map() }); }

  file(seed, name, isHurt) { return join(this.folder, String(seed), `${slug(name)}${isHurt ? "-hurt" : ""}.jpg`); }

  /** Asks for a picture, once, for whoever it is painted. A bandaged one is always made from the first picture, so the face cannot drift. */
  want(person, seed, isHurt = false, by = null) {
    const to = this.file(seed, person.name, isHurt);
    if (this.wanted.has(to)) return;
    this.wanted.add(to);
    this.queue.push({ person, seed, isHurt, to, by });
    this.next();
  }

  /** Makes a picture unless it is there already, or already being made. */
  make(to, prompt, from, by) {
    if (!this.making.has(to)) this.making.set(to, exists(to).then((is) => (is ? null : this.work(prompt, to, from, by))).finally(() => this.making.delete(to)));
    return this.making.get(to);
  }

  async next() {
    if (this.busy >= AT_ONCE || !this.queue.length) return;
    const job = this.queue.shift(), { person, seed, isHurt, to, by } = job;
    this.busy++;
    try {
      await mkdir(join(this.folder, String(seed)), { recursive: true });
      const first = this.file(seed, person.name, false);
      await this.make(first, portrait(person, seed, this.style), null, by);
      if (isHurt) await this.make(to, bandaged(this.style), first, by);
    } catch (error) {
      this.failed[to] = (this.failed[to] ?? 0) + 1;
      console.error(`portrait of ${person.name}: ${error.message}`);
      if (this.failed[to] < TRIES) this.queue.push(job);
    } finally { this.busy--; this.next(); }
  }
}

// What everybody has used of the programs that cost something: calls to the game master and pictures painted, by day (UTC) and by
// person. Nobody is stopped. When somebody uses a great deal in one day, the administrator is told.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { orNull, readJson, writeWhole } from "./stories.mjs";

const MOST = 100, KEPT = 90, WAIT = 1_000, NONE = { calls: 0, tokens: 0, pictures: 0 };
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

export class Usage {
  constructor(folder, { days = {}, most = MOST, seen = null } = {}, now = Date.now) { Object.assign(this, { folder, days, most, seen, now, timer: null }); }
  static async open(folder, now) { return new Usage(folder, (await readJson(join(folder, "usage.json")).catch(orNull)) ?? {}, now); }

  /** Counts something used by somebody. `id` is null where there are no accounts. */
  add(id, what) {
    const day = (this.days[dayOf(this.now())] ??= {}), one = (day[id ?? "everybody"] ??= { ...NONE });
    for (const [k, n] of Object.entries(what)) one[k] += n;
    const days = Object.keys(this.days).sort(); for (const d of days.slice(0, -KEPT)) delete this.days[d];
    // A turn may count several things at once; they are written together.
    this.timer ??= setTimeout(() => { this.save().catch((error) => console.error(error)); }, WAIT).unref();
  }
  async save() { clearTimeout(this.timer); this.timer = null; await mkdir(this.folder, { recursive: true }); await writeWhole(join(this.folder, "usage.json"), JSON.stringify({ days: this.days, most: this.most, seen: this.seen })); }

  /** What one person used today, in the last seven days, and in all the days that are kept. */
  of(id) {
    const today = dayOf(this.now()), week = dayOf(this.now() - 6 * 86_400_000), sum = (is) => Object.entries(this.days).filter(([d]) => is(d)).map(([, all]) => all[id ?? "everybody"] ?? NONE).reduce((a, b) => ({ calls: a.calls + b.calls, tokens: a.tokens + b.tokens, pictures: a.pictures + b.pictures }), NONE);
    return { today: sum((d) => d === today), week: sum((d) => d >= week), all: sum(() => true) };
  }
  /** The latest day on which somebody passed the number, if the administrator has not put it aside: { day, who: [{ id, calls }] }. */
  notice() {
    for (const day of Object.keys(this.days).sort().reverse().slice(0, 7)) {
      const who = Object.entries(this.days[day]).filter(([, u]) => u.calls > this.most).map(([id, u]) => ({ id, calls: u.calls }));
      if (who.length) return this.seen === this.#mark(day, who) ? null : { day, who };
    }
    return null;
  }
  /** One is told again if somebody else passes it that day, but not at every call. */
  #mark(day, who) { return `${day}/${this.most}/${who.map((w) => w.id).sort().join()}`; }
  async putAside() { const n = this.notice(); if (n) { this.seen = this.#mark(n.day, n.who); await this.save(); } }
  async setMost(most) { this.most = most; await this.save(); }
}

// Who may play here. Somebody joins with an invitation, which works once, and from then on comes in by name and password; the
// browser keeps a token for as long as they stay signed in. Passwords are kept as slow, salted hashes, and tokens as hashes only,
// so that whoever reads these files still cannot come in with what they find. Nothing of either is ever logged.
import { createHash, randomBytes, scrypt as slow, timingSafeEqual } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { Fault } from "./fault.mjs";
import { Line } from "./line.mjs";
import { orNull, readJson, writeWhole } from "./stories.mjs";
import { LANGUAGES } from "./words.mjs";

const scrypt = promisify(slow), DAY = 86_400_000, COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 2 ** 26 }, LENGTH = 32;
/** How long an invitation and an unused session last, and how often a session's last use is written down. */
export const INVITED = 7 * DAY, SIGNED_IN = 30 * DAY; const NOTED = DAY / 24;
export const SHORTEST = 10; const LONGEST = 200, NAME = /^[\p{L}\d][\p{L}\p{M}\d' .-]{1,39}$/u;
/** How many wrong passwords are nothing to speak of, and how long one waits after that. It doubles each time, but never locks anybody out for long. */
const FREE = 5, WAIT = 2_000, MOST_WAIT = 60_000, MOST_KEPT = 1_000;

const hashed = (token) => createHash("sha256").update(token).digest("hex"), fresh = () => randomBytes(32).toString("base64url");
const plain = (name) => name.normalize("NFC").trim().replace(/\s+/g, " "), key = (name) => plain(name).toLowerCase();
const text = (x, most = LONGEST) => (typeof x === "string" && x.length <= most ? x : "");

/** Only so many may wait at the door: checking a password is slow on purpose. */
const crowded = () => new Fault(429, "door.busy");

export class Accounts {
  /** `now` can be another clock, for tests. */
  constructor(folder, { people = [], tokens = [] }, sessions, now) { Object.assign(this, { folder, people, tokens, sessions, now, wrong: new Map(), hashing: new Line(2, 12), writing: Promise.resolve() }); }

  static async open(folder, { now = Date.now } = {}) {
    const [kept, sessions] = await Promise.all(["accounts.json", "sessions.json"].map((f) => readJson(join(folder, f)).catch(orNull)));
    return new Accounts(folder, kept ?? {}, sessions ?? [], now);
  }

  /** One file after another, so that an older state never lands on a newer one. Only this user may read them. */
  #write(name, what) {
    const work = async () => { await mkdir(this.folder, { recursive: true }); await writeWhole(join(this.folder, name), JSON.stringify(what()), { mode: 0o600 }); };
    const done = this.writing.then(work); this.writing = done.catch(() => {}); return done;
  }
  #keep() { return this.#write("accounts.json", () => ({ people: this.people, tokens: this.tokens })); }
  #keepSessions() { return this.#write("sessions.json", () => this.sessions); }

  person(id) { return this.people.find((p) => p.id === id) ?? null; }
  /** The one the server belongs to. Whatever was played here before there were accounts is theirs. */
  get first() { return this.people.find((p) => p.isFirst) ?? null; }

  async #lock(password) { const salt = randomBytes(16); return { salt: salt.toString("hex"), hash: (await this.hashing.run(() => scrypt(password.normalize("NFC"), salt, LENGTH, COST), null, crowded)).toString("hex") }; }
  async #opens(person, password) {
    // Somebody who is not there takes as long to refuse as somebody who is.
    const salt = Buffer.from(person?.salt ?? "00".repeat(16), "hex"), hash = person?.hash, given = await this.hashing.run(() => scrypt(password.normalize("NFC"), salt, LENGTH, COST), null, crowded);
    // If the password was changed meanwhile, the old one opens nothing any more.
    return timingSafeEqual(given, Buffer.from(hash ?? "00".repeat(LENGTH), "hex")) && Boolean(person) && person.hash === hash;
  }
  #password(x) { const p = text(x); if ([...p].length < SHORTEST) throw new Fault(400, "door.short", { least: SHORTEST }); return p; }

  /** Makes a token that works once: "first" for whoever the server belongs to, "join" for anybody else, "reset" for a new password. */
  async invite(kind, forWhom = null) {
    const token = fresh(), now = this.now();
    // Only the newest of its kind counts for the first administrator, and for one person's new password.
    this.tokens = [...this.tokens.filter((t) => t.until > now && !(t.kind === kind && kind !== "join" && t.for === forWhom)), { hash: hashed(token), kind, for: forWhom, until: now + INVITED }];
    await this.#keep(); return token;
  }
  #tokenFor(token, kinds) {
    const t = this.tokens.find((x) => x.hash === hashed(text(token)));
    if (!t || t.until <= this.now() || !kinds.includes(t.kind)) throw new Fault(403, "door.token");
    return t;
  }

  async join({ token, name, password, language }) {
    this.#tokenFor(token, ["first", "join"]);
    if (!NAME.test(plain(text(name, 60)))) throw new Fault(400, "door.name");
    const lock = await this.#lock(this.#password(password)), t = this.#tokenFor(token, ["first", "join"]), isFirst = t.kind === "first";
    // Everything from here to the writing happens in one go, so that one token never makes two people.
    if (isFirst && this.first) throw new Fault(403, "door.token");
    if (this.people.some((p) => key(p.name) === key(name))) throw new Fault(409, "door.taken");
    let n = this.now(); while (this.person(`p${n}`)) n++;
    const one = { id: `p${n}`, name: plain(name), isAdmin: isFirst, isFirst, isShut: false, made: n, language: Object.hasOwn(LANGUAGES, language ?? "") ? language : null, ...lock };
    this.people = [...this.people, one]; this.tokens = this.tokens.filter((x) => x !== t);
    try { await this.#keep(); } catch (error) { this.people = this.people.filter((p) => p !== one); this.tokens = [...this.tokens, t]; throw error; }
    return this.#session(one);
  }

  async reset({ token, password }) {
    this.#tokenFor(token, ["reset"]);
    const lock = await this.#lock(this.#password(password)), t = this.#tokenFor(token, ["reset"]), one = this.person(t.for);
    if (!one) throw new Fault(403, "door.token");
    this.tokens = this.tokens.filter((x) => x !== t); await this.#relock(one, lock); return this.#session(one);
  }
  async change(one, { old, password }) {
    this.#mayTry(one.name);
    if (!(await this.#opens(one, text(old)))) { this.#failed(one.name); throw new Fault(403, "door.wrong"); }
    await this.#relock(one, await this.#lock(this.#password(password))); return this.#session(one);
  }
  /** A new password ends every session there is under the old one: each session is good for one password only, whatever is written last. */
  async #relock(one, lock) { Object.assign(one, lock, { times: (one.times ?? 0) + 1 }); this.sessions = this.sessions.filter((s) => s.id !== one.id); this.wrong.delete(key(one.name)); await this.#keep(); await this.#keepSessions(); }

  #mayTry(name) { const w = this.wrong.get(key(name)); if (w && w.until > this.now()) throw new Fault(429, "door.wait", { n: Math.ceil((w.until - this.now()) / 1000) }); }
  #failed(name) {
    const k = key(name), n = (this.wrong.get(k)?.n ?? 0) + 1; this.wrong.delete(k);
    this.wrong.set(k, { n, until: n < FREE ? 0 : this.now() + Math.min(MOST_WAIT, WAIT * 2 ** (n - FREE)) });
    if (this.wrong.size > MOST_KEPT) this.wrong.delete(this.wrong.keys().next().value);
  }
  async enter({ name, password }) {
    const who = text(name, 60); this.#mayTry(who);
    // Counted before it is known to be wrong, so that many tries sent at once are many tries.
    this.#failed(who);
    const one = this.people.find((p) => key(p.name) === key(who)) ?? null;
    if (!(await this.#opens(one, text(password))) || one.isShut) throw new Fault(403, "door.wrong");
    this.wrong.delete(key(who)); return this.#session(one);
  }

  /** Lets somebody in: { person, token }, the token for their browser alone. */
  async #session(one) {
    const token = fresh(), now = this.now();
    this.sessions = [...this.sessions.filter((s) => s.last + SIGNED_IN > now), { hash: hashed(token), id: one.id, times: one.times ?? 0, last: now }];
    await this.#keepSessions(); return { person: one, token };
  }
  /** Whoever a browser's token belongs to, or null. */
  by(token) {
    if (!token) return null;
    const h = hashed(text(token)), s = this.sessions.find((x) => x.hash === h), now = this.now(), one = s && s.last + SIGNED_IN > now ? this.person(s.id) : null;
    if (!one || one.isShut || (s.times ?? 0) !== (one.times ?? 0)) return null;
    if (now - s.last > NOTED) { s.last = now; this.#keepSessions().catch((error) => console.error(error)); }
    return one;
  }
  async leave(token) { const h = hashed(text(token)); this.sessions = this.sessions.filter((s) => s.hash !== h); await this.#keepSessions(); }

  /** Shuts somebody out, or lets them in again. Their stories stay. The first administrator cannot be shut out. */
  async shut(id, isShut) {
    const one = this.person(id); if (!one || one.isFirst || typeof isShut !== "boolean") throw new Fault(404, "door.nobody");
    one.isShut = isShut; if (isShut) this.sessions = this.sessions.filter((s) => s.id !== id);
    await this.#keep(); await this.#keepSessions();
  }
  async speak(one, language) { if (!Object.hasOwn(LANGUAGES, language ?? "")) throw new Fault(400, "door.language"); one.language = language; await this.#keep(); }
}


// A people gives somebody looks, a name and customs. Everything they want and do is their own.
import { readFileSync } from "node:fs";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { isLine, isObject } from "./sides.mjs";

export const PEOPLES = JSON.parse(readFileSync(new URL("../data/peoples.json", import.meta.url), "utf8"));
export const OWN_PEOPLE = "own";
export const NAME = /^\p{L}[\p{L}\p{M}' .-]{0,39}$/u;
const LANGUAGES = ["en", "es"], WORDS = ["man", "woman", "many", "courtesy", "offence"], NAMES = { women: 12, men: 12, surnames: 14 };
const EARS = ["human", "point", "long", "round"], TAILS = [null, "bush", "thin"], FEATURES = ["tusks", "horns", "muzzle"];
const HEX = /^#[0-9a-f]{6}$/i, ID = /^[a-z][a-z0-9-]*$/, NEGATION = /(?<!\p{L})(?:no|without|sin|nada de|ni)(?:\s+(?:any|a|an|the|los|las|un|una))?\s+$/iu;
const pattern = (source) => new RegExp(`(?<!\\p{L})(?:${source})(?!\\p{L})`, "giu");
const isDial = (n) => Number.isInteger(n) && n >= 0 && n <= 10;

function matches(source, lines) {
  const found = lines.flatMap((line) => [...line.matchAll(pattern(source))].map((m) => !NEGATION.test(line.slice(0, m.index))));
  return { isAsked: found.includes(true), isRefused: found.includes(false) };
}

function askedOf(idea, wishes) {
  const lines = [idea ?? "", wishes ?? ""], named = PEOPLES.peoples.map((p) => ({ p, ...matches(p.words, lines) }));
  return { named, hasOwn: matches(PEOPLES.asked, lines).isAsked };
}

export function peoplesDial(n, idea, wishes) {
  if (isDial(n)) return n;
  const { named, hasOwn } = askedOf(idea, wishes);
  return hasOwn || named.some((p) => p.isAsked && !p.isRefused) ? 3 : 0;
}

/** What is copied into a new world. Only while it is being made can "own" stand for an answer still to come. */
export function peoplesFor(d, canAsk = false) {
  const dial = peoplesDial(d.peoples, d.idea, d.wishes);
  if (!dial) return undefined;
  const { named, hasOwn } = askedOf(d.idea, d.wishes), hasNamed = named.some((p) => p.isAsked);
  const list = named.filter((p) => !p.isRefused && (!hasNamed || p.isAsked)).map(({ p }) => structuredClone(p));
  if (canAsk && hasOwn) list.push({ id: OWN_PEOPLE });
  return list.length ? { dial, list } : undefined;
}

const hasPattern = (x) => {
  if (typeof x !== "string" || !x.trim() || x.length > 600 || /[\r\n]/.test(x)) return false;
  try { pattern(x); return true; } catch { return false; }
};
const isShort = (x) => isLine(x, 180) && !/[\r\n]/.test(x) && !/[.!?]\s+\S/.test(x.trim()) && x.trim().split(/\s+/).length <= 25;
const isColour = (x) => isObject(x) && isShort(x.en) && typeof x.hex === "string" && HEX.test(x.hex);
const hasOther = (x, keys) => isObject(x) && Object.keys(x).some((k) => !keys.includes(k));
const only = (x, keys) => Object.fromEntries(keys.map((k) => [k, x[k]]));

const EFFECTS = {
  gift: ["carries-more", "makes-do", "wary-in-the-dark", "sees-far"],
  limit: ["eats-double", "carries-less", "sick-at-sea", "heals-slowly"],
};
const EFFECT_WORDS = ["does", ...LANGUAGES];

function recordFaults(p, at, needsEffects) {
  if (!isObject(p)) return [`${at} needs words, looks and names`];
  const out = [], bad = (why) => out.push(`${at} ${why}`), { body } = p;
  if (typeof p.id !== "string" || !ID.test(p.id)) bad("needs a short id in lower case");
  if (!hasPattern(p.words)) bad("needs words that can be read as a pattern");
  for (const lang of LANGUAGES) {
    if (hasOther(p[lang], WORDS) || WORDS.some((k) => !isShort(p[lang]?.[k]))) bad(`needs man, woman, many, courtesy and offence in ${lang}, each in one short line`);
  }
  for (const sex of ["man", "woman"]) {
    if (typeof p.en?.[sex] === "string" && /^(?:an?|the) /i.test(p.en[sex])) bad(`needs en.${sex} without an article`);
    if (typeof p.es?.[sex] === "string" && !/^un(?:a)? /i.test(p.es[sex])) bad(`needs es.${sex} with un or una`);
  }
  if (!isObject(body) || !Number.isFinite(body.tall) || body.tall < 0.65 || body.tall > 1.1 || !Number.isFinite(body.broad) || body.broad < 0.8 || body.broad > 1.35) bad("needs body.tall from 0.65 to 1.1 and body.broad from 0.8 to 1.35");
  if (!EARS.includes(body?.ears) || !TAILS.includes(body?.tail) || FEATURES.some((k) => typeof body?.[k] !== "boolean")) bad("needs ears, tail and yes or no for tusks, horns and muzzle");
  for (const k of ["skins", "hairs"]) if (!Array.isArray(body?.[k]) || ![2, 3].includes(body[k].length) || !body[k].every(isColour)) bad(`needs two or three ${k}, each in English with a hex colour`);
  for (const [k, n] of Object.entries(NAMES)) {
    const list = p[k], good = Array.isArray(list) && list.every((x) => typeof x === "string" && NAME.test(x) && x.trim() === x && !x.includes("  "));
    if (!good || (p.id === OWN_PEOPLE ? list.length !== n : !list.length) || new Set(list.map(nameKey)).size !== list.length) bad(`needs ${p.id === OWN_PEOPLE ? n : "a list of"} different names in ${k}`);
  }
  for (const [k, choices] of Object.entries(EFFECTS)) {
    const effect = p[k];
    if (!needsEffects && effect === undefined) continue;
    if (!isObject(effect) || hasOther(effect, EFFECT_WORDS) || !choices.includes(effect.does) || LANGUAGES.some((l) => !isShort(effect[l]))) bad(`needs a ${k} with one of ${choices.join(", ")} and one short line in each language`);
  }
  if (hasOther(p, ["id", "words", "body", ...LANGUAGES, ...Object.keys(NAMES), ...Object.keys(EFFECTS)]) || hasOther(body, ["tall", "broad", "ears", ...FEATURES, "tail", "skins", "hairs"])) bad("may only give words, looks, names, a gift and a limit");
  return out;
}

/** The catalogue and a whole world's copy have the same records. An older world has none. */
export function peopleFaults(data) {
  if (data === undefined) return [];
  const isWorld = isObject(data) && Object.hasOwn(data, "dial"), list = isWorld ? data.list : data?.peoples, out = [];
  if (isWorld ? !isDial(data.dial) || (!data.dial && list?.length) : !hasPattern(data?.asked)) out.push(isWorld ? "peoples.dial must be a whole number from 0 to 10, and 0 needs an empty list" : "peoples.asked needs words that can be read as a pattern");
  if (!Array.isArray(list)) return [...out, "peoples needs a list of records"];
  if (new Set(list.map((p) => p?.id)).size !== list.length) out.push("no two peoples may have the same id");
  for (const [i, p] of list.entries()) out.push(...recordFaults(p, `peoples[${i}]`, !isWorld));
  return out;
}

export function ownPeopleFrom(answer, no) {
  const p = isObject(answer) ? { id: OWN_PEOPLE, ...answer } : answer, faults = recordFaults(p, "the player's own people", true);
  if (p?.id !== OWN_PEOPLE) faults.push('the player\'s own people needs id "own"');
  if (faults.length) { faults.forEach(no); return undefined; }
  const { body } = p;
  return { id: OWN_PEOPLE, words: p.words, en: only(p.en, WORDS), es: only(p.es, WORDS),
    body: { ...only(body, ["tall", "broad", "ears", ...FEATURES, "tail"]), skins: body.skins.map((c) => only(c, ["en", "hex"])), hairs: body.hairs.map((c) => only(c, ["en", "hex"])) },
    gift: only(p.gift, EFFECT_WORDS), limit: only(p.limit, EFFECT_WORDS), women: [...p.women], men: [...p.men], surnames: [...p.surnames] };
}

export const PEOPLES_PROMPT = "Factions may be of one people or of several. No people is good or bad. Differences of opinion within a people are welcome.";
export const ownPeoplePrompt = (language) => `THE PLAYER'S OWN PEOPLE: invent one people that answers their idea or wishes. Give man, woman and many, and one courtesy and one offence, in ${language} and also in the other language in the shape below. English man and woman take no article. Spanish man and woman take un or una. Each is one short line. Give words as a regular expression matching what this people is called. Give 12 different first names for women, 12 for men, and 14 surnames. Give tall from 0.65 to 1.1, broad from 0.8 to 1.35, and 2 or 3 each of skins and hairs, each described in English with a #rrggbb colour. Ears are one of ${EARS.join(", ")}. Tail is null, bush or thin. Give one gift (${EFFECTS.gift.join(", ")}) and one limit (${EFFECTS.limit.join(", ")}). For each use "does" for the effect and give one short line addressing the player as "you" in en and "tú" in es. Describe only looks, names, customs, the gift and the limit.\n`;
const emptyWords = Object.fromEntries(WORDS.map((k) => [k, ""])), colours = [{ en: "first colour", hex: "#rrggbb" }, { en: "second colour", hex: "#rrggbb" }];
export const ownPeopleShape = `,\n"peoples":${JSON.stringify({ id: OWN_PEOPLE, words: "", en: emptyWords, es: emptyWords, body: { tall: 1, broad: 1, skins: colours, hairs: colours, ears: "human", tusks: false, horns: false, muzzle: false, tail: null }, women: [], men: [], surnames: [], gift: { does: "", en: "", es: "" }, limit: { does: "", en: "", es: "" } })}`;

export const peopleOf = (part, id) => id && Array.isArray(part?.list) ? part.list.find((p) => p?.id === id) : undefined;
// Older ready-made records still have the gift and limit they would get today.
function effectOf(p, k) { return p?.[k] ?? PEOPLES.peoples.find(({ id }) => id === p?.id)?.[k]; }
export const can = (g, effect) => Boolean(g.playerPeople && Object.keys(EFFECTS).some((k) => effectOf(g.playerPeople, k)?.does === effect));
export const isOwnPeople = (g, name) => Boolean(g.playerPeople?.id && g.person(name)?.people === g.playerPeople.id);
const nameOfPeople = (p, lang) => only(p[lang], ["man", "woman", "many"]);
export const shownPeople = (p) => ({ id: p.id, en: nameOfPeople(p, "en"), es: nameOfPeople(p, "es"), gift: effectOf(p, "gift"), limit: effectOf(p, "limit") });

export function playerPeopleLine(p, lang) {
  if (!p) return "";
  const inStory = lang === "es" ? ` (in Spanish, "del pueblo de ${p.es.many}")` : "";
  return `The player is of the ${p.en.many}${inStory}. This is plain to everybody who sees them. A claim to be of another people is visibly false. At first, their own people recognise one of their own, and others may be curious. What each person makes of it is their own affair.`;
}

/** A sitter goes to the painter without the world it belongs to. Its record travels alongside it in memory. */
const records = new WeakMap();
export function withPeople(p, part) {
  const record = peopleOf(part, p?.people);
  if (record?.body) records.set(p, record);
  return p;
}
export const peopleOfPerson = (p, part) => part ? peopleOf(part, p.people) : records.get(p);
export function peopleWord(p, part, lang = "en") { const record = peopleOfPerson(p, part); return (record?.[lang] ?? record?.en)?.[p.sex]; }
export function promptPeople(p, part) {
  const record = peopleOf(part, p.people);
  if (record?.en) return `, ${record.en[p.sex]}`;
  return record?.id === OWN_PEOPLE ? ", of the player's own people" : "";
}

/** A town's share and which peoples live in it are settled before anybody comes near. */
export function townShare(part, seed, id, isFirst = false) {
  if (!part?.dial || !part.list.length) return { chance: 0, list: [] };
  const { dial, list } = part, rng = random(seed, "peoples", id);
  if (!isFirst && rng() >= Math.min(1, 0.11 * dial)) return { chance: 0, list: [] };
  const shuffled = rng.shuffle(list);
  if (!isFirst && rng() < 0.25) return { chance: 0.85, list: shuffled.slice(0, 1) };
  const mixed = shuffled.slice(0, dial >= 7 ? 3 : 2), pending = list.find((p) => !p.body);
  if (isFirst && pending && !mixed.includes(pending)) mixed[mixed.length - 1] = pending;
  return { chance: 0.2 + 0.04 * dial, list: mixed };
}

export const nameKey = (name) => name?.normalize("NFC").toLowerCase();
const firstOf = (name) => nameKey(name?.split(" ")[0]);
/** Names kept in the story belong to somebody even in a place the player has left. */
export const usedNames = (S) => [
  ...Object.keys(S.people ?? {}), ...Object.values(S.away ?? {}).flatMap((p) => Object.keys(p.people ?? {})),
  S.self?.name, ...(S.self?.was ?? []).map((p) => p.name),
];
/** `firsts` are first names that are spoken for: people go by them, so nobody shares one while there is another. */
export function peopleName(p, record, seed, taken, firsts = new Set()) {
  if (!record.body) return { ...p, people: record.id };
  const own = record[p.sex === "woman" ? "women" : "men"], last = record.surnames, count = own.length * last.length, start = random(seed, "peoples name", record.id).whole(0, count - 1);
  const all = Array.from({ length: count }, (_, i) => { const n = (start + i) % count; return [own[Math.floor(n / last.length)], last[n % last.length]]; }), isFree = ([a, b]) => !taken.has(nameKey(`${a} ${b}`));
  const found = all.find((x) => isFree(x) && !firsts.has(nameKey(x[0]))) ?? all.find(isFree);
  if (!found) return p;
  const who = { ...p, name: found.join(" "), people: record.id }; records.set(who, record); return who;
}

export function townPeople(folk, part, seed, id, isFirst, used = []) {
  const { chance, list } = townShare(part, seed, id, isFirst);
  if (!chance || !folk.length) return folk;
  const rng = random(seed, "peoples folk", id), picks = folk.map(() => rng() < chance ? rng.pick(list) : null);
  if (isFirst) {
    const inTown = folk.flatMap((p, i) => p.ground === "town" ? [i] : []), here = rng.shuffle(inTown.length ? inTown : picks.map((_, i) => i));
    const ready = list.filter((p) => p.body), pending = list.find((p) => !p.body);
    // Keep a townsperson of a ready people even if the one still being written is dropped.
    const one = here.find((i) => picks[i]?.body) ?? here[0];
    if (ready.length && !picks[one]?.body) picks[one] = rng.pick(ready);
    if (pending && !picks.includes(pending)) picks[here.find((i) => i !== one) ?? one] = pending;
    if (here.length > 1 && here.every((i) => picks[i])) {
      const human = here.find((i) => i !== one && picks[i] !== pending) ?? (!ready.length ? here.find((i) => i !== one) : undefined);
      if (human !== undefined) picks[human] = null;
    }
  }
  const all = [...used, ...folk.map((p) => p.name)], taken = new Set(all.map(nameKey)), firsts = new Set(all.map(firstOf));
  return folk.map((p, i) => {
    if (!picks[i]) return p;
    const who = peopleName(p, picks[i], `${seed}/${id}/${i}`, taken, firsts);
    taken.add(nameKey(who.name)); firsts.add(firstOf(who.name)); return who;
  });
}

export function travellingPerson(g, p, ...at) {
  const { peoples, S } = g;
  if (!peoples?.dial || !peoples.list.length) return p;
  const rng = random(S.seed, "peoples traveller", ...at);
  if (rng() >= 0.05 * peoples.dial) return p;
  const taken = new Set(usedNames(S).map(nameKey));
  return peopleName(p, rng.pick(peoples.list), `${S.seed}/${at.join("/")}`, taken);
}

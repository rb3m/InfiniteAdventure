// The sentences of every language, for the server. The game master's instructions are not among them: those stay in English.
import { existsSync, readFileSync } from "node:fs";
import { gapsIn, speaker } from "../lang/words.js";

export const DEFAULT = "en";
const load = (path) => JSON.parse(readFileSync(new URL(`../lang/${path}`, import.meta.url), "utf8"));
export const LANGUAGES = load("languages.json");
const kept = { interface: {}, story: {} }, read = {};
const english = await import("../lang/en/reading.js");
/** Takes in one language. Whatever it has not got is said in English. */
export function learn(code, texts, grammar, reading = english) { read[code] = reading; for (const part of Object.keys(kept)) kept[part][code] = speaker(code, { ...load(`${DEFAULT}/${part}.json`), ...texts[part] }, grammar); }
for (const code of Object.keys(LANGUAGES)) learn(code, { interface: load(`${code}/interface.json`), story: load(`${code}/story.json`) }, await import(`../lang/${code}/grammar.js`), await import(`../lang/${code}/reading.js`));

/** What is wrong with a world's language, in words its writer can act on. A world without one is English. */
export function languageFaults(language) {
  if (language === undefined) return [];
  const { code, names = {} } = language ?? {};
  if (typeof code !== "string" || !Object.hasOwn(kept.story, code)) return [`language.code must be one of ${Object.keys(kept.story).join(", ")}`];
  return names && typeof names === "object" && !Array.isArray(names) && Object.values(names).every((v) => typeof v === "string" && v.trim()) ? [] : ["language.names must give a name for each thing, in words"];
}
/** Whether some words name somebody or something, as a whole word. Both are folded by the caller. Names may have a hyphen or an apostrophe. */
export const isNamedIn = (words, name) => new RegExp(`(?<![\\p{L}])${name.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}(?!\\p{L})`, "u").test(words);
/** What code tells in a story, in the language of that story. */
export const storyWords = (code) => kept.story[code];
/** How the words of a story are read: sums, promises, threats and slips, by the rules of its language. */
export const readingOf = (code) => read[code];
/** The languages a new story can be told in: English, and every other that has words for the things of a world. */
export const TELLS = Object.keys(LANGUAGES).filter((code) => code === DEFAULT || existsSync(new URL(`../lang/${code}/world/common.json`, import.meta.url)));
/**
 * Something for the page to say in whatever language the player reads. Here it is plain English, for the tests, the telemetry
 * and the record; what is sent is the name of the sentence and what goes in it.
 */
export class Message extends String {
  constructor(name, values = {}) {
    super(kept.interface[DEFAULT](name, values));
    // Only what the sentence says is sent, so that a value handed over in passing gives nothing away.
    const gaps = gapsIn(kept.interface[DEFAULT].line(name) ?? "");
    this.say = [name, Object.fromEntries(Object.entries(values).filter(([gap]) => gaps.includes(gap)))];
  }
  toJSON() { return { say: this.say, text: String(this) }; }
}
export const message = (name, values) => new Message(name, values);

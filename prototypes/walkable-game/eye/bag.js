// What the player carries, put in order for reading: grouped, sorted, searched, and alike things counted together.
// Nothing here touches the page or the server. Which words make a letter or a tool is the world's own data.

const bare = (kind) => kind.replace(/^(an?|the|some) /i, "");
const OTHER = "Odds and ends";

/** How well a thing was made is part of its name, and of nothing else about it: "a finely made hatchet" is drawn and sorted like any hatchet. */
const MADE = /^(an? |some )?(finely made|poorly made|makeshift) /i, VOWEL = /^(?:[aei]|o(?!ne)|u(?!ni|se)|hour|heir|hon(?:est|our))/i;
export const isMakeshift = (kind) => MADE.exec(kind)?.[2].toLowerCase() === "makeshift";
/** Makeshift things serve as poorly made ones do. */
export const qualityOf = (kind) => { const how = MADE.exec(kind)?.[2].toLowerCase(); return how === "finely made" ? 1 : how ? -1 : 0; };
const isSome = (kind) => /^some /i.test(kind);
/** A bare name with the article it needs. */
export const withArticle = (name) => `${VOWEL.test(name) ? "an" : "a"} ${name}`;
export const plainly = (kind) => { if (!qualityOf(kind)) return kind; const name = kind.replace(MADE, ""); return isSome(kind) ? `some ${name}` : withArticle(name); };
const madeWith = (kind, how) => `${isSome(kind) ? "some" : "a"} ${how} ${bare(plainly(kind))}`;
export const madeAs = (kind, quality) => (quality ? madeWith(kind, quality > 0 ? "finely made" : "poorly made") : plainly(kind));
export const makeshift = (kind) => madeWith(kind, "makeshift");

/** The name a thing goes by in the world's own data: "the key of the …" is a door key. */
export const nameIn = ({ like = [], things = {} } = {}, kind) => { const own = bare(kind).replace(MADE, ""); return things[own] ? own : like.find(([test]) => new RegExp(test, "i").test(own))?.[1] ?? own; };
const has = (words, name) => new RegExp(`\\b(?:${words})s?\\b`, "i").test(name);
/** How good a thing is to hit somebody with: 0 no use, 1 handy, 2 a real weapon. */
export const gradeOf = (known = {}, kind) => { const name = nameIn(known, kind), { real, handy } = known.arms ?? {}; return real && has(real, name) ? 2 : handy && has(handy, name) ? 1 : 0; };
/** Whether a thing takes up an arm. Whatever nobody has said is bulky is small. */
export const isBulky = (known = {}, kind) => Boolean(known.bulky) && has(known.bulky, nameIn(known, kind));

/** The first sort whose words are in the thing's name, or odds and ends. */
export const sortOf = ({ sorts = [] } = {}, kind) => sorts.find((s) => new RegExp(`\\b(?:${s.words})s?\\b`, "i").test(bare(kind)))?.name ?? OTHER;

/** What is wrong with a world's list of sorts, in words its writer can act on. Having none is allowed. */
export function sortFaults({ sorts = [], arms = {}, bulky } = {}) {
  for (const [what, words] of [["arms.real", arms?.real], ["arms.handy", arms?.handy], ["bulky", bulky]]) if (words !== undefined) { try { if (typeof words !== "string" || !words.trim()) throw new Error(); new RegExp(words); } catch { return [`things: ${what} cannot be read as words to look for`]; } }
  if (!Array.isArray(sorts)) return ["things: sorts must be a list"];
  return sorts.flatMap((s, i) => {
    if (typeof s?.name !== "string" || !s.name.trim() || typeof s.words !== "string" || !s.words.trim()) return [`things: sort ${i + 1} needs a name and words`];
    try { new RegExp(s.words); return []; } catch { return [`things: the words of "${s.name}" are not a pattern that can be read`]; }
  });
}

/** Every word looked for must be in the name or the description. "keys" finds a key. */
const isFound = (seek, words) => seek.toLowerCase().split(/\s+/).filter(Boolean).every((w) => words.includes(w.length > 3 ? w.replace(/s$/, "") : w));

export const WAYS = ["sort", "name", "newest"];

/**
 * `carried` is a list of fixed names, the last picked up at the end; `nameOf` gives what a thing is called
 * in the story, `bareOf` the same without its article, and `language` is the story's, for the order of its letters. Gives [{ name, things: [{ kind, words, n, look }] }],
 * where `name` is empty unless things are grouped by kind.
 */
export function arrange(carried, { by = "sort", seek = "", known = {}, nameOf = (kind) => kind, bareOf = bare, language = "en", lookOf = () => null } = {}) {
  const things = new Map();
  for (const kind of [...carried].reverse()) things.set(kind, { kind, words: bareOf(kind), n: (things.get(kind)?.n ?? 0) + 1, look: lookOf(kind) });
  const found = [...things.values()].filter((t) => isFound(seek, `${nameOf(t.kind)} ${t.look ?? ""}`.toLowerCase()));
  if (by !== "newest") found.sort((a, b) => a.words.localeCompare(b.words, language));
  if (by !== "sort") return found.length ? [{ name: "", things: found }] : [];
  return [...(known.sorts ?? []).map((s) => s.name), OTHER].map((name) => ({ name, things: found.filter((t) => sortOf(known, t.kind) === name) })).filter((g) => g.things.length);
}

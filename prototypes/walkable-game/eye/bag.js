// What the player carries, put in order for reading: grouped, sorted, searched, and alike things counted together.
// Nothing here touches the page or the server. Which words make a letter or a tool is the world's own data.

const bare = (kind) => kind.replace(/^(an?|the|some) /i, "");
const OTHER = "Odds and ends";

/** The first sort whose words are in the thing's name, or odds and ends. */
export const sortOf = ({ sorts = [] } = {}, kind) => sorts.find((s) => new RegExp(`\\b(?:${s.words})s?\\b`, "i").test(bare(kind)))?.name ?? OTHER;

/** What is wrong with a world's list of sorts, in words its writer can act on. Having none is allowed. */
export function sortFaults({ sorts = [] } = {}) {
  if (!Array.isArray(sorts)) return ["things: sorts must be a list"];
  return sorts.flatMap((s, i) => {
    if (typeof s?.name !== "string" || !s.name.trim() || typeof s.words !== "string" || !s.words.trim()) return [`things: sort ${i + 1} needs a name and words`];
    try { new RegExp(s.words); return []; } catch { return [`things: the words of "${s.name}" are not a pattern that can be read`]; }
  });
}

/** Every word looked for must be in the name or the description. "keys" finds a key. */
const isFound = (seek, words) => seek.toLowerCase().split(/\s+/).filter(Boolean).every((w) => words.includes(w.length > 3 ? w.replace(/s$/, "") : w));

export const WAYS = { sort: "By kind", name: "By name", newest: "Newest" };

/**
 * `carried` is a list of names, the last picked up at the end. Gives [{ name, things: [{ kind, words, n, look }] }],
 * where `name` is empty unless things are grouped by kind.
 */
export function arrange(carried, { by = "sort", seek = "", known = {}, lookOf = () => null } = {}) {
  const things = new Map();
  for (const kind of [...carried].reverse()) things.set(kind, { kind, words: bare(kind), n: (things.get(kind)?.n ?? 0) + 1, look: lookOf(kind) });
  const found = [...things.values()].filter((t) => isFound(seek, `${t.kind} ${t.look ?? ""}`.toLowerCase()));
  if (by !== "newest") found.sort((a, b) => a.words.localeCompare(b.words, "en"));
  if (by !== "sort") return found.length ? [{ name: "", things: found }] : [];
  return [...(known.sorts ?? []).map((s) => s.name), OTHER].map((name) => ({ name, things: found.filter((t) => sortOf(known, t.kind) === name) })).filter((g) => g.things.length);
}

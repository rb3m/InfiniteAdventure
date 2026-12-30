// Puts sentences together, for the game and for the page alike. The sentences are in `lang/<code>/`, by name; a language is
// a folder with `interface.json` (buttons, headings, refusals), `story.json` (what code tells in a story) and `grammar.js`.
//
//   {name}                 the value as it is
//   {name:the}             the value as a form of it: `cap` everywhere, and whatever the language's grammar.js has; `The` is `the` with a capital
//   {n#minute|minutes}     one of these words, by the number in `n`

const GAP = /\{(\w+)(?::(\w+))?(?:#([^{}]*))?\}/g, ORDER = ["zero", "one", "two", "few", "many", "other"];
export const capital = (t) => (t ? t[0].toUpperCase() + t.slice(1) : t);

/** The gaps in a sentence, for checking that every language fills the same ones. */
export const gapsIn = (line) => [...new Set([...line.matchAll(GAP)].map((m) => m[1]))].sort();

/**
 * Gives `say(name, values)`. A value may itself be `{ say: [name, values] }` or `{ label: [group, word] }`.
 * `say.label(group, word)` is one word out of a short fixed list, such as "locked"; one that is not listed stays as it is.
 */
export function speaker(code, texts, grammar = {}) {
  const own = { cap: capital, ...grammar.forms }, forms = { ...Object.fromEntries(Object.entries(own).map(([k, f]) => [capital(k), (w) => capital(f(w))])), ...own }, tidy = grammar.tidy ?? ((t) => t), plural = new Intl.PluralRules(code), kinds = ORDER.filter((k) => plural.resolvedOptions().pluralCategories.includes(k));
  const plainly = (v) => (v?.say ? say(...v.say) : v?.label ? say.label(...v.label) : String(v ?? ""));
  const counted = (n, words) => { const at = kinds.indexOf(plural.select(Number(n))); return words.length === 2 ? words[plural.select(Number(n)) === "one" ? 0 : 1] : words[at] ?? words.at(-1); };
  function say(name, values = {}) {
    const line = texts[name];
    if (line === undefined) return name;
    return tidy(line.replace(GAP, (_, gap, form, words) => { if (words !== undefined) return counted(values[gap], words.split("|")); const v = plainly(values[gap]); return form ? (forms[form]?.(v) ?? v) : v; }));
  }
  /** Fills a line of the story's own, which comes from its world and not from here. A gap with nothing to fill it is a fault in the story, so it is not passed over. */
  const fill = (line, values = {}) => tidy(line.replace(GAP, (gap, name, form) => { if (values[name] === undefined || values[name] === null) throw new Error(`nothing for ${gap} in "${line}"`); return form ? (forms[form]?.(values[name]) ?? values[name]) : values[name]; }));
  return Object.assign(say, { code, fill, tidy, line: (name) => texts[name], label: (group, word) => texts[`${group}.${word}`] ?? word, form: (form, word) => forms[form]?.(word) ?? word, list: (words) => tidy(words.join(texts.and ?? ", ")) });
}

/** The moon goes beside the clock only when the night has a phase. */
export function clockWords(t, key, { clock, moon }) {
  const words = t(key, { ...clock, part: t.label("part", clock.part) }), phase = moon?.phase;
  if (!clock.dark || !Number.isInteger(phase) || phase < 0 || phase > 27) return words;
  const name = phase <= 1 || phase === 27 ? "moon.new" : phase < 13 ? "moon.waxing" : phase <= 15 ? "moon.full" : "moon.waning";
  return t("day.moon", { clock: words, moon: t(name) });
}

/** A thing's fixed name may also say how well it was made. */
const MADE = /^(?:a|some) (?:(finely|poorly) made|(makeshift)) (.+)$/;
/** Whether a thing's fixed name, which is always English, speaks of one: "an iron key", but "toll chest". */
const HAS_ARTICLE = /^(an?|the|some) /i, KEY = /^the key of the (.+) at the (.+)$/;
/**
 * Everything in a world has one fixed name, by which it is kept, drawn, sorted and weighed. That name is English in every world,
 * and `names` says what it is called in the language of the story; a name in there may have gaps, as in "a letter for {to}".
 * A thing may be named without its article, or with another one than in the list: "axe" says what "an axe" and "the axe" are. `more` gives those found along the way, as they are now.
 * Gives `full`, the name with its article, for a sentence to bend; and `shown`, which has an article only if the fixed name has.
 */
export function namer(names = {}, say, more = () => ({})) {
  const all = (k) => (Object.hasOwn(names, k) ? names[k] : Object.hasOwn(more(), k) ? more()[k] : undefined), plain = (k) => k.replace(HAS_ARTICLE, "");
  /** What the list itself says, or undefined. */
  const listed = (kind) => { const own = all(kind), bare = own ?? all(plain(kind)); return own === undefined && bare !== undefined && /^the /i.test(kind) ? say.form("the", bare) : bare; };
  const shapes = Object.entries(names).filter(([k]) => k.includes("{")).sort(([a], [b]) => b.length - a.length).map(([k, v]) => { const gaps = gapsIn(k); return { v, gaps: [...k.matchAll(GAP)].map((m) => m[1]).filter((g) => gaps.includes(g)), test: new RegExp(`^${k.split(GAP).filter((_, i) => i % 4 === 0).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("(.+)")}$`) }; });
  function full(kind) {
    if (typeof kind !== "string") return kind;
    const own = listed(kind);
    if (own !== undefined) return own;
    const key = KEY.exec(kind);
    if (key) return say("key", { way: full(key[1]), building: full(key[2]) });
    const made = MADE.exec(kind);
    // Only where the thing itself has another name; in English the whole of it stands as it is.
    if (made) for (const article of ["a", "an", "some"]) { const plain = `${article} ${made[3]}`, called = full(plain); if (called !== plain) return say(`made.${made[1] ?? made[2]}`, { thing: called }); }
    for (const { v, gaps, test } of shapes) { const m = test.exec(kind); if (m) return say.tidy(v.replace(GAP, (_, gap, form) => { const word = full(m[gaps.indexOf(gap) + 1]); return form ? say.form(form, word) : word; })); }
    // A house in another town, and a lone one that goes by the name of its place.
    const there = /^(.+) in (\p{Lu}.*)$/u.exec(kind), lone = /^\p{Lu}/u.test(kind) ? kind.split(" ") : [];
    if (there && listed(there[1])) return say("place.in-town", { place: listed(there[1]), town: there[2] });
    for (let i = 1; i < lone.length; i++) { const place = listed(lone.slice(i).join(" ")); if (place) return say("place.of-own", { place, own: lone.slice(0, i).join(" ") }); }
    return kind;
  }
  return { full, shown: (kind) => { const name = full(kind); return name === kind || HAS_ARTICLE.test(kind) ? name : say.form("bare", name); } };
}

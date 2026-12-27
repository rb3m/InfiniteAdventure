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
  return Object.assign(say, { code, line: (name) => texts[name], label: (group, word) => texts[`${group}.${word}`] ?? word, form: (form, word) => forms[form]?.(word) ?? word, list: (words) => tidy(words.join(texts.and ?? ", ")) });
}

/** A thing's fixed name may also say how well it was made. */
const MADE = /^(?:a|some) (finely|poorly) made (.+)$/;
/** Whether a thing's fixed name, which is always English, speaks of one: "an iron key", but "toll chest". */
const HAS_ARTICLE = /^(an?|the|some) /i, KEY = /^the key of the (.+) at the (.+)$/;
/**
 * Everything in a world has one fixed name, by which it is kept, drawn, sorted and weighed. That name is English in every world,
 * and `names` says what it is called in the language of the story; a name in there may have gaps, as in "a letter for {to}".
 * Gives `full`, the name with its article, for a sentence to bend; and `shown`, which has an article only if the fixed name has.
 */
export function namer(names = {}, say) {
  const shapes = Object.entries(names).filter(([k]) => k.includes("{")).map(([k, v]) => { const gaps = gapsIn(k); return { v, gaps: [...k.matchAll(GAP)].map((m) => m[1]).filter((g) => gaps.includes(g)), test: new RegExp(`^${k.split(GAP).filter((_, i) => i % 4 === 0).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("(.+)")}$`) }; });
  function full(kind) {
    if (typeof kind !== "string" || Object.hasOwn(names, kind)) return names[kind] ?? kind;
    const key = KEY.exec(kind);
    if (key) return say("key", { way: full(key[1]), building: full(key[2]) });
    const made = MADE.exec(kind);
    // Only where the thing itself has another name; in English the whole of it stands as it is.
    if (made) for (const article of ["a", "an", "some"]) { const plain = `${article} ${made[2]}`, own = full(plain); if (own !== plain) return say(`made.${made[1]}`, { thing: own }); }
    for (const { v, gaps, test } of shapes) { const m = test.exec(kind); if (m) return v.replace(GAP, (_, gap) => full(m[gaps.indexOf(gap) + 1])); }
    return kind;
  }
  return { full, shown: (kind) => { const name = full(kind); return name === kind || HAS_ARTICLE.test(kind) ? name : say.form("bare", name); } };
}

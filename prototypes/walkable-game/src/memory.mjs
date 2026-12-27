// What people remember of the player. The story keeps every turn and who was there; this picks out what one person
// would still have in mind. A strong impression is kept for good, small talk fades, and being reminded brings it back.
import { DAY, firstName, hourOf } from "./people.mjs";
import { fill } from "./story.mjs";

/** How much of each sort is told: what lately passed, what the player's words bring back, where they met, and what is never let go. */
const LATELY = 4, STALE = 3 * DAY, BROUGHT_BACK = 6, MEETINGS = 8, TRADES = 3, UNMARKED = 12, HOUR = 60, APART = 45;
const when = (min) => { const h = Math.floor(hourOf(min)), m = Math.floor(min % 60); return `day ${Math.floor(min / DAY)}, ${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`; };

/** Words too common to bring anything back. */
const PLAIN = new Set("the and for you your are was were what who how why when where that this with have has had not but can could would should from about into out did does all any one she her his him they them their our there here then than just like will know think see say said tell told talk talking remember some more very well been being get got let yes good now".split(" "));
const stems = (text) => new Set((text.toLowerCase().match(/\p{L}{3,}/gu) ?? []).filter((w) => !PLAIN.has(w)).map((w) => w.slice(0, 5)));

/** Who a turn left a strong impression on, as the game master marked it. Older turns have no marks. */
const isStrong = (t, name) => Boolean(t.strong?.includes(name));

/** Every time somebody and the player were together, run into one line each: an hour's talk at the inn is one meeting, not six. */
export function meetings(g, name) {
  const out = [], turns = g.S.story.filter((t) => t.people.includes(name));
  for (const t of turns) { const last = out.at(-1); if (last && last.place === t.place && t.min - last.to <= APART) last.to = t.min; else out.push({ place: t.place, from: t.min, to: t.min }); }
  // The first is never forgotten, whatever lies between.
  const told = out.length > MEETINGS ? [out[0], ...out.slice(1 - MEETINGS)] : out;
  return told.map((m) => `${when(m.from)}${m.to > m.from ? ` to ${when(m.to).split(", ")[1]}` : ""}, ${m.place}`);
}

/**
 * What somebody remembers of the player, oldest first. Facts are what code saw change hands or happen; the rest is the gist
 * of turns they were there for. `words` are the player's own this turn: they bring back what was said of the same things.
 */
export function memories(g, name, words = "") {
  const { S } = g, say = g.story.errand, letters = S.letters.filter((l) => l.to === name && l.delivered !== undefined), dealings = S.dealings.filter((d) => d.who === name);
  // A letter is never crowded out by lesser things, and nor is a blow by a sale.
  const facts = [
    ...letters.map((l) => ({ min: l.delivered, text: `FACT: ${fill(say.fact, { f: l.from })}${S.min - l.delivered >= HOUR ? fill(say.read, { says: l.says }) : say.unread}` })),
    ...[...dealings.filter((d) => !d.trades), ...dealings.filter((d) => d.trades).slice(-TRADES)].map((d) => ({ min: d.min, text: `FACT: ${d.text}` })),
  ];
  const turns = S.story.filter((t) => t.gist && t.people.includes(name)), first = firstName(name).toLowerCase(), names = new Set([...stems(name), ...[g.S.self, ...g.S.self.was].flatMap((x) => stems(x.name))]);
  const sought = [...stems(words)].filter((w) => !names.has(w));
  const score = (t) => { const gist = stems(`${t.gist} ${t.action ?? ""}`), place = stems(t.place), n = sought.reduce((sum, w) => sum + (place.has(w) ? 2 : gist.has(w) ? 1 : 0), 0); return n && n + (t.gist.toLowerCase().includes(first) ? 1.5 : 0); };
  const strong = turns.filter((t) => isStrong(t, name)), lately = turns.slice(-LATELY).filter((t) => S.min - t.min < STALE), rest = turns.filter((t) => !strong.includes(t) && !lately.includes(t));
  const back = rest.map((t) => ({ t, n: score(t) })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n || b.t.min - a.t.min).slice(0, BROUGHT_BACK).map((x) => x.t);
  // Turns from before anything was marked: those that were about them, and about nobody else before all, stand in for the strong ones.
  const others = g.castOf(name).people.filter((p) => p.name !== name).map((p) => firstName(p.name)), crowd = (t) => others.filter((n) => t.gist.includes(n)).length;
  const old = rest.filter((t) => !t.strong && !back.includes(t) && t.gist.toLowerCase().includes(first)).map((t) => ({ t, n: crowd(t) })).sort((a, b) => a.n - b.n || b.t.min - a.t.min).slice(0, UNMARKED).map((x) => x.t);
  const talks = [...new Set([...strong, ...lately, ...back, ...old])].map((t) => ({ min: t.min, text: `${isStrong(t, name) ? "(made a strong impression) " : ""}${t.gist}` }));
  return [...facts, ...talks].sort((a, b) => a.min - b.min).map((m) => `${when(m.min)}: ${m.text}`);
}

/** Whoever of those present the game master says will not forget this turn. Anything else it names is passed over. */
export const impressed = (s, answer) => [...new Set((Array.isArray(answer?.strong) ? answer.strong : []).map((id) => s.ids[id]).filter((t) => t?.cls === "person").map((t) => t.name))];

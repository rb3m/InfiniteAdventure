// Where the player stands with each faction, as far as they can tell. What somebody has told them they know; how much
// more they pick up for themselves depends on their Wits. Which factions matter here depends on where the player is.
import { wishOf } from "./factions.mjs";
import { statOf } from "./fight.mjs";
import { strangerWords } from "./scene.mjs";
import { peopleOf } from "./peoples.mjs";
import { hasAsked, heardDeeds, peopleOfPerson, steps, stepOf, weightFor, WARY, SHUT } from "./regard.mjs";
import { message } from "./words.mjs";

const EXACT = { "-3": "They hate you", "-2": "Hostile", "-1": "Cool", 0: "Undecided about you", 1: "Friendly", 2: "They trust you", 3: "Firm friends" };
/** Wits enough to read a faction exactly, to get a fair idea of it, and to work out a quarrel nobody has explained. */
export const KEEN = 7, FAIR = 4, QUARRELS = 6;
const KEPT = 6, clamp = (n) => Math.max(-3, Math.min(3, n));

/** Moves how a faction feels, and writes down why. `who` is the person it was about, if it was about one; `via` the rival it was done to or for. */
export function shift(g, name, by, why, { who = null, via = null } = {}) {
  const state = g.S.factions[name], before = state.feel;
  state.feel = clamp(before + by);
  if (state.feel === before) return;
  const row = { min: g.S.min, by: state.feel - before, why, who, via };
  state.swayed = [...(state.swayed ?? []), row].slice(-KEPT);
  return row;
}

/**
 * A quarrel counts as explained once the player was told what it is about: both sides named and a word of the grudge, or one side
 * and more of it. Being named in one breath is not enough.
 */
export function hearQuarrels(g, text) {
  const { known } = g.S, low = (x) => g.reads.fold(x).toLowerCase(), said = low(text), isNamed = (name) => said.includes(low(g.say.form("bare", name)));
  for (const f of g.data.factions) {
    if (known.quarrels.includes(f.name) || !f.enemy || !f.grudge) continue;
    const names = [f.name, f.enemy], sides = names.filter(isNamed).length, own = low(names.join(" "));
    const words = new Set((low(f.grudge).match(/\p{L}{5,}/gu) ?? []).filter((w) => !own.includes(w) && said.includes(w))).size;
    if (sides && words >= (sides === 2 ? 1 : 3)) known.quarrels.push(f.name);
  }
}

/** The place itself and everything it lies in, the smallest first. */
export function chainOf(places = {}, from) {
  const out = [];
  for (let at = from; at && !out.includes(at); at = places[at]) out.push(at);
  return out;
}

/** What is wrong with where a world says its factions are, in words its writer can act on. A world may leave it all out. */
export function placeFaults({ factions = [], places = {}, here } = {}) {
  if (!places || typeof places !== "object" || Array.isArray(places)) return ["places must say which place lies in which"];
  const names = new Set([...Object.keys(places), ...Object.values(places)].filter(Boolean)), out = [];
  for (const [name, within] of Object.entries(places)) if (within !== null && typeof within !== "string") out.push(`places: ${name} must lie in a named place, or null`);
  for (const name of Object.keys(places)) if (chainOf(places, name).some((p) => places[p] === name)) out.push(`places: ${name} lies in itself`);
  if ((names.size || here !== undefined) && !names.has(here)) out.push("here must be one of the places");
  for (const f of factions) if (f?.where !== undefined && !names.has(f.where)) out.push(`${f.name} is in ${f.where}, and there is no such place`);
  return out;
}

/** How they seem to feel. Somebody who has been warned needs no Wits to know it. */
function feeling(state, wits) {
  const { feel } = state;
  if (wits >= KEEN) return { feeling: EXACT[feel], step: feel };
  if (feel <= -2 && state.came?.warning !== undefined) return { feeling: "They have warned you", step: null };
  if (wits < FAIR && Math.abs(feel) < 2) return { feeling: "You cannot tell what they think of you", step: null };
  return { feeling: feel > 0 ? "They seem to like you" : feel < 0 ? "They seem to have something against you" : "Hard to say what they think of you", step: null };
}

/** What the player saw come of what they did. Whatever would give somebody away as one of theirs, or a rival as a rival, is left out. */
function noticed(g, state, wits, isQuarrelKnown) {
  const { known } = g.S;
  return (state.swayed ?? []).filter((x) => wits >= KEEN || (wits >= FAIR && Math.abs(x.by) >= 2))
    .filter((x) => (!x.who || (known.members.includes(x.who) && known.people.includes(x.who))) && (!x.via || (known.factions.includes(x.via) && isQuarrelKnown(x.via))))
    .reverse().map((x) => ({ day: Math.floor(x.min / 1440), isGood: x.by > 0, why: x.why }));
}

/** Every faction the player has heard of: those that matter here first, the most local at the top, then the rest by place. */
export function factionsView(g) {
  const { S, data } = g, { known } = S, wits = statOf(g, "wits"), chain = chainOf(data.places, data.here), say = g.choice?.page ?? {}, called = (n) => (known.people.includes(n) ? n : strangerWords(g, g.person(n)));
  const isQuarrelKnown = (name) => known.quarrels.includes(name) || (wits >= QUARRELS && known.wishes.includes(name));
  const rank = (f) => (f.where === undefined ? chain.length : chain.includes(f.where) ? chain.indexOf(f.where) : chain.length + 1);
  return data.factions.filter((f) => known.factions.includes(f.name)).sort((a, b) => rank(a) - rank(b) || (a.where ?? "").localeCompare(b.where ?? "", "en")).map((f) => {
    const state = S.factions[f.name], hasQuarrel = isQuarrelKnown(f.name), hasWish = known.wishes.includes(f.name), mine = known.members.filter((n) => f.members.includes(n));
    return {
      name: f.name, place: f.where ?? null, isHere: rank(f) <= chain.length, isWide: rank(f) > 0 && rank(f) <= chain.length, ...feeling(state, wits),
      wish: hasWish ? wishOf(g, f) : null, isAsked: Boolean(g.choice && g.choiceOf(f.name)), drawn: S.survey[f.name] ?? null, cost: say.cost && hasWish && hasQuarrel && f.enemy && g.choiceOf(f.name) ? g.say.fill(say.cost, { enemy: f.enemy }) : null,
      quarrel: hasQuarrel && f.enemy ? { with: f.enemy, why: f.grudge } : null, rivals: data.factions.filter((o) => o.enemy === f.name && known.factions.includes(o.name) && isQuarrelKnown(o.name)).map((o) => o.name),
      members: mine.map((n) => ({ name: called(n), role: known.people.includes(n) ? g.roleOf(n) : null, serves: known.hearts.includes(n) ? S.masks[n].heart : null })),
      business: [...S.letters.filter((l) => l.from === f.name && l.delivered === undefined && S.carried.includes(l.item)).map((l) => message("business.carry", { thing: g.named(l.item) })), ...S.deals.filter((d) => d.done === undefined && mine.includes(d.with)).map((d) => message("business.deal", { who: called(d.with), what: d.what }))],
      past: noticed(g, state, wits, isQuarrelKnown),
    };
  });
}

/** What to bear in mind about a faction while talking to one of its people. */
export function inBrief(g, name) {
  const f = factionsView(g).find((x) => x.name === name);
  if (!f) return null;
  const feeling = { label: ["feeling", f.feeling] };
  return message(f.quarrel ? "standing.quarrel" : "standing.plain", { feeling, with: f.quarrel?.with });
}

/** How much the player can tell by themselves, in a line for the page. */
export const insight = (g) => { const wits = statOf(g, "wits"); return wits >= KEEN ? null : message(wits < FAIR ? "insight.dull" : wits < QUARRELS ? "insight.fair-quarrels" : "insight.fair", { wits }); };

/** Only people the player met can give an impression of how their people stand. */
export function peoplesView(g) {
  const wits = statOf(g, "wits"), known = new Map();
  for (const name of g.S.met) {
    const p = g.person(name);
    if (!p || p.beast || p.isTame) continue;
    const id = peopleOfPerson(p), heard = heardDeeds(g, name);
    const seen = known.get(id) ?? { step: null, wasAsked: false };
    if (heard.length) {
      const step = stepOf(weightFor(g, name, heard));
      seen.step = Math.max(seen.step ?? 0, step);
      seen.wasAsked ||= step >= WARY && heard.some((d) => hasAsked(g, name, d));
    }
    known.set(id, seen);
  }
  return [...known].map(([id, { step, wasAsked }]) => {
    const p = peopleOf(g.peoples, id), name = p?.[g.say.code]?.many ?? p?.en.many ?? message("regard.humans");
    const key = step === null ? "unknown" : wits >= KEEN ? steps[step] : wasAsked ? "asked" :
      step >= SHUT || (wits >= FAIR && step >= WARY) ? "uneasy" : "unknown";
    return { id, name, ...(p ? { names: { en: p.en.many, es: p.es.many } } : {}), feeling: message(`regard.${key}`) };
  });
}

// Factions as a game master writes them, for a new world or for one town of it: read, checked against what is really there,
// and left out if they will not do. What is wrong with each is said in words its writer can act on.
import { namer } from "../lang/words.js";
import { DEFAULT, storyWords } from "./words.mjs";

export const MOST_FACTIONS = 3;
export const isObject = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x), bareOf = (x) => x.replace(/^(the|an?|some) /i, "").toLowerCase();
export const isLine = (x, most = 200) => typeof x === "string" && x.trim().length > 1 && x.length <= most && !/[{}<>]/.test(x);
/** One line, whatever breaks it had. */
export const tidy = (x) => x.replace(/\s+/g, " ").trim();
/** What a world calls things, in its own language. */
export const wordsOf = (parts) => { const say = storyWords(parts.language?.code ?? DEFAULT); return { say, ...namer(parts.language?.names, say) }; };

/** Nobody's own name begins with an article, so a side's always does, and the two are never taken for each other. A side's name has a capital in it, or "the rain" in a telling would be taken for them. */
const named = (x) => (/\p{Lu}/u.test(x.replace(/^(The|Los|Las) /, "")) ? x : x.replace(/\S+$/, (w) => w[0].toUpperCase() + w.slice(1)));

/**
 * `list` is the answer's; `folk` the people it numbers from one; `single` the buildings there is one of, and `lost` what may be
 * looked for. `taken` are names no faction may have. Faults go to `no`. Gives { factions, busy }, where `busy` are the members' numbers.
 */
export function factionsFrom(list, { parts, folk, single, lost = [], taken = [] }, no) {
  const { full, say, shown } = wordsOf(parts), isTold = say.code !== DEFAULT, withArticle = (x) => (isTold || /^the /i.test(x) ? x : `the ${x}`), used = new Set(), busy = new Set(), titles = new Set(taken.map((x) => x.toLowerCase())), factions = [];
  // Either name of a thing will do, and whatever stood beside it in brackets is let go.
  const oneOf = (all, aim) => { const x = bareOf(aim.replace(/ \(.*\)$/, "").trim()); return all.find((k) => [bareOf(k), full(k).toLowerCase(), shown(k).toLowerCase(), ...["bare", "the"].map((f) => say.form(f, full(k)).toLowerCase())].includes(x)) ?? null; };
  for (const f of (Array.isArray(list) ? list : []).filter(isObject).slice(0, MOST_FACTIONS)) {
    const name = isLine(f.name, 50) ? withArticle(named(tidy(f.name))) : null, members = Array.isArray(f.members) && f.members.every(Number.isInteger) ? [...new Set(f.members)] : [], wrong = (why) => no(`${name ?? "a faction"} ${why}`), aim = ["string", "number"].includes(typeof f.target) ? String(f.target) : "", n = /^\d+$/.test(aim) ? Number(aim) : 0;
    if (!name || titles.has(name.toLowerCase())) { wrong("needs a name of its own"); continue; }
    if (isTold && !/^(los|las) /.test(name)) { wrong("needs a name in the plural, beginning with los or las"); continue; }
    if (members.length < 2 || members.length > 3 || members.some((m) => !folk[m - 1] || busy.has(m))) { wrong("needs two or three members who are in no other faction, by number"); continue; }
    const target = f.goal === "hold" || f.goal === "grow" ? oneOf(single, aim) : f.goal === "oust" ? (folk[n - 1] && !members.includes(n) ? folk[n - 1].name : null) : f.goal === "find" && !factions.some((x) => x.goal === "find") ? oneOf(lost, aim) : null;
    if (!target || used.has(target)) { wrong(`wants something that cannot be wanted: ${typeof f.goal === "string" ? f.goal : "?"} ${aim}`); continue; }
    if (!isLine(f.why) || !isLine(f.sign, 120)) { wrong("needs a why and a sign"); continue; }
    used.add(target); titles.add(name.toLowerCase()); members.forEach((m) => busy.add(m));
    factions.push({ name, goal: f.goal, target: f.goal === "find" ? `the ${bareOf(target)}` : target, members: members.map((m) => folk[m - 1].name), why: tidy(f.why), sign: tidy(f.sign), enemy: typeof f.enemy === "string" ? withArticle(named(tidy(f.enemy))) : null, grudge: isLine(f.grudge) ? tidy(f.grudge) : null });
  }
  if (busy.size > folk.length / 2) no("more than half of the people are in factions");
  // An enemy is another faction that is really there, with a reason; without one there is none.
  for (const f of factions) if (!f.enemy || f.enemy === f.name || !factions.some((x) => x.name === f.enemy) || !isLine(f.grudge)) { delete f.enemy; delete f.grudge; }
  return { factions, busy };
}

/** Asks, and asks once more if something is wrong with the answer. Gives the better of the two, or null if there was none. If there is only no room in the line, it was not really asked, and that is thrown on. */
export async function askTwice(ask, log, what, promptOf, read) {
  let best = null;
  for (const n of [1, 2]) {
    let one;
    try { const { answer, tokens, seconds } = await ask(promptOf(best?.faults ?? []), { tries: 1 }); one = read(answer); log({ what, n, at: new Date().toISOString(), tokens, seconds, faults: one.faults, answer }); } catch (error) { log({ what, n, at: new Date().toISOString(), error: String(error?.message) }); if (error?.status === 429 && !best) throw error; continue; }
    if (!best || one.faults.length < best.faults.length) best = one;
    if (!best.faults.length) break;
  }
  return best;
}

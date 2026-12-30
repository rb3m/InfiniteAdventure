// What belongs to one story and not to the game: what the player is called, what the quarrel is about, what an errand looks like,
// and how the things that happen are put into words. It is all in the world's own story file (see `data/alderweir.world.json`); the code knows only the gaps in it.

import { peopleOf } from "./peoples.mjs";
import { bondFaults } from "./bonds.mjs";
import { DEFAULT, storyWords } from "./words.mjs";
import { fightFaults } from "./fight.mjs";
import { placeFaults } from "./standing.mjs";

/** Fills the gaps in a line of an English story. A game fills those of its own through its `say`, in its own language. */
export const fill = storyWords(DEFAULT).fill;

/** What the player did, said to them. A language that cannot say "you" where it says somebody's name has lines of its own for it, under `yours`. */
export const yours = (g, name, words) => g.say.fill(g.story.yours?.[name] ?? g.story.deeds[name], { you: "You", ...words });

/** Each line the game asks for, and the gaps it can fill there. */
const MOVE = "x b f who sign neighbour to", NEEDS = {
  title: "", called: "", home: "", money: "", gather: "", style: "", "waking.found": "place", "waking.poorer": "what",
  "choice.heading": "", "choice.want": "wish", "choice.unknown": "", "choice.for": "", "choice.against": "", "choice.open": "", "choice.lacking": "", "choice.already": "", "choice.rule": "", "choice.didFor": "you f", "choice.didAgainst": "you f", "choice.note": "F wish",
  "choice.page.heading": "", "choice.page.for": "", "choice.page.against": "", "choice.page.open": "", "choice.page.unknown": "",
  "visits.survey": "f wish why", "visits.warning": "f", "visits.demand": "f target", "visits.help": "f target", "visits.press": "f", "visits.reckoning": "f",
  "errand.item": "to", "errand.word": "", "errand.ask": "to f", "errand.thanks": "to first", "errand.says.oust": "f to", "errand.says.enemy": "f grudge", "errand.says.ally": "f enemy you", "errand.says.other": "f wish you",
  "errand.brought": "to f", "errand.fact": "f", "errand.read": "says", "errand.unread": "", "errand.sent": "to", "errand.closed": "says",
  "deeds.forced": "you place", "deeds.struck": "you who", "deeds.beaten": "you who", "deeds.killed": "you who", "deeds.foughtOff": "you who f", "deeds.handed": "you thing who", "deeds.stole": "you thing piece place", "deeds.broke": "you piece place",
  "events.failedAtWork": "x f b", "events.failed": "x f b", "events.failedBy": "who", "events.failedHurt": "", "events.found": "x target room b", "events.foundMark": "room", "events.searched": "x room b", "events.searchedMark": "room",
  "events.brawl": "x y b f enemy loser", "events.brawlSetBack": "enemy", "events.brawlMark": "", "events.meeting": "x y b", "events.sold": "x side you what",
  ...Object.fromEntries(["step", "search", "failed", "brawl", "meeting", "sold"].map((k) => [`noises.${k}`, ""])),
};
/** Lines that would make no sense without a certain word in them. */
const MUST = { "errand.item": ["to"], "errand.ask": ["to"], "errand.brought": ["to", "f"], "choice.want": ["wish"], "visits.survey": ["wish"], "errand.read": ["says"], "errand.closed": ["says"], "events.brawl": ["x", "y"], "events.meeting": ["x", "y"], "events.sold": ["x", "what"] };
const WHEN = ["work", "evening", "dark", "light"];

/** What a story is missing or has wrong, in words its writer can act on. An empty list means it can be played. */
export function storyFaults(story, { recipe, life, data, holding, peoples } = {}) {
  const out = [], gaps = (line) => [...(typeof line === "string" ? line : "").matchAll(/\{(\w+)(?::\w+)?\}/g)].map((m) => m[1]);
  const check = (name, line, allowed) => {
    if (typeof line !== "string" || !line.trim()) return out.push(`${name} is missing`);
    for (const g of gaps(line)) if (!allowed.split(" ").includes(g)) out.push(`${name} has the gap {${g}}, which cannot be filled there; it may use ${allowed ? allowed.split(" ").map((x) => `{${x}}`).join(", ") : "none"}`);
    for (const g of MUST[name] ?? []) if (!gaps(line).includes(g)) out.push(`${name} must have {${g}} in it`);
  };
  // What a world leaves out altogether is not missed: something for the player to decide, or factions of any kind.
  const hasFactions = Boolean(data?.factions?.length), hasChoice = story?.choice !== undefined && story?.choice !== null, isNeeded = (name) => (hasChoice || !/^(choice\.|visits\.(survey|press)$)/.test(name)) && (hasFactions || !/^(visits|errand|events|noises|choice)\./.test(name)) && !(name === "money" && story?.money === undefined);
  for (const [name, allowed] of Object.entries(NEEDS).filter(([n]) => isNeeded(n))) check(name, name.split(".").reduce((o, k) => o?.[k], story), allowed);
  // Newer than some stories, so they may do without it.
  if (story?.choice?.page?.cost !== undefined) check("choice.page.cost", story.choice.page.cost, "enemy");
  if (story?.deeds?.picked !== undefined) check("deeds.picked", story.deeds.picked, "you piece place");
  for (const k of ["struck", "beaten", "killed", "handed"]) if (story?.yours?.[k] !== undefined) check(`yours.${k}`, story.yours[k], k === "handed" ? "thing who" : "who");
  // Robbers too: a story that names none has none.
  if (story?.robbery !== undefined) { check("robbery.ask", story.robbery?.ask, ""); check("robbery.foughtOff", story.robbery?.foughtOff, "you who"); try { if (!story.robbery?.who) throw new Error(); new RegExp(story.robbery.who); } catch { out.push("robbery.who cannot be read as words to look for"); } }
  for (const goal of ["hold", "oust", "grow"].filter((k) => data?.factions?.some((f) => f?.goal === k))) {
    const steps = story?.moves?.[goal];
    if (!Array.isArray(steps) || steps.length !== 5) { out.push(`moves.${goal} needs five steps`); continue; }
    steps.forEach((s, i) => { if (!s || typeof s !== "object") return out.push(`moves.${goal}[${i}] is missing`); for (const k of ["text", ...(s.alone ? ["alone"] : []), ...(s.mark ? ["mark"] : [])]) check(`moves.${goal}[${i}].${k}`, s[k], MOVE); if (s.about && !["who", "neighbour"].includes(s.about)) out.push(`moves.${goal}[${i}].about must be who or neighbour`); if (goal !== "oust" && gaps(s.text).includes("who") && !s.alone) out.push(`moves.${goal}[${i}] speaks of {who}, who may not exist, so it needs an "alone" line too`); });
  }
  if (hasChoice && !Array.isArray(story.choice?.needs)) out.push("choice.needs must be a list, empty if the player needs nothing");
  for (const [i, s] of (Array.isArray(story?.sounds) ? story.sounds : (out.push("sounds must be a list"), [])).entries()) if (typeof s?.text !== "string" || !s.text || !(s.near || s.ground) || (s.near && !(s.within > 0)) || (s.when && !WHEN.includes(s.when))) out.push(`sounds[${i}] needs a text, a near with a within or a ground, and a when out of ${WHEN.join(", ")} if any`);
  if (!Array.isArray(story?.refuges)) out.push("refuges must be a list of building kinds"); if (!Array.isArray(story?.outOfTheWay)) out.push("outOfTheWay must be a list of kinds of ground");
  out.push(...fightFaults(story ?? {}), ...placeFaults(data), ...bondFaults(data?.bonds, data?.people ?? []));
  if (peoples?.list && Array.isArray(peoples.list)) {
    for (const p of data?.people ?? []) if (p.people !== undefined && !peopleOf(peoples, p.people)) out.push(`${p.name} belongs to a people that is not in this world`);
  } else if (data?.people?.some((p) => p.people !== undefined)) out.push("people are named for this world, but it has no peoples");
  if (!recipe || out.length) return out;
  const { factions = [], people = [] } = data ?? {};
  // Then against the rest of the world: whatever it names must be there.
  const kinds = new Set(Object.values(recipe.kinds).flatMap((k) => k.buildings.map((b) => b.kind))), has = (what, kind) => { if (!kinds.has(kind)) out.push(`${what} names ${kind}, and there is no such building`); };
  has("gather", story.gather); for (const r of story.refuges) has("refuges", r);
  for (const s of story.sounds) { if (s.near && s.near !== "water") has("sounds", s.near); if (s.ground && !recipe.kinds[s.ground]) out.push(`sounds names the ground ${s.ground}, and there is none`); }
  for (const g of story.outOfTheWay) if (!recipe.kinds[g]) out.push(`outOfTheWay names the ground ${g}, and there is none`);
  const lost = factions.find((f) => f?.goal === "find")?.target;
  if (typeof lost === "string" && [...Object.values(story.folk?.arms ?? {}), story.folk?.sent, ...Object.values(holding?.stores ?? {}).flat(), ...(holding?.arms?.things ?? [])].some((a) => typeof a === "string" && a.replace(/^(the|an?) /, "") === lost.replace(/^(the|an?) /, ""))) out.push(`${lost} is also a weapon or lies in the furniture, and there is only one of it`);
  if (life.player.people !== undefined && !peopleOf(peoples, life.player.people)) out.push("the player belongs to a people that is not in this world");
  for (const n of story.choice?.needs ?? []) if (!life.player.carries.some((c) => c.includes(n))) out.push(`the choice needs a ${n}, which the player does not start with`);
  // Any number of factions, none among them, but only one thing in the world is lost.
  if (factions.filter((f) => f?.goal === "find").length > 1) out.push("only one faction may look for a lost thing");
  if (factions.some((f) => f?.goal === "find") && !(recipe.hidden ?? []).some((h) => h.where !== "outdoors")) out.push("a lost thing needs somewhere indoors where things are hidden");
  const names = factions.map((f) => f?.name), known = new Set(people.map((p) => p.name));
  for (const f of factions) {
    if (!f || typeof f !== "object") { out.push("a faction must have a name, a goal, members and a target"); continue; }
    for (const k of ["name", "goal", "target", "why", "sign", ...(hasChoice ? ["survey"] : []), ...(f.enemy ? ["grudge"] : [])]) if (typeof f[k] !== "string" || !f[k]) out.push(`${f.name ?? "a faction"} has no ${k}, or not in words`);
    if (!["hold", "grow", "oust", "find"].includes(f.goal)) out.push(`${f.name} must want to hold, grow, oust or find`);
    if (!Array.isArray(f.members) || !f.members.length || !f.members.every((n) => known.has(n))) out.push(`${f.name} needs members who are among the people`);
    if (f.enemy && (f.enemy === f.name || !names.includes(f.enemy))) out.push(`${f.name} has an enemy that is not another faction`);
    if (["hold", "grow"].includes(f.goal) && !kinds.has(f.target)) out.push(`${f.name} wants the ${f.target}, and there is no such building`);
    if (f.goal === "oust" && !known.has(f.target)) out.push(`${f.name} wants ${f.target} gone, and there is nobody of that name`);
  }
  return out;
}

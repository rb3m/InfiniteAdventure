// Making and mending. The world lists what can be made, of what, where and by which trade; code takes the materials and the
// time, and throws for how well it turns out. Nothing is ever ruined: the worst that can come of it is a poor thing.
// Whatever is not on the list can be tried in words, and then the game master only says whether it could work.
import { gradeOf, isMakeshift, madeAs, makeshift, nameIn, plainly, qualityOf, withArticle } from "../eye/bag.js";
import { bodily, hasRoomFor, NEED, passes, STATS, throwDice } from "./fight.mjs";
import { ownersOf } from "./holding.mjs";
import { hourOf, presentAt } from "./people.mjs";
import { ADDS, hasTools } from "./skills.mjs";
import { isHealing } from "./remedies.mjs";
import { coinsIn, gain, isAtWork, isKept, pence, worth } from "./trade.mjs";
import { message } from "./words.mjs";
import { can } from "./peoples.mjs";
import { feelFor } from "./regard.mjs";

/** How far beyond a sound piece of work a fine one is. Only somebody with the skill for it can do one. */
const FINE = 8;
const FROM = 7, UNTIL = 20, FEE = 0.5, FRIEND = 1, TRUSTED = 2, ODD_JOB = 20, MOST_PARTS = 4;
const ODD_NAME = /^\p{L}[\p{L}' -]{2,47}$/u;

const drop = (list, x) => { const i = list.indexOf(x); if (i >= 0) list.splice(i, 1); };
const anyOf = (x) => (Array.isArray(x) ? x : [x]), count = (list, x) => list.filter((y) => y === x).length;

// --- What there is to work with ---

/** What is never used up: what the story needs, and keys, of which there is one each. */
const isSpared = (g, k) => isKept(g, k) || /^the key of /i.test(k);
const without = (list, gone) => { const left = [...list]; for (const x of gone) drop(left, x); return left; };
/**
 * Finds something carried for each material and each tool, the poorest first, and none of it twice. Where one of several things
 * will do, it is not the very one that something else on the list needs. What is being bettered is never its own material.
 */
function materials(g, w, canSkip = false) {
  const wanted = [...(w.r.from ?? []).map((one) => ({ one, isUsedUp: true })), ...(w.r.tools ?? []).map((one) => ({ one, isUsedUp: false }))].map((x) => ({ ...x, names: anyOf(x.one).map((k) => nameIn(g.things, k)) }));
  const carried = without(g.S.carried, w.isBetter ? [w.kind] : []).sort((a, b) => qualityOf(a) - qualityOf(b));
  const fits = ({ names, isUsedUp }, list) => [...new Set(list)].filter((k) => names.includes(nameIn(g.things, k)) && !(isUsedUp && (isMakeshift(k) || isSpared(g, k))));
  const share = (rest, list) => { if (!rest.length) return []; for (const k of fits(rest[0], list)) { const more = share(rest.slice(1), without(list, [k])); if (more) return [k, ...more]; } return null; };
  const all = share(wanted, carried), out = { uses: [], lacking: [], tools: [] };
  if (all) return { ...out, uses: all.filter((_, i) => wanted[i].isUsedUp) };
  if (canSkip && !w.isBetter && w.r.from?.length > 1) {
    for (const [i, x] of wanted.entries()) {
      if (!x.isUsedUp) break;
      const rest = wanted.filter((_, j) => i !== j), used = share(rest, carried);
      if (used) return { ...out, uses: used.filter((_, j) => rest[j].isUsedUp), missing: anyOf(x.one)[0] };
    }
  }
  let left = carried;
  for (const x of wanted) { const [k] = fits(x, left); if (k) { left = without(left, [k]); if (x.isUsedUp) out.uses.push(k); } else out[x.isUsedUp ? "lacking" : "tools"].push(anyOf(x.one)[0]); }
  return out;
}
/** The places to work at that are in this room. */
const placesHere = (g) => { const kinds = g.S.node.room ? g.holding.inRoom(g.S.node.room).map((p) => p.kind) : []; return Object.entries(g.making.places).filter(([, words]) => kinds.some((k) => new RegExp(words, "i").test(k))).map(([name]) => name); };
const skillFor = (g, r) => g.S.skills.find((s) => (s.name === r.skill || (r.isHealing && isHealing(s))) && hasTools(g, s)) ?? null;

/** Everything on the world's list, with one line for each thing carried that could be bettered. `id` is the same from one look to the next. */
function works(g) {
  return g.making.recipes.flatMap((r, i) => {
    if (r.gives) return [{ id: `${i}`, r, kind: r.gives, n: r.n ?? 1 }];
    const names = r.improves.map((k) => nameIn(g.things, k));
    return [...new Set(g.S.carried)].filter((k) => !isMakeshift(k) && qualityOf(k) < 1 && names.includes(nameIn(g.things, k)) && !isKept(g, k)).map((k) => ({ id: `${i}:${k}`, r, kind: k, n: 1, isBetter: true }));
  });
}
/** Somebody is fighting the player, or stands before them to say that they mean to. */
export const isBeset = (g) => { const { foe, coming } = g.S; return Boolean(foe) || (coming?.stage === 1 && ["reckoning", "robbery", "holdup", "beast", "vengeance"].includes(coming.ask.kind) && presentAt(g, g.S.node).includes(coming.who)); };
/** Whoever the place belongs to may be there, and mind. */
const minder = (g, r) => (r.at && g.S.node.room ? ownersOf(g, g.ground.building(g.S.node.room)).find((n) => presentAt(g, g.S.node).includes(n) && g.S.people[n].hurt < 2 && feelFor(g, n) < 0) ?? null : null);

/** What the player could make where they stand: { work, lacking, tools, not }, where `not` is why it cannot be done now. */
export function worksHere(g) {
  if (!g.making) return [];
  const here = placesHere(g);
  return works(g).filter(({ r }) => !r.at || here.includes(r.at)).map((w) => {
    const m = materials(g, w, can(g, "makes-do")), not = isBeset(g) ? "foe" : (w.r.isTrade || w.r.needsHealer) && !skillFor(g, w.r) ? "trade" : minder(g, w.r) ? "minder" : m.lacking.length || m.tools.length ? "lacking" : null;
    return { ...w, ...m, not };
  });
}

/** What somebody here would make for the player, out of the player's own materials and with their own tools. */
export function ordersFrom(g, name) {
  const { S } = g, feel = feelFor(g, name), hour = hourOf(S.min), craft = g.skills?.taught?.[g.person(name).role]?.name;
  if (!g.making || !g.trade || !craft || isBeset(g) || S.coming?.who === name || feel < 0 || hour < FROM || hour >= UNTIL || !isAtWork(g, name)) return [];
  return works(g).filter((w) => w.r.skill === craft).map((w) => {
    const { uses, lacking } = materials(g, { ...w, r: { ...w.r, tools: [] } }), price = Math.max(1, Math.round(worth(g, plainly(w.kind)) * w.n * FEE * (feel >= FRIEND ? 0.5 : 1)));
    return { ...w, uses, lacking, tools: [], price, not: lacking.length ? "lacking" : null };
  });
}

// --- The work itself ---

/** How well it turns out: -1 poorly, 0 soundly, 1 finely. */
function turnsOut(g, dice, { stat, hard, skill }) {
  const roll = dice[skill?.stat ?? stat], bonus = bodily(g, skill?.stat ?? stat) + (skill ? ADDS * skill.level : 0);
  return skill && passes(roll, bonus, NEED[hard] + FINE) ? 1 : passes(roll, bonus, NEED[hard]) ? 0 : -1;
}
/** Takes away what is used up. A gift that is used is no longer in the way of selling another like it. */
function useUp(g, kinds) { const { S } = g; for (const k of kinds) { drop(S.carried, k); if (count(S.given, k) > count(S.carried, k)) drop(S.given, k); } }
/** What has been made comes into the player's hands, or lies at their feet. */
function bringForth(g, kind, n) {
  const { S } = g, own = nameIn(g.things, kind);
  for (let i = 0; i < n; i++) if (hasRoomFor(g, kind)) gain(g, kind); else (S.loose[S.key] ??= []).push(kind);
  if (!S.made.includes(own)) S.made.push(own);
  return n > 1 ? g.say("make.several", { thing: g.named(kind), n }) : g.named(kind);
}
/** Does one piece of work that nothing stands in the way of, and gives what there is to tell. */
function finishWork(g, w, quality) {
  const { S } = g, isReady = S.held === w.kind;
  useUp(g, w.uses);
  if (w.missing) return g.say(quality < 0 ? "make.poor" : "make.makeshift", { thing: bringForth(g, makeshift(w.kind), w.n) });
  if (!w.isBetter) return g.say(["make.poor", "make.sound", "make.fine"][quality + 1], { thing: bringForth(g, madeAs(w.kind, quality), w.n) });
  if (quality < 0) return g.say("make.no-better", { thing: g.named(w.kind) });
  useUp(g, [w.kind]);
  const better = madeAs(w.kind, qualityOf(w.kind) + 1), told = g.say("make.better", { thing: bringForth(g, better, 1) });
  if (isReady) S.held = better;
  return told;
}

/** The player sets to work. Gives a reason why not, or null. `dice` are the turn's own. */
export function make(g, id, dice = throwDice(g).dice) {
  const w = worksHere(g).find((x) => x.id === id);
  if (!w) return "that cannot be made here";
  if (w.not) return WHY_NOT[w.not];
  const skill = skillFor(g, w.r);
  g.receipts.push(finishWork(g, w, turnsOut(g, dice, { ...w.r, skill })));
  g.arrive(g.S.node, w.r.minutes);
  return null;
}
export const skillUsed = (g, id) => { const w = works(g).find((x) => x.id === id); return w ? skillFor(g, w.r)?.name ?? null : null; };

/** Somebody makes it for the player while they wait. It is always sound, and better than that for somebody they trust. */
export function order(g, name, id, limit = Infinity) {
  const { S } = g, w = ordersFrom(g, name).find((x) => x.id === id);
  if (!w) return "they do not make that";
  if (w.not) return WHY_NOT[w.not];
  if (w.price > limit) return "the player has not agreed to pay so much";
  if (S.coins < w.price) return "the player has not the money for it";
  S.coins -= w.price; S.purses[name] = (S.purses[name] ?? 0) + w.price;
  S.dealings.push({ who: name, min: S.min, text: w.isBetter ? `they worked on ${w.kind} for the player, for ${pence(g, w.price)}` : `they made ${plainly(w.kind)} for the player, out of the player's own materials, for ${pence(g, w.price)}` });
  g.receipts.push(g.say("make.paid", { sum: pence(g, w.price) }), finishWork(g, w, feelFor(g, name) >= TRUSTED ? 1 : 0));
  S.people[name].post = { node: { ...S.node }, until: S.min + w.r.minutes + 5 };
  g.arrive(S.node, w.r.minutes);
  return null;
}

/**
 * Something that is on nobody's list, put together out of what the player carries. The game master says that it could work;
 * code sees to it that it is not a way round prices, locks or weapons. Gives a reason why not, or null.
 */
export function improvise(g, { what, called, from, stat }, skill, dice) {
  const { S } = g, kind = plainly((typeof what === "string" ? what : "").trim().toLowerCase()), name = plainName(kind);
  if (isBeset(g)) return WHY_NOT.foe;
  if (!ODD_NAME.test(name)) return "craft needs what is made, in a few plain words";
  const unnamed = isUnnamed(g, name, called);
  if (unnamed) return unnamed;
  if (!STATS.includes(stat)) return `craft needs a stat, one of ${STATS.join(", ")}`;
  if (!from.length || from.length > MOST_PARTS || from.some((k) => count(from, k) > count(S.carried, k))) return `craft needs the ids of the one to ${MOST_PARTS} carried things that are used up`;
  if (from.some(isMakeshift)) return "makeshift things cannot be used as materials";
  if (from.some((k) => isSpared(g, k))) return "the player cannot do without one of those";
  if (g.things.things?.[nameIn(g.things, name)] || coinsIn(g, name) || isKept(g, kind) || (g.thingName && name.includes(plainName(g.thingName))) || /\b(key|letter|coins?|money|purse)\b/.test(name) || opensLocks(g.skills, name)) return `${name} cannot be made that way`;
  if (gradeOf(g.things, name) > Math.max(...from.map((k) => gradeOf(g.things, k)))) return "it would be a better weapon than what it is made of";
  const quality = turnsOut(g, dice, { stat, hard: "normal", skill });
  callIt(g, name, called); useUp(g, from);
  const told = bringForth(g, madeAs(/^(some|the|an?) /.test(kind) ? kind : withArticle(name), quality), 1);
  g.receipts.push(g.say(["make.poor", "make.sound", "make.fine"][quality + 1], { thing: told }));
  g.arrive(S.node, ODD_JOB);
  return null;
}
/** A name for something nobody has named yet, in the language of the story. Things go by English names in every world, so elsewhere the game master has to give both. */
const CALLED = /^(un|una|unos|unas) \p{L}[\p{L}\p{M}\d' ,-]{1,60}$/u, tidied = (x) => (typeof x === "string" ? x.trim().replace(/\s+/g, " ").replace(/\.$/, "") : ""), lower = (x) => x.charAt(0).toLowerCase() + x.slice(1);
const isTaken = (g, called) => [...Object.values(g.language?.names ?? {}), ...Object.values(g.S.names)].includes(called);
export const isUnnamed = (g, what, called) => (g.reads.needsNames && g.named(what) === what && !CALLED.test(lower(tidied(called))) ? `"called" must say what ${what} is called in the language of the story, with "un" or "una"` : g.reads.needsNames && g.named(what) === what && isTaken(g, lower(tidied(called))) ? `something else is called ${called} already` : null);
export function callIt(g, what, called) {
  if (!g.reads.needsNames || g.named(what) !== what) return;
  g.S.names = { ...g.S.names, [plainName(plainly(what))]: lower(tidied(called)) };
}

/** Whether a thing is what somebody picks locks with. */
const opensLocks = (skills, kind) => [...(skills?.own ?? []), ...Object.values(skills?.taught ?? {}), ...(skills?.secret ?? [])].some((s) => s?.opensLocks && s.tools && [kind, plainName(kind), withArticle(plainName(kind))].some((k) => new RegExp(`\\b(?:${s.tools})\\b`, "i").test(k)));
const plainName = (kind) => kind.toLowerCase().replace(/^(an?|the|some) /, "");

/** As the game master is told it. The page has the same reasons under `make.not-<name>`. */
const WHY_NOT = { foe: "nobody works with somebody at their throat", trade: "it takes a trade the player has not learned", minder: "whoever the place belongs to will not let the player work there", lacking: "the player has not all that it takes" };

// --- What the game master is told ---

/** Only what could be done now, and what the player speaks of: the rest would be a long list of nothing. */
export function makingLines(g, s) {
  const say = (kind) => kind.replace(/^(an?|the|some) /, ""), isNamed = (w) => new RegExp(`\\b${g.reads.headOf(g.reads.needsNames ? g.say.form("bare", g.named(plainly(w.kind))) : say(plainly(w.kind)))}`, "i").test(g.reads.fold(s.words ?? ""));
  const what = (w) => (w.isBetter ? `bettering ${w.kind}` : `${w.n > 1 ? `${w.n} times ` : ""}${w.kind}`), of = (w) => (w.uses.length ? `, using up ${w.uses.join(" and ")}` : ""), lacks = (w) => [...w.lacking, ...w.tools].join(" and ");
  const mine = worksHere(g).flatMap((w) => (!w.not ? [`${s.put("h", { cls: "work", work: w.id })}: ${what(w)}${of(w)}${w.missing ? `; can make do without ${w.missing}, the result will be makeshift` : ""}; ${w.r.minutes} minutes`] : isNamed(w) ? [`${what(w)} cannot be made now: ${w.not === "lacking" ? `the player lacks ${lacks(w)}` : WHY_NOT[w.not]}`] : []));
  // A price is settled once it is written here, and only then.
  const theirs = s.people.flatMap((id) => ordersFrom(g, s.ids[id].name).filter((w) => !w.not || isNamed(w)).map((w) => { s.sums?.add(w.price); return w; }).flatMap((w) => (!w.not ? [`${s.put("h", { cls: "work", work: w.id, by: s.ids[id].name, price: w.price })}: ${id} would do it for the player: ${what(w)}${of(w)}, for ${pence(g, w.price)}; ${w.r.minutes} minutes, while they wait`] : [`${id} would make ${what(w)} for ${pence(g, w.price)}, if the player brought ${lacks(w)}`])));
  return [...mine, ...theirs];
}

// --- What the page shows ---

const shownWork = (g, w) => ({ id: w.id, kind: w.kind, n: w.n, isBetter: Boolean(w.isBetter), uses: w.uses, lacking: [...w.lacking, ...w.tools], minutes: w.r.minutes, ...(w.missing ? { missing: w.missing } : {}), why: w.not && w.not !== "lacking" ? message(w.not === "trade" && !w.r.skill ? "make.not-healer" : `make.not-${w.not}`, { skill: w.r.skill ?? "" }) : null });
/** What can be made here, the ready things first, and what other places there are to work at. */
export function makingView(g) {
  if (!g.making) return null;
  const here = placesHere(g), list = worksHere(g).map((w) => ({ ...shownWork(g, w), skill: w.r.skill && skillFor(g, w.r) ? w.r.skill : null }));
  const spots = g.S.node.room ? g.holding.inRoom(g.S.node.room).filter((p) => here.some((name) => new RegExp(g.making.places[name], "i").test(p.kind))).map((p) => p.id) : [];
  return { list: list.sort((a, b) => rank(a) - rank(b)), spots, elsewhere: Object.keys(g.making.places).filter((p) => !here.includes(p)) };
}
const rank = (w) => (w.why ? 2 : w.lacking.length ? 1 : 0);
export const ordersView = (g, name) => ordersFrom(g, name).map((w) => ({ ...shownWork(g, w), price: w.price }));

// --- A world's own list ---

/** What is wrong with what a world says can be made, in words its writer can act on. A world may do without. */
export function makingFaults(making, { things, skills, trade, data, story } = {}, hasShape = () => true) {
  if (making === undefined) return [];
  const isList = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x), out = [], { places, recipes } = making ?? {};
  if (!isList(places) || !Array.isArray(recipes)) return ["the making file needs places and recipes"];
  for (const [name, words] of Object.entries(places)) try { if (typeof words !== "string" || !words) throw new Error(); new RegExp(words); } catch { out.push(`the words for ${name} cannot be read as words to look for`); }
  const taught = [...Object.values(skills?.taught ?? {}), ...(skills?.secret ?? []), ...(skills?.own ?? [])].map((s) => s?.name), lost = data?.factions?.find((f) => f?.goal === "find")?.target;
  const isText = (x) => typeof x === "string" && Boolean(x.trim()), isMoney = (kind) => kind === story?.money || Boolean(trade?.coin?.things?.[nameIn(things, kind)]), isStorys = (kind) => kind === lost || isMoney(kind) || /\b(keys?|letters?)\b/i.test(`${kind} ${nameIn(things, kind)}`) || Boolean(story?.choice?.needs?.some?.((n) => kind.includes(n)));
  recipes.forEach((r, i) => {
    if (!isList(r) || isText(r.gives) === (Array.isArray(r.improves) && r.improves.length > 0 && r.improves.every(isText))) { out.push(`recipe ${i + 1} needs either what it gives or what it improves`); return; }
    const name = r.gives ?? `improving ${r.improves[0]}`, all = [...(r.gives ? [r.gives] : r.improves), ...(Array.isArray(r.from) ? r.from.flat() : []), ...(Array.isArray(r.tools) ? r.tools.flat() : [])];
    for (const k of ["from", "tools"]) if (r[k] !== undefined && !(Array.isArray(r[k]) && r[k].every((x) => anyOf(x).length && anyOf(x).every((y) => typeof y === "string" && y)))) { out.push(`${k} of ${name} must be a list of names of things`); return; }
    if (all.some((k) => typeof k === "string" && qualityOf(k)) || (r.gives && !/^(an?|some) /.test(r.gives))) out.push(`${name} must go by plain names, with a, an or some, and say nothing of how well things are made`);
    if (r.gives && !r.from?.length) out.push(`${name} has to be made from something`);
    for (const kind of new Set(all)) { if (typeof kind !== "string" || !hasShape(kind)) out.push(`${kind} has no shape or description`); else if (isStorys(kind)) out.push(`${kind} cannot be part of ${name}`); }
    if (r.gives && opensLocks(skills, r.gives)) out.push(`${name} opens locks, and has to be come by some other way`);
    if (r.n !== undefined && !(Number.isInteger(r.n) && r.n > 0)) out.push(`${name} needs a whole number of pieces`);
    if (r.at !== undefined && !(isText(r.at) && Object.hasOwn(places, r.at))) out.push(`${name} is made at ${isText(r.at) ? r.at : "something odd"}, and there is no such place`);
    if (!isText(r.hard) || !Object.hasOwn(NEED, r.hard)) out.push(`${name} must be one of ${Object.keys(NEED).join(", ")}`);
    if (!(Number.isInteger(r.minutes) && r.minutes > 0 && r.minutes <= 600)) out.push(`${name} needs a time in minutes, 600 at most`);
    if (r.skill !== undefined && !taught.includes(r.skill)) out.push(`nobody can learn ${isText(r.skill) ? r.skill : "that"}, which ${name} takes`);
    if (r.isTrade ? !r.skill : !STATS.includes(r.stat)) out.push(r.isTrade ? `${name} needs the skill of its trade` : `${name} must lean on one of ${STATS.join(", ")}`);
    // Nothing may be made only to be turned back into what it came from.
    if (r.gives && (r.from ?? []).flat().some((k) => nameIn(things, k) === nameIn(things, r.gives))) out.push(`${name} cannot be made from itself`);
  });
  return out;
}

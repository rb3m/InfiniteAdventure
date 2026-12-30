// What the player is good at beyond their four stats, who could teach them more, and locks. There is no list of skills in the
// code: a skill is a name, what it covers and the stat it leans on, from the world's data, the player or the game master.
// Code throws the dice and counts the lessons; the game master only judges whether a skill fits what is being tried.
import { random } from "../../walkable-tests/world/src/geometry.js";
import { bodily, hasRoomFor, NEED, passes, STATS, statWords } from "./fight.mjs";
import { isAlong } from "./party.mjs";
import { DAY, hourOf, presentAt } from "./people.mjs";
import { gain, isAtWork, pence } from "./trade.mjs";
import { message } from "./words.mjs";
import { feelFor } from "./regard.mjs";

export const LEVELS = ["", "beginner", "able", "master"], OWN = 3, LESSONS = 3, LESSON = 120;
/** What each level adds to a throw, and on how many different days a skill must have been used to reach it. */
export const ADDS = 2;
const PRACTICE = [0, 0, 5, 15];
const FEE = 10, FROM = 7, UNTIL = 20, FRIEND = 1, TRUSTED = 2, WHO_KNOW = 3, STIFF = 0.35;
const NAME = /^\p{L}[\p{L}' -]{2,31}$/u, LONGEST = 120;
const today = (g) => Math.floor(g.S.min / DAY), plain = (name) => name.trim().toLowerCase();

/** What a save from before there were skills does not have. */
export function newSkills(S) { S.skills ??= []; S.hasOwn ??= false; S.lessons ??= {}; S.picked ??= {}; S.knacks ??= {}; S.known.adepts ??= []; }

// --- What there is to know ---

const secrets = (g) => g.skills?.secret ?? [];
/** Everybody's own trade, as the world has it. */
export const tradeOf = (g, name) => g.skills?.taught?.[g.person(name).role] ?? null;
const listed = (g) => [...Object.values(g.skills?.taught ?? {}), ...secrets(g)];
/** What is wrong with a skill somebody has made up, or null. What this world teaches has to be learned, and nothing made up opens a lock. */
function madeUpFault(g, s) {
  if (typeof s?.name !== "string" || !NAME.test(s.name.trim())) return message("no.skill-name");
  if (typeof s.what !== "string" || !s.what.trim() || s.what.length > LONGEST) return message("no.skill-what", { skill: s.name.trim() });
  if (!STATS.includes(s.stat)) return message("no.skill-stat", { skill: s.name.trim() });
  const isLike = (x) => plain(x.name) === plain(s.name) || (x.words && new RegExp(`\\b(?:${x.words})`, "i").test(g.reads.fold(`${s.name} ${s.what}`)));
  return listed(g).some(isLike) ? message("no.skill-taught", { skill: s.name.trim() }) : null;
}

/** Who has a secret skill. It follows from the seed, so nobody has to write it down, and only the game master is told. */
const adeptOf = (g, skill) => { const fit = g.first.people.filter((p) => !skill.by || new RegExp(`\\b(?:${skill.by})\\b`, "i").test(p.role)); return random(g.S.seed, "adept", skill.name).pick(fit.length ? fit : g.first.people)?.name ?? null; };
/** Whether the world would lose a skill with them. Only code asks, and tells nobody. */
export const isOnlyAdept = (g, name) => secrets(g).some((x) => adeptOf(g, x) === name);
/** A few others have an idea who it is. */
const gossips = (g, skill) => { const who = adeptOf(g, skill); return random(g.S.seed, "gossip", skill.name).shuffle(g.first.people.map((p) => p.name).filter((n) => n !== who)).slice(0, WHO_KNOW); };

/** The game master has thought of a pastime for somebody. It is theirs for good, if it holds. Gives a reason why not, or null. */
export function addKnack(g, name, { name: called, stat, what } = {}) {
  const one = { name: plain(String(called ?? "")), stat, what: String(what ?? "").trim() }, wrong = madeUpFault(g, one);
  if (wrong) return String(wrong);
  if (g.S.knacks[name]) return "one pastime is enough for anybody";
  if (Object.values(g.S.knacks).some((k) => k.name === one.name)) return "somebody else has that already";
  g.S.knacks[name] = one;
  return null;
}

// --- The player's own ---

/** The player says what they were good at before the story began: once, and in their own words. Gives a fault, or the list. */
export function ownSkills(g, list) {
  if (!Array.isArray(list) || !list.length || list.length > OWN) return { fault: message("no.skills-count", { most: OWN }) };
  const own = g.skills.own ?? [], fault = list.map((s) => (own.some((o) => plain(o.name) === plain(String(s?.name ?? ""))) && STATS.includes(s.stat) && typeof s.what === "string" && s.what.trim() && s.what.length <= LONGEST ? null : madeUpFault(g, s))).find(Boolean);
  if (fault) return { fault };
  if (new Set(list.map((s) => plain(s.name))).size < list.length) return { fault: message("no.skills-twice") };
  return { skills: list.map((s) => ({ ...pickOf(own.find((o) => plain(o.name) === plain(s.name))), name: plain(s.name), stat: s.stat, what: s.what.trim(), level: 2, uses: 0, usedOn: null })) };
}
/** The parts of a listed skill that go with it into the player's hands. */
const pickOf = ({ tools, opensLocks } = {}) => ({ ...(tools ? { tools } : {}), ...(opensLocks ? { opensLocks } : {}) });
export const has = (g, name) => g.S.skills.some((s) => plain(s.name) === plain(name));
export const hasTools = (g, s) => !s.tools || g.S.carried.some((k) => new RegExp(`\\b(?:${s.tools})\\b`, "i").test(k));
/** This turn's throw with a skill. */
export const throwWith = (g, dice, s) => Object.fromEntries(Object.entries(NEED).map(([tier, need]) => [tier, passes(dice[s.stat], bodily(g, s.stat) + ADDS * s.level, need)]));

/** The same for somebody else, who does it for the player: an even hand with a stat, and so many levels of the skill. */
export const throwWithLevel = (dice, stat, level) => Object.fromEntries(Object.entries(NEED).map(([tier, need]) => [tier, passes(dice[stat], 5 + ADDS * level, need)]));

/** Using a skill makes one better at it, once a day whatever comes of it. */
export function practise(g, name) {
  const s = g.S.skills.find((x) => x.name === name);
  if (!s || s.usedOn === today(g)) return;
  s.usedOn = today(g); s.uses++;
  if (s.level < 3 && s.uses >= PRACTICE[s.level + 1]) { s.level++; const told = g.say(s.level === 3 ? "skill.master" : "skill.able", { skill: s.name }); g.note("done", told); g.receipts.push(`${told}.`); }
}

// --- Learning ---

/** What somebody could teach the player that they do not know: their trade, a pastime, and a secret once the player knows of it. */
function teaches(g, name) {
  // Nobody met on the way stays long enough to teach.
  if (g.S.people[name].roams) return [];
  const secret = secrets(g).filter((x) => g.S.known.adepts.includes(x.name) && adeptOf(g, x) === name).map((x) => ({ ...x, isHushed: true }));
  return [...[tradeOf(g, name)].filter(Boolean).map((x) => ({ ...x, isTrade: true })), ...[g.S.knacks[name]].filter(Boolean), ...secret].filter((x) => !has(g, x.name));
}
/** Why there is no lesson now, as the game master is told it. The page has the same reasons under `lesson.<name>`. */
const WHY_NOT = { cold: () => "does not care to teach the player", distrust: () => "will not teach that to somebody they hardly trust", others: () => "will not speak of that before others", enough: () => "has taught them enough for one day", hour: () => "will not start a lesson at this hour", place: (kind) => `can only teach it at the ${kind}`, friend: () => "would only teach a friend" };
/** The lessons somebody here could give, on what terms, and why not now if so. A friend asks half, and somebody who trusts the player nothing. */
export function lessonsFrom(g, name) {
  const { S } = g, one = S.people[name], feel = feelFor(g, name), hour = hourOf(S.min);
  if (!g.skills || one.hurt >= 2 || S.foe || S.coming?.who === name) return [];
  return teaches(g, name).map((x) => {
    const own = S.lessons[x.name]?.who === name ? S.lessons[x.name] : null, isFree = feel >= TRUSTED || Boolean(own?.isFavour);
    const not = feel < 0 ? "cold" : x.isHushed && feel < TRUSTED ? "distrust" : x.isHushed && presentAt(g, S.node).length > 1 ? "others" : own?.day === today(g) ? "enough" : hour < FROM || hour >= UNTIL ? "hour" : x.isTrade && !isAtWork(g, name) && !isAlong(S, name) ? "place" : !g.trade && !isFree && feel < FRIEND ? "friend" : null, why = not && WHY_NOT[not](g.ground.building(one.work).kind);
    return { skill: x, n: (own?.n ?? 0) + 1, price: isFree || !g.trade ? 0 : Math.max(1, Math.round((x.fee ?? g.skills.fee ?? FEE) * (feel >= FRIEND ? 0.5 : 1))), why, not, place: g.ground.building(one.work).kind, canOwe: !isFree && !x.isHushed && Boolean(g.trade) };
  });
}

/** One lesson: two hours, paid for, owed for, or free. Gives a reason why not, or null. */
export function teach(g, name, skill, { isFavour = false, limit = Infinity } = {}) {
  const { S } = g, one = lessonsFrom(g, name).find((x) => x.skill.name === skill), x = one?.skill;
  if (!one) return "they do not teach that";
  if (one.why) return `${name} ${one.why}`;
  const price = isFavour && one.canOwe ? 0 : one.price;
  if (price > limit) return "the player has not agreed to pay so much";
  if (S.coins < price) return "the player has not the money for it";
  S.coins -= price; if (price) S.purses[name] = (S.purses[name] ?? 0) + price;
  const isOwed = Boolean(S.lessons[skill]?.who === name && S.lessons[skill].isFavour) || (isFavour && one.canOwe);
  S.lessons[skill] = { who: name, n: one.n, day: today(g), ...(isOwed ? { isFavour: true } : {}) };
  S.dealings.push({ who: name, min: S.min, text: `they gave the player a lesson in ${skill}, number ${one.n} of ${LESSONS}${price ? `, for ${pence(g, price)}` : isOwed ? ", for a favour promised" : ", for nothing"}` });
  if (!isAlong(S, name)) S.people[name].post = { node: { ...S.node }, until: S.min + LESSON + 5 };
  g.receipts.push([...(price ? [g.say("lesson.paid", { sum: pence(g, price) })] : []), g.say("lesson.done", { skill, n: one.n, of: LESSONS })].join(" "));
  if (one.n >= LESSONS) {
    delete S.lessons[skill];
    S.skills.push({ name: x.name, stat: x.stat, what: x.what, ...pickOf(x), level: 1, uses: 0, usedOn: null });
    const told = g.say("lesson.taught", { who: S.known.people.includes(name) ? name : g.say("somebody"), skill }); g.note("done", told);
    g.receipts.push(g.say("lesson.beginner", { skill }));
    // Nobody can use what they have learned without the tools for it, so the first set comes with the last lesson.
    if (x.gives) { S.given.push(x.gives); if (hasRoomFor(g, x.gives)) gain(g, x.gives); else (S.loose[S.key] ??= []).push(x.gives); g.receipts.push(g.say("lesson.gift", { thing: g.named(x.gives) })); }
  }
  g.arrive(S.node, LESSON);
  return null;
}

// --- Locks ---

const lockSkill = (g) => g.S.skills.find((s) => s.opensLocks) ?? null;
/** What would come of picking a lock this turn. Each lock can be tried once a day, and some are stiffer than others. */
export function lockLook(g, dice, id) {
  const s = lockSkill(g);
  if (!s) return { can: false, why: "the player has no skill at locks" };
  if (!hasTools(g, s)) return { can: false, why: "the player has not the tools for it" };
  if (g.S.picked[id] === today(g)) return { can: false, why: "the player has tried that lock today, and it will not give" };
  return { can: true, name: s.name, opens: throwWith(g, dice, s)[random(g.S.seed, "lock", id)() < STIFF ? "hard" : "normal"] };
}
export const triedLock = (g, id) => { g.S.picked[id] = today(g); };
export const lockWords = (g, s, id) => { if (!g.skills) return ""; const x = lockLook(g, s.dice, id); return ` If they try to pick the lock: ${x.can ? `${x.opens ? "it opens without a sound" : "it does not give today"} (list pick, either way)` : `it cannot be done, since ${x.why}`}.`; };

// --- What the game master is told ---

export function skillLines(g, s) {
  if (!g.skills) return [];
  return g.S.skills.map((x) => {
    const r = throwWith(g, s.dice, x), id = s.put("m", { cls: "skill", name: x.name, isReady: hasTools(g, x) });
    return `${id}: ${x.name} (${LEVELS[x.level]}): ${x.what}. ${s.ids[id].isReady ? `Within it, easy ${r.easy ? "succeeds" : "fails"}, normal ${r.normal ? "succeeds" : "fails"}, hard ${r.hard ? "succeeds" : "fails"}` : "The player has not the tools for it, so it is no help now"}`;
  });
}
/** What one person here could teach, for their own line; and what they keep to themselves about it, or have heard of others. */
export function teachingLines(g, s, id, name) {
  if (!g.skills) return { lines: [], keeps: [] };
  const lines = lessonsFrom(g, name).filter((x) => !x.skill.isHushed).map((x) => lessonLine(g, s, id, x, name)), keeps = lessonsFrom(g, name).filter((x) => x.skill.isHushed).map((x) => `${lessonLine(g, s, id, x, name)}. Never before others`);
  for (const x of secrets(g)) {
    const who = adeptOf(g, x);
    if (has(g, x.name) || g.S.known.adepts.includes(x.name) || !who || g.S.people[who].hurt >= 4) continue;
    const feel = feelFor(g, name), tell = () => s.put("r", { cls: "adept", name: who, skill: x.name, by: name });
    // It is not brought up unasked, and never owned to in company.
    if (!new RegExp(`\\b(?:${x.words ?? x.name})`, "i").test(g.reads.fold(s.words ?? "")) || !g.reads.ASKS.test(g.reads.fold(s.words))) continue;
    if (who === name) keeps.push(`${id} is skilled in ${x.name}, and hides it. ${s.people.length > 1 ? `With others here, ${id} denies it` : feel >= TRUSTED ? `If the player asks about it when nobody else is by, ${id} owns up, and might teach them (tell ${tell()})` : `${id} denies it, whoever asks: they do not trust the player enough`}`);
    else if (gossips(g, x).includes(name)) keeps.push(`${id} believes that ${who} is skilled in ${x.name}. ${s.people.length === 1 && (feel >= FRIEND || s.rolls.charm.normal) ? `If the player asks who might know of such things, ${id} says so under their breath (tell ${tell()})` : `${id} will not say so this turn`}`);
  }
  return { lines, keeps };
}
function lessonLine(g, s, id, x, name) {
  const { skill, n, price, why, canOwe } = x;
  if (why) return `knows ${skill.name} (${skill.what}), but ${why}`;
 
  return `could teach the player ${skill.name} (${skill.what}): lesson ${n} of ${LESSONS}, two hours, ${price ? `for ${pence(g, price)}${canOwe ? ", or for a favour the player promises them" : ""}` : "for nothing"} (teach ${s.put("l", { cls: "lesson", by: name, skill: skill.name, price })})`;
}
/** Sums that lessons cost, so that naming one is no invention. */
export const lessonSums = (s) => Object.values(s.ids).filter((t) => t.cls === "lesson").map((t) => t.price);

// --- What the page shows ---

export const skillsView = (g) => (!g.skills ? null : {
  isChosen: g.S.hasOwn, most: OWN, suggested: g.S.hasOwn ? [] : (g.skills.own ?? []).map(({ name, stat, what }) => ({ name, stat, what })),
  list: g.S.skills.map((x) => ({ name: x.name, what: x.what, stat: statWords(g, x.stat).name, level: LEVELS[x.level], isLacking: !hasTools(g, x) })),
  learning: Object.entries(g.S.lessons).map(([name, l]) => ({ name, n: l.n, of: LESSONS })),
});
/** Lessons to be had by asking for them. Those that cannot be had here and now are shown only once they have been begun. */
export const lessonView = (g, name) => lessonsFrom(g, name).filter((x) => !x.why || x.n > 1).map(({ skill, n, price, not, place }) => ({ skill: skill.name, what: skill.what, n, of: LESSONS, price, why: not ? message(`lesson.${not}`, { place: g.shown(place) }) : null }));

// --- A world's own list ---

/** What is wrong with a world's skills, in words its writer can act on. A world may do without. */
export function skillFaults(skills, { data, folk } = {}, hasShape = () => true) {
  if (skills === undefined) return [];
  const isList = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x), out = [];
  if (!isList(skills) || !Array.isArray(skills.own) || !isList(skills.taught) || !Array.isArray(skills.secret)) return ["the skills file needs own, taught and secret"];
  const check = (s, where) => {
    if (!isList(s) || typeof s.name !== "string" || !NAME.test(s.name)) return out.push(`${where} needs a short name in plain words`);
    if (!STATS.includes(s.stat)) out.push(`${s.name} must lean on one of ${STATS.join(", ")}`);
    if (typeof s.what !== "string" || !s.what.trim() || s.what.length > LONGEST) out.push(`${s.name} needs a few words on what it covers`);
    if (s.fee !== undefined && !(Number.isInteger(s.fee) && s.fee > 0)) out.push(`${s.name} needs a fee that is a whole number`);
    for (const k of ["tools", "words", "by"]) if (s[k] !== undefined) { try { if (typeof s[k] !== "string" || !s[k]) throw new Error(); new RegExp(s[k]); } catch { out.push(`the ${k} of ${s.name} cannot be read as words to look for`); } }
    if (s.gives !== undefined && !hasShape(s.gives)) out.push(`${s.gives} has no shape or description`);
    return undefined;
  };
  if (skills.own.length > OWN) out.push(`own may have at most ${OWN} skills`);
  if (skills.fee !== undefined && !(Number.isInteger(skills.fee) && skills.fee > 0)) out.push("fee must be a whole number");
  skills.own.forEach((s, i) => check(s, `own[${i}]`)); skills.secret.forEach((s, i) => check(s, `secret[${i}]`));
  for (const [role, s] of Object.entries(skills.taught)) { check(s, `what the ${role} teaches`); if (data && ![...data.people, ...Object.values(folk?.trades ?? {}), ...Object.values(folk?.outlying ?? {})].some((p) => p?.role === role)) out.push(`there is no ${role} to teach ${s?.name}`); }
  for (const s of skills.own.filter(isList)) if ([...Object.values(skills.taught), ...skills.secret].filter(isList).some((x) => plain(String(x.name)) === plain(String(s.name)) || (x.opensLocks && s.opensLocks))) out.push(`${s.name} cannot be the player's own and also be learned from somebody`);
  // Two trades may teach one skill, as long as it is the same one.
  const all = [...new Map([...Object.values(skills.taught), ...skills.secret].filter((s) => typeof s?.name === "string").map((s) => [`${plain(s.name)}|${s.stat}|${s.what}`, plain(s.name)])).values()];
  if (new Set(all).size < all.length) out.push("two skills have the same name");
  return out;
}

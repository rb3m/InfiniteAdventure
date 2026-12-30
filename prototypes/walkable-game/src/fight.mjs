// Stats, dice and blows. Every die is thrown before the game master is asked, so it reads what comes of a thing
// and never decides it. The game master says that somebody struck; what the blow did is worked out here.
import { isAnimal, isSunWeak, natureStat } from "./own-nature.mjs";
import { isSleeping, isSunstruck, shareWounds } from "./natures.mjs";
import { lift } from "./hoard.mjs";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { gradeOf, isBulky, qualityOf } from "../eye/bag.js";
import { far } from "./ground.mjs";
import { greatDeed } from "./great.mjs";
import { LINGERS } from "./road.mjs";
import { amend, extraArms, helpers, isAlong, minds, part, shieldOf, strikeMate } from "./party.mjs";
import { markBlow, rememberDeed } from "./regard.mjs";
import { yours } from "./story.mjs";
import { canPayOff, peaceOf, pence, recover } from "./trade.mjs";
import { message } from "./words.mjs";

import { can } from "./peoples.mjs";

export const STATS = ["might", "wits", "charm", "guile"], POINTS = 20, LEAST = 1, MOST = 10;
export const NEED = { easy: 10, normal: 14, hard: 18 };
const PLAIN = 5, METTLE = ["weak", "able", "dangerous"], METTLE_NEEDS = [10, 14, 18];
/** What a weapon adds for each step it is better: bare hands, something handy, a real weapon. */
const EDGE = 2, LEASH = 6, FIGHT = 60;
const WORDS = { might: ["Might", "force, endurance"], wits: ["Wits", "noticing, knowing, working out"], charm: ["Charm", "persuading, being liked"], guile: ["Guile", "sneaking, tricking, quick hands, dodging"] };

/** One throw of a twenty-sided die. A 20 always does it and a 1 never does. */
export const passes = (roll, bonus, need) => roll === 20 || (roll !== 1 && roll + bonus >= need);
/** How forgiving the dice of this world are, as was chosen when it was made. */
export const easeOf = (g) => g.story?.ease ?? 0;
export const chance = (bonus, need) => Math.max(1, Math.min(19, 21 - need + bonus)) / 20;

/**
 * By how much a blow must win to fell somebody at once, or lose to be paid back, or paid back twice over. Settled by playing
 * whole fights (tests/fights.mjs): two or three exchanges in a row are far kinder to the player than the odds of one.
 */
const FELLS = 12, COSTS = -2, COSTS_TWICE = -8;
/** What one exchange of blows does: how far the other is knocked down, and how badly the player is hurt. */
export function blow(roll, bonus, need) {
  const margin = roll + bonus - need;
  if (passes(roll, bonus, need)) return { them: roll === 20 || margin >= FELLS ? 2 : 1, you: 0 };
  return { them: 0, you: margin <= COSTS_TWICE ? 2 : roll === 1 || margin <= COSTS ? 1 : 0 };
}

// --- The player ---

/** What a stat is called in this story, and what it is for. */
export const statWords = (g, key) => { const own = g.story.stats?.[key]; return { name: own?.name ?? WORDS[key][0], what: own?.what ?? WORDS[key][1] }; };
const baseStat = (g, key) => (g.S.stats?.[key] ?? PLAIN) + lift(g, key);
export const statOf = (g, key) => natureStat(g, key, baseStat(g, key));
/** Wounds tell on the body, not on the tongue or the head. */
export const bodily = (g, key) => natureStat(g, key, baseStat(g, key), key === "might" || key === "guile" ? g.S.wounds : 0);

/** What is wrong with a way of sharing out the points, or null. */
export function sheetFault(stats) {
  if (!stats || typeof stats !== "object" || Object.keys(stats).sort().join() !== [...STATS].sort().join()) return message("no.stats-each");
  const list = STATS.map((k) => stats[k]);
  if (!list.every((n) => Number.isInteger(n) && n >= LEAST && n <= MOST)) return message("no.stats-range", { least: LEAST, most: MOST });
  return list.reduce((a, b) => a + b, 0) === POINTS ? null : message("no.stats-sum", { points: POINTS });
}

/** This turn's throws, and what they settle for each stat. The same turn always throws the same. */
export function throwDice(g) {
  const rng = random(g.S.seed, "dice", g.S.turn), dice = Object.fromEntries([...STATS, "blow", "dodge"].map((k) => [k, rng.whole(1, 20)]));
  const rolls = Object.fromEntries(STATS.map((k) => [k, Object.fromEntries(Object.entries(NEED).map(([tier, need]) => [tier, passes(dice[k], bodily(g, k), need - easeOf(g))]))]));
  return { dice, rolls };
}

/** What the player holds ready, if they still have it. */
export const heldBy = (S) => (S.held && S.carried.includes(S.held) ? S.held : null);

/** How many bulky things the player carries, and how many they can. Small things never count. */
const armsForPeople = (g) => Number(can(g, "carries-more")) - Number(can(g, "carries-less"));
export const armful = (g, carried = g.S.carried) => ({
  has: carried.filter((k) => isBulky(g.things, k)).length,
  // A change that lasts a few hours cannot put somebody's things down for them.
  limit: Math.max(1, g.S.ownNature?.keepBulk ?? 0, 1 + Math.floor(baseStat(g, "might") / 3) + extraArms(g) + armsForPeople(g)),
});
export const hasRoomFor = (g, kind, carried = g.S.carried) => { const { has, limit } = armful(g, carried); return !isBulky(g.things, kind) || has < limit; };

// --- Everybody else ---

/** Weak, able or dangerous: 0, 1 or 2. It follows from their trade and their years, unless the story says it outright. */
export function mettleOf(g, name) {
  if (isSleeping(g, name) || isSunstruck(g, name)) return 0;
  const p = g.person(name), told = METTLE.indexOf(p.mettle), { strong, frail } = g.story.folk ?? {}, is = (words) => Boolean(words) && new RegExp(`\\b(?:${words})\\b`, "i").test(p.role);
  return told >= 0 ? told : Math.max(0, Math.min(2, 1 + (is(strong) ? 1 : 0) - (is(frail) ? 1 : 0) - (p.age === "old" ? 1 : 0)));
}
/** Those who come with a blow in mind: sent by a faction, or out to rob. */
const COMES_TO_FIGHT = new Set(["reckoning", "robbery", "holdup", "beast", "vengeance", "blood-fight"]), isComingFor = (S, name) => S.coming?.who === name && COMES_TO_FIGHT.has(S.coming.ask.kind);
/** What somebody would fight with: the tool of their trade where they work, or whatever they brought for the purpose. */
export function armsOf(g, name) {
  const { S } = g, one = S.people[name], folk = g.story.folk ?? {}, { arms = null, isRoad } = g.person(name), own = isRoad ? arms : folk.arms?.[g.person(name).role] ?? null;
  if (one.disarmed) return null;
  if (isRoad) return own;
  if ((S.foe?.who === name && !S.foe.isMine) || isComingFor(S, name)) return own ?? folk.sent ?? null;
  return S.node.room && g.ground.building(S.node.room).id === one.work ? own : null;
}
export const needOf = (g, name) => { const arms = armsOf(g, name); return -easeOf(g) + METTLE_NEEDS[mettleOf(g, name)] + (arms ? EDGE * gradeOf(g.things, arms) : 0); };
const bonusWith = (g, kind) => bodily(g, "might") + (kind && gradeOf(g.things, kind) ? EDGE * gradeOf(g.things, kind) + qualityOf(kind) : 0);

/** How a fight with somebody looks from where the player stands, with what they hold ready. */
export function matchFor(g, name) {
  const c = chance(bonusWith(g, isAnimal(g) ? null : heldBy(g.S)), needOf(g, name));
  return c >= 0.75 ? "You could take them" : c >= 0.5 ? "A fair match for you" : "More than a match for you";
}

export const callThem = (g, name) => (g.person(name).isTame && !g.S.known.people.includes(name) ? g.say.form("the", g.named(g.person(name).kind)) : g.person(name).beast || g.S.known.people.includes(name) ? name : g.say(`them.${g.person(name).age === "old" ? "old." : ""}${g.person(name).sex}`));
const isUp = (g, name) => g.S.people[name].hurt < 3;

// --- What the game master is told ---

/** Whether a shove, a trip or a throw comes off. It hurts nobody by itself. */
export const isShoved = (g, dice, name) => passes(dice.blow, bodily(g, "might"), needOf(g, name));
const cannotStrike = (g, name) => isSleeping(g, name) || isSunstruck(g, name);
const comesInPeace = (S, name) => S.coming?.who === name && S.coming.ask.kind === "blood-demand";
function outcome(g, dice, id, name, kind) {
  const { them, you } = blow(dice.blow, bonusWith(g, kind), needOf(g, name));
  if (them) return g.S.people[name].hurt + them >= 2 ? `${id} goes down senseless` : `${id} is hurt but still up`;
  return you && !cannotStrike(g, name) && !comesInPeace(g.S, name) ? `${id} gets the better of it and the player ${g.S.wounds + you >= 3 ? "goes down" : you > 1 ? "is badly hurt" : "is hurt"}` : "neither lands a blow that counts";
}

/** What the dice have settled for a blow at anybody here, with each thing worth hitting them with. */
export function blowLines(g, s) {
  if (isSunWeak(g)) return ["Under the open sky by day the player cannot strike. They can get away."];
  const { S } = g, up = s.people.filter((id) => isUp(g, s.ids[id].name)).sort((a, b) => isAlong(S, s.ids[a].name) - isAlong(S, s.ids[b].name)).slice(0, 8), held = isAnimal(g) ? null : heldBy(S);
  const all = (isAnimal(g) ? [] : [...s.carried, ...s.loose]).filter((id) => gradeOf(g.things, s.ids[id].kind) > 0), kinds = new Set();
  const tools = all.filter((id) => { const k = s.ids[id].kind; return kinds.has(k) ? false : kinds.add(k); }).slice(0, 5);
  return up.map((id) => {
    const { name } = s.ids[id], arms = armsOf(g, name), by = new Map();
    for (const [words, kind] of [[isAnimal(g) ? "a bite" : "bare hands, or anything not listed", null], ...tools.map((t) => [`with ${t}`, s.ids[t].kind])]) { const o = outcome(g, s.dice, id, name, kind); by.set(o, [...(by.get(o) ?? []), words]); }
    return `${id} is ${METTLE[mettleOf(g, name)]} in a fight${arms ? `, and has ${arms}` : ""}. If the player strikes at them now: ${[...by].map(([o, how]) => (by.size === 1 ? `however they do it, ${o}` : `${how.join(", ")}: ${o}`)).join("; ")}. If the player only shoves, trips or throws them (shove ${id}): ${isShoved(g, s.dice, name) ? "they go back several steps" : "they stand firm"}`;
  }).concat(held && up.length ? [`the player holds ${held} ready in plain sight, so people are wary, and a blow is struck with it unless they say otherwise (with "hands" if they use none)`] : []);
}

/** Somebody here who means to fight: what each way out of it would come to. */
export function foeLines(g, s) {
  const { S } = g, id = S.foe && s.people.find((x) => s.ids[x].name === S.foe.who);
  if (!id) return [];
  if (cannotStrike(g, S.foe.who)) return [`${id} is too weak to strike back`];
  const purse = s.carried.find((c) => s.ids[c].kind === g.story.money), isBeast = Boolean(g.person(S.foe.who).beast), helper = shieldOf(g, s.dice), shield = helper && (s.people.find((x) => s.ids[x].name === helper) ?? helper), peace = !isBeast && !S.foe.isOwn && g.trade && (!S.foe.isRobber || S.coins) ? peaceOf(g) : null;
  return [
    `${id} ${S.foe.isMine ? "was struck at by the player and is fighting back" : S.foe.isRobber ? "has stopped the player to rob them, and means it" : S.foe.isNature ? "has come to fight the player over what people have been saying about them. Do not state the rumour as fact" : S.foe.isOwn ? "has come to fight the player over what was done to somebody dear to them, and has said so. No money settles it" : g.person(S.foe.who).beast ? "has turned on the player, as a beast does: it says nothing and wants nothing they could give it" : S.foe.isDen ? "will not have the player down here, and has begun to fight over it" : S.foe.isBlood ? "has come to fight the player over what was done to their people, and has said so" : S.foe.isRoad ? "has stopped the player on the way, and will fight over it" : `has come from ${S.foe.faction} to fight the player, and has said so`}. It is not over until one is down, or they are talked round, paid or left behind`,
    `if the player tries to ${g.person(S.foe.who).beast ? `calm ${id}, back off slowly or scare it away` : `talk ${id} out of it`}: ${s.rolls.charm.normal ? `it works (calm ${id})` : `it does not work this turn, and ${id} strikes, as below`}`,
    ...(peace && !S.foe.isMine ? [S.foe.isRobber ? `${id} wants all the money the player carries, ${pence(g, peace)}. If the player hands it over, ${id} takes it and goes (pay ${id}); less than that does not settle it. If the player goes down, ${id} takes it all, and perhaps something worth having` : S.foe.isBlood && canPayOff(g) ? `if the player gives them the full blood price, ${pence(g, peace)}, they take it and go (pay ${id})` : canPayOff(g) ? `if the player gives them ${pence(g, peace)} or more, ${id} takes it and goes (pay ${id}); less than that does not settle it` : `${id} would go for ${pence(g, peace)}, which the player has not got`] : []),
    ...(purse && !isBeast && !S.foe.isMine && !S.foe.isOwn && !S.foe.isBlood ? [`if the player gives them ${purse}, ${id} takes it and goes (give ${purse} to ${id})`] : []),
    `if the player goes out through a way here, code tells how they got clear. Out of doors they run on their own feet, on screen: do not tell it`,
    `if the player does anything else but strike, ${id} strikes at them (list struck ${id}): ${shield ? `${shield} takes the blow meant for the player; code tells how badly, so tell only that they get in the way` : `the player ${dodges(g, s.dice, S.foe.who) ? "gets out of the way" : S.wounds >= 2 ? "goes down" : "is hurt"}`}`,
    ...(helpers(g).length ? [`${helpers(g).map((c) => c.name).join(" and ")} ${helpers(g).length > 1 ? "are" : "is"} on the player's side and will strike as well. Code tells of it afterwards: tell nothing of what they do`] : []),
  ];
}
const dodges = (g, dice, name) => passes(dice.dodge, bodily(g, "guile"), needOf(g, name));

// --- What comes of it ---

const swing = (g, name, isMine, isRobber = false, isOwn = false) => { const { S } = g, isBlood = S.foe?.who === name && S.foe.isBlood || S.coming?.who === name && S.coming.ask.kind === "blood-fight"; S.foe = { who: name, faction: isRobber || isOwn || isBlood ? null : g.factionOf(name), at: { ...S.node }, until: S.min + FIGHT, isMine, ...(isRobber ? { isRobber } : {}), ...(isOwn ? { isOwn } : {}), ...(isBlood ? { isBlood } : {}), ...(g.person(name).isRoad ? { isRoad: true } : {}) }; };

/** Somebody has come for a fight, and has said so. */
/** `isOwn` is of somebody whom nobody sent: they have a thing of their own to settle. */
export const squareUp = (g, name, isRobber = false, isOwn = false) => { if (isUp(g, name)) swing(g, name, false, isRobber, isOwn); };

/** Until when somebody is where they have been put. An animal of the place is there for good. */
const staysUntil = (g, name, minutes) => (g.person(name).isTame || g.person(name).isDweller ? Number.MAX_SAFE_INTEGER : g.S.min + minutes);

/** A blow lands on somebody: hurt, or down and senseless, with whatever they held lying there. Gives { isDown, back }, the last of which tells of money that is found again. */
export function knock(g, name, them) {
  const { S } = g, one = S.people[name], arms = armsOf(g, name);
  one.hurt = one.hurt + them >= 2 ? 3 : 1; one.healsAt = S.min + 3 * 1440; one.seenTo = false; shareWounds(g, name);
  if (one.hurt < 3) return { isDown: false, back: null };
  one.post = { node: { ...S.node }, until: staysUntil(g, name, 120) };
  if (arms) { (S.loose[S.key] ??= []).push(arms); one.disarmed = true; }
  return { isDown: true, back: recover(g, name) };
}

/** How far a blow can carry somebody, the farthest first, and how much to either side of straight back. */
const FLIES = [4.5, 3.5, 2.5, 1.8], SIDEWAYS = [0, 0.35, -0.35, 0.8, -0.8, 1.3, -1.3];
/**
 * Moves somebody back from the player to a clear spot, and never through a wall. They land in running water only if it is right
 * behind them. Indoors the page finds the spot, since the world does not keep where in a room anybody stands. Gives { isWet }, or null if there is no room for it.
 */
export function throwBack(g, name, stood = g.S.people[name].post?.node) {
  const { S, ground } = g, one = S.people[name], from = S.node.at; S.flung = { name, turn: S.turn, n: (S.flung?.n ?? 0) + 1 };
  if (!from) return { isWet: false };
  const was = stood?.at && far(stood.at, from) < 8 ? stood.at : from, gap = far(from, was), head = gap > 0.5 ? Math.atan2(was[1] - from[1], was[0] - from[0]) : random(S.seed, "flung", S.turn, name)() * Math.PI * 2;
  for (const d of FLIES) for (const off of SIDEWAYS) {
    const q = [was[0] + Math.cos(head + off) * d, was[1] + Math.sin(head + off) * d]; if (!ground.isInRegion(q) || ground.isUnder(q)) continue;
    const isDry = ground.isClear(q), water = !isDry && off === 0 ? ground.nearestWater(q) : null, isWet = Boolean(water) && !water.kind && water.away < 0.5 && ground.around(q).buildings.every((b) => far(b.at, q) > Math.hypot(b.w, b.d) / 2);
    if ((!isDry && !isWet) || isWalled(ground, was, q)) continue;
    one.post = { node: { at: q }, until: one.post?.until > S.min ? one.post.until : staysUntil(g, name, 30) }; S.flung.isWet = isWet; return { isWet };
  }
  S.flung = null; return null;
}
/** Whether a house or a wall stands between two spots a few steps apart. */
const isWalled = (ground, a, b) => ground.isApart(a, b) || [0.25, 0.5, 0.75].some((k) => { const q = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; return !ground.isClear(q) && !(ground.nearestWater(q).away < 1.5); });

/** The player shoves, trips or throws somebody. Whoever can will not take it lying down. */
export function shove(g, s, name, { recall, sway }) {
  const { S } = g, isFoe = S.foe?.who === name, isSent = isFoe ? !S.foe.isMine : Boolean(g.peoples && isComingFor(S, name)), faction = g.factionOf(name), one = S.people[name];
  if (!isFoe) { one.feel = Math.max(-3, (one.feel ?? 0) - 1); recall("the player laid hands on them"); if (faction) sway(faction, -1, g.say("why.went-for", { who: name })); }
  const back = isShoved(g, s.dice, name) ? throwBack(g, name) : null;
  if (mettleOf(g, name) > 0 && !isAlong(S, name) && !comesInPeace(S, name)) swing(g, name, !isSent, isSent && (isFoe ? Boolean(S.foe.isRobber) : S.coming.ask.kind === "robbery"), isSent && (isFoe ? Boolean(S.foe.isOwn) : S.coming.ask.kind === "vengeance"));
  if (back?.isWet) g.asides.push(g.say("throw.wet", { who: callThem(g, name) }));
}

/** They are done with it, and go about their business. */
export function standDown(g) {
  const { S } = g, one = S.people[S.foe.who];
  // Whoever lives under the ground and has settled it with the player lets them be from then on, unless the player ran from it.
  if (g.person(S.foe.who).isDweller && !isClear(g)) one.isCowed = true;
  if (one.post && one.hurt < 3) one.post = { node: { ...S.foe.at }, until: staysUntil(g, S.foe.who, one.roams ? LINGERS : 0) };
  S.foe = null;
}

/**
 * The player strikes at somebody. `with` is the name of what they use, or nothing. `out` is what the other rules lend:
 * recall, sway and deed. `by` is an animal of theirs that was set on them, { name, them }, instead. Whoever is struck at and can fight back does so from then on.
 */
export function strike(g, s, name, kind, { recall, sway, deed, by = null }) {
  if (isSunWeak(g) && !by) return;
  // Nobody goes on travelling with somebody who strikes them. On a crossing there is nowhere to go, until they are over it.
  if (isAlong(g.S, name)) { if (g.S.trek) minds(g, "blow", "the player struck them", { by: name }); else { part(g, name, "turned"); g.S.people[name].spared = g.S.min + 1440; } }
  const { S } = g, one = S.people[name], faction = g.factionOf(name), wasFoe = S.foe?.who === name, isSent = wasFoe ? !S.foe.isMine : isComingFor(S, name), isRoad = Boolean(g.person(name).isRoad), isRobber = wasFoe ? Boolean(S.foe.isRobber) : isSent && S.coming.ask.kind === "robbery", isOwn = wasFoe ? Boolean(S.foe.isOwn) : isSent && S.coming.ask.kind === "vengeance";
  const { them, you } = by ? { them: by.them, you: 0 } : blow(s.dice.blow, bonusWith(g, kind), needOf(g, name)), you_ = { you: g.called, who: name };
  const isPeaceful = cannotStrike(g, name) || comesInPeace(S, name);
  if (kind) S.held = kind;
  if (!isAnimal(g)) one.feel = -3;
  if (!isPeaceful) S.wounds = Math.min(3, S.wounds + you);
  if (!them) {
    if (isAnimal(g)) { if (!isPeaceful && (mettleOf(g, name) > 0 || wasFoe)) swing(g, name, true, false, false); return; }
    if (!wasFoe && !isSent) { recall(by ? `the player set ${by.name} on them` : "the player went for them with intent to hurt"); if (faction) sway(faction, -1, g.say("why.went-for", { who: name })); }
    if (!isPeaceful && (mettleOf(g, name) > 0 || wasFoe)) swing(g, name, !isSent, isRobber, isOwn);
    return;
  }
  const was = one.post?.node, { isDown, back } = knock(g, name, them); if (!isAnimal(g)) markBlow(g, name, isSent); if (isDown && isAlong(S, name)) amend(g, name, { down: S.min });
  if (isAnimal(g)) { if (isDown && wasFoe) S.foe = null; else if (!isDown && !isPeaceful) swing(g, name, true, false, false); return; }
  recall(`the player ${by ? `set ${by.name} on them${isDown ? ", and it laid them out" : ", and it hurt them"}` : isDown ? "beat them senseless" : "struck them"}${isRobber ? ", when they had come to rob the player" : isSent ? ", when they had come for a fight" : ""}`);
  // Nobody can well complain who sent somebody for a fight.
  if (faction && !isSent) sway(faction, -2, yours(g, isDown ? "beaten" : "struck", { who: name }));
  if (!isSent && !g.person(name).beast) minds(g, isDown ? "beating" : "violence", `the player ${isDown ? "beat somebody senseless" : "struck somebody"} who had not come for a fight`);
  if (back) g.asides.push(back);
  // One soldier fewer is something, though not much.
  if (isDown && g.person(name)?.isIts) greatDeed(g, "against", 5);
  if (by) { const flies = throwBack(g, name, was); if (flies) g.asides.push(g.say(flies.isWet ? "along.throws-wet" : isDown ? "along.throws-down" : "along.throws", { who: by.name, foe: callThem(g, name) })); }
  if (isDown) S.foe = wasFoe ? null : S.foe;
  else if (!isPeaceful && (mettleOf(g, name) > 0 || wasFoe)) swing(g, name, !isSent, isRobber, isOwn);
  // Nobody talks of a wolf that was struck at, and there is no town to be sorry for it.
  if (g.person(name).beast) return;
  if (isDown && isSent && isRoad) deed(g.say.fill(g.story.deeds.beaten, you_), "beaten");
  else if (isDown && isSent) deed(isRobber && g.story.robbery ? g.say.fill(g.story.robbery.foughtOff, you_) : !faction || isOwn ? g.say.fill(g.story.deeds.beaten, you_) : g.say.fill(g.story.deeds.foughtOff, { ...you_, f: faction }));
  else if (!isSent) {
    const event = deed(g.say.fill(g.story.deeds[isDown ? "beaten" : "struck"], you_), isDown ? "beaten" : null);
    if (isDown) rememberDeed(g, s, name, "beaten", 1, event);
  }
}

/** The one who came for a fight strikes, because the player was busy with something else. */
export function struckBy(g, s, name) {
  if (cannotStrike(g, name)) return;
  const shield = shieldOf(g, s.dice);
  if (shield) g.asides.push(strikeMate(g, shield)); else if (!dodges(g, s.dice, name)) g.S.wounds++;
}

/** A fighter does not stand and watch. If the game master forgot their blow, code strikes it, and tells of it if it lands. */
export function strikeUnbidden(g, s, name) {
  const { S } = g, before = S.wounds;
  struckBy(g, s, name);
  return S.wounds > before ? [g.say("fight.lands", { who: callThem(g, name) })] : [];
}

/** Whether the player has got away from whoever is fighting them. */
export function isClear(g) {
  const { S } = g, { at } = S.foe;
  return at.room ? S.node.room !== at.room : at.yard ? S.node.yard !== at.yard : !S.node.at || far(at.at, S.node.at) > LEASH;
}
/** Getting away costs a blow, or does not, unless one has been struck this turn already. Either way it ends there. Gives what there is to tell. */
export function breakOff(g) {
  const { S } = g, name = S.foe.who, isFree = cannotStrike(g, name) || g.isBlowDone || dodges(g, throwDice(g).dice, name), who = callThem(g, name);
  standDown(g);
  if (isFree) return g.say(g.isBlowDone ? "fight.clear" : "fight.clear-first", { who });
  S.wounds++;
  return g.say("fight.caught", { who });
}

/** What is wrong with what a story says of its people's strength and its stats. Saying nothing is allowed. */
export function fightFaults({ stats, folk, suggested } = {}) {
  const out = [], isText = (x) => typeof x === "string" && x.trim();
  if (stats !== undefined && (!stats || typeof stats !== "object" || !STATS.every((k) => isText(stats[k]?.name) && isText(stats[k]?.what)))) out.push(`stats must give a name and a what for each of ${STATS.join(", ")}`);
  if (suggested !== undefined && sheetFault(suggested)) out.push(`suggested: ${sheetFault(suggested)}`);
  if (folk === undefined) return out;
  if (!folk || typeof folk !== "object") return [...out, "folk must say who is strong, who is frail and what they fight with"];
  for (const k of ["strong", "frail", "roving"]) if (folk[k] !== undefined) { try { if (!isText(folk[k])) throw new Error(); new RegExp(folk[k]); } catch { out.push(`folk.${k} cannot be read as words to look for`); } }
  if (folk.sent !== undefined && !isText(folk.sent)) out.push("folk.sent must be the name of a thing");
  if (folk.arms !== undefined && (!folk.arms || typeof folk.arms !== "object" || !Object.values(folk.arms).every(isText))) out.push("folk.arms must give the name of a thing for each trade");
  return out;
}

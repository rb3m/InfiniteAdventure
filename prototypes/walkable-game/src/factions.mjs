// What factions do when nobody is asking. Code picks a move, rolls for it, and writes down what
// happened as a plain fact. Nothing is decided in advance, so there is no plan to leak.
import { isAnimal, natureClock, natureRegard } from "./own-nature.mjs";
import { isUnfree, shareWounds, tendNatures } from "./natures.mjs";
import { isWatchedOver } from "./asks.mjs";
import { aggrieved, stir } from "./bonds.mjs";
import { isMeeting, meetBelow } from "./fame.mjs";
import { delvedIn } from "./delve.mjs";
import { greatOn } from "./great.mjs";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { far, PACE } from "./ground.mjs";
import { mettleOf, standDown } from "./fight.mjs";
import { isDouble, trueSide } from "./masks.mjs";
import { castsOf, folkNear, townAt } from "./casts.mjs";
import { isAlong } from "./party.mjs";
import { isDark, isLate } from "./sky.mjs";
import { DAY, firstName, hourOf, presentAt, send, setOut, spotOf, stopThere, whereIs } from "./people.mjs";
import { bloodPrice, feelFor, heardDeeds, HUNTED, peopleOfPerson, standsAt, stepOf as regardStep, TURNED, weightFor } from "./regard.mjs";

import { bodyOf, canAsk, caresAbout, deathsOn, feelWithoutSuspicion, isSuspicionVisit, nextDiscovery, noteSighting } from "./unseen.mjs";

export const SLOT = 120, STEPS = 5, STAY = 150, SEARCHED = 6;
export const PATIENCE = 3;
const NEAR = 45, CARRIES = 400;
/** How far off somebody may see a meeting from, in the street or at a window. */
const WINDOW = 90;

export function newFactions(data, ground, seed, story) {
  const seeker = data.factions.find((f) => f.goal === "find"), fresh = (order = null) => Object.fromEntries(data.factions.map((f) => [f.name, { progress: 0, feel: 0, done: false, asked: 0, came: {}, suspects: false, order: f === seeker ? order : null }]));
  if (!seeker) return { factions: fresh(), thing: null, lore: null };
  const rng = random(seed, "factions"), spots = ground.hidingPlaces().filter((h) => h.hard < 3);
  const spot = rng.pick(spots.length ? spots : ground.hidingPlaces());
  // A story that calls nearly everywhere out of the way still needs enough places to search.
  const rest = ground.buildings.filter((b) => b.id !== spot.building), near = rest.filter((b) => !story.outOfTheWay.includes(b.ground)), others = rng.shuffle(near.length < SEARCHED - 1 ? rest : near).slice(0, SEARCHED - 1).map((b) => b.id);
  others.splice(rng.whole(3, SEARCHED - 1), 0, spot.building);
  const elders = data.people.filter((p) => !seeker.members.includes(p.name)), who = elders.length ? rng.pick(elders).name : null;
  return {
    factions: fresh(others),
    thing: { room: spot.room, how: spot.how, hard: spot.hard, holder: null, found: false },
    lore: { who, building: spot.building, told: false },
  };
}

/** What a faction wants, in a sentence the player may hear: of what they have been asked to decide, if anything, or else its own aim. */
export function wishOf(g, f) {
  if (g.choiceOf(f.name) && f.survey) return f.survey;
  const b = f.goal === "hold" || f.goal === "grow" ? targetOf(g, f) : null;
  return g.say(`aim.${f.goal}`, { place: b ? g.named(b.kind) : "", thing: f.goal === "find" ? g.named(f.target) : "", who: f.target });
}

/** The building a faction is concerned with, if its goal has one. */
export function targetOf(g, f) {
  if (f.goal === "hold" || f.goal === "grow") return g.castOf(f.name).ofKind(f.target)[0];
  if (f.goal === "oust") return g.ground.building(g.S.people[f.target].work);
  return g.ground.building(g.S.factions[f.name].order[g.S.factions[f.name].progress % SEARCHED]);
}

const the = (g, b) => g.say.form("the", g.named(b.kind));
/** Whoever lives or works there and is not one of `not`. */
const occupant = (g, b, not = []) => g.data.people.map((p) => p.name).find((n) => !not.includes(n) && !g.S.people[n].leftFor && !isUnfree(g, n) && g.S.people[n].hurt < 4 && [g.S.people[n].work, g.S.people[n].home].includes(b.id));

/** One step of a plan, in the story's words: what happened, and optionally a mark it leaves. `loud` means people talk about it. */
function stepOf(g, goal, n, words) {
  const step = g.story.moves[goal][n], line = step.alone && !words.who ? step.alone : step.text;
  return { text: g.say.fill(line, words), loud: Boolean(step.loud), ...(step.about ? { about: words[step.about] } : {}), ...(step.mark ? { mark: g.say.fill(step.mark, words), ...(step.markAs ? { markAs: step.markAs } : {}) } : {}) };
}

/** Writes down a fact, leaves its mark, and notices whether the player is near enough to see or hear it. */
export function record(g, { noise, ...e }, sight = null) {
  const S = sight?.state ?? g.S, { ground } = g;
  const b = !sight?.isSilent && e.building && ground.building(e.building);
  const event = { n: S.events.length + 1, min: S.min, loud: false, about: null, faction: null, heard: null, ...e };
  delete event.mark; delete event.markAs;
  event.about ??= null;
  S.events.push(event);
  if (e.mark) S.marks.push({ building: b.id, room: e.room ?? null, text: e.mark, ...(e.markAs ? { as: e.markAs } : {}), event: event.n, noticed: false });
  if (!S.isPlaying || e.who === "you") return event;
  if (sight?.isSilent) {
    if (sight.isSeen) S.pending.push({ event: event.n, how: "seen", key: S.key });
    return event;
  }
  const gap = far(spotOf(g, S.node), ground.door(b)), isInside = S.node.room && ground.building(S.node.room).id === b.id;
  const isSeen = e.room ? S.node.room === e.room : S.node.at && gap < NEAR && ground.heights.sees(S.node.at, ground.door(b), 2);
  if (isSeen) S.pending.push({ event: event.n, how: "seen", key: S.key });
  else if (isInside || (event.loud && gap < CARRIES)) S.pending.push({ event: event.n, how: "heard", key: S.key, noise: noise ?? g.story.noises[e.kind] });
  return event;
}

/** Whether somebody is about their own place at all: not off with the player, nor on the way back. */
const isAbout = (g, n) => !isUnfree(g, n) && !isAlong(g.S, n) && !g.S.people[n]?.isAway && !(g.S.people[n]?.awayUntil > g.S.min);
/** Members free to act: well, still about, and not standing in front of the player. */
function hands(g, f) {
  if (!f) return [];
  const here = presentAt(g, g.S.node);
  return f.members.filter((n) => g.S.people[n].hurt === 0 && !here.includes(n) && isAbout(g, n) && !isMeeting(g, n) && !g.spared?.has(n) && g.S.coming?.who !== n && g.S.sent?.who !== n);
}

export function hurtSomebody(g, name, by) {
  const one = g.S.people[name];
  one.hurt = Math.min(by, one.hurt + 1);
  one.healsAt = g.S.min + 2 * 1440; one.seenTo = false; shareWounds(g, name);
}

function takeStep(g, f, x, rng) {
  const { S, ground } = g, state = S.factions[f.name], b = targetOf(g, f), who = f.goal === "oust" ? f.target : occupant(g, b, f.members);
  send(g, x, { at: ground.door(b) }, STAY);
  const base = { faction: f.name, who: x, building: b.id };
  // Somebody who serves another side sees to it that more goes wrong.
  if (rng() > (isDouble(g, x) ? 0.4 : 0.72)) {
    const isHurt = rng() < 0.25;
    if (isHurt) hurtSomebody(g, x, 1);
    const say = g.story.events, words = { x, f: f.name, b: the(g, b) };
    record(g, { ...base, kind: "failed", loud: true, about: who, text: `${S.people[x].work === b.id ? g.say.fill(say.failedAtWork, words) : `${g.say.fill(say.failed, words)}${who && who !== x ? g.say.fill(say.failedBy, { who }) : ""}`}${isHurt ? say.failedHurt : ""}` });
    return;
  }
  const refuge = g.castOf(f.name).buildings.find((h) => g.story.refuges.includes(h.kind) && h.id !== b.id && !occupant(g, h)) ?? ground.building(S.people[x].home);
  const neighbour = rng.pick(g.castOf(f.name).people.filter((p) => !f.members.includes(p.name)))?.name ?? x;
  const step = stepOf(g, f.goal, state.progress, { x, b: the(g, b), f: f.name, who, sign: f.sign, neighbour, to: the(g, refuge) });
  state.progress++;
  record(g, { ...base, kind: "step", ...step, text: step.text });
  if (state.progress < STEPS) return;
  state.done = true;
  if (f.goal === "oust") Object.assign(S.people[who], { home: refuge.id, work: refuge.id, leftFor: refuge.id, post: null });
  else S.holders[b.id] = { faction: f.name, keeper: f.goal === "hold" ? x : null };
}

function search(g, f, x) {
  const { S, ground } = g, state = S.factions[f.name], b = targetOf(g, f), room = b.id === ground.building(S.thing.room).id ? ground.room(S.thing.room) : ground.hall(b);
  send(g, x, { room: room.id }, STAY);
  const isHere = room.id === S.thing.room && !S.thing.found && !S.thing.holder, base = { faction: f.name, who: x, building: b.id, room: room.id, kind: "search" }, say = g.story.events, words = { x, room: g.named(room.kind), b: the(g, b), target: g.named(f.target) };
  state.progress++;
  if (isHere) {
    S.thing.holder = x;
    state.done = true;
    record(g, { ...base, loud: false, mark: g.say.fill(say.foundMark, words), text: g.say.fill(say.found, words) });
    return;
  }
  if (room.id === S.thing.room) state.suspects = true;
  record(g, { ...base, loud: S.min % 3 !== 0, about: occupant(g, b, f.members), mark: g.say.fill(say.searchedMark, words), text: g.say.fill(say.searched, words) });
}

function brawl(g, f, x, enemy, rng) {
  const y = rng.pick(hands(g, enemy)), b = g.ground.building(g.S.people[y].work), loser = rng() < 0.5 ? x : y;
  send(g, x, { at: g.ground.door(b) }, STAY);
  send(g, y, { at: g.ground.door(b) }, STAY);
  hurtSomebody(g, loser, 1);
  const state = g.S.factions[enemy.name], isSetBack = loser === y && state.progress > 0 && !state.done && enemy.goal !== "find";
  if (isSetBack) state.progress--;
  const say = g.story.events, words = { x, y, b: the(g, b), f: f.name, enemy: enemy.name, loser };
  record(g, { faction: f.name, who: x, about: y, building: b.id, kind: "brawl", loud: true, mark: say.brawlMark, ...(say.brawlMarkAs ? { markAs: say.brawlMarkAs } : {}), text: `${g.say.fill(say.brawl, words)}${isSetBack ? g.say.fill(say.brawlSetBack, words) : ""}` });
}

/** One faction's turn to act. Called by the clock every two hours, in rotation. */
export function move(g, slot) {
  const at = g.spot();
  for (const c of castsOf(g).all) {
    // One that is asleep is woken when the player gets there, and all it missed is made up then: see wakeTowns.
    if (!c.isHome && c.isNear(at) && isAwake(g, c)) g.S.casts.find((x) => x.id === c.id).seen = g.S.min;
    if (c.factions.length && (c.isHome || isAwake(g, c))) moveIn(g, slot, c);
  }
}
/** The first town always acts. Another does while the player is about there, and for a day after they have left. */
const LATELY = DAY, isAwake = (g, { id }) => { const { seen = 0 } = g.S.casts.find((c) => c.id === id); return g.S.min - seen <= LATELY; };
/** How far back a town that is come back to is brought up to date: longer ago than that, it has had its peace. */
const MOST_MISSED = 7 * DAY;
/** Whatever went on in the towns the player is near while nobody was looking, a slot at a time and at its own hour. Then they are awake. */
export function wakeTowns(g) {
  const { S } = g, now = S.min, at = g.spot();
  for (const c of castsOf(g).all) {
    if (c.isHome || !c.factions.length || !c.isNear(at)) continue;
    const kept = S.casts.find((x) => x.id === c.id), from = Math.max((kept.seen ?? now) + (kept.isNew ? 0 : LATELY), now - MOST_MISSED), wasPlaying = S.isPlaying, heal = () => { for (const p of c.people) { const one = S.people[p.name]; if (one.hurt && one.hurt < 4 && one.healsAt <= S.min) one.hurt = 0; } };
    // Nobody hears or sees any of it, since it is over; and whoever stands before the player now had no part in it.
    S.isPlaying = false; g.spared = new Set(presentAt(g, S.node));
    try { for (let next = (Math.floor(from / SLOT) + 1) * SLOT; next <= now; next += SLOT) { S.min = next; heal(); moveIn(g, next / SLOT, c); } } finally { S.min = now; S.isPlaying = wasPlaying; g.spared = null; }
    heal();
    kept.seen = now; delete kept.isNew;
  }
}
function moveIn(g, slot, { id, isHome, factions }) {
  const { S } = g, rng = isHome ? random(S.seed, "move", slot) : random(S.seed, "move", slot, id), f = factions[slot % factions.length], state = S.factions[f.name], hour = hourOf(S.min);
  const isNight = hour >= 22 || hour < 6, free = hands(g, f), enemy = factions.find((o) => o.name === f.enemy);
  if (!free.length || (isNight && f.goal !== "find")) return;
  const x = rng.pick(free), isGoalOpen = !state.done && (f.goal === "find" ? state.progress < SEARCHED : S.people[f.target]?.hurt !== 4 && isAbout(g, f.target) && !g.spared?.has(f.target));
  const weights = [["goal", isGoalOpen ? 6 : 0], ["brawl", !isNight && hands(g, enemy).length ? 1.2 : 0], ["rest", 1]];
  let at = rng() * weights.reduce((n, [, w]) => n + w, 0);
  const choice = weights.find(([, w]) => (at -= w) < 0)?.[0] ?? "rest";
  if (choice === "brawl") brawl(g, f, x, enemy, rng);
  if (choice === "goal") (f.goal === "find" ? search : takeStep)(g, f, x, rng);
}

/**
 * What people do for the side they truly serve, whatever they have said. A double agent meets those they work
 * for, and somebody may see it. A liar passes on what the player confided. These are real events, so they can be found out.
 */
export function serve(g, slot) {
  const { S } = g, hour = hourOf(S.min), here = presentAt(g, S.node), isFree = (n) => S.people[n].hurt === 0 && !here.includes(n) && isAbout(g, n) && !isMeeting(g, n) && S.coming?.who !== n && S.sent?.who !== n;
  const near = new Set(castsOf(g).all.filter((c) => c.isHome || isAwake(g, c)).flatMap((c) => c.people.map((p) => p.name)));
  for (const x of Object.keys(S.masks).filter((n) => near.has(n) && isDouble(g, n) && isFree(n))) {
    const rng = random(S.seed, "meeting", slot, x), theirs = g.faction(S.masks[x].heart).members.filter(isFree);
    if (hour < 20 || hour > 22 || !theirs.length || rng() > 0.45) continue;
    const y = rng.pick(theirs), known = [x, ...g.faction(S.masks[x].heart).members, ...g.faction(g.factionOf(x)).members], placeOf = (n) => { const w = whereIs(g, n); return w && (w.at ?? g.ground.door(g.ground.building(w.room ?? w.yard))); };
    // Some nights they are careless, and meet within sight of somebody's window; otherwise by one of their own doors.
    const about = g.castOf(x).people.map((p) => p.name).filter((n) => !known.includes(n) && S.people[n].hurt < 3 && isAbout(g, n)), careless = rng() < 0.6 && about.length ? rng.pick(about) : null;
    const b = careless ? rng.pick(g.castOf(x).buildings.filter((h) => { const d = far(g.ground.door(h), placeOf(careless)); return d > 8 && d < WINDOW; }).concat(g.ground.building(S.people[y].work))) : g.ground.building(S.people[y].work);
    const witness = about.filter((n) => far(placeOf(n), g.ground.door(b)) < WINDOW);
    send(g, x, { at: g.ground.door(b) }, 40); send(g, y, { at: g.ground.door(b) }, 40);
    record(g, { faction: g.factionOf(x), who: x, about: y, building: b.id, kind: "meeting", secret: true, witness: witness.length ? rng.pick(witness) : null, text: g.say.fill(g.story.events.meeting, { x, y, b: the(g, b) }) });
  }
  for (const d of S.deals) {
    if (d.meant !== false || d.sold || S.min - d.min < 4 * 60 || !S.people[d.with]?.work || !isFree(d.with) || !trueSide(g, d.with)) continue;
    // It is done behind a door, by somebody who is really there, and never under the player's nose.
    const b = g.ground.building(S.people[d.with].work), room = g.ground.hall(b).id;
    if (S.node.room && g.ground.building(S.node.room) === b) continue;
    d.sold = true;
    send(g, d.with, { room }, 40);
    record(g, { faction: g.factionOf(d.with), who: d.with, about: null, building: b.id, room, kind: "sold", secret: true, witness: g.faction(trueSide(g, d.with)).members.find((n) => n !== d.with) ?? null, text: g.say.fill(g.story.events.sold, { x: d.with, side: trueSide(g, d.with), you: g.called, what: d.what }) });
  }
  stir(g, slot, near, isFree);
}

/** What is in a letter, or whatever this story's errands are. It exists before anybody thinks of opening it. */
function letterSays(g, f, to) {
  const theirs = g.data.factions.find((o) => o.members.includes(to)), { says } = g.story.errand, kind = f.goal === "oust" && to === f.target ? "oust" : theirs && theirs.name === f.enemy ? "enemy" : theirs && f.enemy ? "ally" : "other";
  return g.say.fill(says[kind], { f: f.name, to, enemy: f.enemy, grudge: f.grudge, wish: wishOf(g, f), you: g.called });
}

const HOUR = 60;
/** How long before a faction comes about the same kind of thing again. */
const AGAIN = { survey: DAY, warning: DAY, demand: 12 * HOUR, help: DAY, letter: 6 * HOUR, thanks: 6 * HOUR, press: DAY, reckoning: 2 * DAY };
/** Nobody goes on asking for ever. Somebody who lets it pass this often is left alone about it. */
const AT_MOST = 2;
/** What is said for the player's ears only. */
export const QUIET = new Set(["letter", "thanks", "demand", "warning"]);
/** News of an insult or a kindness has to reach the others first. */
const WORD_TRAVELS = 2 * HOUR;

/** Hours for a letter to be read and thought about, and for its sender to hear that it came: not the same afternoon. */
export const answerDue = (g, l) => l.delivered + (8 + random(g.S.seed, "answer", l.to, l.from)() * 10) * HOUR;

/** Everybody with the player who is not of this faction, and so should not hear its business. Whoever goes along with the player steps aside, unless it is their enemy's. */
export const company = (g, faction, who = null) => presentAt(g, g.S.node).filter((n) => n !== who && g.factionOf(n) !== faction && !g.person(n).beast && !(isAlong(g.S, n) && (!g.factionOf(n) || g.faction(faction)?.enemy !== g.factionOf(n))));

/** Those a faction could send for a fight. Nobody sends somebody who would only be knocked down. */
const fighters = (g, f) => hands(g, f).filter((n) => mettleOf(g, n) > 0);
/** How long a warning is given to sink in, and how badly off the player may be before it would only be cruelty. */
const SINKS_IN = 6 * HOUR, FIT = 2;
/** A faction that hates the player has warned them, and since then has been crossed again or ignored for a day. */
function isReckoning(g, f, hasHeard, isTime) {
  const { S } = g, state = S.factions[f.name], warned = state.came?.warning;
  return warned !== undefined && hasHeard && isTime("reckoning") && S.wounds < FIT && S.min - warned >= SINKS_IN && ((state.stirred ?? 0) > warned || S.min - warned >= DAY) && fighters(g, f).length > 0;
}

/** What a faction would ask of the player now, or nothing: too soon, not theirs to know yet, or still waiting. */
function askOf(g, f, rng) {
  const { S } = g, state = S.factions[f.name], isHolding = Boolean(g.thingName) && S.carried.includes(g.thingName), theirs = S.letters.filter((l) => l.from === f.name);
  const isTime = (kind) => S.min - (state.came?.[kind] ?? -Infinity) >= AGAIN[kind], hasHeard = S.min - (state.stirred ?? -Infinity) >= WORD_TRAVELS;
  const isOnce = (kind) => (state.times?.[kind] ?? 0) < AT_MOST;
  const say = g.story.visits, words = { f: f.name, target: g.named(f.target), wish: wishOf(g, f).replace(/\.$/, ""), why: f.why.replace(/\.$/, "") };
  // Somebody who came here with no ties, or has shed them, is nobody's business until they make themselves so.
  const isHome = g.castOf(f.name).isHome, isUndecided = g.choiceOf(f.name) && !S.isDone, isInvolved = (isHome && S.ties && !S.isDone) || state.asked > 0 || f.members.some((n) => S.known.members.includes(n)) || state.feel !== 0 || state.suspects || isHolding;
  // Nor of anybody they keep walking away from, unless it is in anger.
  if (!isInvolved || (state.missed >= AT_MOST && state.feel > -2)) return null;
  if (state.asked === 0 && isUndecided && S.ties) return { kind: "survey", text: g.say.fill(say.survey, words) };
  if (feelWithoutSuspicion(g, f.name) <= -2 && isReckoning(g, f, hasHeard, isTime)) return { kind: "reckoning", text: g.say.fill(say.reckoning, words) };
  if (state.feel <= -2) return hasHeard && isTime("warning") ? { kind: "warning", text: g.say.fill(say.warning, words) } : null;
  if (f.goal === "find" && (state.suspects || isHolding) && !state.done && isOnce("demand") && isTime("demand")) return { kind: "demand", text: g.say.fill(say.demand, words) };
  const arrived = theirs.find((l) => l.delivered !== undefined && !l.thanked && S.min >= answerDue(g, l));
  if (arrived && isTime("thanks")) return { kind: "thanks", to: arrived.to, text: g.say.fill(g.story.errand.thanks, { to: arrived.to, first: firstName(arrived.to) }) };
  return errandOf(g, f, rng, theirs, isTime) ?? (isUndecided && S.ties && isOnce("press") && isTime("press") && isTime("survey") && !S.survey[f.name] ? { kind: "press", text: g.say.fill(say.press, words) } : null);
}

/** Something new to ask, unless they are still waiting for the last thing. */
function errandOf(g, f, rng, theirs, isTime) {
  const { S } = g, state = S.factions[f.name];
  // A letter held out and not taken is waited for a day.
  const isOffered = (l) => S.min - (l.min ?? 0) < DAY && Object.values(S.offers).some((list) => list.includes(l.item));
  if (theirs.some((l) => l.delivered === undefined && (S.carried.includes(l.item) || isOffered(l)))) return null;
  if (f.goal === "find" && !state.done) return isTime("help") && (state.times?.help ?? 0) < AT_MOST ? { kind: "help", text: g.say.fill(g.story.visits.help, { f: f.name, target: g.named(f.target) }) } : null;
  // Letters never taken, or taken and laid aside, are an answer too.
  if (theirs.filter((l) => l.delivered === undefined && !S.carried.includes(l.item)).length >= AT_MOST) return null;
  const fresh = g.castOf(f.name).people.filter((p) => !f.members.includes(p.name) && S.people[p.name].hurt < 4 && isAbout(g, p.name) && !theirs.some((l) => l.to === p.name));
  if (!fresh.length || !isTime("letter")) return null;
  const to = rng.pick(fresh).name;
  return { kind: "letter", to, says: letterSays(g, f, to), text: g.say.fill(g.story.errand.ask, { to, f: f.name }) };
}

/** How much money draws a robber, how likely one is in any hour of the dark, and how long before there is another. */
const TEMPTING = 20, LURKS = 0.12, LAY_LOW = 5 * DAY;
/** Alone out of doors at night, with money, the player may be robbed (where it is always dark, still only when others sleep; where it never is, not at all): by somebody real, who fits the story's words and does not like them. */
function robberFor(g) {
  const { S, story } = g;
  if (!story.robbery || isWatchedOver(g) || S.road?.now || !S.node.at || !isLate(S.min) || !isDark(g) || S.coins < TEMPTING || S.wounds >= FIT || S.min < 3 * DAY || S.min - (S.robbedAt ?? -Infinity) < LAY_LOW || presentAt(g, S.node).length) return null;
  const rng = random(S.seed, "robber", Math.floor(S.min / HOUR));
  if (rng() >= LURKS) return null;
  const at = g.spot(), fit = folkNear(g, at).filter((p) => !p.isRoad && !p.beast && isAbout(g, p.name) && S.people[p.name].home && reaches(g, p.name, at, PROWLS) && new RegExp(`\\b(?:${story.robbery.who})\\b`, "i").test(p.role) && S.people[p.name].hurt === 0 && feelFor(g, p.name) <= 0 && mettleOf(g, p.name) > 0);
  return fit.length ? rng.pick(fit).name : null;
}

/** A robber who has not spoken yet thinks better of it if it grows light, or the player is no longer alone in the open. */
export function callOff(g) {
  const { S } = g, c = S.coming;
  if (c?.ask.kind !== "robbery" || (S.node.at && isLate(S.min) && isDark(g) && !presentAt(g, S.node).some((n) => n !== c.who))) return;
  if (c.stage) S.people[c.who].post = null;
  S.coming = null;
}

/** Minutes on foot that people go from home for the player's sake: most, those whose work takes them far, and a robber. Anger doubles it. */
const RANGE = 60, ROVES = 2.5, PROWLS = 45, WINDS = 1.25;
/** How long somebody goes on looking where the player was last seen, how close is found, and how close they may be put right by others. */
const FRESH = 6 * HOUR, FOUND = 60, PUT_RIGHT = 400;
const rangeOf = (g, name, kind) => RANGE * (g.story.folk?.roving && new RegExp(`\\b(?:${g.story.folk.roving})\\b`, "i").test(g.person(name).role) ? ROVES : 1) * (kind === "reckoning" ? 2 : 1);
/** Whether a spot is within so many minutes of somebody, and of where they live or work. */
function reaches(g, name, to, minutes) {
  const one = g.S.people[name], w = whereIs(g, name), most = (minutes * PACE) / WINDS;
  return Boolean(w) && far(spotOf(g, w), to) <= most && [one.home, one.work].some((id) => far(g.ground.building(id).at, to) <= most);
}
/** Notes where the player was last seen by anybody. Nobody can go looking for them anywhere else. */
export function noticePlayer(g, keepsSightings = true, updatesLastSeen = true) {
  if (isAnimal(g)) return;
  const { S } = g, at = g.spot(), isSeen = (name) => { const w = whereIs(g, name); return w && !isUnfree(g, name) && S.people[name].hurt < 3 && ((S.node.room && w.room === S.node.room) || (S.node.at && w.at && far(w.at, at) < FOUND && g.ground.heights.sees(w.at, at, 1.7))); };
  const saw = folkNear(g, at).filter((p) => !p.beast && !isAlong(S, p.name) && isSeen(p.name)).map((p) => p.name);
  if (saw.length && updatesLastSeen) S.lastSeen = { at, min: S.min };
  if (keepsSightings) noteSighting(g, S.node.yard ? presentAt(g, S.node) : saw, at);
}

/** Whoever set out for the player goes on: they get there, are put right, or find nobody and go home. Gives whether they are still on it. */
function onTheWay(g) {
  const { S } = g, c = S.sent, one = S.people[c.who], at = g.spot(), isMet = presentAt(g, S.node).includes(c.who), isThere = S.min >= c.due;
  if (one.hurt || one.leftFor || !visitStillFits(g, c)) { one.errand = null; S.sent = null; return false; }
  // Somebody in the open is found by looking about. Whoever is indoors, or out of sight, has to have been seen going there.
  const isInSight = S.node.at && far(c.to, at) < FOUND && g.ground.heights.sees(c.to, at, 1.7), isKnown = S.lastSeen && far(S.lastSeen.at, at) < 2 && far(c.to, at) < FOUND;
  if (isSuspicionVisit(c) && isLate(S.min)) return true;
  if (isMet || (isThere && (isInSight || isKnown))) {
    const from = c.from; one.errand = null; S.sent = null;
    S.coming = { stage: 0, who: c.who, faction: c.faction, ask: c.ask, isQuiet: c.isQuiet, from };
    return true;
  }
  if (!isThere) return true;
  const { at: seen, min } = S.lastSeen ?? {};
  if (!c.isPutRight && seen && min > c.since && far(c.to, seen) < PUT_RIGHT) { const from = whereIs(g, c.who).at; Object.assign(c, { isPutRight: true, from, to: seen, since: min, due: S.min + setOut(g, c.who, seen) }); return true; }
  stopThere(g, c.who); S.sent = null;
  return false;
}
/** Somebody sets out for where the player was last seen, or is there already. */
function setOff(g, c, seen = g.S.lastSeen) {
  const { S } = g, w = whereIs(g, c.who);
  if (!w || isUnfree(g, c.who)) return;
  const from = spotOf(g, w), to = seen.at, minutes = far(from, to) < FOUND ? 0 : setOut(g, c.who, to);
  if (minutes < 1 && far(to, g.spot()) < FOUND) { S.people[c.who].errand = null; S.coming = { stage: 0, ...c, from }; } else S.sent = { ...c, from, to, since: seen.min, due: S.min + minutes, isPutRight: false };
}

const canCome = (g, p) => !p.beast && !p.isTame && g.S.people[p.name]?.hurt === 0 &&
  isAbout(g, p.name) && !isMeeting(g, p.name);
export const isBloodVisit = (c) => ["blood-demand", "blood-fight"].includes(c?.ask.kind);
export const isNatureVisit = (c) => ["nature-away", "nature-fight"].includes(c?.ask.kind);
export const isRegardVisit = (c) => isNatureVisit(c) || c?.ask.kind === "turn-away" || isBloodVisit(c);
const isFitToHunt = (g) => !g.S.wounds && !g.S.trek && !delvedIn(g);
const canHunt = (g, name) => standsAt(g, name) === HUNTED &&
  regardStep(weightFor(g, name, heardDeeds(g, name).filter((d) => d.what !== "suspected"))) === HUNTED;
export function visitStillFits(g, c) {
  if (isSuspicionVisit(c)) return g.S.people[c.who]?.hurt === 0 && Boolean(canAsk(g, c.who, bodyOf(g, c.ask.event)));
  if (!isRegardVisit(c)) return true;
  if (g.S.people[c.who]?.hurt !== 0) return false;
  if (isNatureVisit(c)) return c.ask.kind === "nature-fight" ? isFitToHunt(g) && natureRegard(g, c.who) >= HUNTED :
    townAt(g, g.spot())?.id === c.ask.town && natureRegard(g, c.who) >= TURNED;
  return isBloodVisit(c) ? isFitToHunt(g) && canHunt(g, c.who) &&
    (c.ask.kind !== "blood-demand" || Boolean(bloodPrice(g, c.who))) : townAt(g, g.spot())?.id === c.ask.town && standsAt(g, c.who) >= TURNED;
}

/** A town can ask the player to leave when they come in. It has no gate to shut. */
export function turnAway(g, before) {
  const { S } = g;
  if (isAnimal(g) || (!(S.ownNature?.known || S.ownNature?.rumours) && (!g.peoples || !S.wrongs?.length)) || S.coming || S.sent || S.foe || S.trek || delvedIn(g)) return;
  const town = townAt(g, g.spot()), day = Math.floor(S.min / DAY);
  if (!town || S.turnedAwayOn === day) return;
  const isNew = town.id !== before?.id;
  const living = town.people.filter((p) => !p.beast && !p.isTame && S.people[p.name]?.hurt < 4);
  const here = presentAt(g, S.node);
  const one = living.find((p) => canCome(g, p) && whereIs(g, p.name) &&
    living.filter((q) => peopleOfPerson(q) === peopleOfPerson(p)).length * 2 >= living.length &&
    (natureRegard(g, p.name) >= TURNED || (isNew && standsAt(g, p.name) >= TURNED)));
  if (!one) return;
  S.turnedAwayOn = day;
  const c = { who: one.name, faction: null, ask: { kind: natureRegard(g, one.name) >= TURNED ? "nature-away" : "turn-away", town: town.id }, isQuiet: false };
  if (here.includes(one.name)) S.coming = { stage: 1, ...c, from: null };
  else setOff(g, c, { at: g.spot(), min: S.min });
}

/** The same walk as a reckoning, with the words and the fight set by the world's violence. */
function hunt(g) {
  const { S } = g, violence = g.made?.draft ? g.made.draft.dials?.violence ?? 0 : 5;
  if ((!(S.ownNature?.known || S.ownNature?.rumours) && (!g.peoples || !S.wrongs?.length)) || !violence || !isFitToHunt(g) || S.min - (S.huntedAt ?? -Infinity) < 2 * DAY) return false;
  const isFight = violence >= 5, at = S.lastSeen.at;
  const one = castsOf(g).all.filter((c) => c.isNear(g.spot())).flatMap((c) => c.people).find((p) =>
    canCome(g, p) && (!isFight || mettleOf(g, p.name) > 0) && (canHunt(g, p.name) || natureRegard(g, p.name) >= HUNTED) &&
    (isFight || bloodPrice(g, p.name)) && reaches(g, p.name, at, rangeOf(g, p.name, "reckoning")));
  if (!one) return false;
  S.huntedAt = S.min;
  setOff(g, { who: one.name, faction: null, ask: { kind: natureRegard(g, one.name) >= HUNTED ? "nature-fight" : isFight ? "blood-fight" : "blood-demand" }, isQuiet: false });
  return true;
}

/** One person who cares goes to ask; the others wait until the player speaks to them. */
function sendQuestion(g) {
  const { S } = g;
  const cases = (S.bodies ?? []).filter((b) => b.event && !b.visitor && b.cleared === undefined && S.min - b.min < 10 * DAY);
  if (!cases.length || S.trek || isLate(S.min)) return false;
  const here = presentAt(g, S.node);
  for (const body of cases) {
    const one = g.data.people.find((p) => canCome(g, p) && S.people[p.name].home &&
      canAsk(g, p.name, body) && caresAbout(g, p.name, body) &&
      reaches(g, p.name, S.lastSeen.at, rangeOf(g, p.name, "suspects")));
    if (!one) continue;
    body.visitor = one.name;
    const c = { who: one.name, faction: null, ask: { kind: "suspects", event: body.event }, isQuiet: false };
    if (here.includes(one.name)) S.coming = { stage: 1, ...c, from: null };
    else setOff(g, c);
    return true;
  }
  return false;
}

/**
 * If it has been quiet, somebody sets out to find the player: they walk to where the player was last seen, are heard, then there.
 * Whoever comes was free to come, and is really gone from wherever they were. Private business waits until there is nobody to overhear.
 */
export function sendSomebody(g) {
  const { S } = g, hour = hourOf(S.min);
  if (S.foe || isAnimal(g)) return;
  // A visitor the player walked away from gives up.
  if (S.coming?.stage === 1 && !S.coming.hushed && !presentAt(g, S.node).includes(S.coming.who)) passBy(g);
  // Nobody goes looking for the player under the ground.
  if (delvedIn(g)) return;
  if (S.coming && !visitStillFits(g, S.coming)) passBy(g);
  const c = S.coming;
  if (c?.hushed) return followUp(g, c);
  if (!c && S.sent && onTheWay(g)) return;
  const robber = c || S.sent ? null : robberFor(g);
  if (robber) { const from = whereIs(g, robber); S.robbedAt = S.min; S.coming = { stage: 0, who: robber, faction: null, ask: { kind: "robbery", text: g.story.robbery.ask }, isQuiet: false, from: from ? spotOf(g, from) : null }; return; }
  if (c || S.quiet < PATIENCE || hour < 6 || hour >= 23 || !S.lastSeen || S.min - S.lastSeen.min > FRESH) return;
  if (sendQuestion(g) || hunt(g)) return;
  // Whoever has something of their own to settle with the player comes before anybody's errands, and only once.
  const own = aggrieved(g, (n) => S.people[n].hurt === 0 && S.people[n].home && isAbout(g, n) && !isMeeting(g, n) && reaches(g, n, S.lastSeen.at, rangeOf(g, n, "reckoning")));
  if (own) {
    own.turned.came = true;
    if (presentAt(g, S.node).includes(own.who)) S.coming = { stage: 1, who: own.who, faction: null, ask: own.ask, isQuiet: false, from: null };
    else setOff(g, { who: own.who, faction: null, ask: own.ask, isQuiet: false });
    return;
  }
  const rng = random(S.seed, "visit", S.turn, S.min), all = castsOf(g).all.filter((x) => x.isNear(S.lastSeen.at)).flatMap((x) => x.factions), asks = new Map(all.map((f) => [f, askOf(g, f, rng)]));
  const fit = new Map(all.map((f) => { const a = asks.get(f); return [f, a ? (a.kind === "reckoning" ? fighters(g, f) : hands(g, f)).filter((n) => reaches(g, n, S.lastSeen.at, rangeOf(g, n, a.kind))) : []]; }));
  const able = all.filter((f) => { const a = asks.get(f); return fit.get(f).length && !((QUIET.has(a.kind) || a.kind === "reckoning") && company(g, f.name).length); });
  if (!able.length) return;
  const weight = (f) => 1 + Math.abs(S.factions[f.name].feel) + (S.factions[f.name].suspects ? 3 : 0) + (S.factions[f.name].asked ? 0 : 1.5);
  let at = rng() * able.reduce((n, f) => n + weight(f), 0);
  const f = able.find((o) => (at -= weight(o)) < 0) ?? able[0], ask = asks.get(f), who = rng.pick(fit.get(f));
  setOff(g, { who, faction: f.name, ask, isQuiet: QUIET.has(ask.kind) });
}

/** The player has walked away from somebody who came to find them. That is an answer, and it is remembered. */
export function passBy(g) { const { S } = g, state = S.factions[S.coming.faction]; if (state) state.missed = (state.missed ?? 0) + 1; S.coming = null; }

/** Somebody who only asked for a word apart comes after the player once they are alone, or gives up for now. */
function followUp(g, c) {
  const { S } = g, isHere = presentAt(g, S.node).includes(c.who), isAlone = !company(g, c.faction, c.who).length;
  if (S.min > c.until) { passBy(g); return; }
  if (!isAlone) return;
  if (isHere) { c.hushed = false; return; }
  const { who, faction, ask, isQuiet } = c;
  S.coming = null;
  if (S.lastSeen && S.min - S.lastSeen.min <= FRESH && reaches(g, who, S.lastSeen.at, rangeOf(g, who, ask.kind))) setOff(g, { who, faction, ask, isQuiet });
}

/** Moves the clock on, letting factions act as it passes. Stops early, if asked, once there is news. */
export function advance(g, minutes, stopsForNews = false, staysPut = stopsForNews) {
  if (!g.S.ownNature || !g.S.isPlaying) return advanceClock(g, minutes, stopsForNews, staysPut);
  return natureClock(g, minutes, (n, isLost) => advanceClock(g, n, !isLost && stopsForNews, staysPut && !isLost),
    (node) => g.arrive(node, 0), () => {
      const { S } = g;
      if (S.foe) standDown(g);
      if (S.coming) { S.people[S.coming.who].post = null; passBy(g); }
    });
}

function advanceClock(g, minutes, stopsForNews, staysPut) {
  const { S } = g, end = S.min + minutes;
  const clockwork = () => {
    if (staysPut && S.isPlaying) noticePlayer(g, true, false);
    deathsOn(g, staysPut);
  };
  const isFoundBy = (until) => {
    for (let due = nextDiscovery(S, until); due !== Infinity; due = nextDiscovery(S, until)) {
      S.min = due;
      clockwork();
      if (stopsForNews && S.pending.length) return true;
    }
    return false;
  };
  // Whoever is on their way arrives when they arrive, and not when the player has finished waiting.
  const isMetBy = (until) => { 
    // Put right at most once, so twice is as often as anybody can arrive. In a fight, or while somebody else waits for a word, they are not seen to at all.
    for (let i = 0; i < 2 && stopsForNews && S.sent && S.sent.due <= until; i++) { if (isFoundBy(S.sent.due)) return true; S.min = Math.max(S.min, S.sent.due); clockwork(); sendSomebody(g); if (S.coming && !S.coming.hushed) return true; }
    return false;
  };
  const step = S.night ? 30 : SLOT;
  for (let next = (Math.floor(S.min / step) + 1) * step; next <= end; next += step) {
    if (isMetBy(next) || isFoundBy(next)) return;
    S.min = next;
    tendNatures(g);
    if (next % SLOT) { if (stopsForNews && (S.pending.length || S.coming?.ask.kind === "beast")) return; continue; }
    let isHeard = false; greatOn(g); clockwork();
    for (const one of Object.values(S.people)) if (one.hurt && one.hurt < 4 && one.healsAt <= S.min) one.hurt = 0;
    move(g, next / SLOT);
    if (S.isPlaying) { serve(g, next / SLOT); isHeard = meetBelow(g); }
    if (!stopsForNews) continue;
    S.quiet++;
    sendSomebody(g);
    if (isHeard || S.pending.length || (S.coming && !S.coming.hushed)) return;
  }
  if (isMetBy(end) || isFoundBy(end)) return;
  S.min = end; greatOn(g); clockwork();
}

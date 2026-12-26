// What factions do when nobody is asking. Code picks a move, rolls for it, and writes down what
// happened as a plain fact. Nothing is decided in advance, so there is no plan to leak.
import { random } from "../../walkable-tests/world/src/geometry.js";
import { far } from "./ground.mjs";
import { isDouble, trueSide } from "./masks.mjs";
import { DAY, firstName, hourOf, presentAt, send, spotOf, whereIs } from "./people.mjs";

export const SLOT = 120, STEPS = 5, STAY = 150, SEARCHED = 6;
export const PATIENCE = 3;
const NEAR = 45, CARRIES = 400;
/** How far off somebody may see a meeting from, in the street or at a window. */
const WINDOW = 90;

export function newFactions(data, ground, seed) {
  const rng = random(seed, "factions"), spots = ground.hidingPlaces().filter((h) => h.hard < 3);
  const spot = rng.pick(spots.length ? spots : ground.hidingPlaces());
  const others = rng.shuffle(ground.buildings.filter((b) => b.id !== spot.building && b.ground !== "heath")).slice(0, SEARCHED - 1).map((b) => b.id);
  others.splice(rng.whole(3, SEARCHED - 1), 0, spot.building);
  const seeker = data.factions.find((f) => f.goal === "find");
  const elders = data.people.filter((p) => !seeker.members.includes(p.name));
  return {
    factions: Object.fromEntries(data.factions.map((f) => [f.name, { progress: 0, feel: 0, done: false, asked: 0, came: {}, suspects: false, order: f.goal === "find" ? others : null }])),
    thing: { room: spot.room, how: spot.how, hard: spot.hard, holder: null, found: false },
    lore: { who: rng.pick(elders).name, building: spot.building, told: false },
  };
}

/** The building a faction is concerned with, if its goal has one. */
export function targetOf(g, f) {
  if (f.goal === "hold" || f.goal === "grow") return g.ground.ofKind(f.target)[0];
  if (f.goal === "oust") return g.ground.building(g.S.people[f.target].work);
  return g.ground.building(g.S.factions[f.name].order[g.S.factions[f.name].progress % SEARCHED]);
}

const the = (b) => `the ${b.kind}`;
/** Whoever lives or works there and is not one of `not`. */
const occupant = (g, b, not = []) => g.data.people.map((p) => p.name).find((n) => !not.includes(n) && !g.S.people[n].leftFor && g.S.people[n].hurt < 4 && [g.S.people[n].work, g.S.people[n].home].includes(b.id));

/** Each step: what happened, and optionally a mark it leaves. `loud` means people talk about it. */
const STEPS_OF = {
  hold: [
    ({ x, b }) => ({ text: `${x} walked round ${b} twice, counting its windows and writing in a little book`, loud: false }),
    ({ x, b, f, who }) => ({ text: who ? `${x} leaned on ${who} to hand over the key of ${b} to ${f}` : `${x} stood outside ${b} telling everybody that it belongs to ${f}`, loud: true, about: who }),
    ({ x, b, f, sign }) => ({ text: `${x} fixed ${sign} to the door of ${b}, as the sign of ${f}`, loud: true, mark: `on the door hangs ${sign}` }),
    ({ x, b, f }) => ({ text: `${x} carried a chest and a stool into ${b} in the name of ${f}, and stayed`, loud: true, mark: `somebody has moved in: a strange chest and stool stand just inside the door` }),
    ({ x, b, f }) => ({ text: `${f} took over ${b}; ${x} now keeps its door by day`, loud: true, mark: `the door is kept, and a new hasp has been screwed on` }),
  ],
  oust: [
    ({ x, who }) => ({ text: `${x} went from door to door saying that ${who} cheats honest people`, loud: true, about: who }),
    ({ x, b, who, sign }) => ({ text: `${x} left ${sign} and the word OUT at ${b}, where ${who} works`, loud: true, about: who, mark: `the word OUT has been daubed here, with ${sign}` }),
    ({ x, who, f }) => ({ text: `${x} told everybody that whoever sells ${who} so much as an egg will answer to ${f}`, loud: true, about: who }),
    ({ x, b, who }) => ({ text: `${x} broke the shutters at ${b}, and ${who} spent the night with a poker across the knees`, loud: true, about: who, mark: "the shutters are smashed, and the splinters are fresh" }),
    ({ b, who, f, to }) => ({ text: `${who} gave in to ${f}, packed a handcart and left ${b} for ${to}`, loud: true, about: who, mark: "the place has been cleared out in a hurry; cart ruts lead away" }),
  ],
  grow: [
    ({ x, b }) => ({ text: `${x} measured the ground beside ${b} with a knotted string`, loud: false, mark: "four fresh pegs and a knotted string mark out a plot beside it" }),
    ({ x, b, f, neighbour }) => ({ text: `${x} made ${neighbour} pay double at ${b}, for the good of ${f}`, loud: true, about: neighbour }),
    ({ x, b }) => ({ text: `${x} had a cartload of dressed stone tipped out beside ${b}`, loud: true, mark: "a heap of new dressed stone lies beside it" }),
    ({ x, b }) => ({ text: `${x} hung a chain across the way at ${b}`, loud: true, mark: "a heavy chain now hangs across the way here" }),
    ({ b, f }) => ({ text: `everybody who passes ${b} now pays ${f}, who are getting rich on it`, loud: true, mark: "a board lists new charges, and the paint is still wet" }),
  ],
};
const NOISE = { step: "voices, and something being knocked about", search: "furniture being dragged and drawers tipped out", failed: "a sharp quarrel, then a slammed door", brawl: "shouting and blows", meeting: "low voices", sold: "low voices" };

/** Writes down a fact, leaves its mark, and notices whether the player is near enough to see or hear it. */
export function record(g, e) {
  const { S, ground } = g, b = ground.building(e.building);
  const event = { n: S.events.length + 1, min: S.min, loud: false, about: null, faction: null, heard: null, ...e };
  delete event.mark;
  event.about ??= null;
  S.events.push(event);
  if (e.mark) S.marks.push({ building: b.id, room: e.room ?? null, text: e.mark, event: event.n, noticed: false });
  if (!S.isPlaying || e.who === "you") return event;
  const gap = far(spotOf(g, S.node), ground.door(b)), isInside = S.node.room && ground.building(S.node.room).id === b.id;
  const isSeen = e.room ? S.node.room === e.room : S.node.at && gap < NEAR && ground.heights.sees(S.node.at, ground.door(b), 2);
  if (isSeen) S.pending.push({ event: event.n, how: "seen", key: S.key });
  else if (isInside || (event.loud && gap < CARRIES)) S.pending.push({ event: event.n, how: "heard", key: S.key, noise: NOISE[e.kind] });
  return event;
}

/** Members free to act: well, still about, and not standing in front of the player. */
function hands(g, f) {
  const here = presentAt(g, g.S.node);
  return f.members.filter((n) => g.S.people[n].hurt === 0 && !here.includes(n) && g.S.coming?.who !== n);
}

function hurtSomebody(g, name, by) {
  const one = g.S.people[name];
  one.hurt = Math.min(by, one.hurt + 1);
  one.healsAt = g.S.min + 2 * 1440;
}

function takeStep(g, f, x, rng) {
  const { S, ground, data } = g, state = S.factions[f.name], b = targetOf(g, f), who = f.goal === "oust" ? f.target : occupant(g, b, f.members);
  send(g, x, { at: ground.door(b) }, STAY);
  const base = { faction: f.name, who: x, building: b.id };
  // Somebody who serves another side sees to it that more goes wrong.
  if (rng() > (isDouble(g, x) ? 0.4 : 0.72)) {
    const isHurt = rng() < 0.25;
    if (isHurt) hurtSomebody(g, x, 1);
    record(g, { ...base, kind: "failed", loud: true, about: who, text: `${S.people[x].work === b.id ? `${x} tried to press the claims of ${f.name} at ${the(b)} and was shouted down by the carters` : `${x} came to ${the(b)} on the business of ${f.name} and was sent off${who && who !== x ? ` by ${who}` : ""}`}${isHurt ? ", with a cut head to show for it" : ""}` });
    return;
  }
  const refuge = ground.buildings.find((h) => ["ruined watchtower", "forest shrine", "woodcutter's lodge"].includes(h.kind) && h.id !== b.id && !occupant(g, h)) ?? ground.building(S.people[x].home);
  const neighbour = rng.pick(data.people.filter((p) => !f.members.includes(p.name))).name;
  const step = STEPS_OF[f.goal][state.progress]({ x, b: the(b), f: f.name, who, sign: f.sign, neighbour, to: the(refuge) });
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
  const isHere = room.id === S.thing.room && !S.thing.found && !S.thing.holder, base = { faction: f.name, who: x, building: b.id, room: room.id, kind: "search" };
  state.progress++;
  if (isHere) {
    S.thing.holder = x;
    state.done = true;
    record(g, { ...base, loud: false, mark: `the ${room.kind} has been turned over, and something small was prised out from where it lay hidden`, text: `${x} found ${f.target} in the ${room.kind} of ${the(b)} and took it away under a coat` });
    return;
  }
  if (room.id === S.thing.room) state.suspects = true;
  record(g, { ...base, loud: S.min % 3 !== 0, about: occupant(g, b, f.members), mark: `everything in the ${room.kind} has been pulled about, as if somebody was hunting for something`, text: `${x} turned over the ${room.kind} of ${the(b)}, looking for something, and left with nothing` });
}

function brawl(g, f, x, enemy, rng) {
  const y = rng.pick(hands(g, enemy)), b = g.ground.building(g.S.people[y].work), loser = rng() < 0.5 ? x : y;
  send(g, x, { at: g.ground.door(b) }, STAY);
  send(g, y, { at: g.ground.door(b) }, STAY);
  hurtSomebody(g, loser, 1);
  const state = g.S.factions[enemy.name], isSetBack = loser === y && state.progress > 0 && !state.done && enemy.goal !== "find";
  if (isSetBack) state.progress--;
  record(g, { faction: f.name, who: x, about: y, building: b.id, kind: "brawl", loud: true, mark: "the ground is scuffed, and there is a little blood on the stones", text: `${x} and ${y} came to blows outside ${the(b)} over the quarrel between ${f.name} and ${enemy.name}; ${loser} came off worse${isSetBack ? `, and ${enemy.name} have been set back by it` : ""}` });
}

/** One faction's turn to act. Called by the clock every two hours, in rotation. */
export function move(g, slot) {
  const { S, data } = g, rng = random(S.seed, "move", slot), f = data.factions[slot % data.factions.length], state = S.factions[f.name], hour = hourOf(S.min);
  const isNight = hour >= 22 || hour < 6, free = hands(g, f), enemy = data.factions.find((o) => o.name === f.enemy);
  if (!free.length || (isNight && f.goal !== "find")) return;
  const x = rng.pick(free), isGoalOpen = !state.done && (f.goal === "find" ? state.progress < SEARCHED : S.people[f.target]?.hurt !== 4);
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
  const { S, data } = g, hour = hourOf(S.min), here = presentAt(g, S.node), isFree = (n) => S.people[n].hurt === 0 && !here.includes(n) && S.coming?.who !== n;
  for (const x of Object.keys(S.masks).filter((n) => isDouble(g, n) && isFree(n))) {
    const rng = random(S.seed, "meeting", slot, x), theirs = g.faction(S.masks[x].heart).members.filter(isFree);
    if (hour < 20 || hour > 22 || !theirs.length || rng() > 0.45) continue;
    const y = rng.pick(theirs), known = [x, ...g.faction(S.masks[x].heart).members, ...g.faction(g.factionOf(x)).members], placeOf = (n) => { const w = whereIs(g, n); return w && (w.at ?? g.ground.door(g.ground.building(w.room ?? w.yard))); };
    // Some nights they are careless, and meet within sight of somebody's window; otherwise by one of their own doors.
    const about = data.people.map((p) => p.name).filter((n) => !known.includes(n) && S.people[n].hurt < 3), careless = rng() < 0.6 && about.length ? rng.pick(about) : null;
    const b = careless ? rng.pick(g.ground.buildings.filter((h) => { const d = far(g.ground.door(h), placeOf(careless)); return d > 8 && d < WINDOW; }).concat(g.ground.building(S.people[y].work))) : g.ground.building(S.people[y].work);
    const witness = about.filter((n) => far(placeOf(n), g.ground.door(b)) < WINDOW);
    send(g, x, { at: g.ground.door(b) }, 40); send(g, y, { at: g.ground.door(b) }, 40);
    record(g, { faction: g.factionOf(x), who: x, about: y, building: b.id, kind: "meeting", secret: true, witness: witness.length ? rng.pick(witness) : null, text: `${x} met ${y} outside ${the(b)} after dark, and each of them looked round first to see that nobody was watching` });
  }
  for (const d of S.deals) {
    if (d.meant !== false || d.sold || S.min - d.min < 4 * 60 || !isFree(d.with) || !trueSide(g, d.with)) continue;
    // It is done behind a door, by somebody who is really there, and never under the player's nose.
    const b = g.ground.building(S.people[d.with].work), room = g.ground.hall(b).id;
    if (S.node.room && g.ground.building(S.node.room) === b) continue;
    d.sold = true;
    send(g, d.with, { room }, 40);
    record(g, { faction: g.factionOf(d.with), who: d.with, about: null, building: b.id, room, kind: "sold", secret: true, witness: g.faction(trueSide(g, d.with)).members.find((n) => n !== d.with) ?? null, text: `${d.with} told ${trueSide(g, d.with)} what had been agreed in private with ${g.called}: "${d.what}"` });
  }
}

/** What is in a sealed letter. It exists before anybody thinks of opening it. */
function letterSays(g, f, to) {
  const theirs = g.data.factions.find((o) => o.members.includes(to));
  if (f.goal === "oust" && to === f.target) return `Be gone by the month's end, and nobody will ask what became of the double tolls. Stay, and everybody will. ${f.name}.`;
  if (theirs?.name === f.enemy) return `We know what you have been about. Leave off, and we will say no more of this: "${f.grudge}" ${f.name}.`;
  if (theirs) return `Your people and ours have the same trouble with ${f.enemy}. Speak for us to the surveyor, and we shall speak for you. ${f.name}.`;
  return `You are in nobody's pocket, so you will be believed. Tell the surveyor what we have told you: ${f.survey} ${f.name}.`;
}

const HOUR = 60;
/** How long before a faction comes about the same kind of thing again. */
const AGAIN = { survey: DAY, warning: DAY, demand: 12 * HOUR, help: DAY, letter: 6 * HOUR, thanks: 6 * HOUR, press: DAY };
/** What is said for the player's ears only. */
export const QUIET = new Set(["letter", "thanks", "demand", "warning"]);
/** News of an insult or a kindness has to reach the others first. */
const WORD_TRAVELS = 2 * HOUR;

/** Hours for a letter to be read and thought about, and for its sender to hear that it came: not the same afternoon. */
export const answerDue = (g, l) => l.delivered + (8 + random(g.S.seed, "answer", l.to, l.from)() * 10) * HOUR;

/** Everybody with the player who is not of this faction, and so should not hear its business. */
export const company = (g, faction, who = null) => presentAt(g, g.S.node).filter((n) => n !== who && g.factionOf(n) !== faction);

/** What a faction would ask of the surveyor now, or nothing: too soon, not theirs to know yet, or still waiting. */
function askOf(g, f, rng) {
  const { S } = g, state = S.factions[f.name], isHolding = S.carried.includes(g.thingName), theirs = S.letters.filter((l) => l.from === f.name);
  const isTime = (kind) => S.min - (state.came?.[kind] ?? -Infinity) >= AGAIN[kind], hasHeard = S.min - (state.stirred ?? -Infinity) >= WORD_TRAVELS;
  if (state.asked === 0) return { kind: "survey", text: `to put the case of ${f.name} about the new map. They want this: ${f.survey.replace(/\.$/, "")}. Their reason: ${f.why.replace(/\.$/, "")}` };
  if (state.feel <= -2) return hasHeard && isTime("warning") ? { kind: "warning", text: `to warn the player that ${f.name} have had enough of their meddling, and that they should leave the parish` } : null;
  if (f.goal === "find" && (state.suspects || isHolding) && !state.done && isTime("demand")) return { kind: "demand", text: `because ${f.name} think the player has ${f.target}; they want it, and will ask politely once` };
  const arrived = theirs.find((l) => l.delivered !== undefined && !l.thanked && S.min >= answerDue(g, l));
  if (arrived && isTime("thanks")) return { kind: "thanks", to: arrived.to, text: `to thank the player for taking the letter to ${arrived.to}. They have only heard that it came, and wonder whether ${firstName(arrived.to)} said anything; they do not expect an answer in writing` };
  return errandOf(g, f, rng, theirs, isTime) ?? (isTime("press") && isTime("survey") && !S.survey[f.name] ? { kind: "press", text: `to hear whether the player has decided about what ${f.name} asked of the new map` } : null);
}

/** Something new to ask, unless they are still waiting for the last thing. */
function errandOf(g, f, rng, theirs, isTime) {
  const { S } = g, state = S.factions[f.name];
  // A letter held out and not taken is waited for a day.
  const isOffered = (l) => S.min - (l.min ?? 0) < DAY && Object.values(S.offers).some((list) => list.includes(l.item));
  if (theirs.some((l) => l.delivered === undefined && (S.carried.includes(l.item) || isOffered(l)))) return null;
  if (f.goal === "find" && !state.done) return isTime("help") ? { kind: "help", text: `to ask, on behalf of ${f.name}, whether the player has come across ${f.target} on their rounds, and to promise a good turn for it` } : null;
  const fresh = g.data.people.filter((p) => !f.members.includes(p.name) && S.people[p.name].hurt < 4 && !theirs.some((l) => l.to === p.name));
  if (!fresh.length || !isTime("letter")) return null;
  const to = rng.pick(fresh).name;
  return { kind: "letter", to, says: letterSays(g, f, to), text: `to ask the player to carry a sealed letter to ${to}, for ${f.name}, and to say nothing about it` };
}

/**
 * If it has been quiet, somebody comes to find the player: first heard, then there. Whoever comes was
 * free to come, and is really gone from wherever they were. Private business waits until there is nobody to overhear.
 */
export function sendSomebody(g) {
  const { S, data } = g, hour = hourOf(S.min);
  // A visitor the player walked away from gives up.
  if (S.coming?.stage === 1 && !S.coming.hushed && !presentAt(g, S.node).includes(S.coming.who)) S.coming = null;
  const c = S.coming;
  if (c?.hushed) return followUp(g, c);
  if (c || S.quiet < PATIENCE || hour < 6 || hour >= 23) return;
  const rng = random(S.seed, "visit", S.turn, S.min), asks = new Map(data.factions.map((f) => [f, askOf(g, f, rng)]));
  const able = data.factions.filter((f) => { const a = asks.get(f); return a && hands(g, f).length && !(QUIET.has(a.kind) && company(g, f.name).length); });
  if (!able.length) return;
  const weight = (f) => 1 + Math.abs(S.factions[f.name].feel) + (S.factions[f.name].suspects ? 3 : 0) + (S.factions[f.name].asked ? 0 : 1.5);
  let at = rng() * able.reduce((n, f) => n + weight(f), 0);
  const f = able.find((o) => (at -= weight(o)) < 0) ?? able[0], who = rng.pick(hands(g, f)), from = whereIs(g, who), ask = asks.get(f);
  S.coming = { stage: 0, who, faction: f.name, ask, isQuiet: QUIET.has(ask.kind), from: from ? spotOf(g, from) : null };
}

/** Somebody who only asked for a word apart comes after the player once they are alone, or gives up for now. */
function followUp(g, c) {
  const { S } = g, isHere = presentAt(g, S.node).includes(c.who), isAlone = !company(g, c.faction, c.who).length;
  if (S.min > c.until) { S.coming = null; return; }
  if (!isAlone) return;
  const from = whereIs(g, c.who);
  if (isHere) c.hushed = false;
  else if (from) Object.assign(c, { hushed: false, stage: 0, from: spotOf(g, from) });
  else S.coming = null;
}

/** Moves the clock on, letting factions act as it passes. Stops early, if asked, once there is news. */
export function advance(g, minutes, stopsForNews = false) {
  const { S } = g, end = S.min + minutes;
  for (let next = (Math.floor(S.min / SLOT) + 1) * SLOT; next <= end; next += SLOT) {
    S.min = next;
    for (const one of Object.values(S.people)) if (one.hurt && one.hurt < 4 && one.healsAt <= S.min) one.hurt = 0;
    move(g, next / SLOT);
    if (S.isPlaying) serve(g, next / SLOT);
    if (!stopsForNews) continue;
    S.quiet++;
    sendSomebody(g);
    if (S.pending.length || (S.coming && !S.coming.hushed)) return;
  }
  S.min = end;
}

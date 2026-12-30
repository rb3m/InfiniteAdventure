// What a people has heard of the player. The deed is kept once; what it means is worked out for whoever is asked.
import { toBox, toSegment } from "../../walkable-tests/world/src/geometry.js";
import { feelingOf, NOTHING } from "./bonds.mjs";
import { DAY, hasHeardDeed } from "./people.mjs";
import { zoneOf } from "./zones.mjs";

const FOUND = 60, VICTIM_TELLS = 120, FADES = 10, PRICE_AGAIN = 5, MORNING = 7 * 60, ONE_DEED = 3 * DAY;
export const HUMAN = "human";
export const peopleOfPerson = (p) => p?.people ?? HUMAN;
const isFolk = (p) => p && !p.beast && !p.isTame;
const ownFeel = (g, name) => g.S.people[name]?.feel ?? 0;
export const isFriend = (g, name) => ownFeel(g, name) >= 2;

function foundAt(g, s) {
  if (s.building?.isDelve && g.S.node.room) return null;
  const { buildings, ways } = g.ground.around(s.at);
  const byWays = ways.some((w) => w.points.some((b, i) => i && toSegment(s.at, w.points[i - 1], b).away <= FOUND + w.width / 2));
  if (g.S.node.room || buildings.some((b) => !b.isDelve && toBox(b, s.at) <= FOUND) || byWays) {
    // By seven in the morning, whichever morning comes next.
    return Math.ceil((g.S.min + 1 - MORNING) / DAY) * DAY + MORNING;
  }
  return null;
}

export function rememberDeed(g, s, about, what, weight, event = null) {
  if (!g.peoples || !weight || !isFolk(g.person(about))) return;
  const { S } = g, min = S.min, isDeath = what === "killed";
  const saw = s.people.map((id) => s.ids[id].name).filter((n) => n !== about && S.people[n]?.hurt < 3 && isFolk(g.person(n)));
  const knownFrom = saw.length ? min : isDeath ? foundAt(g, s) : min + VICTIM_TELLS;
  (S.wrongs ??= []).push({ people: peopleOfPerson(g.person(about)), about, what, weight, at: [...s.at], zone: zoneOf(S), min, saw, knownFrom, event });
}

export function heardDeeds(g, name) {
  if (!g.peoples || !g.S.wrongs?.length) return [];
  const p = g.person(name);
  if (!isFolk(p)) return [];
  return g.S.wrongs.filter((d) => d.people === peopleOfPerson(p) && hasHeardDeed(g, name, d) &&
    (d.what === "paid" || feelingOf(g, name, d.about) > 4));
}

/** Nobody can be killed but who lies senseless already. To whoever has heard of the killing, that and the beating before it are one deed. */
const isPartOfKilling = (d, deeds) => d.what === "beaten" && deeds.some((k) => k.what === "killed" && k.about === d.about && k.min >= d.min && k.min - d.min < ONE_DEED);

/** Time wears the bad down together. A kindness can finish what time cannot. */
export function weightFor(g, name, deeds = heardDeeds(g, name)) {
  let bad = 0, good = 0, faded = 0, last = null;
  const left = () => Math.max(0, bad - faded - good);
  const daysPass = (min) => {
    if (last === null) return;
    const ticks = Math.floor((min - last) / (FADES * DAY));
    faded = Math.min(Math.floor(bad / 2), faded + ticks);
    last += ticks * FADES * DAY;
  };
  for (const d of deeds.filter((x) => !isPartOfKilling(x, deeds))) {
    daysPass(d.min);
    if (d.weight > 0) {
      last ??= d.min;
      bad += d.weight;
    } else good -= d.weight;
    // Once a blood price clears the old weight, the clock starts again with the next wrong.
    if (d.what === "paid" && !left()) {
      good -= bad - faded;
      bad = faded = 0;
      last = null;
    }
  }
  daysPass(g.S.min);
  return left();
}

export const CLEAR = 0, WARY = 1, SHUT = 2, TURNED = 3, HUNTED = 4;
export const steps = ["clear", "wary", "shut", "turned", "hunted"];
export const stepOf = (n) => n >= 15 ? HUNTED : n >= 10 ? TURNED : n >= 6 ? SHUT : n >= 3 ? WARY : CLEAR;
export const standsAt = (g, name) => isFriend(g, name) ? CLEAR : stepOf(weightFor(g, name));

// The old limits on trade, lessons, work and company already turn somebody down at -2.
export function feelFor(g, name) {
  const feel = ownFeel(g, name), step = standsAt(g, name);
  if (step >= SHUT) return Math.max(-3, Math.min(-2, feel - 1));
  return step === WARY ? Math.max(-3, feel - 1) : feel;
}

/** A wound is still the same one after a turn has passed, even if the fight ended. */
export function markBlow(g, name, isSent) {
  if (!g.peoples || !isFolk(g.person(name))) return;
  const one = g.S.people[name];
  one.playerBlow = { healsAt: one.healsAt, isSent };
}
export const playerBlow = (g, name) => {
  const one = g.S.people[name];
  return g.peoples && one.playerBlow && one.playerBlow.healsAt === one.healsAt ? one.playerBlow : null;
};

export function bloodPrice(g, name) {
  if (!g.peoples || !g.trade || !(g.S.people[name]?.hurt < 3)) return null;
  const points = weightFor(g, name);
  if (!points) return null;
  const people = peopleOfPerson(g.person(name)), last = g.S.wrongs.findLast((d) => d.people === people && d.what === "paid");
  if (last && g.S.min - last.min < PRICE_AGAIN * DAY) return null;
  return { points, sum: points * g.trade.coin.peace };
}

export function deedWords(g, name, d) {
  const isKnown = name === d.about || feelingOf(g, name, d.about) !== NOTHING ||
    (g.S.people[d.about]?.home && g.castOf(name) === g.castOf(d.about));
  const who = isKnown ? d.about : d.people === peopleOfPerson(g.person(name)) ? "somebody of their people" : "somebody";
  if (d.what === "paid") return "the player paid the blood price";
  if (d.what === "tended") return `the player tended ${who} when they were badly hurt`;
  if (d.what === "beaten") return `the player beat ${who} senseless`;
  return `the player killed ${who}${d.weight === 1 ? " after they had come for a fight and been beaten senseless" : ", who had not come for a fight"}`;
}

// A question is acknowledged through the same tell change that marks other news as told.
export const askKey = (d) => JSON.stringify([d.zone, d.min, d.about, d.what]);
export const hasAsked = (g, name, d) => g.S.regardAsked?.[d.zone]?.[name]?.includes(askKey(d));
export function askedAbout(g, name, deeds) {
  if (!deeds.length) return;
  const by = ((g.S.regardAsked ??= {})[zoneOf(g.S)] ??= {}), asked = by[name] ??= [];
  for (const d of deeds) if (!asked.includes(askKey(d))) asked.push(askKey(d));
}

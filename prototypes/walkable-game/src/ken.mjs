// What people know of each other's comings and goings. The game always knows where everybody is; people do not. Whoever is asked after
// somebody says what they can see from where they stand, or where they would look at this hour, or that they have no idea.
import { feelingOf, isDearTo, knowsDead } from "./bonds.mjs";
import { bearing, far } from "./ground.mjs";
import { isNamedIn } from "./words.mjs";
import { firstName, knowsOf, placeAt, spotOf, whereIs } from "./people.mjs";

/** How far off one can make somebody out, by day and in the dark, and how many people asked after at once are looked into. */
const MADE_OUT = 90, IN_THE_DARK = 20, AT_ONCE = 2, FRIENDLY = 11;

/** Whoever the player's words name, that is not standing here: [name]. A name that several share means those the player knows, if any. */
export function askedAfter(g, s) {
  const { S } = g, words = g.reads.fold(s.words ?? "").toLowerCase(); if (!words) return [];
  const here = s.people.map((id) => s.ids[id].name), isIn = (n) => isNamedIn(words, g.reads.fold(n).toLowerCase());
  const all = g.data.people.filter((p) => !p.beast && !here.includes(p.name) && S.people[p.name] && isIn(firstName(p.name))), full = all.filter((p) => isIn(p.name)), known = all.filter((p) => S.known.people.includes(p.name));
  return (full.length ? full : known.length ? known : all).slice(0, AT_ONCE).map((p) => p.name);
}

/** What somebody would say of where another is, for the game master: what they see, what they expect, or nothing. */
export function whereabouts(g, s, name, other) {
  const { S, ground } = g, one = S.people[other], me = S.people[name], w = whereIs(g, other), at = spotOf(g, S.node), mine = whereIs(g, name)?.at;
  const isElsewhere = me.roams || g.castOf(name) !== g.castOf(other);
  if (isElsewhere && !S.events.some((e) => e.kind === "found-dead" && e.about === other && knowsOf(g, name, e))) return `does not know ${other}, and cannot say where they might be`;
  if (one.hurt >= 4) return knowsDead(g, name, other) ? `knows that ${other} is dead` : `has not seen ${other} lately, and wonders at it`;
  if (S.node.at && mine && w?.at && far(mine, w.at) < (s.isDark ? IN_THE_DARK : MADE_OUT) && ground.heights.sees(mine, w.at, 1.7)) return `can see ${other} from here, {${s.put("e", { cls: "noise", where: `to the ${bearing(at, w.at)}` })}}${w.isWalking ? ", on their way somewhere" : ""}`;
  const isClose = one.home === me.home || one.work === me.work || isDearTo(g, name, other) || feelingOf(g, name, other) >= FRIENDLY || (g.factionOf(name) && g.factionOf(name) === g.factionOf(other));
  if (one.isAway || one.awayUntil > S.min) return isClose ? `has missed ${other} these days, and has heard that they went off somewhere` : `has not seen ${other} about lately`;
  // Where they would be at this hour by their habits. It may be wrong, and nobody is told so.
  const usual = placeAt(g, other, S.min), b = usual.room ? ground.building(usual.room) : [one.work, one.home].map((id) => ground.building(id)).sort((x, y) => far(ground.door(x), usual.at) - far(ground.door(y), usual.at))[0], isHere = s.building?.id === b.id;
  const place = `the ${g.placeName(b)}`, by = isHere ? "would have expected them right here" : isClose ? `knows their ways, and would look for them at ${place} at this hour` : `supposes that they are at ${place} at this hour, as they often are`;
  return `has not seen ${other} today; ${by}, but does not know it`;
}

/** For each person here who can speak: a line on everybody the player asks after. */
export const kenLines = (g, s, name, asked) => asked.map((other) => `asked where ${other} is: ${whereabouts(g, s, name, other)}`);
/** Whether anybody who is here knows who left a mark. */
export const isKnownHere = (g, s, event) => { const e = g.S.events[event - 1]; return Boolean(e) && s.people.some((id) => { const { name } = s.ids[id]; return g.S.people[name].hurt < 3 && !g.person(name).beast && (e.who === name || knowsOf(g, name, e)); }); };
/** Whether somebody is of the place, and so can say where things are. */
export const isLocal = (g, name) => !g.S.people[name].roams && !g.person(name).beast;

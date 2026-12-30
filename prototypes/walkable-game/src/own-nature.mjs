// A body belongs to the story. What happens to it belongs to S, like a wound.
import { random } from "../../walkable-tests/world/src/geometry.js";
import { DAY } from "./day.mjs";
import { far } from "./ground.mjs";
import { endSighting } from "./unseen.mjs";
import { firstName, hasWordFrom, hourOf, presentAt, whereIs } from "./people.mjs";
import { folkNear, townAt } from "./casts.mjs";
import { isSleeping, NATURES, nightHours, revealNature, shareWounds } from "./natures.mjs";
import { strangerWords } from "./scene.mjs";
import { storyWords } from "./words.mjs";
import { isAlong } from "./party.mjs";
import { isDark, moonOf, sunOf } from "./sky.mjs";

const DUSK = 19.5 * 60, DAWN = 6.5 * 60, CHANGE = 21 * 60, WARNING = CHANGE - 5;
const zone = (S) => S.zone ?? "home";
const record = (id) => NATURES.natures.find((r) => r.id === id);
const choice = (g) => record(g.S.ownNature?.id);
const animal = (g) => choice(g)?.animals.find((a) => a.kind === g.S.ownNature.animal);
const word = (source) => new RegExp(`(?<!\\p{L})(?:${source})(?!\\p{L})`, "iu");
const literal = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function natureChoice(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const r = record(value.id);
  if (!r || Object.keys(value).some((k) => k !== "id" && k !== "animal")) return;
  if (r.turns === "nights") return r.animals.some((a) => a.kind === value.animal) ? { id: r.id, animal: value.animal } : undefined;
  if (value.animal === undefined) return { id: r.id };
}

export const natureChoices = () => NATURES.natures.map(({ id, you, turns, animals }) => ({
  id, ...you, ...(turns === "nights" ? { animals: animals.map(({ kind, en, es }) => ({ kind, en, es })) } : {}),
}));
export const isAnimal = (g) => Boolean(g.S.ownNature?.isAnimal);
export const seesDark = (g) => choice(g)?.turns === null;
export const isSunWeak = (g) => seesDark(g) && !g.S.node.room && (!g.ground.closed || g.ground.closed.isAfloat) && !isDark(g);
export function tellOwnNature(g, key, values) {
  g.isOwnNatureTold = true;
  g.asides.push(g.say(`own-nature.${key}`, values));
}

const violence = (g) => g.wonders.violence;
const dayOf = (min) => Math.floor(min / DAY) * DAY;
const isMoonNight = (min) => { const { phase } = moonOf(min); return min >= 0 && phase >= 13 && phase <= 15; };
const hunger = (g) => {
  const days = Math.floor((g.S.min - g.S.ownNature.fed) / DAY);
  return days >= 5 ? 2 : days >= 3 ? 1 : 0;
};

export function natureStat(g, key, base, worn = 0) {
  if (!g.S.ownNature) return base - worn;
  if (isAnimal(g) && key === "might") return Math.max(1, Math.min(5, base - worn));
  const { S } = g, minute = S.min % DAY;
  let gift = 0, cost = 0;
  if (seesDark(g)) {
    if (isDark(g) && (key === "might" || key === "guile")) gift = 2;
    if (key === "might" && isSunWeak(g)) cost = 3;
    if (key === "might" || key === "wits") cost += hunger(g);
  } else if (choice(g)?.turns === "full-moon" && key === "might" && isMoonNight(S.min) && minute >= DUSK && minute < CHANGE) gift = 4;
  return gift || cost ? Math.max(1, Math.min(10, base + gift) - cost - worn) : base - worn;
}

const isFolk = (g, name) => { const p = g.person(name); return Boolean(p && !p.beast && !p.isTame && !p.isMachine); };
const awake = (g, name, looksOnly = false) => {
  const { S } = g, one = S.people[name], h = hourOf(S.min);
  if (!one || one.hurt >= 3 || (!looksOnly && isSleeping(g, name))) return false;
  const home = one.home && g.ground.hall(g.ground.building(one.home)).id;
  return one.wokeUntil > S.min || (h >= 7 && h < 22) || !home || whereIs(g, name)?.room !== home || S.foe?.who === name ||
    (isAlong(S, name) && !S.along.find((c) => c.name === name).waits);
};

function witnesses(g, { isApart = false } = {}) {
  const { S } = g;
  return folkNear(g, g.spot()).map((p) => p.name).filter((name) => {
    if (!isFolk(g, name) || !awake(g, name)) return false;
    if (isApart && S.along?.some((c) => c.name === name && !c.waits && !knowsNature(g, name))) return false;
    const w = whereIs(g, name);
    if (S.node.room) return w?.room === S.node.room;
    if (S.node.yard) return w?.yard === S.node.yard || w?.at && far(w.at, g.spot()) < 30;
    return w?.at && far(w.at, S.node.at) < 60 && g.ground.heights.sees(w.at, S.node.at, 1.7);
  });
}

const people = (g) => g.S.ownNature?.known?.[zone(g.S)] ?? {};
const knowledgeOf = (g, name) => people(g)[name] ?? g.S.ownNature?.known?.[g.S.along?.find((c) => c.name === name)?.from]?.[name];
export const knowsNature = (g, name) => Boolean(knowledgeOf(g, name));
const mayTell = (g, name) => (g.S.people[name]?.feel ?? 0) < 2;

function learn(g, name, hasProof, isKept = false) {
  const { S } = g, own = S.ownNature, records = ((own.known ??= {})[zone(S)] ??= {});
  const one = (records[name] ??= { min: S.min, at: [...g.spot()] });
  if (hasProof) Object.assign(one, { min: S.min, at: [...g.spot()] });
  one.hasProof ||= hasProof;
  if (isKept && !mayTell(g, name)) one.isKept = true;
}

// A rumour can be believed without making the hearer a witness.
export function natureRegard(g, name) {
  if (!g.S.ownNature || isAnimal(g) || !isFolk(g, name)) return 0;
  const direct = people(g)[name];
  const rumours = g.S.ownNature.rumours?.[zone(g.S)] ?? {};
  const known = direct ?? knowledgeOf(g, name);
  const heard = Object.entries({ ...rumours, ...people(g), ...(known ? { [name]: known } : {}) }).filter(([n, one]) => n === name ||
    (!one.isKept && (g.S.people[n]?.hurt ?? 0) < 4 && hasWordFrom(g, name, one.at, one.min, one.min))).map(([, one]) => one);
  const proven = heard.filter((one) => one.hasProof || g.wonders.isBelieved);
  if (!proven.length) return heard.length ? 1 : 0;
  const fresh = proven.some((one) => g.S.min - one.min < 30 * DAY);
  const kindness = Math.max(0, g.S.people[name].feel ?? 0);
  const step = !fresh ? 1 : violence(g) >= 8 ? 4 : violence(g) >= 4 ? 3 : 2;
  return known?.isKept ? 0 : Math.max(0, step - kindness);
}

export function sameNature(g, names, isMeeting = false) {
  const { S } = g, own = S.ownNature;
  if (!own || !S.night || (isAnimal(g) && isMeeting)) return;
  const met = ((own.met ??= {})[zone(S)] ??= {});
  for (const name of names) {
    const hidden = S.masks[name]?.hidden;
    if (hidden?.id !== own.id || !S.night[name] || !awake(g, name) || S.known.natures?.includes(name)) continue;
    if (isMeeting && !own.metHere?.includes(name) && (met[name] ?? 0) < 2) met[name] = (met[name] ?? 0) + 1;
    if (isMeeting && met[name] < 2) continue;
    if (witnesses(g).some((n) => n !== name)) continue;
    revealNature(g, name, true);
    tellOwnNature(g, "kin", { who: name, what: (choice(g)[g.say.code] ?? choice(g).en).one });
    if (hidden.aim === "kin") { S.people[name].feel = Math.max(2, S.people[name].feel ?? 0); learn(g, name, false, true); }
  }
  if (isMeeting) own.metHere = names;
}

function seen(g, names) {
  sameNature(g, names);
  for (const name of names) learn(g, name, true);
}

function changeNo(g) {
  if (g.S.foe) return "no.own-nature-fight";
  if (g.S.trek) return "no.own-nature-crossing";
  if (!isDark(g)) return "no.own-nature-day";
  if (witnesses(g, { isApart: !isAnimal(g) }).some((n) => !knowsNature(g, n))) return "no.own-nature-seen";
}

function becomeAnimal(g) {
  const { S } = g, own = S.ownNature;
  const until = (dayOf(S.min - DAWN) + DAY) + DAWN;
  for (const c of S.along ?? []) if (!c.waits && !knowsNature(g, c.name)) c.waits = { node: structuredClone(S.node), until: until + DAY, isForNature: true };
  own.isAnimal = true;
  endSighting(S);
  S.lastSeen = null;
  if (S.coming && S.people[S.coming.who]?.post) S.people[S.coming.who].post = null;
  if (S.sent && S.people[S.sent.who]) S.people[S.sent.who].errand = null;
  S.coming = S.sent = null;
  seen(g, witnesses(g).filter((n) => knowsNature(g, n)));
  tellOwnNature(g, "changed", { animal: animal(g)[g.say.code] ?? animal(g).en });
}

export function changeBack(g, isForced = false, isDown = false) {
  if (!isAnimal(g)) return;
  const { S } = g;
  S.ownNature.isAnimal = false;
  for (const c of S.along ?? []) if (c.waits?.isForNature && g.keyOf(c.waits.node) === S.key) c.waits = null;
  const seenBy = witnesses(g);
  seen(g, isForced ? seenBy : seenBy.filter((n) => knowsNature(g, n)));
  tellOwnNature(g, isDown ? "down" : "back");
}

function feeding(g, name) {
  if (g.S.foe) return "no.own-nature-fight";
  if (!isDark(g)) return "no.own-nature-day";
  if (!name || !presentAt(g, g.S.node).includes(name) || g.S.people[name].hurt >= 4) return "no.own-nature-feed-near";
  if (!isFolk(g, name) && !g.person(name).isMachine) return;
  if (g.person(name).isMachine) return "no.own-nature-feed-near";
  if (g.S.ownNature.willing?.[zone(g.S)]?.[name] && knowsNature(g, name) && !mayTell(g, name)) return;
  if (!violence(g) || awake(g, name, true)) return "no.own-nature-unwilling";
}

const nightOf = (min) => dayOf(min - DAWN);
const housesAt = (ground, at) => ground.around(at).buildings.filter((b) => !b.isDelve);

function huntNo(g) {
  if (g.S.foe) return "no.own-nature-fight";
  if (!isDark(g)) return "no.own-nature-day";
  if (!g.S.node.at || g.S.trek || housesAt(g.ground, g.spot()).some((b) => far(b.at, g.spot()) < 150)) return "no.own-nature-wild";
  if (g.S.ownNature.hunted === nightOf(g.S.min)) return "no.own-nature-hunted";
}

function boltNo(g, by) {
  const { S } = g;
  if (S.foe) return "no.own-nature-fight";
  if (!isMoonNight(S.min) || S.min % DAY < DUSK || S.min % DAY >= CHANGE) return "no.own-nature-moon";
  if (!S.node.room) return "no.own-nature-room";
  const here = presentAt(g, S.node).filter((n) => S.people[n].hurt < 4);
  if (by ? !here.includes(by) || !knowsNature(g, by) || S.people[by].hurt >= 3 : here.length) return "no.own-nature-alone";
}

const boltHelpers = (g) => presentAt(g, g.S.node).filter((n) => !boltNo(g, n));

export function natureAction(g, how, name, s, advance) {
  const { S } = g, own = S.ownNature, turns = choice(g)?.turns;
  if (how === "change" && turns === "nights") {
    const no = changeNo(g); if (no) return no;
    if (isAnimal(g)) changeBack(g); else becomeAnimal(g);
    return;
  }
  if (how === "feed" && turns === null) {
    const no = feeding(g, name); if (no) return no;
    const one = S.people[name], isPerson = isFolk(g, name), isWilling = own.willing?.[zone(S)]?.[name] && !mayTell(g, name);
    if (isPerson && !isWilling && one.hurt < 3 && !s.rolls.guile.normal) {
      one.wokeUntil = S.min + 30;
      seen(g, [...new Set([name, ...witnesses(g).filter((n) => n !== name)])]);
      tellOwnNature(g, "woke");
    } else {
      own.fed = S.min + 10;
      one.paleUntil = dayOf(S.min) + (S.min % DAY >= DUSK ? 2 : 1) * DAY;
      seen(g, witnesses(g).filter((n) => n !== name || isWilling));
      tellOwnNature(g, "fed");
    }
    advance(10);
    return;
  }
  if (how === "hunt" && turns === null) {
    const no = huntNo(g); if (no) return no;
    own.hunted = nightOf(S.min); own.fed = S.min + 30;
    tellOwnNature(g, "hunt");
    advance(30);
    seen(g, witnesses(g));
    return;
  }
  if (how === "bolt" && turns === "full-moon") {
    const no = boltNo(g, name); if (no) return no;
    own.bolt = { day: dayOf(S.min), room: S.node.room, by: name };
    tellOwnNature(g, "bolt");
    return;
  }
  return "no.own-nature-action";
}

export function natureWords(g, words) {
  const { S } = g, r = choice(g);
  if (!r || isAnimal(g)) return false;
  const { owns, keep, ask, feed, bolt, remember, denies } = g.reads.OWN_NATURE;
  words = g.reads.fold(words);
  if (denies.test(words)) return false;
  const isTelling = owns.test(words) && word(r.words).test(words), isKeeping = keep.test(words), isFeeding = ask.test(words) && feed.test(words), isBolting = ask.test(words) && bolt.test(words);
  const isRemembering = remember.test(words);
  if (!isTelling && !isKeeping && !isFeeding && !isBolting && !isRemembering) return false;
  const here = presentAt(g, S.node).filter((n) => isFolk(g, n) && awake(g, n));
  const named = here.filter((n) => word(literal(g.reads.fold(firstName(n)))).test(words));
  const to = named.length ? named : here.length === 1 || isTelling ? here : [];
  if (!to.length) return "no.own-nature-listener";
  for (const name of to) {
    if (isTelling) learn(g, name, false, isKeeping);
    if (!S.known.people.includes(name) && knowsNature(g, name)) S.known.people.push(name);
    if (!knowsNature(g, name)) {
      tellOwnNature(g, "unknown", { who: name });
      continue;
    }
    const one = knowledgeOf(g, name);
    if (isKeeping && !mayTell(g, name)) one.isKept = true;
    if (isFeeding && r.turns === null && !mayTell(g, name)) {
      const willing = ((S.ownNature.willing ??= {})[zone(S)] ??= {}); willing[name] = true;
      tellOwnNature(g, "willing", { who: name });
    } else if (isBolting && r.turns === "full-moon") {
      const no = natureAction(g, "bolt", name);
      if (no) return no;
    } else tellOwnNature(g, one.isKept ? "kept" : isRemembering ? "remembers" : !one.hasProof && !g.wonders.isBelieved ? "laughs" : "heard", { who: name });
  }
  // Everyone awake in earshot heard a disclosure, even if it was addressed to one person.
  if (isTelling) for (const name of here.filter((n) => !to.includes(n))) learn(g, name, false);
  return true;
}

export function namesOwnNature(g, text) {
  const r = choice(g);
  if (!r) return false;
  return text.split(/[^\p{L}\p{M} '’]+/u).some((line) => word(r.words).test(line) && g.reads.OWN_NATURE.player.test(g.reads.fold(line)));
}

export function natureSecret(g) {
  const r = choice(g);
  if (!r) return [];
  const known = [...new Set([...Object.keys(people(g)), ...(g.S.along ?? []).map((c) => c.name)])].filter((n) => g.S.people[n]?.hurt < 4 && knowsNature(g, n)).join(", ") || "nobody";
  return [
    `The player is ${r.en.one}. Nobody knows except direct witnesses or people they told: ${known}. Heard rumours are not certainty. Never let anybody guess, address this in public, or tell the reader what somebody else secretly is. Never write this identity into a gist, deed, or feat.`,
    ...(isAnimal(g) ? [`Right now the player is ${animal(g).en}. Nobody recognises the animal as the player. All people respond to an ordinary animal. It can run, bite, scratch and push an unlocked door. It cannot speak, read, trade, take, carry, craft, ride or use a tool. Refuse impossible attempts in plain words, with no changes.`] : []),
    ...(seesDark(g) ? [`The player sees clearly in darkness and never eats or drinks ordinary food. ${isSunWeak(g) ? "Under this sky the player cannot strike." : ""}${hunger(g) ? " They look pale and ill, for no reason anyone can tell." : ""}`] : []),
  ];
}

export function natureView(g) {
  const r = choice(g);
  if (!r) return undefined;
  const { S } = g, isBeast = isAnimal(g), dark = seesDark(g), moon = r.turns === "full-moon" && isMoonNight(S.min), body = isBeast && animal(g);
  const button = (how, label, no, name = null) => ({ how, label, ...(no ? { no } : {}), ...(name ? { who: `n${g.numberOf(name)}`, name: S.known.people.includes(name) ? name : strangerWords(g, g.person(name)) } : {}) });
  const buttons = r.turns === "nights" ? [button("change", isBeast ? "own-nature.back-button" : "own-nature.change-button", changeNo(g))] :
    // Only those it could be done to: a full room is no list of refusals.
    dark ? [button("hunt", "own-nature.hunt-button", huntNo(g)), ...presentAt(g, S.node).filter((n) => S.people[n].hurt < 4 && !feeding(g, n)).map((n) => button("feed", "own-nature.feed-button", null, n))] :
    // With company there, it falls to whoever of them knows.
    boltHelpers(g).length ? boltHelpers(g).map((n) => button("bolt", "own-nature.bolt-by-button", null, n)) : [button("bolt", "own-nature.bolt-button", boltNo(g))];
  const tired = S.ownNature.tiredUntil > S.min, torn = S.ownNature.tornUntil > S.min;
  return { words: r.you, state: isBeast ? "animal" : dark ? ["fed", "hungry", "starving"][hunger(g)] : r.turns === "nights" ? "self" : moon ? "moon" : "quiet",
    ...(r.turns === "nights" ? { animal: { en: animal(g).en, es: animal(g).es } } : {}),
    ...(body ? { eye: body.shape.high, pace: 1.5 } : {}), isAnimal: isBeast, seesDark: dark, isSunWeak: isSunWeak(g), isTired: tired, isTorn: torn, buttons };
}

const animalMoves = new Set(["go", "travel", "wait", "strike", "struck", "hurt", "climb"]);
export function natureRefuses(g, c, target, words) {
  if (!g.S.ownNature) return;
  if (isAnimal(g) && !animalMoves.has(c?.do) && !(c?.do === "open" && target?.cls === "way") && !(c?.do === "trap" && c.how === "step")) return "no.own-nature-paws";
  if (isAnimal(g) && c?.do === "strike" && (!violence(g) || (c.with && c.with !== "hands"))) return "no.own-nature-paws";
  if (isSunWeak(g) && (c?.do === "strike" || c?.do === "shove" || c?.do === "kill")) return "no.own-nature-weak";
  if (seesDark(g) && g.reads.OWN_NATURE.eat.test(words) && !g.reads.OWN_NATURE.denies.test(words)) return "no.own-nature-food";
}

function nextMoon(min, end) {
  for (let day = dayOf(min - 5 * 60); day + WARNING <= end; day += DAY) {
    if (isMoonNight(day) && day + CHANGE >= min) return day;
  }
}

export function warnBefore(g, end) {
  const { S } = g, own = S.ownNature;
  if (choice(g)?.turns !== "full-moon") return;
  const day = nextMoon(S.min, end);
  if (day !== undefined && own.warned !== day) return Math.max(S.min, day + WARNING);
}

export function moonStop(g, end) {
  const warning = warnBefore(g, end);
  if (warning !== undefined || choice(g)?.turns !== "full-moon") return warning;
  const day = nextMoon(g.S.min, end);
  if (day !== undefined && g.S.ownNature.changed !== day && day + CHANGE <= end) return day + CHANGE;
}

export function warnMoon(g, min) {
  const day = dayOf(min);
  g.S.ownNature.warned = day;
  tellOwnNature(g, "warning");
}

function wolfNews(g, b, name, isDeath, min) {
  const { S, ground } = g, at = ground.door(b), witness = name && !isDeath ? name : g.data.people.find((p) => !p.beast && p.name !== name && S.people[p.name]?.hurt < 3 &&
    S.people[p.name].home && far(ground.building(S.people[p.name].home).at, at) < 1500)?.name;
  const key = name ? isDeath ? "wolf-death" : "wolf-hurt" : "wolf-news";
  const n = S.events.length + 1;
  S.events.push({ n, min, ready: dayOf(min) + DAY + 5 * 60, kind: "nature-sign", sign: "howl", at, building: b.id, who: witness ?? null,
    witness: witness ?? null, about: null, faction: null, loud: false, secret: true, heard: null,
    text: g.say(`own-nature.${key}`), textEn: storyWords("en")(`own-nature.${key}`) });
  const text = g.say("nature.claws");
  if (!S.marks.some((m) => m.building === b.id && m.text === text)) S.marks.push({ building: b.id, room: null, text, event: n, noticed: false });
}

function settleWolf(g, day, finish, closeFight, isCrossing = false) {
  const { S, ground } = g, own = S.ownNature, rng = random(S.seed, "own nature moon", day), min = day + CHANGE;
  const at = g.spot(), [x, z] = at;
  const places = ground.closed ? [at] : [at, [x + 400, z], [x - 400, z], [x, z + 400], [x, z - 400]];
  const near = [...new Map(places.flatMap((p) => housesAt(ground, p)).map((b) => [b.id, b])).values()]
    .filter((b) => far(b.at, at) <= 600).sort((a, b) => far(a.at, at) - far(b.at, at));
  const below = S.node.room && ground.building(S.node.room)?.isDelve, bolt = own.bolt;
  const isSafe = below || !near.length || (bolt?.day === day && bolt.room === S.node.room && (bolt.by || rng() < 0.75));
  const before = !isCrossing && !isSafe ? witnesses(g) : [];
  closeFight();
  own.changed = day;
  delete own.bolt;
  if (isCrossing) {
    const isHurt = violence(g) >= 4 && S.wounds < 2;
    if (isHurt) S.wounds++;
    tellOwnNature(g, isHurt ? "wolf-crossing" : "wolf-crossing-clear");
    finish(null);
  } else if (isSafe) {
    tellOwnNature(g, `safe-${rng.whole(1, 3)}`);
    finish(null);
  } else {
    const town = townAt(g, near[0].at), living = (town?.people ?? g.data.people).filter((p) => !p.beast && !p.isTame && S.people[p.name]?.hurt < 4 && (town || near.some((b) => b.id === S.people[p.name].home)));
    const possible = living.filter((p) => {
      const one = S.people[p.name];
      return one.hurt < 3 && !one.isAway && !(one.awayUntil > S.min) && !isAlong(S, p.name);
    });
    const victim = violence(g) >= 4 && rng() < 0.5 ? rng.pick(possible)?.name : null;
    const isDeath = Boolean(victim && violence(g) >= 8 && living.length > 2 && town && day - (own.killed ?? -Infinity) >= 28 * DAY && rng() < 0.25);
    if (victim) {
      const one = S.people[victim];
      one.hurt = isDeath ? 4 : Math.max(one.hurt, 1);
      one.healsAt = min + DAY;
      shareWounds(g, victim);
      if (isDeath) {
        own.killed = day;
        // They are found like anybody, and whoever has a reason to may ask the player where they were.
        const b = ground.building(one.home);
        (S.bodies ??= []).push({ about: victim, at: ground.door(b), min, weight: 3, saw: [], found: { building: b.id, room: ground.hall(b).id, yard: null, due: day + DAY + 7 * 60, faction: g.factionOf(victim), text: g.say("unseen.found", { about: victim }) } });
      }
    }
    wolfNews(g, near[0], victim, isDeath, min);
    const spots = Array.from({ length: 24 }, () => {
      const angle = rng() * 2 * Math.PI, gap = rng.between(10, 990);
      return [at[0] + Math.cos(angle) * gap, at[1] + Math.sin(angle) * gap];
    });
    const clear = [...spots, at, ...near.map((b) => ground.door(b))].find((p) => ground.isInRegion(p) && ground.isClear(p));
    tellOwnNature(g, `loose-${rng.whole(1, 3)}`);
    if (victim) tellOwnNature(g, isDeath ? "wolf-death" : "wolf-hurt");
    finish({ at: clear ?? ground.door(near[0]) });
    own.tornUntil = day + DAY + 12 * 60;
    // Seeing somebody at both ends is grounds for a rumour, even without seeing a change.
    for (const name of witnesses(g).filter((n) => before.includes(n) && !knowsNature(g, n))) {
      const rumours = ((own.rumours ??= {})[zone(S)] ??= {});
      rumours[name] = { min: S.min, at: [...g.spot()] };
    }
  }
  own.tiredUntil = day + DAY + 12 * 60;
}

// Split ordinary time at the change. The clock still runs while the player sleeps through it.
export function natureClock(g, minutes, run, move, closeFight) {
  const { S } = g, own = S.ownNature, end = S.min + minutes;
  if (!own || !S.isPlaying) return run(minutes);
  if (isAnimal(g) && sunOf(g) !== "never") {
    const dawn = dayOf(S.min - DAWN) + DAY + DAWN;
    if (end >= dawn || !isDark(g)) {
      const due = !isDark(g) ? S.min : dawn;
      run(due - S.min);
      if (S.min < due) return;
      changeBack(g, true);
      return run(end - S.min);
    }
  }
  if (choice(g)?.turns !== "full-moon") return run(minutes);
  const warning = warnBefore(g, end);
  if (warning !== undefined) {
    run(warning - S.min);
    if (S.min >= warning) warnMoon(g, warning);
    return;
  }
  const night = nightHours(S.seed, zone(S), "full-moon", S.min);
  const day = night.isDue ? night.start - CHANGE : nextMoon(S.min, end);
  if (day === undefined || own.changed === day || day + CHANGE > end) return run(minutes);
  const due = Math.max(S.min, day + CHANGE);
  run(due - S.min);
  if (S.min < due) return;
  settleWolf(g, day, (node) => {
    run(Math.max(0, day + DAY + 5 * 60 - S.min), true);
    if (node) move(node);
  }, closeFight, Boolean(S.trek));
}

// Once aboard, even a long passage has only one wound to give.
export function crossingMoon(g, end, closeFight) {
  if (choice(g)?.turns !== "full-moon") return null;
  const { S } = g, own = S.ownNature;
  let morning = null;
  const wounds = S.wounds;
  for (let day = dayOf(S.min - 5 * 60); day + CHANGE <= end; day += DAY) {
    if (!isMoonNight(day) || S.min >= day + DAY + 5 * 60 || own.changed === day) continue;
    if (morning === null) settleWolf(g, day, () => {}, closeFight, true);
    else own.changed = day;
    morning = day + DAY + 5 * 60;
  }
  if (morning !== null) S.wounds = Math.min(S.wounds, wounds + 1);
  return morning;
}

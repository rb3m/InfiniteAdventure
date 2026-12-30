// A body can be found without anyone finding out who killed them.
import { isAnimal } from "./own-nature.mjs";
import { isSleeping } from "./natures.mjs";
import { DAY } from "./day.mjs";
import { toBox, toSegment } from "../../walkable-tests/world/src/geometry.js";
import { isDearTo, kinTo } from "./bonds.mjs";
import { record } from "./factions.mjs";
import { far } from "./ground.mjs";
import { isAlong } from "./party.mjs";
import { firstName, hasHeardDeed, hasWordFrom, knowsOf } from "./people.mjs";
import { peopleOfPerson, rememberDeed } from "./regard.mjs";
import { shift } from "./standing.mjs";
import { isNamedIn, storyWords } from "./words.mjs";
import { zoneOf } from "./zones.mjs";

const HOUR = 60, WATCH = 4 * HOUR, MORNING = 7 * HOUR, FOUND = 60, NEAR = 150;
const KEPT = 3 * DAY, TEN_DAYS = 10 * DAY;
export const VICTIM_TELLS = 2 * HOUR;
const times = ["in the small hours", "towards morning", "in the forenoon", "in the afternoon", "in the evening", "late at night"];
const partOfDay = (min) => Math.floor(min / WATCH) % times.length;
const awake = (g, name) => g.S.people[name]?.hurt < 3 && !g.person(name)?.beast && !isSleeping(g, name);
export const companions = (g, s, about) => s.people.map((id) => s.ids[id].name)
  .filter((n) => n !== about && awake(g, n) && isAlong(g.S, n));

export const watchers = (g, s, about = null) => s.people.map((id) => s.ids[id].name)
  .filter((n) => n !== about && awake(g, n) && !isAlong(g.S, n));

/** The same spot and company are one sighting until the player or the witnesses go. */
export function noteSighting(g, names, at = g.spot()) {
  if (isAnimal(g)) return;
  const { S } = g, saw = [...new Set(names)].filter((n) => awake(g, n) && !isAlong(S, n)).sort();
  trimSightings(S);
  const last = S.sightings?.at(-1), zone = zoneOf(S), key = S.node.room ?? S.node.yard ?? null;
  if (last && !last.isOver && last.zone === zone && last.key === key && far(last.at, at) < 1 &&
      last.saw.length === saw.length && saw.every((n, i) => n === last.saw[i])) {
    last.to = S.min;
    return;
  }
  endSighting(S);
  if (!saw.length) return;
  const b = key && g.ground.building(key);
  const near = g.ground.around(at), landmark = near.places.find((p) => far(p.at, at) < FOUND);
  const place = b ? g.ground.nameOf(b) : landmark?.kind, short = b?.kind ?? place;
  (S.sightings ??= []).push({ zone, key, at: [...at], place: place || null, short: short || null, from: S.min, to: S.min, saw });
}

export function endSighting(S) {
  const last = S.sightings?.at(-1);
  if (last) last.isOver = true;
}

function trimSightings(S) {
  if (!S.sightings?.length) return;
  const since = S.min - KEPT;
  S.sightings = S.sightings.filter((x) => x.to >= since);
  for (const x of S.sightings) x.from = Math.max(x.from, since);
}

/** Keep the actual shifts, including what a rival gained at its own limit. */
export function trackBlow(g, s, about, act) {
  if (g.person(about)?.beast) return act(null);
  const { S } = g, before = S.wrongs?.length ?? 0;
  const blows = (S.blows ??= []).filter((x) => S.min - x.min <= 2 * TEN_DAYS);
  const key = `${S.turn}/${S.min}/${blows.length}`, saw = watchers(g, s, about);
  const blow = { key, about, min: S.min, turn: S.turn, at: [...s.at], saw, events: [], shifts: [] };
  act(blow);
  for (const d of (S.wrongs ?? []).slice(before)) if (d.about === about && d.what === "beaten") d.blow = key;
  for (const n of blow.events) S.events[n - 1].isBlow = true;
  blows.push(blow);
  S.blows = blows;
}

function takeBack(g, who) {
  const { S } = g;
  for (const b of (S.blows ?? []).slice().reverse()) {
    if (b.about !== who || b.saw.length || S.min - b.min >= VICTIM_TELLS || b.isSecret) continue;
    b.isSecret = true;
    for (const { name, by } of b.shifts) {
      const f = S.factions[name];
      if (!f) continue;
      f.feel = Math.max(-3, Math.min(3, f.feel - by));
      f.swayed = f.swayed.filter((r) => r.blow !== b.key);
    }
    const state = b.stir && S.factions[b.stir.name];
    if (state?.stirredBy === b.key) {
      if (b.stir.was === undefined) delete state.stirred;
      else state.stirred = b.stir.was;
      if (b.stir.by === undefined) delete state.stirredBy;
      else state.stirredBy = b.stir.by;
    }
    for (const n of b.events) {
      const e = S.events[n - 1];
      e.secret = true; e.loud = false;
      delete e.retold;
    }
    if (S.bonds) S.bonds.words = S.bonds.words.filter((w) => !b.events.includes(w.event) || w.told.length);
    if (S.wrongs) S.wrongs = S.wrongs.filter((d) => d.blow !== b.key || d.zone !== zoneOf(S));
    sealTurn(S, b.turn);
  }
}

function sealTurn(S, turn) {
  const old = S.story.find((t) => t.n === turn);
  if (old) old.isPrivateDeed = true;
  else S.privateDeedTurn = turn;
}

function foundAt(g, s) {
  if (s.building?.isDelve && g.S.node.room) return null;
  const { buildings, ways } = g.ground.around(s.at);
  const byWays = ways.some((w) => w.points.some((b, i) => i && toSegment(s.at, w.points[i - 1], b).away <= FOUND + w.width / 2));
  if (!g.S.node.room && !g.S.node.yard && !byWays && !buildings.some((b) => !b.isDelve && toBox(b, s.at) <= FOUND)) return null;
  const near = buildings.length ? buildings : g.ground.buildings;
  const b = s.building ?? near.filter((x) => !x.isDelve).sort((a, b) => toBox(a, s.at) - toBox(b, s.at))[0];
  return { building: b?.id ?? null, room: g.S.node.room ?? null, yard: g.S.node.yard ?? null,
    due: Math.floor((g.S.min - MORNING) / DAY + 1) * DAY + MORNING };
}

export function unseenKilling(g, s, who, weight, saw = watchers(g, s, who)) {
  if (saw.length) return false;
  const { S } = g, close = companions(g, s, who);
  takeBack(g, who);
  sealTurn(S, S.turn);
  if (close.length) rememberDeed(g, s, who, "killed", weight, null, { saw: close, knownFrom: null });
  const found = foundAt(g, s);
  if (found) Object.assign(found, { text: g.say("unseen.found", { about: who }), faction: g.factionOf(who) });
  (S.bodies ??= []).push({ about: who, at: [...s.at], min: S.min, weight, saw: close, found });
  return true;
}

const expiresAt = (body) => body.min + TEN_DAYS;
const startOf = (body) => Math.floor(body.min / WATCH) * WATCH;
const overlaps = (x, from, to) => x.from < to && x.to >= from;

function keepEvidence(S, zone, body) {
  const from = startOf(body);
  for (const x of S.sightings ?? []) {
    if (!overlaps(x, from - HOUR, from + WATCH + HOUR)) continue;
    const saw = x.saw.filter((n) => n !== body.about);
    if (!saw.length) continue;
    if (x.zone === zone && far(x.at, body.at) <= NEAR) body.isSeenNear = true;
    else if (overlaps(x, from, from + WATCH)) {
      const proof = { zone: x.zone, key: x.key, at: x.at, place: x.place, short: x.short,
        from: Math.max(x.from, from), to: Math.min(x.to, from + WATCH), saw };
      const old = (body.alibis ??= []).find((p) => p.zone === x.zone && p.key === x.key && far(p.at, x.at) < 1 &&
        p.from <= proof.to && proof.from <= p.to && p.saw.join() === saw.join());
      if (old) old.to = Math.max(old.to, proof.to);
      else body.alibis.push(proof);
    }
  }
}

export function nextDiscovery(S, until) {
  return (S.bodies ?? []).reduce((next, b) => !b.event && b.found?.due <= until
    ? Math.min(next, Math.max(S.min, b.found.due)) : next, Infinity);
}

export const deathInBrief = (e) => e.kind === "found-dead" ? storyWords("en")("unseen.found", { about: e.about }) : e.text;

/** A body can be found while the player is on the way to another part of the world. */
function discoverIn(g, state, zone, isHere) {
  const { S } = g;
  for (const body of state.bodies ?? []) {
    const { found, about, at } = body;
    if (!found || S.min < found.due) continue;
    const isNew = !body.event;
    if (isNew) {
      const { room, yard, building, due, faction, text } = found;
      const isSeen = isHere && (room ? S.node.room === room : yard ? S.node.yard === yard :
        S.node.at && far(S.node.at, at) < FOUND && g.ground.heights.sees(S.node.at, at, 1.7));
      body.event = record(g, { who: about, about, min: due, kind: "found-dead", isDeath: true, loud: true,
        faction, building, room, at, text }, { isSilent: true, isSeen, state }).n;
    }
    if (isNew || S.min <= startOf(body) + WATCH + HOUR + KEPT) keepEvidence(S, zone, body);
    if (state === S && body.suspected !== undefined) settleFeelings(g, body);
  }
}

export function deathsOn(g, isHere = true) {
  const { S } = g;
  discoverIn(g, S, zoneOf(S), isHere);
  for (const [zone, away] of Object.entries(S.away ?? {})) if (away.bodies?.length) discoverIn(g, away, zone, false);
  trimSightings(S);
}

export const sawDeath = (g, name, about) => (g.S.bodies ?? []).some((b) => b.about === about && b.saw.includes(name));

function heardOfFight(g, name, body) {
  const { S } = g;
  const before = (min) => min <= body.min && min >= body.min - TEN_DAYS;
  const isKnown = (e) => {
    if (e.secret) return false;
    const d = S.wrongs?.find((x) => x.event === e.n && x.zone === zoneOf(S));
    return d ? hasHeardDeed(g, name, d) : knowsOf(g, name, e);
  };
  return (S.blows ?? []).some((b) => b.about === body.about && !b.isSecret && before(b.min) &&
    (b.saw.includes(name) || b.events.some((n) => isKnown(S.events[n - 1])) ||
      (!b.events.length && (b.saw.length || body.min - b.min >= VICTIM_TELLS) && hasWordFrom(g, name, b.at, b.min + (b.saw.length ? 0 : VICTIM_TELLS), b.min)))) ||
    S.events.some((e) => e.who === "you" && e.about === body.about && before(e.min) &&
      (e.isBlow || e.retold?.name === "beaten" || S.bonds?.words.some((w) => w.event === e.n && w.weight > 0 && w.weight < 4) ||
        ["struck", "beaten"].some((k) => e.text === g.say.fill(g.story.deeds[k] ?? "", { you: g.called, who: e.about }))) && isKnown(e));
}

const hasHeard = (g, name, body) => Boolean(body.event && knowsOf(g, name, g.S.events[body.event - 1]));
const isClearedFor = (g, name, body) => body.cleared !== undefined &&
  (body.asked?.[name]?.isCleared || hasWordFrom(g, name, body.clearAt, body.cleared, body.cleared));
const isFolk = (g, name) => { const p = g.person(name); return p && !p.beast && !p.isTame; };

function causeFor(g, name, body, hasCleared = isClearedFor(g, name, body)) {
  if (body.confessed !== undefined || name === body.about || body.saw.includes(name) || !awake(g, name) ||
      !isFolk(g, name) || isAlong(g.S, name) || !hasHeard(g, name, body) || hasCleared) return null;
  if (body.isSeenNear) return "near";
  return heardOfFight(g, name, body) ? "quarrel" : null;
}

export const causeToAsk = (g, name, body) => g.S.min < expiresAt(body) ? causeFor(g, name, body) : null;

export function hearsSuspicion(g, name, event) {
  const body = bodyOf(g, event);
  return Boolean(body && body.suspected !== undefined && causeFor(g, name, body) &&
    (body.suspectedBy === name || hasWordFrom(g, name, body.suspectedAt, body.suspected, body.suspected)));
}

/** A suspicion can cool a greeting, but cannot be what sends someone to fight. */
export function feelWithoutSuspicion(g, faction) {
  return g.S.factions[faction].feel - (g.S.bodies ?? []).reduce((by, b) =>
    g.factionOf(b.about) === faction ? by + (b.factionShift ?? 0) : by, 0);
}

export function caresAbout(g, name, body) {
  const { about } = body, f = g.factionOf(about), home = g.S.people[about]?.home, town = g.castOf(about);
  return Boolean((f && g.factionOf(name) === f) || isDearTo(g, name, about) || kinTo(g, name, about) ||
    (home && home === g.S.people[name].home) || (g.peoples && town && !town.isRoad && town === g.castOf(name) &&
      peopleOfPerson(g.person(name)) === peopleOfPerson(g.person(about))));
}

export const bodyOf = (g, event) => g.S.bodies?.find((b) => b.event === event);
export const isSuspicionVisit = (c) => c?.ask.kind === "suspects";
export const canAsk = (g, name, body) => body && !body.asked?.[name] && causeToAsk(g, name, body);

function wordsOf(g, name, body) {
  return { who: name, about: body.about, when: g.say(`unseen.time-${partOfDay(body.min)}`) };
}

export function askWhere(g, name, body) {
  const why = canAsk(g, name, body);
  if (!why) return;
  (body.asked ??= {})[name] = { walks: 0 };
  const words = wordsOf(g, name, body), text = g.say(`unseen.ask-${why}`, words);
  if (!g.S.known.people.includes(name)) g.S.known.people.push(name);
  if (!g.S.known.people.includes(body.about)) g.S.known.people.push(body.about);
  g.hear(g.S.events[body.event - 1], "told", name);
  g.note("told", text);
  return text;
}

export function alibisFor(g, body) {
  return (body.alibis ?? []).flatMap((x) => x.saw.filter((n) => {
    const one = x.zone === zoneOf(g.S) ? g.S.people[n] : g.S.away?.[x.zone]?.people[n];
    return n !== body.about && one?.hurt < 4 && !isAlong(g.S, n);
  }).map((who) => ({ ...x, who })));
}

/** Keep a direct accusation out of the telling even if the game master adds one. */
export function namesKiller(g, telling, words = "") {
  if (!g.S.bodies?.length) return false;
  // Whoever has owned up to it, now or before, may be told so: to that one, and to no other.
  const owned = ownedUpTo(g, words, (b) => Object.values(b.asked ?? {}).some((x) => !x.isDone));
  const said = g.reads.fold(telling).toLowerCase();
  return said.split(/[.!?;]+/).some((line) => g.reads.NAMES_KILLER.test(line) &&
    g.S.bodies.some((b) => b.confessed === undefined && !owned.includes(b) && isNamedIn(line, g.reads.fold(firstName(b.about)).toLowerCase())));
}

export function answerKind(g, body, words, rolls) {
  const read = (x) => g.reads.fold(x).toLowerCase(), said = read(words);
  if (g.reads.ALIBI_REFUSAL.test(said) || !said.trim()) return "suspected";
  if (alibisFor(g, body).some((x) => [x.who, firstName(x.who), x.place, x.short, x.short && g.say.form("bare", g.named(x.short))]
    .some((n) => n && isNamedIn(said, read(n))))) return "true";
  return rolls.guile.hard ? "believed" : "suspected";
}

const isBodyNamed = (g, said, name) => isNamedIn(said, g.reads.fold(firstName(name)).toLowerCase());

/**
 * What the player's words own up to: [{ object, sentence, isPlain }]: what comes right after "I killed", and whether that names nobody. A question owns up
 * to nothing, nor does a clause with a "not" before the claim, nor what is only said to have been said by somebody.
 */
function claimsIn(g, words) {
  const { CONFESSES, NOT_CONFESSING, NO_VICTIM, OTHER_DEED, PLAIN_REST, SAID_BY, VICTIM_ENDS } = g.reads, said = g.reads.fold(words ?? "").toLowerCase();
  return (said.match(/[^.!?;\n]+(?:[.!?;\n]["”»)]*)*/g) ?? []).flatMap((sentence) => {
    if (/[?]["”»)\s]*$|¿/.test(sentence)) return [];
    const m = CONFESSES.exec(sentence); if (!m) return [];
    const [, early, marks, own] = /^(.*?)([\s,:"“”«»]*)([^,:"“”«»]*)$/s.exec(sentence.slice(0, m.index));
    // Words quoted or reported belong to whoever is said to have spoken them.
    const lead = /[:"“«]/.test(marks) ? early.split(/[,:"“”«»]/).at(-1) : "";
    const rest = sentence.slice(m.index + m[0].length), whole = rest.split(/[,;:.!"“”«»]/)[0], tail = /["”»](.*)$/s.exec(rest)?.[1] ?? "";
    // "Ada's wolf" is not Ada, and whom it was done with, or for, is not whom it was done to.
    const object = whole.split(VICTIM_ENDS)[0].replace(/\p{L}+['’]s\s.*/u, " ? ");
    if ([own, lead].some((x) => NOT_CONFESSING.test(x)) || SAID_BY.test(tail) || NO_VICTIM.test(object) || OTHER_DEED.test(object)) return [];
    return [{ object, sentence, isPlain: PLAIN_REST.test(object) }];
  });
}

/** Which deaths those words own up to. `isAskedOf` says of which the player has been asked, for whoever only says "I did it". */
function ownedUpTo(g, words, isAskedOf) {
  const left = g.S.bodies.filter((b) => b.confessed === undefined && !b.isTheirs), said = g.reads.fold(words ?? "").toLowerCase();
  const first = (text) => left.map((b) => ({ b, at: text.search(new RegExp(`(?<![\\p{L}])${g.reads.fold(firstName(b.about)).toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "u")) })).filter((x) => x.at >= 0 && isBodyNamed(g, text, x.b.about)).sort((a, b) => a.at - b.at)[0]?.b;
  const claims = claimsIn(g, words), named = claims.map(({ object, sentence, isPlain }) => first(object) ?? (isPlain ? first(sentence) : null)).filter(Boolean);
  // Only "I did it" can mean the one being spoken of. A wolf, or somebody else by name, is not that one.
  if (named.length || !claims.length || !claims.every((c) => c.isPlain)) return named;
  // Whoever was spoken of just before comes first, then whoever the player has been asked about.
  return [first(said.slice(0, said.indexOf(claims[0].sentence))) ?? left.find(isAskedOf) ?? first(said)].filter(Boolean);
}

/** From then on it is known like a killing that somebody saw, and goes about from here. What suspicion had cost is part of it. */
export function confess(g, s, words, { sway, deed, wordOf }) {
  const { S } = g, heard = S.bodies?.length ? watchers(g, s) : []; if (!heard.length) return;
  for (const body of new Set(ownedUpTo(g, words, (b) => heard.some((n) => b.asked?.[n] && !b.asked[n].isDone)))) {
    const { about } = body, f = g.factionOf(about);
    body.confessed = S.min; for (const one of Object.values(body.asked ?? {})) one.isDone = true;
    if (S.wrongs && body.event) S.wrongs = S.wrongs.filter((d) => d.case !== body.event);
    if (f) sway(f, -2 - (body.factionShift ?? 0), about);
    delete body.factionShift;
    const n = deed(about); if (n) { S.events[n - 1].isDeath = true; wordOf(about, n); }
    // Whoever was with the player then has known it all along: it is the one deed, and now it is out.
    const old = S.wrongs?.find((d) => d.what === "killed" && d.about === about);
    if (old) Object.assign(old, { saw: [...new Set([...old.saw, ...heard])], at: [...g.spot()], min: S.min, knownFrom: S.min, event: n ?? null });
    else rememberDeed(g, { ...s, at: g.spot() }, about, "killed", body.weight ?? 3, n ?? null, { saw: heard, knownFrom: S.min });
  }
}

function suspect(g, body, name) {
  if (body.suspected !== undefined || body.cleared !== undefined) return;
  const { S } = g, f = g.factionOf(body.about), why = g.say("unseen.standing", { about: body.about });
  body.suspected = S.min; body.suspectedBy = name; body.suspectedAt = [...g.spot()];
  if (f) body.factionShift = shift(g, f, -1, why, { who: body.about })?.by;
  settleFeelings(g, body);
  rememberDeed(g, { at: body.at }, body.about, "suspected", 1, null,
    { saw: Object.keys(body.asked), knownFrom: S.min, case: body.event });
}

export function answerWhere(g, s, name, body, words) {
  const asked = body?.asked?.[name];
  if (!asked || asked.isDone || !causeToAsk(g, name, body)) return;
  asked.isDone = true;
  const how = answerKind(g, body, words, s.rolls);
  if (how === "suspected") suspect(g, body, name);
  else {
    asked.isCleared = true;
    if (body.cleared === undefined) { body.cleared = g.S.min; body.clearAt = [...g.spot()]; }
    settleFeelings(g, body);
  }
  return g.say(`unseen.${how}`, wordsOf(g, name, body));
}

function settleFeelings(g, body) {
  const { S } = g, f = g.factionOf(body.about), known = body.changed ??= {};
  if (body.factionShift && body.cleared !== undefined && g.faction(f)?.members.some((n) => S.people[n]?.hurt < 4 && isClearedFor(g, n, body))) {
    shift(g, f, -body.factionShift, g.say("unseen.cleared-standing", { about: body.about }), { who: body.about });
    delete body.factionShift;
  }
  for (const [name, one] of Object.entries(S.people)) {
    if (one.hurt >= 4 || (known[name] === undefined && !isDearTo(g, name, body.about))) continue;
    if (isClearedFor(g, name, body)) {
      if (known[name]) one.feel = Math.min(3, (one.feel ?? 0) + known[name]);
      delete known[name];
    } else if (known[name] === undefined && hearsSuspicion(g, name, body.event)) {
      const before = one.feel ?? 0;
      one.feel = Math.max(-3, before - 1);
      known[name] = before - one.feel;
    }
  }
}

export function meetQuestions(g, names) {
  for (const body of g.S.bodies ?? []) {
    for (const name of names) {
      const asked = body.asked?.[name];
      if (asked?.isAway) asked.isAway = false;
    }
  }
}

/** Leaving counts only after hearing the question, and only once per encounter. */
export function leaveQuestions(g, stillHere) {
  for (const body of g.S.bodies ?? []) {
    for (const [name, asked] of Object.entries(body.asked ?? {})) {
      if (asked.isDone || asked.isAway || stillHere.includes(name) || !causeToAsk(g, name, body)) continue;
      asked.isAway = true;
      if (++asked.walks < 2) continue;
      asked.isDone = true;
      suspect(g, body, name);
      g.asides.push(g.say("unseen.suspected", wordsOf(g, name, body)));
    }
  }
}

export function suspicionLines(g, s, name) {
  const out = [];
  for (const body of g.S.bodies ?? []) {
    if (!hasHeard(g, name, body)) continue;
    if (isClearedFor(g, name, body)) {
      if (!causeFor(g, name, body, false) && !body.asked?.[name]) continue;
      out.push(`has heard the player was cleared over the death of ${body.about}; if it comes up, says they were wrong to suspect the player`);
      continue;
    }
    const why = causeToAsk(g, name, body), asked = body.asked?.[name];
    if (!why || asked?.isDone) continue;
    if (!asked) {
      if (!s.words || isSuspicionVisit(g.S.coming) && g.S.coming.who === name) continue;
      const tell = s.put("r", { cls: "suspicion", by: name, event: body.event });
      out.push(`if spoken to, asks where the player was ${times[partOfDay(body.min)]}, because ${body.about} was found dead and ${why === "near" ? "the player was seen near the place" : "the player had quarrelled with them"}. The player is only being asked. List tell ${tell}; code gives the question, so do not repeat it or suggest an answer`);
      continue;
    }
    const tell = s.put("r", { cls: "alibi", by: name, event: body.event });
    const proof = alibisFor(g, body).map((x) => `${x.who}, ${x.place ?? "out in the open"}, ${times[partOfDay(x.from)]}`);
    s.keeps.push(`For ${name}'s question about ${body.about}, true sightings: ${proof.join(" | ") || "none"}. Naming a witness or place on this list holds even if the player was also seen nearby. Otherwise an answer is believed only on hard guile; a refusal fails. Never hint at an alibi or at guilt. List tell ${tell} for the player's answer, without giving its verdict: code tells it`);
  }
  return out;
}

export function useQuestion(g, s, t, words, isAsked, list) {
  const body = bodyOf(g, t.event);
  if (!isAsked || !body) return "the player is not speaking to them";
  if (t.cls === "alibi" && list.some((c) => ["go", "travel", "board"].includes(c.do))) return undefined;
  const text = t.cls === "suspicion" ? askWhere(g, t.by, body) : answerWhere(g, s, t.by, body, words);
  if (text) g.receipts.push(text);
}

/** If the game master leaves the tell out, an answer to an open question still counts. */
export function unlistedAnswer(g, s, words, list) {
  if (list.some((c) => ["go", "travel", "wait", "teach", "make", "craft", "climb", "board"].includes(c?.do) ||
    (c?.do === "tell" && ["suspicion", "alibi"].includes(s.ids[c.id]?.cls)))) return;
  const replies = Object.values(s.ids).filter((t) => ["alibi", "suspicion"].includes(t.cls));
  const said = g.reads.fold(words).toLowerCase();
  const named = (t) => isNamedIn(said, g.reads.fold(firstName(t.by)).toLowerCase());
  // Whatever else the player does while somebody waits for an answer is no answer: walking off twice is. Nor is a greeting.
  const told = said.replace(/[^.!?;]*[?]/g, " "), isAnswer = g.reads.ACCOUNTS.test(told) || g.reads.ALIBI_REFUSAL.test(said) || g.reads.SAYS_WHERE.test(said);
  const isAlibi = (x) => x.cls === "alibi" && (isAnswer || answerKind(g, bodyOf(g, x.event), words, { guile: {} }) === "true");
  const t = replies.find((x) => named(x) && (x.cls !== "alibi" || isAlibi(x))) ?? replies.find(isAlibi) ?? (g.reads.TALKS.test(said) ? replies.find((x) => x.cls !== "alibi") : null);
  if (t) useQuestion(g, s, t, words, true, list);
}

// What those who are more than they seem ask of whoever has found them out, and what comes of doing it, or of not. Each thing goes by
// the aim somebody has, as `data/natures.json` names it, and only somebody whom the player knows asks anything.
import { DAY } from "./day.mjs";
import { far } from "./ground.mjs";
import { asker, endNature, isSleeping, letOut } from "./natures.mjs";
import { presentAt } from "./people.mjs";
import { remedyOf } from "./remedies.mjs";
import { isLate, moonOf } from "./sky.mjs";
import { zoneOf } from "./zones.mjs";

const DUSK = 1170, CHANGE = 1260, DAWN = 300, EARSHOT = 40, WEEK = 7 * DAY, LESSONS = 3, TRAVELS = 10 * DAY, FRESH = 6 * DAY, MONTH = 28 * DAY;
/** Whose asking comes down to keeping quiet, and what then comes about after a week, if anything can be seen of it. */
const QUIET = { watch: null, settle: "asks.settled", peace: null, family: "asks.family" };
const minuteOf = (S) => S.min % DAY, dayOf = (min) => Math.floor(min / DAY) * DAY;
const better = (one, most, by = 1) => { one.feel = Math.max(one.feel ?? 0, Math.min(most, (one.feel ?? 0) + by)); };
const isAwake = (g, name) => g.S.people[name].hurt < 3 && !isSleeping(g, name);
const doorOf = (g, name) => g.ground.door(g.ground.building(g.S.people[name].home));

/** The night on which somebody can still be bolted in: it is dusk, the moon is full, and they have not changed yet. */
const isTime = (S) => { const { phase } = moonOf(S.min), m = minuteOf(S); return phase >= 13 && phase <= 15 && m >= DUSK && m < CHANGE; };
const isShut = (S, night) => Boolean(night.shut && night.shut.until > S.min);
const isByDoor = (g, name) => Boolean(g.S.node.at) && far(g.S.node.at, doorOf(g, name)) < EARSHOT;

/** What the player knows of the last nights of full moon, that somebody would want to be told. */
const heardOf = (g, night) => (night.signs ?? []).map((n) => g.S.events[n - 1]).filter((e) => e?.heard != null && g.S.min - e.min < MONTH && e.sign !== "bolt");
/** Troubles of the last days that the player has heard of, and could bring word of. */
const troubles = (g) => g.S.events.filter((e) => e.heard != null && e.who !== "you" && g.S.min - e.min < FRESH && ["brawl", "step", "found-dead", "great", "revenge"].includes(e.kind));
const othersLike = (g, name, id) => [
  ...(g.S.known.natures ?? []).filter((n) => n !== name && asker(g, n)?.id === id),
  // And those found out in other lands, where the player has been.
  ...Object.values(g.S.away ?? {}).flatMap((z) => (z.known?.natures ?? []).filter((n) => n !== name && z.masks?.[n]?.hidden?.id === id && z.people?.[n]?.hurt < 4 && !z.night?.[n]?.hasFled)),
];

/** The nights of the last full moon that is over: the days they began on, once it is light after the third. */
function lastMoon(min) {
  const last = Math.floor((min - DAWN) / DAY) - 1;
  for (let day = last; day > last - 28 && day >= 0; day--) if (moonOf(day * DAY + CHANGE).phase === 15) return [day - 2, day - 1, day];
  return [];
}
/** What became of each night since the promise was made: "kept", "opened" or "missed", by the day it began on. */
const mark = (ask, start, how) => { (ask.nights ??= {})[Math.floor(start / DAY)] = how; };

/** What the game master is told of it, for somebody the player knows about. */
export function askLines(g, s, name) {
  const one = asker(g, name); if (!one) return [];
  const { night, aim, id } = one, ask = night.ask ?? {}, { S } = g, put = (cls) => s.put("r", { cls, name }), out = [];
  if (!ask.agreed && !ask.done) out.push(`If the player agrees in plain words to what they ask, list tell ${put("ask-yes")}`);
  if (aim === "lock" && ask.agreed) out.push(`The player has promised to bolt them into the shed on the three nights of the full moon, between half past seven and nine in the evening${isTime(S) ? ", which is now: the player does it by hand" : ""}${ask.kept ? `. They have done so ${ask.kept === 1 ? "once" : `${ask.kept} times`}, and it held` : ""}${ask.opened ? ". Once they opened the door too soon" : ""}${ask.missed ? ". Once they did not come, and the night went as it goes" : ""}`);
  if (aim === "cure") { const has = S.carried.filter((k) => isCure(g, k)); out.push(`Only the strongest kind of remedy there is would cure them, given to them for good. ${has.length ? `The player carries one: ${has[0]}. If they hand it over, list give` : "The player carries none, and may be told that they have heard of such a thing and never found it"}`); }
  if (aim === "know" && !ask.done) { const facts = heardOf(g, night); out.push(facts.length ? `The player has heard: ${facts.map((e) => e.textEn).join("; ")}. If they tell them any of it, list tell ${put("ask-told")}` : "The player has heard nothing of those nights yet, and can only ask about"); }
  if (aim === "kin" && !ask.done) { const like = othersLike(g, name, id); if (like.length) out.push(`The player knows of another: ${like.join(", ")}. If they say so, list tell ${put("ask-told")}`); }
  if (aim === "watch" && ask.agreed) { const facts = troubles(g).slice(-3); if (facts.length && !(ask.told > S.min - DAY)) out.push(`The player could bring them word of this: ${facts.map((e) => e.text).join("; ")}. If they do, list tell ${put("ask-told")}`); }
  if (aim === "teach" && ask.agreed && !ask.done) out.push(canLearn(g, name, ask) ? `They can teach the player tonight, lesson ${(ask.lessons ?? 0) + 1} of ${LESSONS}: standing still, listening, being nobody. If the player asks for it, tell it, and list tell ${put("ask-told")}` : `They teach only by night, one lesson each night, with nobody else there. The player has had ${ask.lessons ?? 0} of ${LESSONS}`);
  if (aim === "teach" && ask.done) out.push("They have taught the player all they can, and offer to hand it on to them for good. That is the player's to take or leave, by hand, and nobody presses them");
  if (ask.done && aim !== "teach") out.push("The player has done what they asked, and they do not forget it");
  return out;
}
const canLearn = (g, name, ask) => isAwake(g, name) && isLate(g.S.min) && !(ask.learned >= dayOf(g.S.min - DUSK)) && (ask.lessons ?? 0) < LESSONS && presentAt(g, g.S.node).filter((n) => !g.person(n).beast).length === 1;

/** The player has agreed to it, or has done what words can do. Gives a reason why not, or nothing. */
export function askTold(g, t, isAsked, words = "") {
  const one = asker(g, t.name); if (!isAsked || !one || !isAwake(g, t.name)) return "the player has said nothing of the kind to them";
  const { night, aim, id } = one, { S } = g, ask = night.ask ??= {}, who = t.name, them = S.people[who], tell = (key, more = {}) => g.receipts.push(g.say(key, { who, ...more }));
  if (t.cls === "ask-yes") {
    if (ask.agreed || ask.done) return;
    if (refuses(g, aim, words)) return "the player has not agreed to it";
    ask.agreed = S.min; g.note("done", g.say("asks.agreed", { who }));
    // Whoever only asks for silence is asking for a promise like any other of its kind.
    if (aim in QUIET && night.promise == null && !night.spoken) night.promise = S.min;
    // One promise, however it was put: the game master may have written it down in words of its own.
    S.deals = S.deals.filter((d) => !(d.with === who && d.min === S.min && !d.keepsNature && !d.isAsk && isSameAsk(g, aim, d.what)));
    const isKept = (d) => d.with === who && d.done === undefined && (aim in QUIET ? d.keepsNature : d.isAsk);
    if (!S.deals.some(isKept)) S.deals.push({ with: who, what: g.say(aim in QUIET ? "nature.keep" : `asks.${aim}`), min: S.min, meant: true, ...(aim in QUIET ? { keepsNature: true } : { isAsk: true }) });
    return;
  }
  if (aim === "teach" && ask.agreed && canLearn(g, who, ask)) {
    ask.learned = dayOf(S.min - DUSK); ask.lessons = (ask.lessons ?? 0) + 1; tell("asks.lesson", { n: ask.lessons, of: LESSONS });
    if (ask.lessons === LESSONS) { finish(g, who, night); better(them, 3); }
    return;
  }
  if (aim === "know" && heardOf(g, night).length) {
    better(them, 3); finish(g, who, night);
    // Somebody came to harm by them. From now on there is only one thing they want.
    if (night.harmed) { S.masks[who].hidden = { ...S.masks[who].hidden, aim: "lock" }; night.ask = {}; tell("asks.knows-harm"); } else tell("asks.knows");
    return;
  }
  if (aim === "kin" && othersLike(g, who, id).length) { better(them, 3, 3); them.awayUntil = S.min + TRAVELS; them.post = null; finish(g, who, night); tell("asks.found-kin"); return; }
  if (aim === "watch" && ask.agreed && troubles(g).length) { ask.told = S.min; better(them, 3); tell("asks.watch-told"); return; }
  return "there is nothing of the kind to tell them now";
}

function finish(g, who, night) { night.ask.done = g.S.min; for (const d of g.S.deals) if (d.with === who && d.isAsk) d.done ??= g.S.min; }

/** The strongest there is, and no sham. */
const isCure = (g, kind) => { const r = remedyOf(g, kind); return Boolean(r && !r.isSham && r.strength >= 3); };
/** Whether the player's words are a plain no. "No, I won't tell anybody" is a yes to whoever asks for silence. */
function refuses(g, aim, words) {
  const { REFUSES, BARE_NO, NEGATES, AGREES, KEEPS_QUIET, NATURE_PROMISE } = g.reads, isQuiet = aim in QUIET, clauses = words.replace(/[^.!?;]*[?]/g, " ").split(/[.,;:!"“”«»¡¿]+/);
  // Whatever was said last holds: "No, don't worry, I'll do it."
  return clauses.map((x) => {
    if (isQuiet && (KEEPS_QUIET.test(x) || (NATURE_PROMISE.test(x) && !NEGATES.test(x)))) return false;
    if (REFUSES.test(x) || BARE_NO.test(x) || (NEGATES.test(x) && askedIn(g, aim).test(x))) return true;
    return AGREES.test(x) ? false : null;
  }).filter((x) => x !== null).at(-1) ?? false;
}
const askedIn = (g, aim) => g.reads.ASKED[aim in QUIET ? "quiet" : aim];
/** A deal that is about that and nothing more: with anything else in it, it is kept whole. */
const isSameAsk = (g, aim, what) => { const said = g.reads.fold(what); return askedIn(g, aim).test(said) && !g.reads.ALSO.test(said); };
/** Whether this has just been promised, as what they asked, so that it need not be written down twice. */
export const isJustAgreed = (g, name, what) => { const one = asker(g, name); return Boolean(one) && one.night.ask?.agreed === g.S.min && isSameAsk(g, one.aim, what); };
/** Something has been given to somebody: if it is what they have been looking for, it is over. */
export function givenTo(g, name, kind) {
  const one = asker(g, name); if (one?.aim !== "cure" || !isCure(g, kind)) return;
  g.S.people[name].feel = 3; (one.night.ask ??= {}); finish(g, name, one.night); endNature(g, name);
  const text = g.say("asks.cured", { who: name }); g.note("done", text); g.receipts.push(text);
}

/** What can be done with one's hands, and with whom: [{ how, name }]. Never anything about somebody the player knows nothing of. */
export function askHands(g) {
  const { S } = g, here = presentAt(g, S.node);
  return (S.known.natures ?? []).flatMap((name) => {
    const one = asker(g, name); if (!one || S.foe) return [];
    const { night, aim } = one, ask = night.ask ?? {};
    if (aim === "lock" && isShut(S, night)) return isByDoor(g, name) && (minuteOf(S) >= CHANGE || minuteOf(S) < DAWN) ? [{ how: "open-up", name }] : [];
    if (aim === "lock" && ask.agreed && isTime(S) && here.includes(name) && isAwake(g, name)) return [{ how: "bolt-in", name }];
    if (aim === "teach" && ask.done && !S.ownNature && here.includes(name) && isAwake(g, name)) return [{ how: "take-on", name }];
    return [];
  });
}
export const isAskHand = (how) => ["open-up", "bolt-in", "take-on"].includes(how);
export function askHand(g, how, name, advance) {
  if (!askHands(g).some((x) => x.how === how && x.name === name)) return "no.asks-not-now";
  const { S } = g, { night, id, animal } = asker(g, name), say = (key) => g.asides.push(g.say(key, { who: name }));
  if (how === "bolt-in") {
    const day = dayOf(S.min);
    Object.assign(S.people[name], { post: null, errand: null }); night.shut = { day, until: day + DAY + DAWN }; say("asks.bolted");
    g.arrive({ at: g.ground.settle(doorOf(g, name)) }, 10);
  } else if (how === "open-up") {
    mark(night.ask, night.shut.day, "opened"); night.shut = null; night.ask.opened = S.min; S.people[name].feel = Math.max(-3, (S.people[name].feel ?? 0) - 2); say("asks.opened"); letOut(g, name);
  } else {
    // It was offered, and they have taken it: the one gives it up, and the other has it.
    S.ownNature = { id, animal, fed: S.min, known: { [zoneOf(S)]: { [name]: { min: S.min, at: [...g.spot()], hasProof: true, isKept: true } } } };
    S.people[name].feel = 3; endNature(g, name); say("asks.taken"); g.note("done", g.say("asks.taken", { who: name }), true); advance(30);
  }
}
export const asksView = (g) => askHands(g).map(({ how, name }) => ({ how, label: `asks.${how}`, who: `n${g.numberOf(name)}`, name }));

/** Whether somebody the player keeps faith with is about by night, and keeps robbers away. */
export const isWatchedOver = (g) => (g.S.known.natures ?? []).some((name) => { const one = asker(g, name); return one?.aim === "watch" && one.night.ask?.agreed && !one.night.spoken && g.castOf(name).isNear(g.spot()); });

/** What the game master is told near a shed with somebody in it: the player's hand opens it, and nothing they say. */
export const shedLines = (g) => (g.S.known.natures ?? []).flatMap((name) => {
  const one = asker(g, name); if (!one || !isShut(g.S, one.night)) return [];
  const home = g.S.people[name].home; if (!isByDoor(g, name) && !(g.S.node.room && g.ground.building(g.S.node.room).id === home)) return [];
  return [`${name} is bolted into the shed outside this house for the night, as they asked, and is nowhere else. Only the player drawing the bolt by hand lets them out, which is not yours to tell. If the player tries to open it in words, tell that their hand is on the bolt and no more`];
});

/** The time that passes between them. Called for each of them whenever the clock moves on, by the half hour. */
export function tendAsk(g, name) {
  const one = asker(g, name); if (!one) return;
  const { night, aim } = one, { S } = g, them = S.people[name], ask = night.ask;
  if (night.shut && S.min >= night.shut.until) {
    mark(ask, night.shut.day, "kept"); night.shut = null; them.post = { node: { at: doorOf(g, name) }, until: S.min + 60 };
    ask.kept = (ask.kept ?? 0) + 1; better(them, 3);
    if (S.isPlaying && isByDoor(g, name)) g.asides.push(g.say("asks.morning", { who: name }));
  } else if (isShut(S, night) && S.isPlaying && isByDoor(g, name)) {
    // They were told that they would hear this, and what not to do.
    const n = { 1320: 1, 0: 2, 180: 3 }[minuteOf(S)]; if (n && night.shut.begged !== S.min) { night.shut.begged = S.min; g.asides.push(g.say(`asks.begs-${n}`, { who: name })); }
  }
  if (!ask?.agreed) return;
  if (aim === "lock") {
    const miss = (start) => {
      if (start <= ask.agreed || ask.nights?.[Math.floor(start / DAY)]) return;
      mark(ask, start, "missed");
      // It is held against the player once for each full moon.
      if (!(ask.missed > start - 5 * DAY)) them.feel = Math.max(-3, (them.feel ?? 0) - 1);
      ask.missed = start;
    };
    if (night.isAnimal) miss(night.start);
    // The promise was for all the nights there were left of it, and is settled only when the last is over.
    const nights = lastMoon(S.min).filter((day) => day * DAY + CHANGE > ask.agreed);
    // Whoever was far away then was not there either.
    for (const day of nights) miss(day * DAY + CHANGE);
    if (nights.length && nights.every((day) => ask.nights?.[day] === "kept")) for (const d of S.deals) if (d.with === name && d.isAsk) d.done ??= S.min;
  }
  if (aim in QUIET && !ask.done && !night.spoken && S.min - ask.agreed >= WEEK) {
    finish(g, name, night); better(them, 3); const { other } = S.masks[name].hidden;
    if (QUIET[aim] && S.people[other]?.hurt < 4 && S.people[other].home) S.events.push({ n: S.events.length + 1, min: S.min, loud: true, about: other, who: other, faction: null, heard: null, kind: "mended", building: S.people[other].home, text: g.say(QUIET[aim], { other }) });
  }
}

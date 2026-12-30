// Changes are proposed by the game master and judged here. Nothing is kept from a list with a fault in it.
import { isAnimal, natureRefuses } from "./own-nature.mjs";
import { askTold, givenTo, isJustAgreed } from "./asks.mjs";
import { isNightBeast, isSleeping, ownNature, shareWounds, speakOfNature } from "./natures.mjs";
import { swayFeeling, wordOf } from "./bonds.mjs";
import { isConcealed, uncover } from "./fame.mjs";
import { giveBack, isTreasure, paperWords, takenUp } from "./hoard.mjs";
import { handle } from "./traps.mjs";
import { climb } from "./climbing.mjs";
import { greatDeed, swayGreat } from "./great.mjs";
import { heal, isDear, wouldHeal } from "./remedies.mjs";
import { nameIn } from "../eye/bag.js";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { message } from "./words.mjs";
import { bearing, far, REACH } from "./ground.mjs";
import { isBloodVisit, record } from "./factions.mjs";
import { callThem, hasRoomFor, heldBy, shove, standDown, strike, struckBy } from "./fight.mjs";
import { yours } from "./story.mjs";
import { FLOOR, inside, isLocked, isOpen, ownersOf } from "./holding.mjs";
import { isDouble, means } from "./masks.mjs";
import { askedAbout, bloodPrice, playerBlow, rememberDeed } from "./regard.mjs";
import { DAY, whereIs } from "./people.mjs";
import { isInReach, keyFor, shut, strangerWords } from "./scene.mjs";
import { claim } from "./self.mjs";
import { callIt, improvise, isBeset, isUnnamed, make, order, skillUsed } from "./making.mjs";
import { addKnack, lockLook, practise, teach, triedLock } from "./skills.mjs";
import { shift } from "./standing.mjs";
import { companions, confess, trackBlow, unlistedAnswer, unseenKilling, useQuestion, watchers } from "./unseen.mjs";
import { retold } from "./tales.mjs";
import { alongOf, amend, animalTerms, isAlong, isTreat, join, minds, mortal, obeys, onslaught, takeAnimal, tell, wouldCome } from "./party.mjs";
import { fit } from "./trek.mjs";
import { passagesHere, termsOf } from "./zones.mjs";
import { bank, buy, coinsIn, countIn, gain, limitIn, offerIn, pay, peaceOf, pence, priceOf, sell, settleTerms, sumsIn } from "./trade.mjs";

const clampFeel = (n) => Math.max(-3, Math.min(3, n));
const LONGEST_WAIT = 600;

/**
 * Words never carry the player about out of doors: they are asked first, and only somewhere they have been
 * before. Anywhere else they must find for themselves. `building` is null for a road or a bridge.
 */
function offerTrip(g, s, building) {
  const { S, ground } = g;
  if (!building) { S.trip = { building: null, canGo: false, line: ["trip.road"] }; return; }
  const door = ground.door(ground.building(building)), n = ground.minutes(s.at, door), canGo = S.been.includes(building);
  S.trip = { building, canGo, line: [canGo ? "trip.go" : S.known.places.includes(building) ? "trip.lies" : "trip.unknown", { place: g.shown(g.placeName(ground.building(building))), n, where: { label: ["where", `to the ${bearing(s.at, door)}`] } }] };
}

/** Changes how a faction feels, and its enemy the other way when it matters. */
export function sway(g, name, by, why, who = null, blow = null) {
  const keep = (name, row) => {
    if (!row || !blow) return;
    row.blow = blow.key;
    blow.shifts.push({ name, by: row.by });
  };
  const state = g.S.factions[name];
  if (blow && !blow.saw.length) {
    blow.stir = { name, was: state.stirred, by: state.stirredBy };
    state.stirredBy = blow.key;
  } else delete state.stirredBy;
  keep(name, shift(g, name, by, why, { who }));
  if (by < 0) minds(g, null, g.say("along.own", { faction: name }), { side: name });
  g.S.factions[name].stirred = g.S.min;
  if (Math.abs(by) >= 2 && g.S.factions[g.faction(name).enemy]) keep(g.faction(name).enemy, shift(g, g.faction(name).enemy, -Math.sign(by), why, { who, via: name }));
}

/** Something between the player and one person, which that person will not forget. */
const recall = (g, who, text) => { g.S.dealings.push({ who, text, min: g.S.min }); };

/** Other people hear what the player does, so it goes down as an event like any other. */
export function deed(g, s, text, isLoud, about = null, more = {}) {
  // Where there is no house for days, there is nobody to hear of it either.
  if (!g.ground.buildings.length) return;
  const near = g.ground.around(s.at).buildings, b = s.building ?? (near.length ? near : g.ground.buildings).reduce((x, y) => (far(x.at, s.at) < far(y.at, s.at) ? x : y));
  record(g, { who: "you", kind: "deed", text, loud: isLoud, about, building: b.id, faction: null, ...more });
  return g.S.events.at(-1).n;
}
/** The same for a deed by its name, which may be told again in another story. `kind` is what was taken, if anything was. What nobody saw is told nowhere else. */
function doneBy(g, s, name, words, about = null, kind = null) { return deed(g, s, g.say.fill(g.story.deeds[name] ?? PICKED, { you: g.called, ...words }), true, about, about || watchers(g, s).length ? retold(g, name, words, kind) : {}); }

/** What a blow at somebody leaves behind, in their own mind and in others'. */
const blows = (g, s, name, blow) => ({ recall: (text) => recall(g, name, text), sway: (f, by, why) => sway(g, f, by, why, name, blow), deed: (text, deedName) => {
  const n = deed(g, s, text, true, name, deedName ? retold(g, deedName, { who: name }) : {}), isDown = g.S.people[name].hurt >= 3;
  // Those who care for them hear of it. Whoever came for a fight and lost it has less to complain of.
  if (n) {
    if (blow) blow.events.push(n);
    wordOf(g, name, deedName === "beaten" ? 3 : deedName === null ? 2 : 1, isDown ? "beat {who} senseless" : "struck {who}", n);
  }
  return n;
} });
/** Something to eat makes a friend of an animal, once a day. */
function feed(g, name, kind) { const one = g.S.people[name]; drop(g.S.carried, kind); if (one.fedOn === Math.floor(g.S.min / DAY)) return; one.fedOn = Math.floor(g.S.min / DAY); one.feel = clampFeel((one.feel ?? 0) + 1); }

const SAME = 60;
/** Helping oneself to what is not one's own. It is only a deed if somebody sees it; then it is talked of like any other. */
function steal(g, s, piece, kind) {
  const { S } = g, seen = watchers(g, s), owners = ownersOf(g, s.building), key = `${s.building.id}/${S.key}`;
  minds(g, "theft", `the player took ${kind} from the ${piece.kind}, which was not theirs`);
  if (!seen.length) return;
  for (const n of seen) recall(g, n, `they saw the player take ${kind} from the ${piece.kind}, which is not the player's`);
  // Emptying one chest is one theft, not three.
  if (S.stole && S.stole.key === key && S.min - S.stole.min < SAME) return;
  S.stole = { key, min: S.min };
  for (const n of seen.filter((x) => owners.includes(x))) { const one = S.people[n]; one.feel = clampFeel((one.feel ?? 0) - 1); }
  const owner = owners.find((n) => seen.includes(n)) ?? null, n = doneBy(g, s, "stole", { thing: g.named(kind), piece: g.named(piece.kind), place: g.named(s.building.kind) }, owner, kind); if (n && owner) wordOf(g, owner, 1, "stole from {who}", n);
}

const boxOf = (S, piece) => (S.boxes[piece.id] ??= { things: [...piece.things], mine: [] });
/** Opens a piece of furniture, with its key if it has a lock and the player carries that. */
function openPiece(g, piece, opened) {
  const { S } = g;
  if (isLocked(g, piece)) { if (!S.carried.includes(piece.key)) return "it is locked"; addTo(S.unlocked, piece.id); }
  if (!isOpen(g, piece)) opened.push({ kind: piece.kind, things: [...inside(g, piece)] });
  boxOf(S, piece); addTo(S.open, piece.id);
}

/** Whoever is in the room sees the player going through it, and will not forget; once is enough to remember. */
export function seenSearching(g, s, what) {
  const { S } = g, text = `the player went through the ${s.building.kind} in front of them, searching ${what}`, start = `the player went through the ${s.building.kind}`;
  for (const n of watchers(g, s)) if (!S.dealings.some((d) => d.who === n && d.text.startsWith(start) && S.min - d.min < DAY)) recall(g, n, text);
}

export const ARMS_FULL = "the player's arms are full";
const PICKED = "{you} was seen picking the lock of the {piece} at the {place}";
/** The most the player will pay for a lesson or a piece of work. What they have handed over or spent this turn came out of the sum they named. */
const agreed = (g, t, words, once) => Math.min(t.price, limitIn(g, words) - (once.paid ?? 0) - (once.spent ?? 0));
/** Whether an animal of the player's is put to a locked way out of doors, and has it down. */
export const pulls = (g, s, id) => { const name = s.ids[typeof id === "string" ? id : ""]?.name; return Boolean(name && g.S.node.at && isAlong(g.S, name) && !alongOf(g.S, name).waits && g.person(name).carries >= 3 && obeys(g, name).plain && s.rolls.might.normal); };
const RULES = {
  /** Somebody comes along from now on. Where it costs something, the player is asked on the page first. */
  join: ({ g, s, t, c, S }) => {
    if (t.cls !== "person") return "join needs the id of a person or an animal";
    if (!g.person(t.name).beast) {
      const { wage, why } = wouldCome(g, s, t.name); if (why) return `they will not come: ${t.name} ${why}`;
      if (wage) { S.trip = { join: t.name, price: wage, canGo: true, line: ["trip.join", { who: S.known.people.includes(t.name) ? t.name : strangerWords(g, g.person(t.name)), sum: pence(g, wage) }] }; return undefined; }
      return void join(g, t.name);
    }
    const terms = animalTerms(g, t.name, s.rolls), p = g.person(t.name);
    if (terms.why) return `it ${terms.why}`;
    if (!terms.price) { if (!terms.wins) return "the dice say that it keeps its distance"; if (terms.treat) drop(S.carried, terms.treat); return void join(g, t.name); }
    if (c.how !== "steal") { S.trip = { join: t.name, price: terms.price, canGo: true, line: ["trip.buy-animal", { who: t.name, sum: pence(g, terms.price) }] }; return undefined; }
    // It is somebody's living. Whoever sees it led off says so.
    minds(g, "theft", `the player led off ${t.name}, which was ${p.owner}'s`);
    if (watchers(g, s).length) { const one = S.people[p.owner]; one.feel = clampFeel((one.feel ?? 0) - 2); for (const n of watchers(g, s)) recall(g, n, `they saw the player lead off ${t.name}, the ${p.kind} of ${p.owner}`); deed(g, s, g.say("along.deed-stole", { you: g.called, animal: g.named(p.kind), who: p.owner }), true, p.owner); }
    takeAnimal(g, t.name); join(g, t.name);
  },
  /** Asking something of whoever goes along. */
  urge: ({ g, s, t, c, S, once }) => {
    if (t.cls !== "person" || !isAlong(S, t.name)) return "urge needs the id of somebody who goes along with the player";
    if (["help", "stay", "wait", "come", "part"].includes(c.to) && !(c.to === "help" && g.person(t.name).beast)) { const no = tell(g, t.name, c.to); return no ? `that cannot be asked of them now (${no})` : undefined; }
    if (!g.person(t.name).beast) return '"to" must be help, stay, wait, come or part for a person';
    if (!["do", "strike", "help"].includes(c.to) || alongOf(S, t.name).waits) return '"to" must be do, strike, wait, come or part for an animal at hand';
    const treat = s.ids[typeof c.with === "string" ? c.with : ""], will = obeys(g, t.name), isFed = treat?.cls === "carried" && S.carried.includes(treat.kind) && isTreat(g, treat.kind) && !g.person(t.name).isMachine;
    if (!will.plain && !(will.fed && isFed)) return "the dice say that it will not budge";
    if (isFed) feed(g, t.name, treat.kind);
    if (c.to === "do") return undefined;
    if (c.to === "help") { amend(g, t.name, { order: "help" }); return undefined; }
    const at = s.ids[typeof c.at === "string" ? c.at : ""];
    if (at?.cls !== "person" || isAlong(S, at.name) || S.people[at.name].hurt >= 3) return '"at" must be the id of somebody here who is on their feet';
    if (once.has("blow")) return "one blow a turn is enough";
    once.add("blow");
    trackBlow(g, s, at.name, (blow) =>
      strike(g, s, at.name, null, { ...blows(g, s, at.name, blow), by: { name: t.name, them: onslaught(g, t.name, at.name) } }));
  },
  shove: ({ g, s, t, S, once }) => {
    if (t.cls !== "person" || S.people[t.name].hurt >= 3) return "shove needs the id of somebody here who is on their feet";
    if (once.has("blow")) return "one blow a turn is enough";
    once.add("blow");
    trackBlow(g, s, t.name, (blow) => shove(g, s, t.name, blows(g, s, t.name, blow)));
  },
  open: ({ g, t, S, opened }) => (t.piece ? openPiece(g, t.piece, opened) : t.cls !== "way" ? "only a way out can be opened" : shut(g, t.link) === "locked" ? "it is locked" : void addTo(S.open, t.link.id)),
  close: ({ t, S }) => (t.piece ? void drop(S.open, t.piece.id) : t.cls !== "way" ? "only a way out can be closed" : void drop(S.open, t.link.id)),
  force: ({ g, s, t, c, S, opened }) => {
    if (t.piece) {
      if (!isLocked(g, t.piece)) return "it is not locked";
      if (!s.rolls.might.hard) return "the dice say it holds";
      addTo(S.unlocked, t.piece.id); openPiece(g, t.piece, opened);
      doneBy(g, s, "broke", { piece: g.named(t.piece.kind), place: g.named(s.building.kind) });
      return undefined;
    }
    if (t.cls !== "way" || shut(g, t.link) !== "locked") return "only a locked way can be forced";
    if (!isInReach(g, t)) return "it is too far off";
    if (!s.rolls.might.hard && !pulls(g, s, c.with)) return "the dice say it holds";
    addTo(S.unlocked, t.link.id); addTo(S.open, t.link.id);
    if (t.building) doneBy(g, s, "forced", { place: g.named(g.ground.building(t.building).kind) });
  },
  unlock: ({ g, t, S }) => (t.piece ? (!isLocked(g, t.piece) ? "it is not locked" : !S.carried.includes(t.piece.key) ? "the player does not carry its key" : void addTo(S.unlocked, t.piece.id)) : t.cls !== "way" || shut(g, t.link) !== "locked" ? "it is not a locked way" : !S.carried.includes(keyFor(g, t.link)) ? "the player does not carry its key" : void addTo(S.unlocked, t.link.id)),
  /** Quietly, with the right skill and tools. Whether it opens was settled by the dice. */
  pick: ({ g, s, t, S, opened }) => {
    const id = t.piece?.id ?? t.link?.id, isShut = t.piece ? isLocked(g, t.piece) : t.cls === "way" && shut(g, t.link) === "locked";
    if (!isShut) return "it is not locked";
    if (!isInReach(g, t)) return "it is too far off";
    const { can, why, opens, name } = lockLook(g, s.dice, id), kind = t.piece?.kind ?? t.kind, place = s.building?.kind ?? "door";
    if (!can) return why;
    triedLock(g, id); practise(g, name); minds(g, "picking", `the player picked the lock of the ${kind}`);
    // Somebody bent over a lock that is not theirs is seen for what they are.
    if (watchers(g, s).length) { for (const n of watchers(g, s)) recall(g, n, `they saw the player picking the lock of the ${kind}`); doneBy(g, s, "picked", { piece: g.named(kind), place: g.named(place) }); }
    if (!opens) return undefined;
    addTo(S.unlocked, id);
    return t.piece ? openPiece(g, t.piece, opened) : undefined;
  },
  /** Something to cross by, got without paying for it. */
  fit: ({ g, s, t, c, S }) => {
    if (t.cls !== "means") return "fit needs the id of something to cross by that is listed here";
    const { charm, might, guile } = s.rolls, may = { beg: s.people.length && charm.hard, steal: guile.hard, build: might.normal }; if (!Object.hasOwn(may, c.how ?? "")) return '"how" must be beg, steal or build';
    if (!may[c.how]) return "the dice say that it does not come off";
    const no = fit(g, t.means, c.how); if (no) return no;
    if (c.how === "steal") for (const id of s.people) { const one = S.people[s.ids[id].name]; one.feel = clampFeel((one.feel ?? 0) - 2); recall(g, s.ids[id].name, `the player made off with ${t.name}, which was not theirs`); }
  },
  /** Going aboard is asked about, like every trip. The terms are the dice's. */
  board: ({ g, s, t, c, S }) => {
    if (t.cls !== "passage") return "board needs the id of a passage listed here";
    const p = passagesHere(g, s.building).find((x) => x.id === t.to), how = c.how ?? "pay", { charm, might, guile } = s.rolls;
    if (!p || !["pay", "bargain", "work", "hide"].includes(how)) return '"how" must be pay, bargain, work or hide';
    if ((how === "bargain" && !charm.normal) || (how === "work" && !might.normal) || (how === "hide" && !guile.hard)) return "the dice say that nobody lets them aboard like that";
    const terms = termsOf(p, how); S.trip = { passage: p.id, how, canGo: true, line: [`trip.${how}`, { by: g.shown(p.by), place: p.name, sum: pence(g, terms.fare), n: terms.hours }] };
  },
  teach: ({ g, t, c, words, list, once }) => {
    if (t.cls !== "lesson") return "teach needs the id of a lesson listed here";
    const isFavour = c.how === "favour" && t.price > 0;
    if (!["pay", "favour", "free"].includes(c.how) || (c.how === "free" && t.price)) return "that is not on the terms listed";
    if (isFavour && !list.some((x) => x.do === "deal" && !g.reads.NOTHING.test(String(x.what ?? "")) && g.S.deals.some((d) => d.with === t.by && d.min === g.S.min))) return "a favour has to be promised, as a deal";
    if (isFavour && !g.reads.PROMISES.test(words)) return "the player has promised nothing";
    return teach(g, t.by, t.skill, { isFavour, limit: g.trade ? agreed(g, t, words, once) : 0 }) ?? undefined;
  },
  make: ({ g, s, t, words, once }) => {
    if (t.cls !== "work") return "make needs the id of a piece of work listed here";
    if (t.by) return order(g, t.by, t.work, agreed(g, t, words, once)) ?? undefined;
    const skill = skillUsed(g, t.work), reason = make(g, t.work, s.dice);
    if (!reason && skill) practise(g, skill);
    return reason ?? undefined;
  },
  craft: ({ g, s, c }) => {
    if (!g.making) return "unknown kind of change";
    const from = [...new Set(Array.isArray(c.from) ? c.from : [])].map((id) => s.ids[typeof id === "string" ? id : ""]), m = s.ids[typeof c.skill === "string" ? c.skill : ""], skill = m?.cls === "skill" && m.isReady ? g.S.skills.find((x) => x.name === m.name) : null;
    if (!from.every((x) => x?.cls === "carried")) return "the player does not carry what that would use up";
    const reason = improvise(g, { ...c, from: from.map((x) => x.kind) }, skill, s.dice);
    if (!reason && skill) practise(g, skill.name);
    return reason ?? undefined;
  },
  /** Who the player is, is theirs to say, so they are asked whether they meant it. */
  /** The player has done something about the great thing that goes on. */
  great: ({ g, s, c, once, isSpoken, isAsked }) => { if (!g.S.great || !isSpoken || !isAsked) return "there is nothing of the kind to be done"; if (once.has("great")) return "one such deed a turn is enough"; once.add("great"); return swayGreat(g, s, c); },
  become: ({ g, c }) => { const wrong = claim(g, c); return wrong ? String(wrong) : undefined; },
  knack: ({ g, t, c }) => (t.cls !== "person" ? "knack needs a person's id" : addKnack(g, t.name, c) ?? undefined),
  take: ({ g, s, t, S, once }) => {
    // Two things of one name have an id each, so one id is one thing.
    if (once.has(t)) return "it has been taken already";
    if (["stored", "loose", "offered"].includes(t.cls) && !hasRoomFor(g, t.kind)) return ARMS_FULL;
    once.add(t);
    if (t.cls === "stored") {
      if (!isOpen(g, t.piece) || !inside(g, t.piece).includes(t.kind)) return "it is not in there";
      const box = boxOf(S, t.piece);
      drop(box.things, t.kind); gain(g, t.kind);
      if (t.isTheirs) { steal(g, s, t.piece, t.kind); (box.gone ??= []).push(t.kind); } else drop(box.mine, t.kind);
      if (S.thing && t.kind === g.thingName) S.thing.holder = "you";
      return void takenUp(g, t.kind, (cast) => letterTells(g, cast));
    }
    const from = t.cls === "loose" ? S.loose[S.key] : t.cls === "offered" ? S.offers[t.by] : null;
    if (!from?.includes(t.kind)) return "only a loose or offered thing listed here can be taken";
    drop(from, t.kind); gain(g, t.kind);
    if (S.thing && t.kind === g.thingName) S.thing.holder = "you";
    takenUp(g, t.kind, (cast) => letterTells(g, cast));
  },
  /** What is done about a trap. The dice were thrown before anybody spoke, and code tells what comes of it. */
  trap: ({ g, s, t, c, isSpoken, isAsked, list }) => (t.cls !== "trap" ? "trap needs the id of a trap listed here" : list?.some((x) => ["strike", "shove", "hurt", "struck"].includes(x?.do)) ? "code says what a trap does to anybody: there is no blow or hurt beside it" : isSpoken && !isAsked ? "the player has done nothing about it" : handle(g, s, t.trap, c.how)),
  /** Up a cliff or down it, as the dice had it before anybody spoke. */
  climb: ({ g, t, isSpoken, isAsked, list, words }) => (t.cls !== "cliff" ? "climb needs the id of a cliff listed here" : list?.some((x) => ["hurt", "struck"].includes(x?.do)) ? "code says what a fall does: there is no hurt beside it" : isSpoken && (!isAsked || !g.reads.CLIMBING.test(words) || g.reads.NOT_CLIMBING.test(words)) ? "the player has not said that they climb" : climb(g, t.face, t.look) ? "nobody can climb now" : undefined),
  use: ({ g, s, t, c, S, once, isSpoken, isAsked, list }) => {
    if (isSpoken && !isAsked) return "the player has not said that they use anything";
    if (list?.some((x) => ["strike", "shove", "hurt"].includes(x?.do))) return "a remedy costs the turn: the player does not strike as well";
    if (t.cls !== "carried" || !S.carried.includes(t.kind)) return "the player does not carry it";
    const to = c.to === undefined || c.to === null || c.to === "you" ? null : s.ids[c.to]; if (to !== null && to?.cls !== "person") return 'use needs "to": "you", or the id of a person here';
    if (once.has("use")) return "one remedy a turn is enough";
    const name = to?.name ?? null, would = wouldHeal(g, t.kind, name, isBeset(g)); if (would.no) return `it does nothing for them now: see WHAT A REMEDY WOULD DO (${would.no})`;
    once.add("use"); const told = heal(g, t.kind, name, would), who = name ? callThem(g, name) : null;
    if (name) { mended(g, s, name, t.kind, would); givenTo(g, name, t.kind); }
    // Where the player has said it in words, the game master tells of it.
    if (!isSpoken) g.receipts.push(g.say(told, { thing: g.named(t.kind), who }));
  },
  drop: ({ g, s, t, c, S }) => {
    if (t.cls !== "carried" || !S.carried.includes(t.kind)) return "the player does not carry it";
    const into = c.to === undefined || c.to === null || c.to === "" ? null : s.ids[c.to]?.piece;
    if (into === undefined) return "a thing can only be put into a piece of furniture that opens";
    if (into && !isOpen(g, into)) return "it has to be opened first";
    drop(S.carried, t.kind);
    if (into) {
      const box = boxOf(S, into);
      box.things.push(t.kind);
      // Putting back what came out of there makes it no more the player's than it was.
      if (box.gone?.includes(t.kind)) drop(box.gone, t.kind); else box.mine.push(t.kind);
    } else (S.loose[S.key] ??= []).push(t.kind);
    if (S.thing && t.kind === g.thingName) S.thing.holder = null;
  },
  give: ({ g, s, t, c, S }) => {
    const to = s.ids[c.to];
    if (t.cls !== "carried" || !S.carried.includes(t.kind)) return "the player does not carry it";
    if (to?.cls !== "person") return "there is nobody of that id to give it to";
    if (g.person(to.name).beast && isTreat(g, t.kind) && !g.person(to.name).isMachine) {
      if (isNightBeast(g, to.name)) {
        drop(S.carried, t.kind);
        const at = whereIs(g, to.name)?.at;
        if (at) Object.assign(S.people[to.name], { fedUntil: S.min + 15, post: { node: { at }, until: S.min + 15 } });
      } else feed(g, to.name, t.kind);
      return;
    }
    drop(S.carried, t.kind);
    if (!S.letters.some((l) => l.item === t.kind && l.to === to.name)) recall(g, to.name, `the player gave them ${t.kind}${paperWords(g, t.kind)}`);
    handOver(g, s, t.kind, to.name); givenTo(g, to.name, t.kind);
  },
  receive: ({ g, t, c, S, once }) => {
    const said = String(c.what ?? "").trim().slice(0, 60), what = g.reads.needsNames ? said.toLowerCase() : said;
    if (t.cls !== "person" || g.person(t.name).beast || !what) return "receive needs a person's id and what they hand over";
    const unnamed = isUnnamed(g, what, c.called);
    if (unnamed) return unnamed;
    if (g.thingName && what.toLowerCase().includes(g.thingName.replace(/^(the|a|an) /, ""))) return `${g.thingName} cannot be had that way`;
    // There is one of each key, and it lies where it lies.
    if (/\bkey of the .+ at the /i.test(what)) return "that key cannot be had that way";
    // Money is counted, and goods are paid for.
    if (g.trade && (coinsIn(g, what) || new RegExp(`\\b(?:${g.reads.MONEY}|${Object.keys(g.trade.coin.units).join("|")})\\b`, "i").test(g.reads.fold(`${what} ${c.called ?? ""}`)))) return "money cannot be had that way";
    if (Object.keys(g.trade?.traders[g.person(t.name).role]?.sells ?? {}).some((k) => nameIn(g.things, k) === nameIn(g.things, what))) return "that is one of their wares, and has to be bought";
    if (isDear(g, what) || isTreasure(g, what)) return "that is worth too much to be handed over just so";
    if (once.has("receive")) return "one gift a turn";
    callIt(g, what, c.called);
    once.add("receive"); recall(g, t.name, `they gave the player ${what}`);
    if (g.trade) S.given.push(what);
    // With both arms full, it is laid at the player's feet.
    if (hasRoomFor(g, what)) S.carried.push(what); else (S.loose[S.key] ??= []).push(what);
  },
  reveal: ({ g, s, t, S, isSpoken }) => {
    if (t.cls !== "secret") return "it is not a secret";
    if (!t.isFound) return "it was not found this turn";
    if (t.key === "thing" ? S.thing.found : S.found.includes(t.key)) return "it has been found already";
    if (t.key === "thing") S.thing.found = true; else if (t.mound) uncover(g, t.mound, "seen"); else addTo(S.found, t.key);
    if (t.gives) (S.loose[S.key] ??= []).push(t.gives);
    if (isSpoken && t.at) seenSearching(g, s, t.at.endsWith(FLOOR) ? "the floor and walls" : `the ${g.holding.piece(t.at).kind}`);
  },
  go: ({ g, s, t, S, isSpoken }) => {
    if (isSpoken && S.node.at) {
      if (t.cls === "bridge" || t.link?.cls === "way") return offerTrip(g, s, null);
      if (t.building && t.link?.cls !== "gate" && far(g.ground.door(g.ground.building(t.building)), S.node.at) > REACH) return offerTrip(g, s, t.building);
    }
    if (t.cls === "bridge") { const [a, b] = t.ends, here = S.node.at; g.arrive({ at: g.ground.settle(far(a, here) > far(b, here) ? a : b) }, 1); return undefined; }
    if (t.cls !== "way") return "go needs the id of a way out, or of a bridge";
    if (t.guard && !S.allowed.includes(t.building)) return `${t.guard} bars the way`;
    const state = shut(g, t.link);
    if (state === "locked") return "it is locked";
    if (state === "shut") addTo(S.open, t.link.id);
    g.arrive(g.through(t.link), t.link.cls === "way" ? 2 : 1);
  },
  travel: ({ g, s, t }) => (!t.building || (t.isHush && isConcealed(g, g.ground.building(t.building))) ? "travel needs the id of a place" : offerTrip(g, s, t.building)),
  wait: ({ g, s, c, S, isSpoken }) => {
    if (g.S.trek && c.until !== "hour") return "out here the days are gone through on the page";
    const h = (S.min % DAY) / 60, lengths = { hour: 60, evening: h < 18 ? (18 - h) * 60 : 60, morning: ((31 - h) % 24) * 60 || 60 }, until = Object.hasOwn(lengths, c.until ?? "") ? lengths[c.until] : 0;
    if (!until) return "wait until hour, evening or morning";
    // Whoever has come to fight, and is saying so this very turn, will not stand by either.
    if (S.foe || (isSpoken && S.coming?.stage === 1 && ["reckoning", "robbery", "holdup", "beast", "vengeance", "blood-fight"].includes(S.coming.ask.kind) && s.people.some((id) => s.ids[id].name === S.coming.who))) return "nobody waits with somebody at their throat";
    g.rest(Math.min(until, c.until === "morning" ? DAY : LONGEST_WAIT));
  },
  allow: ({ s, t, c, S }) => (t.cls !== "way" || !t.guard ? "nobody is guarding that" : !(c.how === "trick" ? s.rolls.guile.normal : c.how === "talk" ? s.rolls.charm.normal : s.rolls.charm.normal || s.rolls.guile.normal) ? "the dice say they are not let by" : void addTo(S.allowed, t.building)),
  tell: ({ g, s, t, S, words, isAsked, list }) => {
    if (["suspicion", "alibi"].includes(t.cls)) return useQuestion(g, s, t, words, isAsked, list);
    if (t.cls === "nature") return ownNature(g, s, t.name, isAsked);
    if (["ask-yes", "ask-told"].includes(t.cls)) return askTold(g, t, isAsked, words);
    if (t.cls === "news" && isSleeping(g, t.by)) return "they are asleep";
    if (t.cls === "news") g.hear(S.events[t.event - 1], "told", t.by);
    else if (t.cls === "regard") askedAbout(g, t.by, t.deeds);
    else if (t.cls === "lie") g.believe(t);
    else if (t.cls === "bond") { if (!S.known.bonds.some((x) => x.key === t.key)) { S.known.bonds.push({ key: t.key, text: t.text, of: t.of }); g.note("told", g.saidBy(t.by, t.text)); } }
    else if (t.cls === "heart") { addTo(S.known.hearts, t.name); g.note("told", g.say("journal.double", { who: t.name, faction: g.factionOf(t.name), heart: S.masks[t.name].heart })); }
    else if (t.cls === "lore") { S.lore.told = true; addTo(S.known.places, S.lore.building); g.note("told", g.say("journal.lore", { thing: g.named(g.thingName), place: g.named(g.ground.building(S.lore.building).kind) })); }
    else if (t.cls === "adept") { addTo(S.known.adepts, t.skill); g.note("told", t.by === t.name ? g.say("journal.adept", { who: t.name, skill: t.skill }) : g.saidBy(t.by, g.say("journal.knows", { who: t.name, skill: t.skill }))); }
    else if (t.cls === "faction") {
      // Only one of them can own to what they want. From anybody else it is no more than a name.
      const here = s.people.map((id) => s.ids[id].name).filter((n) => g.factionOf(n) === t.name && S.people[n].hurt < 3);
      g.learnFaction(t.name, here, here.length > 0);
    }
    else if (t.cls === "known") {
      const b = g.ground.building(t.building), isNews = b.isDelve && !S.known.places.includes(b.id);
      if (isConcealed(g, b)) uncover(g, b, "told"); else addTo(S.known.places, b.id);
      if (isNews && !t.isHush) g.note("told", g.say("fame.told", { place: g.named(g.ground.nameOf(b)), where: { label: ["where", t.where] } }));
    }
    else return "tell needs the id of news, a faction or a place";
  },
  deal: ({ g, t, c, S }) => {
    const what = String(c.what ?? "").trim().slice(0, 140);
    if (t.cls !== "person" || g.person(t.name).beast || !what) return "deal needs a person's id and what was agreed";
    if (isJustAgreed(g, t.name, what)) return;
    S.deals.push({ with: t.name, what, min: S.min, meant: means(g, t.name) });
  },
  haggle: ({ g, s, t, c, words }) => {
    const isSale = t.cls === "carried", to = isSale ? s.ids[c.to] : null, name = isSale ? to?.cls === "person" && to.name : t.cls === "ware" && t.by;
    if (!name || !s.shops?.includes(name)) return "haggling needs one of the wares, or a carried thing and a trader here";
    return settleTerms(g, s, name, t.kind, isSale, offerIn(g, words)) ? undefined : "there is no deal to be had over that";
  },
  buy: ({ g, s, t, c, S, once, words }) => {
    if (t.cls !== "ware" || !s.shops?.includes(t.by)) return "only the wares listed here can be bought";
    const swaps = (Array.isArray(c.with) ? c.with : c.with ? [c.with] : []).map((id) => s.ids[id]);
    if (!swaps.every((x) => x?.cls === "carried")) return "the player does not carry what they would swap";
    // Nobody is made to pay more than they said they would, all told, or to take more of a thing than they spoke of.
    once.bought ??= new Map(); once.bought.set(t, (once.bought.get(t) ?? 0) + 1);
    if (once.bought.get(t) > countIn(g, words)) return "the player did not ask for so many";
    const before = S.coins, reason = buy(g, t.by, t.kind, swaps.map((x) => x.kind), limitIn(g, words) - (once.spent ?? 0));
    once.spent = (once.spent ?? 0) + before - S.coins;
    return reason ?? undefined;
  },
  sell: ({ g, s, t, c, words }) => {
    const to = s.ids[c.to];
    if (t.cls !== "carried" || to?.cls !== "person" || !s.shops?.includes(to.name)) return "selling needs a carried thing and a trader here";
    const offer = offerIn(g, words), price = priceOf(g, to.name, t.kind, true);
    if (offer !== null && price !== null && price < offer) return `the player asked more than ${price}, and has not agreed to less`;
    return sell(g, to.name, t.kind) ?? undefined;
  },
  pay: ({ g, s, t, c, S, once, words, isSpoken, isAsked }) => {
    if (!g.trade || t.cls !== "person" || g.person(t.name).beast) return "pay needs a person's id";
    const n = Number(c.amount), isForPeace = S.foe?.who === t.name && !S.foe.isMine && !S.foe.isOwn;
    const isForBlood = Boolean(g.peoples && (c.for === "blood" || (isForPeace && S.foe.isBlood) ||
      (S.coming?.who === t.name && isBloodVisit(S.coming))));
    if (isForBlood && isSpoken && !isAsked) return "the player has not agreed to pay the blood price";
    const blood = isForBlood ? bloodPrice(g, t.name) : null;
    if (isForBlood && (!blood || n !== blood.sum)) return "the blood price must be paid in full, and only once in five days";
    const due = blood?.sum ?? (isForPeace ? peaceOf(g) : 0);
    if (!sumsIn(g, words).includes(n) && offerIn(g, words) !== n && !((isForPeace || isForBlood) && offerIn(g, words) === null && n === due) && !(n === S.coins && g.reads.ALL_OF_IT.test(words))) return "the player named no such sum";
    if (once.has("pay")) return "money is handed over once a turn";
    once.add("pay");
    const reason = pay(g, t.name, n);
    if (reason) return reason;
    once.paid = n;
    if (isForPeace && S.foe.isRobber) (S.loot[t.name] ??= { coins: 0, things: [] }).coins += n;
    recall(g, t.name, `the player gave them ${pence(g, n)}`);
    if (blood) {
      rememberDeed(g, s, t.name, "paid", -blood.points);
      if (S.coming?.who === t.name && isBloodVisit(S.coming)) S.coming = null;
      g.receipts.push(g.say("regard.paid", { who: callThem(g, t.name) }));
    }
    if (isForPeace && n >= due) settle(g);
    return undefined;
  },
  bank: ({ g, t, c, S, once, words }) => {
    const n = Number(c.amount), isOut = c.how === "out";
    if (t.cls !== "person" || !["in", "out"].includes(c.how)) return "bank needs a person's id, and in or out";
    if (!g.trade || (!sumsIn(g, words).includes(n) && offerIn(g, words) !== n && !(n === (isOut ? S.bank : S.coins) && g.reads.THE_REST.test(words)))) return "the player named no such sum";
    // A sum named in passing moves nothing: the words have to be about putting it that way.
    if (isOut ? !g.reads.isTakingOut(words) : !g.reads.PUTS_IN.test(words) || (g.reads.isTakingOut(words) && g.reads.COMES_BACK.test(words))) return `the player did not ask to ${isOut ? "take money out" : "put money in"}`;
    if (once.has("bank")) return "money is put by once a turn";
    once.add("bank");
    return bank(g, t.name, n, isOut) ?? undefined;
  },
  /** The player's words have moved what one person thinks of another. */
  bond: ({ g, s, t, c, S, once, isSpoken }) => {
    const to = s.ids[typeof c.to === "string" ? c.to : ""]?.name ?? (typeof c.to === "string" && S.known.people.includes(c.to) ? c.to : null);
    if (!isSpoken || t.cls !== "person" || g.person(t.name).beast || S.people[t.name].hurt >= 3) return "bond needs the id of a person here who can hear the player";
    if (!to || to === t.name || !g.person(to) || g.person(to).beast) return '"to" must be the id or the full name of somebody else the player knows';
    if (!["better", "worse"].includes(c.how)) return '"how" must be better or worse';
    if (once.has("bond")) return "one such change a turn is enough";
    if (!s.rolls.charm.normal) return "the dice say that the player's words change nothing between them";
    once.add("bond"); if (swayFeeling(g, t.name, to, c.how === "better")) recall(g, t.name, `the player spoke ${c.how === "better" ? "well" : "ill"} of ${to} to them, and it stayed with them`);
    return undefined;
  },
  favour: (x) => regard(x, 1),
  cross: (x) => regard(x, -1),
  draw: ({ g, s, t, c, S }) => {
    if (t.cls !== "faction" || !S.known.wishes.includes(t.name)) return "draw needs a faction whose wish the player knows";
    if (!["for", "against"].includes(c.how)) return "draw is for or against";
    const say = g.choiceOf(t.name);
    if (!say) return "there is nothing to draw or decide here";
    if (!say.needs.every((w) => S.carried.some((x) => x.includes(w)))) return say.lacking;
    // Drawing it again as it was is how to take the matter up again.
    if (S.survey[t.name] === c.how) { if (!S.isDone) return say.already; S.isDone = false; return undefined; }
    S.survey[t.name] = c.how; S.isDone = false;
    sway(g, t.name, c.how === "for" ? 2 : -2, g.say.fill(c.how === "for" ? say.didFor : say.didAgainst, { you: "You", f: t.name }));
    deed(g, s, g.say.fill(c.how === "for" ? say.didFor : say.didAgainst, { you: g.called, f: t.name }), true);
  },
  strike: ({ g, s, t, c, S, once, words }) => {
    if (t.cls !== "person") return "strike needs a person's id";
    if (S.people[t.name].hurt >= 3) return S.people[t.name].hurt === 3 ? "they are senseless already, and the fight is over" : "they are dead";
    if (once.has("blow")) return "one blow a turn is enough";
    const isBare = c.with === "hands" || (!c.with && g.reads.UNARMED.test(words)), tool = c.with && !isBare ? s.ids[c.with] : null;
    if (c.with && !isBare && (!["carried", "loose", "stored", "offered"].includes(tool?.cls) || !S.carried.includes(tool.kind))) return "the player does not carry what they strike with";
    once.add("blow");
    if (isAnimal(g)) { strike(g, s, t.name, null, {}); return; }
    trackBlow(g, s, t.name, (blow) =>
      strike(g, s, t.name, tool ? tool.kind : isBare ? null : heldBy(S), blows(g, s, t.name, blow)));
  },
  struck: ({ g, s, t, S, once }) => {
    if (t.cls !== "person" || S.foe?.who !== t.name) return "they have not come to fight";
    if (once.has("blow")) return undefined;
    once.add("blow");
    struckBy(g, s, t.name);
  },
  kill: ({ g, s, t, S, words }) => {
    if (t.cls !== "person" || S.people[t.name].hurt !== 3) return "only somebody who lies senseless can be killed, and only if the player says so";
    if (!g.reads.saysDeath(words)) return "the player did not say that they kill anybody";
    if ((isAlong(S, t.name) || S.people[t.name].spared > S.min) && !mortal(g)) return "they came along with the player, who cannot bring themselves to it: they live, so tell it so";
    S.people[t.name].hurt = 4;
    shareWounds(g, t.name);
    const faction = g.factionOf(t.name);
    if (g.person(t.name).beast) return;
    const saw = watchers(g, s, t.name), weight = playerBlow(g, t.name)?.isSent ? 1 : 3;
    if (unseenKilling(g, s, t.name, weight, saw)) {
      minds(g, "killing", "they are troubled by what happened, and want a word apart");
      return;
    }
    minds(g, "killing", "the player killed somebody who lay there senseless");
    if (faction) sway(g, faction, -2, yours(g, "killed", { who: t.name }), t.name);
    const n = doneBy(g, s, "killed", { who: t.name }, t.name); if (n) S.events[n - 1].isDeath = true; if (n) wordOf(g, t.name, 4, "killed {who}", n);
    rememberDeed(g, s, t.name, "killed", weight, n, { saw: [...saw, ...companions(g, s, t.name)], knownFrom: S.min });
  },
  calm: ({ g, s, t, S }) => {
    if (t.cls !== "person" || S.foe?.who !== t.name) return "they are not fighting the player";
    if (!s.rolls.charm.normal) return "the dice say they are not talked round";
    recall(g, t.name, "the player talked them out of a fight");
    settle(g);
  },
  hurt: ({ s, t, c, S, once, ...rest }) => {
    if (t?.cls === "person") return RULES.strike({ s, t, c, S, once, ...rest });
    if (c.id !== "you") return "hurt needs you";
    const foe = S.foe && s.people.find((id) => s.ids[id].name === S.foe.who);
    if (foe) return RULES.struck({ s, t: s.ids[foe], c, S, once, ...rest });
    if (once.has("blow")) return "one blow a turn is enough";
    if (s.rolls.might.normal) return "the dice say the player is not hurt";
    once.add("blow"); S.wounds++;
    return undefined;
  },
};
/** The fight ends without a loser, and whoever sent them counts it as something. */
function settle(g) { const { who, faction, isMine } = g.S.foe; standDown(g); if (faction && !isMine) sway(g, faction, 1, g.say("why.settled", { who }), who); }
/** Two factions may write to the same person, so letters can look alike: the first still to arrive is meant. */
export const letterOf = (S, item) => S.letters.find((l) => l.item === item && l.delivered === undefined) ?? S.letters.find((l) => l.item === item);

/** The letter has arrived, and so has any promise to bring it made up to then. */
export function delivered(S, letter, min, promised = min, word = "letter") {
  letter.delivered = min;
  for (const d of S.deals) if (d.done === undefined && d.what.includes(word) && d.what.includes(letter.to) && d.min <= promised) d.done = min;
}
export const addTo = (list, x) => { if (!list.includes(x)) list.push(x); };
const drop = (list, x) => { const i = list.indexOf(x); if (i >= 0) list.splice(i, 1); };

function regard({ g, t, once }, by) {
  // One is enough; a second is dropped rather than sending the whole turn back.
  if (once.has("regard")) return undefined;
  once.add("regard");
  if (t.cls === "faction") { sway(g, t.name, by, g.say(by > 0 ? "why.pleased-them" : "why.angered-them")); return undefined; }
  if (t.cls !== "person") return "that needs the id of a person or a faction";
  const one = g.S.people[t.name], faction = g.factionOf(t.name);
  one.feel = clampFeel((one.feel ?? 0) + by);
  if (faction) sway(g, faction, by, g.say(by > 0 ? "why.pleased" : "why.angered", { who: t.name }), t.name);
}

/** Nobody forgets who bound up their wounds, and their friends hear of it. Whoever goes along is on their feet again. */
function mended(g, s, name, kind, { was, isVain }) {
  const { S } = g, one = S.people[name], faction = g.factionOf(name), p = g.person(name);
  if (isVain) { recall(g, name, `the player used ${kind} on their wounds, and it did nothing`); return; }
  recall(g, name, `the player ${was >= 3 ? "found them senseless and brought them round" : "saw to their wounds"} with ${kind}`);
  // For one wound they are grateful once, however often it is seen to.
  if (one.byGreat) { delete one.byGreat; greatDeed(g, "against", 5); }
  const isFirst = !one.seenTo; one.seenTo = true; if (isFirst) one.feel = clampFeel((one.feel ?? 0) + 1);
  const c = alongOf(S, name); if (c && was >= 3) amend(g, name, { down: undefined, waits: null });
  if (isFirst && !p.beast) wordOf(g, name, -1, was >= 3 ? "found {who} senseless and brought them round" : "saw to the wounds of {who}");
  if (isFirst && was >= 2 && !playerBlow(g, name)) rememberDeed(g, s, name, "tended", -2);
  if (faction && !p.beast && isFirst) sway(g, faction, 1, g.say("why.tended", { who: name }), name);
}

/** Some things matter to whoever is given them. */
function handOver(g, s, kind, name) {
  const { S } = g, letter = letterOf(S, kind);
  if (S.foe?.who === name && !S.foe.isMine && !S.foe.isOwn && !S.foe.isBlood && !g.person(name).beast && kind === g.story.money) { settle(g); return; }
  const thanks = giveBack(g, kind, name);
  if (thanks) {
    const one = S.people[name], side = g.factionOf(name); one.feel = clampFeel((one.feel ?? 0) + 2); S.coins += thanks.sum;
    recall(g, name, `the player brought back ${kind}, which they had thought lost for ever`); if (side) sway(g, side, 1, g.say("why.relic", { who: name }), name);
    { const n = deed(g, s, g.say("hoard.deed", { you: g.called, who: name }), true, name); if (n) wordOf(g, name, -1, "brought back what {who} had lost", n); } g.note("done", g.say("hoard.back", { thing: g.named(kind), who: name }));
    g.receipts.push(g.say(thanks.sum ? "hoard.thanks" : "hoard.thanks-plain", { thing: g.named(kind), who: callThem(g, name), sum: thanks.sum ? pence(g, thanks.sum) : "" })); return;
  }
  const seeker = g.data.factions.find((f) => f.goal === "find");
  if (kind === g.thingName) {
    S.thing.holder = name;
    if (seeker && g.factionOf(name) === seeker.name) { S.factions[seeker.name].done = true; S.factions[seeker.name].suspects = false; sway(g, seeker.name, 3, yours(g, "handed", { thing: g.named(g.thingName), who: name }), name); }
    deed(g, s, g.say.fill(g.story.deeds.handed, { you: g.called, thing: g.named(g.thingName), who: name }), true, name);
  } else if (letter && letter.to === name) {
    sway(g, letter.from, 1, g.say.fill(g.story.errand.brought, { to: name, f: letter.from }));
    delivered(g.S, letter, S.min, S.min, g.story.errand.word);
    g.note("done", g.say.fill(g.story.errand.brought, { to: name, f: letter.from }));
  }
}

/**
 * What a letter found below gives away: something true that the player has not heard, and that somebody would sooner have kept
 * quiet. The gravest comes first. Null if there is nothing left to know.
 */
function letterTells(g, cast) {
  const { S } = g, sides = (cast?.factions ?? []).map((f) => f.name), isOurs = (e) => sides.includes(e.faction), rng = random(S.seed, "letter", S.turn);
  const secrets = S.events.filter((e) => e.secret && e.heard === null && isOurs(e)), doubles = (cast?.people ?? []).map((p) => p.name).filter((n) => S.masks[n] && isDouble(g, n) && !S.known.hearts.includes(n) && S.people[n].hurt < 4), quiet = S.events.filter((e) => !e.loud && !e.secret && e.heard === null && isOurs(e)), wishes = sides.filter((n) => !S.known.wishes.includes(n));
  if (secrets.length) { const e = secrets.at(-1); g.hear(e, "seen"); return e.text; }
  if (doubles.length) { const who = rng.pick(doubles), text = g.say("hoard.double", { who, faction: g.factionOf(who), heart: S.masks[who].heart }); S.known.hearts.push(who); g.note("seen", text); return text; }
  if (quiet.length) { const e = quiet.at(-1); g.hear(e, "seen"); return e.text; }
  if (wishes.length) { g.learnFaction(rng.pick(wishes)); return S.journal.findLast((j) => j.how === "faction")?.text ?? null; }
  return null;
}

const MOVES = ["go", "travel", "wait", "teach", "make", "craft", "trap", "climb"];

/**
 * Applies a list to `g.S`. Returns the first reason not to; the caller throws the copy away.
 * Going somewhere, or letting time pass, always comes last: every id belongs to the scene as it was, so
 * nothing may be done to it from somewhere else. `isSpoken` marks what came of the player's words.
 * `opened` is what was to be seen in each piece of furniture as it was opened.
 */
export function applyAll(g, s, changes, { isSpoken = false, isAsked = isSpoken, words: said = "" } = {}) {
  const words = g.reads.fold(said), done = [], opened = [], once = new Set(), isMove = (c) => MOVES.includes(c?.do), list = changes ?? [];
  if (list.filter(isMove).length > 1) return { reason: "only one go, travel, wait, teach, make, craft, trap or climb a turn" };
  if (isAsked && !isAnimal(g)) {
    confess(g, s, words, {
      sway: (f, by, who) => sway(g, f, by, yours(g, "killed", { who }), who), deed: (who) => doneBy(g, s, "killed", { who }, who), wordOf: (who, n) => wordOf(g, who, 4, "killed {who}", n),
    });
    unlistedAnswer(g, s, words, list);
    speakOfNature(g, s, words, isAsked);
  }
  for (const c of [...list.filter((x) => !isMove(x)), ...list.filter(isMove)]) {
    const t = s.ids[typeof c?.id === "string" ? c.id : ""], needsNoId = ["wait", "craft", "become", "great"].includes(c?.do) || (c?.do === "hurt" && c.id === "you"), rule = Object.hasOwn(RULES, c?.do ?? "") ? RULES[c.do] : null;
    const no = natureRefuses(g, c, t, words);
    if (no) return { reason: no === "no.own-nature-paws" ? "the animal cannot do that" : no === "no.own-nature-weak" ? "the player cannot strike under this sky" : "ordinary food does nothing for the player", no };
    const reason = !rule ? "unknown kind of change" : !t && !needsNoId ? "no such id here" : rule({ g, s, t, c, S: g.S, once, isSpoken, isAsked, words, opened, list });
    if (once.has("blow")) g.isBlowDone = true;
    if (reason) return { reason: `${JSON.stringify(c)}: ${reason}` };
    done.push(c);
  }
  return { done, opened };
}

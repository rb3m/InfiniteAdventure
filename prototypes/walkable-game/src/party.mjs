// Whoever goes along with the player: at most two people and one animal. A companion is simply somebody whose place is "with you".
// Where they are, what they cost, what they put up with, when they help and when they have had enough are all settled here by
// code. The game master gives them words, and nothing else.
//
// `S.along` goes with the player from place to place: [{ name, from, since, wage, paid, order, waits, upset }]. `from` is the place
// they belong to; anywhere else they are a guest, among `S.tame`, where the animals of a place are kept as well.
import { isNightBeast, isSleeping, shareWounds } from "./natures.mjs";
import { trackBlow } from "./unseen.mjs";
import { isMeeting } from "./fame.mjs";
import { readFileSync } from "node:fs";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { gradeOf, isBulky, sortOf } from "../eye/bag.js";
import { castsOf } from "./casts.mjs";
import { armful, armsOf, blow, callThem, knock, mettleOf, needOf, passes, squareUp, throwBack } from "./fight.mjs";
import { far } from "./ground.mjs";
import { DAY, firstName, hourOf, presentAt } from "./people.mjs";
import { throwWithLevel, tradeOf } from "./skills.mjs";
import { isKept, pence, rob } from "./trade.mjs";
import { feelFor, markBlow, rememberDeed } from "./regard.mjs";

const ANIMALS = JSON.parse(readFileSync(new URL("../data/animals.json", import.meta.url), "utf8"));
export const MOST = 2, BEASTS = 1;
const HOUR = 60, METTLE = ["weak", "able", "dangerous"], ARM = [3, 6, 9], EDGE = 2, FOOD = "Food and herbs", GUESTS = 70_000_000, TAMED = 60_000_000;
/** How long somebody waits where they were told to, how long before they are on their feet again, and how long a grievance rankles. */
const PATIENCE = { person: DAY, beast: 4 * DAY }, ON_FEET = 20, HEALS = 3 * DAY, RANKLES = 5 * DAY;
/** From how much on they leave; and from how much on that alone would not be enough for some of them. */
const ENOUGH = 3, WRONGED = 4;
/** How much each sort of thing weighs, for somebody strict, plain and easy-going. */
const WEIGHS = { theft: [2, 1, 0], picking: [1, 0, 0], violence: [2, 1, 0], beating: [3, 2, 0], killing: [5, 3, 1], own: [3, 2, 2], unpaid: [2, 2, 2], left: [1, 1, 1], hunger: [1, 1, 1], blow: [9, 9, 9] };
const SCRUPLES = ["minds theft, broken locks and violence, and says so", "minds needless violence and plain theft", "minds very little of what the player does to others"];

const NONE = [];
export const alongOf = (S, name) => (S.along ?? NONE).find((c) => c.name === name) ?? null;
export const isAlong = (S, name) => Boolean(alongOf(S, name));
/** Those at the player's side now, and not left waiting somewhere. */
export const mates = (S) => (S.along ?? NONE).filter((c) => !c.waits);
const isBeast = (g, name) => Boolean(g.person(name)?.beast);
/** What still rankles. Everything wears off but a blow. */
const still = (S, u) => u.what === "blow" || S.min - u.min < RANKLES;
/** What a companion holds against the player still, all told. */
const upsetOf = (S, c) => c.upset.filter((u) => still(S, u)).reduce((n, u) => n + u.n, 0);
/** How much somebody minds: 0 is strict, 1 plain, 2 easy-going. It is theirs from the seed, like everything about them. */
export const scrupleOf = (g, name) => { const x = random(alongOf(g.S, name)?.seed ?? g.S.seed, "scruples", name)(); return x < 0.35 ? 0 : x < 0.8 ? 1 : 2; };
const isBold = (g, name) => mettleOf(g, name) > 0 && random(alongOf(g.S, name)?.seed ?? g.S.seed, "bold", name)() < 0.7;
/** How many more bulky things can be taken along with their help. */
export const extraArms = (g) => mates(g.S).reduce((n, c) => { const p = g.person(c.name); return n + (p?.beast ? p.carries ?? 0 : mettleOf(g, c.name) > 0 ? 2 : 1); }, 0);
/** What there are no more arms for, now that somebody is not there to help, is laid down where the player stands. */
function layDown(g) {
  const { S } = g, down = [];
  if (S.ownNature?.keepBulk) S.ownNature.keepBulk = Math.min(S.ownNature.keepBulk, armful(g).has);
  for (;;) { const { has, limit } = armful(g), kind = has > limit && S.carried.findLast((k) => isBulky(g.things, k)); if (!kind) break; S.carried.splice(S.carried.lastIndexOf(kind), 1); (S.loose[S.key] ??= []).push(kind); if (S.thing && kind === g.thingName) S.thing.holder = null; down.push(kind); }
  if (down.length) g.asides.push(g.say("along.laid", { things: g.say.list(down.map((k) => g.named(k))) }));
}
/** How many places a company takes up, for a fare or for food. */
export const headsOf = (S) => 1 + mates(S).reduce((n, c) => n + (c.isBeast ? 0.5 : 1), 0);

/** What an older save does not have. */
export function newParty(S) { S.along ??= []; S.tame ??= []; S.stocked ??= []; }

// --- Asking somebody along ---

/**
 * Whether somebody would come, and on what terms: { wage } or { why }, as the game master is told it. How they feel about the player
 * counts for most; how settled they are is theirs; and the dice are this turn's.
 */
export function wouldCome(g, s, name) {
  if (isSleeping(g, name)) return { why: "is asleep and cannot be woken" };
  const { S } = g, one = S.people[name], p = g.person(name), side = g.factionOf(name);
  if (p.beast || isAlong(S, name)) return { why: "goes along already" };
  if (S.along.filter((c) => !c.isBeast).length >= MOST) return { why: "would not make a crowd: the player has two people along already" };
  if (one.hurt) return { why: "is in no state to go anywhere" };
  if (S.trek || S.foe || S.coming?.who === name || S.road?.now?.who === name && S.road.now.isHostile || (p.isDweller && p.isHostile) || p.wares || isMeeting(g, name)) return { why: "has other things in mind now" };
  const feel = feelFor(g, name);
  if (feel < 0) return { why: "wants nothing to do with the player" };
  if (side && S.factions[side].feel < 0) return { why: `will not be seen with somebody ${side} have something against` };
  const rival = S.along.find((c) => { const theirs = g.factionOf(c.name); return side && theirs && (g.faction(side).enemy === theirs || g.faction(theirs).enemy === side); });
  if (rival) return { why: `will go nowhere with ${rival.name}` };
  const rng = random(S.seed, "restless", name)(), score = feel + (s.rolls.charm.normal ? 1 : 0) + (rng < 0.4 ? 0 : rng < 0.75 ? 1 : 2);
  // Nobody follows a stranger about for nothing, and few do for money.
  if (score >= 3 && feel > 0) return { wage: 0 };
  if (score < (feel > 0 ? 1 : 3) || !g.trade) return { why: feel > 0 ? "likes the player, but has work and a home here" : "has work and a home here, and hardly knows the player" };
  const wage = Math.max(1, Math.round(g.trade.coin.peace * [0.25, 0.4, 0.7][mettleOf(g, name)] * (feel >= 2 ? 0.5 : 1)));
  return S.coins < wage ? { why: `would come for ${pence(g, wage)} a day, which the player has not got` } : { wage };
}

/** They come along from now on. A wage is paid each day beforehand. */
export function join(g, name, wage = 0) {
  if (isNightBeast(g, name) || isSleeping(g, name)) return "no.along-not";
  const { S } = g, one = S.people[name], beast = isBeast(g, name), known = S.known.people;
  S.along = [...S.along, { name, from: g.bound, seed: S.seed, since: S.min, wage, paid: S.min, order: null, waits: null, upset: [], isBeast: beast, no: GUESTS + S.turn * 10 + S.along.length }];
  if (wage) { S.coins -= wage; S.purses[name] = (S.purses[name] ?? 0) + wage; }
  Object.assign(one, { post: null, errand: null });
  if (S.sent?.who === name) S.sent = null;
  if (S.coming?.who === name) S.coming = null;
  if (!known.includes(name)) known.push(name);
  if (!S.met.includes(name)) S.met = [...S.met, name];
  S.dealings.push({ who: name, min: S.min, text: `they went along with the player from then on${wage ? `, for ${pence(g, wage)} a day` : ""}` });
  // Whoever is from here knows where everything is.
  const town = beast ? null : g.castOf(name);
  if (town?.buildings.length) for (const b of town.buildings) if (town.ofKind(b.kind).length === 1 && !S.known.places.includes(b.id)) S.known.places.push(b.id);
  const told = g.say(wage ? "along.joins-paid" : "along.joins", { who: name, sum: wage ? pence(g, wage) : "" });
  g.note("done", told); g.receipts.push(`${told}.`);
}

// --- Animals ---

/** What lives with the people of a place, by its kit. There are none in the emptiness. */
export const animalsOf = (kit, code) => { const own = ANIMALS.kits[kit]; return own ? { ...own, called: ANIMALS.called[code] ?? ANIMALS.called.en, code } : null; };
/** Puts an animal that belongs to somebody, and one that belongs to nobody, in each town the first time the player is near it. */
export function stockTowns(g) {
  const { S, ground } = g; if (!g.animals) return;
  for (const town of castsOf(g).all) {
    if (S.stocked.includes(town.id) || !town.buildings.length || !(town.isHome || town.isNear(g.spot()))) continue;
    const rng = random(S.seed, "animals", town.id), taken = new Set([...S.tame.map((p) => p.name), ...S.along.map((c) => c.name), ...Object.keys(S.people)]);
    S.stocked = [...S.stocked, town.id];
    for (const [n, what] of ["pack", "stray"].entries()) {
      const one = g.animals[what], fit = town.buildings.filter((b) => new RegExp(one.at).test(b.kind)), b = rng.pick(fit.length ? fit : town.buildings), called = rng.shuffle(g.animals.called).find((x) => !taken.has(x));
      // One the player has had to do with is remembered when its town is forgotten, and is not put there a second time.
      const at = besideDoor(g, b, rng); if (!called || !at || S.tame.some((p) => p.town === town.id && p.what === what)) continue;
      taken.add(called); if (g.animals[g.animals.code]?.[one.kind] ?? one[g.animals.code]) S.names[one.kind] ??= one[g.animals.code];
      const owner = what === "pack" ? town.people.find((p) => [S.people[p.name].work, S.people[p.name].home].includes(b.id))?.name ?? null : null;
      const { shape, kind, mettle, temper, carries, warns, good, price } = one;
      S.tame = [...S.tame, { name: called, beast: shape, kind, role: kind, mettle, temper, carries, warns, good, isMachine: Boolean(one.isMachine), price: owner ? price : 0, owner, isTame: true, town: town.id, what, seed: S.seed, sex: "man", age: "middle", wears: [], manner: "", wants: "", gait: "" }];
      S.people[called] = { home: null, work: null, hurt: 0, healsAt: 0, post: { node: { at }, until: Number.MAX_SAFE_INTEGER }, owns: null, roams: true, no: TAMED + (S.tamed = (S.tamed ?? 0) + 1) };
      S.masks[called] = { nature: "plain", heart: null };
    }
  }
}
/** A clear spot a few steps from a front door, out of the way of whoever goes in. */
function besideDoor({ ground }, b, rng) {
  const [x, y] = ground.door(b), turn = rng() * Math.PI * 2;
  for (const r of [4, 5.5, 3, 7]) for (let k = 0; k < 12; k++) { const q = [x + Math.cos(turn + k * 0.52) * r, y + Math.sin(turn + k * 0.52) * r]; if (ground.isInRegion(q) && ground.isClear(q) && !ground.isApart([x, y], q)) return q; }
  return null;
}
/** What the player carries that an animal would come for. */
export const isTreat = (g, kind) => sortOf(g.things, kind) === FOOD && !isKept(g, kind);
const treatOf = (g) => g.S.carried.find((k) => isTreat(g, k)) ?? null;
/** How an animal of nobody's, or somebody else's, could come to be the player's: { price }, { wins }, or { why }. */
export function animalTerms(g, name, rolls) {
  const { S } = g, p = g.person(name), one = S.people[name];
  if (!p?.isTame || isAlong(S, name)) return { why: "is not to be had" };
  if (S.along.some((c) => c.isBeast)) return { why: "will not go with another animal the player has along" };
  if (S.trek || S.foe || one.hurt >= 2) return { why: "is going nowhere now" };
  if (p.owner && S.people[p.owner]?.hurt < 4) { const hour = hourOf(S.min); return !g.trade ? { why: "is not for sale" } : hour < 7 || hour >= 20 ? { why: "can be bought by day" } : { price: p.price }; }
  const treat = p.isMachine ? null : treatOf(g);
  return { treat, wins: rolls ? (one.feel ?? 0) > 0 || (treat ? rolls.charm.easy : rolls.charm.hard) : false };
}
/** Buying one is as plain as buying a loaf. */
export function buyAnimal(g, name, price) {
  const { S } = g, terms = animalTerms(g, name); if (!terms.price) return "no.animal-not-sold";
  if (price !== terms.price) return "no.price-changed"; if (S.coins < price) return "no.money-for-that";
  const { owner } = g.person(name); S.coins -= price; S.purses[owner] = (S.purses[owner] ?? 0) + price;
  S.dealings.push({ who: owner, min: S.min, text: `they sold the player ${name}, the ${g.person(name).kind}, for ${pence(g, price)}` });
  own(g, name); g.receipts.push(g.say("along.bought", { sum: pence(g, price) })); join(g, name); return null;
}
/** From now on it is the player's. */
const own = (g, name) => { g.S.tame = g.S.tame.map((p) => (p.name === name ? { ...p, owner: null, price: 0 } : p)); };
export { own as takeAnimal };

// --- Where they are ---

/** Where a companion is, or undefined for anybody else: with the player, or where they were told to wait. */
export function besideYou(S, name) { const c = S.along?.length ? alongOf(S, name) : null; return c ? c.waits?.node ?? S.node : undefined; }

/** What a companion takes along when the player leaves for another place. Whoever is waiting is left behind, and makes their own way. */
export function packUp(g) {
  const { S } = g;
  for (const c of S.along.filter((x) => x.waits)) part(g, c.name, "left");
  S.along = S.along.map((c) => {
    const name = c.name, p = g.person(name), { hurt, healsAt, feel, disarmed, seenTo, playerBlow } = S.people[name], isHome = c.from === g.bound;
    return { ...c, p: c.p ?? { ...p, mettle: METTLE[mettleOf(g, name)], arms: armsOf(g, name) ?? null, seed: S.seed, isGuest: true }, one: { hurt, healsAt, feel, disarmed, seenTo, ...(playerBlow ? { playerBlow } : {}) }, mask: isHome ? S.masks[name] : c.mask, deals: S.deals.filter((d) => d.with === name), dealings: S.dealings.filter((d) => d.who === name), skill: c.skill ?? (isHome && !c.isBeast ? tradeOf(g, name) : null),
      names: { ...c.names, ...Object.fromEntries([p.role, p.kind, ...p.wears].filter(Boolean).map((k) => [k, g.named(k)]).filter(([k, v]) => k !== v)) } };
  });
  // They are gone from here, until they are back.
  for (const c of S.along) if (c.from === g.bound) S.people[c.name] = { ...S.people[c.name], isAway: true };
}
/** Sets them down beside the player in the place there is now. */
export function unpack(g) {
  const { S } = g; newParty(S);
  for (const c of S.along) {
    const { name } = c, isHome = c.from === g.bound, was = S.people[name];
    if (isHome && was) S.people[name] = { ...was, ...c.one, isAway: false, awayUntil: undefined, post: null, errand: null };
    else { S.tame = [...S.tame.filter((p) => p.name !== name), c.p]; S.people[name] = { home: null, work: null, post: null, owns: null, roams: true, no: c.no, ...c.one }; }
    // Whom somebody serves at home is no business of anybody here.
    S.masks = { ...S.masks, [name]: { ...(c.mask ?? { nature: "plain", heart: null }), ...(isHome ? {} : { heart: null }) } };
    if (!S.known.people.includes(name)) S.known = { ...S.known, people: [...S.known.people, name] };
    if (!S.met.includes(name)) S.met = [...S.met, name];
    S.dealings = [...S.dealings.filter((d) => d.who !== name), ...(c.dealings ?? [])]; S.deals = [...S.deals.filter((d) => d.with !== name), ...(c.deals ?? [])];
    S.names = { ...c.names, ...S.names };
  }
}

/** Somebody goes their own way. From another place it takes them two days to be home again. An animal stays wherever it is let go. */
export function part(g, name, how = "part") {
  const { S } = g, c = alongOf(S, name), one = S.people[name]; if (!c) return;
  // Their room is theirs only in the land it is in.
  const own = g.person(name) ?? c.p, land = c.from === g.bound ? S : S.away?.[c.from], seat = own?.seat && land?.dens?.[own.den]?.who.includes(name) ? own.seat : null;
  const node = structuredClone(c.waits?.node ?? S.node); S.along = S.along.filter((x) => x !== c);
  S.dealings.push({ who: name, min: S.min, text: { part: "they and the player parted ways", left: "the player went off and left them waiting", had: "they had enough of the player, and left", turned: "they turned on the player", dead: "" }[how] || "they and the player parted ways" });
  if (c.isBeast) { const b = node.at ? null : g.ground.building(node.room ?? node.yard); one.post = { node: node.at ? node : { at: g.ground.settle(b ? g.ground.door(b) : g.spot()) }, until: Number.MAX_SAFE_INTEGER }; } // It comes out by itself, where it was, and not where the player is.
  // Whoever lived under the ground goes back to where they were found.
  else if (seat && c.from === g.bound) one.post = { node: { room: seat }, until: Number.MAX_SAFE_INTEGER };
  else one.post = { node, until: S.min + (how === "part" ? 10 : how === "turned" ? HOUR : 2) };
  if (c.from === g.bound || !S.away?.[c.from] || c.isBeast) return;
  const { hurt, healsAt, feel, disarmed, seenTo, playerBlow } = one, there = S.away[c.from], theirs = there.people[name];
  if (theirs) S.away = { ...S.away, [c.from]: { ...there, people: { ...there.people, [name]: { ...theirs, hurt, healsAt, feel, disarmed, seenTo, ...(playerBlow ? { playerBlow } : {}), isAway: false, awayUntil: S.min + 2 * DAY, post: seat ? { node: { room: seat }, until: Number.MAX_SAFE_INTEGER } : null } }, dealings: [...there.dealings.filter((d) => d.who !== name), ...S.dealings.filter((d) => d.who === name)], deals: [...there.deals.filter((d) => d.with !== name), ...S.deals.filter((d) => d.with === name)] } };
}

// --- What they put up with ---

/** Something the player did that a companion may hold against them. `side` is a faction it was done to. */
export function minds(g, what, words, { side = null, by = null } = {}) {
  const { S } = g;
  S.along = S.along.map((c) => {
    if (c.isBeast || c.waits || (by && c.name !== by)) return c;
    const n = Math.max(what ? WEIGHS[what][scrupleOf(g, c.name)] : 0, side && g.factionOf(c.name) === side ? WEIGHS.own[scrupleOf(g, c.name)] : 0);
    if (!n) return c;
    // The same thing twice in an hour is one thing.
    if (c.upset.some((u) => u.what === (what ?? "own") && S.min - u.min < HOUR && u.n >= n)) return c;
    return { ...c, upset: [...c.upset.filter((u) => still(S, u)), { min: S.min, n, what: what ?? "own", words, isSaid: false }] };
  });
}

/** Everything about the company that time or the player's deeds have brought on. Run at the end of every move. */
export function tendParty(g, before) {
  const { S } = g; if (!S.along.length) return void layDown(g);
  for (const { name } of [...S.along]) {
    const c = alongOf(S, name), one = S.people[name]; if (!c) continue;
    if (one.hurt >= 4) { part(g, name, "dead"); continue; }
    if (c.down !== undefined && S.min - c.down >= ON_FEET && !S.foe) { one.hurt = 1; shareWounds(g, name); const isHere = isWithYou(S, c); amend(g, name, { down: undefined, waits: isHere ? null : { ...c.waits, until: S.min + PATIENCE.person } }); if (isHere) g.asides.push(g.say("along.up", { who: name })); continue; }
    if (c.down !== undefined) continue;
    if (one.hurt && one.healsAt <= S.min) one.hurt = 0;
    if (c.waits && S.min >= c.waits.until) { part(g, name, c.isBeast ? "part" : "left"); g.asides.push(g.say(c.isBeast ? "along.strayed" : "along.gave-up", { who: name })); continue; }
    if (c.isBeast) continue;
    wages(g, name);
    const now = alongOf(S, name), n = upsetOf(S, now), limit = ENOUGH + Math.max(0, feelFor(g, name));
    // What bothers them is said at once, in a few words; more of it comes out when they are next talked to. Nobody leaves over a thing
    // before they have said so, and the player has had a while to answer: only a second one is the last straw there and then.
    const fresh = now.upset.filter((u) => !u.isSaid), said = now.upset.filter((u) => u.isSaid), isWarned = said.length > 0 && (fresh.length > 0 || S.min - Math.max(...said.map((u) => u.min)) >= HOUR);
    if (n >= limit && isWarned && !S.trek && !S.foe && !now.waits) { leave(g, name, n); continue; }
    if (fresh.length) { amend(g, name, { upset: now.upset.map((u) => ({ ...u, isSaid: true })), objects: fresh.map((u) => u.words).join("; ") }); g.asides.push(g.say(`along.objects-${1 + (Math.floor(S.min / HOUR) % 3)}`, { who: name })); }
  }
  if (before && S.min - before.min >= 6 * HOUR && !S.trek && !before.ownNature?.isAnimal && S.ownNature?.changed === before.ownNature?.changed) nightThief(g);
  layDown(g);
}
export const isWithYou = (S, c) => { const a = c.waits?.node, b = S.node; return !a || (a.room ? a.room === b.room : a.yard ? a.yard === b.yard : Boolean(b.at) && far(a.at, b.at) < 30); };
export function amend(g, name, more) { g.S.along = g.S.along.map((c) => (c.name === name ? { ...c, ...more } : c)); }

/** Whoever has had it out with the player does not begin on it again. What they think of it stays with them. */
export function saidSo(g, telling) { for (const c of g.S.along) if (c.objects && !c.waits && telling.includes(firstName(c.name))) amend(g, c.name, { objects: undefined }); }

/** Each day's wage, on the day. Whoever goes unpaid says so, and does not do it for long. */
function wages(g, name) {
  const { S } = g, c = alongOf(S, name); if (!c.wage) return;
  const days = Math.floor((S.min - c.paid) / DAY); if (days < 1) return;
  const paid = Math.min(days, Math.floor((S.coins ?? 0) / c.wage)), sum = paid * c.wage;
  S.coins -= sum; S.purses[name] = (S.purses[name] ?? 0) + sum; amend(g, name, { paid: c.paid + days * DAY });
  if (paid) g.asides.push(g.say("along.paid", { who: name, sum: pence(g, sum) }));
  if (paid < days) for (let i = paid; i < Math.min(days, paid + 2); i++) amend(g, name, { upset: [...alongOf(S, name).upset, { min: S.min, n: 2, what: "unpaid", words: "the player has not paid them what was agreed", isSaid: false }] });
}

/** They have had enough. Somebody badly wronged, with no great scruples and an arm to back it, may not leave it at that. */
function leave(g, name, n) {
  const { S } = g, c = alongOf(S, name), isUnpaid = Boolean(g.story.robbery) && c.upset.some((u) => u.what === "unpaid"), isGentle = Boolean(g.made) && !g.made.draft?.dials?.violence, rng = random(S.seed, "turns", name, S.turn, S.min)(), share = [0, 0.3, 0.6][scrupleOf(g, name)];
  const turns = !isGentle && n >= WRONGED && mettleOf(g, name) > 0 && !S.coming && S.wounds < 2 && !S.people[name].hurt && isWithYou(S, c) && rng < share;
  part(g, name, turns ? "turned" : "had"); S.people[name].feel = Math.min(S.people[name].feel ?? 0, turns ? -3 : -1);
  if (turns) { squareUp(g, name, isUnpaid && S.coins > 0); if (S.foe) S.foe.until = S.min + HOUR; }
  g.note("done", g.say(turns ? "along.turned" : "along.left", { who: name })); g.asides.push(g.say(turns ? "along.turns" : "along.leaves", { who: name }));
}

/** Not everybody who comes along does so for the company. */
const TEMPTING = 20, STEALS = 0.15;
function nightThief(g) {
  const { S } = g, words = g.story.robbery?.who; if (!words || S.foe || (S.coins ?? 0) < TEMPTING) return;
  for (const c of mates(S)) {
    if (c.isBeast || S.people[c.name].hurt || feelFor(g, c.name) > 1 || scrupleOf(g, c.name) !== 2 || !new RegExp(`\\b(?:${words})\\b`, "i").test(g.person(c.name).role)) continue;
    if (random(S.seed, "night thief", c.name, Math.floor(S.min / DAY))() >= STEALS) continue;
    const took = rob(g, c.name); part(g, c.name, "had"); S.people[c.name].post = null; S.people[c.name].feel = -1; if (S.people[c.name].roams) S.people[c.name].post = { node: { at: g.spot() }, until: S.min };
    g.note("done", g.say("along.robbed", { who: c.name })); g.asides.push(g.say("along.gone", { who: c.name, things: g.say.list(took.map((k) => g.named(k))) })); return;
  }
}

// --- In a fight ---

const bonusOf = (g, name) => { const arms = armsOf(g, name); return ARM[mettleOf(g, name)] + (arms ? EDGE * gradeOf(g.things, arms) : 0) - (g.S.people[name].hurt ? 2 : 0); };
/** Those who will put in a blow against whoever is fighting the player: the bold of their own accord, and others once asked. */
export function helpers(g) {
  const { S } = g; if (!S.foe) return [];
  return mates(S).filter((c) => c.name !== S.foe.who && c.down === undefined && S.people[c.name].hurt < 2 && c.order !== "stay" && (c.order === "help" ? c.isBeast || mettleOf(g, c.name) > 0 || !S.people[c.name].hurt : !c.isBeast && !S.people[c.name].hurt && isBold(g, c.name)) && !(S.foe.faction && g.factionOf(c.name) === S.foe.faction) && !(S.foe.isMine && !c.isBeast && scrupleOf(g, c.name) === 0));
}
/** Whoever takes the blow meant for the player this time, if anybody does. The dice have said so before anything is told. */
export function shieldOf(g, dice) { const list = helpers(g); return list.length && dice.dodge % 3 === 0 ? list[dice.blow % list.length].name : null; }
/** How likely a blow that fells a companion is to be the end of them. In a gentle world, and on a crossing, it never is. */
export const mortal = (g) => (g.S.trek ? 0 : Math.max(0, (g.made?.draft?.dials?.violence ?? 0) - 4) * 0.05);
/** One of them is hit. It takes two to put them down, and only where the world is as harsh as that could it be the end of them. */
export function strikeMate(g, name) {
  const { S } = g, one = S.people[name]; one.healsAt = S.min + HEALS; one.seenTo = false;
  if (!one.hurt) { one.hurt = 1; shareWounds(g, name); return g.say("along.hurt", { who: name }); }
  if (random(S.seed, "last blow", name, S.turn)() < mortal(g)) { one.hurt = 4; shareWounds(g, name); part(g, name, "dead"); g.note("done", g.say("along.died", { who: name })); return g.say("along.dies", { who: name }); }
  one.hurt = 3; shareWounds(g, name); amend(g, name, { down: S.min, waits: S.trek ? null : { node: structuredClone(S.node), until: S.min + DAY } }); return g.say("along.down", { who: name });
}
/** What those at the player's side do in a fight, once the player and the other have done theirs. Gives what there is to tell. */
export function helpInFight(g, s) {
  const { S } = g, told = [];
  for (const c of helpers(g)) {
    if (!S.foe) break;
    const { who } = S.foe, was = S.people[who].post?.node, rng = random(S.seed, "mate", S.turn, c.name), foe = callThem(g, who), { them } = blow(rng.whole(1, 20), bonusOf(g, c.name), needOf(g, who)), words = { who: c.name, foe };
    if (c.isBeast && c.order === "help") amend(g, c.name, { order: null });
    if (!them) { told.push(g.say("along.misses", words)); continue; }
    const { isDown, back } = knock(g, who, them), flies = c.isBeast || them === 2 ? throwBack(g, who, was) : null;
    markBlow(g, who, !S.foe.isMine);
    trackBlow(g, s, who, () => { if (isDown && S.foe.isMine) rememberDeed(g, s, who, "beaten", 1); });
    told.push(g.say(flies ? (flies.isWet ? "along.throws-wet" : isDown ? "along.throws-down" : "along.throws") : isDown ? "along.fells" : "along.hits", words));
    if (back) told.push(back); if (isDown) S.foe = null;
  }
  return told;
}

// --- Asking things of them ---

const NEEDS = { loyal: 7, stubborn: 14, fierce: 12 };
/** Whether an animal does what it is asked this turn, by itself and for something to eat. */
export function obeys(g, name) { const c = alongOf(g.S, name), roll = random(g.S.seed, "coax", g.S.turn, name).whole(1, 20), need = NEEDS[g.person(name).temper] ?? 12, bonus = (g.S.people[name].feel ?? 0) * 2; return { plain: Boolean(c) && passes(roll, bonus, need), fed: Boolean(c) && passes(roll, bonus + 6, need) }; }
/** What an animal would do to somebody it is set on, by the same dice as any blow. */
export function onslaught(g, name, who) { const rng = random(g.S.seed, "mate", g.S.turn, name); return blow(rng.whole(1, 20), bonusOf(g, name), needOf(g, who)).them; }
/** An order that takes nothing but saying it. Gives the name of a refusal, or null. */
export function tell(g, name, what) {
  const { S } = g, c = alongOf(S, name); if (!c) return "no.along-not";
  if (what === "come") { if (!c.waits) return null; if (c.down !== undefined || !isWithYou(S, c)) return "no.along-far"; amend(g, name, { waits: null }); g.receipts.push(g.say("along.comes", { who: name })); return null; }
  if (c.waits) return "no.along-far";
  if (what === "help" || what === "stay") { amend(g, name, { order: what }); return null; }
  if (S.trek) return "no.along-out-here"; if (S.foe) return "no.foe-here";
  if (what === "wait") { amend(g, name, { waits: { node: structuredClone(S.node), until: S.min + PATIENCE[c.isBeast ? "beast" : "person"] } }); g.receipts.push(g.say("along.waits", { who: name })); return null; }
  if (what === "part") { part(g, name); g.note("done", g.say("along.parted", { who: name })); g.receipts.push(g.say(c.isBeast ? "along.let-go" : "along.parts", { who: name })); return null; }
  return "no.along-what";
}

// --- What the game master is told ---

/** Said of somebody who could be asked along, or of one who has come. */
export function partyLines(g, s, id, name) {
  const { S } = g, c = alongOf(S, name), p = g.person(name);
  if (!c) { if (p.beast) return []; const { wage, why } = wouldCome(g, s, name); return [`if the player asks them to come along with them, for good: ${why ? `no, ${id} ${why}` : wage ? `yes, for ${pence(g, wage)} a day and not for less (join ${id})` : `yes, for nothing (join ${id})`}`]; }
  const lines = [`GOES ALONG WITH THE PLAYER since day ${Math.floor(c.since / DAY)}${c.wage ? `, for ${pence(g, c.wage)} a day` : ", for nothing"}, and was there for all they did together since. ${c.waits ? "Waits here, as they were told to" : "Is at the player's side: has a view on things and speaks when there is reason to, in few words, and never instead of whoever the player is talking to"}`, SCRUPLES[scrupleOf(g, name)]];
  if (c.objects) lines.push(`IS ANGRY WITH THE PLAYER, and brings it up now unless something urgent is going on: ${c.objects}`);
  const skill = c.skill ?? (c.from === g.bound ? tradeOf(g, name) : null);
  if (skill && !s.ids[id].lent) { const r = throwWithLevel(s.dice, skill.stat, 2), m = s.put("m", { cls: "skill", name: skill.name, isReady: true, by: name }); s.ids[id].lent = m; lines.push(`knows ${skill.name} (${skill.what}), and does it for the player if asked: easy ${r.easy ? "succeeds" : "fails"}, normal ${r.normal ? "succeeds" : "fails"}, hard ${r.hard ? "succeeds" : "fails"} ("skill": ${m})`); }
  if (S.foe && c.waits) lines.push("is out of this fight");
  else if (S.foe) lines.push(helpers(g).includes(c) ? `is fighting on the player's side: code tells of their blows, so tell none. If the player tells them to keep out of it, they do (urge ${id}, "stay")` : mettleOf(g, name) > 0 ? `keeps out of the fight unless asked. If the player asks for help, they step in from now on, and code tells of it (urge ${id}, "help")` : "is no fighter, and keeps well back");
  else lines.push(`never strikes first, whoever asks. ${ordersFor(g, id, c)}`);
  return lines;
}
/** What can be asked of somebody by word alone, as things stand. What is not said here, the rules refuse. */
const ordersFor = ({ S }, id, c) => (S.trek ? "Out here nobody can be left behind or part ways, whatever is said" : S.foe ? "" : c.down !== undefined ? "Lies there senseless" : c.waits ? `If the player tells them to come on again, they do (urge ${id}, "come")` : `If the player tells them to wait here or to part for good, they do (urge ${id}, "wait" or "part")`);
/** The same for an animal, whoever it belongs to. */
export function animalLine(g, s, id, name) {
  const { S } = g, p = g.person(name), c = alongOf(S, name), hurt = S.people[name].hurt ? "; it is hurt" : "", what = `${id}: ${name}, a ${p.kind}${hurt}. It never speaks. Its temper: ${p.temper}. It ${p.good}`;
  if (!c) {
    const t = animalTerms(g, name, s.rolls), seen = s.people.some((x) => x !== id && !isBeast(g, s.ids[x].name) && !isAlong(S, s.ids[x].name) && S.people[s.ids[x].name].hurt < 3);
    if (S.foe?.who === name) return `${what}. It is fighting the player`;
    if (t.price) return `${what}. It belongs to ${p.owner}, who asks ${pence(g, t.price)} for it, no less (join ${id}, when the player says they buy it; they are asked first). If the player leads it away without paying: they can, and ${seen ? "they are seen at it" : "nobody sees it now"} (join ${id}, with "how": "steal")`;
    if (t.why) return `${what}. ${p.owner ? `It belongs to ${p.owner}, and it ` : "It "}${t.why}`;
    return `${what}. It belongs to nobody. If the player tries to make friends with it${t.treat ? ", with something to eat out of what they carry" : ""}: ${t.wins ? `it comes along from now on (join ${id})` : "it keeps its distance today"}`;
  }
  if (c.waits) return `${what}. IT GOES ALONG WITH THE PLAYER, and waits here. ${ordersFor(g, id, c)}`;
  const will = obeys(g, name), treat = p.isMachine ? null : treatOf(g), up = s.people.filter((x) => x !== id && !isAlong(S, s.ids[x].name) && S.people[s.ids[x].name].hurt < 3).slice(0, 4);
  const comes = (who) => { const them = onslaught(g, name, who); return !them ? 0 : S.people[who].hurt + them >= 2 ? 2 : 1; };
  const does = will.plain ? "it does it" : will.fed && treat ? "it will not budge for words alone, but does it for something to eat, if the player gives it that" : "it will not budge this turn, whatever is offered";
  return `${what}. IT GOES ALONG WITH THE PLAYER. If the player gets it to do something that such an animal could do: ${does} (urge ${id}, "do"${treat && !will.plain ? ', with "with": the id of the food' : ""}, and tell what comes of it)${up.length ? `. If it is set on somebody and does it (urge ${id}, "strike", with "at": their id): ${up.map((x) => `${x} ${["is missed", "is thrown several steps back", "is thrown through the air, and lies there senseless"][comes(s.ids[x].name)]}`).join("; ")}. Code tells of the blow and of where they land: tell only how it is set on them, and what others say to it` : ""}. ${ordersFor(g, id, c)}`;
}

/** What the page shows of somebody who goes along, or of an animal that might. */
export function partyView(g, name) {
  const { S } = g, c = alongOf(S, name), p = g.person(name);
  if (c) return { along: { isWaiting: Boolean(c.waits), isDown: c.down !== undefined, isBeast: Boolean(c.isBeast), wage: c.wage ? pence(g, c.wage) : null, isAngry: upsetOf(S, c) > 0 } };
  if (!p.isTame) return {};
  const t = animalTerms(g, name); return t.price ? { animal: { price: t.price, words: pence(g, t.price), canPay: S.coins >= t.price } } : {};
}

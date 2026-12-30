// Money, stock, prices and haggling. Code owns every number: the game master is told what a trader asks and how far
// they would move, before it writes a word, and never picks a price. Goods and payment change hands together or not at all.
import { dearNow } from "./great.mjs";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { isMakeshift, nameIn, qualityOf } from "../eye/bag.js";
import { hasRoomFor } from "./fight.mjs";
import { far } from "./ground.mjs";
import { DAY, hourOf, presentAt, whereIs } from "./people.mjs";
import { lessonSums } from "./skills.mjs";
import { bloodPrice, CLEAR, feelFor, SHUT, standsAt } from "./regard.mjs";
import { isOwnPeople } from "./peoples.mjs";

const OPENS = 7, SHUTS = 22, AT_THE_DOOR = 6, WILL_NOT = -2;
/**
 * In hundredths of what a thing is worth. A trader never sells for less than LEAST nor buys for more than MOST, whatever
 * is said, and since the one is above the other nothing can be bought and sold again at a profit.
 */
const ASKS = 100, LEAST = 75, PAYS = 50, MOST = 70, FOND = { ask: 5, pay: 3 }, MOVES = { ask: [0, 7, 15, 25], pay: [0, 6, 12, 20] };
/** An offer below this share of what they would take, or as far above what they would give, is an insult. */
const INSULT = 0.6;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n)), today = (g) => Math.floor(g.S.min / DAY);

// --- Money ---

export const isCounted = (g) => Boolean(g.trade);
export const pence = (g, n) => `${n} ${n === 1 ? g.trade.coin.one : g.trade.coin.many}`;
/** What a thing is worth as money: a purse, or a coin found somewhere. 0 for anything that is not money. */
export const coinsIn = (g, kind) => (!g.trade ? 0 : kind === g.story.money ? g.trade.coin.start : g.trade.coin.things?.[nameIn(g.things, kind)] ?? 0);
/** Something comes into the player's hands. Money goes in with the rest of it. */
export function gain(g, kind) { const n = coinsIn(g, kind); if (n) g.S.coins += n; else g.S.carried.push(kind); }
/** A save from before money was counted carries it as things. */
export function countUp(g, S) {
  S.trade ??= {}; S.purses ??= {}; S.given ??= []; S.bank ??= 0; S.loot ??= {}; S.robbedAt ??= null;
  if (!g.trade || Number.isInteger(S.coins)) { S.coins ??= 0; return; }
  S.coins = S.carried.reduce((n, k) => n + coinsIn(g, k), 0); S.carried = S.carried.filter((k) => !coinsIn(g, k));
}

/** Every sum of money somebody names, in the smallest coin: "a shilling and two pence" is one sum. */
export function sumsIn(g, said) {
  const { units } = g.trade.coin, { NUMBER, numberOf, AND, NOT_BEFORE, fold } = g.reads, text = fold(said), unit = Object.keys(units).join("|"), one = `(?:${NUMBER})\\s+(?:${unit})`;
  return [...text.matchAll(new RegExp(`\\b${one}(?: ${AND} ${one}| ${one})*\\b`, "gi"))].filter((m) => !NOT_BEFORE.test(text.slice(0, m.index)))
    .map((m) => [...m[0].matchAll(new RegExp(`\\b(${NUMBER})\\s+(${unit})\\b`, "gi"))].reduce((n, [, a, u]) => n + numberOf(a) * Object.entries(units).find(([w]) => new RegExp(`^(?:${w})$`, "i").test(u))[1], 0));
}
/** What the player offers or asks. A bare number counts only where it cannot be a number of things. */
export function offerIn(g, said) {
  const { PLAIN_NUMBER, numberOf, AFTER_OFFER, isLoose, fold } = g.reads, text = fold(said), [sum] = sumsIn(g, text);
  if (sum !== undefined) return sum;
  const bare = [...text.matchAll(new RegExp(`\\b(${PLAIN_NUMBER})\\b(?=\\s*(?:$|[.,;!?"”]|(?:${AFTER_OFFER})\\b))`, "gi"))].filter((m) => !isLoose(m[1])).map((m) => numberOf(m[1]));
  return bare.length === 1 ? bare[0] : null;
}

/** How many of one thing the player's words can stand for: a number of things, or any number for "all" or "some"; otherwise one. */
export function countIn(g, said) {
  const { NUMBER, RUNS_ON, numberOf, MANY, fold } = g.reads, text = fold(said);
  if (MANY.test(text)) return Infinity;
  const unit = Object.keys(g.trade.coin.units).join("|");
  return Math.max(1, ...[...text.matchAll(new RegExp(`\\b(${NUMBER})\\s+${RUNS_ON}(?!(?:${unit})\\b)(?=\\p{L})`, "giu"))].map((m) => numberOf(m[1])));
}
/** The most the player has said they would pay this turn, for all of it together. "Two at 3 pence each" is six. */
export function limitIn(g, text) { const offer = offerIn(g, text), n = countIn(g, text); return offer === null ? Infinity : g.reads.EACH.test(g.reads.fold(text)) ? offer * n : offer; }

// --- Shops ---

const rulesFor = (g, name) => (g.person(name).wares ? (g.trade ? { sells: g.person(name).wares, buys: "(?!)", till: 0 } : null) : g.S.people[name].roams ? null : g.trade?.traders[g.person(name).role] ?? null);
function feelOf(g, name) {
  const feel = feelFor(g, name);
  return feel === 0 && isOwnPeople(g, name) && standsAt(g, name) === CLEAR ? 1 : clamp(feel, -3, 3);
}

/** Whether somebody is well, and at their own place of work. */
export function isAtWork(g, name) {
  const { S, ground } = g, one = S.people[name], w = whereIs(g, name), b = one.work && ground.building(one.work); if (g.person(name).wares) return Boolean(w) && one.hurt < 2;
  if (!w || w.isWalking || one.hurt >= 2 || one.roams) return false;
  return w.at ? far(w.at, ground.door(b)) < AT_THE_DOOR : ground.building(w.room ?? w.yard).id === b.id;
}
/** Those here who are at their work by day, with nothing worse going on. */
function openHere(g) {
  const { S } = g, hour = hourOf(S.min);
  return S.foe || hour < OPENS || hour >= SHUTS ? [] : presentAt(g, S.node).filter((name) => S.coming?.who !== name && isAtWork(g, name));
}
/** Whoever here has goods with them and is minded to deal. */
export const shopsHere = (g) => (g.trade ? openHere(g).filter((name) => rulesFor(g, name) && feelOf(g, name) > WILL_NOT) : []);

// --- Money kept safe ---

/** Whoever keeps people's money in this world. If they are dead, it has passed to another who trades, so that it is never lost. */
function keeperOf(g) {
  const living = g.first.people.filter((p) => g.S.people[p.name].hurt < 4);
  return (living.find((p) => p.role === g.trade.bank.role) ?? living.find((p) => g.trade.traders[p.role]) ?? living[0])?.name ?? null;
}
/** The keeper, if the player can go to them now. What they think of the player makes no odds: it is the player's own money. */
export function bankHere(g) { const name = g.trade?.bank ? keeperOf(g) : null; return name && openHere(g).includes(name) ? name : null; }
/** Puts money in, or takes it out again. Gives a reason why not, or null. */
export function bank(g, name, n, isOut) {
  const { S } = g, { what } = g.trade?.bank ?? {};
  if (!what || bankHere(g) !== name) return "nobody here keeps money for people";
  if (!Number.isInteger(n) || n < 1) return "that needs a whole number of coins";
  if ((isOut ? S.bank : S.coins) < n) return isOut ? "the player has not so much put by" : NO_MONEY;
  S.coins += isOut ? n : -n; S.bank += isOut ? -n : n;
  g.receipts.push(g.say(isOut ? "bank.out" : "bank.in", { sum: pence(g, n), place: g.named(what), left: pence(g, S.coins), kept: pence(g, S.bank) }));
  return null;
}

// --- Robbers ---

/** Worth taking off somebody in the dark. */
const WORTH_IT = 8;
/** A robber takes the money the player carries, and as often as not the best thing they have. All of it can be found again. Gives what was taken, in words. */
export function rob(g, name) {
  const { S, story } = g, rng = random(S.seed, "loot", name, S.turn), purse = S.carried.includes(story.money) ? [story.money] : [], took = S.coins, words = [];
  if (took) { words.push(pence(g, took)); S.purses[name] = (S.purses[name] ?? 0) + took; S.coins = 0; }
  const fit = S.carried.filter((k) => worth(g, k) >= WORTH_IT && !isKept(g, k)).sort((a, b) => worth(g, b) - worth(g, a)), things = [...purse, ...(fit.length && rng() < 0.5 ? [fit[0]] : [])];
  const loot = (S.loot[name] ??= { coins: 0, things: [] }); loot.coins += took;
  for (const k of things) { dropOne(S.carried, k); words.push(k); stash(g, name, k, rng, loot); }
  if (words.length) S.dealings.push({ who: name, min: S.min, text: `they robbed the player${g.S.people[name].roams ? " on the road" : " in the dark"}, and got ${words.join(" and ")}` });
  S.robbedAt = S.min;
  return words;
}
/** They keep it at home, in something that opens, or else on them. It is still the player's own, wherever it lies. */
function stash(g, name, kind, rng, loot) {
  if (g.S.people[name].roams) { loot.things.push(kind); return; }
  const pieces = g.holding.of(g.ground.building(g.S.people[name].home)).pieces.filter((p) => p.rule);
  if (!pieces.length || kind === g.story.money) { loot.things.push(kind); return; }
  const piece = rng.pick(pieces), box = (g.S.boxes[piece.id] ??= { things: [...piece.things], mine: [] });
  box.things.push(kind); box.mine.push(kind);
}
/** Whoever is beaten senseless gives up what they robbed the player of. The things are left lying there. Gives what there is to tell. */
export function recover(g, name) {
  const { S } = g, loot = S.loot[name];
  if (!loot || (!loot.coins && !loot.things.length)) return null;
  S.coins += loot.coins; S.purses[name] -= loot.coins; (S.loose[S.key] ??= []).push(...loot.things);
  const words = [...(loot.coins ? [pence(g, loot.coins)] : []), ...loot.things.map(g.named)];
  delete S.loot[name];
  return g.say("loot.back", { things: g.say.list(words) });
}

/** What a trader has now. Every day they make one more of each thing, up to what they keep, and have their money made up again. */
export function shopOf(g, name) {
  const { sells, till } = rulesFor(g, name), kept = g.S.trade[name], day = today(g);
  if (!kept) { const rng = random(g.S.seed, "stock", name); return { day, till, goods: Object.fromEntries(Object.entries(sells).map(([k, n]) => [k, rng.whole(1, n)])), terms: {} }; }
  if (kept.day === day) return kept;
  const goods = { ...kept.goods };
  for (const [k, n] of Object.entries(sells)) goods[k] = Math.max(goods[k] ?? 0, Math.min(n, (goods[k] ?? 0) + day - kept.day));
  return { day, till, goods, terms: {} };
}
const shopToKeep = (g, name) => (g.S.trade[name] = structuredClone(shopOf(g, name)));

/** What a thing is worth, by how well it was made. */
const BY_QUALITY = [0.5, 1, 1.5], ENOUGH = 3;
export function worth(g, kind) {
  if (isMakeshift(kind)) return 0;
  const plain = g.trade?.prices[nameIn(g.things, kind)] ?? 0;
  return plain && Math.max(1, Math.round(plain * BY_QUALITY[qualityOf(kind) + 1]));
}
const part = (n, hundredths) => (n * hundredths) / 100;
/** What a thing is worth in a trader's own town: in another one, some things are dear and others cheap, which is what carts are for. */
const localWorth = (g, name, kind) => { const { id, isHome } = g.castOf(name), plain = worth(g, kind); return isHome || !plain ? plain : Math.max(1, Math.round(plain * random(g.S.seed, "dear", id, nameIn(g.things, kind)).between(0.7, 1.4))); };
/** The same, as things stand now: an army on the road or a feast makes some of it dear, to buy and to sell. */
const worthNow = (g, name, kind) => { const plain = localWorth(g, name, kind); return plain && Math.max(1, Math.round(plain * dearNow(g, kind))); };
const askOf = (g, name, kind) => Math.max(1, Math.round(part(worthNow(g, name, kind), Math.max(LEAST, ASKS - FOND.ask * feelOf(g, name)))));
const payOf = (g, name, kind) => Math.floor(part(worthNow(g, name, kind), Math.min(MOST, PAYS + FOND.pay * feelOf(g, name))));

/** Not for sale, whatever is offered: what there is only one of, what is somebody else's, and what the story cannot go on without. */
export const isKept = (g, kind) => kind === g.thingName || g.treasures.includes(kind) || [g.S, ...Object.values(g.S.away ?? {})].some((S) => S.letters?.some((l) => l.item === kind)) || (!g.S.isDone && Boolean(g.choice?.needs.some((n) => kind.includes(n))));
/** What was given to the player for nothing is not sold on, or kindness would be a mint. One bought beside it still can be. */
const isGift = (g, kind) => { const n = (list) => list.filter((k) => k === kind).length, given = n(g.S.given); return given > 0 && n(g.S.carried) <= given; };
/** Taken out of this trader's own furniture, and never put back. They would know it again however it had been sharpened. */
const isTheirOwn = (g, name, kind) => { const { home, work } = g.S.people[name]; return Object.entries(g.S.boxes).some(([id, box]) => box.gone?.some((k) => nameIn(g.things, k) === nameIn(g.things, kind)) && [home, work].includes(g.ground.building(id).id)); };
/** Of anything the player has once made, a trader takes a few and no more, ever: a living can be eked out of it, but never a mint. */
export const hasEnough = (g, name, kind, more = 0) => { const own = nameIn(g.things, kind); return g.S.made.includes(own) && (g.S.sales[name]?.[own] ?? 0) + more >= ENOUGH; };
const wants = (g, name, kind) => { const { sells, buys } = rulesFor(g, name), own = nameIn(g.things, kind); return !isKept(g, kind) && !isTheirOwn(g, name, kind) && !hasEnough(g, name, kind) && (Object.keys(sells).some((k) => nameIn(g.things, k) === own) || new RegExp(`\\b(?:${buys})s?\\b`, "i").test(own)); };

/** The price now, for the player to buy or to sell at: what was settled today by haggling, or what the trader asks or pays. Null if there is no deal to be had. */
export function priceOf(g, name, kind, isSale = false) {
  if (isMakeshift(kind) || standsAt(g, name) >= SHUT) return null;
  const shop = shopOf(g, name), settled = shop.terms[`${isSale ? "sell" : "buy"}|${kind}`];
  if (!isSale) return shop.goods[kind] > 0 && !isKept(g, kind) ? settled ?? askOf(g, name, kind) : null;
  return wants(g, name, kind) && !isGift(g, kind) && payOf(g, name, kind) > 0 ? settled ?? payOf(g, name, kind) : null;
}
export const isSettled = (g, name, kind, isSale = false) => shopOf(g, name).terms[`${isSale ? "sell" : "buy"}|${kind}`] !== undefined;

// --- Haggling ---

/**
 * What haggling over one thing would come to, by this turn's dice, the player's Charm and how the trader likes them. An offer they
 * could live with is taken as it is, so a good guess pays; one a little beyond it is met half way; an insult ends the matter.
 */
export function haggled(g, s, name, kind, isSale, offer) {
  const now = priceOf(g, name, kind, isSale);
  if (now === null) return null;
  if (isSettled(g, name, kind, isSale)) return { how: "said", price: now };
  const r = s.rolls.charm, step = r.hard ? 3 : r.normal ? 2 : r.easy ? 1 : 0, value = worthNow(g, name, kind), liked = feelOf(g, name);
  const end = isSale ? Math.max(now, Math.floor(part(value, Math.min(MOST, PAYS + FOND.pay * liked + MOVES.pay[step])))) : Math.min(now, Math.max(1, Math.round(part(value, Math.max(LEAST, ASKS - FOND.ask * liked - MOVES.ask[step])))));
  // From here on, better for the player is less when they buy and more when they sell.
  const isBetter = (a, b) => (isSale ? a > b : a < b);
  if (offer !== null && !isBetter(offer, now)) return { how: "taken", price: now };
  if (offer !== null && (isSale ? offer * INSULT > end : offer < end * INSULT)) return { how: "insult", price: now };
  if (end === now) return { how: "firm", price: now };
  if (offer !== null && !isBetter(offer, end)) return { how: "taken", price: offer };
  const half = isSale ? Math.floor((now + end) / 2) : Math.ceil((now + end) / 2);
  return { how: "moved", price: half === now ? end : half };
}
/** Whatever comes of it stands for the rest of the day. Gives what there is to tell. */
export function settleTerms(g, s, name, kind, isSale, offer) {
  const out = haggled(g, s, name, kind, isSale, offer);
  if (!out) return null;
  if (out.how !== "said") shopToKeep(g, name).terms[`${isSale ? "sell" : "buy"}|${kind}`] = out.price;
  if (out.how === "moved") g.receipts.push(g.say("trade.moved", { thing: g.named(kind), sum: pence(g, out.price) }));
  return out;
}

// --- Buying and selling ---

/** One line for a day's business, however much of it there was. */
function remember(g, name, what) {
  const { S } = g, day = today(g), last = S.dealings.find((d) => d.who === name && d.trades && Math.floor(d.min / DAY) === day), one = last ?? { who: name, min: S.min, trades: [] };
  if (!last) S.dealings.push(one);
  one.trades = [...one.trades, what].slice(-6); one.min = S.min; one.text = `the player ${one.trades.join("; ")}`;
}
const dropOne = (list, x) => { const i = list.indexOf(x); if (i >= 0) list.splice(i, 1); };
export const NO_MONEY = "the player has not the money for it", NOT_SOLD = "it is not for sale here", NOT_BOUGHT = "they do not buy that", NO_TILL = "they have not the money for it today";

export const NO_MAKESHIFT_TRADE = "makeshift things have no price and are not taken in trade";

/** `swaps` are things of the player's own handed over in part payment, at what this trader would give for them. No more than `limit` is paid. Gives a reason why not, or null. */
export function buy(g, name, kind, swaps = [], limit = Infinity) {
  const { S } = g, price = priceOf(g, name, kind);
  if (price === null) return NOT_SOLD;
  if (swaps.some(isMakeshift)) return NO_MAKESHIFT_TRADE;
  const left = [...S.carried], credits = [];
  for (const [i, k] of swaps.entries()) { const alike = swaps.slice(0, i).filter((x) => nameIn(g.things, x) === nameIn(g.things, k)).length, n = left.includes(k) && !hasEnough(g, name, k, alike) ? priceOf(g, name, k, true) : null; if (n === null) return "they do not want that in exchange"; dropOne(left, k); credits.push(n); }
  const due = Math.max(0, price - credits.reduce((a, b) => a + b, 0));
  if (due > limit) return `that would cost ${due}, and the player has not agreed to pay so much`;
  if (S.coins < due) return NO_MONEY;
  if (!hasRoomFor(g, kind, left)) return "the player's arms are full";
  const shop = shopToKeep(g, name);
  S.carried = left; S.coins -= due; shop.till += due; shop.goods[kind]--;
  for (const k of swaps) { shop.goods[k] = (shop.goods[k] ?? 0) + 1; countSale(g, name, k); }
  if (!shop.goods[kind] && !(kind in rulesFor(g, name).sells)) delete shop.goods[kind];
  gain(g, kind);
  const sum = due || !swaps.length ? [pence(g, due)] : [], paid = [...swaps, ...sum].join(" and ");
  remember(g, name, `bought ${kind} from them for ${paid}`);
  g.receipts.push(g.say("trade.bought", { thing: g.named(kind), paid: g.say.list([...swaps.map(g.named), ...sum]), left: pence(g, S.coins) }));
  return null;
}
const countSale = (g, name, kind) => { const own = nameIn(g.things, kind), sold = (g.S.sales[name] ??= {}); sold[own] = (sold[own] ?? 0) + 1; };
export function sell(g, name, kind) {
  if (isMakeshift(kind)) return NO_MAKESHIFT_TRADE;
  const { S } = g, price = S.carried.includes(kind) ? priceOf(g, name, kind, true) : null;
  if (price === null) return NOT_BOUGHT;
  const shop = shopToKeep(g, name);
  if (shop.till < price) return NO_TILL;
  dropOne(S.carried, kind); S.coins += price; shop.till -= price; shop.goods[kind] = (shop.goods[kind] ?? 0) + 1; countSale(g, name, kind);
  remember(g, name, `sold them ${kind} for ${pence(g, price)}`);
  g.receipts.push(g.say("trade.sold", { thing: g.named(kind), sum: pence(g, price), left: pence(g, S.coins) }));
  return null;
}
/** Money handed over for whatever reason. What becomes of it is theirs to say. */
export function pay(g, name, n) {
  const { S } = g;
  if (!Number.isInteger(n) || n < 1) return "pay needs a whole number of coins";
  if (S.coins < n) return NO_MONEY;
  S.coins -= n; S.purses[name] = (S.purses[name] ?? 0) + n;
  g.receipts.push(g.say("trade.paid", { sum: pence(g, n), left: pence(g, S.coins) }));
  return null;
}
/** What it takes to send somebody away who has come for a fight. A robber wants all of it. */
export const peaceOf = (g) => (g.S.foe?.isBlood ? bloodPrice(g, g.S.foe.who)?.sum ?? null : g.S.foe?.isRobber ? Math.max(1, g.S.coins) : g.trade.coin.peace);
/** Whether whoever is fighting the player is a beast, to whom money is nothing. */
export const isBeastly = (g) => Boolean(g.S.foe && g.person(g.S.foe.who)?.beast);
export const canPayOff = (g) => (isBeastly(g) || g.S.foe?.isOwn ? false : g.S.foe?.isBlood ? Boolean(peaceOf(g)) && g.S.coins >= peaceOf(g) : g.trade ? g.S.coins >= peaceOf(g) : g.S.carried.includes(g.story.money));

// --- What the game master is told ---

const HOW = {
  taken: (g, x, offer) => (offer === null ? `stands at ${pence(g, x.price)}` : `agrees to ${pence(g, x.price)}`), moved: (g, x, offer) => `${offer === null ? "" : "refuses that, but "}moves to ${pence(g, x.price)}, and no further`,
  firm: (g, x) => `will not move from ${pence(g, x.price)}`, insult: (g, x) => `is insulted by that offer, and stays at ${pence(g, x.price)}`, said: (g, x) => `has said their last word today: ${pence(g, x.price)}`,
};
const MOST_LINES = 12;
/** The market as it stands, with what haggling would come to. Every sum in it is put in `s.sums`, so that a made-up one can be told apart. */
export function tradeLines(g, s, words) {
  if (!g.trade) return [];
  const { S } = g, offer = offerIn(g, words), shops = shopsHere(g), out = [`the player has ${S.coins ? pence(g, S.coins) : `no ${g.trade.coin.many} at all`}, and no other money`];
  if (S.carried.some(isMakeshift)) out.push(NO_MAKESHIFT_TRADE);
  s.shops = shops; s.bank = bankHere(g); s.sums = new Set([S.coins, S.bank, ...sumsIn(g, words)]);
  if (g.trade.bank && (S.bank || s.bank)) out.push(s.bank ? `${s.people.find((id) => s.ids[id].name === s.bank)} keeps money safe for people in a ${g.trade.bank.what}, free of charge, and pays nothing for the use of it. The player has ${S.bank ? pence(g, S.bank) : "nothing"} there (bank)` : `the player also has ${pence(g, S.bank)} put by in the ${g.trade.bank.what}, out of reach here`);
  if (shops.length) out.push(offer === null ? "the player names no sum" : `the player names ${pence(g, offer)}; it is taken as meant for one thing`);
  for (const n of lessonSums(s)) s.sums.add(n);
  const line = (name, kind, isSale) => { const price = priceOf(g, name, kind, isSale), h = haggled(g, s, name, kind, isSale, offer); s.sums.add(price).add(h.price); return `${pence(g, price)}; if haggled over now, the trader ${HOW[h.how](g, h, offer)}`; };
  for (const id of s.people) {
    const { name } = s.ids[id];
    const blood = bloodPrice(g, name); if (blood) s.sums.add(blood.sum);
    if (!rulesFor(g, name)) continue;
    if (!shops.includes(name)) { out.push(`${id} ${feelOf(g, name) <= WILL_NOT ? "will have no dealings with the player" : `has nothing to sell here and now; they trade ${S.people[name].work ? `at the ${g.ground.building(S.people[name].work).kind}` : "right here"}, from ${OPENS} in the morning until ${SHUTS - 12} at night`}`); continue; }
    const shop = shopOf(g, name);
    for (const [kind, n] of Object.entries(shop.goods).filter(([k]) => priceOf(g, name, k) !== null).slice(0, MOST_LINES)) out.push(`${s.put("q", { cls: "ware", kind, by: name })}: ${kind}, ${n} left, sold by ${id} for ${line(name, kind, false)}`);
    const theirs = new Set(), ids = s.carried.filter((c) => { const k = s.ids[c].kind; return priceOf(g, name, k, true) !== null && !theirs.has(k) && theirs.add(k); }).slice(0, MOST_LINES);
    for (const c of ids) out.push(`${c}: ${s.ids[c].kind}, which ${id} would buy for ${line(name, s.ids[c].kind, true)}`);
    const tired = [...new Set(S.carried.filter((k) => !isMakeshift(k) && hasEnough(g, name, k)))];
    if (tired.length) out.push(`${id} has bought enough of the player's own work, and wants no more of this: ${tired.join(", ")}`);
    out.push(`${id} sells nothing else and buys nothing else${shop.till < 20 ? `, and has only ${pence(g, shop.till)} to buy with` : ""}`); s.sums.add(shop.till);
  }
  return out;
}
/** Sums the telling names that nobody has settled. */
export const wrongSums = (g, s, telling) => (s.shops?.length ? [...new Set(sumsIn(g, telling))].filter((n) => !s.sums.has(n)).map((n) => pence(g, n)) : []);

/** If a made-up price slips through all the same, code sets it right: what the things spoken of really cost. */
export function trueSums(g, s, telling) {
  const { fold, headOf } = g.reads, said = fold(telling).toLowerCase(), told = s.shops.flatMap((name) => Object.entries(shopOf(g, name).goods).filter(([k, n]) => n > 0 && said.includes(headOf(g.reads.needsNames ? g.say.form("bare", g.named(k)) : nameIn(g.things, k)))).map(([k]) => [k, priceOf(g, name, k)])).filter(([, p]) => p !== null);
  return told.length ? g.say("trade.stands", { prices: told.map(([k, p]) => `${g.named(k)}, ${pence(g, p)}`).join("; ") }) : g.say("trade.unsettled");
}

/** What the page shows of a shop. */
export function shopView(g, name) {
  const shop = shopOf(g, name), seen = new Set(), row = (kind, isSale) => ({ kind, price: priceOf(g, name, kind, isSale), isSettled: isSettled(g, name, kind, isSale) });
  return {
    wares: Object.entries(shop.goods).filter(([k]) => priceOf(g, name, k) !== null).map(([kind, n]) => ({ ...row(kind, false), n })),
    buys: g.S.carried.filter((k) => !seen.has(k) && seen.add(k) && priceOf(g, name, k, true) !== null).map((k) => row(k, true)).map((x) => ({ ...x, canPay: shop.till >= x.price })),
  };
}

// --- A world's own list ---

/** What is wrong with a world's money, prices and traders, in words its writer can act on. A world may do without. */
export function tradeFaults(trade, { data, things, thingName, story, folk } = {}, hasShape = () => true) {
  if (trade === undefined) return [];
  const { coin, prices, traders, bank: keeps } = trade ?? {}, out = [], isText = (x) => typeof x === "string" && Boolean(x.trim()), isWhole = (n) => Number.isInteger(n) && n > 0, isList = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x);
  if (!isList(coin) || !isList(prices) || !isList(traders)) return ["the trade file needs coin, prices and traders"];
  for (const k of ["one", "many"]) if (!isText(coin[k])) out.push(`coin.${k} must be a word for the money`);
  for (const k of ["start", "peace"]) if (!isWhole(coin[k])) out.push(`coin.${k} must be a whole number`);
  if (!isList(coin.units) || !Object.keys(coin.units).length || !Object.values(coin.units).every(isWhole)) out.push("coin.units must give each coin's words and what it is worth"); else for (const w of Object.keys(coin.units)) try { new RegExp(w); } catch { out.push(`"${w}" cannot be read as words for a coin`); }
  for (const [k, n] of [...Object.entries(prices), ...Object.entries(coin.things ?? {})]) if (!isWhole(n)) out.push(`${k} needs a price that is a whole number`);
  // Work is known if somebody does it here, or would in another town or out on the land.
  const isDone = (role) => [...(data?.people ?? []), ...Object.values(folk?.trades ?? {}), ...Object.values(folk?.outlying ?? {})].some((p) => p?.role === role);
  if (keeps !== undefined && (!isText(keeps?.role) || !isText(keeps.what))) out.push("bank needs the role of whoever keeps the money, and what they keep it in"); else if (keeps && data && !isDone(keeps.role)) out.push(`there is no ${keeps.role} to keep the money`);
  for (const [role, t] of Object.entries(traders)) {
    if (data && !isDone(role)) out.push(`there is no ${role} to trade`);
    if (!isList(t?.sells) || !isText(t.buys) || !isWhole(t.till)) { out.push(`the ${role} needs what they sell, what they buy and a till`); continue; }
    try { new RegExp(t.buys); } catch { out.push(`what the ${role} buys cannot be read as words to look for`); }
    for (const [kind, n] of Object.entries(t.sells)) {
      if (!isWhole(n)) out.push(`the ${role} needs a number of ${kind}`);
      if (!prices[nameIn(things, kind)]) out.push(`${kind} has no price`);
      if (!hasShape(kind)) out.push(`${kind} has no shape or description`);
      if (kind === thingName || story?.choice?.needs?.some?.((n) => kind.includes(n)) || coin.things?.[nameIn(things, kind)]) out.push(`${kind} cannot be sold`);
    }
  }
  return out;
}

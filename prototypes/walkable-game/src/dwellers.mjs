// Who lives under the ground. A world says so itself, in the answer the game master gives when it is made, so that they belong to it;
// a world that says nothing has those of its kit, from `data/dwellers.json`. Whatever is said, code holds it to what the player
// asked for: nothing walks there that is not real in this world, and nobody means harm where there is no violence.
//
// Each dungeon has one sort in it at a time, or nobody. They are there from the first time the player comes in, and stay as they
// were left. Some weeks after the last of them is gone, others may have moved in.
import { usersOf } from "./fame.mjs";
import { readFileSync } from "node:fs";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { delvedIn } from "./delve.mjs";
import { squareUp, standDown } from "./fight.mjs";
import { isAlong, mortal } from "./party.mjs";
import { travellingPerson } from "./peoples.mjs";
import { presentAt } from "./people.mjs";
import { pence } from "./trade.mjs";

const DATA = JSON.parse(readFileSync(new URL("../data/dwellers.json", import.meta.url), "utf8"));
const SORTS = ["people", "beast", "creature"], TEMPERS = ["friendly", "touchy", "fierce"], STRENGTHS = ["weak", "able", "dangerous"], SIZES = { small: 0.6, medium: 1, large: 1.5 };
/** What each may be drawn as: long, high, thick, and what sort of ears and tail. */
const SHAPES = {
  wolf: { long: 1.1, high: 0.78, thick: 0.2, ears: "point", tail: "bush" }, cat: { long: 0.8, high: 0.5, thick: 0.13, ears: "point", tail: "thin" }, boar: { long: 1.2, high: 0.85, thick: 0.31, ears: "point", tail: "short", tusks: true }, bear: { long: 1.7, high: 1.2, thick: 0.42, ears: "round", tail: "short" },
  rat: { long: 0.75, high: 0.36, thick: 0.13, ears: "round", tail: "thin" }, lizard: { long: 1.4, high: 0.34, thick: 0.14, isLizard: true }, spider: { long: 1.3, high: 0.75, thick: 0.3, isSpider: true }, blob: { long: 1, high: 0.7, thick: 0.45, isBlob: true }, wisp: { long: 0.4, high: 1.5, thick: 0.12, isWisp: true }, drone: { long: 0.7, high: 1.5, thick: 0.2, isDrone: true },
};
/** What cannot be an ordinary animal, whatever it is called. */
const UNREAL = ["blob", "wisp"];
export const LIKE = ["person", ...Object.keys(SHAPES)], CUTS = ["coat", "robe", "cloak", "apron"];
/** How much likelier each temper is to be met, by the violence dial: a harsh world has few hermits. */
const WELCOME = { friendly: (v) => Math.max(0.15, 1.5 - v * 0.14), touchy: () => 1, fierce: (v) => 0.4 + v * 0.16 };
/** What tells one from another of its kind, for whatever has ears and legs, and for the rest. */
const MARKED = { ears: [1, 2, 3, 4, 5, 6], none: [6, 7, 8, 9] };
/** Some are young or old by what they are called. */
const YOUNG = /\b(young|teen\w*|apprentice|student|cub|joven|jóvenes|adolescentes?|aprendi(z|ces)|estudiantes?|muchach[oa]s?)\b/i, OLD = /\b(old|elder(ly)?|ancient|hermit|viej[oa]s?|ancian[oa]s?|ermitañ[oa]s?)\b/i;
const HEX = /^#[0-9a-f]{6}$/i, EMPTY = 0.2, OWN = 0.8, DAY = 1440, STAYS = [21, 42], NUMBERS = 80_000_000, FOREVER = Number.MAX_SAFE_INTEGER, FORGOTTEN = 7 * DAY, GROUPS = { people: [2, 4], beast: [1, 3], creature: [1, 2] }, HALF = 0.5;

// --- What a world allows ---

/** Whether what the world holds to be real is so, and what its people think. Left alone, the magic dial says. */
export const wondersOf = (d) => ({ isReal: d.isReal ?? d.dials.magic >= 4, isBelieved: d.isBelieved ?? d.dials.magic >= 3 });
/** What the player asked of the world, as far as it matters down there. A world that was never asked is a plain and gentle one. */
export function limitsOf(d) { return d ? { ...wondersOf(d), hasCreatures: wondersOf(d).isReal || d.dials.weirdness >= 7, violence: d.dials.violence, magic: d.dials.magic } : { isReal: false, isBelieved: false, hasCreatures: false, violence: 0, magic: 0 }; }
/** How likely somebody of such a temper means harm, by the violence dial. Whoever is friendly never does, and at 0 nobody does. */
export const harmBy = (temper, violence) => (violence <= 0 || temper === "friendly" ? 0 : Math.min(1, temper === "fierce" ? 0.35 + 0.08 * violence : 0.06 * violence));
/** How strong anybody may be. In a gentle world nothing is dangerous. */
const strengthIn = (strength, violence) => STRENGTHS[Math.min(STRENGTHS.indexOf(strength), violence <= 2 ? 1 : 2)];

// --- What is written of them ---

/** What the game master is asked, when a world is made. */
export function belowPrompt(d, kinds, isTold) {
  const { hasCreatures, isBelieved, violence } = limitsOf(d);
  return `7. WHO LIVES BELOW: under this land are ${kinds.join(" and ")}. Name 3 sorts that may be found living in such places, each in groups of its own. They must belong to THIS world: take the player's idea and wishes literally and use what is in them. ${hasCreatures ? "Creatures out of tales are real here, so one or two of the sorts may be such, if they suit the idea" : `Nothing out of a tale is real here: only people and ordinary animals (or machines, if the idea has them)${isBelieved ? ". People above may take them for something else, and be wrong" : ""}`}. ${violence <= 0 ? 'Nobody means harm: every temper is "friendly".' : violence <= 3 ? 'This is a gentle world: at least two are "friendly" or "touchy".' : violence >= 7 ? 'This is a violent world: at least two are "fierce".' : 'One is "friendly", and one is "fierce".'} Each: what one of them is called${isTold ? ", with 'un' or 'una', in words that fit a man or a woman, such as 'una persona contrabandista'" : ", in lower case and without an article"}; if they look like a person, what they wear in under 12 words${isTold ? ", with its article" : ", without an article, such as 'long black coat'"}; "colour", which is that of what they wear, or of the beast; what one is seen doing; what they want of whoever comes in; why they are down there; and what can be heard or seen of them from the way in, as a thing and not a sentence${isTold ? ", such as 'unos acordes lentos y tristes'" : ", such as 'slow sad chords'"}, which gives a fair hint and does not say what they are. Each of these under 16 words${isTold ? ", in the third person, such as 'levanta la cabeza'" : ", such as 'lifts its head'"}.
`;
}
export const belowShape = `,
"below":[{"sort":"people|beast|creature","name":"","like":"${LIKE.join("|")}","size":"small|medium|large","colour":"#rrggbb","cut":"${CUTS.join("|")}","temper":"friendly|touchy|fierce","strength":"weak|able|dangerous","wears":"","doing":"","wants":"","why":"","sign":""}]`;

const isLine = (x, most = 160) => typeof x === "string" && x.trim().length > 1 && x.length <= most && !/[{}<>\p{C}]/u.test(x.trim());
/** What a garment is said to be is what it is drawn as, whatever number was given with it. */
const DYES = [["#26242a", /\b(black|negr[oa]s?)\b/i], ["#e6e0d2", /\b(white|blanc[oa]s?|cream|crema)\b/i], ["#8a2f2c", /\b(red|scarlet|roj[oa]s?)\b/i], ["#3f5677", /\b(blue|navy|azul(es)?)\b/i], ["#4c6a48", /\b(green|verdes?)\b/i], ["#8a8780", /\b(gr[ae]y|gris(es)?)\b/i], ["#6a4a34", /\b(brown|marr[oó]n|caf[eé]|leather|cuero)\b/i], ["#c49a3c", /\b(yellow|golden|amarill[oa]s?|dorad[oa]s?)\b/i], ["#6a4568", /\b(purple|violet|morad[oa]s?|violetas?)\b/i]];
const dyed = (words, colour) => { const found = DYES.map(([hex, test]) => ({ hex, at: words.search(test) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at)[0]; return found?.hex ?? colour; };
/** Takes what is right out of an answer, and names what is wrong. An answer may leave the matter out. */
export function belowFrom(list, d, no) {
  if (list === undefined || list === null) return undefined;
  if (!Array.isArray(list)) { no("below must be a list"); return undefined; }
  const { hasCreatures, violence } = limitsOf(d), out = [], names = new Set();
  list.slice(0, 4).forEach((x, i) => {
    const wrong = (why) => no(`below ${i + 1} ${why}`); if (!x || typeof x !== "object") return wrong("is not whole");
    const isPerson = x.like === "person", name = typeof x.name === "string" ? x.name.trim() : "";
    if (!SORTS.includes(x.sort) || !LIKE.includes(x.like) || !TEMPERS.includes(x.temper) || !STRENGTHS.includes(x.strength)) return wrong("needs a sort, like, temper and strength out of those given");
    if (!/^\p{L}[\p{L}\p{M}\d' ,-]{2,59}$/u.test(name) || names.has(name.toLowerCase())) return wrong("needs a name of its own of 3 to 60 letters");
    for (const k of ["doing", "wants", "why", "sign", ...(isPerson ? ["wears"] : [])]) if (!isLine(x[k])) return wrong(`needs ${k}, in one short line`);
    if (x.sort === "creature" && !hasCreatures) return wrong("is a creature out of a tale, and nothing such is real here: people or an ordinary animal in its place");
    if (UNREAL.includes(x.like) && x.sort !== "creature") return wrong(`is like a ${x.like}, which is no ordinary animal: call it a creature, if there may be any, or choose another`);
    if (x.sort === "people" && !isPerson) return wrong("are people, so they are like a person");
    if (x.sort === "beast" && isPerson) return wrong("is a beast, so it is not like a person");
    names.add(name.toLowerCase()); const line = (k) => x[k].trim().replace(/[.\s]+$/, "");
    out.push({ sort: x.sort, like: x.like, size: Object.hasOwn(SIZES, x.size) ? x.size : "medium", colour: dyed(isPerson ? x.wears : "", HEX.test(x.colour) ? x.colour : "#6e665c"), cut: CUTS.includes(x.cut) ? x.cut : "coat", temper: violence <= 0 ? "friendly" : x.temper, strength: x.strength, name, wears: isPerson ? line("wears") : "", doing: line("doing"), wants: line("wants"), why: line("why"), sign: line("sign") });
  });
  return out.length ? out : undefined;
}

/** All that may live under the land the player is in: { own, others }, the world's own and those of its kit. */
export function dwellersOf(g) {
  const limits = limitsOf(g.made?.draft), code = g.say.code, fits = (s) => limits.hasCreatures || s.sort !== "creature", told = ({ en, es, ...s }) => ({ ...s, ...({ en, es }[code] ?? en) });
  const kit = [...(DATA.kits[g.landKit] ?? []), ...DATA.anywhere].filter(fits).map(told), own = (g.below ?? []).filter(fits);
  return { own, others: own.length ? kit.filter((s) => s.sort === "beast") : kit, limits };
}

// --- Who is there ---

export function newDens(S) { S.dens ??= {}; S.dwell ??= []; S.dwelt ??= 0; }
/** Somebody of a dungeon of this place. Whoever left with the player and was parted from elsewhere is only a stranger there. */
export const livesBelow = (g, p) => Boolean(p?.isDweller) && Boolean(g.S.dens?.[p.den]?.who.includes(p.name));
const dweller = (g, name) => { const p = g.person(name); return livesBelow(g, p) ? p : null; };
const isGone = (S, name) => !S.people[name] || S.people[name].hurt >= 4 || isAlong(S, name) || (S.people[name].post?.until ?? 0) <= S.min;

/** Which sort has settled there, the nth time anybody does; or null for nobody. It is the same for everybody who plays in this world. */
function sortFor(g, b, n) {
  const rng = random(b.seed, "den", b.id, n), { own, others, limits } = dwellersOf(g); if (rng() < EMPTY || !(own.length + others.length)) return null;
  const list = own.length && (!others.length || rng() < OWN) ? own : others;
  // Where wonders are rare, so are those who live below; where everybody has seen one, they are not.
  const weight = (s) => (s.sort === "creature" && list !== own ? 0.3 + limits.magic * 0.12 : 1) * WELCOME[s.temper](limits.violence), sum = list.reduce((t, s) => t + weight(s), 0);
  let at = rng() * sum; return list.find((s) => (at -= weight(s)) < 0) ?? list.at(-1);
}

/** Which sort lives there now, or would if the player went in: what people above can hear of it. */
export function wouldLive(g, b) { const den = g.S.dens?.[b.id]; if (!den) return usersOf(g, b) ? null : sortFor(g, b, 0); if (!den.who.some((x) => !isGone(g.S, x))) return null; const { own, others } = dwellersOf(g); return [...own, ...others].find((s) => s.name === den.sort) ?? null; }

const ageOf = (sort, rng) => { const any = rng.pick(["young", "young", "middle", "old"]); return YOUNG.test(sort.name) ? "young" : OLD.test(sort.name) || sort.sort === "creature" ? "old" : any; };
/** Somebody, or something, of that sort: as the game keeps a person met on the way. */
function madeUp(g, sort, b, i, rng, isHead) {
  const { S, folk } = g, { violence } = dwellersOf(g).limits, isHostile = rng() < harmBy(sort.temper, violence), no = NUMBERS + (S.dwelt += 1);
  const strength = strengthIn(isHead && violence >= 5 ? STRENGTHS[Math.min(2, STRENGTHS.indexOf(sort.strength) + 1)] : sort.strength, violence), taken = (x) => Boolean(S.people[x]) || x.toLowerCase() === S.self.name.toLowerCase();
  const all = { isRoad: true, isDweller: true, isHostile, isHead, den: b.id, no, mettle: strength, sort: sort.sort, doing: sort.doing, asks: sort.wants, why: sort.why, manner: sort.doing, wants: sort.wants, gait: "", looks: sort.sort === "creature" ? sort.name : null };
  if (sort.like !== "person") {
    const k = SIZES[sort.size] ?? 1, s = SHAPES[sort.like], shape = { ...s, long: s.long * k, high: s.high * (s.isWisp || s.isDrone ? 1 : k), thick: s.thick * k, colour: sort.colour }, called = g.say.form("the", sort.name), name = [called, ...rng.shuffle(s.ears ? MARKED.ears : MARKED.none).map((n) => g.say(`den.marked-${n}`, { who: called }))].find((x) => !taken(x));
    return name ? { ...all, name, beast: shape, kind: sort.name, role: sort.name, sex: "man", age: "middle", wears: [], isCreature: sort.sort === "creature" } : null;
  }
  if (!folk) return null;
  const sex = rng.pick(["man", "woman"]), last = rng.shuffle(folk.surnames), name = rng.shuffle(folk[sex === "woman" ? "women" : "men"]).flatMap((a) => last.slice(0, 6).map((z) => `${a} ${z}`)).find((x) => !taken(x)), arms = g.holding.rules?.arms?.things ?? [];
  if (!name) return null;
  const p = { ...all, name, sex, age: ageOf(sort, rng), role: sort.name, arms: isHostile && strength !== "weak" && sort.sort === "people" && arms.length ? rng.pick(arms) : null, wears: [sort.wears], coat: sort.colour, hat: null, drawn: { wears: [sort.cut === "coat" ? "coat" : sort.cut], ...(sort.sort === "creature" ? { skin: sort.skin ?? "#aab4ae", isStrange: true } : {}) } };
  return sort.sort === "people" ? travellingPerson(g, p, "below", b.id, no) : p;
}

/** Puts a group into the rooms: most of them together, far in, and the others about. Never in the way in, nor in a passage. */
function settle(g, b, n) {
  const { S, ground } = g, sort = usersOf(g, b) ? null : sortFor(g, b, n), rng = random(b.seed, "dwellers", b.id, n), rooms = ground.rooms(b).filter((r) => !r.isWay && !r.isLit), deep = [...rooms].sort((x, y) => y.level * 100 + y.deep - x.level * 100 - x.deep), { violence } = dwellersOf(g).limits, who = [];
  if (sort && rooms.length) {
    const levels = new Set(rooms.map((r) => r.floor)).size, [least, most] = GROUPS[sort.sort], many = sort.strength === "dangerous" && sort.sort !== "people" ? 1 : rng.whole(least, most) + (sort.temper === "fierce" && violence >= 7 ? 1 : 0) + (levels > 1 ? 1 : 0), seat = deep[rng.whole(0, Math.min(2, deep.length - 1))];
    for (let i = 0; i < many; i++) {
      const p = madeUp(g, sort, b, i, rng, !i && many > 1), room = i < 2 ? seat : rng.pick(rooms); if (!p) continue;
      S.people[p.name] = { home: null, work: null, hurt: 0, healsAt: 0, post: { node: { room: room.id }, until: FOREVER }, owns: null, no: p.no, roams: true }; S.masks[p.name] = { nature: "plain", heart: null }; S.dwell = [...S.dwell, { ...p, seat: room.id }]; who.push(p.name);
    }
  }
  S.dens[b.id] = { n, who, last: S.min, room: null, visit: 0, sort: who.length ? sort.name : null };
  return who.length ? sort : null;
}

/** Leaves out of mind those with whom nothing passed. Anybody the player has met stays known, dead or alive. */
function forget(g, names, isOver = false) {
  const { S } = g, out = new Set(names.filter((x) => !S.met.includes(x) && !S.known.people.includes(x) && S.coming?.who !== x && S.foe?.who !== x && S.people[x] && !S.people[x].hurt && !isAlong(S, x)));
  // The dead of a group that is no more are let go as well, unless somebody speaks of them.
  if (isOver) for (const x of names) if (S.people[x]?.hurt >= 4 && !S.known.people.includes(x) && !S.loot[x] && !S.events.some((e) => e.about === x || e.who === x)) { out.add(x); S.met = S.met.filter((y) => y !== x); S.dealings = S.dealings.filter((d) => d.who !== x); }
  if (!out.size) return; for (const x of out) { delete S.people[x]; delete S.masks[x]; } S.dwell = S.dwell.filter((p) => !out.has(p.name));
}

/**
 * The player has come into a room under the ground. The first time, somebody may live there already; and after some weeks of
 * nobody, others may have come. What they notice at the way in is a fair hint of it.
 */
export function enter(g) {
  const { S, ground } = g, r = delvedIn(g); if (!r || !S.isPlaying) return; newDens(S);
  const b = ground.building(r.id), den = S.dens[b.id], wait = random(b.seed, "quiet", b.id, den?.n ?? 0).between(...STAYS) * DAY;
  // Dungeons where nothing passed are forgotten after a while, and are the same again.
  for (const [id, d] of Object.entries(S.dens)) if (id !== b.id && S.min - d.last > FORGOTTEN && d.n === 0 && d.who.length && !d.who.some((x) => S.met.includes(x) || S.known.people.includes(x) || S.people[x]?.hurt)) { forget(g, d.who); delete S.dens[id]; }
  const isNew = !den || (den.who.every((x) => isGone(S, x)) && S.min - den.last >= wait);
  if (isNew) {
    if (den) forget(g, den.who, true);
    const users = usersOf(g, b), sort = settle(g, b, den ? den.n + 1 : 0), { isBelieved, isReal } = dwellersOf(g).limits, nth = 1 + (S.turn % 3);
    g.asides.push(sort ? g.say(`den.sign-${nth}`, { sign: sort.sign }) + (isBelieved && !isReal && sort.temper !== "friendly" ? ` ${g.say("den.rumour")}` : "") : g.say(users ? "den.used" : `den.quiet-${nth}`));
    if (den && sort) furnish(g, b);
  } else for (const x of den.who) { const one = S.people[x]; if (one && one.hurt && one.hurt < 4 && one.healsAt <= S.min) { one.hurt = 0; one.disarmed = false; } }
  const now = S.dens[b.id]; if (now.room !== r.id) { now.room = r.id; now.visit++; } now.last = S.min;
}
/** Whoever moves in brings something of their own, and leaves it lying. */
function furnish(g, b) { const { S } = g, rng = random(b.seed, "brought", b.id, S.dens[b.id].n), room = S.people[S.dens[b.id].who[0]]?.post.node.room; if (room) (S.loose[room] ??= g.lyingAt({ room }, room)).push(rng.pick(g.life.loose.indoors)); }

/** What those in the room do about the player: one of them speaks or turns on them, once each time the player comes in. */
export function tendDen(g) {
  const { S } = g; if (S.coming?.isDen && !presentAt(g, S.node).includes(S.coming.who)) S.coming = null;
  if (!delvedIn(g) || !S.isPlaying) return; const den = S.dens?.[g.ground.building(S.node.room).id]; if (!den) return;
  const here = presentAt(g, S.node).filter((x) => dweller(g, x) && !isAlong(S, x));
  for (const x of here) if (S.people[x].hurt >= 3) S.people[x].isCowed = true;
  if (S.foe || S.coming) return;
  const up = here.filter((x) => S.people[x].hurt < 3), hostile = up.find((x) => isHostile(g, x) && S.people[x].faced !== den.visit), shy = !up.some((x) => S.people[x].isMet) && up.find((x) => !g.person(x).beast), who = hostile ?? shy; if (!who) return;
  const p = g.person(who); S.people[who].faced = den.visit; for (const x of up) S.people[x].isMet = true;
  S.coming = { stage: 1, who, faction: null, ask: { kind: !hostile ? "road" : p.beast ? "beast" : "holdup", text: p.asks }, isQuiet: false, from: null, isDen: true };
}
/** A great noise brings those who live there to the room the player is in: at most two of them. Whether anybody comes. */
export function rouse(g) {
  const { S } = g, r = delvedIn(g), den = r && S.dens?.[g.ground.building(r.id).id]; if (!den) return false;
  const here = presentAt(g, S.node), up = den.who.filter((x) => !isGone(S, x) && S.people[x].hurt < 3 && !here.includes(x)).slice(0, 2);
  for (const x of up) { S.people[x].post = { node: { room: r.id }, until: FOREVER }; S.people[x].faced = null; }
  return up.length > 0;
}
/** Whoever has been beaten, paid or talked round does not begin again. */
export const isHostile = (g, name) => { const p = dweller(g, name); return Boolean(p && (p.isHostile || g.S.loot[name])) && !g.S.people[name].isCowed; };
/** They have shown what they mean to do, and now do it. */
export function facedBelow(g, { who, ask }) { if (ask.kind !== "road") { squareUp(g, who); if (g.S.foe) g.S.foe.isDen = true; } }

/** What the game master is told of one of them, besides what is told of anybody. */
export function dwellerLines(g, p) {
  const { S } = g, b = g.ground.building(p.den), others = (S.dens?.[p.den]?.who ?? []).filter((x) => x !== p.name && !isGone(S, x) && S.people[x].hurt < 3).length, how = isHostile(g, p.name) ? "They do not want the player down here, and are ready to fight over it" : p.isHostile ? "They have had enough of fighting the player, and keep their distance" : "They mean no harm and will not use force, unless they are attacked";
  return `lives down here in the ${b.kind}: ${p.why}. ${others ? `${others} more of their sort ${others > 1 ? "are" : "is"} somewhere about down here. ` : ""}What they want of the player: they are somebody who ${p.asks}. ${how}`;
}

// --- Going down ---

/**
 * The player lies senseless under the ground, or got out of a fight there with a last blow: `room` is where it was. Nobody dies of it: they come to outside the entrance. People take some of their money.
 * In a harsh world it may cost everything they had on them, by the same chance as a companion has of not getting up again. All of
 * it can be got back: the things lie where they fell, and the money is with whoever took it.
 */
export function fallBelow(g, foe, room, talk) {
  const { S, ground } = g, b = ground.building(room), who = foe && S.people[foe.who] ? foe.who : null, isPerson = who && !g.person(who).beast, isAll = Boolean(who) && random(S.seed, "stripped", S.turn)() < mortal(g), place = g.named(ground.nameOf(b));
  if (S.foe) standDown(g);
  const sum = !who || dwellersOf(g).limits.violence <= 0 || (!isPerson && !isAll) ? 0 : isAll ? S.coins : Math.ceil(S.coins * HALF), things = isAll ? S.carried.splice(0) : [];
  if (sum) { S.coins -= sum; S.purses[who] = (S.purses[who] ?? 0) + sum; (S.loot[who] ??= { coins: 0, things: [] }).coins += sum; S.dealings.push({ who, min: S.min, text: `they took ${pence(g, sum)} off the player, who lay there senseless` }); }
  // It is not over between them: whoever has the player's money will have to be asked for it.
  if (who) S.people[who].isCowed = false;
  if (things.length) { (S.loose[room] ??= []).push(...things); if (S.thing && things.includes(g.thingName)) S.thing.holder = null; S.held = null; }
  S.wounds = 2; g.arrive({ at: ground.settle(ground.door(b)) }, isAll ? 600 : 180);
  const told = g.say(isAll ? "den.stripped" : sum ? "den.robbed" : "den.dragged", { place, sum: sum ? pence(g, sum) : "" });
  g.note("done", told); g.asides.push(`${told}.`); if (isAll) talk(g.say("den.talk", { you: g.called, place }), b);
}

/** What is wrong with the list of dwellers, or with what a world says of its own. */
export function dwellerFaults(below, d) {
  const out = []; if (below !== undefined) belowFrom(below, d ?? { dials: { magic: 10, weirdness: 10, violence: 10 } }, (w) => out.push(w));
  for (const s of [...DATA.anywhere, ...Object.values(DATA.kits).flat()]) for (const code of ["en", "es"]) belowFrom([{ ...s, ...s[code] }], { dials: { magic: 10, weirdness: 10, violence: 10 } }, (w) => out.push(`${s.en.name}, ${code}: ${w}`));
  return out;
}

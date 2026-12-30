// What people are to each other: families, friends, those who cannot stand each other, and love, returned or not. What one person feels for
// another is a number from 0, hate, to 16, love. It goes one way, and is only kept where it is not 8, which is nothing in particular. Family is
// kept apart from it: somebody can be your daughter and still dislike you.
//
// It is settled when a story begins, by its seed or by its own data, and moves slowly with what happens. People act on it: they shield
// somebody, hold a thing against the player, linger outside a door. The page is never sent it. The player finds out by watching and asking.
import { random } from "../../walkable-tests/world/src/geometry.js";
import { hurtSomebody, record } from "./factions.mjs";
import { mettleOf } from "./fight.mjs";
import { far } from "./ground.mjs";
import { isNamedIn } from "./words.mjs";
import { DAY, firstName, hourOf, knowsOf, presentAt, send, whereIs } from "./people.mjs";
import { feelFor } from "./regard.mjs";
import { sawDeath } from "./unseen.mjs";

export const NOTHING = 8, HATE = 0, LOVE = 16;
/** From where on somebody would stand up for another, is in love if they are no kin, and cannot stand them. */
const DEAR = 12, IN_LOVE = 14, SOUR = 4;
const BLOOD = ["parent", "sibling", "cousin"];
const hasSamePeople = (people, a, b) => people.find((p) => p.name === a)?.people === people.find((p) => p.name === b)?.people;
const AGES = { young: 0, middle: 1, old: 2 }, WHYS = 6, HOUR = 60;
/** Whoever has taken vows or lives alone has no family here, though they may feel like anybody else. */
const ALONE = /\b(Sister|Brother|Father|Mother|Reverend|hermit|nun|monk|friar|ermitan[oa]|monj[ea]|fraile)\b/i;
/** Somebody whose own words speak of a family has one already, that nobody here need belong to. */
const FAMILY = /\b(wife|husband|daughters?|sons?|sisters?|brothers?|mother|father|parents|widow(er)?|child(ren)?|family|married|cousins?|uncle|aunt|espos[oa]|marido|hij[oa]s?|herman[oa]s?|madre|padres?|mama|papa|viud[oa]|familia|prim[oa]s?|ti[oa]s?|casad[oa]|abuel[oa]s?)\b/i;
const plain = (t) => t.normalize("NFD").replace(/\p{M}/gu, ""), surname = (n) => n.split(" ").at(-1);
const hasFamily = (p) => FAMILY.test(plain(`${p.manner ?? ""} ${p.wants ?? ""} ${p.role ?? ""}`)), isAlone = (p) => ALONE.test(plain(`${p.name} ${p.role}`));

const fresh = () => ({ feel: {}, kin: [], why: {}, words: [], turned: [], moved: [], upTo: 0 });
/** Sets one feeling. Nothing in particular is not kept. */
function put(B, a, b, n) { const v = Math.max(HATE, Math.min(LOVE, Math.round(n))); if (v === NOTHING) { delete B.feel[a]?.[b]; if (B.feel[a] && !Object.keys(B.feel[a]).length) delete B.feel[a]; } else (B.feel[a] ??= {})[b] = v; }

/**
 * Who is what to whom in one town. `spare` are those who get no family, since the player knows them already. A world may say it itself:
 * `own` is { kin: [{ a, b, kind }], feel: [[who, whom, number, reason]] }, where a is the parent.
 */
export function newBonds(people, factions, seed, { spare = [], own = null } = {}) {
  const B = fresh(), isHere = (n) => people.some((p) => p.name === n);
  if (own) {
    for (const k of own.kin ?? []) if (isHere(k.a) && isHere(k.b) && (!BLOOD.includes(k.kind) || hasSamePeople(people, k.a, k.b))) B.kin.push({ a: k.a, b: k.b, kind: k.kind });
    for (const [a, b, n, why] of own.feel ?? []) if (isHere(a) && isHere(b) && a !== b) { put(B, a, b, n); if (why) B.why[`${a}>${b}`] = why; }
    return B;
  }
  const rng = random(seed, "bonds"), side = (p) => factions.find((f) => f.members.includes(p.name)), some = (share) => Math.max(1, Math.round(people.length * share)), gap = (p, q) => AGES[p.age] - AGES[q.age];
  const kinOf = (p) => B.kin.filter((k) => k.a === p.name || k.b === p.name), isTied = (p, q) => B.kin.some((k) => [k.a, k.b].includes(p.name) && [k.a, k.b].includes(q.name)) || B.feel[p.name]?.[q.name] !== undefined || B.feel[q.name]?.[p.name] !== undefined;
  /** Everybody of one blood or marriage, however far round. */
  const clan = (p) => { const out = new Set([p.name]); for (const n of out) for (const k of B.kin) if (k.a === n || k.b === n) { out.add(k.a); out.add(k.b); } return out; };
  const isFree = (p) => !spare.includes(p.name) && !hasFamily(p) && !isAlone(p), isMatch = (p, q) => Math.abs(gap(p, q)) < 2 && (p.sex !== q.sex || rng() < 0.12);
  // Now and then a family has fallen out.
  const close = (least, most) => (rng() < 0.15 ? rng.whole(2, 6) : rng.whole(least, most));
  const kin = (a, b, kind, least, most) => { B.kin.push({ a: a.name, b: b.name, kind }); put(B, a.name, b.name, close(least, most)); put(B, b.name, a.name, close(least - 1, most)); };
  const pairs = (count, test, make) => { let n = 0; const all = rng.shuffle(people.flatMap((p) => people.filter((q) => q !== p).map((q) => [p, q]))).sort(([a, b], [c, d]) => Number(surname(c.name) === surname(d.name)) - Number(surname(a.name) === surname(b.name))); for (const [p, q] of all) { if (n >= count) return; if (isTied(p, q) || !test(p, q)) continue; make(p, q); n++; } };
  const isPair = (p, q) => isFree(p) && isFree(q) && !clan(p).has(q.name), isBlood = (p, q) => p.people === q.people && isPair(p, q);
  pairs(some(0.12), (p, q) => isBlood(p, q) && gap(p, q) > 0 && !B.kin.some((k) => k.kind === "parent" && (k.b === q.name || k.a === p.name)), (p, q) => kin(p, q, "parent", 13, 16));
  pairs(some(0.08), (p, q) => isPair(p, q) && gap(p, q) === 0 && isMatch(p, q), (p, q) => kin(p, q, rng() < 0.7 ? "spouse" : "betrothed", 12, 16));
  const hasKin = (p) => kinOf(p).length > 0;
  pairs(some(0.08), (p, q) => isBlood(p, q) && gap(p, q) === 0 && !hasKin(p) && !hasKin(q), (p, q) => kin(p, q, "sibling", 11, 15));
  pairs(some(0.08), (p, q) => isBlood(p, q) && !hasKin(p) && !hasKin(q), (p, q) => kin(p, q, "cousin", 9, 13));
  // Love runs in a chain, each looking at somebody who looks elsewhere; and sometimes two love each other across a quarrel.
  const mayLove = (p, q) => p !== q && !isTied(p, q) && !clan(p).has(q.name) && !isAlone(p) && isMatch(p, q);
  let at = rng.pick(people); const chain = [at];
  while (at && chain.length < 4) { const next = rng.shuffle(people).find((q) => !chain.includes(q) && mayLove(at, q)); if (!next) break; put(B, at.name, next.name, rng.whole(IN_LOVE, LOVE)); chain.push(next); at = next; }
  const [lovers] = rng.shuffle(people.flatMap((p) => people.filter((q) => side(p)?.enemy && side(p).enemy === side(q)?.name && mayLove(p, q)).map((q) => [p, q])));
  if (lovers) { const [p, q] = lovers; put(B, p.name, q.name, rng.whole(IN_LOVE, LOVE)); put(B, q.name, p.name, rng.whole(IN_LOVE, LOVE)); }
  pairs(some(0.35), (p, q) => side(p)?.enemy !== side(q)?.name || !side(p) || rng() < 0.2, (p, q) => { put(B, p.name, q.name, rng.whole(11, 13)); put(B, q.name, p.name, rng.whole(10, 13)); });
  pairs(some(0.35), (p, q) => side(p) !== side(q) || !side(p) || rng() < 0.2, (p, q) => { put(B, p.name, q.name, rng.whole(1, SOUR)); put(B, q.name, p.name, rng.whole(2, 9)); B.why[`${p.name}>${q.name}`] = B.why[`${q.name}>${p.name}`] = rng.whole(1, WHYS); });
  return B;
}

/** Two who are married live in one house: the one of them who has a house at their work, or else the first. */
export function moveIn(S, kin) { for (const { a, b } of kin.filter((k) => k.kind === "spouse")) { const [x, y] = [S.people[a], S.people[b]]; if (y.home === y.work && x.home !== x.work) x.home = y.home; else y.home = x.home; } }
const merge = (B, more) => { Object.assign(B.feel, more.feel); B.kin.push(...more.kin); Object.assign(B.why, more.why); return B; };

/** A story as it begins. */
export function beginBonds(g) { const { S, first } = g; S.bonds = newBonds(first.people, first.factions, S.seed, { own: first.bonds }); moveIn(S, S.bonds.kin); }
/** An older story, whose people the player knows already. `met` are those: they get no family that they never spoke of, and nobody moves house. */
export function renewBonds(g, S, met) {
  if (S.bonds) return;
  S.bonds = merge(fresh(), newBonds(g.first.people, g.first.factions, S.seed, { own: g.first.bonds, spare: met })); S.bonds.upTo = S.events.length;
  for (const c of S.casts) merge(S.bonds, newBonds(c.people, c.factions, `${S.seed}/${c.id}`, { spare: met }));
}
/** A town that the player comes near for the first time. */
export function settleBonds(g, id, people, factions) { const { S } = g, B = newBonds(people, factions, `${S.seed}/${id}`); merge(S.bonds ??= fresh(), B); moveIn(S, B.kin); }
/** Those of a town that is forgotten. */
export function forgetBonds(S, names) { const B = S.bonds; if (!B) return; for (const n of names) delete B.feel[n]; B.kin = B.kin.filter((k) => !names.includes(k.a)); for (const k of Object.keys(B.why)) if (names.includes(k.split(">")[0])) delete B.why[k]; }
/** Once somebody has been written, their own words may speak of a family. Then nobody here is it, unless the player has heard otherwise. */
export function rewriteBonds(S, people) { const out = people.filter(hasFamily).map((p) => p.name), B = S.bonds; if (!B || !out.length) return;
  const lost = B.kin.filter((k) => (out.includes(k.a) || out.includes(k.b)) && !(S.known.bonds ?? []).some((x) => x.of.includes(k.a) && x.of.includes(k.b))); B.kin = B.kin.filter((k) => !lost.includes(k));
  // What they felt as family is friendship now, and no more than that.
  for (const { a, b } of lost) for (const [x, y] of [[a, b], [b, a]]) if (B.feel[x]?.[y] >= IN_LOVE) B.feel[x][y] = IN_LOVE - 1;
}

// --- Asking about it ---

export const feelingOf = (g, a, b) => g.S.bonds?.feel[a]?.[b] ?? NOTHING;
export const kinTo = (g, a, b) => g.S.bonds?.kin.find((k) => (k.a === a && k.b === b) || (k.a === b && k.b === a)) ?? null;
export const isDearTo = (g, name, other) => name !== other && feelingOf(g, name, other) >= DEAR;
const isInLove = (g, a, b) => feelingOf(g, a, b) >= IN_LOVE && !kinTo(g, a, b);
const lovesOf = (g, a) => Object.keys(g.S.bonds?.feel[a] ?? {}).filter((b) => isInLove(g, a, b));
/** Whom somebody would not give away: whoever did a thing, if they are dear to them. */
export const shields = (g, name, doer) => doer !== "you" && isDearTo(g, name, doer);
const WORDS = { spouse: ["husband", "wife"], betrothed: ["betrothed", "betrothed"], sibling: ["brother", "sister"], cousin: ["cousin", "cousin"], child: ["son", "daughter"], parent: ["father", "mother"] };
/** What `other` is to somebody, after "their", for the game master: a daughter, a friend. Null if nothing. */
function isTheir(g, name, other) { const k = kinTo(g, name, other), n = feelingOf(g, name, other); return k ? WORDS[k.kind === "parent" && k.a === name ? "child" : k.kind][g.person(other)?.sex === "woman" ? 1 : 0] : n >= DEAR && n < IN_LOVE ? "good friend" : null; }
const HOW = [[0, "hate them"], [3, "cannot stand them"], [6, "do not like them"], [7, "are a little cool towards them"], [8, "have no strong feelings about them"], [11, "are fond of them"], [13, "care a good deal for them"], [15, "love them dearly"], [16, "love them above anybody"]];
const how = (n) => HOW.find(([most]) => n <= most)[1];

/** The same in the story's language, as anybody might say it and the journal keeps it: { key, text, of }. */
function saying(g, name, to) {
  const { say } = g, k = kinTo(g, name, to), sex = (n) => g.person(n).sex, tie = (key, text) => ({ key, text, of: [name, to] });
  if (k) return { ...tie(`${k.a}=${k.b}`, say(["parent", "sibling", "cousin"].includes(k.kind) ? `bond.${k.kind}.${sex(k.b)}` : `bond.${k.kind}`, { who: k.a, other: k.b })), of: [k.a, k.b] };
  if (feelingOf(g, name, to) >= IN_LOVE) return tie(`${name}>${to}:love`, say("bond.love", { who: name, other: to }));
  return feelingOf(g, name, to) > NOTHING ? tie(`${name}>${to}:friend`, say("bond.friend", { who: name, other: to })) : tie(`${name}>${to}:sour`, say("bond.sour", { who: name, other: to, why: whyOf(g, name, to) }));
}
/** What somebody has against another: a reason of the world's own, one of a few old ones, or whatever has happened since. */
function whyOf(g, name, to) { const why = g.S.bonds.why[`${name}>${to}`]; return typeof why === "string" ? why : g.say(`bond.why-${why ?? 0}`); }

/** What somebody is to others, as the game master is told it. What nobody is to know goes among the secrets. */
export function bondLines(g, s, id, name) {
  const { S } = g, B = S.bonds; if (!B) return [];
  const here = s.people.map((x) => s.ids[x].name), others = [...new Set([...Object.keys(B.feel[name] ?? {}), ...B.kin.flatMap((k) => (k.a === name ? [k.b] : k.b === name ? [k.a] : []))])].filter((n) => S.people[n] && g.person(n)), out = [];
  const rank = (n) => (here.includes(n) ? 0 : S.known.people.includes(n) ? 1 : 2) * 10 - Math.abs(feelingOf(g, name, n) - NOTHING);
  const isHeard = (key) => S.known.bonds.some((x) => x.key === key), tell = (x) => (isHeard(x.key) ? "" : ` (tell ${s.put("r", { cls: "bond", by: name, ...x })} if it comes up)`);
  for (const to of others.sort((a, b) => rank(a) - rank(b))) {
    const n = feelingOf(g, name, to), kin = kinTo(g, name, to), one = S.people[to], word = isTheir(g, name, to), heard = S.events.some((e) => [e.who, e.about].includes(to) && S.min - e.min < 5 * DAY && knowsOf(g, name, e));
    if (isInLove(g, name, to)) {
      if (one.hurt === 4) continue;
      const isBack = isInLove(g, to, name), isSeen = S.events.some((e) => e.kind === "courting" && e.heard !== null && [e.who, e.about].includes(name) && [e.who, e.about].includes(to)), { charm } = s.rolls;
      s.keeps.push(`${id} loves ${to}${isBack ? ", who loves them too; nobody is to know, least of all their own families and sides" : ", who has not noticed, or looks elsewhere"}. It shows a little when ${to} is spoken of or near, and ${(charm.normal && (feelFor(g, name) > 0 || isSeen)) || charm.hard ? `they may own to it if it is drawn out of them gently, and nobody else hears (then tell ${s.put("r", { cls: "bond", by: name, ...saying(g, name, to) })})` : "they would deny it"}`);
      continue;
    }
    if (out.length >= 4 || !(kin || n >= 11 || n <= SOUR)) continue;
    if (one.hurt === 4) { if (n >= DEAR && knowsDead(g, name, to)) out.push(`mourns ${to}, ${word ? `their ${word}` : "who was dear to them"}, who is dead`); continue; }
    const say = tell(saying(g, name, to)), ill = n >= DEAR && one.hurt && heard ? `, and is worried about them: they are ${one.hurt >= 3 ? "lying senseless" : "hurt"}` : "";
    out.push(kin ? `${to} is their ${word}; they ${how(n)}${surname(to) !== surname(name) && kin.kind !== "betrothed" ? " (they go by another surname, which is only spoken of if the player asks)" : ""}${ill}${say}` : n >= 11 ? `is a good friend of ${to}${ill}${say}` : `cannot stand ${to} (${whyOf(g, name, to)}), and is glad to pass on anything true against them${say}`);
  }
  for (const t of B.turned.filter((x) => x.who === name).slice(-2)) out.push(t.isGlad ? `is quietly glad that the player ${did(t)}` : t.weight < 0 ? `is grateful that the player ${did(t)}, ${relation(g, name, t.about)}` : `HOLDS IT AGAINST THE PLAYER that they ${did(t)}. ${t.about} is ${relation(g, name, t.about)}`);
  return out;
}
/** What the player did, with the name of whom it was done to. */
const did = ({ what, about }) => what.replace("{who}", about);
/** Whether word of somebody's death has reached another. */
export const knowsDead = (g, name, other) => sawDeath(g, name, other) || g.S.events.some((e) => e.about === other && (e.isDeath || isKilling(g, e)) && knowsOf(g, name, e));
/** An older story did not mark a death, but its words for one are always the same. */
const isKilling = (g, e) => e.who === "you" && e.kind === "deed" && Boolean(g.story.deeds?.killed) && e.text.includes(g.say.fill(g.story.deeds.killed, { you: "", who: e.about }).trim());
const relation = (g, name, to) => { const word = isTheir(g, name, to); return word ? `their ${word}` : "dear to them"; };

// --- What moves it ---

/** Moves one feeling, and writes down why. Friends do not turn into lovers by it. */
export function moveFeeling(g, a, b, by, what) {
  const B = g.S.bonds, was = feelingOf(g, a, b); if (!B || a === b || g.person(a)?.beast || g.person(b)?.beast) return 0;
  const n = Math.max(HATE, Math.min(was < IN_LOVE && !kinTo(g, a, b) ? IN_LOVE - 1 : LOVE, was + by)); if (n === was) return 0;
  put(B, a, b, n); B.moved = [...B.moved, { a, b, by: n - was, what, min: g.S.min }].slice(-80); return n - was;
}

/** How much worse the player can make somebody think of a person who is found out to have betrayed their side. */
const BETRAYED = 4;
/** The player's words have changed what one person thinks of another. Slowly: one step, unless it is a betrayal found out. */
export function swayFeeling(g, name, to, isBetter) {
  const { S } = g, isTraitor = !isBetter && S.known.hearts.includes(to) && g.factionOf(to) && g.factionOf(to) === g.factionOf(name);
  return moveFeeling(g, name, to, isBetter ? 1 : isTraitor ? -BETRAYED : -1, isTraitor ? "the player told them of a betrayal" : `the player spoke ${isBetter ? "for" : "against"} them`);
}

/** Something the player did to somebody, good or bad, which those who care for them will hear of. `what` is what they did, with {who} for the other; `weight` is 1 to 4, or less than nothing for a kindness. */
export function wordOf(g, about, weight, what, event = null) {
  const { S } = g, B = S.bonds; if (!B || !Object.values(B.feel).some((f) => f[about] !== undefined)) return;
  B.words = [...B.words.filter((w) => S.min - w.min < 10 * DAY), { about, weight, what, event, min: S.min, saw: presentAt(g, S.node).filter((n) => n !== about && S.people[n].hurt < 3), told: [] }];
}
/** What the victim or neighbours tell, where it was no talk of the town. */
const TOLD_IN = 2 * HOUR;
/** Whoever has heard by now what the player did to somebody dear to them, or whom they cannot stand, takes it to heart. */
export function hearWord(g) {
  const { S } = g, B = S.bonds; if (!B?.words.length) return;
  for (const w of B.words) for (const [name, feel] of Object.entries(B.feel)) {
    const n = feel[w.about], one = S.people[name]; if (n === undefined || w.told.includes(name) || !one || one.hurt >= 3 || one.isAway || one.awayUntil > S.min || !g.person(name)) continue;
    const isTold = w.event ? knowsOf(g, name, S.events[w.event - 1]) : S.min - w.min >= TOLD_IN && (S.people[w.about]?.hurt ?? 4) < 3;
    if (!w.saw.includes(name) && !isTold) continue;
    w.told.push(name);
    const isGlad = n <= SOUR && w.weight >= 2 && w.weight < 4; if (n < DEAR && !isGlad) continue;
    one.feel = Math.max(-3, Math.min(isGlad ? Math.max(1, one.feel ?? 0) : 3, (one.feel ?? 0) + (isGlad ? 1 : w.weight < 0 ? 1 : -Math.min(3, w.weight))));
    // A second blow in the same quarrel makes it graver, and is no second quarrel.
    const old = B.turned.find((x) => x.who === name && x.about === w.about && x.weight > 0 && w.weight > 0 && w.min - x.since < HOUR);
    if (old) { if (w.weight > old.weight) Object.assign(old, { weight: w.weight, what: w.what, isGlad, came: old.came && old.weight > 1 }); } else B.turned.push({ who: name, about: w.about, what: w.what, weight: w.weight, isGlad, since: w.min, min: S.min, came: isGlad || w.weight < 2 });
  }
}

/** How violent a world is. One that was not asked is in the middle. */
const violenceOf = (g) => (g.made?.draft ? g.made.draft.dials?.violence ?? 0 : 5);
const SOON = HOUR, COOLS = 5 * DAY, FIT = 2;
/** Somebody who has a thing to settle with the player over a person dear to them, and has not come about it yet: { who, ask }, or null. */
export function aggrieved(g, isAble) {
  const { S } = g, t = S.bonds?.turned.find((x) => !x.came && S.min - x.min >= SOON && S.min - x.min < COOLS && feelFor(g, x.who) <= -2 && isAble(x.who)); if (!t) return null;
  const isFight = t.weight >= 3 && violenceOf(g) >= 3 && mettleOf(g, t.who) > 0 && S.wounds < FIT;
  return { turned: t, who: t.who, ask: { kind: isFight ? "vengeance" : "grievance", about: t.about, text: `because the player ${did(t)}. ${t.about} is ${relation(g, t.who, t.about)}` } };
}

// --- What people do about it ---

/** In any two hours of the day: how likely somebody in love is to go where the other is, and somebody to have a wrong out with whoever did it. */
const LINGERS = 0.03, AVENGES = 0.05, WINDOW = 90;
/** Feelings follow what has happened, and people act on them. These are real events, so they can be seen, told of and found out. */
export function stir(g, slot, near, isFree) {
  const { S } = g, B = S.bonds, hour = hourOf(S.min); if (!B) return;
  B.upTo = Math.min(B.upTo, S.events.length);
  for (const e of S.events.slice(B.upTo)) {
    if (e.who === "you" || !e.about || e.about === e.who || !["step", "brawl", "search", "revenge"].includes(e.kind) || !S.people[e.about] || !S.people[e.who]) continue;
    moveFeeling(g, e.about, e.who, e.kind === "brawl" ? -2 : -1, e.text);
    if (e.loud) for (const n of Object.keys(B.feel)) if (n !== e.who && isDearTo(g, n, e.about) && near.has(n)) moveFeeling(g, n, e.who, -1, e.text);
  }
  B.upTo = S.events.length;
  if (hour >= 9 && hour <= 20) for (const x of [...near].filter(isFree)) for (const y of lovesOf(g, x)) linger(g, slot, x, y, isFree);
  if (hour >= 8 && hour <= 21) avenge(g, slot, near, isFree);
}

const doorOf = (g, n) => { const w = whereIs(g, n); return w && (w.at ?? g.ground.door(g.ground.building(w.room ?? w.yard))); };
/** Somebody in love cannot always keep away, and somebody else may notice. */
function linger(g, slot, x, y, isFree) {
  const { S, ground } = g, rng = random(S.seed, "linger", slot, x, y), one = S.people[y]; if (rng() > LINGERS || one.hurt > 2 || !one.work || !isFree(x)) return;
  const b = ground.building(one.work), at = ground.door(b), isBoth = isInLove(g, y, x) && isFree(y), saw = g.castOf(x).people.map((p) => p.name).filter((n) => { if ([x, y].includes(n) || S.people[n].hurt > 2) return false; const d = doorOf(g, n); return d && far(d, at) < WINDOW; });
  send(g, x, { at }, 40); if (isBoth) send(g, y, { at }, 40);
  record(g, { faction: g.factionOf(x), who: x, about: y, building: b.id, kind: "courting", secret: true, witness: saw.length ? rng.pick(saw) : null, text: g.say(isBoth ? "bond.together" : `bond.linger-${rng.whole(1, 3)}`, { who: x, other: y, place: g.named(b.kind) }), noise: g.say("bond.noise-low") });
  if (isBoth) { moveFeeling(g, x, y, 1, "they met"); moveFeeling(g, y, x, 1, "they met"); } else moveFeeling(g, y, x, rng() < 0.5 ? 1 : -1, "they came about the door");
}
/** Whoever hurts somebody may hear about it from those who care for them. */
function avenge(g, slot, near, isFree) {
  // One in a town at a time, and by what happened, not by its number: what goes on in one town changes nothing in another.
  const { S, ground } = g, done = new Set();
  for (const e of S.events.filter((v) => v.about && !v.avenged && !v.secret && ["step", "brawl"].includes(v.kind) && v.who !== "you" && S.min - v.min > 4 * HOUR && S.min - v.min < 3 * DAY && near.has(v.who))) {
    const town = g.castOf(e.who), rng = random(S.seed, "avenge", slot, e.min, e.who, e.about); if (done.has(town) || rng() > AVENGES || !isFree(e.who)) continue;
    const x = town.people.map((p) => p.name).find((n) => near.has(n) && n !== e.who && n !== e.about && isFree(n) && isDearTo(g, n, e.about) && !isDearTo(g, n, e.who) && knowsOf(g, n, e)); if (!x) continue;
    e.avenged = true;
    const b = ground.building(S.people[e.who].work), at = ground.door(b), isBlow = violenceOf(g) > 0 && rng() < violenceOf(g) * 0.06, loser = rng() < 0.5 ? x : e.who;
    send(g, x, { at }, HOUR); send(g, e.who, { at }, HOUR); if (isBlow) hurtSomebody(g, loser, 1);
    const words = { who: x, other: e.who, about: e.about, place: g.named(b.kind) };
    record(g, { faction: g.factionOf(x), who: x, about: e.who, building: b.id, kind: "revenge", loud: true, text: `${g.say("bond.revenge", words)}${isBlow ? g.say("bond.revenge-blow", { loser }) : ""}`, noise: g.say("bond.noise-loud") });
    done.add(town);
  }
}

/** Whether what was seen of somebody shows them up as false, or only as in love. */
export const isTender = (e) => e.kind === "courting";
/** The sentences of a telling, in small letters and without accents, each with the mark it ends in. */
const sentences = (g, telling) => g.reads.fold(telling).toLowerCase().match(/[^.!?;"“”«»]+[.!?;"“”«»]?/g) ?? [];
/** Whether somebody is spoken of by their first name, as a whole word. */
const isNamed = (g, text, name) => isNamedIn(text, g.reads.fold(firstName(name)).toLowerCase());
/** A tie is only written down if the telling really spoke of it: it names the other, and a love is told as one. */
export function namedTies(g, s, changes, telling) {
  if (!Array.isArray(changes)) return changes;
  const said = sentences(g, telling).join(" ");
  return changes.filter((c) => { const t = c?.do === "tell" && typeof c.id === "string" ? s.ids[c.id] : null; return t?.cls !== "bond" || (t.of.filter((n) => n !== t.by).every((n) => isNamed(g, said, n)) && (!t.key.endsWith(":love") || g.reads.HEART.test(said))); });
}
/** Those here who love somebody and have not owned to it, though the telling says so: [id]. A no or a question gives nothing away. */
export function loveTold(g, s, telling, isTold) {
  const parts = sentences(g, telling);
  return s.people.filter((id) => { const { name } = s.ids[id]; return lovesOf(g, name).some((to) => { const key = `${name}>${to}:love`; return !g.S.known.bonds.some((x) => x.key === key) && !Object.entries(s.ids).some(([i, t]) => t.key === key && isTold(i)) && parts.some((x) => !x.endsWith("?") && isNamed(g, x, to) && g.reads.LOVES.test(x) && !g.reads.LOVES_NOT.test(x)); }); });
}
/** What is wrong with what a world says of its people's ties, in words its writer can act on. */
export function bondFaults(bonds, people) {
  if (bonds === undefined) return [];
  if ([bonds?.kin, bonds?.feel].some((x) => x !== undefined && !Array.isArray(x))) return ["bonds.kin and bonds.feel must be lists"];
  const names = people.map((p) => p.name), out = [], isBoth = (a, b) => names.includes(a) && names.includes(b) && a !== b;
  for (const k of bonds?.kin ?? []) if (!isBoth(k?.a, k?.b) || !["parent", "spouse", "betrothed", "sibling", "cousin"].includes(k.kind)) out.push(`bonds.kin: ${JSON.stringify(k)} needs two people of this world, and to be parent, spouse, betrothed, sibling or cousin`);
  for (const k of bonds?.kin ?? []) if (BLOOD.includes(k?.kind) && !hasSamePeople(people, k.a, k.b)) out.push("blood relations need two of the same people");
  for (const x of bonds?.feel ?? []) if (!Array.isArray(x) || !isBoth(x[0], x[1]) || !Number.isInteger(x[2]) || x[2] < HATE || x[2] > LOVE) out.push(`bonds.feel: ${JSON.stringify(x)} needs two people of this world, and a whole number from ${HATE} to ${LOVE}`);
  return out;
}

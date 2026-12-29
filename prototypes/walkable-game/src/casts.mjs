// People belong to places. The first town and the land round it have the people and factions the world was written with; every
// other town gets its own when the player comes near, and keeps them. Everything else asks who is here, and not who there is.
import { random } from "../../walkable-tests/world/src/geometry.js";
import { far } from "./ground.mjs";
import { forgetBonds, rewriteBonds, settleBonds } from "./bonds.mjs";
import { nameKey, peopleName, peopleOf, townPeople, usedNames } from "./peoples.mjs";
import { newMasks } from "./masks.mjs";
import { isAlong } from "./party.mjs";
import { Routes } from "./routes.mjs";
import { beside, hexOf, unique } from "./wild.mjs";

export const HOME = "home";
/** How many hexes off a town is filled, how many people it has at most, and how far behind an unknown town is forgotten. */
const HATS = ["cap", "brim", "scarf", "hood", "top", "bowler", "feathers", "helmet"], NEAR = 2, MOST = 10, FORGOTTEN = 15_000;
/** How near a town somebody is in it, and how far from their own town its people may still be about. */
export const IN_TOWN = 420; const ABOUT = 3000;

/** A town with its people: `home` or a hex. `data` is { people, factions }, kept with the story. */
class Cast {
  constructor(g, id, { people, factions, about = null, trouble = null, isWritten = false }) {
    const { ground } = g, isHome = id === HOME, hex = isHome ? ground.hexes.find((h) => h.kind === "town") : ground.hex(id);
    Object.assign(this, { id, isHome, people, factions, about, trouble, isWritten, ground, centre: hex.hub ?? hex.centre, name: ground.kindOf(hex).name, buildings: isHome ? ground.buildings : hex.built.buildings });
    this.routes = isHome ? ground.routes : new Routes(ground, [...hex.paths, ...hex.built.tracks]);
    this.inn = this.ofKind(g.story.gather)[0] ?? null;
  }
  ofKind(kind) { return this.buildings.filter((b) => b.kind === kind); }
  /** Whether a spot is close enough that its people might be met there. */
  isNear(p) { return this.isHome ? this.ground.wild.outBy(p) < ABOUT : far(this.centre, p) < ABOUT; }
}

const NOBODY = [];
/** All the towns there are people for, the first one first. Worked out again only when there is another. */
export function castsOf(g) {
  const kept = g.S?.casts ?? [], met = g.S?.road?.people ?? NOBODY, tame = g.S?.tame ?? NOBODY, dwell = g.S?.dwell ?? NOBODY;
  if (g.casted?.list !== kept || g.casted.n !== kept.length || g.casted.met !== met || g.casted.tame !== tame || g.casted.dwell !== dwell) {
    // A copy of the state has the same towns, so what was made for them is used again.
    const old = new Map((g.casted?.all ?? []).map((c) => [c.id, c])), all = [old.get(HOME) ?? new Cast(g, HOME, g.first), ...kept.map((c) => { const o = old.get(c.id); return o && o.isWritten === Boolean(c.isWritten) && o.people.length === c.people.length && o.people.every((p, i) => p.name === c.people[i].name) ? o : new Cast(g, c.id, c); })];
    const own = new Map(all.flatMap((c) => [...c.people, ...c.factions].map((x) => [x.name, c])));
    // Whoever is met on the way belongs to no town, and nor do animals and guests: they are among everybody, and in none of the towns there are.
    const others = [...met, ...tame.filter((p) => !own.has(p.name) && !met.some((x) => x.name === p.name)), ...dwell.filter((p) => !tame.some((x) => x.name === p.name))];
    if (others.length) { const road = { id: "road", isHome: false, isRoad: true, people: others, factions: [], buildings: [], inn: null, routes: g.ground.routes, ofKind: () => [] }; for (const p of others) own.set(p.name, road); }
    g.casted = { list: kept, n: kept.length, met, tame, dwell, all, own, data: kept.length || others.length ? { ...g.first, people: [...all.flatMap((c) => c.people), ...others], factions: all.flatMap((c) => c.factions) } : g.first };
    g.casted.at = new Map(g.casted.data.people.map((p) => [p.name, p]));
  }
  return g.casted;
}

/** Those who could be about where a spot is: the people of the towns near it, and whoever is out on an errand. */
export function folkNear(g, p) {
  const { S } = g, near = castsOf(g).all.filter((c) => c.isNear(p));
  if (near.length === castsOf(g).all.length) return g.data.people;
  const stray = [...(S.road?.people ?? NOBODY), ...(S.tame ?? NOBODY), ...(S.dwell ?? NOBODY)], isBeside = (x) => isAlong(S, x.name);
  if (stray.length || S.along?.length) { const names = new Set(stray.map((x) => x.name)), now = stray.filter((x, i) => stray.findIndex((y) => y.name === x.name) === i && (S.people[x.name].post?.until > S.min || isBeside(x))); return [...g.data.people.filter((x) => !names.has(x.name) && (isBeside(x) || near.includes(g.castOf(x.name)) || S.sent?.who === x.name || S.coming?.who === x.name || (S.people[x.name].post?.until > S.min && !S.people[x.name].post.node.room))), ...now]; }
  return g.data.people.filter((x) => near.includes(g.castOf(x.name)) || S.sent?.who === x.name || S.coming?.who === x.name || (S.people[x.name].post?.until > S.min && !S.people[x.name].post.node.room));
}
/** The town a spot is in, if it is one with people. */
export const townAt = (g, p) => castsOf(g).all.find((c) => far(c.centre, p) < IN_TOWN) ?? null;

/** A number for everybody that nobody else will ever have, by where their town is. The first town's people have the first few. */
const FIRST = 1000, numbered = ([i, j], n) => { const z = (v) => (v < 0 ? -2 * v - 1 : 2 * v), [a, b] = [z(i), z(j)]; return FIRST + (((a + b) * (a + b + 1)) / 2 + b) * CROWD + n; }, CROWD = 40;

/** Plain folk for a town nobody has written: a name, a trade by the houses that are there, and a habit or two. No quarrels. */
export function plainFolk(g, id, isLocal = true) {
  const { folk } = g, { ground } = g, { seed } = g.S, rng = random(seed, "folk", id), { buildings } = ground.hex(id).built, kinds = [...new Set(buildings.map((b) => b.kind))].filter((k) => folk.trades[k]), { gather } = g.story;
  // There is always somebody where people gather, even in a town with more trades than people.
  const lanes = kinds.indexOf(gather) < MOST ? kinds : [...kinds.slice(0, MOST - 1), gather];
  const all = random(seed, "names").shuffle(["women", "men"].flatMap((sex) => folk[sex].flatMap((a) => folk.surnames.map((b) => ({ sex: sex === "women" ? "woman" : "man", name: `${a} ${b}` }))))), names = unique(all, ground.wild.cellOf(id), MOST), firsts = new Set(g.first.people.map((p) => p.name.split(" ")[0]));
  // Only against the first town: were it against whoever is about, or the player, who comes here would change who lives here.
  const free = names.filter((n) => !firsts.has(n.name.split(" ")[0]) && firsts.add(n.name.split(" ")[0]));
  // Where the first town has used up most first names, more are looked for, so that no trade here goes without.
  if (free.length < Math.min(MOST, lanes.length)) for (const n of random(seed, "more names", id).shuffle(all)) { if (free.length >= Math.min(MOST, lanes.length)) break; if (!firsts.has(n.name.split(" ")[0]) && firsts.add(n.name.split(" ")[0])) free.push(n); }
  const pick = (list, i) => list[(i + rng.whole(0, list.length - 1)) % list.length], colours = Object.keys(folk.colours);
  const people = lanes.slice(0, Math.min(MOST, free.length)).map((kind, i) => {
    const { role, wears, hat } = folk.trades[kind], colour = pick(colours, i);
    return { ...free[i], role, manner: pick(folk.manners, i), ground: "town", age: rng.pick(["young", "middle", "middle", "old"]), wears: wears.map((w) => w.replace("{colour}", colour)), coat: folk.colours[colour], hat, home: kind, work: kind, evenings_at_inn: kind !== "inn" && rng() < 0.6, wants: pick(folk.wants, i), gait: pick(folk.gaits, i) };
  });
  if (!g.peoples) return people;
  const used = g.first.people.map((p) => p.name);
  if (isLocal) used.push(...usedNames(g.S));
  return townPeople(people, g.peoples, seed, id, false, used);
}

/** The same for a first town and the land round it, in a world that nobody has written people for. */
export function plainFirst({ folk, life, peoples }, ground, seed, used = []) {
  const [mine] = life.player.name.split(" "); // Nobody here goes by the name the player starts with.
  const work = { ...folk.trades, ...folk.outlying }, rng = random(seed, "first folk"), kinds = [...new Map(ground.buildings.map((b) => [b.kind, b.ground]))].filter(([k]) => work[k]); // One for every kind of house that somebody works in.
  const names = random(seed, "names").shuffle(["women", "men"].flatMap((sex) => folk[sex].filter((a) => a !== mine).map((a) => ({ sex: sex === "women" ? "woman" : "man", a })))).slice(0, kinds.length), surnames = random(seed, "surnames").shuffle(folk.surnames);
  const people = kinds.slice(0, names.length).map(([kind, land], i) => ({ ...someone(folk, work[kind], kind, i, rng), sex: names[i].sex, name: `${names[i].a} ${surnames[i % surnames.length]}`, ground: land }));
  return townPeople(people, peoples, seed, HOME, true, [life.player.name, ...used]);
}
/** Somebody by their work, with a habit, a wish and clothes out of the world's lists. */
function someone(folk, { role, wears, hat }, kind, i, rng) {
  const pick = (list) => list[(i + rng.whole(0, list.length - 1)) % list.length], colour = pick(Object.keys(folk.colours));
  return { role, manner: pick(folk.manners), ground: "town", age: rng.pick(["young", "middle", "middle", "old"]), wears: wears.map((w) => w.replace("{colour}", colour)), coat: folk.colours[colour], hat, home: kind, work: kind, evenings_at_inn: rng() < 0.6, wants: pick(folk.wants), gait: pick(folk.gaits) };
}

/** Two towns a very long way apart may have somebody of one name. Whoever is met second goes by their town as well. */
function named(g, id, people) {
  const town = g.ground.wild.townName(id), of = (name) => g.say("name.of-town", { name, town });
  // Towns run out of names as well, very far away, and then somebody goes by a third.
  // Whoever has the player's own name goes by their town's too.
  const mine = [g.S.self, ...g.S.self.was].map((x) => x.name.toLowerCase());
  if (g.peoples) {
    const taken = new Set([...Object.keys(g.S.people).map(nameKey), ...mine.map(nameKey)]), reserved = new Set([...taken, ...people.map((p) => nameKey(p.name))]);
    people = people.map((p, i) => {
      const record = peopleOf(g.peoples, p.people);
      if (!record || !taken.has(nameKey(p.name))) return p;
      const who = peopleName(p, record, `${g.S.seed}/${id}/${i}`, reserved);
      reserved.add(nameKey(who.name)); return who;
    });
  }
  return people.map((p) => (!g.S.people[p.name] && !mine.includes(p.name.toLowerCase()) ? p : { ...p, name: [of(p.name), ...[1, 2, 3, 4, 5].map((n) => of(g.say(`self.spare-${n}`, { name: p.name })))].find((n) => !g.S.people[n]) ?? `${of(p.name)} ${id}` }));
}

/** Gives a town its people, and everything the game keeps about each of them. There is one lost thing in a world, so nobody here seeks another. */
export function settle(g, id, { people: folk, factions: all = [], ...more }) {
  const { S } = g, people = named(g, id, folk), cell = g.ground.wild.cellOf(id), factions = all.filter((f) => f.goal !== "find"), { buildings } = g.ground.hex(id).built, rng = random(S.seed, "homes", id);
  const find = (kind) => rng.pick(buildings.filter((b) => b.kind === kind).concat(buildings.some((b) => b.kind === kind) ? [] : buildings)).id;
  for (const [n, p] of people.entries()) { const work = find(p.work); S.people[p.name] = { home: p.home === p.work ? work : find(p.home), work, hurt: 0, healsAt: 0, post: null, owns: null, no: numbered(cell, n) }; }
  Object.assign(S.masks, newMasks({ people, factions }, `${S.seed}/${id}`)); settleBonds(g, id, people, factions);
  for (const f of factions) S.factions[f.name] = { progress: 0, feel: 0, done: false, asked: 0, came: {}, suspects: false, order: null };
  S.casts = [...S.casts, { ...more, id, people, factions }];
}

/** Fills the towns the player is coming near, and forgets those left far behind where nothing passed between them and anybody. */
export function settleTowns(g) {
  const { S, ground } = g, at = g.spot();
  if (!g.folk) return;
  const isMissing = (name) => Object.values(S.relics ?? {}).some((r) => r.who === name && !r.isBack), isTouched = (c) => c.factions.length || c.people.some((p) => isMissing(p.name)) || c.people.some((p) => S.met.includes(p.name) || S.people[p.name].hurt || S.trade[p.name] || S.purses[p.name] || S.events.some((e) => [e.who, e.about].includes(p.name)) || S.dealings.some((d) => d.who === p.name));
  const gone = S.casts.filter((c) => far(ground.plan(c.id).centre, at) > FORGOTTEN && !isTouched(c));
  if (gone.length) { for (const p of gone.flatMap((c) => c.people)) { delete S.people[p.name]; delete S.masks[p.name]; } forgetBonds(S, gone.flatMap((c) => c.people.map((p) => p.name))); forgetAnimals(g, gone); S.casts = S.casts.filter((c) => !gone.includes(c)); }
  if (ground.wild.outBy(at) < -1000) return;
  let ring = new Set([hexOf(at).join()]); for (let i = 0; i < NEAR; i++) ring = new Set([...ring].flatMap((x) => [x, ...beside(x)]));
  for (const id of ring) if (!ground.wild.isHome(id) && ground.wild.isTown(id) && ground.wild.kind(id) === "town" && !S.casts.some((c) => c.id === id)) { const people = plainFolk(g, id); if (people.length) settle(g, id, { people, isFresh: true }); }
  writeIn(g);
  for (const c of S.casts) delete c.isFresh;
}

/** The animals of towns that are forgotten go with them, unless the player has had to do with one. They will be there again. */
function forgetAnimals(g, towns) {
  const { S } = g, isGone = (p) => p.isTame && !S.met.includes(p.name) && !isAlong(S, p.name) && !S.people[p.name].hurt && towns.some((c) => far(g.ground.plan(c.id).centre, S.people[p.name].post.node.at ?? [0, 0]) < 1000), out = (S.tame ?? NOBODY).filter(isGone);
  S.tame = (S.tame ?? NOBODY).filter((p) => !out.includes(p)); S.stocked = (S.stocked ?? []).filter((id) => !towns.some((c) => c.id === id));
  for (const p of out) { delete S.people[p.name]; delete S.masks[p.name]; }
}

/** How long a written town had been at it before the player heard of it: enough to walk into the middle of something. */
const BEFORE = [1, 4];
/**
 * Puts what has been written of a town into it: habits, wishes, factions, and what is the matter there. Its people stay who they
 * were, names, homes and all, so it may be done at any time, whether or not the player has met them.
 */
export function writeIn(g) {
  const { S } = g;
  if (!S.casts.some((c) => !c.isWritten && g.towns[c.id])) return;
  S.casts = S.casts.map((c) => {
    const told = g.towns[c.id];
    if (c.isWritten || !told) return c;
    // Somebody may go by their town's name as well, if another has theirs; and whoever has the player's own name is not here.
    const native = g.peoples ? plainFolk(g, c.id, false) : null;
    const nameOf = (n) => (c.people[native?.findIndex((p) => p.name === n)] ?? c.people.find((p) => p.name === n) ?? c.people.find((p) => p.name.startsWith(`${n} `)))?.name;
    const people = c.people.map((p) => { const t = Object.entries(told.people).find(([n]) => nameOf(n) === p.name)?.[1]; return t ? { ...p, manner: t.habit ?? p.manner, wants: t.wish ?? p.wants } : p; });
    const factions = told.factions.filter((f) => !S.factions[f.name]).map((f) => ({ ...f, members: f.members.map(nameOf).filter(Boolean), target: f.goal === "oust" ? nameOf(f.target) : f.target })).filter((f) => f.members.length > 1 && f.target);
    for (const f of factions) { if (!factions.some((x) => x.name === f.enemy)) { delete f.enemy; delete f.grudge; } S.factions[f.name] = { progress: 0, feel: 0, done: false, asked: 0, came: {}, suspects: false, order: null }; }
    // Who is false hangs on who is on which side. Whoever the player knows already is as they were.
    const masks = newMasks({ people, factions }, `${S.seed}/${c.id}`); for (const [n, m] of Object.entries(masks)) if (!S.met.includes(n)) S.masks[n] = m;
    rewriteBonds(S, people);
    // Nothing is made to have happened round somebody who has been standing in the middle of it.
    const isThere = !c.isFresh && far(g.ground.plan(c.id).centre, g.spot()) < IN_TOWN, days = random(S.seed, "town before", c.id).between(...BEFORE);
    return { ...c, people, factions, about: told.about, trouble: told.trouble, isWritten: true, isNew: true, seen: isThere ? S.min : Math.max(0, S.min - Math.round(days * 1440)) };
  });
}

/** What is wrong with a world's plain folk, in words its writer can act on. Without them, towns nobody has written stand empty. */
export function folkFaults(folk) {
  if (folk === undefined) return [];
  const isList = (x) => Array.isArray(x) && x.length > 0 && x.every((y) => typeof y === "string" && y.trim()), out = [];
  if (!folk || typeof folk !== "object" || Array.isArray(folk)) return ["the folk file needs names, trades and habits"];
  for (const k of ["women", "men", "surnames", "manners", "wants", "gaits"]) if (!isList(folk[k])) out.push(`folk.${k} must be a list of words`);
  for (const k of ["starts", "ends"]) if (folk.houses !== undefined && !isList(folk.houses?.[k])) out.push(`folk.houses.${k} must be a list of parts of names`);
  if (!folk.colours || !Object.values(folk.colours).length || !Object.values(folk.colours).every((c) => /^#[0-9a-f]{6}$/i.test(c))) out.push("folk.colours must give a colour for each word, such as #8c4a2b");
  if (!folk.trades || typeof folk.trades !== "object" || !Object.keys(folk.trades).length) out.push("folk.trades must say who works in each kind of building");
  for (const [kind, t] of Object.entries(folk.trades ?? {})) if (typeof t?.role !== "string" || !isList(t.wears) || ![null, ...HATS].includes(t.hat)) out.push(`whoever works in the ${kind} needs a role, clothes, and a hat that is ${HATS.join(", ")} or null`);
  return out;
}

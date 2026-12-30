// Somebody first. The mask and everything that joins the two bodies stays on this side of the story.
import { readFileSync } from "node:fs";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { far, PACE } from "./ground.mjs";
import { firstName, hasWordFrom, isWith, presentAt, whereIs } from "./people.mjs";
import { isDearTo } from "./bonds.mjs";
import { isAlong, part } from "./party.mjs";
import { isLate, moonOf } from "./sky.mjs";
import { feelFor } from "./regard.mjs";
import { askLines, tendAsk } from "./asks.mjs";

export const NATURES = JSON.parse(readFileSync(new URL("../data/natures.json", import.meta.url), "utf8"));
const DAY = 1440, MONTH = 28 * DAY, NUMBER = 40_000_000, NEAR = 420, IN_SIGHT = 150, WINDOW = 90, STALE = 6 * DAY;
const DIAL = (n) => Number.isInteger(n) && n >= 0 && n <= 10;
const WORD = (source, flags = "iu") => new RegExp(`(?<!\\p{L})(?:${source})(?!\\p{L})`, flags);
const NEGATION = /(?<!\p{L})(?:no|without|sin|nada de|ni)(?:\s+(?:any|a|an|the|los|las|un|una))?\s+$/iu;
const recordOf = (id) => NATURES.natures.find((r) => r.id === id);
const isSleeper = (r) => r?.turns === null;

export function naturesFor({ natures, idea, wishes }) {
  const only = NATURES.natures.filter((r) => {
    const found = [idea ?? "", wishes ?? ""].flatMap((line) => [...line.matchAll(WORD(r.words, "giu"))].map((m) => !NEGATION.test(line.slice(0, m.index))));
    return found.includes(true) && !found.includes(false);
  }).map((r) => r.id);
  const dial = DIAL(natures) ? natures : only.length ? 3 : 0;
  return dial ? { dial, only: only.length ? only : null } : undefined;
}

export const mentionsNature = (text) => typeof text === "string" && NATURES.natures.some((r) => WORD(r.words).test(text));

export function natureFaults(part) {
  if (part === undefined) return [];
  if (!part || typeof part !== "object" || Array.isArray(part)) return ["natures needs a dial and which natures may occur"];
  if (!Object.hasOwn(part, "natures")) {
    const { dial, only } = part;
    return DIAL(dial) && (only === null || (Array.isArray(only) && only.length && new Set(only).size === only.length && only.every(recordOf))) ? [] : ["natures needs a dial from 0 to 10 and either null or a list of different known natures"];
  }
  const list = part.natures, line = (x) => typeof x === "string" && Boolean(x.trim()), out = [];
  if (!Array.isArray(list) || !list.length) return ["natures needs records"];
  const ids = new Set();
  for (const r of list) {
    const at = r?.id ?? "a nature";
    if (!/^[a-z][a-z-]*$/.test(r?.id ?? "") || ids.has(at)) out.push(`${at} needs its own id`);
    ids.add(at);
    try { if (!line(r.words)) throw new Error(); WORD(r.words); } catch { out.push(`${at} needs a pattern for its words`); }
    if (!["en", "es"].every((l) => line(r?.[l]?.one) && line(r?.[l]?.many))) out.push(`${at} needs names in both languages`);
    if (!["en", "es"].every((l) => ["name", "gift", "limit"].every((k) => line(r?.you?.[l]?.[k])))) out.push(`${at} needs the player’s name, gift and limit in both languages`);
    if (!Number.isFinite(r?.kits?.["*"]) || r.kits["*"] <= 0 || !Object.values(r.kits).every((w) => Number.isFinite(w) && w >= 0)) out.push(`${at} needs kit weights and a positive default`);
    if (!["nights", "full-moon", null].includes(r?.turns) || !Array.isArray(r.animals) || Boolean(r.animals.length) !== Boolean(r.turns) || !r.animals.every((a) => line(a?.kind) && line(a.en) && line(a.es) && [a.shape?.long, a.shape?.high, a.shape?.thick].every((n) => Number.isFinite(n) && n > 0) && /^#[0-9a-f]{6}$/i.test(a.shape.colour))) out.push(`${at} needs when it changes and the beasts it can become`);
    if (!Array.isArray(r?.aims) || !r.aims.length || new Set(r.aims.map((a) => a?.id)).size !== r.aims.length || !r.aims.every((a) => line(a?.id) && line(a.en) && line(a.asks) && ["town", "other", "wild", "home"].includes(a.goes))) out.push(`${at} needs different aims with a place to go and something to ask`);
    if (!Array.isArray(r?.signs) || !r.signs.length || new Set(r.signs.map((s) => s?.id)).size !== r.signs.length || !r.signs.every((s) => line(s?.id) && line(s.en) && line(s.es) && ["night", "morning", "day"].includes(s.at))) out.push(`${at} needs different signs with hours and words in both languages`);
  }
  return out;
}

/** Slots come from the town's first roster, before anybody's name can change. */
export function natureIn(part, seed, town, kit, people, keepsShop = () => false) {
  if (!part?.dial) return null;
  const list = NATURES.natures.filter((r) => !part.only || part.only.includes(r.id));
  const homes = people.map((p, i) => ({ p, i })).filter(({ p }) => p.age !== "young" && p.ground === "town" && !p.beast && !p.isRoad && !p.isDweller && !p.isGuest);
  const rng = random(seed, "natures", town);
  for (const { p, i } of rng.shuffle(homes)) {
    if (rng() >= 0.0025 * part.dial) continue;
    const fit = list.filter((r) => !isSleeper(r) || !keepsShop(p)), weight = (r) => r.kits[kit] ?? r.kits["*"];
    let throw_ = rng() * fit.reduce((sum, r) => sum + weight(r), 0);
    const r = fit.find((r) => (throw_ -= weight(r)) < 0);
    if (!r) continue;
    const other = rng.pick(homes.filter((h) => h.i !== i))?.i ?? i;
    const aim = rng.pick(r.aims.filter((a) => other !== i || a.goes !== "other"));
    return { i, other, id: r.id, aim: aim.id, animal: r.animals.length ? rng.pick(r.animals).kind : null };
  }
  return null;
}

export function settleNature(g, town, people) {
  if (!g.natures?.dial) return;
  const teaches = (p) => g.skills?.taught?.[p.role] || g.skills?.secret?.some((s) => !s.by || WORD(s.by).test(p.role));
  const picked = natureIn(g.natures, g.worldSeed, `${g.bound}/${town}`, g.landKit, people, (p) => p.wares || g.trade?.traders[p.role] || g.trade?.bank?.role === p.role || teaches(p));
  if (!picked) return;
  const { i, other, ...hidden } = picked;
  g.S.masks[people[i].name].hidden = { ...hidden, other: people[other].name };
  (g.S.night ??= {})[people[i].name] = { town };
}

const hiddenOf = (g, name) => g.S.masks?.[name]?.hidden;
const known = (g, name) => g.S.known.natures?.includes(name);
const nightOf = (g, name) => g.S.night?.[name];
const keeperOf = (g, beast) => Object.keys(g.S.night ?? {}).find((name) => nightOf(g, name).beast === beast);
export const isNightBeast = (g, name) => Boolean(g.S.night && typeof name === "string" && keeperOf(g, name));
const hall = (g, id) => ({ room: g.ground.hall(g.ground.building(id)).id });
const isDaySky = (g) => g.recipe.region.sun === "always" || (g.recipe.region.sun !== "never" && !isLate(g.S.min));
export const isSleeping = (g, name) => isSleeper(recordOf(hiddenOf(g, name)?.id)) && g.recipe.region.sun !== "never" && !isLate(g.S.min) && !(g.S.foe?.who === name && g.S.foe.at.at) && !isAlong(g.S, name);
export const isSunstruck = (g, name) => isSleeper(recordOf(hiddenOf(g, name)?.id)) && isDaySky(g) && Boolean(whereIs(g, name)?.at);
export const isUnfree = (g, name) => Boolean((nightOf(g, name)?.isAnimal || nightOf(g, name)?.hasFled || nightOf(g, name)?.shut)) || isSleeping(g, name) || (isSleeper(recordOf(hiddenOf(g, name)?.id)) && g.recipe.region.sun === "always");

/** Somebody the player has found out: { id, animal, aim, night }, or null. What they ask of the player is a file of its own. */
export function asker(g, name) {
  const night = nightOf(g, name), hidden = hiddenOf(g, name); if (!known(g, name) || !night || !hidden || g.S.people[name].hurt >= 4 || night.hasFled) return null;
  return { id: hidden.id, animal: hidden.animal, aim: hidden.aim, night };
}
/** They are only somebody from now on. What was seen of them stays seen, and there is nothing more to see. */
export function endNature(g, name) {
  const { S } = g, { beast } = nightOf(g, name); if (beast) S.people[beast].post = null;
  delete S.night[name]; S.masks[name] = { ...S.masks[name] }; delete S.masks[name].hidden; S.known.natures = S.known.natures.filter((n) => n !== name); (S.wasMore ??= []).push(name);
}
/** The door is opened too soon: what comes out is what was shut in. */
export function letOut(g, name) {
  const { S } = g, night = nightOf(g, name), r = recordOf(hiddenOf(g, name).id), one = S.people[name], hours = nightHours(g.worldSeed, `${g.bound}/${night.town}`, r.turns, S.min), door = g.ground.door(g.ground.building(one.home));
  const beast = night.beast ?? animalOf(g, name, r, night); Object.assign(night, hours, { isAnimal: true, changedAt: S.min, to: door });
  Object.assign(S.people[beast], { hurt: one.hurt, healsAt: one.healsAt, post: { node: { at: door }, until: S.min + 30 } }); one.post = null; meetsBeast(g, r, beast);
}

const DAYS = Array.from({ length: 28 }, (_, i) => i);

/** The night belongs to the day it began on, even after midnight. */
export function nightHours(seed, town, turns, min) {
  const end = turns === "full-moon" ? 5 : 4, start = turns === "full-moon" ? 21 : 23, hour = min % DAY / 60;
  if (hour < end) min -= DAY;
  const phase = moonOf(min).phase, day = Math.floor(min / DAY);
  const isDue = day >= 0 && (turns === "full-moon" ? phase >= 13 && phase <= 15 : random(seed, "natures nights", town, Math.floor(day / 28)).shuffle(DAYS).slice(0, 11).includes(phase));
  return { isDue: isDue && (hour >= start || hour < end), start: day * DAY + start * 60, end: (day + 1) * DAY + end * 60 };
}

function outing(g, name, aim) {
  const { ground, S } = g, hidden = hiddenOf(g, name), one = S.people[name], cast = g.castOf(name), home = ground.building(one.home), other = S.people[hidden.other], door = ground.door(home);
  const nearby = cast.buildings.filter((b) => b.id !== home.id && far(door, ground.door(b)) < NEAR);
  const rng = random(g.worldSeed, "natures route", g.bound, cast.id, Math.floor(S.min / DAY));
  const target = aim.goes === "other" && other?.home ? ground.door(ground.building(other.home)) : aim.goes === "town" && nearby.length ? ground.door(rng.pick(nearby)) : door;
  const radius = aim.goes === "wild" ? 160 : 30;
  for (let i = 0; i < 16; i++) {
    const a = rng() * Math.PI * 2, at = [target[0] + Math.cos(a) * radius, target[1] + Math.sin(a) * radius];
    if (ground.isInRegion(at) && ground.isClear(at) && !ground.isApart(door, at)) return at;
  }
  return door;
}

function onWay(g, out) {
  const now = g.S.min, d = Math.max(1, out.route.long / PACE);
  const walked = Math.min(now - out.start, out.end - now);
  return { at: out.routes.along(out.route, Math.max(0, Math.min(1, walked / d)) * out.route.long), isWalking: walked < d };
}

function walkOut(g, name, trip) {
  const { ground, S } = g, from = ground.door(ground.building(S.people[name].home)), routes = g.castOf(name).routes;
  return onWay(g, { ...trip, routes, route: routes.between(from, trip.to) });
}

/** Undefined leaves the ordinary clock alone. Null means there is no body here. */
export function naturePlace(g, name) {
  if (!g.S.night) return undefined;
  const night = nightOf(g, name), owner = !night && keeperOf(g, name);
  if (owner) {
    const trip = nightOf(g, owner);
    if (!trip.isAnimal) return undefined;
    const one = g.S.people[name];
    if (one.post?.until > g.S.min) return one.post.node;
    return walkOut(g, owner, trip);
  }
  if (!night || g.S.people[name].isAway || g.S.people[name].awayUntil > g.S.min) return undefined;
  if (night.isAnimal || night.hasFled || night.shut) return null;
  if (isAlong(g.S, name)) return undefined;
  if (night.isBetrayed && g.wonders.violence <= 3 && !isLate(g.S.min) && !g.S.foe) return hall(g, g.S.people[name].home);
  const r = recordOf(hiddenOf(g, name)?.id);
  if (isSleeper(r)) {
    const { S, recipe } = g, sun = recipe.region.sun;
    if (S.foe?.who === name && S.foe.at.at) return S.foe.at;
    if (S.people[name].hurt >= 2 || sun === "always" || isSleeping(g, name) || (sun !== "never" && S.min % DAY >= 300 && S.min % DAY < 390)) return hall(g, S.people[name].home);
    if (S.people[name].errand || S.people[name].post?.until > S.min) return undefined;
    if (night.to && isLate(S.min)) return walkOut(g, name, night);
  }
  return undefined;
}

function animalOf(g, name, r, night) {
  const { S } = g, a = r.animals.find((a) => a.kind === hiddenOf(g, name).animal);
  const rng = random(g.worldSeed, "natures beast", g.bound, night.town);
  const used = new Set(Object.values(S.people).map((p) => p.no));
  let no = NUMBER + rng.whole(0, 9_999_999);
  while (used.has(no)) no++;
  const beast = a[g.say.code] ?? a.en;
  // A second beast of the same sort has a separate number and the same picture.
  let key = beast;
  while (S.people[key]) key += " ";
  const one = S.people[name], p = { name: key, kind: a.kind, called: beast, beast: a.shape, role: a.kind, mettle: r.turns === "full-moon" && g.wonders.violence >= 3 ? "dangerous" : "weak", sex: "man", age: "middle", wears: [], manner: "", wants: "", gait: "", isRoad: true, no };
  night.beast = key;
  S.nightBeasts = [...(S.nightBeasts ?? []), p];
  S.people[key] = { home: null, work: null, owns: null, roams: true, post: null, no, hurt: one.hurt, healsAt: one.healsAt };
  S.masks[key] = { nature: "plain", heart: null };
  return key;
}

const isInHome = (g, name) => Boolean(g.S.node.room && g.ground.building(g.S.node.room)?.id === g.S.people[name].home);
/** `isForced` is the moon's doing: it does not wait until the player looks away. */
function canChange(g, name, at, isForced = false) {
  const { S, ground } = g, one = S.people[name], door = ground.door(ground.building(one.home));
  if (isInHome(g, name) && !isForced) return false;
  if (S.foe?.who === name || isAlong(S, name) || S.coming?.who === name || S.sent?.who === name || one.errand || one.isAway || one.awayUntil > S.min) return false;
  const sees = (node) => isWith(g, node, S.node) || Boolean(node.at && S.node.at && far(node.at, S.node.at) < IN_SIGHT && ground.heights.sees(node.at, S.node.at, 1.7));
  if (!isForced && (sees(at ?? hall(g, one.home)) || sees({ at: door }))) return false;
  const room = hall(g, one.home);
  return !g.castOf(name).people.some((p) => {
    if (p.name === name || S.people[p.name].hurt >= 3) return false;
    const w = whereIs(g, p.name);
    return w?.at && (isWith(g, w, { at: door }) || Boolean(at?.at && isWith(g, w, at))) || Boolean(w?.room && w.room === room.room && (S.min % DAY >= 420 && S.min % DAY < 1200 || S.people[p.name].post?.until > S.min));
  });
}

export function shareWounds(g, name) {
  const owner = isNightBeast(g, name) ? keeperOf(g, name) : name, night = nightOf(g, owner);
  if (!night?.beast) return false;
  const { S, ground } = g, one = S.people[name], other = S.people[name === owner ? night.beast : owner];
  Object.assign(other, { hurt: one.hurt, healsAt: one.healsAt });
  if (one.hurt !== 4) return false;
  night.isAnimal = false;
  if (S.foe?.who === night.beast) S.foe = null;
  if (S.coming?.who === night.beast) S.coming = null;
  if (name === owner) return false;
  const home = ground.building(other.home), due = Math.floor((S.min - 420) / DAY + 1) * DAY + 420;
  (S.bodies ??= []).push({ about: owner, at: ground.door(home), min: S.min, weight: 3, saw: [], found: { building: home.id, room: hall(g, home.id).room, yard: null, due, faction: g.factionOf(owner), text: g.say("unseen.found", { about: owner }) } });
  return true;
}

function meetsBeast(g, r, beast) {
  const { S, ground } = g, one = S.people[beast], w = whereIs(g, beast);
  if (one.fedUntil > S.min || !S.node.at || !w?.at || S.foe || S.coming || one.hurt >= 2 || !isWith(g, w, S.node)) return;
  if (r.turns === "full-moon" && g.wonders.violence >= 3) {
    one.post = { node: w, until: S.min + 60 };
    S.coming = { stage: 1, who: beast, faction: null, ask: { kind: "beast", text: "" }, isQuiet: false, from: null };
    return;
  }
  const [x, z] = S.node.at, [a, b] = w.at, gap = far(w.at, S.node.at) || 1;
  const away = [a + (a - x) * 18 / gap, b + (b - z) * 18 / gap];
  if (ground.isInRegion(away) && ground.isClear(away) && !ground.isApart(w.at, away)) one.post = { node: { at: away, isWalking: true }, until: S.min + 30 };
}

export function tendNatures(g) {
  const { S } = g;
  if (!S.night) return;
  for (const [name, night] of Object.entries(S.night)) {
    const one = S.people[name], r = recordOf(hiddenOf(g, name)?.id);
    if (!one || !r || one.hurt === 4 || night.hasFled) continue;
    const cast = g.castOf(name), aim = r.aims.find((a) => a.id === hiddenOf(g, name).aim);
    if (one.isAway || one.awayUntil > S.min || (!isAlong(S, name) && !night.isAnimal && !cast.isNear(g.spot()))) continue;
    if (r.turns) {
      const isMoon = r.turns === "full-moon", hours = nightHours(g.worldSeed, `${g.bound}/${night.town}`, r.turns, S.min);
      const ahead = nightHours(g.worldSeed, `${g.bound}/${night.town}`, r.turns, S.min + 180);
      if (S.isPlaying && isAlong(S, name) && ahead.isDue && !S.trek && S.foe?.who !== name) { part(g, name); g.asides.push(g.say("nature.stays", { who: name })); }
      if (night.isAnimal && S.min >= night.end && S.foe?.who !== night.beast && S.coming?.who !== night.beast && canChange(g, name, whereIs(g, night.beast), isMoon)) {
        // By day there is no wolf, even for whoever has sat up at the door to see.
        if (S.isPlaying && isMoon && isSeenAt(g, night.beast, S.node)) g.asides.push(g.say("nature.slinks-off"));
        night.isAnimal = false;
        if (S.isPlaying && isMoon && S.node.room === hall(g, one.home).room) g.asides.push(g.say("nature.comes-in", { who: name }));
        S.people[night.beast].post = null;
        one.post = { node: hall(g, one.home), until: S.min + 30 };
        night.returned = S.min;
        if (r.turns === "full-moon") one.tornUntil = Math.floor(S.min / DAY) * DAY + 600;
      }
      if (!night.isAnimal && !night.shut && hours.isDue && night.start !== hours.start && one.hurt < 3 && canChange(g, name, whereIs(g, name), isMoon)) {
        // Whoever is with them sees them get up and go, and nothing of why.
        if (S.isPlaying && isMoon && isWith(g, whereIs(g, name), S.node)) g.asides.push(g.say("nature.goes-out", { who: name }));
        const beast = night.beast ?? animalOf(g, name, r, night);
        Object.assign(night, hours, { isAnimal: true, changedAt: S.min, to: outing(g, name, aim) });
        Object.assign(S.people[beast], { hurt: one.hurt, healsAt: one.healsAt, post: null });
        one.post = null;
      }
      if (S.isPlaying && night.isAnimal) meetsBeast(g, r, night.beast);
    } else if (isLate(S.min) && !isSleeping(g, name) && g.recipe.region.sun !== "always" && !(night.start <= S.min && night.end > S.min)) {
      const start = Math.floor((S.min - 1170) / DAY) * DAY + 1170, end = start + 570;
      if (S.min >= end) continue;
      if (S.isPlaying && isAlong(S, name) && !S.trek && S.foe?.who !== name) { part(g, name); g.asides.push(g.say("nature.stays", { who: name })); }
      const other = S.people[hiddenOf(g, name).other], rng = random(g.worldSeed, "natures feed", g.bound, cast.id, start);
      const willFeed = rng() < 0.35, at = willFeed && g.wonders.violence > 0 && other !== one && other?.home ? g.ground.door(g.ground.building(other.home)) : outing(g, name, aim);
      Object.assign(night, { start, end, to: at, willFeed });
    }
    if (isUnfree(g, name) && S.sent?.who === name) { S.sent = null; one.errand = null; }
    if (isUnfree(g, name) && S.coming?.who === name) S.coming = null;
    if (S.isPlaying && !night.shut) signsOn(g, name, r, night, cast);
    wordOn(g, name, night, cast);
    tendAsk(g, name);
  }
}

function isSeenAt(g, person, node) {
  const w = whereIs(g, person);
  return isWith(g, w, node) || Boolean(w?.at && node.at && far(w.at, node.at) < 70 && g.ground.heights.sees(w.at, node.at, 1.7));
}

function signOf(g, name, r, night, cast) {
  const { S } = g, minute = S.min % DAY, other = hiddenOf(g, name).other;
  if (r.turns === "nights") {
    if (minute === 180 && night.isAnimal && night.changedAt <= S.min - 90) return "empty";
    if (minute === 420 && night.returned >= S.min - 180 && S.people[name].hurt === 1) return "hurt";
    if (night.isAnimal && S.min === night.start && !isWith(g, whereIs(g, night.beast), S.node)) return "seen";
  } else if (r.turns === "full-moon") {
    if (night.isAnimal && minute === 180 && night.changedAt <= night.start + 60) return "howl";
    if (!night.isAnimal && minute === 300 && night.returned === S.min) return "dawn";
    if (minute === 720 && moonOf(S.min).phase === 12 && !night.isAnimal) return "bolt";
  } else {
    if (minute === 180 && whereIs(g, name)?.at) return "walks";
    if (minute === 720 && isSleeping(g, name)) return "noon";
    if (minute === 420 && night.fedOn === other && night.fedAt >= S.min - 420 && cast.people.some((p) => p.name === other) && S.people[other].hurt < 3) return "pale";
  }
  return null;
}

function signsOn(g, name, r, night, cast) {
  const { S, ground } = g, minute = S.min % DAY, one = S.people[name], other = hiddenOf(g, name).other, day = Math.floor(S.min / DAY);
  if (far(g.spot(), cast.centre) > NEAR && (!S.node.room || !cast.buildings.some((b) => b.id === ground.building(S.node.room).id))) return;
  const rng = random(g.worldSeed, "natures signs", g.bound, cast.id, day);
  const target = S.people[other];
  if (isSleeper(r) && minute === 240 && night.willFeed && whereIs(g, name)?.at) {
    const fits = g.wonders.violence > 0 && hiddenOf(g, name).aim !== "family" && name !== other && target.hurt < 3 && far(whereIs(g, name).at, ground.door(ground.building(target.home))) < 5 && whereIs(g, other)?.room === hall(g, target.home).room;
    night.fedAt = S.min;
    night.fedOn = fits ? other : null;
    if (fits) {
      target.paleUntil = (day + 1) * DAY;
      if (isSeenAt(g, name, S.node) && S.node.at) night.hasSeen = true;
    }
  }
  if (r.turns === "full-moon" && night.isAnimal && minute === 240 && g.wonders.violence >= 4) {
    const w = whereIs(g, night.beast), living = cast.people.filter((p) => S.people[p.name].hurt < 4);
    const victim = living.find((p) => {
      const one = S.people[p.name], door = ground.door(ground.building(one.home)), at = whereIs(g, p.name);
      return p.name !== name && one.hurt === 0 && at?.room && ground.building(at.room).id === one.home && !isAlong(S, p.name) && !isSeenAt(g, p.name, S.node) &&
        w?.at && far(door, w.at) < 75 && ground.heights.sees(door, w.at, 1.7);
    });
    if (victim && rng() < 0.5) {
      night.harmed = victim.name;
      const hurt = S.people[victim.name], door = ground.door(ground.building(hurt.home));
      // They came out to see what was making the noise.
      hurt.post = { node: { at: door }, until: S.min + 15 };
      if (living.length > 2 && g.wonders.violence >= 8 && night.killed !== Math.floor(S.min / MONTH) && rng() < 0.5) {
        night.killed = Math.floor(S.min / MONTH);
        quietDeath(g, victim.name);
      } else { hurt.hurt = 1; hurt.healsAt = S.min + 3 * DAY; shareWounds(g, victim.name); }
    }
  }
  const sign = r.signs.find((s) => s.id === signOf(g, name, r, night, cast));
  if (!sign || night.signAt === S.min) return;
  // What was talked of a few days ago is no news.
  if ((night.signs ?? []).some((n) => S.events[n - 1].sign === sign.id && S.min - S.events[n - 1].min < STALE)) return;
  // Daytime callers only knock on some days. The same trace need not be written down every day.
  if (sign.id === "noon" && day % 7 !== 3) return;
  if (sign.id === "walks" && day % 7 !== 1) return;
  const b = ground.building(sign.id === "pale" ? target.home : one.home), at = ground.door(b), node = { at };
  const there = cast.people.filter((p) => p.name !== name && S.people[p.name].hurt < 3 && !isAlong(S, p.name) && !isSleeping(g, p.name) && !isSeenAt(g, p.name, S.node));
  const isCaller = ["empty", "noon", "howl", "bolt"].includes(sign.id);
  const witnessNode = sign.id === "walks" ? whereIs(g, name) : node;
  const witness = (sign.id === "pale" ? other : there.find((p) => isSeenAt(g, p.name, witnessNode))?.name) ??
    // Whoever lives across the way may be at the window.
    (!isCaller && witnessNode?.at ? there.find((p) => { const w = whereIs(g, p.name); return w?.room && far(ground.door(ground.building(w.room)), witnessNode.at) < WINDOW; })?.name : null) ??
    // Where nobody lives so near, somebody who is up early comes by.
    (isCaller || sign.id === "dawn" ? there.find((p) => far(ground.door(ground.building(S.people[p.name].home)), at) < 1500)?.name : null);
  // What nobody saw leaves nothing to tell, unless the player is there to see it.
  if (!witness && (["empty", "noon"].includes(sign.id) || !(S.node.at && isSeenAt(g, name, S.node)))) return;
  if (sign.id === "dawn" && !isSeenAt(g, witness, node)) S.people[witness].post = { node, until: S.min + 10 };
  if (witness && ["empty", "noon"].includes(sign.id)) {
    S.people[witness].post = { node, until: S.min + (sign.id === "noon" ? 15 : 2) };
    if (sign.id === "empty") for (const link of ground.links(b).filter((l) => l.id.endsWith("/front"))) if (!S.unlocked.includes(link.id)) S.unlocked.push(link.id);
  }
  const animal = r.animals.find((a) => a.kind === hiddenOf(g, name).animal);
  const values = (lang) => ({ who: name, other, place: g.named(ground.nameOf(b)), beast: animal?.[lang] ?? "" });
  const text = g.say.fill(sign[g.say.code] ?? sign.en, values(g.say.code));
  const textEn = sign.en.replace(/\{(\w+)(?::\w+)?\}/g, (_, k) => ({ ...values("en"), place: b.kind })[k]);
  const isSeen = !["seen", "empty", "noon", "howl", "bolt"].includes(sign.id) && isSeenAt(g, sign.id === "pale" ? other : name, S.node);
  const event = { n: S.events.length + 1, min: S.min, kind: "nature-sign", sign: sign.id, when: sign.at, building: b.id, at, who: witness ?? null, witness: witness ?? null, about: null, faction: null, loud: false, secret: true, heard: null, text, textEn, ready: sign.id === "howl" ? S.min + 240 : S.min };
  night.signAt = S.min;
  (night.signs ??= []).push(event.n);
  S.events.push(event);
  if (sign.id === "bolt" || sign.id === "howl") {
    const text = g.say(sign.id === "bolt" ? "nature.bolt" : "nature.claws");
    const old = S.marks.find((m) => m.building === b.id && m.text === text);
    if (!old) S.marks.push({ building: b.id, room: null, text, event: event.n, noticed: false });
  }
  if (isSeen) S.pending.push({ event: event.n, how: "seen", key: S.key });
}

export function hasNatureNews(g, e, name) {
  if (e.kind !== "nature-sign" || e.ready > g.S.min || !e.witness) return false;
  if (name === e.witness) return true;
  return Boolean(g.S.people[name]?.home && hasWordFrom(g, name, e.at, e.ready, e.min));
}

const proofsOf = (g, night) => (night.signs ?? []).filter((n) => g.S.events[n - 1]?.heard != null).length + (night.hasSeen ? 2 : 0);
const names = (g, name) => [name, firstName(name), g.person(name)?.beast ? g.person(name).kind : null].filter(Boolean);
const hasName = (g, line, name) => names(g, name).some((n) => WORD(g.reads.fold(n).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).test(g.reads.fold(line)));

function hasFaced(g, name, words) {
  const night = nightOf(g, name), r = recordOf(hiddenOf(g, name)?.id), read = g.reads.fold(words ?? "");
  return Boolean(r && night && (WORD(r.words).test(read) || g.reads.NATURE_PROOF?.test(read)) && (hasName(g, read, name) || presentAt(g, g.S.node).filter((n) => !g.person(n).beast).length === 1));
}

function canOwnUp(g, s, name) {
  const night = nightOf(g, name), proofs = proofsOf(g, night);
  return !known(g, name) && hasFaced(g, name, s.words) && s.people.filter((id) => !g.person(s.ids[id].name).beast).length === 1 &&
    (proofs >= 2 || (proofs === 1 && (feelFor(g, name) > 0 || s.rolls.charm.normal)) || feelFor(g, name) >= 2);
}

export function natureRumours(g, name) {
  if (!g.S.night || !g.S.people[name]?.home || isSleeping(g, name)) return [];
  const cast = g.castOf(name);
  return Object.entries(g.S.night).flatMap(([who, night]) => {
    const word = night.spoken;
    if (who === name || !word || g.castOf(who) !== cast || (word.by !== name && !hasWordFrom(g, name, word.at, word.min, word.min))) return [];
    return [isDearTo(g, name, who) ? `defends ${who} against the talk and wants it to stop` :
      `has heard talk about ${who} and wants nothing to do with them. If asked, says that people have been talking about them, but gives no reason of their own and claims no knowledge of what is true`];
  });
}

export function natureLines(g, s, id, name) {
  const hidden = hiddenOf(g, name), r = recordOf(hidden?.id);
  if (g.S.people[name].tornUntil > g.S.min) s.lines.push(`${id} is barefoot and their clothes are torn`);
  if (g.S.people[name].paleUntil > g.S.min) s.lines.push(`${id} looks pale and tired; if asked, they woke that way after dreaming somebody stood at the window`);
  if (!r || !nightOf(g, name)) return;
  const sleep = isSleeping(g, name) ? " They are asleep, so deeply the player cannot tell whether they breathe. They cannot be woken. Tell only what can be observed." : "";
  const aim = r.aims.find((a) => a.id === hidden.aim), fill = (x) => x.replaceAll("{other}", hidden.other);
  const habit = isSleeper(r) ? " As an ordinary habit they never eat or drink in front of others." : "";
  const privateWords = known(g, name) ? "The player knows it and nobody else is to be told by them." :
    !sleep && canOwnUp(g, s, name) ? `They own up to the player in private this turn (tell ${s.put("r", { cls: "nature", name })}).` :
    "Nobody else knows. They hide it, lightly deny direct questions, and give ordinary reasons. Never hint that the denial is false.";
  const temper = hiddenDisposition(g, name), asks = known(g, name) && !sleep ? askLines(g, s, name).map((l) => ` ${l}.`).join("") : "";
  s.keeps.push(`${id} is ${r.en.one} and ${fill(aim.en)}. ${privateWords}${sleep}${habit}${temper} Only if the player knows or is told this turn, they may say what they want and ask ${fill(aim.asks)}, as if telling anybody for the first time.${asks}`);
}

export function ownNature(g, s, name, isAsked) {
  if (!isAsked || isSleeping(g, name) || !canOwnUp(g, s, name)) return "they have not been faced with it in private";
  revealNature(g, name);
}

export function revealNature(g, name, isPrivateNature = false) {
  const { S } = g, r = recordOf(hiddenOf(g, name).id);
  (S.known.natures ??= []).push(name);
  if (!S.known.people.includes(name)) S.known.people.push(name);
  g.note("told", g.say("nature.owned", { who: name, what: (r[g.say.code] ?? r.en).one }), isPrivateNature);
}

export function shownNature(g, name) {
  return known(g, name) ? recordOf(hiddenOf(g, name)?.id)?.[g.say.code].one : undefined;
}

/** A telling in pieces, each told by the narrator or said aloud by somebody, a sentence at a time. */
function piecesOf(said) {
  return said.split(/(["“”][^"“”]*["“”]|«[^»]*»)/).flatMap((part, i) => (part.match(/[^.!?¡¿]+[.!?]*/g) ?? []).map((line) => ({ line, isSpeech: i % 2 === 1 })));
}

/**
 * Whether a telling says of somebody what nobody has found out. People may believe what they like of such things, and be right or
 * wrong; but nobody says it of the one who is, nobody says it of themselves, and the narrator never speaks of one as being there.
 */
export function natureLeaks(g, s, telling, isTold = () => false) {
  const { S, reads } = g, found = [];
  for (const [name, night] of Object.entries(S.night ?? {})) {
    const r = recordOf(hiddenOf(g, name)?.id);
    if (!r || known(g, name) || Object.entries(s.ids).some(([id, t]) => t.cls === "nature" && t.name === name && isTold(id))) continue;
    const isThem = (line) => hasName(g, line, name) || Boolean(night.beast && hasName(g, line, night.beast)), pieces = piecesOf(reads.fold(telling));
    const saysSo = pieces.some(({ line, isSpeech }) => {
      const word = WORD(r.words).exec(line);
      if (!word || /\?\s*$/.test(line)) return false;
      const before = line.slice(0, word.index), isOne = reads.NATURE_ONE_OF.test(before) || !reads.NATURE_MANY.test(before + word[0]);
      if (reads.NATURE_NOT.test(before)) return false;
      // Talk is only talk until somebody says that it is true.
      const isTalk = reads.NATURE_TALK.test(line) && !reads.NATURE_TRUE.test(line);
      if (isSpeech) return isThem(line) ? !isTalk && (isOne || reads.NATURE_ARE.test(before)) : isOne && reads.NATURE_OF.test(before);
      return !isTalk && (isOne || isThem(line));
    });
    if (saysSo || (night.beast && pieces.some(({ line }) => hasName(g, line, name) && hasName(g, line, night.beast) && reads.NATURE_CHANGE.test(line)))) found.push("the telling states a hidden identity that has not been found out");
  }
  return found;
}

function quietDeath(g, name) {
  const { S, ground } = g, one = S.people[name], b = ground.building(one.home);
  one.hurt = 4;
  shareWounds(g, name);
  (S.bodies ??= []).push({ about: name, at: ground.door(b), min: S.min, weight: 0, isTheirs: true, saw: [], found: { building: b.id, room: hall(g, b.id).room, yard: null, due: Math.floor(S.min / DAY) * DAY + 420, faction: g.factionOf(name), text: g.say("unseen.found", { about: name }) } });
}

export function speakOfNature(g, s, words, isAsked) {
  if (!isAsked || !g.S.night) return;
  const said = g.reads.fold(words ?? ""), { S } = g;
  const here = s.people.map((id) => s.ids[id].name).filter((n) => S.people[n].hurt < 3 && !g.person(n).beast && !isSleeping(g, n));
  for (const [name, night] of Object.entries(S.night)) {
    const r = recordOf(hiddenOf(g, name)?.id);
    if (!r) continue;
    const alone = here.length === 1 && here[0] === name;
    if (!alone && !hasName(g, said, name)) continue;
    if (alone && known(g, name) && g.reads.NATURE_PROMISE?.test(said) && night.promise == null && !night.spoken) {
      night.promise = S.min;
      g.note("done", g.say("nature.promise", { who: name }));
      S.deals.push({ with: name, what: g.say("nature.keep"), min: S.min, meant: true, keepsNature: true });
    } else if (alone && hasFaced(g, name, said) && g.reads.NATURE_THREAT?.test(said)) {
      night.isCornered = true;
      S.people[name].feel = -3;
    } else if (!/[?¿]/.test(said) && WORD(r.words).test(said) && !here.includes(name) && here.some((n) => g.castOf(n) === g.castOf(name)) && g.reads.NATURE_REPORT?.test(said) && !night.spoken) {
      if (!g.wonders.isBelieved && !proofsOf(g, night)) {
        g.receipts.push(g.say("nature.laugh"));
        const listener = here.find((n) => g.castOf(n) === g.castOf(name));
        S.people[listener].feel = Math.max(-3, (S.people[listener].feel ?? 0) - 1);
        continue;
      }
      const by = here.find((n) => g.castOf(n) === g.castOf(name)), home = g.ground.building(S.people[by].home);
      night.spoken = { min: S.min, at: g.ground.door(home), by };
      S.deals = S.deals.filter((d) => d.with !== name || !d.keepsNature);
      g.note("done", g.say("nature.spoken", { who: name }));
    }
  }
}

function wordOn(g, name, night, cast) {
  const { S } = g, one = S.people[name], word = night.spoken;
  if (word && !night.isBetrayed && hasWordFrom(g, name, word.at, word.min, word.min)) {
    night.isBetrayed = true;
    one.feel = Math.max(-3, (one.feel ?? 0) - 3);
    const { violence } = g.wonders;
    const living = cast.people.filter((p) => p.name !== name && S.people[p.name].hurt < 4);
    const friend = living.some((p) => isDearTo(g, p.name, name));
    if (!friend && living.length >= 2 && violence >= 8 && random(g.worldSeed, "natures betrayal", g.bound, cast.id)() < 0.5) quietDeath(g, name);
  }
  if (word && night.isBetrayed && !night.hasFled && one.hurt < 4 && g.wonders.violence >= 4 && !isAlong(S, name) && !isSeenAt(g, name, S.node) && !night.isAnimal) {
    const friend = cast.people.some((p) => p.name !== name && S.people[p.name].hurt < 4 && isDearTo(g, p.name, name));
    if (!friend) {
      const refuge = cast.buildings.find((b) => b.id !== one.home && b.ground !== "town");
      night.hasFled = true;
      one.leftFor = refuge?.id ?? one.home;
    }
  } else if (!word && night.promise != null && !night.hasKept && S.min >= night.promise + 7 * DAY) {
    night.hasKept = true;
    one.feel = Math.max(2, one.feel ?? 0);
    const promise = S.deals.find((d) => d.with === name && d.keepsNature);
    if (promise) promise.done = S.min;
  }
}

function hiddenDisposition(g, name) {
  const night = nightOf(g, name);
  if (!night) return "";
  if (night.isCornered) return " They resent the player threatening to expose them and will defend themselves if pressed.";
  if (night.isBetrayed) return " They are angry because the player spoke of their private life.";
  return "";
}

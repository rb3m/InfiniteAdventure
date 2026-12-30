// What the page is sent. Only what the player has seen, heard or been told: nothing hidden goes out.
import { moonTonight } from "./sky.mjs";
import { isSleeping, shownNature } from "./natures.mjs";
import { changeOf, facadeOf, fameOf, isConcealed } from "./fame.mjs";
import { lift } from "./hoard.mjs";
import { trapsView } from "./traps.mjs";
import { heightView } from "./climbing.mjs";
import { greatView } from "./great.mjs";
import { corners } from "../../walkable-tests/world/src/geometry.js";
import { contents, FLOOR, isLocked, isOpen } from "./holding.mjs";
import { asksView } from "./asks.mjs";
import { isAnimal, natureView } from "./own-nature.mjs";
import { isLamplit, hasLight, isDaylit } from "./delve.mjs";
import { far, worldOf } from "./ground.mjs";
import { centre } from "../../walkable-tests/world/src/sketch.js";
import { beside, hexOf, isHexName, reachOf } from "./wild.mjs";
import { armful, armsOf, heldBy, matchFor, POINTS, STATS, statOf, statWords } from "./fight.mjs";
import { visiblePeople } from "./tongues.mjs";
import { figureOf, SHADE } from "./looks.mjs";
import { isWith, whereIs } from "./people.mjs";
import { clock, isInReach, scene, strangerWords, WOUNDS } from "./scene.mjs";
import { sunOf } from "./sky.mjs";
import { bankHere, canPayOff, peaceOf, pence, shopsHere, shopView } from "./trade.mjs";
import { isBeset, makingView, ordersView } from "./making.mjs";
import { atHand, remedyOf, wouldHeal } from "./remedies.mjs";
import { lessonView, lockLook, skillsView } from "./skills.mjs";
import { factionsView, inBrief, insight, peoplesView } from "./standing.mjs";
import { folkNear } from "./casts.mjs";
import { isAlong, partyView } from "./party.mjs";
import { shownPeople } from "./peoples.mjs";
import { selfView } from "./self.mjs";
import { message } from "./words.mjs";
import { crossingHere, trekView } from "./trek.mjs";
import { passagesHere, zoneOf } from "./zones.mjs";

const AROUND = 260;
const round = (p) => p.map((v) => Math.round(v * 10) / 10);
const line = (points) => points.map(round);

/** The player's old map: land, water and roads, and whatever they have walked through since. */
const TRAIL = 200;
export function region(g, hasTrail = true) {
  const { recipe, ground } = g, { sketch } = ground.world, middle = (id) => centre(...id.split(",").map(Number)), here = g.spot();
  // Of a very long walk, only the nearer part is drawn.
  const walked = hasTrail ? [...g.S.wandered].sort((a, b) => far(middle(a), here) - far(middle(b), here)).slice(0, TRAIL) : [], trail = walked.map((id) => ground.plan(id)), outer = [...new Set(walked.flatMap((id) => [id, ...beside(id)]))].filter((id) => !ground.wild.isHome(id)).map((id) => ({ id, centre: middle(id), kind: ground.wild.kind(id) }));
  return {
    language: g.say.code, zone: zoneOf(g.S), names: g.language?.names ?? {}, name: recipe.region.name, sentence: recipe.region.sentence, title: g.story.title, closed: ground.closed, sun: sunOf(g), isWide: ground.isWide, hasPeaks: hasPeaks(ground), means: g.S.trek?.means ?? null, coin: g.trade ? { one: g.trade.coin.one, many: g.trade.coin.many } : null, choice: g.choice?.page ?? null,
    hexes: [...ground.hexes, ...outer].map((h) => ({ id: h.id, centre: round(h.centre), kind: h.kind, name: ground.kindOf(h).name })),
    creek: { name: recipe.region.creek.name, lines: [...(ground.isWide ? [] : sketch.creek), ...trail.flatMap((h) => h.creek)].map((c) => ({ width: c.width, points: line(c.points) })) },
    lakes: trail.filter((h) => h.pool).map((h) => ({ at: h.pool.at, r: h.pool.r })), roads: [...(ground.isWide ? [] : sketch.paths), ...trail.flatMap((h) => h.paths)].map((p) => ({ kind: p.cls, width: p.width, points: line(p.points), bridges: p.bridges.map((b) => ({ from: round(b.from), to: round(b.to), width: b.width })) })),
    exits: (ground.isWide || ground.closed ? [] : sketch.exits).map((e) => ({ at: round(e.at), to: e.to })), towns: trail.filter((h) => h.kind === "town").map((h) => ({ at: round(h.hub ?? h.centre), name: ground.kindOf(h).name })), town: { at: round(ground.hexes.find((h) => h.kind === "town").hub), name: recipe.kinds.town.name },
  };
}

function around(g) {
  const { S, ground } = g, at = g.spot(), isNear = (p) => far(p, at) < AROUND, near = ground.around(at), hexes = ground.hexesAround(at);
  // Houses far from the first region are only on the map while they are near, or once the player has been to them.
  const wild = new Map([...near.buildings.filter((b) => b.isWild), ...ground.delves, ...[...S.been, ...S.known.places].filter((id) => !ground.byId.has(id)).map((id) => ground.building(id)).filter(Boolean)].map((b) => [b.id, b])), all = [...ground.buildings, ...wild.values()].filter((b) => !isConcealed(g, b));
  return {
    buildings: all.filter((b) => S.seen.buildings.includes(b.id) || S.known.places.includes(b.id)).map((b) => {
      const noticed = S.marks.filter((m) => m.building === b.id && !m.room && m.noticed).map((m) => m.text);
      return { id: b.id, kind: ground.nameOf(b), isNotable: (b.isDelve ? S.been.includes(b.id) || S.known.places.includes(b.id) : b.isWild ? Boolean(b.town) && S.been.includes(b.id) : ground.ofKind(b.kind).length === 1) || noticed.length > 0, corners: corners(b).map(round), door: round(worldOf(b, [b.front.x, 0])), at: round(b.at), marks: noticed, isVisited: S.been.includes(b.id), minutes: ground.minutes(at, ground.door(b)) };
    }),
    places: near.places.filter((p) => S.seen.places.includes(p.id)).map((p) => ({ kind: p.kind, corners: corners(p).map(round), at: round(p.at), holds: p.holds.map((h) => ({ kind: h.kind, at: round(h.at), r: h.r })) })),
    yards: near.yards.filter((y) => S.seen.buildings.includes(y.id.split("/")[0])).map((y) => ({ corners: corners(y).map(round) })),
    tracks: hexes.flatMap((h) => h.built.tracks).map((t) => ({ width: t.width, points: line(t.points) })),
    scatter: hexes.flatMap((h) => h.built.scatter).filter((x) => isNear(x.at)).map((x) => ({ kind: x.kind, at: round(x.at), r: x.r })),
  };
}

/** The floor the player is on, showing only rooms they have been in. */
function inside(g) {
  const { S, ground } = g;
  if (!S.node.room) return null;
  const b = ground.building(S.node.room), here = ground.room(S.node.room), rooms = ground.rooms(b).filter((r) => r.floor === here.floor && S.seen.rooms.includes(r.id)), ids = rooms.map((r) => r.id);
  if (here.isDug) return mazeOf(g, b, here, rooms, ids);
  return {
    kind: b.kind, w: b.w, d: b.d, floor: { g: "Ground floor", u: "Upstairs", c: "Cellar" }[here.floor],
    rooms: rooms.map((r) => ({ kind: r.kind, isHere: r.id === here.id, rect: r.rect, furniture: r.furniture.map(({ kind, x, y, w, d }) => ({ kind, x, y, w, d })) })),
    doors: ground.links(b).filter((l) => l.at && l.floor === here.floor && l.ends.some((e) => ids.includes(e)) && (l.cls !== "concealed door" || S.found.includes(l.id))).map((l) => ({ kind: l.kind, at: l.at, upright: Boolean(l.upright) })),
    stairs: ground.links(b).filter((l) => l.cls === "stair" && l.ends.some((e) => ids.includes(e))).map((l) => ({ kind: l.kind, rect: l.rect })),
  };
}

/** One level of a dungeon as far as it is known, measured from the corner of what has been seen of it. */
function mazeOf({ ground, S }, b, here, rooms, ids) {
  const x0 = Math.min(...rooms.map((r) => r.rect.x)), y0 = Math.min(...rooms.map((r) => r.rect.y)), moved = (r) => ({ ...r, x: r.x - x0, y: r.y - y0 }), links = ground.links(b), sum = (list) => Math.max(...list);
  return {
    kind: b.kind, w: sum(rooms.map((r) => r.rect.x + r.rect.w)) - x0, d: sum(rooms.map((r) => r.rect.y + r.rect.d)) - y0, floor: `Level ${here.level}`,
    rooms: rooms.map((r) => ({ kind: r.kind, isHere: r.id === here.id, rect: moved(r.rect), furniture: r.furniture.map(({ kind, x, y, w, d }) => moved({ kind, x, y, w, d })) })),
    doors: links.filter((l) => l.at && l.floor === here.floor && l.ends.some((e) => ids.includes(e))).map((l) => ({ kind: l.kind, at: [l.at[0] - x0, l.at[1] - y0], upright: Boolean(l.upright) })),
    stairs: links.filter((l) => l.cls === "stair" && l.ends.some((e) => ids.includes(e))).map((l) => ({ kind: l.kind, rect: moved(l.rect) })),
  };
}

function personView(g, name, isHere) {
  const p = g.person(name), { S } = g, isKnown = S.known.people.includes(name), one = S.people[name], i = g.numberOf(name), people = visiblePeople(g, p), nature = shownNature(g, name);
  const detail = one.paleUntil > S.min ? g.say("nature.pale") : one.tornUntil > S.min ? g.say("nature.torn") : null;
  return {
    key: `n${i}`, ...(nature ? { nature } : {}), name: isKnown ? name : null, words: strangerWords(g, p), ...(people ? { people } : {}), role: isKnown ? g.roleOf(name) : null,
    faction: S.known.members.includes(name) ? g.factionOf(name) : null, ...(isHere && S.known.members.includes(name) ? { standing: inBrief(g, g.factionOf(name)) } : {}), portrait: `/portrait/${i}${one.hurt && isHere && !p.beast ? "-hurt" : ""}`, ...(p.beast ? { isBeast: true } : {}), ...partyView(g, name), ...(isHere && one.hurt && one.hurt < 4 ? { remedy: atHand(g, name, isBeset(g)) } : {}),
    state: isHere ? (one.hurt < 3 && isSleeping(g, name) ? "asleep" : ["", "bandaged", "badly hurt", "unconscious", "dead"][one.hurt]) : "", deals: S.deals.filter((d) => d.with === name).map((d) => d.what), ties: isKnown ? [...(S.known.bonds ?? []).filter((x) => x.of.includes(name)).map((x) => x.text), ...(nature ? [nature] : []), ...(isHere && detail ? [detail] : [])] : isHere && detail ? [detail] : [],
    ...(isHere && one.hurt < 3 && !isAlong(S, name) && (S.foe?.who === name || heldBy(S)) && S.coming?.who !== name ? { match: matchFor(g, name), arms: armsOf(g, name) } : {}),
  };
}

/** Which of the things carried could heal the player now, and why not if they cannot. What is only water is not told apart. */
const remediesView = (g) => [...new Set(g.S.carried)].filter((kind) => remedyOf(g, kind)).map((kind) => { const { no } = wouldHeal(g, kind, null, isBeset(g)); return { kind, why: no ? message(no) : null }; });

/** Who the player is. Until they have shared out their points, everything is middling. */
const sheet = (g) => ({ isChosen: Boolean(g.S.stats), points: POINTS, list: STATS.map((k) => ({ key: k, ...statWords(g, k), value: statOf(g, k), lift: lift(g, k), suggested: g.story.suggested?.[k] ?? POINTS / STATS.length })) });
/** Whoever is fighting the player, and whether money would settle it. */
function foeView(g) {
  const { S } = g;
  if (!S.foe) return null;
  const { key, name, words } = personView(g, S.foe.who, true);
  return { key, who: name ?? words, purse: !S.foe.isMine && canPayOff(g) ? (g.trade ? pence(g, peaceOf(g)) : g.story.money) : null };
}

/** Outdoors a door is just the building it belongs to. */
function shortDoor(g, s, t) { const b = g.ground.building(t.building), gap = far(g.ground.door(b), s.at); return message(gap < 4 ? "way.right-here" : "way.off", { place: g.shown(g.placeName(b)), n: Math.round(gap), where: { label: ["where", t.where] } }); }

/** Any other way out, as the page says it. */
function plainWay(g, { note }, t) { const { of, place, gap } = note ?? {}; return message(of ? `way.${of}` : "way.plain", { way: g.shown(t.kind), where: { label: ["where", t.where] }, ...(of ? { place: g.shown(place), n: gap } : {}) }); }

/** Whoever has come and not spoken yet. Somebody who only asked for a word apart is simply there. */
const waiting = (S) => (S.coming && !S.coming.hushed ? S.coming.who : null);

/** Where the player spoke of going, as a question or a no. A story saved before there were languages has it in plain words. */
const tripView = (trip, numberOf) => (trip ? { building: trip.building, ...(trip.passage ? { passage: trip.passage, how: trip.how } : {}), ...(trip.join ? { join: `n${numberOf(trip.join)}`, price: trip.price } : {}), canGo: trip.canGo, words: trip.line ? message(...trip.line) : trip.words } : null);

/** What there is to make ready with, where a crossing begins. */
function crossingView(g, s) {
  const c = crossingHere(g, s.indoors ? s.building : null); if (!c) return null; const { S } = g, own = c.means.find((m) => m.id === c.gear.means);
  return { name: c.name, kind: c.kind, place: c.place, days: c.days, food: c.gear.food, room: c.room, foodPrice: pence(g, c.foodPrice), most: Math.min(c.room, Math.floor((S.coins ?? 0) / c.foodPrice)), by: own ? g.shown(own.name) : null, means: c.means.filter((m) => !m.isBare && !m.isBuilt && m.id !== own?.id).map((m) => ({ id: m.id, name: g.shown(m.name), price: pence(g, m.price), canPay: (S.coins ?? 0) >= m.price })), built: c.means.filter((m) => m.isBuilt && m.id !== own?.id).map((m) => g.shown(m.name)) };
}

export function view(g) {
  const { S } = g, s = scene(g), w = g.weather();
  // Whoever is on their way has been heard, not seen, until a turn tells of them.
  const nature = natureView(g), asks = isAnimal(g) ? [] : asksView(g);
  const hereNames = s.people.map((id) => s.ids[id].name).filter((n) => n !== waiting(S));
  return {
    seed: S.seed, zone: zoneOf(S), passages: passagesHere(g, s.indoors ? s.building : null).map((p) => ({ id: p.id, words: message("passage.offer", { by: g.shown(p.by), place: p.name, sum: pence(g, p.fare), n: p.hours }), canPay: (S.coins ?? 0) >= p.fare })), trek: trekView(g), crossing: crossingView(g, s), wandered: S.wandered.length, turn: S.turn, clock: clock(S.min, g), moon: moonTonight(S.min), weather: { sky: w.sky, feel: w.feel }, wounds: WOUNDS[S.wounds], height: heightView(g), great: greatView(g),
    named: S.names, title: s.title, look: (s.building && s.indoors ? s.building.look : s.place?.look ?? (s.hex ? g.ground.kindOf(s.hex).look : "")), indoors: s.indoors,
    at: round(g.spot()), ways: s.ways.map((x) => { const t = s.ids[x.id]; return { id: x.id, kind: t.kind, text: t.building && !s.indoors && s.near && t.link.cls !== "gate" ? shortDoor(g, s, t) : plainWay(g, x, t), state: t.state, guarded: Boolean(t.guard) }; }),
    things: s.things.map((t) => t.replace(/^\w\d+: /, "")), water: Boolean(s.water), loose: s.loose.map((id) => s.ids[id].kind), offered: s.offered.map((id) => s.ids[id].kind), carried: [...S.carried], hasLight: !isAnimal(g) && hasLight(S), remedies: remediesView(g), purse: g.trade ? { n: S.coins, words: pence(g, S.coins) } : null, bank: g.trade?.bank ? { n: S.bank, words: pence(g, S.bank), what: g.trade.bank.what } : null,
    ...(nature ? { ownNature: nature } : {}), ...(asks.length ? { asks } : {}), self: selfView(g), ...(g.playerPeople ? { playerPeople: { ...shownPeople(g.playerPeople), tall: g.playerPeople.body.tall } } : {}), stats: sheet(g), skills: skillsView(g), held: isAnimal(g) ? null : heldBy(S), bulk: armful(g), foe: foeView(g),
    people: hereNames.map((n) => personView(g, n, true)), met: S.known.people.filter((n) => !hereNames.includes(n)).map((n) => personView(g, n, false)),
    factions: factionsView(g), insight: insight(g), ...(g.peoples ? { peoples: peoplesView(g) } : {}),
    map: around(g), inside: inside(g), hasNews: g.hasNews(), trip: tripView(S.trip, (n) => g.numberOf(n)), notice: S.notice ?? null, canUndo: g.past.length > 0, journal: [...S.journal].reverse(),
    story: S.story.map((t) => ({ n: t.n, action: t.action, telling: t.telling, place: t.place, can: t.can, ...(t.isAside ? { isAside: true } : {}), ...(t.isPrivateNature ? { isPrivateNature: true } : {}), ...(t.skill ? { skill: t.skill } : {}), clock: clock(t.min, g) })),
  };
}

// --- For the 3D view ---

/** The land for miles round as one coarse sheet of heights, or null where nothing in it stands high. `i` and `j` count steps of 500 m. */
const SHEET = 500, FAR = { cell: 70, out: 66 };
export function distant({ ground, spot }, i, j) {
  const at = [i * SHEET, j * SHEET], { wild } = ground, { cell, out } = FAR, n = out * 2 + 1, x0 = at[0] - out * cell, z0 = at[1] - out * cell;
  if (!hasPeaks(ground) || far(at, spot()) > LAND * 2) return null;
  // It never changes, and two people in one place ask for the same.
  const kept = (ground.sheets ??= new Map()), key = `${i},${j}`; if (kept.has(key)) return kept.get(key);
  const made = sheetOf(wild, x0, z0, cell, n); kept.set(key, made); if (kept.size > 6) kept.delete(kept.keys().next().value); return made;
}
function sheetOf(wild, x0, z0, cell, n) {
  let isAny = false; for (let a = 0; a < n && !isAny; a += 6) for (let b = 0; b < n && !isAny; b += 6) isAny = wild.peaks.range([x0 + a * cell, z0 + b * cell]) > 0;
  if (!isAny) return null;
  const h = []; for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) h.push(Math.round(wild.land([x0 + a * cell, z0 + b * cell])));
  return { x0, z0, cell, n, h };
}
const hasPeaks = (ground) => !ground.closed && !ground.isWide && !ground.wild.peaks.isNone;

const EYESHOT = 150, LAND = 900;

/** One hex as it looks from outside. Nothing hidden, no insides: only what anybody passing could see. */
export function land(g, id) {
  if (!isHexName(id) || far(centre(...id.split(",").map(Number)), g.spot()) > LAND) return null;
  const { ground, fame = null } = g; if ((ground.closed || ground.isWide) && !ground.wild.isHome(id)) return null;
  const hex = ground.hex(id), { built } = hex, near = (p) => far(p, hex.centre) < 330, close = ground.around(hex.centre), sheet = ground.heights.sheet(hex.centre), isWild = !ground.wild.isHome(id);
  return {
    id, ...(isWild && ground.wild.high(id).rise ? { isHigh: true } : {}), ...(changeOf(ground, fame, id) ? { rev: changeOf(ground, fame, id) } : {}), kind: hex.kind, centre: hex.centre, neighbours: beside(id).map((x) => ground.plan(x)).map((h) => ({ centre: h.centre, kind: h.kind })),
    pool: hex.pool ? { at: hex.pool.at, level: hex.pool.level, reach: reachOf(hex.pool) } : null, isShore: isWild && !ground.closed && sheet.h.some((h) => h < 40),
    buildings: [...built.buildings, ...(built.delves ?? [])].map((b) => {
      const { isHid, hasStand } = b.isDelve ? facadeOf(b, fame) : {};
      return { ...(isHid ? { form: "mound", isHid } : b.isDelve ? { form: b.form, walls: b.sort.walls, isOpen: Boolean(b.sort.isOpen), ...(hasStand ? { hasStand } : {}) } : {}), id: b.id, kind: isHid ? "overgrown mound" : b.kind, at: b.at, dir: b.dir, w: b.w, d: b.d, upper: Boolean(b.upper), front: { x: b.front.x, kind: isHid ? "" : b.front.kind }, back: b.back ? { x: b.back.x } : null };
    }),
    yards: built.yards.map(({ at, dir, w, d, gate }) => ({ at, dir, w, d, gate })),
    places: built.places.map((p) => ({ kind: p.kind, at: p.at, dir: p.dir, w: p.w, d: p.d, holds: p.holds.map(({ kind, at, r }) => ({ kind, at, r })) })),
    scatter: built.scatter.map((x) => [x.kind[0] === "t" && x.kind[1] === "r" ? 0 : x.kind[0] === "t" ? 1 : 2, ...round(x.at), x.r]),
    ways: close.ways.filter((w) => w.points.some(near)).map((w) => ({ road: w.cls === "road", width: w.width, points: line(w.points), bridges: w.bridges.map((b) => ({ from: b.from, to: b.to, width: b.width })) })),
    ground: sheet, ...(ground.hollow ? { walls: ground.hollow.walls(hex.centre) } : {}),
    creek: close.streams.filter((c) => c.points.some(near)).map((c) => ({ width: c.width, points: line(c.points) })),
  };
}

/** A spot a few paces off in the right direction. How far they have come is not the player's to know. */
const towards = (at, from) => { const d = far(at, from) || 1; return [at[0] + ((from[0] - at[0]) / d) * 16, at[1] + ((from[1] - at[1]) / d) * 16]; };

/** Whoever means to rob the player is nobody in particular until they speak. */
const shadow = (g) => ({ key: "shadow", name: null, words: g.say("shadow"), role: null, faction: null, portrait: "", state: "", deals: [] });

/** People in sight: those in the room, or out of doors and near enough to make out. */
function folk(g) {
  const { S } = g, at = g.spot();
  return folkNear(g, at).flatMap((p) => {
    const w = whereIs(g, p.name), isHere = isWith(g, w, S.node);
    if (!isHere && !(S.node.at && w?.at && far(w.at, at) < EYESHOT && g.ground.heights.sees(at, w.at, 1.7))) return [];
    const isComing = waiting(S) === p.name, isShadow = isComing && S.coming.ask.kind === "robbery", v = isShadow ? shadow(g) : personView(g, p.name, true);
    return [{ ...v, isMet: !isShadow && S.met.includes(p.name), faction: isComing ? null : v.faction, standing: isComing ? null : v.standing, figure: isShadow ? SHADE : figureOf(p, p.seed ?? S.seed, g.peoples), at: w.at ?? (w.yard ? g.ground.yard(w.yard).at : null), ...(S.flung?.name === p.name ? { flung: `${S.flung.turn}/${S.flung.n}${S.flung.isWet ? "/wet" : ""}` } : {}), isWalking: Boolean(w.isWalking), isHere, isComing, from: isComing && S.coming.from ? towards(at, S.coming.from) : null }];
  });
}

/** A piece that opens. What is in it is sent only while it stands open. */
function boxView(g, p) {
  const isUp = isOpen(g, p);
  return { hasLid: p.rule.hasLid, state: isUp ? "open" : isLocked(g, p) ? "locked" : "shut", ...(isLocked(g, p) && g.S.carried.includes(p.key) ? { hasKey: true } : {}), ...(isUp ? { things: contents(g, p) } : {}) };
}

/** The room the player is in, in the building's own axes: x along the front, y inwards. */
function room(g, s) {
  if (!s.room) return null;
  const { room: r, building: b } = s, links = g.ground.links(b);
  return {
    id: r.id, kind: r.kind, building: b.kind, floor: r.floor, ...(r.isDug ? { dug: { ...b.sort.walls, isLit: isDaylit(g, r), ...(isLamplit(g, r) ? { isLamplit: true } : {}), isMouth: r.isLit, isGreat: r.isGreat } } : {}), rect: r.rect, w: b.w, d: b.d, dir: b.dir,
    furniture: g.holding.inRoom(r.id).map((p, i) => { const { kind, x, y, w, d } = r.furniture[i]; return { kind, x, y, w, d, piece: p.id, look: g.looking(p.id), ...(p.rule ? { box: { ...boxView(g, p), ...(isLocked(g, p) && canPick(g, s, p.id) ? { canPick: true } : {}) } } : {}) }; }),
    ...(r.isDug ? { traps: trapsView(g) } : {}),
    base: { piece: `${r.id}#${FLOOR}`, look: g.looking(`${r.id}#${FLOOR}`) },
    ways: s.ways.map((x) => { const t = s.ids[x.id], l = links.find((q) => q.id === t.link.id); return { id: x.id, link: t.link.id, kind: t.kind, cls: t.link.cls, state: t.state, ...(t.link.isGap ? { isGap: true } : {}), ...(t.state === "locked" && canPick(g, s, t.link.id) ? { canPick: true } : {}), where: t.where, to: l.ends.some((e) => e.startsWith("ground:")) ? "outside" : null, isFront: l.id.endsWith("/front"), at: l.at ?? null, upright: Boolean(l.upright), rect: l.rect ?? null }; }),
  };
}

/** A walled yard, with its two ways out. */
function yardOf(g, s) {
  if (!g.S.node.yard) return null;
  const { at, dir, w, d } = g.ground.yard(g.S.node.yard);
  return { at, dir, w, d, ways: s.ways.map((x) => { const t = s.ids[x.id]; return { id: x.id, link: t.link.id, kind: t.kind, state: t.state, at: t.link.cls === "gate" ? t.link.at : worldOf(s.building, t.link.at) }; }) };
}

/** Everybody here the player can do business with: whoever sells, keeps money safe or gives lessons. */
function dealers(g, s) {
  const shops = shopsHere(g), banker = bankHere(g);
  return s.people.map((id) => s.ids[id].name).filter((n) => n !== waiting(g.S)).flatMap((name) => {
    const isShop = shops.includes(name), lessons = lessonView(g, name), orders = ordersView(g, name), isBank = name === banker;
    return isShop || isBank || lessons.length || orders.length ? [{ who: personView(g, name, true).key, isShop, ...(isShop ? shopView(g, name) : { wares: [], buys: [] }), lessons, orders, isBank }] : [];
  });
}
/** Whether the player could try a lock now. What would come of it is not theirs to know. */
const canPick = (g, s, id, way = null) => Boolean(g.skills) && (!way || isInReach(g, way)) && lockLook(g, s.dice, id).can;

/** The hexes the page may want next: the one the player is in and two rings round it. */
const nearHexes = (g) => { const fame = fameOf(g), id = hexOf(g.spot()).join(), ids = new Set([id, ...beside(id)]); for (const x of [...ids]) for (const y of beside(x)) ids.add(y); return [...ids].filter((x) => !(g.ground.closed || g.ground.isWide) || g.ground.wild.isHome(x)).map((x) => ({ id: x, rev: changeOf(g.ground, fame, x), centre: round(centre(...x.split(",").map(Number))) })); };

/** Everything the 3D page needs after a move, without the flat map. */
export function look(g) {
  const { map, inside: _, look: words, things, met, ...rest } = view(g), { S } = g, s = scene(g);
  return {
    ...rest, story: rest.story.slice(-12), hexes: nearHexes(g), key: S.key, yard: yardOf(g, s), words,
    promises: [...rest.people, ...met].flatMap((p) => p.deals.map((what) => ({ with: p.name ?? p.words, what }))),
    folk: folk(g), shops: dealers(g, s), making: makingView(g), room: room(g, s), isAwaited: Boolean(waiting(S) && S.coming.stage === 1),
    gates: S.node.at ? s.ways.filter((x) => s.ids[x.id].link.cls === "gate").map((x) => ({ id: x.id, link: s.ids[x.id].link.id, kind: s.ids[x.id].kind, state: s.ids[x.id].state, at: s.ids[x.id].link.at })) : [],
    doors: s.indoors ? [] : s.ways.filter((x) => s.ids[x.id].building && s.ids[x.id].link.cls !== "gate").map((x) => { const t = s.ids[x.id]; return { id: x.id, building: t.building, state: t.state, guarded: Boolean(t.guard), ...(t.state === "locked" && canPick(g, s, t.link.id, t) ? { canPick: true } : {}) }; }),
    mouths: s.indoors ? [] : s.ways.filter((x) => s.ids[x.id].link.cls === "tunnel").map((x) => ({ id: x.id, link: s.ids[x.id].link.id, kind: s.ids[x.id].kind, at: g.ground.around(g.spot()).tunnels.find((t) => s.ids[x.id].link.id.startsWith(t.of + "/")).points.at(-1) })),
    marks: map.buildings.filter((b) => b.marks.length).map((b) => ({ building: b.id, texts: b.marks, drawn: S.marks.filter((m) => m.building === b.id && !m.room && m.noticed).map((m) => m.as ?? m.text) })),
    known: map.buildings.filter((b) => b.isNotable && S.known.places.includes(b.id)).map((b) => ({ id: b.id, kind: b.kind, at: b.at })),
  };
}

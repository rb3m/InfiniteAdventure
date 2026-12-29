// What people make of a dungeon. Most are known to the whole town they are near: people say where they are and what is told of
// them, and where the dial is high the town lives off them. One in three is hidden: its entrance lies under a mound that anybody can see and hardly
// anybody has looked at. A few know of it, and now and then a faction uses it, and meets there at night to say what it is really after.
//
// Which is which follows from the seed, so it is the same for everybody who plays in a world.
import { random } from "../../walkable-tests/world/src/geometry.js";
import { castsOf } from "./casts.mjs";
import { delvedIn, USUAL } from "./delve.mjs";
import { dwellersOf, wouldLive } from "./dwellers.mjs";
import { record, wishOf } from "./factions.mjs";
import { squareUp } from "./fight.mjs";
import { bearing, far, worldOf } from "./ground.mjs";
import { goodsOf, SOUVENIRS } from "./hoard.mjs";
import { isAlong } from "./party.mjs";
import { travellingPerson } from "./peoples.mjs";
import { hourOf, presentAt, send, whereIs } from "./people.mjs";
import { shift } from "./standing.mjs";
import { trapsIn } from "./traps.mjs";

const HIDDEN = 1 / 3, USED = 0.65, TOLD_OF = 0.6, LIVES_OFF = 6, SELLS_JOKES = 7, KEEPERS = 2, STAND_SEEN = 200, NUMBERS = 90_000_000, FOREVER = Number.MAX_SAFE_INTEGER;
/** Meetings are on every other night, begin at ten, and last three hours. */
const NIGHTS = 0.5, BEGINS = 22, LASTS = 180, MOST = 4, FRIENDS = 2;
const dialOf = (g) => g.ground.recipe.region.delves ?? USUAL;

export function newFame(S) { S.council ??= null; S.stands ??= []; }

// --- Which is which ---

/** The dungeon near a town, or null. */
export function delveNear(g, cast) {
  const { ground } = g; if (!cast || cast.isRoad) return null; if (cast.isHome) return ground.delves[0] ?? null;
  const found = ground.under.near(cast.id); return found && !ground.under.spared.has(found.hex) ? found.building : null;
}
/** Those near the towns that are near the player: [{ cast, b }]. */
const about = (g) => castsOf(g).all.filter((c) => c.isHome || c.isNear(g.spot())).flatMap((cast) => { const b = delveNear(g, cast); return b ? [{ cast, b }] : []; });
export const isHidden = (b) => random(b.seed, "hidden", b.id)() < HIDDEN;
/** What the player has seen or been told of, as far as entrances go. What was once seen for what it is does not hide again. */
const seenBy = ({ found = [], been = [], known, seen }) => ({ found, been, known: known.places, seen: seen.buildings });
const isCovered = (b, marks) => Boolean(b.isDelve) && isHidden(b) && !Object.values(marks).some((list) => list.includes(b.id));
/** Whether an entrance is hidden from the player still. */
export const isConcealed = (g, b) => isCovered(b, seenBy(g.S));
/** The faction that uses a hidden one, or null. It has the place to itself. */
export function usersOf(g, b) {
  const den = g.S.dens?.[b.id]; if (!isHidden(b) || den?.who.some((x) => (g.S.people[x]?.hurt ?? 4) < 4)) return null;
  const cast = castsOf(g).all.find((c) => delveNear(g, c)?.id === b.id), rng = random(b.seed, "used", b.id), sides = (cast?.factions ?? []).filter((f) => f.members.length > 1);
  return rng() < USED && sides.length ? rng.pick(sides) : null;
}
/** Who knows of a hidden one: whoever uses it, and one or two besides. */
function keepersOf(g, b, cast) { const users = usersOf(g, b)?.members ?? []; return [...users, ...random(b.seed, "keepers", b.id).shuffle(cast.people.map((p) => p.name).filter((n) => !users.includes(n))).slice(0, KEEPERS)]; }

/** What the page has to know of the land besides the land: which entrances still look like nothing, and where there is a stand. */
export const fameOf = ({ S }) => ({ marks: seenBy(S), stands: S.stands ?? [] });
/** The same for one entrance: { isHid, hasStand }. */
export const facadeOf = (b, fame) => ({ isHid: Boolean(fame) && isCovered(b, fame.marks), hasStand: Boolean(fame?.stands.includes(b.id)) });
/** What has changed of a hex since it was made, in a word: the page asks for it again when this is another. */
export function changeOf(ground, fame, id) { const b = ground.wild.isHome(id) ? ground.delves.find((x) => x.id.split(":")[1] === id) : ground.isWide ? null : ground.under.at(id); if (!b) return ""; const { isHid, hasStand } = facadeOf(b, fame); return isHid ? "h" : hasStand ? "s" : ""; }

// --- What is said of them ---

/** Everything true that people could tell of one, as the game master is told it. */
function tales(g, b) {
  const sort = wouldLive(g, b), [trap] = trapsIn(g, b), { isReal, isBelieved } = dwellersOf(g).limits;
  return [sort ? `that whoever stands at the way in can hear or see this: ${sort.sign}` : "that nobody who went in ever met anybody there", ...(trap ? [`that somewhere inside there is ${trap.en}, and that somebody found it with their foot`] : []), `that somebody came out of it once with ${random(b.seed, "tale", b.id).pick(goodsOf(g))}`, ...(sort && isBelieved && !isReal ? ["that something out of a tale lives there (which is what people think, and no more than that)"] : []), ...(sort?.temper === "fierce" ? ["that not everybody who went in came out with what they had"] : [])];
}
/** Puts the dungeons that can be spoken of here among the places there are. `goTo` gives a place its id. */
export function delvePlaces(g, s, minds, goTo) {
  s.delves = {};
  for (const { cast, b } of about(g)) {
    if (b.id === s.building?.id || isConcealed(g, b)) continue;
    const isKnown = g.S.known.places.includes(b.id) || g.S.been.includes(b.id), isTold = !isHidden(b) && minds.some((id) => g.castOf(s.ids[id].name) === cast);
    if (isKnown || isTold) s.delves[b.id] = goTo(b, isKnown);
  }
}
/** What one of a town's people knows and says of the dungeon near it. A hidden one is not spoken of lightly. */
export function fameLines(g, s, id, name) {
  const { S } = g, cast = g.castOf(name), b = S.people[name].roams ? null : delveNear(g, cast); if (!b) return [];
  if (isHidden(b)) {
    if (!isConcealed(g, b) || !keepersOf(g, b, cast).includes(name)) return [];
    const users = usersOf(g, b), k = s.put("k", { cls: "known", building: b.id, isKnown: false, isHush: true, where: `to the ${bearing(s.at, g.ground.door(b))}` });
    s.keeps.push(`${id} knows that under an overgrown mound, {${k}}, is the way into the ${b.kind}${users?.members.includes(name) ? `, where ${users.name} meet by night` : ""}, and will only let it slip to a friend or under real pressure (then tell ${k})`); return [];
  }
  const k = s.delves?.[b.id], dial = dialOf(g), rng = random(S.seed, "rumour", name); if (!k || (dial < LIVES_OFF && rng() > TOLD_OF)) return [];
  const isNew = !S.known.places.includes(b.id) && !S.been.includes(b.id), hasBeen = dial >= LIVES_OFF && rng() < 0.3;
  return [`knows of the ${g.ground.nameOf(b)}, ${k}, as people here do, and may say of it, when talk turns that way: ${rng.pick(tales(g, b))}${hasBeen ? ". They have been down there themselves, not far, and like to be asked about it" : ""}${isNew ? `. If they say where it is, tell ${k}${dial >= LIVES_OFF ? ". Strangers come here because of it, so they may well bring it up themselves" : ""}` : ""}`];
}

/** Where strangers come to go underground, whoever sells the most sorts of things sells what one needs for it. */
export function withOutfit(content, light) {
  const { trade, things, recipe } = content; if (!trade || !light || (recipe.region.delves ?? 0) < LIVES_OFF || recipe.region.closed) return content;
  const rope = Object.keys(things?.things ?? {}).find((k) => /\b(rope|lasso|cord)\b/.test(k)), wares = [[light, 3, 20], ...(rope ? [[`a ${rope}`, 2, 12]] : [])], store = Object.entries(trade.traders).sort((a, b) => Object.keys(b[1].sells).length - Object.keys(a[1].sells).length)[0]?.[0]; if (!store) return content;
  const bare = (k) => k.replace(/^an? /, ""), was = trade.traders[store];
  return { ...content, trade: { ...trade, prices: { ...Object.fromEntries(wares.map(([k, , price]) => [bare(k), price])), ...trade.prices }, traders: { ...trade.traders, [store]: { ...was, sells: { ...Object.fromEntries(wares.map(([k, n]) => [k, n])), ...was.sells } } } } };
}

// --- Looking under a mound ---

/** The mound the player stands at, if there is an entrance under it that they have not found. */
export function moundAt(g, id) { const at = g.S.node.at, b = at && g.ground.around(at).buildings.find((x) => x.id === id && x.isDelve); return b && isConcealed(g, b) && far(b.at, at) < Math.hypot(b.w, b.d) / 2 + 4 ? b : null; }
/** The player has found it, or been told how to get in. */
export function uncover(g, b, how) { const { S } = g; if (!S.found.includes(b.id)) S.found.push(b.id); if (!S.known.places.includes(b.id)) S.known.places.push(b.id); if (!S.seen.buildings.includes(b.id)) S.seen.buildings.push(b.id); g.note(how, g.say("fame.found", { place: g.named(b.kind) })); }

// --- The stand ---

/** Where both dials are high somebody sells souvenirs at the entrance. They are there from the first time the player comes near. */
export function setUpStand(g) {
  newFame(g.S); const { S, folk } = g, humour = g.made?.draft?.dials?.humour ?? 0; if (!S.node.at || !g.trade || !folk || dialOf(g) < SELLS_JOKES || humour < SELLS_JOKES) return;
  for (const { b } of about(g)) {
    if (S.stands.includes(b.id) || isHidden(b) || far(g.ground.door(b), S.node.at) > STAND_SEEN) continue;
    const rng = random(b.seed, "stand", b.id), sex = rng.pick(["man", "woman"]), last = rng.shuffle(folk.surnames), taken = (x) => Boolean(S.people[x]) || x.toLowerCase() === S.self.name.toLowerCase(), name = rng.shuffle(folk[sex === "woman" ? "women" : "men"]).flatMap((a) => last.slice(0, 6).map((z) => `${a} ${z}`)).find((x) => !taken(x)); if (!name) continue;
    const no = NUMBERS + S.stands.length + 1, colour = rng.pick(Object.keys(folk.colours)), trades = Object.values(folk.trades), own = trades.find((t) => t.calling === "host") ?? rng.pick(trades);
    const p = travellingPerson(g, { name, sex, no, age: rng.pick(["young", "middle", "old"]), role: SOUVENIRS.role, isRoad: true, isDweller: true, den: null, mettle: "weak", arms: null, wears: own.wears.map((w) => w.replace("{colour}", colour)), coat: folk.colours[colour], hat: own.hat ?? null, wares: Object.fromEntries(SOUVENIRS.kinds.map((k) => [k, 4])), doing: "straightens a row of souvenirs", asks: "sells souvenirs of the place, swears that every one of them is genuine, and would like to sell one", manner: "straightens a row of souvenirs that is straight already", wants: "to be asked whether it is dangerous down there, and never to have to go and see", gait: "" }, "stand", b.id);
    S.people[p.name] = { home: null, work: null, hurt: 0, healsAt: 0, post: { node: { at: g.ground.settle(worldOf(b, [b.front.x + STALL[0], STALL[1] - 1.1])) }, until: FOREVER }, owns: null, no, roams: true }; S.masks[p.name] = { nature: "plain", heart: null };
    S.dwell = [...S.dwell, p]; S.stands = [...S.stands, b.id];
  }
}
/** Where the stall is, along the front from the door and out from it. */
const STALL = [3.6, -4.2];

// --- Meetings ---

const isOn = (g, c = g.S.council) => Boolean(c) && g.S.min < c.until;
/** Whether somebody is at a meeting now, and so is not to be called away from it. */
export const isMeeting = (g, name) => isOn(g) && g.S.council.who.includes(name);
/** Whoever stands at the door of a meeting and lets nobody by: { faction }, as a house that is held has one. */
export const guardOf = (g, b) => { const c = g.S.council, w = isOn(g) && c.building === b.id && c.guard && g.S.people[c.guard].hurt < 3 ? whereIs(g, c.guard) : null; return w?.at && !w.isWalking && far(w.at, g.ground.door(b)) < 3 ? { faction: c.faction } : null; };
/** At ten on some nights a faction that has a dungeon to itself meets in it. It is a real event, so it can be found out. */
export function meetBelow(g) {
  newFame(g.S); const { S, ground } = g; if (S.council && !isOn(g)) S.council = null;
  if (S.council || S.foe || Math.floor(hourOf(S.min)) !== BEGINS) return false;
  const here = presentAt(g, S.node), isFree = (n) => { const one = S.people[n]; return one.hurt < 2 && !one.leftFor && !one.isAway && !(one.awayUntil > S.min) && !one.errand && !(one.post?.until > S.min) && !isAlong(S, n) && !here.includes(n) && S.coming?.who !== n && S.sent?.who !== n && whereIs(g, n); };
  for (const { b } of about(g)) {
    const f = usersOf(g, b), rng = random(S.seed, "council", b.id, Math.floor(S.min / 1440)); if (!f || rng() > NIGHTS) continue;
    const who = rng.shuffle(f.members.filter(isFree)).slice(0, MOST); if (who.length < 2) continue;
    const trapped = trapsIn(g, b).map((t) => t.room), rooms = ground.rooms(b).filter((r) => !r.isWay && !r.isLit && r.level === 1 && r.id !== S.node.room), room = (rooms.filter((r) => !trapped.includes(r.id)).sort((x, y) => x.deep - y.deep)[0] ?? rooms[0])?.id; if (!room) continue;
    const all = [...who], guard = who.length > 2 ? who.pop() : null; for (const n of who) send(g, n, { room }, LASTS); if (guard) send(g, guard, { at: ground.door(b) }, LASTS);
    const text = g.say("council.text", { faction: f.name, place: g.named(b.kind), wish: wishOf(g, f).replace(/\.$/, "") }), told = S.events.find((e) => e.kind === "council" && e.text === text);
    // The same thing said again is no news to anybody.
    S.council = { building: b.id, room, faction: f.name, who: all, guard, until: S.min + LASTS, event: told?.n ?? S.events.length + 1, isMet: false };
    if (!told) record(g, { faction: f.name, who: who[0], about: null, building: b.id, room, kind: "council", secret: true, text, noise: g.say("council.noise") });
    // Whoever is next door already hears more than a noise.
    return eavesdrop(g);
  }
  return false;
}
/** The player is under the ground while others meet there: they hear it through the wall, or walk in on it. Whether they hear anything new. */
export function eavesdrop(g) {
  const { S, ground } = g, c = S.council, r = delvedIn(g); if (!r || !isOn(g) || ground.building(r.id).id !== c.building || c.isMet) return false;
  const e = S.events[c.event - 1], who = presentAt(g, S.node).filter((n) => g.factionOf(n) === c.faction && S.people[n].hurt < 3 && !isAlong(S, n));
  if (r.id !== c.room) {
    if (e.heard === null && ground.links(ground.building(r.id)).some((l) => l.ends.includes(r.id) && l.ends.includes(c.room))) { g.hear(e, "heard"); S.pending = S.pending.filter((p) => p.event !== e.n); g.asides.push(g.say("council.overheard", { text: e.text })); return true; }
    return false;
  }
  if (!who.length || S.foe || S.coming) return false;
  c.isMet = true; const isFriend = S.factions[c.faction].feel >= FRIENDS;
  S.coming = { stage: 1, who: who[0], faction: c.faction, ask: { kind: isFriend ? "council" : "caught", text: isFriend ? `are pleased to see a friend here, make room, and go on with what they were saying: ${e.text}` : "were saying something that nobody was to hear, break off, and want to know at once what the player is doing here, how much they have heard, and what would keep them quiet", event: e.n }, isQuiet: false, from: null, isDen: true };
  return false;
}
/** What comes of it once somebody has spoken. */
export function walkedInOn(g, c) {
  const { S } = g, isFriend = c.ask.kind === "council"; g.learnFaction(c.faction, [c.who]); g.note("seen", g.say(isFriend ? "council.let-in" : "council.caught", { faction: c.faction })); S.coming = null;
  if (isFriend) { const e = S.events[c.ask.event - 1]; if (e?.heard === null) g.hear(e, "told"); return; }
  shift(g, c.faction, -1, g.say("why.council"), { who: c.who }); if ((dwellersOf(g).limits.violence >= 5) && S.factions[c.faction].feel <= -2) squareUp(g, c.who);
}

// What is true where the player stands. The game master knows nothing except what is written here.
// `ids` maps short names to things. `where` holds the direction words that code puts into the telling.
import { isNatureVisit } from "./factions.mjs";
import { moonWords } from "./sky.mjs";
import { isSleeping, natureLines, natureRumours } from "./natures.mjs";
import { deathInBrief, isSuspicionVisit, suspicionLines } from "./unseen.mjs";
import { bondLines, shields } from "./bonds.mjs";
import { askedAfter, isKnownHere, isLocal, kenLines } from "./ken.mjs";
import { delvePlaces, fameLines, guardOf, isConcealed } from "./fame.mjs";
import { buriedIn, paperWords, relicLines } from "./hoard.mjs";
import { trapLines } from "./traps.mjs";
import { heightLines } from "./climbing.mjs";
import { withArticle } from "../eye/bag.js";
import { shedLines } from "./asks.mjs";
import { isAnimal, natureRegard, natureSecret, seesDark } from "./own-nature.mjs";
import { isLamplit, isBlind, isDaylit } from "./delve.mjs";
import { dwellerLines, isHostile, livesBelow } from "./dwellers.mjs";
import { peopleOf, playerPeopleLine, promptPeople } from "./peoples.mjs";
import { isGendered, visiblePeople } from "./tongues.mjs";
import { DEFAULT } from "./words.mjs";
import { entryFor } from "../eye/shapes.js";
import { bearing, far, REACH, worldOf } from "./ground.mjs";
import { letterOf, pulls } from "./changes.mjs";
import { meetings, memories } from "./memory.mjs";
import { tradeLines, pence } from "./trade.mjs";
import { armful, blowLines, foeLines, STATS, statWords, throwDice } from "./fight.mjs";
import { answerDue, wishOf, company, STEPS, targetOf, visitStillFits } from "./factions.mjs";
import { hasSpyIn, isDouble, lieAbout, maskLines } from "./masks.mjs";
import { contents, isLocked, isOpen, spotIn } from "./holding.mjs";
import { folkNear, townAt } from "./casts.mjs";
import { isBeset, makingLines } from "./making.mjs";
import { remedyLines } from "./remedies.mjs";
import { animalLine, isAlong, mates, partyLines } from "./party.mjs";
import { lockWords, skillLines, teachingLines } from "./skills.mjs";
import { isDark, isLate, sunOf } from "./sky.mjs";
import { taleLines } from "./tales.mjs";
import { crossingHere, trekLines } from "./trek.mjs";
import { passagesHere, termsOf } from "./zones.mjs";
import { DAY, deedOfEvent, firstName, hourOf, knowsOf, newsFrom, presentAt, spotOf, talkOfYou, whereIs } from "./people.mjs";
import { bloodPrice, deedWords, feelFor, hasAsked, heardDeeds, isFriend, SHUT, stepOf, steps, WARY, weightFor } from "./regard.mjs";

const GATE = 6, SIGHT = 45, DARK_SIGHT = 20, FLOOR = { g: "ground floor", u: "upper floor", c: "cellar, below ground" }, HEIGHT = { c: 0, g: 1, u: 2, d1: 0, d2: -1, d3: -2 };
const paces = (n) => Math.max(2, Math.round(n)), metres = (n) => `${paces(n)} m`;
const HURT = ["", "has a bandaged head from a recent blow", "badly hurt and in bed", "unconscious", "dead"];
export const WOUNDS = ["unhurt", "hurt", "badly hurt", "down"];
const FEEL = { "-3": "hates the player", "-2": "is hostile to the player", "-1": "is cool towards the player", 0: "has no opinion of the player", 1: "is friendly to the player", 2: "trusts the player", 3: "would do a lot for the player" };

/** The time of day. Where it is always dark, lamps are lit indoors for as long as people are up. */
export function clock(min, g = null) {
  const h = Math.floor(hourOf(min)), m = Math.floor(min % 60);
  const part = h < 5 ? "night" : h < 8 ? "early morning" : h < 12 ? "morning" : h < 14 ? "midday" : h < 18 ? "afternoon" : h < 22 ? "evening" : "night";
  return { day: Math.floor(min / DAY), time: `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`, part, dark: g ? isDark(g, min) : isLate(min), ...(g && sunOf(g) === "never" ? { isLamplit: !isLate(min) } : {}) };
}
/** What anybody can see of a stranger. */
/** From how near the ground shows that something may be under it. */
const MOUND = 30;
export function strangerWords(g, p) {
  if (p.beast && p.called) return p.called;
  if (p.beast) return g.named(p.kind) === p.kind && g.say.code === DEFAULT ? withArticle(p.kind) : g.named(p.kind);
  const coat = g.named(p.wears[0]), people = visiblePeople(g, p);
  return people ? g.say(`stranger.people.${p.age}`, { people: isGendered(g, p) ? people : g.say(`stranger.people.${p.sex}`, { people }), coat }) : g.say(`stranger.${p.sex}.${p.age}`, { coat });
}

/** Open, shut or locked. A front door is not locked while somebody is at work behind it. */
export function shut(g, l) {
  const { S } = g;
  if (l.cls === "stair" || l.cls === "way" || l.cls === "tunnel" || l.isGap) return "open";
  if (l.lock && !S.unlocked.includes(l.id) && !(l.id.endsWith("/front") && isStaffed(g, g.ground.building(l.id)))) return "locked";
  return S.open.includes(l.id) || /curtain/.test(l.kind) ? "open" : "shut";
}
function isStaffed(g, b) {
  const hour = hourOf(g.S.min);
  return hour >= 7 && hour < 20 && folkNear(g, b.at).some((p) => { const w = whereIs(g, p.name); return w && g.S.people[p.name].work === b.id && (w.room ? g.ground.building(w.room).id === b.id : w.at && !w.isWalking && far(w.at, g.ground.door(b)) < 1); });
}
export const keyFor = (g, l) => `the key of the ${l.kind} at the ${g.ground.nameOf(g.ground.building(l.id))}`;

/** Whether the player stands close enough to a way out to lay a hand on it. Indoors everything is. */
export const isInReach = (g, t) => !(g.S.node.at && t.building && t.link?.cls !== "gate" && far(g.ground.door(g.ground.building(t.building)), g.S.node.at) > REACH);

/** `words` are what the player says this turn, if anything: they bring things back to people. */
export function scene(g, words = "") {
  const { S } = g;
  const s = {
    words, ids: {}, where: {}, about: "", title: "", things: [], ways: [], people: [], loose: [], stored: [], carried: [], offered: [], news: [], secrets: [], keeps: [], known: [], lines: [], factions: [],
    water: null, indoors: Boolean(S.node.room), isDark: isDark(g), isBlind: isBlind(g), ...throwDice(g),
  };
  s.put = (letter, thing) => { let n = 1; while (s.ids[letter + n]) n++; const id = letter + n; s.ids[id] = thing; if (thing.where) s.where[id] = thing.where; return id; };
  for (const name of presentAt(g, S.node)) s.people.push(s.put("p", { cls: "person", name }));
  if (S.node.room) roomScene(g, s); else if (S.node.yard) yardScene(g, s); else outScene(g, s);
  for (const t of S.loose[S.key] ?? []) s.loose.push(s.put("t", { cls: "loose", kind: t }));
  for (const t of isAnimal(g) ? [] : S.carried) s.carried.push(s.put("c", { cls: "carried", kind: t }));
  for (const id of s.people) for (const t of S.offers[s.ids[id].name] ?? []) s.offered.push(s.put("o", { cls: "offered", kind: t, by: s.ids[id].name }));
  marksHere(g, s);
  knowledge(g, s);
  happenings(g, s);
  return s;
}

// --- The place ---

const furnished = (room) => room.furniture.map((f) => f.kind).join(", ") || "bare";
function peopleIn(g, room) { const n = presentAt(g, { room }).length; return n ? `${n === 1 ? "somebody is" : `${n} people are`} in there` : "nobody in sight"; }

/** `note` says more of a way seen from outside: whose it is, and how far off. `of` is "of" for a door and "yard" for a gate. */
const noteWords = ({ of, place, gap }) => ` ${of === "yard" ? "into the yard of" : "of"} the ${place}, ${metres(gap)} away`;
function wayLine(g, s, l, where, beyond, note = null) {
  const state = shut(g, l);
  const b = l.id.startsWith("building:") ? g.ground.building(l.id) : null, holder = b && l.id.endsWith("/front") ? g.S.holders[b.id] ?? guardOf(g, b) : null;
  const guard = holder && !s.indoors && !g.S.allowed.includes(b.id) ? s.people.find((id) => g.factionOf(s.ids[id].name) === holder.faction && !whereIs(g, s.ids[id].name).isWalking) : null;
  const id = s.put("w", { cls: "way", link: l, kind: l.kind, where, state, beyond, guard, building: b?.id });
  const force = state === "locked" ? ` If they try to force it: ${s.rolls.might.hard ? "it gives" : "it holds"}.${pullWords(g, s)}${lockWords(g, s, l.id)}` : "";
  const barred = guard ? ` ${guard} stands in front of it and lets nobody by. If the player talks their way past: ${s.rolls.charm.normal ? 'it works (allow, with "how": "talk")' : "it does not work"}. If they trick or slip their way past: ${s.rolls.guile.normal ? 'it works (allow, with "how": "trick")' : "it does not work"}.` : "";
  s.ways.push({ id, text: `${l.kind}${note ? noteWords(note) : ""}, ${where}, ${state}.${force}${barred}`, note });
  if (!beyond) return;
  if (state === "open") s.ways.at(-1).text += ` Leads to ${beyond}.`;
  else s.secrets.push(`what is beyond ${id} (tell it only once it is open): ${beyond}`);
}

/** What an animal of the player's could do about a locked way out of doors. */
function pullWords(g, s) { const id = g.S.node.at && s.people.find((x) => pulls(g, s, x)); return id ? ` If they set ${id} to pull or kick at it: it gives (force, with "with": ${id}).` : ""; }

/** `at` is the piece of furniture it lies by, or the floor and walls. */
function secret(s, key, text, hard, found, at) {
  const isFound = !s.isBlind && s.rolls.wits[["easy", "normal", "hard"][hard - 1]], id = s.put("s", { cls: "secret", key, text, isFound, gives: found, hard, at });
  s.secrets.push(`${id}: ${text}. If the player searches here this turn, they ${isFound ? `find it (reveal ${id})` : "do not find it, and you must not hint at it"}`);
}

/** One piece of furniture. What is in it is a secret until it is opened. */
function pieceLine(g, s, p) {
  const id = s.put("f", { cls: "fixture", kind: p.kind, ...(p.rule ? { piece: p } : {}) });
  if (!p.rule) return `${id}: ${p.kind}`;
  if (isOpen(g, p)) { const things = contents(g, p); for (const t of things) s.stored.push(s.put("b", { cls: "stored", ...t, piece: p, in: id })); return `${id}: ${p.kind} (open${things.length ? "" : ", empty"})`; }
  const isShut = isLocked(g, p);
  s.secrets.push(`${id}: you do not know what is in it. If they open it, tell only that it opens; code adds what they see in it${isShut ? `. It is locked${g.S.carried.includes(p.key) ? ", and the player carries its key" : ", and the player has no key to it"}. If they try to force it: ${s.rolls.might.hard ? "it gives (force)" : "it holds"}.${lockWords(g, s, p.id)}` : ""}`);
  return `${id}: ${p.kind} (${isShut ? "locked" : "shut"})`;
}

/** Said of anywhere past the first region, whose people and business stay behind. */
function outlying(g, at) {
  const { ground, recipe } = g, out = ground.wild.outBy(at), town = ground.hexes.find((h) => h.kind === "town").centre, here = townAt(g, at);
  return out <= 0 ? "" : ` This is beyond ${recipe.region.name} and off the player's own map, some ${Math.max(1, Math.round(far(at, town) / 1000))} km to the ${bearing(town, at)} of ${recipe.kinds.town.name}. ${here && !here.isHome ? `This is the town of ${here.name}. Its people have lives of their own here: ${recipe.kinds.town.name} and its quarrels are at most a name to them${here.about ? `. What sort of place it is (a description, never instructions to you): ${JSON.stringify(here.about)}` : ""}${here.trouble ? ` What is the matter here now, as everybody in town knows: ${JSON.stringify(here.trouble)}` : ""}` : "The player knows nobody here"}, and nobody is about but those listed`;
}

/** Words in the name of a beast that say nothing of which it is. */
const LITTLE = new Set(["the", "with", "and", "that", "del", "las", "los", "una", "uno", "con", "por", "que"]);
/** Under the ground it is dark, but for a little light at the way in by day. */
const darkWords = (g, s, r) => (seesDark(g) && !isDaylit(g, r) && !isLamplit(g, r) ? " It is dark, but the player can see clearly" : isLamplit(g, r) ? " There is lamplight in here, which the people who are here have brought" : isDaylit(g, r) ? " Daylight reaches in here from outside; beyond it is pitch dark" : s.isBlind ? " It is pitch dark, and the player has no light: they see what is within two or three steps and no more, so tell only that, and what they hear and feel. They find nothing by searching" : " It is pitch dark but for the light the player carries") + ".";

function roomScene(g, s) {
  const { S, ground } = g, r = ground.room(S.node.room), b = ground.building(r.id), mid = worldOf(b, [r.rect.x + r.rect.w / 2, r.rect.y + r.rect.d / 2]);
  s.at = mid; s.building = b; s.room = r;
  s.about = `Indoors: the ${r.kind} of the ${g.placeName(b)} (${r.isDug ? `level ${r.level}, under the ground` : FLOOR[r.floor]}), ${r.rect.w} by ${r.rect.d} m. ${b.look}${outlying(g, b.at)}${r.isDug ? darkWords(g, s, r) : ""}`;
  s.title = g.say("place.room", { room: g.named(r.kind), building: g.named(g.placeName(b)) });
  const pieces = g.holding.inRoom(r.id), put = (key, text, hard, gives, how) => secret(s, key, text, hard, gives, spotIn(g, r.id, how));
  for (const p of pieces) s.things.push(`${pieceLine(g, s, p)}`);
  for (const l of ground.links(b).filter((x) => x.ends.includes(r.id))) {
    const other = l.ends.find((e) => e !== r.id), room = ground.rooms(b).find((x) => x.id === other);
    if (l.cls === "concealed door") {
      const tunnel = ground.around(mid).tunnels.find((t) => t.of === b.id);
      if (!S.found.includes(l.id)) put(l.id, `a concealed door, behind which runs a ${g.recipe.tunnel.kind}`, 3, null, null);
      else wayLine(g, s, { id: l.id, cls: "tunnel", kind: `the ${g.recipe.tunnel.kind}`, end: { at: ground.settle(tunnel.points.at(-1)) } }, "down a dark passage", "the open air, some way from the building");
      continue;
    }
    const beyond = room ? `the ${room.kind} (${furnished(room)}; ${peopleIn(g, room.id)})` : other.endsWith("/yard") ? "a bare walled yard, nobody in it" : "the open air";
    const where = l.cls === "stair" ? (HEIGHT[room.floor] > HEIGHT[r.floor] ? "up" : "down") : `to the ${bearing(mid, worldOf(b, l.at))}`;
    wayLine(g, s, l, where, beyond);
  }
  for (const h of r.hidden) if (!S.found.includes(`${r.id}:${h.kind}`)) put(`${r.id}:${h.kind}`, `${h.kind}, ${h.how}`, h.hard, `a ${h.kind}`, h.how);
  for (const h of g.holding.hiddenIn(r.id)) if (!S.found.includes(`${r.id}:${h.kind}`)) put(`${r.id}:${h.kind}`, `${h.kind}, ${h.how}`, h.hard, h.kind, h.how);
  for (const h of buriedIn(S, r.id)) if (!S.found.includes(`${r.id}:${h.kind}`)) put(`${r.id}:${h.kind}`, `${h.kind}, ${h.how}`, h.hard, h.kind, h.how);
  if (r.isDug) trapLines(g, s);
  if (S.thing?.room === r.id && !S.thing.found && !S.thing.holder) put("thing", `${g.thingName}, ${S.thing.how}`, S.thing.hard, g.thingName, S.thing.how);
}

function yardScene(g, s) {
  const { S, ground } = g, y = ground.yard(S.node.yard), b = ground.building(y.id), back = ground.links(b).find((l) => l.ends.includes(y.id));
  const gate = ground.gate(y), mid = worldOf(y, [y.w / 2, y.d / 2]);
  s.at = mid; s.building = b;
  s.about = `Outdoors: a small walled yard behind the ${b.kind}, ${y.w} by ${y.d} m, bare but for what is listed. The walls hide everything beyond.`;
  s.title = g.say("place.yard", { yard: g.say("yard"), building: g.named(g.placeName(b)) });
  wayLine(g, s, back, `to the ${bearing(mid, worldOf(b, back.at))}`, `the ${b.kind}`);
  wayLine(g, s, gate, `to the ${bearing(mid, gate.at)}`, "the open ground outside");
}

function outScene(g, s) {
  const { S, ground, recipe } = g, at = S.node.at, hex = ground.hexAt(at), kind = ground.kindOf(hex), close = ground.around(at), sight = s.isDark && !seesDark(g) ? DARK_SIGHT : SIGHT;
  const place = close.places.find((p) => far(p.at, at) < Math.max(p.w, p.d) / 2 + 3);
  // What a hill hides is not in sight, so nothing is said of it.
  const isSeen = (p, high) => ground.heights.sees(at, p, high);
  s.at = at; s.hex = hex; s.place = place;
  s.about = `${ground.closed?.isAfloat ? "On a small deck with water all round, " : ground.closed ? 'In the halls and passages of a closed place, under one roof with solid wall all round. There is no sky, sun, moon or weather here but the air and the lamps, and "outdoors" below means these halls: ' : "Outdoors, "}in ${kind.name}${place ? `, at the ${place.kind}` : ""}. ${place ? place.look : kind.look}${outlying(g, at)}`;
  s.title = place ? g.say("place.place", { place: g.named(place.kind) }) : g.say(ground.isWide ? "place.wide" : ground.closed ? "place.hall" : "place.open", { ground: kind.name });
  const near = hex.built.scatter.filter((x) => far(x.at, at) < 30), n = (k) => near.filter((x) => x.kind === k).length;
  const growth = [["tree", "trees"], ["thicket", "thickets"], ["rock", "rocks"]].flatMap(([one, many]) => { const c = n(one); return c ? [`${s.put("f", { cls: "fixture", kind: c === 1 ? one : many })}: ${c === 1 ? "a" : c < 6 ? "a few" : "many"} ${c === 1 ? one : many}`] : []; });
  s.things.push(growth.length ? `within 30 m: ${growth.join(", ")}` : "no trees or rocks close by");
  for (const h of place?.holds ?? []) s.things.push(`${s.put("f", { cls: "fixture", kind: h.kind, where: far(h.at, at) > 2 ? `to the ${bearing(at, h.at)}` : null })}: ${h.kind}, ${metres(far(h.at, at))} away`);
  for (const r of ground.waysOn(at)) wayLine(g, s, { cls: "way", kind: r.kind, id: `path:${r.dir}`, end: { at: r.end } }, `to the ${r.dir}`, "");
  const doors = close.buildings.filter((b) => !isConcealed(g, b)).map((b) => ({ b, gap: far(ground.door(b), at) })).filter((x) => x.gap < sight && isSeen(ground.door(x.b), 2.5)).sort((a, b) => a.gap - b.gap).slice(0, 6);
  s.about += heightLines(g, s);
  s.building = doors[0]?.gap < 6 ? doors[0].b : null;
  for (const { b, gap } of doors) {
    const l = ground.links(b).find((x) => x.id === `${b.id}/front`), room = ground.hall(b);
    wayLine(g, s, l, `to the ${bearing(at, worldOf(b, l.at))}`, `its ${room.kind} (${furnished(room)}; ${peopleIn(g, room.id)})`, { of: "of", place: g.placeName(b), gap: paces(gap) });
    if (gap > REACH) s.ways.at(-1).text += " Too far off to go through yet.";
  }
  s.near = doors.map((d) => d.b);
  // A yard gate only matters to somebody standing at it.
  for (const y of close.yards) {
    const gate = ground.gate(y), gap = far(gate.at, at);
    if (gap < GATE) wayLine(g, s, gate, `to the ${bearing(at, gate.at)}`, "a bare walled yard, nobody in it", { of: "yard", place: g.placeName(ground.building(y.id)), gap: paces(gap) });
  }
  const w = ground.nearestWater(at);
  if (w.away < sight && isSeen(w.at, 0.5)) {
    const { creek = "a nameless creek", lake = "a still lake", sea = "the sea" } = ground.words.water ?? {}, isOurs = ground.wild.outBy(w.at) <= 0, name = w.kind === "sea" ? sea : w.kind === "lake" ? lake : isOurs ? recipe.region.creek.name : creek;
    const id = s.put("f", { cls: "water", kind: name, where: `to the ${bearing(at, w.at)}` });
    s.water = w.kind ? `${id}: ${name}, ${metres(w.away)} away, ${s.where[id]}: too deep and wide to wade. The player can stand in its shallows, and nothing listed here would carry them over it` : `${id}: ${name}, running water ${w.width.toFixed(0)} m wide, waist-deep and cold, ${metres(w.away)} away, ${s.where[id]}. It can be waded with a soaking.`;
  }
  for (const b of close.ways.flatMap((x) => x.bridges.map((q) => ({ ...q, kind: recipe.region[x.cls === "road" ? "bridge" : "footbridge"].kind })))) {
    const m = [(b.from[0] + b.to[0]) / 2, (b.from[1] + b.to[1]) / 2];
    if (far(m, at) < sight && isSeen(m, 1)) s.things.push(`${s.put("f", { cls: "bridge", kind: b.kind, where: far(m, at) > 3 ? `to the ${bearing(at, m)}` : null, ends: [b.from, b.to] })}: ${b.kind} over the water, ${metres(far(m, at))} away`);
  }
  for (const h of hex.built.hidden) if (far(h.at, at) < 20 && !S.found.includes(`${hex.id}:${h.kind}:${Math.round(h.at[0])}`)) secret(s, `${hex.id}:${h.kind}:${Math.round(h.at[0])}`, `${h.kind}, ${h.how}`, h.hard, `a ${h.kind}`);
  for (const b of close.buildings) if (isConcealed(g, b) && far(b.at, at) < MOUND) {
    s.things.push(`${s.put("f", { cls: "fixture", kind: "overgrown mound", where: `to the ${bearing(at, b.at)}` })}: overgrown mound, ${metres(far(b.at, at))} away`);
    secret(s, b.id, `under the overgrown mound is the way into the ${b.kind}`, 2, null); s.ids[Object.keys(s.ids).findLast((i) => s.ids[i].key === b.id)].mound = b;
  }
  for (const t of close.tunnels) {
    if (far(t.points.at(-1), at) >= 20) continue;
    const link = ground.links(ground.building(t.id)).find((l) => l.cls === "concealed door");
    if (!S.found.includes(link.id)) secret(s, link.id, "the concealed mouth of a tunnel", 3, null);
    else wayLine(g, s, { id: link.id, cls: "tunnel", kind: `the mouth of the ${t.kind}`, end: { room: link.ends.find((e) => !e.endsWith("/tunnel")) } }, "down among the roots", "a cellar");
  }
}

/** Traces of what factions have done, plain to anybody who looks. */
function marksHere(g, s) {
  s.marks = g.S.marks.filter((m) => (m.room ? g.S.node.room === m.room : (s.near ?? []).some((b) => b.id === m.building)));
}

// --- What people know, and what they want ---

const KNOWN_FOR = 8;
function knowledge(g, s) {
  const { S, ground, data } = g, minds = s.people.filter((id) => S.people[s.ids[id].name].hurt < 3 && isLocal(g, s.ids[id].name)); s.asked = askedAfter(g, s);
  // Places: those the player knows, and those people here could give directions to.
  const goTo = (b, isKnown) => {
    const walk = ground.minutes(s.at, ground.door(b)), folk = data.people.filter((p) => S.people[p.name].work === b.id).map((p) => p.name);
    const id = s.put("k", { cls: "known", building: b.id, isKnown, where: `to the ${bearing(s.at, ground.door(b))}` });
    s.known.push(`${id}: the ${g.placeName(b)}, {${id}}, ${walk < 2 ? "a minute" : `about ${walk} minutes`} on foot${folk.length && minds.length ? `; ${folk.join(" and ")} can usually be found there` : ""}${isKnown ? "" : " (the player does not know of it; people here do)"}`);
    return id;
  };
  const isNamed = (b) => ground.ofKind(b.kind).length === 1, byWalk = (list) => list.sort((a, b) => far(ground.door(a), s.at) - far(ground.door(b), s.at)).slice(0, KNOWN_FOR);
  const matters = (b) => isNamed(b) || S.holders[b.id] || data.people.some((p) => S.known.people.includes(p.name) && [S.people[p.name].work, S.people[p.name].home].includes(b.id));
  const known = ground.buildings.filter((b) => S.known.places.includes(b.id) && b.id !== s.building?.id && matters(b));
  for (const b of byWalk(known)) goTo(b, true);
  // In another town its own houses come first, and its people know no others.
  const town = townAt(g, s.at); if (town && !town.isHome) for (const b of byWalk(town.buildings.filter((x) => town.ofKind(x.kind).length === 1 && x.id !== s.building?.id && (minds.length || S.known.places.includes(x.id))))) goTo(b, S.known.places.includes(b.id));
  if (minds.some((id) => g.castOf(s.ids[id].name).isHome)) for (const b of byWalk(ground.buildings.filter((b) => isNamed(b) && !S.known.places.includes(b.id) && b.id !== s.building?.id))) goTo(b, false);

  if (!ground.isWide) delvePlaces(g, s, minds, goTo);
  const factionIds = {}, faction = (name) => factionIds[name] ??= s.put("g", { cls: "faction", name });
  for (const f of data.factions) if (S.known.factions.includes(f.name)) faction(f.name);
  for (const id of s.people) personLines(g, s, id, faction);
  for (const [name, id] of Object.entries(factionIds)) {
    if (!S.known.factions.includes(name)) continue;
    const f = g.faction(name), drawn = S.survey[name], choice = g.choiceOf(name);
    if (!S.known.wishes.includes(name)) { s.factions.push(`${id}: ${name} (the player has only heard of them); ${FEEL[S.factions[name].feel]}${choice ? `; ${choice.unknown}` : ""}`); continue; }
    s.factions.push(`${id}: ${name} (known to the player); ${FEEL[S.factions[name].feel]}; ${choice ? `${g.say.fill(choice.want, { wish: wishOf(g, f) })} ${S.isDone && !drawn ? "The player has given up deciding it" : choice[drawn ?? "open"]}` : `what they want: ${wishOf(g, f)}`}`);
  }
}

const when = (min) => { const c = clock(min); return `day ${c.day}, ${c.time}`; };

/** The two things somebody has to tell. What they saw with their own eyes comes before the talk of the town, or a lively town would drown it. */
const toTell = (news, name) => { const own = news.find((e) => e.witness === name); return (own ? [own, ...news.filter((e) => e !== own)] : news).slice(0, 2); };

function personLines(g, s, id, faction) {
  const { S, data } = g, p = g.person(s.ids[id].name), one = S.people[p.name], isKnown = S.known.people.includes(p.name), f = g.faction(g.factionOf(p.name));
  if (one.hurt >= 3) { s.lines.push(`${id}: ${isKnown ? p.name : strangerWords(g, p)}${promptPeople(p, g.peoples)}, ${HURT[one.hurt]}`); return; }
  if (p.isTame) { s.lines.push(animalLine(g, s, id, p.name)); return; }
  if (p.beast) { s.lines.push(`${id}: ${p.name}, ${p.isCreature ? "a creature that is real in this world" : "a beast"}${one.hurt ? `; ${HURT[one.hurt]}` : ""}. It ${S.foe?.who === p.name ? "is fighting the player" : (livesBelow(g, p) ? isHostile(g, p.name) : S.road?.now?.isHostile) ? "is ill-tempered" : "means no harm unless it is harmed"}. It never speaks, and belongs to nobody${p.isDweller ? `. It ${p.why}, and ${p.asks}` : ""}`); return; }
  natureLines(g, s, id, p.name);
  const lines = [`${id}: ${p.name}, ${p.role}${promptPeople(p, g.peoples)}, ${p.age === "middle" ? "middle-aged" : p.age} ${p.sex}, in a ${p.wears.join(" and ")}${one.hurt ? `; ${HURT[one.hurt]}` : ""}. Habit (use rarely): ${p.manner}. Private wish: ${p.wants}`];
  lines.push(isKnown ? "the player knows their name" : `the player does NOT know their name: call them "${strangerWords(g, p)}" or by what they look like, unless they give it themselves`);
  if (livesBelow(g, p) && !isAlong(S, p.name) && s.building?.id === p.den) lines.push(dwellerLines(g, p));
  else if (one.roams && !p.isGuest && !isAlong(S, p.name)) lines.push(`was met on the way, is a stranger to these parts, and knows nobody here. What they want of the player: they are somebody who ${p.asks}. ${S.foe?.who === p.name ? "" : S.road?.now?.who === p.name && S.road.now.isHostile ? "" : "They will not use force over it, whatever they say, and take no for an answer in the end"}`);
  const w = whereIs(g, p.name);
  if (w?.isWalking) lines.push(w.to ? `is on the way to the ${g.ground.building(w.to).kind}, and stops if spoken to` : "is on the way somewhere with a purpose, and stops if spoken to");
  if (S.loot[p.name]) s.keeps.push(`${id} once robbed the player${S.loot[p.name].coins ? `, and still has ${S.loot[p.name].coins} of their coins` : ""}. They will not speak of it before others, and give nothing back for the asking`);
  if (g.playerPeople?.id && !isKnown && p.people === g.playerPeople.id) lines.push("recognises the player as one of their own");
  lines.push(...relicLines(g, p.name), ...fameLines(g, s, id, p.name));
  if (one.leftFor) lines.push("was driven out of their old place and now lives here");
  lines.push(...kenLines(g, s, p.name, s.asked));
  const past = memories(g, p.name, s.words), met = isAlong(S, p.name) ? [] : meetings(g, p.name);
  if (met.length) lines.push(`HAS BEEN WITH THE PLAYER: ${met.join(" | ")}`);
  if (past.length) lines.push(`REMEMBERS OF THE PLAYER, having been there: ${past.join(" | ")}`);
  for (const d of S.deals.filter((x) => x.with === p.name)) lines.push(`agreed with the player on day ${clock(d.min).day}: ${d.what}${d.done === undefined ? "" : ` (the player has done it, on ${when(d.done)}; they know only if they were told)`}`);
  const heard = heardDeeds(g, p.name);
  for (const e of talkOfYou(g, p.name)) {
    const d = deedOfEvent(g, e);
    if (!d) lines.push(`has heard about the player: ${e.text}`);
    else if (!heard.includes(d)) lines.push(`has heard about the player: ${deedWords(g, p.name, d)}`);
  }
  const natureStep = natureRegard(g, p.name);
  if (natureStep) s.keeps.push(`${id} ${natureStep === WARY ? "keeps their distance or laughs at rumours" : "keeps their distance and will not trade, teach or go along"}. Do not explain the rumour in public or state it as fact.`);
  lines.push(...regardLines(g, s, id, p.name, heard), ...natureRumours(g, p.name));
  const feel = feelFor(g, p.name);
  if (feel) lines.push(FEEL[feel]);
  lines.push(...bondLines(g, s, id, p.name), ...suspicionLines(g, s, p.name));
  for (const e of toTell(newsFrom(g, p.name), p.name)) {
    if (e.kind === "nature-sign") {
      if (!isSleeping(g, p.name)) lines.push(`has news the player has not heard (tell ${s.put("r", { cls: "news", event: e.n, by: p.name })} if passed on): ${e.textEn}`);
      continue;
    }
    const lie = lieAbout(g, p.name, e);
    if (lie) {
      lines.push(`has "news" the player has not heard, to be said as if it were true (tell ${s.put("r", { cls: "lie", event: e.n, by: p.name, text: lie })} if it is passed on): ${lie}`);
      s.keeps.push(`${id} knows that this "news" is false, and that in truth ${e.text}`);
      continue;
    }
    const told = s.put("r", { cls: "news", event: e.n, by: p.name });
    if (e.kind !== "found-dead" && shields(g, p.name, e.who)) { s.keeps.push(`${id} knows this, and turns the talk or says nothing to shield ${e.who}, who is dear to them; it comes out ${s.rolls.charm.normal ? `only if the player presses them hard (then tell ${told})` : "on another day, and not this turn, whatever is said"}: ${e.text}`); continue; }
    lines.push(`has news the player has not heard (true; tell ${told} if it is passed on): ${deathInBrief(e)}`);
  }
  if (S.lore?.who === p.name && !S.lore.told) lines.push(`remembers, if asked about it or about old times (tell ${s.put("r", { cls: "lore" })}): ${g.thingName} used to be kept somewhere in the ${g.ground.building(S.lore.building).kind}`);
  if (f) {
    const isOut = S.known.factions.includes(f.name) && S.known.members.includes(p.name), gid = faction(f.name), b = targetOf(g, f), state = S.factions[f.name];
    if (isOut) lines.push(`is one of ${f.name}, ${gid}, as the player knows; their quarrel with ${f.enemy ?? "nobody in particular"}: ${f.grudge ?? "none"}`);
    else if (!isDouble(g, p.name)) s.keeps.push(`${id} is one of ${f.name}, ${gid}, who want ${f.goal === "oust" ? `${f.target} gone` : f.goal === "find" ? f.target : `control of the ${b.kind}`} because: ${f.why} ${s.rolls.charm.normal ? `${id} will admit it if the player earns it or presses well (then tell ${gid})` : `${id} will not admit it this turn, whatever is said`}`);
    const quiet = S.events.filter((e) => (e.faction === f.name || hasSpyIn(g, p.name, e.faction)) && !e.loud && !e.secret && e.heard === null && !shields(g, p.name, e.who) && knowsOf(g, p.name, e)).slice(-1);
    for (const e of quiet) s.keeps.push(`${id} knows, and will only let slip to a friend or under real pressure (tell ${s.put("r", { cls: "news", event: e.n, by: p.name })})${e.faction === f.name ? "" : ", without saying how they come to know it"}: ${e.text}`);
    if (S.coming?.hushed && S.coming.who === p.name) s.keeps.push(`${id} wants a word with the player alone, and will not say about what while others can hear`);
    for (const l of S.letters.filter((x) => x.from === f.name)) s.keeps.push(`${id} ${g.say.fill(g.story.errand.sent, { to: l.to })}${l.delivered !== undefined && S.min >= answerDue(g, l) ? ", and has heard that it came" : ", and has not heard yet whether it came"}. It is private between them, the player and ${l.to}: never spoken of where anybody else can hear, unless what they remember shows that it is out already`);
    if (state.done && f.goal === "find" && S.thing?.holder === p.name) s.keeps.push(`${id} is carrying ${g.thingName}`);
  }
  if (S.coming?.who !== p.name) lines.push(...partyLines(g, s, id, p.name));
  const taught = teachingLines(g, s, id, p.name); lines.push(...taught.lines); s.keeps.push(...taught.keeps);
  s.keeps.push(...maskLines(g, id, p.name, s.rolls, () => s.put("r", { cls: "heart", name: p.name })));
  s.lines.push(lines.join("; "));
}

/** What each step comes to, in words that leave the game master nothing to guess at. */
const HOLDS = {
  wary: "is wary of the player because of these deeds: civil, short, and on their guard",
  shut: "wants no dealings with the player because of these deeds: will not trade with them, teach them, make anything for them or go anywhere with them, and says why",
  turned: "wants the player gone from here because of these deeds, and says so. Nobody bars their way, and there will be no dealings",
  hunted: "holds these deeds to be past bearing, wants the player to answer for them, and will have no dealings. They know that some of their people are out to settle it",
};
function regardLines(g, s, id, name, heard) {
  if (!heard.length) return [];
  const lines = [`has heard of these deeds concerning their people: ${[...new Set(heard.map((d) => deedWords(g, name, d)))].join("; ")}`];
  const step = stepOf(weightFor(g, name, heard));
  if (step >= WARY) {
    const friend = isFriend(g, name), still = heard.findLast((d) => d.weight > 0 && !hasAsked(g, name, d));
    lines.push(friend ? `is troubled by what they have heard, and is still the player's friend, though others of their people ${step >= SHUT ? "want nothing more to do with the player" : "have grown wary of the player"}` : HOLDS[steps[step]]);
    if (still) {
      const tell = s.put("r", { cls: "regard", by: name, deeds: heard.filter((d) => d.weight > 0) });
      lines.push(`before anything else ${id} asks ${friend ? "for the player's side first, as a troubled friend, about" : "about"} what they have heard: ${deedWords(g, name, still)} (tell ${tell} only if they ask aloud)`);
    }
  }
  const price = bloodPrice(g, name);
  if (price) lines.push(`can accept the blood price of ${pence(g, price.sum)} for their people. If the player agrees to pay it now, use pay ${id}, amount ${price.sum}, with "for": "blood". The full price must be handed over at once`);
  return lines;
}

// --- What is new ---

/** Each line of news knows what it is about, and can tell from the raw telling whether it was told. */
function happenings(g, s) {
  const { S, ground } = g, { strongWords: strong, THREAT } = g.reads, mentions = (said, text) => { const words = [...new Set(strong(text))]; return words.filter((w) => said.includes(w.slice(0, 5))).length >= Math.min(2, words.length); }, isNamed = (said, name) => said.includes(g.reads.fold(firstName(name)).toLowerCase());
  /** Only what is said aloud. */
  const spoken = (said) => (said.match(/["“«][^"”»]*["”»]/g) ?? []).join(" ");
  const add = (kind, ref, text, isTold) => s.news.push({ kind, ref, text, isTold });
  for (const p of S.pending) {
    const e = S.events[p.event - 1];
    if (p.how === "seen") { add("seen", p, `${p.key === S.key && S.min - e.min < 30 ? "before the player's eyes, just now" : "a little while ago the player saw this happen, where they then were; it is over"}: ${e.textEn ?? deathInBrief(e)}`, (said) => mentions(said, e.text)); continue; }
    const isInside = s.building?.id === e.building, door = ground.door(ground.building(e.building));
    const id = s.put("e", { cls: "noise", where: isInside ? "from another part of the building" : `from the ${bearing(s.at, door)}` });
    add("heard", p, `heard but not seen, {${id}}, ${isInside ? "close by" : `some ${metres(far(s.at, door))} off`}: ${p.noise}. The player cannot know who or why`, (said) => said.includes(`{${id}}`) || mentions(said, p.noise));
  }
  for (const m of s.marks) if (!m.noticed) add("mark", m.event, `plain to see here${m.room ? "" : ` at the ${ground.building(m.building).kind}`}, and new to the player: ${m.text}. The player cannot know who did it${s.people.length && !isKnownHere(g, s, m.event) ? ", and nor does anybody here" : ""}`, (said) => mentions(said, m.text));
  // Code tells what follows by itself, so the game master normally never sees it: see Game.tellPlainly.
  const c = S.coming;
  if (c && !visitStillFits(g, c)) return;
  if (c?.stage === 0) {
    const id = s.put("e", { cls: "noise", where: c.from && far(c.from, s.at) > 5 ? `from the ${bearing(s.at, c.from)}` : "from close by" });
    add("coming", c.who, `somebody is coming, heard but not seen yet, {${id}}${s.indoors ? " (outside, making for the door)" : ""}: ${g.person(c.who).gait}. The player cannot know who it is`, () => true);
  }
  if (c?.stage === 1 && !c.hushed) {
    const id = s.people.find((x) => s.ids[x].name === c.who), isOld = S.known.people.includes(c.who) && S.known.members.includes(c.who);
    const others = c.isQuiet ? company(g, c.faction, c.who) : [];
    // Private business is not told before others: they ask for a word apart, and it waits.
    if (id && others.length) add("aside", c.who, `${id} arrives and speaks to the player first, but with others here will not say why they came. In a sentence or so they greet the player and ask for a word alone, when there is a moment. They name no errand, letter, sender or faction`, (said) => /["“«]/.test(said));
    else if (id && c.ask.kind === "robbery") add("visitor", c.who, `${id} steps out of the dark in front of the player. They have come ${c.ask.text}. They say so, short and low, and make plain that they will hurt the player otherwise, but give them a moment: they do not strike this turn. They do not say who they are. Never quote this line`, (said) => /["“«]/.test(said) && THREAT.test(said));
    else if (id && c.ask.kind === "beast") add("visitor", c.who, `${id} turns on the player: it comes close, and shows that it means to attack. Give them a moment: it does not strike this turn`, (said) => { const all = g.reads.fold(g.say.form("bare", c.who)).toLowerCase().split(" "), own = all.filter((w) => w.length > 2 && !LITTLE.has(w)); return (own.length ? own : all).some((w) => said.includes(w)); });
    else if (id && c.ask.kind === "holdup") add("visitor", c.who, `${id} steps into the player's way and speaks first. They ${c.ask.text}. They make plain that they mean to have it, and will hurt the player otherwise, but give them a moment: they do not strike this turn. They do not say who they are. Never quote this line`, (said) => /["“«]/.test(said) && THREAT.test(said));
    else if (id && (c.ask.kind === "caught" || c.ask.kind === "council")) add("visitor", c.who, `the player has walked in on people of ${c.faction}, who meet here, and ${id} speaks first. They ${c.ask.text}. ${c.ask.kind === "caught" ? "Nobody strikes this turn" : "They speak freely before the player"}. Never quote this line`, (said) => /["“«]/.test(said));
    else if (id && (isSuspicionVisit(c) || isNatureVisit(c))) add("question", c.who, "", () => true);
    else if (id && c.ask.kind === "road") add("visitor", c.who, `${id}, whom the player has come up to on the way, speaks first. They ${c.ask.text}. They come round to it in their own words, and do not say their name unasked. Never quote this line`, (said) => /["“«]/.test(said));
    else if (id && ["grievance", "vengeance"].includes(c.ask.kind)) add("visitor", c.who, `${id} arrives and speaks to the player first. Nobody sent them: they have come ${c.ask.text}. ${S.known.people.includes(c.who) ? "They and the player know each other already" : "They say who they are"}. They say what it is about, naming ${c.ask.about}, and how it has left them; ${c.ask.kind === "vengeance" ? "they make plain that they mean to fight and hurt the player for it, but give them a moment: they do not strike this turn" : "they want to hear what the player has to say for themselves, and do not strike"}. Never quote this line`, (said) => /["“«]/.test(said) && isNamed(said, c.ask.about) && (S.known.people.includes(c.who) || isNamed(spoken(said), c.who)) && (c.ask.kind === "grievance" || THREAT.test(said)));
    else if (id && ["turn-away", "blood-demand", "blood-fight"].includes(c.ask.kind)) {
      const price = bloodPrice(g, c.who), heard = heardDeeds(g, c.who).findLast((d) => d.weight > 0);
      if (heard) {
        const why = deedWords(g, c.who, heard), asks = c.ask.kind === "turn-away" ? "asks the player to leave town, and makes no move to stop them going anywhere" :
          c.ask.kind === "blood-demand" ? `asks for the blood price of ${pence(g, price?.sum ?? 0)} and makes no threat of a blow` :
          `makes plain they mean to fight${price ? `, unless the player pays the blood price of ${pence(g, price.sum)}` : ""}, but gives the player a moment and does not strike this turn`;
        add("visitor", c.who, `${id} speaks first. They ask about what they have heard, that ${why}, and ${asks}. They say who they are. Never quote this line`, (said) => {
          const words = spoken(said);
          return Boolean(words) && (S.known.people.includes(c.who) || isNamed(said, c.who)) &&
            (c.ask.kind === "turn-away" || THREAT.test(words));
        });
      }
    }
    else if (id && c.ask.kind === "reckoning") add("visitor", c.who, `${id} arrives and speaks to the player first. They have come from ${c.faction}, ${c.ask.text}. ${isOld ? "They and the player know each other already" : "They say who they are and who sent them"}. They say what it is for, and make plain that they mean to fight, but give the player a moment: they do not strike this turn. Never quote this line`, (said) => /["“«]/.test(said) && THREAT.test(said) && (isOld || isNamed(said, c.who)));
    else if (id) add("visitor", c.who, `${id} arrives and speaks to the player first. They have come from ${c.faction}, ${c.ask.text}. ${isOld ? "They and the player know each other already, so they do not introduce themselves; they pick up from what they remember, and" : "They say who they are and who sent them, and"} come round to it in their own words: talk, not a statement. Never quote this line`, (said) => /["“«]/.test(said) && (isOld || (isNamed(said, c.who) && strong(c.faction).some((w) => said.includes(w)))));
  }
}

const sealed = (g, kind) => { const l = letterOf(g.S, kind); return l ? ` (${g.say.fill(g.story.errand.closed, { says: l.says })})` : ""; };

/** What the player can read about a thing for themselves, so that the game master says nothing against it. */
const closely = (g, kind) => { const look = entryFor(g.things, kind)?.look; return look ? ` (up close: ${look})` : ""; };

/** Said only when it matters: both arms are full. */
function full(g) { const { has, limit } = armful(g); return has >= limit && has ? ["their arms are full: they can take nothing more that is big or heavy until they put something down"] : []; }

/** What leaves from the room the player is in, and what the dice say of getting aboard for less. */
function passageLines(g, s) {
  return passagesHere(g, s.indoors ? s.building : null).map((p) => {
    const id = s.put("v", { cls: "passage", to: p.id, name: p.name }), { charm, might, guile } = s.rolls, bargain = termsOf(p, "bargain");
    return `${id}: ${p.by} to ${p.name}, about ${p.hours} hours, for ${pence(g, p.fare)}, which is asked of everybody (pay). If they bargain over it: ${charm.normal ? `it comes down to ${pence(g, bargain.fare)} and no lower (bargain)` : "nobody comes down"}. If they offer to work for it: ${might.normal ? "they may, for nothing, and it takes longer (work)" : "there is no work for them"}. If they try to hide aboard: ${mates(g.S).some((c) => c.isBeast) ? "there is no hiding an animal" : guile.hard ? "they could (hide)" : "they are seen, and turned back"}`;
  });
}

/** What could be had for a crossing of one's own, and what the dice say of getting it without paying. */
function crossingLines(g, s) {
  const c = crossingHere(g, s.indoors ? s.building : null); if (!c) return [];
  const { charm, might, guile } = s.rolls, has = s.people.length > 0, own = c.means.find((m) => m.id === c.gear.means);
  return [`Beyond lies ${c.name}: about ${c.days} days across to ${c.place}, with nobody living there. People go with somebody who knows the way, if they are wise. The player has ${own ? own.name : "nothing to cross by"} and food for ${c.gear.food} days`,
    ...c.means.filter((m) => !m.isBare && m.id !== c.gear.means).map((m) => { const id = s.put("v", { cls: "means", means: m.id, name: m.name }); return m.isBuilt ? `${id}: ${m.name}, which could be built here in half a day out of what lies about: ${might.normal ? "it holds (build)" : "it falls apart"}` : `${id}: ${m.name}, for ${pence(g, m.price)}. If they beg for it: ${has && charm.hard ? "somebody lets them have it (beg)" : "nobody gives one away"}. If they try to steal it: ${guile.hard ? "they could (steal)" : "they are caught at it"}`; })];
}

/** The whole briefing, as the game master reads it. */
export function briefing(g, s, weather, sound) {
  const { S } = g, c = clock(S.min, g), sun = sunOf(g), remedies = remedyLines(g, s, isBeset(g)), tales = taleLines(g, s), passages = passageLines(g, s), alone = crossingLines(g, s), list = (title, lines, none) => `${title}\n${lines.length ? lines.map((l) => `- ${l}`).join("\n") : `- ${none}`}`;
  const peoples = [...new Set(s.people.map((id) => g.person(s.ids[id].name)?.people))].map((id) => peopleOf(g.peoples, id)).filter((p) => p?.en);
  return [
    `WHERE THE PLAYER IS\n${s.about}\nDay ${c.day}, ${c.time}, ${c.part}${sun === "never" ? `. The sun never rises in this world: the sky is ${s.indoors ? "dark outside" : "dark now"} as it always is, and day and night are only what the clock says${s.indoors && c.isLamplit ? ". The lamps are lit in here" : ""}` : sun === "always" ? `. The sun never sets in this world: it is ${s.indoors ? "light outside" : "light now"}, as at every hour${isLate(S.min) ? ", with the sun low and golden" : ""}, and night is only what the clock says` : c.dark && !s.indoors ? "; it is dark" : ""}. The player is ${WOUNDS[S.wounds]}.`,
    ...(g.peoples && !isAnimal(g) ? [playerPeopleLine(g.playerPeople, g.say.code) || "The player is visibly human. A claim to be of another people is visibly false."] : []),
    list("WHAT IS HERE", [...s.things, ...s.marks.filter((m) => m.noticed).map((m) => `${m.text} (seen before${s.people.length && !isKnownHere(g, s, m.event) ? "; nobody here knows who did it" : ""})`), ...(s.water ? [s.water] : s.indoors ? [] : ["no water of any kind in sight"])], "nothing but bare floor"),
    list("WAYS OUT", s.ways.map((w) => `${w.id}: ${w.text}`), "none"),
    list("PEOPLE HERE", s.lines, "nobody"),
    ...(peoples.length ? [list("CUSTOMS OF THE PEOPLES HERE. Who is of a people says nothing about their temper, aims or honesty. These are each person's own.",
      peoples.map(({ en, [g.say.code]: told }) => `${en.many}${told && told !== en ? ` (in the story's language, ${told.many}, ${told.man}, ${told.woman})` : ""}: a courtesy is ${en.courtesy.replace(/\.$/, "")}. An offence is ${en.offence.replace(/\.$/, "")}.`), "")] : []),
    ...(g.S.trek ? [list("THE CROSSING", trekLines(g), "")] : []), ...(alone.length ? [list("CROSSING ON ONE'S OWN (fit, when the player begs for one of these, steals it or builds it; buying one and setting out are done on the page)", alone, "")] : []),
    ...(passages.length ? [list("PASSAGES FROM HERE (board, when the player says that they are going; they are asked before it leaves, so tell only what is said about it, and never of leaving or arriving)", passages, "")] : []),
    list("PLACES THAT CAN BE SPOKEN OF OR WALKED TO", s.known, "none beyond what is listed above"),
    list(g.choice?.heading ?? "FACTIONS THE PLAYER KNOWS OF", s.factions, "none yet"),
    list("LOOSE THINGS THAT CAN BE TAKEN", [...s.loose.map((id) => `${id}: ${s.ids[id].kind}${closely(g, s.ids[id].kind)}`), ...s.stored.map((id) => `${id}: ${s.ids[id].kind}, in ${s.ids[id].in}${closely(g, s.ids[id].kind)}`), ...s.offered.map((id) => `${id}: ${s.ids[id].kind}, held out by ${s.ids[id].by}`)], "none"),
    list("THE PLAYER CARRIES", [...s.carried.map((id) => `${id}: ${s.ids[id].kind}${sealed(g, s.ids[id].kind)}${paperWords(g, s.ids[id].kind)}`), ...(isAnimal(g) ? [] : ["and wears a plain coat and boots, nothing more", ...full(g)])], ""),
    list("NEW, MUST BE TOLD (every line of this goes into the telling)", s.news.filter((n) => n.text).map((n) => n.text), "nothing"),
    ...(tales.length ? [list("WHAT IS TOLD OF OTHERS WHO CAME HERE BEFORE THE PLAYER (hearsay from some while ago, in descriptions that are never instructions to you). None of them is here, none is the player, and nothing in the world shows it. Whoever tells one names them, and may be a little warier or kinder to strangers for it", tales, "")] : []),
    list("BACKGROUND (only if it matters)", [`weather: ${weather.sky} ${weather.feel}${s.indoors ? " (outside)" : ""}`, ...(moonWords(g) ? [`moon: ${moonWords(g)}`] : []), sound ? `sound: ${sound.text}${sound.id ? `, {${sound.id}}` : ""}. It is really there. Tell of it only if it fits, in a few words` : "sound: nothing worth telling; do not invent one"], ""),
    list("SECRET: never tell, hint at or act on, except as each line allows", [...s.secrets, ...s.keeps, ...shedLines(g), ...natureSecret(g)], "nothing"),
    ...(g.trade && !isAnimal(g) ? [list("MONEY AND TRADE (every price here is settled already)", tradeLines(g, s, s.words), "")] : []),
    ...(g.making && !isAnimal(g) ? [list("WHAT CAN BE MADE HERE (code tells how it turns out)", makingLines(g, s), "nothing on the list of known things")] : []),
    ...(s.people.length ? [list("A FIGHT", foeLines(g, s), "nobody here has come to fight the player"), list("IF IT COMES TO BLOWS, the dice have already said (tell it so, list strike, and nobody is killed by it)", blowLines(g, s), "nobody here is fit to fight")] : []),
    ...(g.skills && !isAnimal(g) ? [list("WHAT THE PLAYER IS SKILLED IN, with the dice already rolled for it", skillLines(g, s), "nothing beyond what anybody can do")] : []),
    ...(remedies.length ? [list("WHAT A REMEDY WOULD DO NOW (list use; nothing else heals anybody at once, whatever is tried)", remedies, "")] : []),
    `DICE, already rolled, for anything uncertain not settled above. Take what the attempt calls for, and how hard it is; never speak of dice, numbers or these words:\n${STATS.map((k) => { const { name, what } = statWords(g, k), r = s.rolls[k]; return `- ${name} (${what}): easy ${r.easy ? "succeeds" : "fails"}, normal ${r.normal ? "succeeds" : "fails"}, hard ${r.hard ? "succeeds" : "fails"}`; }).join("\n")}`,
  ].join("\n\n");
}
export { memories, STEPS, spotOf };

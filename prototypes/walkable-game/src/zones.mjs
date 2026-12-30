// A world may be of several places a long way apart: a town and its land, and a station, or halls under the ground. Each is whole
// in itself, with a border of its own, and a passage takes the player from one to another at once: a shuttle, a coach, a lift.
// While the player is away a place stays as it was left, but for what its own people did since.
import { endSighting, leaveQuestions } from "./unseen.mjs";
import { newGreat } from "./great.mjs";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { renewBonds } from "./bonds.mjs";
import { advance } from "./factions.mjs";
import { DAY } from "./people.mjs";
import { kit } from "./kits.mjs";
import { headsOf, mates, packUp, unpack } from "./party.mjs";

export const HOME_ZONE = "home";
/** Everything in the state of a story that belongs to the place the player is in, and stays there. The rest goes with the player. */
const STAYS = ["seed", "great", "fire", "isFlat", "node", "key", "open", "unlocked", "found", "allowed", "loose", "offers", "letters", "deals", "dealings", "lies", "masks", "been", "boxes", "searched", "stole", "foe", "sales", "wandered", "isDone", "ties", "seen", "known", "people", "holders", "survey", "factions", "thing", "lore", "events", "marks", "pending", "coming", "quiet", "sounds", "met", "casts", "sent", "lastSeen", "trade", "purses", "bank", "loot", "robbedAt", "picked", "knacks", "lessons", "road", "tales", "feats", "rules", "paces", "tame", "stocked", "flung", "undelved", "dens", "dwell", "dwelt", "traps", "hoards", "buried", "council", "stands", "bonds", "bodies", "blows", "night", "nightBeasts"];
/** How long a place is brought up to date for, at most: whatever happened longer ago has settled. */
const MOST_MISSED = 3 * DAY;
/** How many places there are to go to, how much each way of paying asks, and how likely something happens on the way, by the violence dial. */
const PLACES = 2, BARGAIN = 0.6, WORK = 1.5, HARM = 0.025;

/** What a world's passages are, by the kits there are to go to: { at, by, zones: [{ id, name, kit, seed, hours, fare }] }. `nameOf` gives a name to each. */
export function passagesOf(made, seed, nameOf) {
  const own = kit(made.kit).passage, rng = random(seed, "passages"), zones = [];
  for (let i = 0; i < PLACES; i++) {
    const name = own.to[i % own.to.length], n = 1 + Math.floor(rng() * 999_999);
    zones.push({ id: `z${i + 1}`, kit: name, seed: n, name: nameOf(name, n), hours: Math.round(rng.between(...own.hours)), fare: Math.round((own.fare * rng.between(0.8, 1.4)) / 5) * 5 });
  }
  return zones;
}
export const zoneOf = (S) => S.zone ?? HOME_ZONE;

/** The people of a place are its own. The peoples they can belong to are shared across the world. */
export const withWorldPeoples = (place, peoples) => peoples ? { ...place, peoples } : place;

/** The houses that passages leave from. If the town has none of that kind, whoever runs them sits where people gather. */
export function docksOf(g) { const own = g.passage ? g.ground.ofKind(g.passage.at) : []; return own.length || !g.passage ? own : g.ground.ofKind(g.story.gather); }

/** Where one can go from the room the player is in, and on what terms. From the first place to every other, and from those back again. */
export function passagesHere(g, building) {
  const { zones, S } = g, own = g.passage;
  if (!zones?.length || !own || !building || !docksOf(g).includes(building) || g.S.node.room && g.ground.room(g.S.node.room).floor !== "g") return [];
  const here = zoneOf(S), home = { id: HOME_ZONE, name: g.homeName }, way = zones.find((z) => z.id === here);
  return (here === HOME_ZONE ? zones : [{ ...way, ...home }]).map((z) => ({ id: z.id, name: z.name, hours: z.hours, fare: Math.round(z.fare * headsOf(S)), by: own.by, isKnown: z.id === HOME_ZONE || Boolean(S.away?.[z.id]) }));
}
/** What one of the ways of paying costs: { fare, hours }. */
export const termsOf = (p, how) => ({ fare: how === "pay" ? p.fare : how === "bargain" ? Math.max(1, Math.round(p.fare * BARGAIN)) : 0, hours: how === "work" ? Math.round(p.hours * WORK) : p.hours });

/** Why somebody may not go there from here on such terms, by the name of a refusal, or null. `asked` is what they were last asked about. */
export function barred(g, building, to, how, asked) {
  const p = typeof to === "string" && typeof how === "string" ? passagesHere(g, building).find((x) => x.id === to) : null, { S } = g;
  if (!p || !["pay", "bargain", "work", "hide"].includes(how) || (how !== "pay" && !(asked?.passage === to && asked.how === how))) return "no.passage";
  if (how === "hide" && mates(S).some((c) => c.isBeast)) return "no.passage-animal";
  return S.foe ? "no.foe-here" : S.wounds >= 3 ? "no.walk-wounds" : (S.coins ?? 0) < termsOf(p, how).fare ? "no.money-for-that" : null;
}

/** Takes the player to another place. `g` is bound to it by the state, so its people, land and goods are those of the new one from here on. */
export function cross(g, to, { hours }) {
  leaveQuestions(g, []);
  endSighting(g.S);
  packUp(g);
  const was = g.S, from = zoneOf(was), left = Object.fromEntries(STAYS.filter((k) => was[k] !== undefined).map((k) => [k, was[k]])), goes = Object.fromEntries(Object.entries(was).filter(([k]) => !STAYS.includes(k) && k !== "away" && k !== "zone")), min = was.min + hours * 60, purse = g.story.money;
  const away = { ...was.away, [from]: { ...left, left: was.min } }, back = away[to]; delete away[to];
  if (back) {
    const { left: since, given: _, kinless = [], ...kept } = back, missed = Math.min(min - since, MOST_MISSED);
    g.S = { ...goes, ...structuredClone(kept), zone: to, away, coming: null, sent: null, pending: [], foe: null, isPlaying: false, min: min - missed };
    renewBonds(g, g.S, [...g.S.met, ...g.S.known.people, ...kinless]); g.S.known.bonds ??= []; newGreat(g, g.S);
    // They were at it all the while, and nobody was there to hear of it.
    const { wounds } = goes; advance(g, missed); Object.assign(g.S, { min, wounds, isPlaying: true, pending: [] });
  } else {
    g.S = { ...goes, zone: to, away };
    const fresh = g.beginAt(min); g.S = { ...fresh, ...goes, min, isPlaying: true, zone: to, away };
  }
  // The purse is of whatever sort people carry here. What is in it counts the same.
  if (purse && g.story.money) g.S.carried = g.S.carried.map((x) => (x === purse ? g.story.money : x));
  unpack(g);
  if (g.S.ownNature?.metHere) delete g.S.ownNature.metHere;
}

/** Once in a while something happens on the way, by the dial. It is told in a line, and never costs a life. */
export function onTheWay(g, to, how) {
  const { S } = g, rng = random(S.seed, "passage", to, S.min), dial = g.made?.draft?.dials?.violence ?? 0;
  if (how !== "hide" && rng() >= dial * HARM) return { line: `passage.quiet-${1 + Math.floor(rng() * 4)}`, wound: 0, lost: 0 };
  if (how === "hide") return { line: "passage.hidden", wound: 0, lost: 0 };
  return rng() < 0.5 ? { line: "passage.brawl", wound: 1, lost: 0 } : { line: "passage.thief", wound: 0, lost: Math.min(S.coins ?? 0, Math.round((S.coins ?? 0) * 0.25)) };
}

export function passageFaults(passage, { recipe }) {
  if (passage === undefined) return [];
  const out = [], isText = (x) => typeof x === "string" && x.trim(), town = recipe.kinds.town.buildings;
  if (!isText(passage?.at) || !town.some((b) => b.kind === passage.at && b.how_many !== "many")) out.push("passage.at must be a kind of house that stands in town, and not one that anybody lives in");
  if (!isText(passage?.by)) out.push("passage.by must say what takes people there");
  return out;
}

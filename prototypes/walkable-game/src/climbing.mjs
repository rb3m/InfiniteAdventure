// What the mountains ask of a body: getting up and down a cliff by hand, and the cold of the heights. The dice are thrown before
// anybody speaks, and nobody ever dies of either. Warm clothes, a fire or a roof put the cold right; a rope and practice, the climbing.
import { isAnimal } from "./own-nature.mjs";
import { readFileSync } from "node:fs";
import { clamp, hash, random } from "../../walkable-tests/world/src/geometry.js";
import { bodily, easeOf, NEED, passes } from "./fight.mjs";
import { bearing, far } from "./ground.mjs";
import { COLD, SNOW, TREES } from "./peaks.mjs";
import { ADDS, practise } from "./skills.mjs";
import { isWithYou } from "./party.mjs";
import { isDark } from "./sky.mjs";
import { DEFAULT } from "./words.mjs";

const DATA = JSON.parse(readFileSync(new URL("../data/mountains.json", import.meta.url), "utf8"));
const bare = (kind) => kind.replace(/^(an?|the|some) /i, ""), called = (words) => new RegExp(`\\b(?:${words})\\b`, "i");
const WARM = called(DATA.warm), ROPE = called(DATA.ropes), FUEL = called(DATA.fuel), CLIMBS = new RegExp(DATA.climbs, "i");

// --- What a world has of it ---

/** What the high country is called and looks like, where a world has not said so itself. */
export const highWords = (code) => DATA.words[code] ?? DATA.words[DEFAULT];
/** Lays warm clothes and a rope over what a world is made of, for whoever sells the most kinds of things to sell. Gives { content, names }. */
export function withWarmth(content) {
  const { region } = content.recipe; if (region.closed || region.isWide || region.relief === "none" || !content.trade) return { content, names: {} };
  const code = content.language?.code ?? DEFAULT, goods = content.made?.mix?.goods ?? content.made?.kit ?? "old-country", own = [DATA.things[DATA.kits[goods] ?? "coat"], DATA.things.line], { trade } = content;
  const store = Object.entries(trade.traders).sort((a, b) => Object.keys(b[1].sells).length - Object.keys(a[1].sells).length)[0]?.[0]; if (!store) return { content, names: {} };
  const things = { ...content.things, things: { ...content.things?.things, ...Object.fromEntries(own.map((t) => [bare(t.en), { recipe: t.recipe, look: t[`look_${code}`] ?? t.look }])) } }, was = trade.traders[store];
  const traders = { ...trade.traders, [store]: { ...was, sells: { ...was.sells, [own[0].en]: 2, [own[1].en]: 2 }, buys: [was.buys, ...own.map((t) => bare(t.en))].filter(Boolean).join("|") } };
  return { content: { ...content, things, trade: { ...trade, traders, prices: { ...trade.prices, ...Object.fromEntries(own.map((t) => [bare(t.en), t.price])) } } }, names: code === DEFAULT ? {} : Object.fromEntries(own.filter((t) => t[code]).map((t) => [bare(t.en), t[code]])) };
}

// --- Cliffs ---

const REACH = 5, ACROSS = 110, STEP = 0.6, LEAST = 1.2, TIERS = ["easy", "normal", "hard"], TALL = [9, 20], SLIPS = -5, BAD = -11, LEARNED = 3;
/** The face of a cliff right ahead: { to, height, isUp }, where `to` is the first firm ground beyond it. Null if there is none. */
export function faceAhead({ ground }, from, [x, y]) {
  const long = Math.hypot(x, y); if (!(long > 0) || !ground.isSteepCountry(from)) return null;
  const at = (d) => [from[0] + (x / long) * d, from[1] + (y / long) * d]; let d = 0;
  while (d < REACH && !ground.isCliff(at(d))) d += STEP; if (d >= REACH) return null;
  const foot = d; for (; d < foot + ACROSS; d += STEP) {
    const p = at(d); if (ground.isCliff(p) || !ground.isPassable(p) || ground.isCliff(at(d + STEP))) continue;
    const height = ground.heights.at(p) - ground.heights.at(from); return Math.abs(height) < LEAST ? null : { to: p, height: Math.round(Math.abs(height)), isUp: height > 0 };
  }
  return null;
}
/** The highest face within reach, whichever way one looks, for whoever has only words to climb with: { ...face, dir }. */
export function faceNear(g, from) {
  if (!g.ground.isSteepCountry(from)) return null;
  const all = Array.from({ length: 16 }, (_, k) => { const v = [Math.cos((k * Math.PI) / 8), Math.sin((k * Math.PI) / 8)], f = faceAhead(g, from, v); return f && { ...f, dir: v }; }).filter(Boolean);
  return all.length ? all.reduce((a, b) => (b.isUp !== a.isUp ? (b.isUp ? b : a) : b.height < a.height ? b : a)) : null;
}
const skillOf = (g) => g.S.skills?.find((s) => CLIMBS.test(`${s.name} ${s.what}`)) ?? null;
export const hasRope = (g) => !isAnimal(g) && g.S.carried.some((k) => ROPE.test(k));

/** What would come of climbing it now. Nothing of it is decided by when it is asked. */
export function climbLook(g, face) {
  const { S } = g, tier = TIERS[clamp((face.height > TALL[1] ? 2 : face.height > TALL[0] ? 1 : 0) - (hasRope(g) ? 1 : 0), 0, 2)], skill = skillOf(g), stat = skill?.stat ?? "might", roll = random(S.seed, "climb", S.min, S.turn, hash(...face.to.map(Math.round))).whole(1, 20);
  const bonus = bodily(g, stat) + (skill ? ADDS * skill.level : 0), need = NEED[tier] - easeOf(g);
  return { works: passes(roll, bonus, need), margin: roll + bonus - need, skill };
}

/** Climbs a face, or tries to. Gives a reason why not, or null. Whoever slips without falling has only lost time. */
export function climb(g, face, known = null) {
  const { S } = g; if (!face) return "no.no-cliff"; if (S.foe) return "no.foe-here"; if (S.wounds >= 3) return "no.walk-wounds";
  const { works, margin, skill } = known ?? climbLook(g, face), minutes = 4 + Math.ceil(face.height / 3), words = { n: face.height };
  if (skill) practise(g, skill.name); else if (works) learn(g);
  if (works) { g.asides.push(g.say(face.isUp ? "climb.up" : "climb.down", words)); if (S.along.some((c) => isWithYou(S, c))) g.asides.push(g.say("climb.others")); g.arrive({ at: face.to }, minutes); return null; }
  if (margin >= SLIPS || face.height < 4) { g.asides.push(g.say("climb.no-hold", words)); g.arrive(S.node, 8); return null; }
  // Whoever falls lands at the foot of it, whichever end they set out from.
  S.wounds = Math.min(3, S.wounds + (margin < BAD && face.height > TALL[1] ? 2 : 1)); g.asides.push(g.say(S.wounds >= 3 ? "climb.felled" : "climb.fell", words));
  g.arrive(face.isUp ? S.node : { at: face.to }, S.wounds >= 3 ? 0 : 12); return null;
}
/** Nobody has to be taught it. Whoever has got up cliffs on some different days has the knack of it. */
function learn(g) {
  const { S } = g, day = Math.floor(S.min / 1440), days = (S.climbed ??= []); if (days.includes(day)) return;
  days.push(day); if (days.length < LEARNED) return;
  S.skills.push({ ...(DATA.skill[g.say.code] ?? DATA.skill[DEFAULT]), stat: "might", level: 1, uses: 0, usedOn: null });
  const told = g.say("climb.learned"); g.note("done", told); g.receipts.push(`${told}.`);
}

// --- The cold ---

/** Minutes in the cold until one feels it, until it does harm, and how long until it does again. */
export const CHILLY = 45, FROZEN = 180, AGAIN = 150;
const THAW = 4, EDGE = 170, WET = /drizzle|rain|mist|snow|sleet|storm|fog|llovizna|lluvia|neblina|niebla|nieve|tormenta/i, FIRE = { minutes: 25, burns: 300, near: 14, wood: 60 };
export const isWarm = (g) => !isAnimal(g) && g.S.carried.some((k) => WARM.test(k)) ;
export const byFire = ({ S }) => Boolean(S.fire && S.node.at && S.min < S.fire.until && far(S.fire.at, S.node.at) < FIRE.near);
/** How fast one grows cold there: nought where it is not cold, one on an ordinary day a good way up. */
export function coldness(g) {
  const { S, ground } = g; if (!S.node.at || !ground.isSteepCountry(S.node.at) || byFire(g)) return 0;
  const high = ground.heights.at(S.node.at); if (high < COLD) return 0;
  const raw = clamp((high - COLD) / EDGE, 0.3, 1.6) + (isDark(g) ? 0.6 : 0) + (WET.test(`${g.weather().sky} ${g.weather().feel}`) ? 0.5 : 0);
  // In warm clothes only a night or foul weather on the tops gets through.
  return isWarm(g) ? Math.max(0, raw - 1.3) * 0.5 : raw;
}
/** Reckons up the time since it was last asked. It never brings anybody down, however long they stay. */
export function chill(g) {
  const { S } = g, was = S.chill ?? 0; let gone = S.min - (S.chillAt ?? S.min); S.chillAt = S.min; if (gone <= 0) { S.chill = was; return; }
  // The cold on the way there counts half, and that of the place they are in now the other half. A fire warmed them for as long as it burned.
  const here = coldness(g), before = S.chillBy ?? here, by = (here + before) / 2; S.chillBy = here; if (S.fire && S.node.at && S.fire.until < S.min && S.fire.until > S.min - gone && far(S.fire.at, S.node.at) < FIRE.near) gone = S.min - S.fire.until;
  if (!by) { S.chill = Math.max(0, was - gone * THAW); return; }
  const now = was + gone * by; S.chill = Math.min(now, FROZEN + AGAIN * 2);
  if (was < CHILLY && now >= CHILLY) g.asides.push(g.say("cold.felt"));
  const bites = (n) => (n < FROZEN ? 0 : 1 + Math.floor((n - FROZEN) / AGAIN)), more = Math.min(bites(now) - bites(was), 2 - S.wounds);
  if (more > 0) { S.wounds += more; g.asides.push(g.say("cold.bites")); }
}
/** Something to burn: what one carries for it, or trees and bushes close by. Gives { kind }, or null. */
export function fuelHere(g) {
  const kind = g.S.carried.find((k) => FUEL.test(k)); if (kind) return { kind };
  const at = g.S.node.at; return at && g.ground.around(at) && [g.ground.hexAt(at)].some((h) => h.built.scatter.some((x) => x.kind !== "rock" && far(x.at, at) < FIRE.wood)) ? { kind: null } : null;
}
/** Makes a fire and sits by it. Gives a reason why not, or null. */
export function makeFire(g) {
  const { S } = g; if (!S.node.at) return "no.indoors-fire"; if (S.foe) return "no.foe-here"; if (g.ground.closed) return "no.indoors-fire";
  const fuel = fuelHere(g); if (!fuel) return "no.no-wood";
  if (fuel.kind) S.carried.splice(S.carried.indexOf(fuel.kind), 1);
  S.fire = { at: [...S.node.at], until: S.min + FIRE.burns }; g.asides.push(g.say("cold.fire")); g.arrive(S.node, FIRE.minutes); S.chill = 0; return null;
}

// --- What is told of it ---

/** How it is up here, for the game master: how high, what grows, how cold, and any cliff within reach. */
export function heightLines(g, s) {
  const { S, ground } = g, at = S.node.at; if (!at) return "";
  if (!ground.isSteepCountry(at)) { const { peaks } = ground.wild, gap = far(at, peaks.near); return peaks.isOld || peaks.isNone || ground.closed || ground.isWide || gap > 6000 ? "" : ` High mountains stand to the ${bearing(at, peaks.near)}, ${gap > 1500 ? "some way off" : "close by"}.`; }
  const high = ground.heights.at(at), slope = ground.heights.slope(at), out = [];
  if (high > TREES[0]) out.push(`They are high up, some ${Math.round(high / 50) * 50} m above the sea${high > SNOW ? ", where snow lies" : high > TREES[1] ? ", above the last trees" : ", where the trees grow thin"}.`);
  if (slope > 0.45) out.push("The ground is steep.");
  if ((S.chill ?? 0) >= CHILLY) out.push(`They are ${S.chill >= FROZEN ? "chilled to the bone" : "cold"}; code counts what it does to them.`);
  if (byFire(g)) out.push("A fire they made burns here.");
  const face = faceNear(g, at); if (face) {
    // What is said here of how it goes is how it will go, whatever else is done first.
    const look = climbLook(g, face);
    const id = s.put("k", { cls: "cliff", kind: "cliff", face, look });
    s.things.push(`${id}: a cliff to the ${bearing(at, face.to)}, about ${face.height} m ${face.isUp ? "high, with firm ground at the top" : "down to firm ground"}. One can walk round it. If the player tries to climb ${face.isUp ? "up" : "down"} it: ${look.works ? "they get there" : "they do not"} (climb, either way; code tells what comes of it)`);
  }
  return out.length ? ` ${out.join(" ")}` : "";
}
/** What the page needs: whether one is cold, may make a fire, and where one burns. */
export const heightView = (g) => ({ chill: (g.S.chill ?? 0) >= FROZEN ? "frozen" : (g.S.chill ?? 0) >= CHILLY ? "cold" : null, canFire: (g.S.chill ?? 0) >= CHILLY / 2 && !byFire(g) && Boolean(fuelHere(g)), fire: g.S.fire && g.S.min < g.S.fire.until ? { at: g.S.fire.at } : null });

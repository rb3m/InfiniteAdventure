// A world is put together out of kits: tested boxes of land, houses, goods, clothes and names, in `kits/<name>/`. It takes one
// kit as its ground, may take any part from another, and lays its own story over them. Nothing here knows any kit by name.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { nameIn } from "../eye/bag.js";
import { DEFAULT, storyWords } from "./words.mjs";
import { random } from "../../walkable-tests/world/src/geometry.js";

const HERE = new URL("../", import.meta.url), read = (path) => JSON.parse(readFileSync(new URL(path, HERE), "utf8"));
const PIECES = ["kit", "land", "life", "words", "holding", "trade", "skills", "making", "wild", "folk", "look", "road", "passage"];
/** What may come from a kit of its own: the ground and the weather, the houses with those who work in them, what is bought, found and made, what people wear, and what they and their towns are called. */
export const PARTS = ["land", "houses", "goods", "clothes", "names"];
export const kitNames = () => readdirSync(new URL("kits/", HERE), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const kept = new Map();
export function kit(name) { if (!kept.has(name)) kept.set(name, Object.freeze(Object.fromEntries(PIECES.map((p) => [p, read(`kits/${name}/${p}.json`)])))); return kept.get(name); }

/** Every small thing there is, of whatever kit, in one library: a world may be given things of any. A kit adds shapes of its own, and words for what they are. */
let shelf = null;
export function library() {
  if (shelf) return shelf;
  const all = read("data/things.json"), more = kitNames().filter((n) => existsSync(new URL(`kits/${n}/things.json`, HERE))).map((n) => read(`kits/${n}/things.json`)), words = (...w) => w.filter(Boolean).join("|");
  return (shelf = {
    ...all, bulky: words(all.bulky, ...more.map((m) => m.bulky)), arms: Object.fromEntries(["real", "handy"].map((k) => [k, words(all.arms[k], ...more.map((m) => m.arms?.[k]))])),
    sorts: all.sorts.map((s) => ({ ...s, words: words(...more.map((m) => m.sorts?.[s.name]), s.words) })), things: Object.assign({}, ...more.map((m) => m.things), all.things),
  });
}

const isObject = (x) => Boolean(x) && typeof x === "object" && !Array.isArray(x);
/** Lays one thing over another. Lists are taken whole, and nothing is taken away. */
export const laidOver = (under, over) => (over === undefined ? under : isObject(under) && isObject(over) ? Object.fromEntries([...new Set([...Object.keys(under), ...Object.keys(over)])].map((k) => [k, laidOver(under[k], over[k])])) : over);
const joined = (...words) => [...new Set(words.filter(Boolean).flatMap((w) => w.split("|")))].join("|");
const only = (o, keys) => Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => keys.has(k)));

/** Everybody a kit has work for, by the kind of house: { role, calling, wears, hat }. A calling is what they are in any kit. */
const workOf = (k) => ({ ...k.folk.trades, ...k.folk.outlying });

/**
 * All the parts of a world. `world` is { kit, mix, also, ...its own }: `mix` says which part comes from which other kit, and
 * `also` names houses from elsewhere to stand in the first town and every other. Whatever a part needs from its own kit comes with it.
 * `relief` says how many mountains there are: none, some or many. A world from before anybody asked says nothing.
 * `sun` is "never" where it never rises and "always" where it never sets, which is nothing to a place under a roof.
 */
export function compose({ kit: base, mix = {}, also = [], sun = null, relief = null, ...own }) {
  const from = Object.fromEntries(PARTS.map((p) => [p, kit(mix[p] ?? base)])), { land, houses, goods, clothes, names } = from, guests = [...new Set(also)].map((kind) => [kind, kitNames().map(kit).find((k) => k.land.kinds.town.buildings.some((b) => b.kind === kind))]);
  // One of each kit in play, the houses' own first, so that where two have a word for something the houses' is the one that counts.
  const all = [...new Set([houses, ...guests.map(([, k]) => k), kit(base), land, goods, clothes, names])], union = (get) => Object.assign({}, ...[...all].reverse().map(get)), lead = [houses, ...all.filter((k) => k !== houses)];
  const town = [...houses.land.kinds.town.buildings, ...guests.filter(([kind]) => !houses.land.kinds.town.buildings.some((b) => b.kind === kind)).map(([kind, k]) => k.land.kinds.town.buildings.find((b) => b.kind === kind))];
  const recipe = {
    ...houses.land,
    region: { ...without(houses.land.region, "closed"), ...(land.land.region.closed ? { closed: land.land.region.closed } : { ...(sun ? { sun } : {}), ...(relief ? { relief } : {}) }), creek: land.land.region.creek, road: land.land.region.road, path: land.land.region.path },
    kinds: Object.fromEntries(Object.entries(houses.land.kinds).map(([k, v]) => { const g = land.land.kinds[k]; return [k, { ...g, buildings: k === "town" ? town : v.buildings, open: k === "town" ? v.open : g.open, look: k === "town" ? v.look : g.look }]; })),
    furniture: union((k) => k.land.furniture), hidden: goods.land.hidden,
  };
  const work = { ...workOf(houses), ...Object.fromEntries(guests.map(([kind, k]) => [kind, workOf(k)[kind]])) }, callings = (k) => Object.fromEntries(Object.values(workOf(k)).map((w) => [w.calling, w]));
  const clad = callings(clothes), dressed = (w) => { const c = clad[w.calling]; return c ? { ...w, wears: c.wears, hat: c.hat } : w; }, stands = new Set(Object.values(recipe.kinds).flatMap((k) => k.buildings.map((b) => b.kind)));
  const inTown = new Set(town.map((b) => b.kind)), trades = only(work, inTown), outlying = only(work, new Set([...stands].filter((k) => !inTown.has(k))));
  const folk = { ...names.folk, colours: clothes.folk.colours, trades: Object.fromEntries(Object.entries(trades).map(([k, w]) => [k, dressed(w)])), outlying: Object.fromEntries(Object.entries(outlying).map(([k, w]) => [k, dressed(w)])) };
  const roles = new Set(Object.values(work).map((w) => w.role)), stocks = Object.fromEntries(Object.values(workOf(goods)).map((w) => [w.calling, goods.trade.traders[w.role]])), sellers = union((k) => k.trade.traders);
  // Somebody sells what their calling sells where the goods come from, or else what they sell at home.
  const traders = Object.fromEntries(Object.values(work).map((w) => [w.role, stocks[w.calling] ?? sellers[w.role]]).filter(([, t]) => t));
  const banker = Object.values(work).find((w) => lead.some((k) => k.trade.bank?.role === w.role)), bank = banker && lead.find((k) => k.trade.bank?.role === banker.role).trade.bank;
  // Where two kits teach one skill, it is one skill, and goes by what the first of them says of it.
  const firstOf = new Map(lead.flatMap((k) => [...Object.values(k.skills.taught), ...k.skills.secret]).reverse().map((s) => [s.name, s])), taught = Object.fromEntries(Object.entries(union((k) => k.skills.taught)).filter(([role]) => roles.has(role)).map(([role, s]) => [role, firstOf.get(s.name)]));
  const secret = houses.skills.secret, learned = new Set([...Object.values(taught), ...secret].map((s) => s.name)), places = union((k) => k.making.places), furnished = Object.values(recipe.furniture).flat(), hasPlace = (at) => !at || furnishedHas(recipe, places[at], furnished);
  const recipes = goods.making.recipes.filter((r) => hasPlace(r.at)).flatMap((r) => (!r.skill || learned.has(r.skill) ? [r] : r.isTrade ? [] : [without(r, "skill")]));
  const things = library(), night = sun === "never" && !land.land.region.closed ? read("data/night.json") : null, wide = houses.passage?.wide;
  const parts = {
    recipe, life: { loose: { indoors: goods.life.loose.indoors, outdoors: land.life.loose.outdoors }, weather: night?.weather ?? land.life.weather, player: {} },
    story: {
      ...read("kits/words.json"), ...without(houses.words, "robbers"), home: houses.words.home, money: goods.words.money, style: kit(base).words.style, stats: kit(base).words.stats,
      folk: { strong: joined(...all.map((k) => k.words.folk.strong)), frail: joined(...all.map((k) => k.words.folk.frail)) || undefined, roving: joined(...all.map((k) => k.words.folk.roving)), arms: only(union((k) => k.words.folk.arms), roles), sent: goods.words.folk.sent },
      outOfTheWay: land.words.outOfTheWay, sounds: houses === land ? houses.words.sounds : [...houses.words.sounds.filter((s) => s.near && s.near !== "water"), ...land.words.sounds.filter((s) => s.ground || s.near === "water")],
    },
    holding: { ...goods.holding, holds: lead.flatMap((k) => k.holding.holds) }, trade: { ...goods.trade, prices: union((k) => k.trade.prices), traders, ...(bank ? { bank } : { bank: undefined }) },
    skills: { ...houses.skills, own: [], taught }, making: { places: Object.fromEntries(Object.entries(places).filter(([, words]) => furnishedHas(recipe, words, furnished))), recipes },
    wild: { ...land.wild, towns: names.wild.towns, ground: { ...land.wild.ground, town: houses.wild.ground.town } }, folk,
    look: { ...without(land.look, "street"), ...(houses.look.street ? { street: houses.look.street } : {}), buildings: union((k) => k.look.buildings), cloth: union((k) => k.look.cloth) }, things,
    // Who is met on the way are the houses' people and those whose clothes are worn; what is met is the land's.
    ...(houses.passage && town.some((b) => b.kind === houses.passage.at) ? { passage: { at: houses.passage.at, by: houses.passage.by } } : {}),
    ...(wide ? { wideWords: { ...read("data/wides.json")[wide], ...(night && wide !== "dark" ? { weather: night.crossing } : {}) } } : {}),
    road: { folk: [...new Map([houses, clothes].flatMap((k) => k.road.folk).map((x) => [x.role, x])).values()], beasts: land.road.beasts },
  };
  parts.story.robbery = { ...parts.story.robbery, who: joined(...all.map((k) => k.words.robbers)) };
  for (const [k, v] of Object.entries(parts.trade)) if (v === undefined) delete parts.trade[k];
  if (!parts.story.folk.frail) delete parts.story.folk.frail;
  const mine = Object.fromEntries(Object.entries(own).map(([k, v]) => [k, typeof v === "string" ? read(v) : v]));
  const whole = { ...parts, ...Object.fromEntries(Object.entries(mine).map(([k, v]) => [k, laidOver(parts[k], v)])) };
  // Last of all, when it is known what the world adds and what the player starts with.
  return isObject(whole.making) && Array.isArray(whole.making.recipes) ? { ...whole, making: { ...whole.making, recipes: canBeMade(whole) } } : whole;
}
const without = (o, key) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));
/** The recipes whose stuff and tools can be come by: found, bought, or made by another of them. */
function canBeMade({ making: { recipes }, things, life, recipe, holding, trade }) {
  const found = [life.loose.indoors, life.loose.outdoors, life.player.carries ?? [], recipe.hidden.map((h) => h.kind), Object.values(holding.stores).flat(), holding.arms?.things ?? [], Object.values(trade.traders).flatMap((t) => Object.keys(t.sells))].flat();
  const known = new Set(found.map((x) => nameIn(things, x))), isKnown = (one) => [one].flat().some((x) => known.has(nameIn(things, x)));
  let left = recipes, kept = new Set(), before;
  do { before = kept.size; for (const r of left) if ([...(r.from ?? []), ...(r.tools ?? [])].every(isKnown)) { kept.add(r); if (r.gives) known.add(nameIn(things, r.gives)); } left = left.filter((r) => !kept.has(r)); } while (kept.size > before);
  return recipes.filter((r) => kept.has(r));
}
/** Whether some room that is really built has a piece of furniture that answers to these words. */
function furnishedHas(recipe, words) {
  const test = new RegExp(words, "i"), rooms = new Set(Object.values(recipe.kinds).flatMap((k) => k.buildings.flatMap((b) => [...b.rooms, ...(b.upper ?? [])])));
  return [...rooms].some((r) => (recipe.furniture[r] ?? []).some((f) => test.test(f)));
}

/** The names and the traveller a world needs before anybody has written them, out of its own lists. */
export function nameless(parts, seed) {
  const say = storyWords(parts.language?.code ?? DEFAULT), rng = random(seed, "nameless"), { starts, ends } = parts.wild.towns, places = rng.shuffle(starts.flatMap((a) => ends.map((b) => `${a}${b}`))), [region, town, farmland, forest, heath, water, ...beyond] = places, { folk } = parts, carries = rng.shuffle(parts.life.loose.indoors).slice(0, 3);
  // Whatever the world says for itself stands.
  return laidOver({
    recipe: { region: { name: region, sentence: `${parts.recipe.kinds.forest.look} ${parts.recipe.kinds.heath.look}`, creek: { name: say("creek.name", { name: water }) }, beyond: beyond.slice(0, 4) }, kinds: { town: { name: town }, farmland: { name: farmland }, forest: { name: forest }, heath: { name: heath } } },
    life: { player: { name: `${rng.pick([...folk.women, ...folk.men])} ${rng.pick(folk.surnames)}`, who: say("self.stranger"), carries, ties: false } },
    story: { title: region, called: say("self.traveller"), suggested: { might: 5, wits: 5, charm: 5, guile: 5 } },
  }, parts);
}

/** A world by its name, as `data/<name>.world.json` puts it together. */
export const worldNamed = (name, seed) => worldOf(read(`data/${name}.world.json`), seed);
/** A whole world out of what is written of it. One that nobody has written people for is given its names as well. */
export const worldOf = (made, seed = 1) => (made.data ? compose(made) : nameless(compose(made), seed));

/** What is wrong with how a world is put together, in words its writer can act on. */
export function mixFaults(made) {
  if (!isObject(made)) return ["a world must say which kit it is made of"];
  const { kit: base, mix = {}, also = [] } = made;
  const known = kitNames(), out = [], isKit = (k) => typeof k === "string" && known.includes(k);
  if (!isKit(base)) out.push(`kit must be one of ${known.join(", ")}`);
  if (!isObject(mix)) return [...out, "mix must say which part comes from which kit"];
  for (const [part, k] of Object.entries(mix)) { if (!PARTS.includes(part)) out.push(`there is no part called ${part}; there are ${PARTS.join(", ")}`); if (!isKit(k)) out.push(`${part} must come from one of ${known.join(", ")}`); }
  if (!Array.isArray(also)) return [...out, "also must be a list of kinds of house"];
  for (const kind of also) if (typeof kind !== "string") out.push("also must be a list of kinds of house, by name"); else if (!known.some((k) => kit(k).land.kinds.town.buildings.some((b) => b.kind === kind))) out.push(`no kit has a ${kind} in its towns`);
  return out;
}

/** What a finished world leaves undrawn, or bare. */
export function lookFaults({ look, recipe }) {
  const out = [];
  for (const [ground, k] of Object.entries(recipe.kinds)) {
    if (!look.ground?.[ground] || !look.leaves?.[ground]) out.push(`look needs a colour for the ${ground} and its leaves`);
    for (const b of k.buildings) { const s = look.buildings?.[b.kind]; if (!s?.wall || !s.wallTint || !s.roof || !s.roofTint || !s.floor) out.push(`${b.kind} has no look, or one without a wall, a roof or a floor`); }
  }
  return out;
}

/** What is wrong with a kit by itself. The checks on a finished world find the rest. */
export function kitFaults(name) {
  if (!kitNames().includes(name)) return [`there is no such kit; there are ${kitNames().join(", ")}`];
  const out = PIECES.filter((p) => !existsSync(new URL(`kits/${name}/${p}.json`, HERE))).map((p) => `${name} has no ${p}.json`);
  if (out.length) return out;
  const k = kit(name), kinds = Object.values(k.land.kinds).flatMap((x) => x.buildings), work = workOf(k), seen = new Map(), things = library();
  for (const b of kinds) { if (!k.look.buildings[b.kind]) out.push(`${b.kind} has no look`); for (const r of [...b.rooms, ...(b.upper ?? [])]) if (!k.land.furniture[r]?.length) out.push(`the ${r} of the ${b.kind} has nothing in it`); }
  for (const b of kinds.filter((x) => x.how_many !== "few" || work[x.kind])) if (!work[b.kind] && k.land.kinds.town.buildings.includes(b)) out.push(`nobody works in the ${b.kind}`);
  for (const [kind, w] of Object.entries(work)) { if (!kinds.some((b) => b.kind === kind)) out.push(`somebody works in the ${kind}, and there is none`); if (!w.calling) out.push(`the ${w.role} has no calling`); else if (seen.has(w.calling) && seen.get(w.calling) !== w.role) out.push(`the ${w.role} and the ${seen.get(w.calling)} have one calling`); seen.set(w.calling, w.role); }
  for (const r of k.making.recipes) for (const x of [r.gives, ...(r.improves ?? [])].filter(Boolean)) if (!k.trade.prices[nameIn(things, x)]) out.push(`${x} can be made, and has no price`);
  for (const role of Object.keys(k.words.folk.arms)) if (!Object.values(work).some((w) => w.role === role)) out.push(`the ${role} has a weapon, and nobody has that work`);
  if (!k.land.kinds.town.buildings.some((b) => b.kind === k.words.gather)) out.push(`people gather in the ${k.words.gather}, and there is none in town`);
  return out;
}

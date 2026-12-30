// One game: its saved state, and what the player can do to it. The state `S` is plain JSON, so saving,
// undoing and trying a change out on a copy are all the same operation.
import { changeBack, crossingMoon, isAnimal, moonStop, natureAction, natureChoice, natureRefuses, natureWords, namesOwnNature, sameNature, seesDark, tellOwnNature, warnBefore } from "./own-nature.mjs";
import { askHand, isAskHand } from "./asks.mjs";
import { isNightBeast, isSleeping, mentionsNature, natureLeaks, settleNature, tendNatures } from "./natures.mjs";
import { askWhere, bodyOf, deathsOn, endSighting, isSuspicionVisit, leaveQuestions, meetQuestions, noteSighting, watchers } from "./unseen.mjs";
import { isDark } from "./sky.mjs";
import { beginBonds, hearWord, namedTies, renewBonds } from "./bonds.mjs";
import { eavesdrop, isConcealed, isMeeting, moundAt, newFame, setUpStand, uncover, walkedInOn, withOutfit } from "./fame.mjs";
import { fill, newHoard, withHoard } from "./hoard.mjs";
import { greatNames, greatSeen, harmDone, newGreat, withGreat } from "./great.mjs";
import { chill, climb, faceAhead, highWords, makeFire, withWarmth } from "./climbing.mjs";
import { lookOut, newTraps, trapNames } from "./traps.mjs";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { askedAbout, bloodPrice, heardDeeds } from "./regard.mjs";
import { applyAll, ARMS_FULL, deed, delivered, seenSearching } from "./changes.mjs";
import { advance, callOff, wakeTowns, noticePlayer, passBy, wishOf, newFactions, PATIENCE, QUIET, sendSomebody, turnAway, isBloodVisit, isNatureVisit, isRegardVisit, visitStillFits } from "./factions.mjs";
import { bearing, far, Ground, PACE, REACH, worldOf } from "./ground.mjs";
import { ask as askMaster, finish, languageLines, leaks, prompt, untold } from "./master.mjs";
import { FLOOR, Holding } from "./holding.mjs";
import { armful, breakOff, callThem, heldBy, isClear, sheetFault, squareUp, standDown, strikeUnbidden } from "./fight.mjs";
import { isBeset, make, order, ordersFrom, skillUsed, worksHere } from "./making.mjs";
import { newMasks } from "./masks.mjs";
import { namer } from "../lang/words.js";
import { DEFAULT, Message, message, readingOf, storyWords } from "./words.mjs";
import { faced, lookAhead, stopOnTheWay, tend, appear } from "./road.mjs";
import { hearQuarrels, shift } from "./standing.mjs";
import { featFrom, hearTales } from "./tales.mjs";
import { hasLight, delvedIn, delvesOf, isBlind } from "./delve.mjs";
import { belowFrom, enter, facedBelow, fallBelow, limitsOf, newDens, tendDen } from "./dwellers.mjs";
import { remediesAt, restWounds, withRemedies, wouldHeal } from "./remedies.mjs";
import { STILL } from "./peaks.mjs";
import { centre } from "../../walkable-tests/world/src/sketch.js";
import { beside } from "./wild.mjs";
import { Routes } from "./routes.mjs";
import { animalsOf, buyAnimal, helpInFight, isAlong, join, MOST, newParty, saidSo, stockTowns, tell, tendParty } from "./party.mjs";
import { crossingHere, fit, rescue, setOut, stock, trekOn, WIDE, wideParts } from "./trek.mjs";
import { barred, cross, docksOf, HOME_ZONE, onTheWay, passagesHere, termsOf, withWorldPeoples, zoneOf } from "./zones.mjs";
import { become, hasTies, newSelf } from "./self.mjs";
import { peopleOf, withPeople } from "./peoples.mjs";
import { castsOf, plainFirst, settleTowns, townAt, writeIn } from "./casts.mjs";
import { impressed } from "./memory.mjs";
import { lessonsFrom, lockLook, newSkills, ownSkills, practise, teach } from "./skills.mjs";
import { bank, buy, canPayOff, isBeastly, countUp, NO_MAKESHIFT_TRADE, NO_MONEY, NO_TILL, NOT_BOUGHT, NOT_SOLD, peaceOf, pence, priceOf, rob, sell, shopsHere, trueSums, wrongSums } from "./trade.mjs";
import { DAY, firstName, hourOf, presentAt, settlePeople } from "./people.mjs";
import { briefing, isInReach, keyFor, scene, shut, strangerWords } from "./scene.mjs";
import { asidePrompt, isToMaster, soundHere } from "./telling.mjs";
import { view } from "./view.mjs";

/** What the player is told when there is no deal, by the reason the rules give. */
const NO_DEAL = { [NO_MONEY]: "no.money-for-that", [NOT_SOLD]: "no.not-for-sale", [ARMS_FULL]: "no.arms-full", [NOT_BOUGHT]: "no.do-not-buy", [NO_MAKESHIFT_TRADE]: "no.makeshift-trade", [NO_TILL]: "no.no-till" };
const START = DAY + 8 * 60, TURN = 10, FARTHEST = 320, UNDOS = 20, WORDS = 400, TRIES = 2, PATH = 90, PACES = 3, PICKING = 10;
/** A plain no. It has the name of a sentence, or a message made already, so that the page can say it in the player's language. */
export class Refusal extends Error { constructor(name, values) { const m = name instanceof Message ? name : message(name, values); super(String(m)); this.say = m.say; } }

/** Where a story begins: on the road, unless the world says in town, or as far from anybody as this land has. */
function whereTo({ ground }, begins, inn) {
  if (begins === "town" && inn) return ground.door(inn);
  if (begins !== "nowhere") return ground.world.sketch.start.at;
  const gap = (h) => Math.min(...ground.buildings.map((b) => far(b.at, h.centre)));
  return ground.hexes.filter((h) => h.kind !== "town").reduce((a, b) => (gap(b) > gap(a) ? b : a)).centre;
}

/** An older save says nothing of dungeons. There are none in the country the player knew by then, nor beside it, and it is the same in every turn that can be taken back. */
function spareKnown(now, one) {
  const of = (zone) => (zoneOf(now) === zone ? now : now.away?.[zone])?.wandered ?? [], known = (zone) => [...new Set(of(zone).flatMap((id) => [id, ...beside(id)]))];
  // Whoever had gone very far before there were mountains keeps the gentle land they know.
  const isFar = (zone) => known(zone).some((id) => far(centre(...id.split(",").map(Number)), [0, 0]) > STILL);
  one.isFlat ??= isFar(zoneOf(one)); for (const [zone, left] of Object.entries(one.away ?? {})) left.isFlat ??= isFar(zone);
  one.undelved ??= known(zoneOf(one)); for (const [zone, left] of Object.entries(one.away ?? {})) left.undelved ??= known(zone);
}

export class Game {
  /**
   * `content` is { recipe, life, data }. `saved` is what `toSave` gave, or nothing for a new game. `zones` are the other places of
   * this world that have been made so far, by their names: { parts, seed, towns }.
   */
  constructor(content, seed, saved = null, towns = {}, zones = {}) {
    if (saved && !saved.S) throw new Error("that is not a saved game");
    const S = saved?.S ?? null;
    this.places = new Map(); this.made = content.made; this.worldSeed = content.made?.seed ?? seed;
    /** Where one can go from here, and what the first place is called. */
    this.zones = content.passages ?? []; this.homeName = content.recipe.region.name;
    this.homeNames = content.language?.names ?? {}; this.homePeoples = content.peoples; this.homeNatures = content.natures;
    this.firstNature = natureChoice(content.life.player.nature);
    this.playerPeople = peopleOf(this.homePeoples, content.life.player.people);
    /** The great empty stretch of this world, and the words for it. It is a place of its own, in which nobody lives. */
    this.homeWide = content.wide ?? null; this.homeWords = content.wideWords ?? null;
    if (this.homeWide) this.addZone(WIDE, wideParts(content), this.homeWide.seed);
    for (const [id, z] of Object.entries(zones)) this.addZone(id, z.parts, z.seed, z.towns);
    // The first place is of the land the story began on, whatever one a save stands in now.
    const first = S && zoneOf(S) !== HOME_ZONE ? S.away[HOME_ZONE] : S;
    this.addZone(HOME_ZONE, content, first?.seed ?? seed, towns, Boolean(first && !first.rules));
    this.past = saved?.past ?? [];
    this.log = [];
    /** What code has to tell of a fight, until it is written down. */
    this.asides = [];
    /** What was paid and taken this turn, in words. */
    this.receipts = [];
    this.bind(HOME_ZONE);
    if (S) for (const one of [S, ...this.past]) spareKnown(S, one);
    // Whoever has been met by now gets no family that was never spoken of, whichever turn is gone back to and wherever they live.
    if (S) for (const one of this.past) for (const [zone, left] of Object.entries(one.away ?? {})) if (!left.bonds) left.kinless = (zoneOf(S) === zone ? S : S.away?.[zone])?.met ?? [];
    for (const one of [S, ...this.past]) if (one) { this.bind(zoneOf(one)); this.renew(one, (zoneOf(one) === zoneOf(S) ? S : S.away?.[zoneOf(one)] ?? one).met); }
    this.S = S ?? this.begin();
    // An older save may stand just past the edge of the land.
    if (this.S.node.at && !this.ground.isInRegion(this.S.node.at)) this.S.node.at = this.ground.settle(this.S.node.at);
  }

  /** The state of the story. Whichever place it stands in is the one that everything else here speaks of. */
  get S() { return this.state; }
  set S(state) { this.state = state; if (!state) return; this.bind(zoneOf(state)); if (state.isFlat) this.ground.flatten(); if (state.undelved) this.ground.spare(state.undelved); }

  /** Makes another place known. Its land is built when somebody first gets there. */
  addZone(id, { data, ...content }, seed, towns = {}, isOld = false) { this.places.set(id, { id, data, content: withWorldPeoples({ ...content, natures: this.homeNatures }, this.homePeoples), seed, towns, isOld, built: null }); }
  /** Whatever is lost and sought in any place of this world: there is one of each. */
  get treasures() { return [...this.places.values()].map((p) => p.data?.factions.find((f) => f.goal === "find")?.target).filter(Boolean); }
  hasZone(id) { return this.places.has(id); }
  bind(id) {
    if (this.bound === id) return;
    const place = this.places.get(id); if (!place) throw new Error(`there is no place called ${id}`);
    // What was worked out of the one that is left is kept with it.
    if (this.bound) this.places.get(this.bound).casted = this.casted;
    this.bound = id; this.casted = place.casted;
    if (!place.built) place.built = this.#build(place);
    Object.assign(this, place.built);
  }
  #build({ id, data, content: written, seed, towns, isOld }) {
    // What makes people well is laid over every world, also over those that were made before there was any of it.
    const wonders = limitsOf(this.made?.draft), light = delvesOf(written.made ? written.made.mix?.land ?? written.made.kit : "old-country")?.light, healed = withRemedies(withOutfit(written, light), wonders), warmed = withWarmth(healed.content), { content, names: dear } = withHoard(warmed.content), { remedies } = healed, ofGreat = greatNames(content.language?.code), called = { ...ofGreat.names, ...dear, ...warmed.names, ...healed.names, ...trapNames(content.language?.code) };
    const out = { trade: undefined, skills: undefined, making: undefined, passage: undefined, road: undefined, folk: undefined, language: undefined, peoples: undefined, ...content, parts: { data, ...content }, made: this.made };
    /** What has been written of towns beyond, by their hexes. It is kept apart from the state, so that nothing taken back loses it. */
    out.towns = towns; out.seed = seed;
    /** The sorts of animals that live with people here. */
    out.animals = content.recipe.region.isWide ? null : animalsOf(content.made ? content.made.mix?.houses ?? content.made.kit : "old-country", content.language?.code);
    // Whatever the player brings from the first place keeps its name.
    if (out.language && id !== HOME_ZONE) out.language = { ...out.language, names: { ...this.homeNames, ...out.language.names } };
    Object.assign(out, { wonders, remedies, goodsKit: content.made?.mix?.goods ?? content.made?.kit ?? "old-country" }); if (out.language) out.language = { ...out.language, names: { ...called, ...out.language.names }, women: { ...ofGreat.women, ...out.language.women } };
    const delves = delvesOf(content.made ? content.made.mix?.land ?? content.made.kit : "old-country", content.language?.code);
    if (out.language && delves) out.language = { ...out.language, names: { ...delves.names, ...out.language.names } };
    out.lantern = delves?.light ?? null; out.landKit = content.made?.mix?.land ?? content.made?.kit ?? "old-country";
    // Whoever wrote this world, what it says of those below is held to what was asked of it.
    out.below = content.below && this.made?.draft ? belowFrom(content.below, this.made.draft, () => {}) : undefined;
    /** What code tells in the story, in the language the world was made in. It never changes; the language of the page is another matter. */
    out.say = storyWords(out.language?.code ?? DEFAULT);
    /** Things go by fixed English names. These give what they are called in the story: with an article to be bent, or as it is shown. */
    const { full, shown } = namer(out.language?.names, out.say, () => this.S?.names ?? {});
    out.named = full; out.shown = shown;
    /** What the words of the story mean, by the rules of its language. */
    out.reads = readingOf(out.say.code);
    out.ground = new Ground(out.recipe, seed, { ...out.wild, ground: { mountain: highWords(content.language?.code), ...out.wild?.ground }, houses: out.folk?.houses }, isOld ? null : new Set([...(data?.people.flatMap((p) => [p.home, p.work]) ?? []), ...(data?.factions.map((f) => f.target) ?? [])]), delves);
    /** The people and factions the world was written with: those of the first town and the land round it. If nobody wrote any, plain folk. */
    out.first = data ?? { people: out.folk ? plainFirst(out, out.ground, seed) : [], factions: [] };
    out.ground.routes = new Routes(out.ground);
    out.holding = new Holding(out.ground, content.holding, seed);
    // None of these has to be there: a world may ask nothing of the player, have lost nothing, and have no factions at all.
    out.thingName = out.first.factions.find((f) => f.goal === "find")?.target ?? null;
    return out;
  }

  /** Everybody there is, and every faction, whatever town they belong to. Ask `folkNear` for those who might be met. */
  get data() { return castsOf(this).data; }
  /** The town somebody belongs to, or a faction, with its houses, ways and inn. */
  castOf(name) { return castsOf(this).own.get(name); }
  person(name) { return withPeople(castsOf(this).at.get(name), this.peoples); }
  /** The number by which the page asks after somebody. It is theirs for as long as they are in the story, whoever else comes or goes. */
  numberOf(name) { return this.S.people[name].no ?? this.first.people.findIndex((p) => p.name === name); }
  personAt(n) { return this.first.people[n] ?? this.data.people.find((p) => this.S.people[p.name].no === n) ?? null; }
  /** What somebody's trade is called: some languages have another word for it when it is a woman's. */
  roleOf(name) { const p = this.person(name); return (p.sex === "woman" && this.language?.women?.[p.role]) || p.role; }
  faction(name) { return this.data.factions.find((f) => f.name === name); }
  factionOf(name) { return this.data.factions.find((f) => f.members.includes(name))?.name ?? null; }

  /** Fills in what an older save did not keep, from what it did. */
  renew(S, met = S.met) {
    if (this.peoples) S.wrongs ??= [];
    S.been ??= [...new Set(S.seen.rooms.map((id) => this.ground.building(id).id))];
    if (S.coming && S.coming.isQuiet === undefined) S.coming.isQuiet = QUIET.has(S.coming.ask.kind);
    S.boxes ??= {}; S.searched ??= {}; S.notice ??= null; S.stole ??= null; S.stats ??= null; S.held ??= null; S.foe ??= null; S.made ??= []; S.sales ??= {}; S.wandered ??= []; S.self ??= newSelf(this.life, this.story); S.isDone ??= false; S.ties ??= true; S.casts ??= []; S.sent ??= null; S.lastSeen ??= null; S.names ??= {};
    countUp(this, S); newSkills(S); newParty(S); newDens(S); newTraps(S); newHoard(S); newFame(S); newGreat(this, S);
    S.masks ??= newMasks(this.first, S.seed); for (const p of [...(S.road?.people ?? []), ...S.tame, ...S.dwell]) S.masks[p.name] ??= { nature: "plain", heart: null }; S.lies ??= []; S.known.hearts ??= []; S.known.bonds ??= []; renewBonds(this, S, [...new Set([...met, ...S.known.people])]);
    if (!S.known.quarrels) { S.known.quarrels = []; for (const text of [...S.story.map((t) => t.telling), ...S.journal.map((j) => j.text)]) hearQuarrels({ S, data: this.data, say: this.say, reads: this.reads }, text); }
    // When each faction last came, and about what, is all in the journal. Only saves of the first story are that old, so its words are the ones to look for.
    const KINDS = { "to put the case": "survey", "to hear whether": "press", "to ask the player to carry": "letter", "to thank": "thanks", "to ask, on": "help", "to warn": "warning", because: "demand" };
    for (const [name, f] of Object.entries(S.factions)) if (!f.came) {
      f.came = {};
      for (const j of S.journal) { const text = j.how === "told" && j.text.split(` came to find you from ${name}, `)[1], kind = text && Object.keys(KINDS).find((k) => text.startsWith(k)); if (kind) f.came[KINDS[kind]] = j.day * DAY + j.hour * 60; }
    }
    if (S.dealings) return;
    S.dealings = [];
    for (const l of S.letters) { const j = S.journal.find((x) => x.text === `You brought ${l.to} the letter from ${l.from}`); if (j) delivered(S, l, j.day * DAY + j.hour * 60, j.day * DAY + j.hour * 60 + 59); }
  }

  /** What a building is called where the player stands: in its own town, just what it is. */
  placeName(b) { return b.town && townAt(this, this.spot())?.name === b.town ? b.kind : this.ground.nameOf(b); }
  /** What this world asks the player to decide, or null if it asks nothing. */
  get choice() { return this.story.choice ?? null; }
  /** The same, for one faction: what the player was asked to decide is the first town's business, and nobody else's. */
  choiceOf(faction) { return this.choice && this.castOf(faction)?.isHome ? this.choice : null; }
  /** What others call the player when they talk of them. */
  get called() { return this.S.self.called; }

  toSave() { return { S: this.S, past: this.past }; }

  /** A story in this place from `base` on, in minutes. The hours before the player comes are always the same. */
  begin(base = 0) {
    const { first, ground, seed, life, story } = this, inn = ground.ofKind(story.gather)[0], start = { at: whereTo(this, life.player.begins, inn) };
    this.S = {
      ...(this.bound === HOME_ZONE ? {} : { zone: this.bound }), seed, turn: 1, min: base, isPlaying: false, node: { at: ground.settle(start.at) }, key: "", open: [], unlocked: [], found: [], allowed: [],
      carried: [...life.player.carries, ...(this.story.money ? [this.story.money] : [])], loose: {}, offers: {}, letters: [], deals: [], dealings: [], lies: [], masks: newMasks(first, seed), wounds: 0, been: [], trip: null, notice: null, boxes: {}, searched: {}, stole: null, stats: null, held: null, foe: null, made: [], sales: {}, wandered: [], self: newSelf(life, story), isDone: false, ties: hasTies(life), rules: 2, casts: [], sent: null, lastSeen: null, names: {},
      seen: { buildings: [], rooms: [], places: [] }, known: { people: first.people.map((p) => p.name).filter((n) => life.player.who.includes(n)), factions: [], wishes: [], members: [], hearts: [], bonds: [], quarrels: [], places: inn ? [inn.id] : [] },
      people: settlePeople(first, ground, seed), holders: {}, survey: {}, ...newFactions(first, ground, seed, story),
      ...(this.peoples ? { wrongs: [] } : {}),
      ...(this.firstNature ? { ownNature: { ...this.firstNature, fed: base + START } } : {}),
      events: [], marks: [], pending: [], coming: null, quiet: 0, sounds: [], story: [], journal: [], met: [], undelved: [], isFlat: false,
    };
    if (!this.recipe.region.isWide) settleNature(this, "home", first.people);
    countUp(this, this.S); newSkills(this.S); newParty(this.S); newDens(this.S); newTraps(this.S); newHoard(this.S); newFame(this.S); beginBonds(this);
    // The factions were at it before the player came, so there is already something to walk into.
    advance(this, START);
    newGreat(this, this.S);
    Object.assign(this.S, { isPlaying: true, pending: [] });
    this.arrive(this.S.node, 0, true);
    // A stranger who is expected is news, and somebody has come out to meet them.
    this.S.quiet = PATIENCE;
    if (this.S.ties) this.S.lastSeen = { at: this.spot(), min: this.S.min };
    this.meetAtOnce();
    this.tellPlainly();
    return this.S;
  }
  /** Another place as somebody finds it who gets there at such a time and is expected by nobody. They come out where the passage does. */
  beginAt(min) {
    this.begin(Math.max(0, min - START)); const { S } = this, [b] = docksOf(this);
    Object.assign(S, { ties: false, coming: null, sent: null, lastSeen: null, notice: null });
    for (const one of Object.values(S.people)) one.errand = null;
    if (b) this.arrive({ room: this.ground.hall(b).id }, 0);
    return S;
  }

  /** Making ready for a crossing of one's own, setting out, and each day of it. Every one of them gives the name of a refusal, or nothing. */
  #crossing(work, isDay = false) {
    return this.attempt(() => {
      this.needsHands();
      const { S } = this;
      if (S.foe) throw new Refusal("no.foe-here");
      if (S.wounds >= 3) throw new Refusal("no.walk-wounds");
      if (isDay && S.trek && warnBefore(this, S.min + DAY) !== undefined) { advance(this, DAY); return; }
      const no = work(); if (no) throw new Refusal(no);
    });
  }
  fitOut(means) { return this.#crossing(() => (!crossingHere(this, this.S.node.room ? this.ground.building(this.S.node.room) : null) ? "no.trek-here" : typeof means === "string" && fit(this, means, "buy") ? "no.money-for-that" : typeof means === "string" ? null : "no.trek-here")); }
  stockUp(days) { return this.#crossing(() => stock(this, days)); }
  setOut() { return this.#crossing(() => setOut(this)); }
  trek(how) { return this.#crossing(() => trekOn(this, how), true); }

  /** Aboard, and away. The terms were settled by paying what is asked, or by what the player was last asked about. */
  board(to, how = "pay") {
    return this.attempt(() => {
      this.needsHands();
      const { S } = this, building = S.node.room ? this.ground.building(S.node.room) : null, no = barred(this, building, to, how, this.asked); if (no) throw new Refusal(no);
      const p = passagesHere(this, building).find((x) => x.id === to);
      if (!this.hasZone(to)) throw new Refusal("no.passage-yet");
      const terms = termsOf(p, how);
      const end = S.min + terms.hours * 60, warning = warnBefore(this, end);
      if (warning !== undefined) { advance(this, warning - S.min); return; }
      const morning = crossingMoon(this, end, () => {});
      if (morning > end) terms.hours += (morning - end) / 60;
      if (this.trade) S.coins -= terms.fare;
      cross(this, to, terms);
      // One comes out where the passage does, wherever one stood when this place was left.
      const [b] = docksOf(this); if (b) this.arrive({ room: this.ground.hall(b).id }, 0);
      const now = this.S, { line, wound, lost } = morning !== null ? { line: "passage.quiet-1", wound: 0, lost: 0 } : onTheWay(this, to, how); now.wounds = Math.min(2, now.wounds + wound); if (lost) now.coins -= lost;
      const time = { n: Math.round(terms.hours / 24), hours: terms.hours }, told = [this.say(terms.hours >= 36 ? "passage.days" : "passage.hours", { by: this.named(p.by), place: p.name, ...time }), this.say(line, { sum: lost ? pence(this, lost) : "" })].join(" ");
      this.note("done", this.say("journal.passage", { by: this.named(p.by), place: p.name })); this.asides.push(told);
    });
  }

  /** At the very beginning whoever is sent has walked already. */
  meetAtOnce() {
    const { S } = this;
    sendSomebody(this);
    if (S.sent) { const { who, faction, ask, isQuiet, from } = S.sent; S.people[who].errand = null; Object.assign(S, { sent: null, coming: { stage: 0, who, faction, ask, isQuiet, from } }); }
  }

  // --- Moving about ---

  keyOf(node) { return node.room ?? node.yard ?? `out:${node.at.map((v) => Math.round(v / 25)).join(",")}`; }

  /** What lies about in a place before anybody has touched it. */
  lyingAt(node, key) {
    const { S, ground, life } = this, out = node.yard ? [] : random(S.seed, "loose", key).shuffle(node.room ? life.loose.indoors : life.loose.outdoors).slice(0, 2);
    out.push(...remediesAt(this, node, key));
    // Somebody left a light at the way into every dungeon, or nobody without one could see it.
    if (node.room && ground.building(node.room).isDelve && ground.room(node.room).isLit) out.push(this.lantern);
    if (node.room) for (const l of ground.links(ground.building(node.room))) if (l.lock?.key === node.room && !S.unlocked.includes(l.id)) out.push(keyFor(this, l));
    return out;
  }
  /** Far from the first region, a place where nothing was touched need not be remembered: it will be the same again. */
  leaveAsFound() {
    const { S, ground } = this, { node, key } = S;
    if (!key || !S.loose[key] || (node.at ? ground.wild.outBy(node.at) <= 0 : !ground.building(node.room ?? node.yard).isWild)) return;
    if (S.loose[key].join("|") === this.lyingAt(node, key).join("|")) delete S.loose[key];
  }

  arrive(node, minutes, isFirst = false) {
    const { S, ground } = this, before = (this.peoples && S.wrongs?.length || S.ownNature?.known || S.ownNature?.rumours) ? townAt(this, this.spot()) : null;
    this.leaveAsFound();
    const hasMoved = this.keyOf(node) !== S.key || (node.at && far(node.at, this.spot()) >= 1);
    if (hasMoved) {
      endSighting(S);
      if (S.ownNature?.bolt) delete S.ownNature.bolt;
    }
    S.node = node;
    S.key = this.keyOf(node);
    // A noise that was not told is lost once the player has moved on; a sight is not.
    S.pending = S.pending.filter((p) => p.how === "seen" || p.key === S.key);
    if (minutes) advance(this, minutes, false, !hasMoved);
    node = S.node;
    if (hasMoved && S.ownNature?.metHere?.length) {
      const here = presentAt(this, node);
      S.ownNature.metHere = S.ownNature.metHere.filter((name) => here.includes(name));
    }
    if (S.isPlaying) { settleTowns(this); harmDone(this); wakeTowns(this); stockTowns(this); tendNatures(this); noticePlayer(this, !isFirst); turnAway(this, before); }
    if (!isAnimal(this) && hasMoved && S.bodies?.length) {
      const here = presentAt(this, node);
      leaveQuestions(this, here); meetQuestions(this, here);
    }
    if (!(S.key in S.loose)) {
      S.loose[S.key] = this.lyingAt(node, S.key);
    }
    const add = (list, id) => { if (!list.includes(id)) list.push(id); };
    if (node.room) { add(S.seen.rooms, node.room); add(S.seen.buildings, ground.building(node.room).id); add(S.been, ground.building(node.room).id); }
    if (node.at) {
      this.visit(node.at);
      const near = ground.around(node.at);
      for (const b of near.buildings) if (far(ground.door(b), node.at) < 90 && !isConcealed(this, b)) { add(S.seen.buildings, b.id); if (far(ground.door(b), node.at) < 45) add(S.known.places, b.id); }
      for (const p of near.places) if (far(p.at, node.at) < 90) add(S.seen.places, p.id);
    }
    if (S.foe && isClear(this)) { const { foe } = S; this.asides.push(breakOff(this)); if (S.wounds >= 3) this.carriedHome(foe); }
    // Whoever has gone their way in the meantime is not fighting anybody.
    else if (S.foe && (S.min > S.foe.until || !presentAt(this, S.node).includes(S.foe.who))) standDown(this);
    chill(this);
    if (S.isPlaying) { tend(this); const below = delvedIn(this); if (below) fill(this, ground.building(below.id)); enter(this); if (below) { lookOut(this); eavesdrop(this); } else setUpStand(this); tendDen(this); greatSeen(this); }
  }

  /** Somebody who has stood at a door has been to the place. */
  visit(at) {
    const { S, ground } = this, { id } = ground.hexAt(at);
    if (!ground.wild.isHome(id) && !S.wandered.includes(id)) S.wandered.push(id);
    for (const b of ground.around(at).buildings) if (!this.S.been.includes(b.id) && far(this.ground.door(b), at) < REACH && !isConcealed(this, b)) this.S.been.push(b.id);
  }

  /** Where a way out leads. */
  through(l) {
    if (l.end) return l.end;
    const { ground, S } = this, here = S.node.room ?? S.node.yard, b = ground.building(l.id);
    const other = l.ends.find((e) => e !== here && (here || !e.startsWith("ground:")));
    if (other.endsWith("/yard")) return { yard: other };
    if (!other.startsWith("ground:")) return { room: other };
    return { at: ground.settle(l.cls === "gate" ? l.at : l.id.endsWith("/front") ? ground.door(b) : worldOf(b, [l.at[0], l.at[1] === 0 ? -2.5 : l.at[1] + 2.5])) };
  }

  spot() { const { S, ground } = this; return S.node.at ?? (S.node.room ? ground.door(ground.building(S.node.room)) : ground.door(ground.building(S.node.yard))); }

  walkTo(p) {
    let to = this.ground.settle(p);
    const from = this.spot(), pace = isAnimal(this) && !this.S.node.room ? 1.5 : 1;
    let minutes = pace === 1 ? this.ground.minutes(from, to) : Math.ceil(this.ground.minutes(from, to) / pace);
    const warning = moonStop(this, this.S.min + minutes);
    if (warning !== undefined && warning < this.S.min + minutes) {
      const left = warning - this.S.min, gap = left / minutes, stop = from.map((x, i) => x + (to[i] - x) * gap);
      to = this.ground.isClear(stop) ? stop : from; minutes = left;
    }
    if (warning === this.S.min && minutes === 0) { advance(this, 0); return; }
    const stop = this.S.node.at || this.S.node.room || this.S.node.yard ? stopOnTheWay(this, from, to, minutes) : null;
    if (!stop) { this.arrive({ at: to }, minutes); return; }
    this.arrive({ at: stop.at }, stop.minutes);
    if (appear(this, from)) { if (stop.minutes < minutes) this.asides.push(this.say("road.stopped")); } else if (stop.minutes < minutes) this.arrive({ at: to }, minutes - stop.minutes);
  }
  bearingTo(from, to) { return bearing(from, to); }

  rest(minutes) {
    const { S } = this, before = S.min;
    advance(this, minutes, true); chill(this);
    tend(this);
    if (S.min - before >= 360) restWounds(this);
    greatSeen(this);
  }

  // --- What the player comes to know ---

  note(how, text, isPrivateNature = false) { if (!isPrivateNature) hearQuarrels(this, text); this.S.journal.push({ day: Math.floor(this.S.min / DAY), hour: Math.floor(hourOf(this.S.min)), how, text, ...(isPrivateNature ? { isPrivateNature } : {}) }); }

  learnFaction(name, members = [], hasWish = true) {
    const { known } = this.S;
    if (!known.factions.includes(name)) known.factions.push(name);
    if (hasWish && !known.wishes.includes(name)) { known.wishes.push(name); const F = `${name[0].toUpperCase()}${name.slice(1)}`, wish = wishOf(this, this.faction(name)); this.note("faction", this.choiceOf(name) ? this.say.fill(this.choice.note, { F, wish }) : this.say("journal.wish", { faction: F, wish })); }
    for (const m of members) if (this.factionOf(m) === name && !known.members.includes(m)) known.members.push(m);
  }

  /** Takes in a piece of news. Who told it is written down too, since not everybody tells the truth. */
  hear(e, how, by = null) {
    if (e.heard !== null) return;
    e.heard = this.S.min;
    if (e.kind === "brawl" && !this.S.known.quarrels.includes(e.faction)) this.S.known.quarrels.push(e.faction);
    this.note(how, this.saidBy(by, e.text));
    for (const f of this.data.factions) if (e.text.includes(f.name)) this.learnFaction(f.name, [], false);
  }

  saidBy(name, text) { const p = name && this.person(name); return p ? this.say("journal.says", { who: this.S.known.people.includes(name) ? name : strangerWords(this, p), text }) : text; }

  /** Takes in a lie as if it were news. The truth stays unheard, for somebody else to tell. */
  believe({ by, event, text }) {
    if (this.S.lies.some((l) => l.who === by && l.event === event)) return;
    this.S.lies.push({ who: by, event, text, min: this.S.min });
    this.note("told", this.saidBy(by, text));
    for (const f of this.data.factions) if (text.includes(f.name)) this.learnFaction(f.name, [], false);
  }

  /** Writes down the news that was told, and only that. Whatever was left out stays new. */
  settleNews(s, news) {
    const { S, ground } = this;
    for (const { kind, ref } of news) {
      if (kind === "seen") this.hear(S.events[ref.event - 1], "seen");
      if (kind === "heard") { const e = S.events[ref.event - 1]; this.note("heard", s.building?.id === e.building ? this.say("journal.noise-inside", { noise: ref.noise }) : this.say("journal.noise", { place: this.named(ground.building(e.building).kind), noise: ref.noise })); }
      if (kind === "seen" || kind === "heard") S.pending = S.pending.filter((p) => p.event !== ref.event);
      if (kind === "mark") { const m = S.marks.find((x) => x.event === ref); m.noticed = true; this.note("seen", this.say("journal.mark", { place: this.named(ground.building(m.building).kind), text: m.text })); }
      if (kind === "coming" && S.coming) { S.coming.stage = 1; S.people[ref].post = { node: S.node, until: S.min + 90 }; }
      // Time may have passed in the same turn, and whoever it was given up and gone.
      if (kind === "visitor" && S.coming?.who === ref) this.welcome();
      if (kind === "aside" && S.coming) { Object.assign(S.coming, { hushed: true, until: S.min + 240 }); S.people[ref].post = { node: { ...S.node }, until: S.min + 30 }; }
    }
    S.quiet = news.length ? 0 : S.quiet + 1;
    // A visitor the player walked away from gives up.
    if (S.coming?.stage === 1 && !S.coming.hushed && !presentAt(this, S.node).includes(S.coming.who)) passBy(this);
  }

  /**
   * What the player can hear or see for themselves needs no game master: footsteps, noises, and marks on
   * a door. Code writes them down in a line each, at no cost.
   */
  tellPlainly() {
    const s = scene(this), { S, ground } = this, isDiscovery = (n) => n.kind === "seen" && ["found-dead", "nature-sign"].includes(S.events[n.ref.event - 1]?.kind);
    const news = s.news.filter((n) => ["heard", "mark", "coming", "question"].includes(n.kind) || isDiscovery(n));
    if (!news.length) return;
    const { say } = this, where = (n) => say.label("where", s.where[/\{(\w+)\}/.exec(n.text)[1]]);
    const lines = news.map((n) => {
      if (n.kind === "question") return this.welcome();
      if (isDiscovery(n)) return S.events[n.ref.event - 1].text;
      if (n.kind === "coming") return say("told.coming", { where: where(n), gait: this.person(n.ref).gait });
      if (n.kind === "heard") return say("told.noise", { where: where(n), noise: n.ref.noise });
      const m = S.marks.find((x) => x.event === n.ref);
      return m.room ? say("told.mark-inside", { text: m.text }) : say("told.mark", { place: this.named(ground.building(m.building).kind), text: m.text });
    });
    this.settleNews(s, news);
    S.story.push({ n: S.turn++, min: S.min, action: null, telling: lines.filter(Boolean).join(" "), can: null, gist: "", place: s.title, people: [], byCode: true });
  }

  /** Somebody who came to find the player has now said their piece. */
  welcome() {
    const { S } = this, c = S.coming;
    if (isSuspicionVisit(c)) {
      S.coming = null;
      return askWhere(this, c.who, bodyOf(this, c.ask.event));
    }
    if (isNatureVisit(c)) {
      S.coming = null;
      if (!visitStillFits(this, c)) return;
      const { who, ask } = c, isFight = ask.kind === "nature-fight";
      if (!S.known.people.includes(who)) S.known.people.push(who);
      if (isFight && !S.foe) { squareUp(this, who, false, true); if (S.foe) S.foe.isNature = true; }
      return this.say(`own-nature.${ask.kind}`, { who });
    }
    if (isRegardVisit(c)) {
      S.coming = null;
      if (!visitStillFits(this, c)) return;
      const { who, ask } = c, sum = bloodPrice(this, who)?.sum;
      if (isBloodVisit(c)) S.huntedAt = S.min; else S.turnedAwayOn = Math.floor(S.min / DAY);
      if (!S.known.people.includes(who)) S.known.people.push(who);
      askedAbout(this, who, heardDeeds(this, who).filter((d) => d.weight > 0));
      this.note("told", this.say(`regard.${ask.kind}`, { who, sum: sum ? pence(this, sum) : "" }));
      if (ask.kind === "blood-fight" && !S.foe) { squareUp(this, who); if (S.foe?.who === who) Object.assign(S.foe, { isBlood: true, faction: null }); }
      return;
    }
    if (["road", "holdup", "beast"].includes(c.ask.kind)) { if (c.ask.kind === "holdup") this.note("seen", this.say("journal.stopped", { who: this.S.known.people.includes(c.who) ? c.who : strangerWords(this, this.person(c.who)) })); S.coming = null; if (c.isDen) facedBelow(this, c); else faced(this, c); return; }
    if (c.ask.kind === "robbery") { this.note("seen", this.say("journal.robber", { who: this.S.known.people.includes(c.who) ? c.who : strangerWords(this, this.person(c.who)) })); S.coming = null; squareUp(this, c.who, true); return; }
    if (["grievance", "vengeance"].includes(c.ask.kind)) { if (!S.known.people.includes(c.who)) S.known.people.push(c.who); this.note("told", this.say("bond.came", { who: c.who, about: c.ask.about })); S.coming = null; if (c.ask.kind === "vengeance") squareUp(this, c.who, false, true); return; }
    if (c.ask.kind === "caught" || c.ask.kind === "council") { walkedInOn(this, c); return; }
    S.factions[c.faction].asked++; S.factions[c.faction].missed = 0;
    (S.factions[c.faction].came ??= {})[c.ask.kind] = S.min;
    const times = (S.factions[c.faction].times ??= {}); times[c.ask.kind] = (times[c.ask.kind] ?? 0) + 1;
    this.learnFaction(c.faction, [c.who], c.ask.kind === "survey");
    if (!S.known.people.includes(c.who)) S.known.people.push(c.who);
    this.note("told", this.say("journal.came", { who: c.who, faction: c.faction, text: c.ask.text }));
    if (c.ask.kind === "thanks") for (const l of S.letters) if (l.from === c.faction && l.to === c.ask.to) l.thanked = true;
    if (c.ask.kind === "letter") { const item = this.say.fill(this.story.errand.item, { to: c.ask.to }); (S.offers[c.who] ??= []).push(item); S.letters.push({ item, to: c.ask.to, from: c.faction, says: c.ask.says, min: S.min, by: c.who }); }
    S.coming = null;
    if (c.ask.kind === "reckoning") squareUp(this, c.who);
  }

  // --- The player's moves ---

  /**
   * Runs `work` on a copy, and keeps the copy only if it finishes. A mere step is not a thing to take back;
   * `isStep` may be a question asked of what `work` returned.
   */
  async attempt(work, isStep = false) {
    const before = this.S;
    this.S = structuredClone(before); this.asked = before.trip; this.S.flung = null;
    Object.assign(this.S, { trip: null, claim: null, notice: null }); this.asides = []; this.receipts = []; this.isBlowDone = false; this.isOwnNatureTold = false;
    try { const out = await work(); deathsOn(this, false); hearWord(this); tendParty(this, before); tendDen(this); const isMore = this.asides.length > 0; this.writeAsides(); this.S.held = heldBy(this.S); callOff(this); if (this.S.ownNature?.known) turnAway(this, townAt(this, this.spot())); this.tellPlainly(); if (isMore || !(typeof isStep === "function" ? isStep(out) : isStep)) this.past = [...this.past, before].slice(-UNDOS); return out; } catch (error) { this.S = before; throw error; }
  }

  /** Code tells of a blow, or of getting away from one, in a line of its own. */
  writeAsides() {
    if (!this.asides.length) return;
    const { S } = this, telling = this.asides.splice(0).join(" ");
    S.story.push({ ...(this.isOwnNatureTold ? { isPrivateDeed: true, isPrivateNature: true } : {}), n: S.turn++, min: S.min, action: null, telling, can: null, gist: telling, place: scene(this).title, people: [], byCode: true });
    S.notice = telling;
    this.isOwnNatureTold = false;
  }

  /** How the player shares out their points: once in a story, and for everything in it that can still be taken back to. */
  choose(stats) {
    if (this.S.stats) throw new Refusal("no.stats-settled");
    const wrong = sheetFault(stats);
    if (wrong) throw new Refusal(wrong);
    this.past = this.past.map((S) => ({ ...S, stats: { ...stats } }));
    this.S = { ...this.S, stats: { ...stats } };
  }

  /** What the player was good at before the story began: once, like their points. What they have learned since is kept beside it. */
  chooseSkills(list) {
    if (!this.skills || this.S.hasOwn) throw new Refusal("no.skills-settled");
    const { fault, skills } = ownSkills(this, list);
    if (fault) throw new Refusal(fault);
    const add = (S) => ({ ...S, hasOwn: true, skills: [...structuredClone(skills), ...S.skills.filter((x) => !skills.some((s) => s.name === x.name))] });
    this.past = this.past.map(add);
    this.S = add(this.S);
  }

  /** The player says who they are from now on. It is not up to anybody else, so it needs no game master. */
  become(self) {
    return this.attempt(() => { this.needsHands();
      const { S } = this, s = scene(this), wrong = become(this, self);
      if (wrong) throw new Refusal(wrong);
      const telling = this.receipts.splice(0).join(" ");
      S.story.push({ n: S.turn++, min: S.min, action: null, telling, can: null, gist: "", place: s.title, people: [], byCode: true });
      S.notice = telling;
    });
  }

  /** A lesson at the terms it has now. Asking for one needs no game master. */
  learn(who, skill, price = null) {
    return this.attempt(() => { this.needsHands();
      const name = this.personAt(who)?.name, { S } = this, one = name && presentAt(this, S.node).includes(name) ? lessonsFrom(this, name).find((x) => x.skill.name === skill) : null, s = scene(this);
      if (!one || one.why) throw new Refusal("no.lesson");
      if (price !== null && price !== one.price) throw new Refusal("no.price-changed");
      if (teach(this, name, skill)) throw new Refusal("no.money-for-that");
      const telling = this.receipts.splice(0).join(" ");
      S.story.push({ n: S.turn++, min: S.min, action: null, telling, can: null, gist: "", place: s.title, people: [], byCode: true });
      S.notice = telling;
      sendSomebody(this);
    });
  }

  /** Makes or betters something, or has somebody here do it at the price it has now. None of it needs a game master. */
  make(id, who = null, price = null) {
    return this.attempt(() => { this.needsHands();
      const { S } = this, name = who === null ? null : this.personAt(who)?.name, s = scene(this), one = (who === null ? worksHere(this) : name && presentAt(this, S.node).includes(name) ? ordersFrom(this, name) : []).find((w) => w.id === id);
      if (!one) throw new Refusal("no.make-here");
      if (one.not) throw new Refusal(one.not === "lacking" ? "no.make-lacking" : `make.not-${one.not}`, { skill: one.r.skill ?? "" });
      if (name && price !== null && price !== one.price) throw new Refusal("no.price-changed");
      const skill = name ? null : skillUsed(this, id);
      if (name ? order(this, name, id) : make(this, id)) throw new Refusal(name ? "no.money-for-that" : "no.make-here");
      if (skill) practise(this, skill);
      const telling = this.receipts.splice(0).join(" ");
      S.story.push({ n: S.turn++, min: S.min, action: null, telling, can: null, gist: "", place: s.title, people: [], byCode: true });
      S.notice = telling;
      sendSomebody(this);
    });
  }

  /** Ten quiet minutes over a lock, by hand: the same dice and the same referee as in words. */
  pick({ piece, way }) {
    return this.attempt(() => { this.needsHands();
      const { S } = this, s = scene(this), id = piece ? this.fixture(s, piece) : way, t = s.ids[id];
      if (S.foe) throw new Refusal("no.foe-here");
      if (t?.cls !== "way" && !t?.piece) throw new Refusal("no.not-here");
      const { can, why } = lockLook(this, s.dice, t.piece?.id ?? t.link.id);
      if (!isInReach(this, t)) throw new Refusal("no.step-closer");
      if (!can) throw new Refusal(/skill/.test(why) ? "no.locked-no-skill" : /tools/.test(why) ? "no.locked-no-tools" : "no.lock-tried");
      this.byHand(s, { do: "pick", id }, "no.not-locked");
      const isOpen = S.unlocked.includes(t.piece?.id ?? t.link.id), kind = t.piece?.kind ?? t.kind;
      S.notice = [this.say(isOpen ? "lock.opens" : "lock.holds", { thing: this.named(kind) }), ...this.receipts.splice(0)].join(" ");
      this.arrive(S.node, PICKING);
      sendSomebody(this);
    });
  }

  /** Ten minutes over an overgrown mound, to see what is under it. There always is something: nobody searches a hill for nothing. */
  seek(id) {
    return this.attempt(() => { this.needsHands();
      const { S } = this, b = moundAt(this, id); if (!b) throw new Refusal("no.not-here"); if (S.foe) throw new Refusal("no.foe-here");
      if (isDark(this) && !seesDark(this) && !hasLight(S)) throw new Refusal("no.too-dark");
      uncover(this, b, "seen"); this.arrive(S.node, 10); this.asides.push(this.say("fame.under", { place: this.named(b.kind) })); sendSomebody(this);
    });
  }

  /** Jams a trap, sets it off from a safe distance, or treads on it: `how` is jam, far or step. */
  trap(id, how) {
    return this.attempt(() => {
      const { S } = this, s = scene(this), x = Object.keys(s.ids).find((i) => s.ids[i].cls === "trap" && s.ids[i].trap === id); if (!x) throw new Refusal("no.no-trap");
      if (how !== "step" && S.foe) throw new Refusal("no.foe-here"); if (how !== "step" && s.isBlind) throw new Refusal("no.too-dark");
      this.byHand(s, { do: "trap", id: x, how }, "no.no-trap"); this.asides.push(...this.receipts.splice(0));
      if (this.S.wounds >= 3) this.carriedHome(); sendSomebody(this);
    });
  }

  /** Up or down the cliff that lies in a direction, by hand. The dice decide, and code tells what came of it. */
  climb(way) {
    return this.attempt(() => {
      const { S } = this; if (!S.node.at) throw new Refusal("no.indoors"); if (!Array.isArray(way) || way.length !== 2 || !way.every(Number.isFinite)) throw new Refusal("no.no-cliff");
      const no = climb(this, faceAhead(this, S.node.at, way)); if (no) throw new Refusal(no); this.#tellHands();
    });
  }
  fire() { return this.attempt(() => { this.needsHands(); const no = makeFire(this); if (no) throw new Refusal(no); this.#tellHands(); }); }
  /** What came of something done by hand is told by code, and somebody may turn up meanwhile. */
  #tellHands() { this.asides.push(...this.receipts.splice(0)); if (this.S.wounds >= 3) this.carriedHome(); sendSomebody(this); }

  /** Asking something of whoever goes along, or taking somebody along at the price that was asked. None of it needs a game master. */
  along(who, what, price = null) {
    return this.attempt(() => { this.needsHands();
      const { S, asked } = this, name = this.personAt(who)?.name, isHere = name && presentAt(this, S.node).includes(name); if (!name) throw new Refusal("no.along-not");
      if (what === "buy" || what === "join") {
        if (!isHere) throw new Refusal("no.along-not");
        if (this.person(name).isTame) { const no = buyAnimal(this, name, price); if (no) throw new Refusal(no); }
        else { if (asked?.join !== name || asked.price !== price || S.foe || S.along.filter((c) => !c.isBeast).length >= MOST) throw new Refusal("no.along-not"); if (S.coins < price) throw new Refusal("no.money-for-that"); join(this, name, price); }
      } else { const no = tell(this, name, what); if (no) throw new Refusal(no); }
      this.S.notice = this.receipts.splice(0).join(" ") || null;
    });
  }

  needsHands() { if (isAnimal(this)) throw new Refusal("no.own-nature-paws"); }

  ownNature(how, who = null) {
    return this.attempt(() => {
      const name = who === null ? null : this.personAt(who)?.name;
      const bulk = how === "change" && !isAnimal(this) && this.S.ownNature ? armful(this).has : 0;
      if (isAskHand(how)) { this.needsHands(); const not = askHand(this, how, name, (minutes) => advance(this, minutes, false, true)); if (not) throw new Refusal(not); return; }
      const no = natureAction(this, how, name, scene(this), (minutes) => advance(this, minutes, false, true));
      if (no) throw new Refusal(no);
      if (bulk && isAnimal(this)) this.S.ownNature.keepBulk = bulk;
    });
  }

  /** Holds a thing ready, or puts it away again. */
  hold(kind) {
    return this.attempt(() => { this.needsHands(); if (kind !== null && !this.S.carried.includes(kind)) throw new Refusal("no.not-carried"); this.S.held = kind; }, true);
  }
  /** Uses a remedy on the player, or on somebody here by their number. In a fight it costs the turn: whoever is fighting strikes meanwhile. */
  use(kind, who = null) {
    return this.attempt(() => { this.needsHands();
      const { S } = this, name = who === null ? null : this.personAt(who)?.name; if (!S.carried.includes(kind)) throw new Refusal("no.not-carried");
      if (who !== null && !(name && presentAt(this, S.node).includes(name))) throw new Refusal("no.along-not");
      const { no, isSlow } = wouldHeal(this, kind, name, isBeset(this)); if (no) throw new Refusal(no);
      const s = scene(this), foe = S.foe?.who ?? null; this.byHand(s, { do: "use", id: s.carried.find((i) => s.ids[i].kind === kind), to: name ? s.people.find((i) => s.ids[i].name === name) : "you" }, "no.no-remedy");
      this.asides.push(...this.receipts.splice(0));
      if (foe) { this.asides.push(...strikeUnbidden(this, s, foe)); if (this.S.wounds >= 3) return this.carriedHome(); if (this.S.foe) this.asides.push(...helpInFight(this, s)); this.holdFoe(); } else if (isSlow) this.arrive(S.node, 10);
      return undefined;
    });
  }
  /** Puts something down where the player stands. */
  lay(kind) {
    return this.attempt(() => { this.needsHands(); const s = scene(this), id = s.carried.find((i) => s.ids[i].kind === kind); if (!id) throw new Refusal("no.not-carried"); this.byHand(s, { do: "drop", id }, "no.cannot-put-down"); });
  }
  /** Buys off whoever has come to fight. */
  pay() {
    return this.attempt(() => { this.needsHands();
      if (isBeastly(this) || this.S.foe?.isOwn || this.S.foe?.isBlood && !this.trade) throw new Refusal("no.they-refuse");
      if (this.trade) return this.payOff();
      const { S, story } = this, s = scene(this), id = s.carried.find((i) => s.ids[i].kind === story.money), to = S.foe && !S.foe.isMine && s.people.find((i) => s.ids[i].name === S.foe.who);
      if (!to) throw new Refusal("no.nobody-fighting");
      if (!id) throw new Refusal("no.nothing-to-pay");
      const { who } = S.foe;
      this.byHand(s, { do: "give", id, to }, "no.they-refuse");
      this.asides.push(this.say("pay.thing", { thing: this.named(story.money), who }));
    });
  }

  payOff() {
    const { foe } = this.S, peace = foe ? peaceOf(this) : 0;
    if (!foe || foe.isMine || !presentAt(this, this.S.node).includes(foe.who)) throw new Refusal("no.nobody-fighting");
    if (foe.isBlood && !peace) throw new Refusal("no.they-refuse");
    if (!canPayOff(this)) throw new Refusal("no.peace-costs", { sum: pence(this, peace) });
    const s = scene(this), to = s.people.find((i) => s.ids[i].name === foe.who);
    this.byHand(s, { do: "pay", id: to, amount: peace }, "no.they-refuse");
    if (foe.isBlood) this.asides.push(...this.receipts.splice(0));
    else if (foe.isRobber && !foe.isRoad) this.asides.push(this.say("pay.robber", { sum: pence(this, peace) }));
    else this.asides.push(this.say("pay.sum", { sum: pence(this, peace), who: callThem(this, foe.who) }));
    return undefined;
  }

  /** Buying or selling one thing at the price it has now, which `price` may hold it to. The asking price needs no game master. */
  deal(who, kind, isSale, price = null) {
    return this.attempt(() => { this.needsHands();
      const name = this.personAt(who)?.name;
      if (!shopsHere(this).includes(name)) throw new Refusal("no.not-trading");
      if (price !== null && price !== priceOf(this, name, kind, isSale)) throw new Refusal("no.price-changed");
      const reason = isSale ? sell(this, name, kind) : buy(this, name, kind);
      if (reason) throw new Refusal(NO_DEAL[reason] ?? "no.deal");
      this.S.notice = this.receipts.splice(0).join(" ");
    });
  }

  /** Money put by, or taken out again: a sum below nothing is taken out. */
  save(who, n) {
    return this.attempt(() => { this.needsHands();
      const reason = bank(this, this.personAt(who)?.name, Math.abs(n), n < 0);
      if (reason) throw new Refusal(reason === NO_MONEY ? "no.carry-not-so-much" : /put by/.test(reason) ? "no.put-by-not-so-much" : "no.nobody-banks");
      this.S.notice = this.receipts.splice(0).join(" ");
    });
  }

  undo() {
    if (!this.past.length) throw new Refusal("no.undo");
    this.S = structuredClone(this.past.at(-1));
    this.past = this.past.slice(0, -1);
    writeIn(this); wakeTowns(this);
  }

  /** Walking costs no model call: through a way out, to a place the player has been before, or to a spot nearby. */
  walk({ way, building, at }) {
    return this.attempt(() => {
      const { S, ground } = this;
      if (S.wounds >= 3) throw new Refusal("no.walk-wounds");
      if (way) {
        const s = scene(this), t = s.ids[way];
        if (t?.cls !== "way") throw new Refusal("no.way-not-here");
        if (t.guard) throw new Refusal("no.guarded");
        if (shut(this, t.link) === "locked") {
          if (isAnimal(this)) throw new Refusal("no.locked");
          if (!S.carried.includes(keyFor(this, t.link))) throw new Refusal("no.locked");
          S.unlocked.push(t.link.id);
        }
        const { reason } = applyAll(this, s, [{ do: "go", id: way }]);
        if (reason) throw new Refusal("no.cannot-go");
      } else if (building) {
        if (!S.been.includes(building)) throw new Refusal("no.not-been");
        this.walkTo(ground.door(ground.building(building)));
      } else {
        if (!Array.isArray(at) || at.length !== 2 || !at.every(Number.isFinite) || !ground.isInRegion(at)) throw new Refusal(ground.closed && !ground.isWide ? "no.wall" : "no.edge");
        if (far(this.spot(), at) > FARTHEST) throw new Refusal("no.too-far");
        if (ground.isCliff(at)) throw new Refusal("no.cliff");
        if (ground.isWalled(this.spot(), at)) throw new Refusal("no.cliff-between");
        if (ground.isUnder(at)) throw new Refusal("no.deep-water");
        if (ground.isCutOff(this.spot(), at)) throw new Refusal("no.water-between");
        this.walkTo(at);
      }
      sendSomebody(this);
    });
  }

  /**
   * The path walked in the open, as somebody goes about in 3D: a list of spots a pace or so apart. Every one
   * is checked, so nobody walks through a wall or over water without a bridge. Paces add up to minutes.
   */
  stride({ path }) {
    return this.attempt(() => {
      const { S, ground } = this;
      if (!S.node.at) throw new Refusal("no.indoors");
      if (!Array.isArray(path) || !path.length || path.length > PATH) throw new Refusal("no.bad-walk");
      let here = S.node.at;
      for (const at of path) {
        if (!Array.isArray(at) || at.length !== 2 || !at.every(Number.isFinite)) throw new Refusal("no.nobody-walks");
        // Asked before anything about the spot itself, or a wild guess would have land made for it.
        const gone = far(here, at);
        if (gone > PACES) throw new Refusal("no.long-step");
        if (!ground.isInRegion(at) || !ground.isPassable(at)) throw new Refusal("no.nobody-walks");
        const step = gone + ground.climb(here, at);
        S.paces = (S.paces ?? 0) + (isAnimal(this) ? step / 1.5 : step);
        this.visit(at);
        here = at;
        if (moonStop(this, S.min + Math.floor(S.paces / PACE)) !== undefined && S.paces >= PACE) break;
      }
      const minutes = Math.floor(S.paces / PACE);
      S.paces -= minutes * PACE;
      const { min } = S, before = S.node.at;
      this.arrive({ at: here }, minutes);
      lookAhead(this, min, before);
      sendSomebody(this);
    }, true);
  }

  /** Picking up what is lying there, or held out, is never in doubt. */
  take(kind) {
    return this.attempt(() => { this.needsHands();
      const s = scene(this), id = [...s.loose, ...s.offered].find((x) => s.ids[x].kind === kind);
      if (!id) throw new Refusal("no.not-here");
      this.byHand(s, { do: "take", id }, "no.cannot-take");
    });
  }

  /** One change the player makes with their own hands, by what it is done to. Everything goes past the same referee. */
  byHand(s, change, no) {
    const { reason, no: refused } = applyAll(this, s, [change]);
    if (refused) throw new Refusal(refused);
    if (reason) throw new Refusal(reason.endsWith(ARMS_FULL) ? "no.arms-full" : /locked/.test(reason) ? "no.locked" : no);
  }
  /** The piece of furniture of that name in this room, as the scene knows it. */
  fixture(s, piece) { const id = Object.keys(s.ids).find((i) => s.ids[i].cls === "fixture" && s.ids[i].piece?.id === piece); if (!id) throw new Refusal("no.not-here"); return id; }

  open(piece) { return this.attempt(() => { const s = scene(this); this.byHand(s, { do: "open", id: this.fixture(s, piece) }, "no.does-not-open"); }, true); }
  /** `isTheirs` tells apart two things of one name, only one of which is the player's own. */
  takeOut(piece, kind, isTheirs = null) {
    return this.attempt(() => { this.needsHands(); const s = scene(this), alike = s.stored.filter((i) => s.ids[i].piece.id === piece && s.ids[i].kind === kind), id = alike.find((i) => s.ids[i].isTheirs === isTheirs) ?? (isTheirs === null ? alike[0] : null); if (!id) throw new Refusal("no.not-in-there"); this.byHand(s, { do: "take", id }, "no.cannot-take"); });
  }
  putIn(piece, kind) {
    return this.attempt(() => { this.needsHands(); const s = scene(this), id = s.carried.find((i) => s.ids[i].kind === kind); if (!id) throw new Refusal("no.not-carried"); this.byHand(s, { do: "drop", id, to: this.fixture(s, piece) }, "no.open-first"); });
  }

  /** How long the next look at a piece would take, or null once there is nothing left to find out. */
  looking(piece) { return this.holding.rules.looking[this.S.searched[piece] ?? 0] ?? null; }

  /**
   * Searching a piece of furniture, or the floor and walls. No dice: each look is longer and more careful than
   * the last, and the third misses nothing. What it costs is time, in which anybody may come in.
   */
  search(piece) {
    return this.attempt(() => { this.needsHands();
      if (this.S.foe) throw new Refusal("no.foe-here");
      const { S } = this, room = S.node.room, minutes = this.looking(piece), known = room && (piece === `${room}#${FLOOR}` ? this.say("search.room") : this.holding.inRoom(room).find((p) => p.id === piece)?.kind);
      if (!known) throw new Refusal(room ? "no.not-here" : "no.search-outdoors");
      if (minutes === null) throw new Refusal("no.searched-out");
      if (isBlind(this)) throw new Refusal("no.too-dark");
      const name = piece.endsWith(FLOOR) ? known : this.say.form("the", this.named(known)), looks = S.searched[piece] = (S.searched[piece] ?? 0) + 1, s = scene(this), hits = Object.keys(s.ids).filter((i) => s.ids[i].cls === "secret" && s.ids[i].at === piece && s.ids[i].hard <= looks);
      seenSearching(this, s, name);
      for (const id of hits) { s.ids[id].isFound = true; this.byHand(s, { do: "reveal", id }, "no.out-of-step"); }
      const found = hits.map((i) => this.named(s.ids[i].gives ?? s.ids[i].text)), things = this.say.list(found);
      this.arrive(S.node, minutes);
      const next = this.looking(piece);
      if (found.length) S.story.push({ n: S.turn++, min: S.min, action: null, telling: this.say("search.told", { piece: name, things }), can: null, gist: "", place: s.title, people: [], byCode: true });
      S.notice = found.length ? this.say("search.found", { things }) : this.say(next === null ? "search.over" : "search.nothing", { piece: name, n: next });
      sendSomebody(this);
      return found.length;
    }, (found) => !found);
  }

  wait(until) {
    return this.attempt(() => {
      if (this.S.foe) throw new Refusal("no.foe-here"); if (this.S.trek && until !== "hour") throw new Refusal("no.trek-wait");
      const { reason } = applyAll(this, scene(this), [{ do: "wait", until }]);
      if (reason) throw new Refusal("no.wait-what");
    });
  }

  /** Whether something here ought to be told without the player having to speak first. */
  hasNews() { return scene(this).news.length > 0; }

  weather() { const list = this.life.weather; if (this.S.trek) return list[{ dull: 0, fair: 1, foul: 2 }[this.S.trek.sky ?? "fair"]]; return list[random(this.S.seed, "weather", Math.floor(this.S.min / 360)).whole(0, list.length - 1)]; }

  /**
   * One told turn. `ask` calls the game master; it is replaced in tests. Words the player reads are always
   * words that passed: after three bad answers the turn is refused, and nothing has happened.
   */
  turn(words, ask = askMaster) {
    const isArrival = !words, action = isArrival ? "(They have just come here, and look about. Tell only what is new, and who is here.)" : String(words).trim().slice(0, WORDS);
    if (!isArrival && isToMaster(this, action)) return this.answer(action, ask);
    return this.attempt(async () => {
      if (isSuspicionVisit(this.S.coming) && this.S.coming.stage === 1) this.tellPlainly();
      const { S } = this;
      if (S.ownNature && !isArrival) {
        const said = natureWords(this, action);
        if (typeof said === "string") throw new Refusal(said);
        if (said) { advance(this, TURN, false, true); this.writeAsides(); return this.S.story.at(-1); }
        const words = this.reads.fold(action), no = natureRefuses(this, { do: "wait" }, null, words);
        if (no || (isAnimal(this) && this.reads.OWN_NATURE.hands.test(words))) throw new Refusal(no ?? "no.own-nature-paws");
      }
      const s = scene(this, isArrival ? "" : action);
      noteSighting(this, watchers(this, s));
      const sound = soundHere(this, s), facts = briefing(this, s, this.weather(), sound), tries = [];
      for (let n = 1; n <= TRIES; n++) {
        const { answer, tokens = 0, seconds = 0 } = await ask(prompt(this, s, facts, action, tries.at(-1)?.wrong.join("; "))), { telling, wrong } = finish(this, s, answer), missing = untold(this, s, answer);
        if (!telling.trim()) wrong.push("the telling is empty");
        if (namesOwnNature(this, telling)) wrong.push("nobody says what the player secretly is");
        if (missing.length && n < TRIES) wrong.push(`left out of the telling: ${missing.map((x) => x.text).join(" | ")}`);
        const sums = wrongSums(this, s, telling);
        if (sums.length && n < TRIES) wrong.push(`the telling speaks of ${sums.join(" and ")}, which nobody has settled`); else if (sums.length) this.told = trueSums(this, s, telling); else this.told = null;
        // Tried on a copy, so that a list with a fault in it leaves nothing behind.
        this.S = structuredClone(S); this.asides = []; this.receipts = []; this.isBlowDone = false; this.isOwnNatureTold = false; if (answer) { const named = namedTies(this, s, answer.changes, telling); answer.changes = isArrival ? named : withGreat(this, s, { ...answer, changes: named }); }
        if (!wrong.length && !isAnimal(this)) meetQuestions(this, watchers(this, s));
        const { reason, opened, no } = wrong.length ? {} : applyAll(this, s, answer.changes, { isSpoken: true, isAsked: !isArrival, words: action });
        // Whoever was fighting at the start of the turn, and still is, has struck by the end of it.
        if (!wrong.length && !reason && S.foe && this.S.foe?.who === S.foe.who && !this.isBlowDone && s.people.some((id) => s.ids[id].name === S.foe.who)) this.asides.push(...strikeUnbidden(this, s, S.foe.who));
        if (!wrong.length && !reason && !isAnimal(this) && S.foe && this.S.foe?.who === S.foe.who && this.S.wounds < 3) this.asides.push(...helpInFight(this, s));
        if (no) throw new Refusal(no);
        if (reason) wrong.push(reason);
        const used = this.skills && answer?.can !== "no" ? s.ids[answer?.skill] : null, skill = used?.cls === "skill" && used.isReady ? used.name : null;
        if (skill && !wrong.length) practise(this, skill);
        tries.push({ telling, wrong, tokens, seconds });
        if (!wrong.length) {
          this.close(s, sound, isArrival, action, { ...answer, skill, telling: [telling, ...this.sawInside(opened), ...(this.told ? [this.told] : []), ...this.receipts.splice(0), ...this.asides.splice(0)].join(" ") }, s.news.filter((x) => !missing.includes(x)));
          this.log.push({ turn: S.turn, action, facts, changes: answer.changes ?? [], can: answer.can, telling, tries });
          return this.S.story.at(-1);
        }
        this.S = S;
      }
      this.log.push({ turn: S.turn, action, facts, tries, isRefused: true });
      throw new Refusal("no.muddle");
    });
  }

  /**
   * The player asks the game master something. It is told only what they know already, no time passes, and nobody in the story hears
   * of it. Nothing else changes either, not even the next dice, so it does not go through `attempt`. It can be taken back like a turn.
   */
  async answer(question, ask = askMaster) {
    const before = this.S, text = asidePrompt(this, view(this), languageLines(this, ""), question);
    for (let n = 1; n <= TRIES; n++) {
      const { answer } = await ask(text), telling = String(answer?.telling ?? "").trim(); if (!telling || natureLeaks(this, scene(this), telling).length) continue;
      // Between the last turn and the next one, so that it has a number of its own and takes none from them.
      const one = { n: (before.story.at(-1)?.n ?? 0) + 0.000001, min: before.min, action: question, telling, can: null, gist: "", place: scene(this).title, people: [], isAside: true };
      this.S = { ...before, story: [...before.story, one] }; this.past = [...this.past, before].slice(-UNDOS); return one;
    }
    throw new Refusal("no.muddle");
  }

  /** What there is to see in whatever has just been opened. The game master never knows it beforehand, so it cannot let it out. */
  sawInside(opened) { return opened.map(({ kind, things }) => this.say(things.length ? "told.contents" : "told.empty", { piece: this.named(kind), things: things.map(this.named).join(", ") })); }

  close(s, sound, isArrival, action, answer, news) {
    // Whoever was met on the way may be gone by now, and forgotten.
    const names = s.people.map((id) => s.ids[id].name).filter((n) => this.S.people[n]), isAway = (answer.changes ?? []).some((c) => ["wait", "teach", "make", "craft", "climb"].includes(c.do));
    const { S } = this;
    this.settleNews(s, news);
    if ((answer.changes ?? []).some((c) => c.do === "tell")) S.quiet = 0;
    if (sound) S.sounds.push(sound.text);
    S.met = [...new Set([...S.met, ...names])];
    // Whoever talks with one of them again may be asked again.
    if (!isArrival) for (const n of names) { const f = this.factionOf(n); if (f) S.factions[f].missed = 0; }
    for (const name of names) if (!S.known.people.includes(name) && !this.person(name).beast && new RegExp(`(?<!\\p{L})${firstName(name)}(?!\\p{L})`, "u").test(answer.telling)) S.known.people.push(name);
    if (!isArrival) sameNature(this, names, true);
    hearQuarrels(this, answer.telling); if (!S.ownNature || !mentionsNature(answer.telling)) hearTales(this, answer.telling); if (!isArrival) saidSo(this, answer.telling);
    const feat = !isAnimal(this) && !(S.ownNature && mentionsNature(answer.feat)) && this.made && answer.can !== "no" ? featFrom(this, s, answer.feat, action, (text) => leaks(this, s, text, () => false).length > 0) : null;
    if (feat) (S.feats ??= []).push({ min: S.min, who: S.self.name, text: feat, at: this.spot(), town: castsOf(this).all.reduce((a, b) => (far(b.centre, this.spot()) < far(a.centre, this.spot()) ? b : a)).name });
    for (const f of this.data.factions) if ((this.castOf(f.name).isHome || this.castOf(f.name).isNear(this.spot())) && answer.telling.includes(this.say.form("bare", f.name))) this.learnFaction(f.name, [], false);
    const isPrivateNature = Boolean(S.ownNature && (this.isOwnNatureTold || isAnimal(this) || mentionsNature(answer.telling) || mentionsNature(answer.gist) || mentionsNature(action)));
    const isPrivateDeed = S.privateDeedTurn === S.turn || isPrivateNature;
    if (S.privateDeedTurn === S.turn) delete S.privateDeedTurn;
    S.story.push({ ...(isPrivateDeed ? { isPrivateDeed } : {}), ...(isPrivateNature ? { isPrivateNature } : {}), n: S.turn, min: S.min, action: isArrival ? null : action, telling: answer.telling, can: answer.can, gist: String(answer.gist ?? "").slice(0, 240), strong: impressed(s, answer), ...(answer.skill ? { skill: answer.skill } : {}), place: s.title, people: names });
    S.turn++;
    if (S.wounds >= 3) this.carriedHome();
    else if (!isAway) { this.keepCompany(); advance(this, isArrival ? 2 : TURN, false, true); chill(this); }
    this.holdFoe();
    sendSomebody(this);
  }

  /** People the player is talking to do not walk off in the middle of it. */
  keepCompany() { for (const name of presentAt(this, this.S.node)) if (!isAlong(this.S, name) && !isSleeping(this, name) && !isNightBeast(this, name) && !this.person(name).isTame && !this.person(name).isDweller && !isMeeting(this, name) && this.S.people[name].hurt < 3 && this.S.flung?.name !== name) this.S.people[name].post = { node: { ...this.S.node }, until: this.S.min + 30 }; }

  /** Whoever is fighting the player moves with them, and does not stand there for ever. */
  holdFoe() {
    const { S } = this;
    if (!S.foe) return;
    if (S.min > S.foe.until || S.people[S.foe.who].hurt >= 3 || !presentAt(this, S.node).includes(S.foe.who)) standDown(this); else S.foe.at = { ...S.node };
  }

  /** The player is down. Only a robber takes anything from them: `foe` is whoever it was, if they are not fighting any more. */
  carriedHome(foe = this.S.foe) {
    if (isAnimal(this)) {
      if (this.S.foe) standDown(this);
      this.S.wounds = 2; this.S.tended = null;
      const now = this.S.min, dawn = (Math.floor((now - 390) / DAY) + 1) * DAY + 390;
      advance(this, dawn - now);
      if (isAnimal(this)) changeBack(this, true, true); else tellOwnNature(this, "down");
      return;
    }
    // Out in the emptiness there is no inn to wake up in.
    if (this.S.trek) { if (foe?.isRobber) rob(this, foe.who); return rescue(this); }
    // Where the fight was is what counts, whichever way the player ran.
    const below = foe?.at ? foe.at.room : this.S.node.room;
    if (below && this.ground.building(below)?.isDelve) return fallBelow(this, foe, below, (text, b) => deed(this, { at: b.at, building: b }, text, true));
    const taken = foe?.isRobber ? rob(this, foe.who) : [];
    // Whoever did this has had what they came for, and so have those who sent them.
    if (this.S.foe) { const { faction, isMine } = this.S.foe; standDown(this); if (faction && !isMine && this.S.factions[faction].feel < -1) shift(this, faction, -1 - this.S.factions[faction].feel, this.say("why.beaten")); }
    const { S, ground } = this, near = castsOf(this).all.reduce((a, b) => (far(a.centre, this.spot()) <= far(b.centre, this.spot()) ? a : b)), inn = near.inn ?? near.buildings[0];
    S.wounds = 2; S.tended = null;
    this.arrive({ room: ground.hall(inn).id }, 600);
    const told = `${this.say.fill(this.story.waking.found, { place: this.shown(ground.nameOf(inn)) })}${taken.length ? this.say.fill(this.story.waking.poorer, { what: this.say(taken.length > 1 || !/^(1|an?) /.test(taken[0]) ? "taken.many" : "taken.one", { things: this.say.list(taken.map(this.named)) }) }) : ""}`;
    this.note("done", told); this.asides.push(`${told}.`);
  }
}

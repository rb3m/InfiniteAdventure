// What people tell of others who came before the player: the greatest things done in the other stories of the same world, under the
// name of whoever did them. It is talk and nothing else. Nothing in the world is changed by it, nobody is missing, and it says
// nothing that was a secret in the story it comes from.
//
// A tale is code's own sentence about a deed, or a few words of the game master's about something out of the ordinary, checked
// here. What a player typed is never in it.
import { mentionsNature } from "./natures.mjs";
import { castsOf } from "./casts.mjs";
import { far } from "./ground.mjs";
import { firstName } from "./people.mjs";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { worth } from "./trade.mjs";

/** How many tales a story begins with, how many of them from one other story, how long one may be, and how far it is told. */
const MOST = 5, OF_ONE = 2, LONGEST = 140, FAR = 40_000, KEPT = 12;
/** How great each deed is. What is not here is small, or gives something away. */
const GREAT = { feat: 5, killed: 4, beaten: 3, stole: 3, broke: 2, forced: 2, picked: 2 };
/** Somebody has not told all they know: about every other person knows a tale, and brings it up only now and then. */
const KNOWS = 0.5, LULL = 1440;

/** The price from which taking something is talked of for years: that of the dearer third of all there is. */
function dear(g) { const all = Object.values(g.trade?.prices ?? {}).sort((a, b) => a - b); return all[Math.floor((all.length * 2) / 3)] ?? 0; }
const isDear = (g, kind) => { const price = worth(g, kind); return !price || price >= dear(g); };
/** The name of the town nearest to a spot. */
const townNear = (g, at) => castsOf(g).all.reduce((a, b) => (far(b.centre, at) < far(a.centre, at) ? b : a)).name;

/** What is kept of a deed beside its event, so that it can be told again with another name in it; or nothing, if it is not worth it. */
export function retold(g, name, words, kind = null) { return GREAT[name] && !(name === "stole" && kind && !isDear(g, kind)) ? { retold: { name, words, who: g.S.self.name } } : {}; }

/**
 * Something out of the ordinary, in the game master's words, with "{name}" for whoever did it. Gives the words to keep, or null
 * if they will not do: too long, with words the player typed, or naming anybody at all, since what became of them is each story's
 * own. `isLeak` says whether a text lets out a secret of the scene. Somebody has to have seen it.
 */
export function featFrom(g, s, text, action, isLeak) {
  if (typeof text !== "string") return null;
  const said = text.replace(/\s+/g, " ").trim().replace(/\.$/, ""), others = s.people.map((id) => s.ids[id].name).filter((n) => g.S.people[n].hurt < 3 && !g.person(n).beast), bare = said.replace("{name}", "");
  if (said.length > LONGEST || said.split("{name}").length !== 2 || /[{}<>"`\n]|\b[a-z]\d+\b|https?:/i.test(bare)) return null;
  if (!others.length) return null;
  const low = (x) => g.reads.fold(x).toLowerCase(), told = low(bare), typed = low(action).match(/[\p{L}\d]+/gu) ?? [], RUN = 3;
  for (let i = 0; i + RUN <= typed.length; i++) if ((told.match(/[\p{L}\d]+/gu) ?? []).join(" ").includes(typed.slice(i, i + RUN).join(" "))) return null;
  // Sides and the lost thing are for each player to find out, and nobody of this world may die in a tale.
  if (((g.natures || g.S.ownNature) && mentionsNature(said)) || g.data.factions.some((f) => told.includes(low(g.say.form("bare", f.name)))) || (g.thingName && told.includes(low(g.say.form("bare", g.named(g.thingName)))))) return null;
  const words = new Set(told.match(/[\p{L}\d]+/gu) ?? []); if (g.data.people.some((p) => words.has(low(firstName(p.name))) || told.includes(low(p.name))) || isLeak(said)) return null;
  return said;
}

/** All that is worth telling elsewhere of one story, as { key, weight, min, name, text, about, at, town, seed }. */
export function talesOf(g) {
  const { S, story, say } = g;
  if (!g.made) return [];
  const deeds = S.events.filter((e) => e.who === "you" && e.retold?.who && e.loud).map((e) => {
    // Somebody of this world who was killed is alive in every other story, so they are said to have lived through it.
    const isHere = e.about && !g.person(e.about)?.isRoad, name = e.retold.name === "killed" && isHere ? "beaten" : e.retold.name, at = g.ground.door(g.ground.building(e.building));
    return { key: `${name}/${e.about ?? e.building}`, weight: GREAT[e.retold.name], min: e.min, text: say.fill(story.deeds[name] ?? e.text, { ...e.retold.words, you: e.retold.who }), about: isHere ? e.about : null, at, town: townNear(g, at), name: e.retold.who };
  });
  const feats = (S.feats ?? []).filter((f) => f.who).map((f) => ({ key: `feat/${f.min}`, weight: GREAT.feat, min: f.min, text: f.text.replace("{name}", f.who), about: null, at: f.at, town: f.town, name: f.who }));
  // One of each kind for each person or house, and only the greatest of all.
  const all = [...deeds, ...feats].sort((a, b) => b.weight - a.weight || b.min - a.min);
  return all.filter((t, i) => all.findIndex((x) => x.key === t.key) === i).slice(0, KEPT).map((t) => ({ ...t, seed: S.seed }));
}

/** What a story begins with, out of all the tales of its world: the greatest first, no two alike, and not all of them one person's. */
export function chosen(tales, g) {
  const out = [], mine = g.S.self.name.toLowerCase(), names = new Set(g.first.people.map((p) => p.name.toLowerCase()));
  // Nobody hears a tale about somebody of their own name, or of the name of somebody who lives here.
  for (const t of tales.filter((x) => x.name && x.seed === g.S.seed && x.name.toLowerCase() !== mine && !names.has(x.name.toLowerCase())).sort((a, b) => b.weight - a.weight || b.told - a.told || (a.text < b.text ? -1 : 1))) {
    if (out.length >= MOST) break;
    if (out.some((x) => x.key === t.key || x.text === t.text) || out.filter((x) => x.story === t.story).length >= OF_ONE) continue;
    out.push(t);
  }
  return out.map(({ key, name, text, about, at, town }) => ({ key, name, text, about, at, town, heard: null }));
}

/** The tales somebody who is here knows. Whoever it happened to always does. */
const knownTo = (g, name) => (g.S.tales ?? []).filter((t) => { const p = g.S.people[name]; return !g.person(name).beast && !p.roams && (t.about === name || (far(g.ground.door(g.ground.building(p.home)), t.at) < FAR && random(g.S.seed, "tale", t.key, name)() < KNOWS)); });

/** What the game master is told of them: only what somebody here could tell. */
export function taleLines(g, s) {
  const { S } = g, last = Math.max(-Infinity, ...(S.tales ?? []).map((t) => t.heard ?? -Infinity)), lines = [];
  for (const t of S.tales ?? []) {
    const who = s.people.filter((id) => g.S.people[s.ids[id].name].hurt < 3 && knownTo(g, s.ids[id].name).includes(t)); if (!who.length) continue;
    const own = who.find((id) => s.ids[id].name === t.about);
    lines.push(`${JSON.stringify(t.text)}, in or near ${t.town}. Told by ${who.join(" and ")}${own ? `; ${own} was there and lived through it` : ""}${t.heard === null ? "" : "; the player has heard this one"}`);
  }
  const isDue = S.tales?.some((t) => t.heard === null) && S.min - last > LULL;
  return lines.length ? [...lines.slice(0, 2), isDue ? "One of those named may well bring one up now, if the talk leaves room for it" : "They speak of these only if the talk turns that way"] : [];
}

/** Notes which tales the player has now heard: whoever is named in the telling was spoken of. */
export function hearTales(g, telling) {
  const said = g.reads.fold(telling).toLowerCase();
  g.S.tales = g.S.tales?.map((t) => {
    if (t.heard !== null || !said.includes(g.reads.fold(t.name).toLowerCase()) || g.S.self.name === t.name) return t;
    // The player may be talking to the very one it happened to, without knowing their name yet.
    const text = t.about && !g.S.known.people.includes(t.about) ? t.text.replace(t.about, g.say("tale.somebody")) : t.text;
    g.note("told", g.say("journal.tale", { text, town: t.town })); return { ...t, heard: g.S.min };
  });
}

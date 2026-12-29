// Faces, picked by code from the seed, as in test B. The villagers' data gives age, sex and clothes.
// The word lists come from walkable-tests/portraits/cast.mjs, which stays as the record of that test.
import { readFileSync } from "node:fs";
import { withArticle } from "../eye/bag.js";
import { peopleOfPerson, peopleWord } from "./peoples.mjs";
import { random } from "../../walkable-tests/world/src/geometry.js";

const AGES = { young: "about twenty-five", middle: "about forty-five", old: "about seventy, deeply lined" };
const BUILDS = ["thin and bony", "sturdy and broad-shouldered", "stout and heavy"];
const SKINS = ["pale, weathered skin", "olive-brown skin", "dark brown skin"];
const HAIRS = ["black", "brown", "copper-red", "straw-blond"];
const CUTS = { woman: ["tied in a bun", "in one long plait over the shoulder", "cropped short"], man: ["cropped short", "hanging to the shoulders", "bald on top"] };
const BEARDS = ["clean-shaven", "a full beard", "a thick moustache and no beard"];
const NOSES = ["a long thin nose", "a round bulbous nose", "a crooked, once-broken nose"];
const MARKS = ["a scar through the left eyebrow (the one on the viewer's right)", "a dark mole on the right cheek (on the viewer's left)", "heavy freckles", "one notched ear"];

const PAPER = "Background: plain empty paper with a loose tint and nothing in it; no room, window, landscape, building or other object. No lettering, signature, border or frame. Clearly a drawing, never photographic or realistic.";
const FIXED = `One character only, from the chest up, turned slightly, facing the viewer, upright 4:5 picture. ${PAPER}`;

function plainLooks(p, seed) {
  const rng = random(seed, "looks", p.name);
  return [`a ${p.sex} ${AGES[p.age]}`, rng.pick(BUILDS), rng.pick(SKINS), `${p.age === "old" ? "white-grey" : rng.pick(HAIRS)} hair, ${rng.pick(CUTS[p.sex])}`,
    ...(p.sex === "man" ? [rng.pick(BEARDS)] : []), rng.pick(NOSES), rng.pick(MARKS)];
}

/** These colours are picked once in the same way for a figure and a portrait. */
function kindredLooks(p, seed, peoples) {
  const { body } = peopleOfPerson(p, peoples) ?? {};
  if (!body) return null;
  const rng = random(seed, "peoples looks", p.name), { skins, hairs, ...kin } = body;
  return { kin, skin: rng.pick(skins), hair: rng.pick(hairs) };
}
export function looksOf(p, seed, peoples) {
  const words = plainLooks(p, seed), look = kindredLooks(p, seed, peoples);
  if (!look) return words;
  const { kin, skin, hair } = look;
  return [`${withArticle(peopleWord(p, peoples))} ${p.sex} ${AGES[p.age]}`, `height ${Math.round(kin.tall * 100)}% and shoulder width ${Math.round(kin.broad * 100)}% of a human adult's`, skin.en,
    `${hair.en} hair, ${words[3].split(", ")[1]}`, ...words.slice(4), ...(kin.ears === "human" ? [] : [`${{ point: "pointed", long: "long", round: "round" }[kin.ears]} ears`]),
    ...(kin.tusks ? ["tusks"] : []), ...(kin.horns ? ["horns"] : []), ...(kin.muzzle ? ["a muzzle"] : []), ...(kin.tail ? [kin.tail === "bush" ? "a bushy tail" : "a thin tail"] : [])];
}

const SKIN = ["#e6bd9c", "#c68f65", "#7d5033"], HAIR = ["#2a211d", "#6b4527", "#a8502a", "#c9a566"];
/** The same looks as the painting, for building a 3D figure. */
export function figureOf(p, seed, peoples) {
  if (p.beast) return { beast: p.beast };
  const look = kindredLooks(p, seed, peoples), words = plainLooks(p, seed).join("; "), nth = (list) => list.findIndex((w) => words.includes(w)), beard = p.sex === "man" ? nth(BEARDS) : 0;
  return {
    sex: p.sex, age: p.age, build: ["thin", "sturdy", "stout"][nth(BUILDS)], skin: p.drawn?.skin ?? SKIN[nth(SKINS)], ...(p.drawn?.isStrange ? { isStrange: true } : {}), hair: p.age === "old" ? "#c4c1ba" : HAIR[HAIRS.findIndex((h) => words.includes(`${h} hair`))],
    cut: { woman: ["bun", "plait", "short"], man: ["short", "long", "bald"] }[p.sex][nth(CUTS[p.sex])], beard: [null, "full", "moustache"][beard], nose: ["long", "round", "broken"][nth(NOSES)],
    mark: ["scar", "mole", "freckles", "notch"][nth(MARKS)], coat: p.coat, wears: p.drawn?.wears ?? p.wears, hat: p.hat,
    ...(look ? { kin: look.kin, skin: look.skin.hex, hair: look.hair.hex } : {}),
  };
}

/** Somebody muffled up in the dark, the same whoever it is. */
export const SHADE = { sex: "man", age: "middle", build: "sturdy", skin: SKIN[1], hair: HAIR[0], cut: "short", beard: null, nose: "long", mark: null, coat: "a long dark cloak", wears: ["a long dark cloak"], hat: "a dark hood" };

/** What tells one named animal from another of its kind. */
const { marks: OWN_MARKS } = JSON.parse(readFileSync(new URL("../data/animals.json", import.meta.url), "utf8"));
const KINDS = "kinds", BUILT = [["isMachine", "machine"], ["isDrone", "machine"], ["isBird", "bird"]], EXTRAS = ["horns", "tusks"];

/**
 * Whose picture somebody has, as { person, folder }. An animal with a name has one of its own. Any other beast shares one with all
 * of its kind, wherever in the world they are met. `folder` is where a picture of somebody's own is kept.
 */
export function sitterOf(p, folder) {
  if (!p.beast) return { person: p, folder };
  return p.isTame ? { person: { ...p, name: `${p.name} the ${p.kind}` }, folder } : { person: { ...p, name: p.kind }, folder: KINDS };
}

function beastPortrait(p, seed, style) {
  const { beast } = p, what = BUILT.find(([k]) => beast[k])?.[1] ?? "beast", extras = EXTRAS.filter((k) => beast[k]);
  const looks = [`mostly of the colour ${beast.colour}`, ...extras, ...(p.isTame ? [random(seed, "looks", p.name).pick(OWN_MARKS[what])] : [])];
  return `${style} Portrait of ${p.isCreature ? "a creature out of a tale" : what === "machine" ? "a machine" : "an animal"}: ${p.kind}. What its name says of it must be plain to see. Looks, all of which must be right: ${looks.join("; ")}. It is no person, wears no clothes, and has nothing human about its face or its bearing. Show nothing else about it. One only, its head and the front of its body, turned slightly, facing the viewer, upright 4:5 picture. ${PAPER}`;
}

/** `style` is the story's own way of drawing people. */
export const portrait = (p, seed, style, peoples) => p.beast ? beastPortrait(p, seed, style) : `${style} Portrait of an adult${peopleWord(p, peoples) ? ` ${peopleWord(p, peoples)}` : ""}, a ${p.role}. Looks, all of which must be right: ${looksOf(p, seed, peoples).join("; ")}. Wearing: ${p.wears.join("; ")}.${p.drawn?.isStrange ? ` They are no ordinary person but ${p.role}, and it shows: skin of the colour ${p.drawn.skin}, and eyes with a faint light in them.` : ""} Show nothing else about them. ${FIXED}`;
export const bandaged = (style) => `${style} Paint the character in the attached reference picture again, in the same style. It must be recognisably the same individual: same face shape, features, age, colouring, hair and marks. One change, which overrides the reference: a clean linen bandage around the brow, and a bruise under one eye. Everything the change does not mention stays as it is in the reference. ${FIXED}`;

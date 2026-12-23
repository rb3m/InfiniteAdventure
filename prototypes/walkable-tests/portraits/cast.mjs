// Everybody's looks, picked by code from a seed. The 3D figure and the painting both start here.
import { writeFileSync } from "node:fs";

/** The last lines matter: without that stirring, similar names drew nearly the same looks. */
function hash(text) {
  let h = [...text].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619), 2166136261);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}
const picker = (seed) => { let n = 0; return (list) => list[hash(`${seed}/${n++}/x`) % list.length]; };

const AGES = [["young", "about twenty-five"], ["middle", "about forty-five"], ["old", "about seventy, deeply lined"]];
const BUILDS = [["thin", "thin and bony"], ["sturdy", "sturdy and broad-shouldered"], ["stout", "stout and heavy"]];
const SKINS = [["#e6bd9c", "pale, weathered skin"], ["#c68f65", "olive-brown skin"], ["#7d5033", "dark brown skin"]];
const HAIRS = [["#2a211d", "black"], ["#6b4527", "brown"], ["#a8502a", "copper-red"], ["#c9a566", "straw-blond"]];
const GREY = ["#c4c1ba", "white-grey"];
const CUTS = { woman: [["bun", "tied in a bun"], ["plait", "in one long plait over the shoulder"], ["short", "cropped short"]],
  man: [["short", "cropped short"], ["long", "hanging to the shoulders"], ["bald", "bald on top"]] };
const BEARDS = [[null, "clean-shaven"], ["full", "a full beard"], ["moustache", "a thick moustache and no beard"]];
const NOSES = [["long", "a long thin nose"], ["round", "a round bulbous nose"], ["broken", "a crooked, once-broken nose"]];
const MARKS = [["scar", "a scar through the left eyebrow (the one on the viewer's right)"], ["mole", "a dark mole on the right cheek (on the viewer's left)"], ["freckles", "heavy freckles"], ["gap", "one notched ear"]];

/** `sex`, `role` and `wears` come with the character; code picks the rest. */
function person(seed, c) {
  const pick = picker(`${seed}/${c.name}`), age = c.age ? AGES.find((a) => a[0] === c.age) : pick(AGES);
  const build = pick(BUILDS), skin = pick(SKINS), cut = pick(CUTS[c.sex]), nose = pick(NOSES), mark = pick(MARKS);
  const hair = age[0] === "old" ? GREY : pick(HAIRS), beard = c.sex === "man" ? pick(BEARDS) : null;
  const looks = [`a ${c.sex} ${age[1]}`, build[1], skin[1], `${hair[1]} hair, ${cut[1]}`, ...(beard ? [beard[1]] : []), nose[1], mark[1]];
  return { ...c, looks, figure: { kind: "person", sex: c.sex, age: age[0], build: build[0], skin: skin[0], hair: hair[0], cut: cut[0], beard: beard?.[0], nose: nose[0], mark: mark[0], ...c.dress } };
}

export const cast = [
  person(43001, { id: "maren", region: "forest", name: "Maren Holt", role: "miller", sex: "woman",
    wears: ["a moss-green dress with the sleeves dusted with flour", "a cream linen headscarf"], dress: { coat: "#5f7042", sleeves: "#8d9674", hat: "scarf", hatColour: "#e8dcc0" },
    variants: { hurt: "the headscarf gone, wet hair, and a clean linen bandage around the brow",
      cloak: "a heavy charcoal-grey hooded cloak over her clothes, hood up, instead of the headscarf" } }),
  person(43001, { id: "swithin", region: "forest", name: "Old Swithin", role: "hermit", sex: "man", age: "old",
    wears: ["a patched brown sackcloth robe", "a wide grey felt hat"], dress: { coat: "#6d5a44", hat: "brim", hatColour: "#77746c" } }),
  { id: "guy", region: "forest", name: "Sir Guy of the Bristle", role: "poor knight",
    looks: ["the head of a wild boar on a towering, heavily built man's body", "dark brown bristles going grey at the jowls", "two yellow tusks, the left one (on the viewer's right) snapped short", "small amber eyes"],
    wears: ["rust-streaked plate armour, its shoulder pieces tied on with cords of eel skin"],
    figure: { kind: "person", head: "boar", build: "giant", skin: "#54402f", coat: "#83796d", sleeves: "#93512e", armour: true },
    variants: { hurt: "the left arm in a cream linen sling, and fresh mud splashed over the armour",
      court: "no armour at all: a clean midnight-blue velvet doublet with a small white collar" } },
  { id: "barnaby", region: "forest", name: "Old Barnaby", role: "parish donkey",
    looks: ["an elderly grey donkey, an ordinary animal on four legs", "a cream-white muzzle", "a torn right ear (the one on the viewer's left); the other ear is whole", "a bad-tempered glare", "a dark stripe down the mane"],
    wears: ["a frayed rope halter"], figure: { kind: "donkey", skin: "#85827e" },
    variants: { wet: "soaking wet, with green duckweed draped over the head and one ear",
      hat: "a battered straw hat with holes for the ears" } },
  person(43002, { id: "martha", region: "valley", name: "Martha Clough", role: "tallow boiler", sex: "woman",
    wears: ["a dull plum blouse", "a stained sacking apron"], dress: { coat: "#64404f", apron: "#a8946d" } }),
  person(43002, { id: "enoch", region: "valley", name: "Enoch Grime", role: "gasworks stoker", sex: "man",
    wears: ["a collarless navy work shirt", "a red kerchief at the throat", "soot smudged on the face"], dress: { coat: "#33415a", scarf: "#b3372c" },
    variants: { sunday: "the soot is completely washed off, so the skin of the face is clean, and the kerchief is gone: a black Sunday coat with a stiff white collar",
      hurt: "the right hand held up, wrapped in thick white bandages, and the right sleeve scorched" } }),
  person(43002, { id: "hector", region: "valley", name: "Hector Gleave", role: "under-gamekeeper", sex: "man",
    wears: ["a mustard tweed jacket", "a flat brown cap"], dress: { coat: "#a1803c", hat: "cap", hatColour: "#5b4331" } }),
  person(43002, { id: "clara", region: "valley", name: "Clara Sutcliffe", role: "sawmill tally-woman", sex: "woman",
    wears: ["a bottle-green buttoned jacket", "a stub of white chalk behind one ear"], dress: { coat: "#2f5546" } }),
];

export const STYLE = {
  forest: "A hand-made storybook illustration: loose dark-brown ink line and transparent watercolour washes on cream paper, muted mossy greens, umber and slate, visible brush blooms, gently exaggerated features.",
  valley: "A tinted wood engraving from a Victorian illustrated magazine: dense black hatching and cross-hatching, with only three flat tints printed over it (soot blue, brick red, sallow gaslight yellow), stark light from one side, gently exaggerated features.",
};
const FIXED = "One character only, from the chest up, turned slightly, facing the viewer, upright 4:5 picture. Background: plain empty paper with a loose tint and nothing in it; no room, window, landscape, building or other object. No lettering, signature, border or frame. Clearly a drawing, never photographic or realistic.";

const masterPrompt = (c) => `${STYLE[c.region]} Portrait of a ${c.role}. Looks, all of which must be right: ${c.looks.join("; ")}. Wearing: ${c.wears.join("; ")}. Show nothing else about them. ${FIXED}`;
const variantPrompt = (c, change) => `${STYLE[c.region]} Paint the character in the attached reference picture again, in the same style. It must be recognisably the same individual: same face shape, features, age, colouring, hair and marks. One change, which overrides the reference: ${change}. Everything the change does not mention stays as it is in the reference. ${FIXED}`;

export const jobs = (people, withLookalikes) => people.flatMap((c) => [
  { id: `${c.id}`, prompt: masterPrompt(c) },
  ...Object.entries(c.variants ?? {}).map(([name, change]) => ({ id: `${c.id}-${name}`, from: c.id, change, prompt: variantPrompt(c, change) })),
  ...(c.variants && withLookalikes ? [{ id: `${c.id}-lookalike`, prompt: masterPrompt(c) }] : []),
]);

writeFileSync("run2/jobs.json", JSON.stringify({ people: cast, jobs: jobs(cast, true) }, null, 1));
for (const c of cast) console.log(c.name, "|", c.looks.join("; "));

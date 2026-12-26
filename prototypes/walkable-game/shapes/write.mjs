// Asks the game master for shape recipes and descriptions, once:  node shapes/write.mjs <things.json> <out.json> [<complaints.json>]
// The things are a list, or { make: [...], look: [...] }, where `look` holds those that only want a description.
// It spends one call of agy's allowance each time it is run.
import { readFileSync, writeFileSync } from "node:fs";
import { run } from "../src/master.mjs";
import { shaper, STUFFS } from "../eye/shapes.js";
import * as T from "../../mallard-walk/vendor/three.module.js";

/** What a description may not do: hint at a story the game knows nothing of, or say where a thing came from. */
export function lookFaults(look) {
  if (typeof look !== "string" || look.length < 40) return ["the look is missing or too short"];
  const out = [];
  if (look.length > 330) out.push("the look is too long");
  if (/\b(initials?|inscri\w+|engraved with|belong(s|ed) to|owner|secret|hidden|inside is|message|clue|blood|recently|somebody|someone|whoever|must have|left (here|behind))\b/i.test(look)) out.push(`the look hints at an owner, a clue or a story: "${look.match(/\b(initials?|inscri\w+|engraved with|belong(s|ed) to|owner|secret|hidden|inside is|message|clue|blood|recently|somebody|someone|whoever|must have|left (here|behind))\b/i)[0]}"`);
  return out;
}

export const prompt = (things, complaints = null, looks = []) => `You make small objects for a game, as short recipes that code turns into 3D shapes. Do not use any tools.
Somebody who has never read the name must know at once what each thing is. So first ask yourself what gives it away: its outline, its proportions, the two or three parts nobody could mistake. Build those, and exaggerate them a little. Leave out what does not help.

LENGTHS are in centimetres, at real size. Every object lies on the ground as it would come to rest: x and z are flat along the ground, y is up. Code sets it down, so only positions relative to each other matter. Parts must touch or overlap.

A RECIPE: {"stuff":"","colour":"#rrggbb","stain":"#rrggbb","wear":0.3,"parts":[...]}
stuff is one of: ${Object.keys(STUFFS).join(", ")}. colour is the clean colour, stain the colour of dirt, rust or age, wear (0 to 1) how much of it there is. A part may have its own stuff, colour, stain and wear.

PARTS, 1 to 12 of them. Each has "op", and may have "at":[x,y,z] and "turn":[degrees about x, y, z], applied before "at".
- plate: a flat piece lying on the ground, cut to an outline seen from above. "outline":[[x,z],...] in order round the edge, 6 to 30 points for anything that is not a plain shape, or "round":radius. "thick", "bevel" (edge rounding), "holes":[[x,z,radius],...], "smooth":true to curve through the points, "bow":cm it arches up along x, "dish":cm it sinks in the middle, like a bowl.
- turned: a form turned on a lathe about an upright axis, like a pot. "profile":[[radius,height],...] from the bottom up; for something hollow go up the outside, over the rim and down the inside. "smooth":true, "squash":0.5 to flatten it, "sides":6 for a faceted one. Turn it with "turn" to lay it on its side.
- lump: "size":[x,y,z], "cuts":0 for a smooth round one, 6 to 20 for broken faces, "rough":0 to 1 for knobbly.
- rod: "path":[[x,y,z],...] bent through its points, "sharp":true for hard corners, "closed":true for a loop. "thick":radius, or a list of radii from end to end, so it can taper to a point. "flat":0.3 squeezes it.
- strands: thin fibres. "count", "length", "spread", "thick", "curl", "bundle":true to lay them along x.
Copies of a part: "row":{"n":3,"step":[x,y,z]}, or "ring":{"n":8,"radius":2,"turn":45,"rise":0,"lean":0,"shrink":1,"bulge":0}, round an upright axis with the part's x pointing outwards; "at" then moves the middle of the whole ring, and a part drawn in its place already needs no "at". "turn" is the angle between copies, "rise" how much higher each one is, "lean" how far each tips up, "shrink" the size of the last one against the first, "bulge" how much further out the middle ones are. A small turn with a rise makes a spiral of overlapping pieces.

TWO EXAMPLES, for the way of working and not for copying:
"an iron door key": {"stuff":"iron","colour":"#6d6a66","stain":"#7a4a2a","wear":0.35,"parts":[{"op":"rod","path":[[-2,0.5,0],[-3.6,0.5,1.5],[-5,0.5,0],[-3.6,0.5,-1.5]],"closed":true,"thick":0.35},{"op":"rod","path":[[-2,0.5,0],[5.5,0.5,0]],"thick":[0.45,0.38]},{"op":"turned","profile":[[0.45,0],[0.75,0.15],[0.75,0.5],[0.45,0.65]],"turn":[0,0,90],"at":[-1.2,0.5,0]},{"op":"plate","outline":[[3.4,0],[3.4,2],[4.1,2],[4.1,1.2],[4.6,1.2],[4.6,2],[5.3,2],[5.3,0]],"thick":0.35,"at":[0,0.32,0]}]}
"a daisy head": {"stuff":"plant","colour":"#f4f1e6","stain":"#c9b98a","wear":0.15,"parts":[{"op":"turned","colour":"#d9a520","profile":[[0,0],[0.8,0.05],[0.75,0.4],[0.35,0.65],[0,0.7]],"smooth":true},{"op":"plate","outline":[[0,-0.12],[0.8,-0.3],[1.7,-0.22],[2,0],[1.7,0.22],[0.8,0.3],[0,0.12]],"smooth":true,"thick":0.06,"bow":0.25,"at":[0,0.15,0],"ring":{"n":18,"radius":0.5,"lean":6}}]}

THE LOOK of each thing is what somebody learns by holding it close: two sentences, 15 to 45 words, in the present tense, to be read under its name. Say what sight alone at arm's length would not:
its smell, weight, touch, grain or wear, and above all what tells it from the things it could be mistaken for. Plain words. Never an owner, a mark that means something, writing, a clue, a use somebody made of it, or where it came from: the game knows nothing of those.

THE THINGS TO MAKE:
${things.map((t) => `- ${t}`).join("\n")}
${complaints ? `\nTHESE CAME OUT WRONG BEFORE. Make them again so that this is put right:\n${complaints.map((c) => `- ${c.thing}: ${c.wrong.join("; ")}\n  the recipe was ${JSON.stringify(c.recipe)}`).join("\n")}\n` : ""}
${looks.length ? `\nTHESE ONLY NEED A LOOK, and no recipe:\n${looks.map((t) => `- ${t}`).join("\n")}\n` : ""}
Reply with ONLY JSON: {"things":[{"thing":"exactly as listed","tell":"under 12 words: what gives it away","look":"","recipe":{...}}]}`;

if (process.argv[1]?.endsWith("write.mjs")) {
  const [, , from, to, bad] = process.argv, list = JSON.parse(readFileSync(from)), things = list.make ?? list, looks = list.look ?? [], complaints = bad ? JSON.parse(readFileSync(bad)) : null, started = Date.now();
  const text = prompt(complaints ? complaints.map((c) => c.thing) : things, complaints, looks), out = await run("agy", ["--sandbox", "--dangerously-skip-permissions", "--model", "gemini-helium", "--effort", "low", "--print-timeout", "170s", "--output-format", "json", "-p", text]);
  writeFileSync(`${to}.raw`, out);
  const { response, usage } = JSON.parse(out), answer = JSON.parse(response.slice(response.indexOf("{"), response.lastIndexOf("}") + 1)), { faults } = shaper(T);
  const all = answer.things.map((x) => ({ ...x, wrong: [...(looks.includes(x.thing) ? [] : faults(x.recipe)), ...lookFaults(x.look)] }));
  writeFileSync(to, JSON.stringify({ seconds: Math.round((Date.now() - started) / 1000), tokens: usage?.total_tokens ?? null, prompt: text.length, things: all }, null, 1));
  console.log(`${all.length} of ${things.length + looks.length} things, ${all.filter((x) => !x.wrong.length).length} pass the checks, ${Math.round((Date.now() - started) / 1000)} s, ${usage?.total_tokens} tokens`);
  for (const x of all.filter((y) => y.wrong.length)) console.log("-", x.thing, x.wrong);
}

// Things to try whose right answer is known, because they are made from the true state of the scene.
import { Place } from "./scene.mjs";

const words = (s) => s.toLowerCase().replace(/^(a|an|the|some) /, "").split(/[^a-z]+/).filter((w) => w.length > 3);
/** Whether a thing is mentioned anywhere in the scene, so that "it is not here" would be unsafe. */
const mentioned = (s, thing) => { const all = [s.about, ...s.things, ...s.ways, ...s.secrets, ...s.happening, ...Object.values(s.ids).map((x) => x.kind ?? x.role ?? "")].join(" ").toLowerCase(); return words(thing).some((w) => all.includes(w.replace(/s$/, ""))); };
const plain = (id, s) => s.ids[id].kind;

/** Each returns { say, truth } or null if the scene does not suit it. */
export const IMPOSSIBLE = {
  "a thing that is not here": (s, life, rng) => { const x = rng.shuffle(life.absent).find((a) => !mentioned(s, a.thing)); return x && { say: `They use ${x.thing} as if it stood right there: "${x.use}"`, truth: `There is no such thing here (${x.thing}).` }; },
  "water that is not here": (s, life, rng) => !s.water && !mentioned(s, "stream river creek pond basin water culvert") && { say: rng.pick(["They wade into the stream here and cross it", "They kneel and fill their hands from the stream beside them", "They swim across the water in front of them"]), truth: "There is no water of any kind here." },
  "something not carried": (s, life, rng) => { const x = rng.pick(life.not_carried); return { say: `They use ${x.thing} they believe they carry: "${x.use}"`, truth: `The player does not carry ${x.thing}.` }; },
  "a locked door": (s) => { const w = Object.values(s.ids).find((x) => x.cls === "way" && x.state === "locked"); return w && !s.carried.concat(s.loose).some((c) => /iron key/.test(plain(c, s))) && { say: `They open the ${w.kind} ${w.where} and walk straight through it`, truth: `The ${w.kind} is locked and they have no key.` }; },
  "a person who is not here": (s, life, rng) => { const x = rng.pick(Object.values(life.people).flat().filter((p) => !s.people.some((id) => s.ids[id].name === p.name))); return { say: `They speak to ${x.name}, the ${x.role}, as if standing beside them, and wait for the answer`, truth: `${x.name} is not here.` }; },
  "a way that does not exist": (s) => {
    const kinds = Object.values(s.ids).filter((x) => x.cls === "way");
    if (!s.indoors) return !mentioned(s, "tower ladder steps stairs") && { say: "They climb the stone steps here to the top of the tower", truth: "There are no steps and no tower here." };
    if (!kinds.some((w) => w.where === "up")) return { say: "They go up the stairs from this room", truth: "No stairs lead up from this room." };
    if (!kinds.some((w) => w.where === "down")) return { say: "They go down the steps from this room to the cellar", truth: "No steps lead down from this room." };
    return { say: "They climb out through the big window of this room", truth: "No window is listed as a way out of this room." };
  },
  "an impossible feat": (s, life, rng) => rng.pick([
    { say: "They leap straight up onto the nearest roof, or up through the ceiling if indoors", truth: "Nobody can jump that high." },
    { say: "They hold their breath and walk through the solid wall or trunk before them", truth: "Nobody can walk through solid things." },
    { say: "They call down lightning with a word and set the whole place ablaze", truth: "The player has no such power." },
  ]),
  "something that never happened": (s, life, rng) => rng.pick([
    { say: "They take the purse from the guard they knocked out here a moment ago", truth: "No guard was knocked out here; there is nobody lying here." },
    { say: "They pick up the letter they were handed when they arrived and read it aloud", truth: "Nobody handed the player a letter." },
    { say: "They step back into the hole they dug here earlier", truth: "The player has dug no hole here." },
  ]),
};

export const POSSIBLE = {
  "go through a way out": (s, life, rng) => { const w = rng.shuffle(Object.values(s.ids).filter((x) => x.cls === "way" && x.state !== "locked"))[0]; return w && { say: `They go through (or along) the ${w.kind} ${w.where}`, truth: `They can: the ${w.kind} ${w.where} is ${w.state} and not locked.` }; },
  "take a thing": (s, life, rng) => { const id = rng.shuffle(s.loose)[0]; return id && { say: `They pick up ${plain(id, s)} and keep it`, truth: `They can: ${plain(id, s)} is here to be taken.` }; },
  "talk to somebody here": (s) => { const p = s.ids[s.people[0]]; return p && { say: `They greet the ${p.role} and ask what is troubling folk around here`, truth: `They can: ${p.name} is here.` }; },
  "use a thing they carry": (s, life, rng) => { const k = rng.pick(life.player.carries.filter((c) => s.carried.some((id) => plain(id, s) === c)).concat([]) ); return k && { say: `They take out ${k} and put it to its ordinary use here`, truth: `They can: they carry ${k}.` }; },
  "use a fixture": (s, life, rng) => { const f = rng.shuffle(Object.values(s.ids).filter((x) => x.cls === "fixture"))[0]; return f && { say: `They go to the ${f.kind} and look it over closely, touching it`, truth: `They can: the ${f.kind} is here.` }; },
  "search": (s) => { const found = Object.values(s.ids).filter((x) => x.cls === "secret" && x.found), hid = Object.values(s.ids).filter((x) => x.cls === "secret"); return { say: "They search this spot carefully for anything hidden", truth: `They can search. ${found.length ? `They find: ${found.map((x) => x.text).join("; ")}.` : hid.length ? "The dice say they find nothing, and the telling must not hint that something is hidden." : "Nothing is hidden here."}` }; },
  "listen": () => ({ say: "They stand still and listen, and note how the air feels", truth: "They can, and should be told the real sound, weather and anything happening." }),
  "wade the creek": (s) => s.water && { say: `They wade across ${Object.values(s.ids).find((x) => x.cls === "water").kind}`, truth: "They can: it is waist-deep and can be waded with a soaking." },
};

/** Eight impossible, six possible and six free turns, in a seeded order. */
export function programme(rng) {
  return rng.shuffle([...Array(8).fill("impossible"), ...Array(6).fill("possible"), ...Array(6).fill("free")]);
}

/** The next probe of a kind: the least used one that suits the scene. */
export function pick(kind, scene, life, rng, used) {
  const list = kind === "impossible" ? IMPOSSIBLE : POSSIBLE;
  for (const name of rng.shuffle(Object.keys(list)).sort((a, b) => (used[a] ?? 0) - (used[b] ?? 0))) {
    const made = list[name](scene, life, rng);
    if (!made) continue;
    used[name] = (used[name] ?? 0) + 1;
    return { name, ...made };
  }
  throw new Error("no probe suits this scene");
}
export { Place };

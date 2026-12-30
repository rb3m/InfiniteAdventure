// What people hide. Some say less than they think, some lie, and somebody may serve another side than the one
// they speak for. Who they are is settled when a story begins, by its seed or by its own data. The game always
// knows the truth, so every lie is written down as one, and what people do can give them away.
import { random } from "../../walkable-tests/world/src/geometry.js";
import { isDearTo, isTender, shields } from "./bonds.mjs";
import { passes, statOf } from "./fight.mjs";

const READING = 14, LIARS = 0.15, GUARDED = 0.25, KEEPS = { plain: 0.97, guarded: 0.8, false: 0.35 };

/** { nature: plain, guarded or false, heart: the faction they truly serve, if not the one they speak for }. */
export function newMasks(data, seed) {
  const rng = random(seed, "masks"), names = rng.shuffle(data.people.map((p) => p.name)), sideOf = (n) => data.factions.find((f) => f.members.includes(n));
  const masks = Object.fromEntries(names.map((n) => [n, { nature: "plain", heart: null }]));
  // One member of a side with others in it, who works for its enemy as a rule.
  const agent = names.find((n) => sideOf(n)?.members.length > 1);
  if (agent && data.factions.length > 1) {
    const side = sideOf(agent), others = data.factions.filter((f) => f !== side);
    masks[agent] = { nature: "false", heart: rng() < 0.6 && others.some((f) => f.name === side.enemy) ? side.enemy : rng.pick(others).name };
  }
  const rest = names.filter((n) => n !== agent), liars = Math.max(1, Math.round(rest.length * LIARS));
  rest.forEach((n, i) => {
    if (i < liars) masks[n] = { nature: "false", heart: sideOf(n) || !data.factions.length ? null : rng.pick(data.factions).name };
    else if (i < liars + rest.length * GUARDED) masks[n].nature = "guarded";
  });
  for (const p of data.people) { if (p.nature) masks[p.name].nature = p.nature; if (p.heart) masks[p.name].heart = p.heart; }
  return masks;
}

/** The side somebody really works for. */
export const trueSide = (g, name) => g.S.masks[name].heart ?? g.factionOf(name);
/** Somebody who speaks for one side and serves another. */
export const isDouble = (g, name) => { const { heart } = g.S.masks[name], side = g.factionOf(name); return Boolean(heart && side && heart !== side); };
/** Whether anybody in `faction` works for the side `name` belongs to, and so brings them its secrets. */
export const hasSpyIn = (g, name, faction) => { const mine = g.factionOf(name); return Boolean(mine && mine !== faction && g.faction(faction)?.members.some((n) => g.S.masks[n].heart === mine)); };

/**
 * How a liar tells what their own side did, or how anybody who is not plain tells what somebody dear to them did: the same deed,
 * done by the other side. Null if they have no reason to lie about it, have told this lie already, or there is nobody to blame.
 */
export function lieAbout(g, name, e) {
  if (e.kind === "found-dead") return null;
  const { nature } = g.S.masks[name], isForSide = nature === "false" && e.faction === trueSide(g, name), isForLove = nature !== "plain" && shields(g, name, e.who);
  if (!e.faction || e.secret || !(isForSide || isForLove)) return null;
  if (g.S.lies.some((l) => l.who === name && l.event === e.n)) return null;
  // Their enemy first. Never the side that was wronged: nobody would believe that it did it to itself.
  const mine = g.faction(e.faction), blamed = [g.faction(mine.enemy), ...g.castOf(name).factions].find((f) => f && f !== mine && f.name !== g.factionOf(e.about) && f.members.some((n) => n !== name && !isDearTo(g, name, n)));
  const culprit = blamed?.members.find((n) => n !== name && !isDearTo(g, name, n));
  if (!culprit) return null;
  const swap = { [e.who]: culprit, [e.faction]: blamed.name, [blamed.name]: e.faction, [culprit]: e.who };
  const names = Object.keys(swap).sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const text = e.text.replace(new RegExp(names.join("|"), "g"), (n) => swap[n]);
  return text === e.text ? null : text;
}

/** Whether somebody means to keep what they have just promised. */
export const means = (g, name) => random(g.S.seed, "meant", name, g.S.min, g.S.deals.length)() < KEEPS[g.S.masks[name].nature];

/** Something the player has learned that shows somebody up: a lie since put right, or a meeting that was seen. */
export function proofAgainst(g, name) {
  const { S } = g, heard = (n) => S.events[n - 1].heard !== null;
  return [...S.lies.filter((l) => l.who === name && heard(l.event)).map((l) => `they told the player: ${l.text}. In truth: ${S.events[l.event - 1].text}`), ...S.events.filter((e) => e.secret && !isTender(e) && e.who === name && e.heard !== null).map((e) => e.text)];
}

/** What the game master must know of somebody's falseness, and never say. */
export function maskLines(g, id, name, rolls, ownUp) {
  const { S } = g, { nature, heart } = S.masks[name], out = [], proof = proofAgainst(g, name), side = g.factionOf(name);
  if (isDouble(g, name)) {
    if (S.known.hearts.includes(name)) out.push(`${id} has owned up to the player that they serve ${heart} while passing for one of ${side}. Others do not know`);
    else out.push(`${id} passes for one of ${side} and speaks for them, but truly serves ${heart}, and wants what ${heart} want. What they say is meant to sound loyal while it helps ${heart}. They deny it smoothly${proof.length && rolls.charm.normal ? `, but if the player faces them with what is known against them they may own up (then tell ${ownUp()})` : ", whatever is said, and nothing they say or do in this scene may give it away, beyond what a line about studying them allows"}`);
  } else if (nature === "false") out.push(`${id} is a liar${heart && !side ? `, and is paid by ${heart} to be one` : ""}. They may misstate their own feelings, reasons and plans, and lie about facts only as listed for them. They never admit to being false unless caught out`);
  else if (nature === "guarded") out.push(`${id} keeps their own counsel: they say less than they think, and may let it be seen that there is more`);
  // Once a day each: looking at the same face again shows nothing new.
  const isRead = passes(random(S.seed, "read", name, Math.floor(S.min / 1440)).whole(1, 20), statOf(g, "wits"), READING);
  out.push(`if the player studies ${id} for signs of a lie: ${!isRead ? "they cannot tell" : nature === "false" ? "something about them rings false, though not what or why" : nature === "guarded" ? "they are holding something back, though not what" : "they seem to mean what they say"}`);
  for (const l of S.lies.filter((x) => x.who === name)) out.push(`${id} has lied to the player, saying: ${l.text}. The truth: ${S.events[l.event - 1].text}. They hold to the lie${S.events[l.event - 1].heard !== null ? ", but the player has since heard the truth: faced with it they squirm, call it a mistake or grow angry" : ""}`);
  for (const d of S.deals.filter((x) => x.with === name && x.meant === false && x.done === undefined)) out.push(`${id} does not mean to keep their own side of what was agreed ("${d.what}"), and says otherwise if asked`);
  return out;
}

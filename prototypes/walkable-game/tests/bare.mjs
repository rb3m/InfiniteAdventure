// Worlds with less and less in them, made out of Alderweir: no decision, nothing lost, fewer factions or none, nobody expecting the player.
import { content } from "./check.mjs";

const without = (o, ...keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));
const factions = (list) => list.map((f) => without(f, "survey")).map((f) => (list.some((o) => o.name === f.enemy) ? f : without(f, "enemy", "grudge")));
const story = without(content.story, "choice"), world = (keep, more = {}) => ({ ...content, story, data: { ...content.data, factions: factions(content.data.factions.filter(keep)) }, ...more });
const loner = { ...content.life, player: { ...content.life.player, ties: false } };

export const BARE = {
  "no decision": world(() => true),
  "nothing lost": world((f) => f.goal !== "find"),
  "one faction": world((f) => f.goal === "hold"),
  "no factions": world(() => false, { story: without(story, "visits", "errand", "events", "noises", "moves", "money") }),
  "no ties": { ...content, life: loner },
  "no ties and no factions": world(() => false, { life: loner }),
  "nobody at all": { ...world(() => false, { life: loner }), data: { ...content.data, people: [], factions: [] }, trade: undefined, skills: { ...content.skills, taught: {} } },
};

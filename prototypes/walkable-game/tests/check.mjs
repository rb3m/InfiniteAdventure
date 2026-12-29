// The promises test G makes about every world, and a player who presses everything.
import { readFileSync } from "node:fs";
import { random } from "../../walkable-tests/world/src/geometry.js";
import { STEPS } from "../src/factions.mjs";
import { Game, Refusal } from "../src/game.mjs";
import { armful, sheetFault } from "../src/fight.mjs";
import { far } from "../src/ground.mjs";
import { presentAt, whereIs } from "../src/people.mjs";
import { briefing, scene } from "../src/scene.mjs";
import { BEASTS, MOST } from "../src/party.mjs";
import { coinsIn, shopsHere, shopView } from "../src/trade.mjs";
import { bankHere } from "../src/trade.mjs";
import { worldNamed } from "../src/kits.mjs";
import { look, view } from "../src/view.mjs";
import { greatFaults } from "../src/great.mjs";

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)));
export const content = worldNamed("alderweir");

/** Sends somebody as the game does, to a player who was seen just now, and has them there at once: for tests of why people come, not how. */
export function callAtOnce(g) { const { S } = g; S.sent = null; for (const p of Object.values(S.people)) p.errand = null; S.lastSeen = { at: g.spot(), min: S.min }; g.meetAtOnce(); }

/** What is broken now, in words. An empty list is a pass. */
export function faults(g) {
  const { S, ground } = g, out = [], say = (ok, text) => { if (!ok) out.push(text); };
  const isReal = (node) => { try { return node.room ? Boolean(ground.room(node.room)) : node.yard ? Boolean(ground.yard(node.yard)) : node.at.every(Number.isFinite) && ground.isInRegion(node.at); } catch { return false; } };
  say(isReal(S.node), "the player is nowhere");
  if (S.node.at) say(far(ground.settle(S.node.at), S.node.at) < 0.01, "the player stands in a wall or the creek");
  for (const p of g.data.people) { const w = whereIs(g, p.name); if (S.people[p.name].hurt < 4 && !S.people[p.name].roams && !S.people[p.name].isAway && !(S.people[p.name].awayUntil > S.min)) say(w && isReal(w), `${p.name} is nowhere`); }
  S.events.forEach((e, i) => {
    say(e.n === i + 1 && e.min <= S.min, `event ${e.n} is out of order`);
    say(Boolean(ground.building(e.building)), `event ${e.n} happened nowhere`);
    say(e.who === "you" || g.person(e.who), `event ${e.n} was done by nobody`);
    say(e.who === "you" || g.factionOf(e.who) === e.faction, `event ${e.n} was done by somebody from another faction`);
    say(!/undefined|null|NaN|\[object/.test(e.text), `event ${e.n} reads badly: ${e.text}`);
  });
  for (const m of S.marks) say(Boolean(ground.building(m.building)) && (!m.room || ground.building(m.room).id === m.building), "a mark is nowhere");
  for (const f of g.data.factions) { const s = S.factions[f.name]; say(s.progress >= 0 && s.progress <= STEPS + 1 && Math.abs(s.feel) <= 3, `${f.name} have an impossible record`); }
  // The lost thing is in exactly one place.
  const lying = [...Object.values(S.loose).flat(), ...Object.values(S.boxes).flatMap((b) => b.things)].filter((t) => t === g.thingName).length, carried = S.carried.filter((t) => t === g.thingName).length;
  if (S.thing) say(lying + carried + (S.thing.holder && S.thing.holder !== "you" ? 1 : 0) + (!S.thing.found && !S.thing.holder ? 1 : 0) === 1, "the lost thing is in no place, or in several");
  say(!S.sent || (!S.coming || S.coming.hushed), "somebody is on the way and here at once"); say(Object.entries(S.people).filter(([, p]) => p.errand).every(([n]) => S.sent?.who === n), "somebody walks an errand nobody sent them on");
  const numbers = g.data.people.map((p) => g.numberOf(p.name)); say(new Set(numbers).size === numbers.length && g.data.people.every((p) => g.personAt(g.numberOf(p.name)) === p), "two people go by one number");
  if (S.foe) say(S.people[S.foe.who]?.hurt < 3 && presentAt(g, S.node).includes(S.foe.who), "somebody who is not here is fighting the player");
  say(armful(g).has <= armful(g).limit, "the player carries more than they can");
  say(!S.stats || !sheetFault(S.stats), "the player's stats are impossible");
  say(S.wounds >= 0 && S.wounds < 3, "the player's wounds are impossible");
  say(Number.isInteger(S.coins) && S.coins >= 0 && !S.carried.some((k) => coinsIn(g, k)), "the player's money is impossible");
  for (const [name, t] of Object.entries(S.trade)) say(t.till >= 0 && Object.values(t.goods).every((n) => Number.isInteger(n) && n >= 0), `${name} has less than nothing`);
  say(Number.isInteger(S.bank) && S.bank >= 0 && Object.entries(S.loot).every(([n, l]) => l.coins >= 0 && l.coins <= (S.purses[n] ?? 0)), "money put by or robbed is impossible");
  say(new Set(S.skills.map((x) => x.name)).size === S.skills.length && S.skills.every((x) => x.level >= 1 && x.level <= 3), "the player's skills are impossible");
  say(S.carried.concat(Object.values(S.loose).flat()).every((k) => !/made (finely|poorly) made/.test(k)), "a thing was made twice over");
  if (S.trip?.canGo && !S.trip.join && !S.been.includes(S.trip.building)) out.push("the player was offered a trip to a place they have not been");
  return [...out, ...greatFaults(g), ...partyFaults(g), ...pageLeaks(g), ...eyeLeaks(g)];
}

/** Whoever goes along is in one place and one only: with the player, or where they were told to wait. */
export function partyFaults(g) {
  const { S, ground } = g, out = [], say = (ok, text) => { if (!ok) out.push(text); }, here = presentAt(g, S.node), people = S.along.filter((c) => !c.isBeast);
  say(people.length <= MOST && S.along.length - people.length <= BEASTS, "too many go along"); say(new Set(S.along.map((c) => c.name)).size === S.along.length, "somebody goes along twice");
  for (const c of S.along) {
    say(g.person(c.name) && S.people[c.name] && S.masks[c.name], `${c.name} is nobody here`); if (!S.people[c.name]) continue;
    say(S.people[c.name].hurt < 4 && !S.people[c.name].isAway, `${c.name} goes along, and is dead or away`); say(here.filter((n) => n === c.name).length === (c.waits ? here.filter((n) => n === c.name).length : 1), `${c.name} is not at the player's side`);
    for (const [id, z] of Object.entries(S.away ?? {})) { const p = z.people[c.name]; say(!p || p.isAway || p.roams, `${c.name} is in ${id} as well`); }
  }
  for (const [n, p] of Object.entries(S.people)) say(!p.isAway || S.along.every((c) => c.name !== n), `${n} is away and here at once`);
  for (const p of S.tame) { const w = whereIs(g, p.name); say(g.person(p.name) && S.people[p.name], `${p.name} is kept nowhere`); if (w?.at && !(ground.nearestWater(w.at).away < 1.5)) say(ground.isClear(w.at) && ground.isInRegion(w.at), `${p.name} stands in a wall`); if (p.isTame && S.people[p.name].hurt < 4 && !S.people[p.name].isAway && !(S.people[p.name].awayUntil > S.min)) say(Boolean(w), `${p.name} the ${p.kind} is nowhere`); }
  return out;
}

/** Everything the page must not be told. */
export function pageLeaks(g, sent = JSON.stringify(view(g))) {
  const { S, data } = g, out = [], own = S.story.map((t) => `${t.action} ${t.telling}`).join(" "), says = (text) => sent.includes(JSON.stringify(text).slice(1, -1)) && !own.includes(text);
  const { map, inside, things, title, ways, ...rest } = JSON.parse(sent), told = JSON.stringify({ rest, marks: map.buildings.map((b) => b.marks) });
  const journal = S.journal.map((j) => j.text).join(" ");
  for (const e of S.events) if (e.heard === null && says(e.text) && !journal.includes(e.text)) out.push(`the page was sent unheard news: ${e.text}`);
  for (const p of data.people) if (!S.known.people.includes(p.name) && told.includes(p.name) && !journal.includes(p.name) && !own.includes(p.name) && !S.carried.join().includes(p.name) && !Object.values(S.offers).flat().join().includes(p.name)) out.push(`the page was sent the name of ${p.name}`);
  for (const f of data.factions) if (!S.known.factions.includes(f.name) && told.includes(f.name) && !journal.includes(f.name)) out.push(`the page was sent ${f.name}`);
  for (const m of S.marks) if (!m.noticed && map.buildings.some((b) => b.id === m.building && b.marks.includes(m.text)) && !S.marks.some((x) => x.noticed && x.building === m.building && x.text === m.text)) out.push("the page was sent a mark nobody has noticed");
  if (S.thing && !S.thing.found && !S.lore.told && told.includes(S.thing.how)) out.push("the page was sent where the lost thing is");
  if (inside) for (const r of inside.rooms) if (!S.seen.rooms.some((id) => { const x = g.ground.room(id); return x.kind === r.kind && (x.isDug ? x.rect.w === r.rect.w && x.rect.d === r.rect.d : x.rect.x === r.rect.x && x.rect.y === r.rect.y); })) out.push("the page was sent a room nobody has entered");
  if (/"(isFound|rolls|secret|hidden|facts|tries|ask|gist|masks|heart|hearts|nature|lies|meant|sold|witness|secret)"/.test(sent)) out.push("the page was sent the workings");
  return out;
}

/** The 3D page is held to the same rules: anything new it is sent goes through the same questions. */
function eyeLeaks(g) {
  const v = look(g), plain = { ...v, map: { buildings: v.marks.map((m) => ({ id: m.building, marks: m.texts })) }, inside: v.room ? { rooms: [v.room] } : null, things: [], title: "", ways: [], room: null };
  const out = pageLeaks(g, JSON.stringify(plain));
  if (v.room && g.S.node.room !== v.room.id) out.push("the 3D page was sent another room");
  if (v.room) for (const f of v.room.furniture) {
    if (f.box && f.box.state !== "open" && f.box.things) out.push(`the 3D page was sent what is in a shut ${f.kind}`);
    if (!f.box && g.holding.piece(f.piece).rule) out.push("the 3D page was not told that a piece opens");
  }
  const room = v.room && g.S.node.room && JSON.stringify(v.room);
  if (room) for (const h of [...g.holding.hiddenIn(v.room.id), ...g.ground.room(v.room.id).hidden]) if (!g.S.found.includes(`${v.room.id}:${h.kind}`) && !JSON.stringify(v.room.furniture.flatMap((f) => f.box?.things ?? [])).includes(h.kind) && room.includes(h.kind)) out.push(`the 3D page was sent ${h.kind}, which is still hidden`);
  for (const f of v.folk) if (f.isComing && (f.name || f.role)) if (!g.S.known.people.includes(f.name)) out.push("the 3D page was told who is coming");
  return out;
}

const CHANGES = ["open", "close", "unlock", "force", "take", "drop", "give", "receive", "reveal", "go", "travel", "wait", "allow", "tell", "deal", "favour", "cross", "draw", "hurt", "strike", "struck", "calm", "kill", "haggle", "buy", "sell", "pay", "bank", "teach", "knack", "pick", "make", "craft", "join", "urge", "shove"];
/** A game master who proposes anything at all, sensible or not. */
export function wildMaster(g, rng) {
  return async () => {
    const s = scene(g); briefing(g, s, g.weather(), null); const ids = Object.keys(s.ids), of = (cls) => ids.filter((i) => s.ids[i].cls === cls), one = (list) => (list.length ? rng.pick(list) : "x9");
    const boxes = ids.filter((i) => s.ids[i].cls === "fixture" && s.ids[i].piece), fit = { open: [...of("way"), ...boxes], force: [...of("way"), ...boxes], unlock: [...of("way"), ...boxes], take: of("loose").concat(of("offered"), of("stored")), drop: of("carried"), give: of("carried"), receive: of("person"), reveal: of("secret"), travel: of("known"), tell: [...of("news"), ...of("faction"), ...of("known"), ...of("lore")], deal: of("person"), draw: of("faction"), hurt: [...of("person"), "you"], strike: of("person"), struck: of("person"), calm: of("person"), kill: of("person"), haggle: [...of("ware"), ...of("carried")], buy: of("ware"), sell: of("carried"), pay: of("person"), bank: of("person"), teach: of("lesson"), make: of("work"), craft: of("carried"), knack: of("person"), join: of("person"), urge: of("person"), shove: of("person"), pick: [...of("way"), ...boxes], favour: [...of("person"), ...of("faction")], cross: [...of("person"), ...of("faction")] };
    const changes = Array.from({ length: rng.whole(0, 3) }, () => { const what = rng.pick(CHANGES); return { do: what, id: rng() < 0.9 ? one(fit[what] ?? of("way")) : one(ids), to: what === "urge" ? rng.pick(["help", "stay", "wait", "come", "part", "do", "strike"]) : one([...of("person"), ...boxes]), at: one(of("person")), what: "a heel of bread", amount: 3, how: what === "bank" ? rng.pick(["in", "out"]) : what === "join" ? rng.pick(["steal", null]) : what === "teach" ? rng.pick(["pay", "favour", "free"]) : rng.pick(["for", "against"]), ...(what === "craft" ? { what: rng.pick(["a rag doll", "a sharp sword", "a snare of twine"]), from: [one(of("carried"))], stat: rng.pick(["wits", "might"]), skill: one(of("skill")) } : {}), ...(what === "knack" ? { name: rng.pick(["whistling", "knot-tying", "lock magic"]), stat: rng.pick(["wits", "luck"]) } : {}), until: rng.pick(["hour", "evening", "morning", "never"]), ...(rng() < 0.3 && of("carried").length ? { with: rng.pick(of("carried")) } : {}) }; });
    return { answer: { needs: [], can: rng() < 0.8 ? "yes" : "no", why: "", telling: rng() < 0.05 ? "You go north." : rng() < 0.6 ? s.news.map((n) => n.text.replace(/\{(\w+)\}/g, "off").replace(/\b[a-z]\d+\b/g, "they")).join(" ").replace(/\b(north|south|east|west)\w*/gi, "") + (g.S.coming ? ` ${g.S.coming.stage ? `"I am ${g.S.coming.who}."` : ""}` : "") || "Something comes of it." : "Something comes of it.", gist: "It happened.", skill: one(of("skill")), changes }, tokens: 1, seconds: 0 };
  };
}

/** Plays `steps` moves of every kind. `watch` is called after each; it may return faults. */
export async function wander(seed, steps, watch, salt = "", world = content) {
  const g = new Game(world, seed), rng = random(seed, "wander", salt);
  let refused = 0;
  for (let i = 0; i < steps; i++) {
    const s = scene(g), roll = rng(), known = [...g.S.been, ...(rng() < 0.2 ? g.S.known.places : [])], at = g.spot();
    try {
      // Now and then something of one's own is readied or laid down, and an angry visitor is paid.
      const [name] = shopsHere(g);
      if (name && rng() < 0.3) { const { wares, buys } = shopView(g, name), isSale = rng() < 0.5, one = rng.pick([...(isSale ? buys : wares), { kind: "nothing" }]); await g.deal(g.data.people.findIndex((p) => p.name === name), one.kind, isSale); }
      const banker = bankHere(g); if (banker && rng() < 0.4) await g.save(g.data.people.findIndex((p) => p.name === banker), rng.whole(-30, 30) || 1);
      const [dealer] = look(g).shops.filter((x) => x.lessons.length); if (dealer && rng() < 0.2) { const l = rng.pick(dealer.lessons); await g.learn(Number(dealer.who.slice(1)), l.skill, l.price); }
      if (rng() < 0.03) await g.become({ who: rng.pick(["A hunter.", "A pedlar of ribbons."]), called: rng.pick(["the hunter", "the pedlar", "7"]) });
      const seen = look(g); if (rng() < 0.15 && seen.making?.list.length) { const ready = seen.making.list.filter((w) => !w.why && !w.lacking.length); await g.make(rng.pick(ready.length ? ready : seen.making.list).id); }
      const [maker] = seen.shops.filter((x) => x.orders.length); if (maker && rng() < 0.2) { const w = rng.pick(maker.orders); await g.make(w.id, Number(maker.who.slice(1)), w.price); }
      const mate = seen.folk.find((p) => p.along || p.animal); if (mate && rng() < 0.12) await g.along(Number(mate.key.slice(1)), mate.animal ? "buy" : rng.pick(["wait", "come", "come", "part"]), mate.animal?.price ?? null);
      if (g.S.trip?.join && rng() < 0.7) await g.along(g.numberOf(g.S.trip.join), "join", g.S.trip.price);
      if (roll > 0.97) { const kind = rng.pick([...g.S.carried, "nothing"]); if (g.S.foe && rng() < 0.5) await g.pay(); else if (rng() < 0.6) await g.hold(rng() < 0.3 ? null : kind); else await g.lay(kind); }
      const pieces = g.S.node.room ? g.holding.inRoom(g.S.node.room) : [], boxes = pieces.filter((p) => p.rule);
      if (pieces.length && rng() < 0.35) {
        const p = rng.pick(boxes.length ? boxes : pieces), what = rng();
        if (what < 0.35) await g.search(rng.pick([...pieces.map((q) => q.id), `${g.S.node.room}#floor`]));
        else if (what < 0.6) await g.open(p.id);
        else if (what < 0.8) await g.takeOut(p.id, rng.pick([...(g.S.boxes[p.id]?.things ?? []), "a thing that is not there"]));
        else await g.putIn(p.id, rng.pick(g.S.carried.length ? g.S.carried : ["nothing"]));
      } else if (roll < 0.45) await g.turn(rng() < 0.2 ? undefined : "I try something", wildMaster(g, rng));
      else if (roll < 0.65 && s.ways.length) await g.walk({ way: rng.pick(s.ways).id });
      else if (roll < 0.8 && known.length) await g.walk({ building: rng.pick(known) });
      else if (roll < 0.84) { const [dx, dy] = [rng.between(-1.5, 1.5), rng.between(-1.5, 1.5)]; await g.stride({ path: Array.from({ length: rng.whole(1, 20) }, (_, i) => [at[0] + dx * (i + 1), at[1] + dy * (i + 1)]) }); }
      else if (roll < 0.86 && s.loose.length) await g.take(s.ids[s.loose[0]].kind);
      else if (roll < 0.9) await g.walk({ at: [at[0] + rng.between(-250, 250), at[1] + rng.between(-250, 250)] });
      else if (roll < 0.96) await g.wait(rng.pick(["hour", "evening", "morning"]));
      else g.undo();
    } catch (error) { if (!(error instanceof Refusal)) throw error; refused++; if (!error.say) throw new Error(`a refusal with no name: ${error.message}`); }
    const found = watch(g, i);
    if (found?.length) return { g, found, step: i, refused };
  }
  return { g, found: [], refused };
}
export { presentAt };

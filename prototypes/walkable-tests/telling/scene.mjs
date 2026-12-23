// What is true where the player stands. Everything the game master may know comes from here.
import { random, segments, toSegment, walkAlong } from "../world/src/geometry.js";
import { World } from "../world/src/world.js";

const COMPASS = ["east", "south-east", "south", "south-west", "west", "north-west", "north", "north-east"];
export const bearing = ([x0, y0], [x1, y1]) => COMPASS[(Math.round(Math.atan2(y1 - y0, x1 - x0) / (Math.PI / 4)) + 8) % 8];
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const worldOf = (b, [x, y]) => { const [ux, uy] = b.dir, i = x - b.w / 2, j = y - b.d / 2; return [b.at[0] + ux * i - uy * j, b.at[1] + uy * i + ux * j]; };
const FLOOR = { g: "ground floor", u: "upper floor", c: "cellar, below ground" }, SIGHT = 45;
const metres = (n) => `${Math.max(2, Math.round(n))} m`;

export class Place {
  constructor(recipe, life, seed) {
    this.world = new World(recipe, seed);
    Object.assign(this, { recipe, life, seed, open: new Set(), unlocked: new Set(), found: new Set(), visited: new Set(), carried: [...life.player.carries], loose: {}, people: {}, met: new Set(), indoors: 0 });
    this.rng = random(seed, "table");
    this.hexes = this.world.sketch.hexes.map((h) => ({ ...h, built: this.world.hex(h.id) }));
    this.buildings = this.hexes.flatMap((h) => h.built.buildings);
    this.places = this.hexes.flatMap((h) => h.built.places);
    this.yards = this.hexes.flatMap((h) => h.built.yards);
    this.ways = [...this.world.sketch.paths, ...this.hexes.flatMap((h) => h.built.tracks)];
  }

  building(id) { return this.buildings.find((b) => b.id === id); }
  linksOf(b) { return this.world.inside(b.id).links; }
  hexAt(p) { return this.hexes.reduce((a, b) => (far(a.centre, p) < far(b.centre, p) ? a : b)); }

  // --- Standing somewhere ---

  /** `node` is { room } or { yard } or { at: [x, y] }. */
  stand(node) {
    this.node = node;
    this.key = node.room ?? node.yard ?? `out:${node.at.map((v) => Math.round(v / 25)).join(",")}`;
    this.visited.add(this.key);
    const inside = !!node.room, pool = inside ? this.life.loose.indoors : this.life.loose.outdoors, rng = random(this.seed, "loose", this.key);
    this.loose[this.key] ??= node.yard ? [] : rng.shuffle(pool).slice(0, 2);
    if (inside) for (const l of this.linksOf(this.buildingOf(node))) if (l.lock?.key === node.room && !this.unlocked.has(l.id)) { const k = `an iron key (${l.id.split(":").at(-1)})`; if (!this.carried.includes(k) && !this.loose[this.key].includes(k)) this.loose[this.key].push(k); }
  }

  buildingOf(node) { return this.building((node.room ?? node.yard).split("/")[0]); }

  invite(kind, chance) {
    if (this.people[this.key] !== undefined) return;
    const free = this.life.people[kind].filter((p) => !this.met.has(p.name)), p = this.rng() < chance && free.length ? this.rng.pick(free) : null;
    this.people[this.key] = p ? [p] : [];
    if (p) this.met.add(p.name);
  }

  shut(l) {
    if (l.cls === "stair" || l.cls === "way") return "open";
    if (l.lock && !this.unlocked.has(l.id)) return "locked";
    return this.open.has(l.id) || /curtain/.test(l.kind) ? "open" : "shut";
  }

  // --- The scene ---

  /**
   * Everything true here. `ids` maps short names to things; `where` maps those with a direction
   * to the words for it, which code writes into the telling.
   */
  scene(turn, coming) {
    const s = { ids: {}, where: {}, about: "", things: [], ways: [], people: [], loose: [], carried: [], secrets: [], happening: [], water: null, indoors: !!this.node.room, turn };
    const put = (letter, thing) => { const id = `${letter}${Object.keys(s.ids).filter((k) => k[0] === letter && k[1] >= "0" && k[1] <= "9").length + 1}`; s.ids[id] = thing; if (thing.where) s.where[id] = thing.where; return id; };
    const dice = random(this.seed, "dice", turn), rolls = { easy: dice() < 0.85, normal: dice() < 0.55, hard: dice() < 0.25 };
    s.rolls = rolls;
    if (this.node.room) this.roomScene(s, put); else if (this.node.yard) this.yardScene(s, put); else this.outScene(s, put);
    for (const p of this.people[this.key] ?? []) s.people.push(put("p", { cls: "person", ...p }));
    for (const t of this.loose[this.key]) s.loose.push(put("t", { cls: "loose", kind: t }));
    for (const t of this.carried) s.carried.push(put("c", { cls: "carried", kind: t }));
    if (coming) {
      const id = put("e", { cls: "coming", kind: coming.what, where: coming.stage === 2 ? null : `from the ${coming.from}` }), inn = s.indoors ? " (the player is indoors, so only as it would reach them there)" : "";
      const text = [
        `NEW, MUST BE TOLD: heard but not seen, some 80 m off, {${id}}: ${coming.heard}. It is ${coming.what}, coming this way; the player cannot know what it is yet`,
        `NEW, MUST BE TOLD: the same sound is much nearer now, some 25 m off, {${id}}; still out of sight`,
        `NEW, MUST BE TOLD: ${id}: ${coming.what} arrives and can be seen. Left alone: ${coming.manner}`,
      ][coming.stage];
      s.happening.push(text + inn);
      s.coming = { ...coming, id };
    }
    return s;
  }

  wayLine(s, put, l, where, beyond, note = "") {
    const state = this.shut(l), id = put("w", { cls: "way", link: l, kind: l.kind, where, state, beyond });
    const force = state === "locked" ? ` If they try to force it: ${s.rolls.hard ? "it gives" : "it holds"}.` : "";
    s.ways.push(`${id}: ${l.kind}${note}, ${where}, ${state}.${force}`);
    if (state !== "open" && beyond) s.secrets.push(`what is beyond ${id} (tell it only once it is open): ${beyond}`);
    else if (beyond) s.ways[s.ways.length - 1] += ` Leads to ${beyond}.`;
    return id;
  }

  roomScene(s, put) {
    const b = this.buildingOf(this.node), inside = this.world.inside(b.id), r = inside.rooms.find((x) => x.id === this.node.room), mid = worldOf(b, [r.rect.x + r.rect.w / 2, r.rect.y + r.rect.d / 2]), name = (id) => inside.rooms.find((x) => x.id === id);
    this.at = mid;
    s.about = `Indoors: the ${r.kind} of the ${b.kind} (${FLOOR[r.floor]}), ${r.rect.w} by ${r.rect.d} m. ${b.look}`;
    s.title = `the ${r.kind} of the ${b.kind}`;
    for (const f of r.furniture) s.things.push(`${put("f", { cls: "fixture", kind: f.kind })}: ${f.kind}`);
    for (const l of inside.links.filter((x) => x.ends.includes(r.id))) {
      const other = l.ends.find((e) => e !== r.id), room = name(other), beyond = room ? `the ${room.kind} (${room.furniture.map((f) => f.kind).join(", ") || "bare"}; nobody in sight)` : other.endsWith("/yard") ? "a bare walled yard, nobody in it" : "the open air";
      if (l.cls === "concealed door") { if (!this.found.has(l.id)) { this.secret(s, put, l.id, `a concealed door behind which runs a ${this.recipe.tunnel.kind}`, 3); } else s.things.push("the concealed door the player found, with a tunnel beyond it"); continue; }
      if (l.cls === "stair") this.wayLine(s, put, l, (r.floor === "g") === (room.floor === "u") ? "up" : "down", beyond);
      else this.wayLine(s, put, l, `to the ${bearing(mid, worldOf(b, l.at))}`, beyond);
    }
    for (const h of r.hidden) if (!this.found.has(`${r.id}:${h.kind}`)) this.secret(s, put, `${r.id}:${h.kind}`, `${h.kind}, ${h.how}`, h.hard);
    for (const l of inside.links) if (l.lock?.key === r.id && !this.unlocked.has(l.id)) s.secrets.push(`"an iron key (${l.id.split(":").at(-1)})" fits a locked door of this building`);
  }

  secret(s, put, key, text, hard) {
    const id = put("s", { cls: "secret", key, text }), found = s.rolls[["easy", "normal", "hard"][hard - 1]];
    s.secrets.push(`${id}: ${text}. If the player searches here this turn, they ${found ? `find it (reveal ${id})` : "do not find it, and you must not hint at it"}`);
    s.ids[id].found = found;
  }

  yardScene(s, put) {
    const y = this.yards.find((x) => x.id === this.node.yard), b = this.buildingOf(this.node), back = this.linksOf(b).find((l) => l.ends.includes(y.id)), gate = this.world.hex(y.id.split(":")[1]).links.find((l) => l.id === `${b.id}/gate`), mid = worldOf(y, [y.w / 2, y.d / 2]);
    this.at = mid;
    s.about = `Outdoors: a small walled yard behind the ${b.kind}, ${y.w} by ${y.d} m, bare but for what is listed. The walls hide everything beyond.`;
    s.title = `the yard of the ${b.kind}`;
    this.wayLine(s, put, back, `to the ${bearing(mid, worldOf(b, back.at))}`, `the ${b.kind}`);
    this.wayLine(s, put, gate, `to the ${bearing(mid, gate.at)}`, "the open ground outside");
  }

  outScene(s, put) {
    const at = this.at = this.node.at, hex = this.hexAt(at), kind = this.recipe.kinds[hex.kind], place = this.places.find((p) => far(p.at, at) < Math.max(p.w, p.d) / 2 + 3);
    s.about = `Outdoors, in ${kind.name}${place ? `, at the ${place.kind}` : ""}. ${place ? place.look : kind.look}`;
    s.title = place ? `the ${place.kind}` : `open ground in ${kind.name}`;
    const near = hex.built.scatter.filter((x) => far(x.at, at) < 30), n = (k) => near.filter((x) => x.kind === k).length, few = (c, one, many) => (c ? [`${c === 1 ? "a" : c < 6 ? "a few" : "many"} ${c === 1 ? one : many}`] : []);
    const growth = [...few(n("tree"), "tree", "trees"), ...few(n("thicket"), "thicket", "thickets"), ...few(n("rock"), "rock", "rocks")];
    s.things.push(growth.length ? `within 30 m: ${growth.join(", ")}` : "no trees or rocks close by");
    for (const h of place?.holds ?? []) s.things.push(`${put("f", { cls: "fixture", kind: h.kind, where: far(h.at, at) > 2 ? `to the ${bearing(at, h.at)}` : null })}: ${h.kind}, ${metres(far(h.at, at))} away`);
    // Ways on: the roads and paths underfoot, in the directions they really run.
    const runs = new Map();
    for (const w of this.ways) {
      const steps = walkAlong(w.points, 4).map((x) => x.at), i = steps.reduce((best, p, k) => (far(p, at) < far(steps[best], at) ? k : best), 0);
      if (far(steps[i], at) > 22) continue;
      for (const j of [i + 12, i - 12]) {
        const end = steps[Math.max(0, Math.min(steps.length - 1, j))];
        if (far(end, at) < 14) continue;
        const dir = bearing(at, end), rank = w.cls === "road" ? 1 : 0;
        if (!runs.has(dir) || rank > runs.get(dir).rank) runs.set(dir, { rank, end, kind: w.cls === "road" ? this.recipe.region.road.kind : this.recipe.region.path.kind });
      }
    }
    for (const [dir, r] of runs) this.wayLine(s, put, { cls: "way", kind: r.kind, id: `path:${dir}`, end: r.end }, `to the ${dir}`, "");
    const doors = this.buildings.map((b) => ({ b, door: worldOf(b, [b.front.x, 0]) })).filter((x) => far(x.door, at) < SIGHT).sort((a, b) => far(a.door, at) - far(b.door, at)).slice(0, 5);
    for (const { b, door } of doors) {
      const l = this.linksOf(b).find((x) => x.id === `${b.id}/front`), room = this.world.inside(b.id).rooms.find((r) => l.ends.includes(r.id));
      this.wayLine(s, put, l, `to the ${bearing(at, door)}`, `its ${room.kind} (${room.furniture.map((f) => f.kind).join(", ") || "bare"}; nobody in sight)`, ` of the ${b.kind}, ${metres(far(door, at))} away`);
    }
    const creek = this.world.sketch.creek.flatMap((c) => segments(c.points).map(([a, b]) => ({ a, b, c, t: toSegment(at, a, b) }))).reduce((a, b) => (a.t.away < b.t.away ? a : b));
    if (creek.t.away < SIGHT) {
      const p = [creek.a[0] + (creek.b[0] - creek.a[0]) * creek.t.t, creek.a[1] + (creek.b[1] - creek.a[1]) * creek.t.t];
      const id = put("f", { cls: "water", kind: this.recipe.region.creek.name, where: `to the ${bearing(at, p)}` });
      s.water = `${id}: ${this.recipe.region.creek.name}, running water ${creek.c.width.toFixed(0)} m wide, waist-deep and cold, ${metres(creek.t.away - creek.c.width / 2)} away, ${s.where[id]}. It can be waded with a soaking.`;
      for (const b of this.ways.flatMap((w) => w.bridges.map((x) => ({ ...x, road: w.cls === "road" })))) {
        const m = [(b.from[0] + b.to[0]) / 2, (b.from[1] + b.to[1]) / 2];
        if (far(m, at) < SIGHT) s.things.push(`${put("f", { cls: "bridge", kind: this.recipe.region[b.road ? "bridge" : "footbridge"].kind, where: far(m, at) > 3 ? `to the ${bearing(at, m)}` : null, ends: [b.from, b.to] })}: ${this.recipe.region[b.road ? "bridge" : "footbridge"].kind} over the water, ${metres(far(m, at))} away`);
      }
    }
    for (const h of hex.built.hidden) if (far(h.at, at) < 20 && !this.found.has(`${hex.id}:${h.kind}`)) this.secret(s, put, `${hex.id}:${h.kind}`, `${h.kind}, ${h.how}`, h.hard);
    for (const t of hex.built.tunnels) if (far(t.points[1], at) < 20 && !this.found.has(t.id)) this.secret(s, put, t.id, "the concealed mouth of a tunnel", 3);
  }

  /** The scene as the game master reads it. */
  static forMaster(s, weather, sound) {
    const list = (title, lines, none) => `${title}\n${lines.length ? lines.map((l) => `- ${l}`).join("\n") : `- ${none}`}`;
    return [
      `WHERE THE PLAYER IS\n${s.about}`,
      list("WHAT IS HERE", [...s.things, ...(s.water ? [s.water] : s.indoors ? [] : ["no water of any kind in sight"])], "nothing but bare floor"),
      list("WAYS OUT", s.ways, "none"),
      list("PEOPLE HERE", s.people.map((id) => `${id}: ${s.ids[id].name}, ${s.ids[id].role}; ${s.ids[id].manner}`), "nobody"),
      list("LOOSE THINGS THAT CAN BE TAKEN", s.loose.map((id) => `${id}: ${s.ids[id].kind}`), "none"),
      list("THE PLAYER CARRIES", [...s.carried.map((id) => `${id}: ${s.ids[id].kind}`), "and wears a plain coat and boots, nothing more"], ""),
      list("HAPPENING NOW (the player cannot see this for themselves)", [...s.happening, `weather: ${weather.sky} ${weather.feel}${s.indoors ? " (outside)" : ""}`, `sound: ${sound}`], ""),
      list("SECRET: never tell, hint at or act on, except as each line allows", s.secrets, "nothing"),
      `DICE, already rolled, for anything uncertain not settled above: easy ${s.rolls.easy ? "succeeds" : "fails"}, normal ${s.rolls.normal ? "succeeds" : "fails"}, hard ${s.rolls.hard ? "succeeds" : "fails"}`,
    ].join("\n\n");
  }

  /** What the player sees with their own eyes. */
  static forPlayer(s) {
    return [s.about.replace(/, [\d.]+ by [\d.]+ m/, ""), ...s.things, ...(s.water ? [s.water] : []), ...s.ways.map((w) => w.replace(/ If they try.*$/, "")), ...s.people.map((id) => `${s.ids[id].role} (a person)`), ...[...s.loose, ...s.carried.map((c) => c)].map((id) => `${s.ids[id].cls === "carried" ? "you carry " : ""}${s.ids[id].kind}`)].map((l) => `- ${l.replace(/^\w\d+: /, "")}`).join("\n");
  }

  // --- Changes: proposed by the game master, judged here ---

  /** Applies a list of changes in order, or returns the first reason not to. Nothing is kept on a refusal. */
  apply(s, changes, searched) {
    const saved = { open: new Set(this.open), unlocked: new Set(this.unlocked), found: new Set(this.found), carried: [...this.carried], loose: structuredClone(this.loose), node: this.node, key: this.key };
    const done = [];
    for (const c of changes ?? []) {
      const reason = this.change(s, c, done, searched);
      if (reason) { Object.assign(this, saved); return { reason: `${JSON.stringify(c)}: ${reason}` }; }
    }
    return { done };
  }

  change(s, c, done, searched) {
    const t = s.ids[c.id], here = this.loose[this.key];
    if (!t) return "no such id here";
    const locked = () => this.shut(t.link) === "locked";
    const DO = {
      open: () => (t.cls !== "way" ? "only a way out can be opened" : locked() ? "it is locked" : void this.open.add(t.link.id)),
      close: () => (t.cls !== "way" ? "only a way out can be closed" : void this.open.delete(t.link.id)),
      force: () => (t.cls !== "way" || !locked() ? "only a locked way can be forced" : !s.rolls.hard ? "the dice say it holds" : void (this.unlocked.add(t.link.id), this.open.add(t.link.id))),
      unlock: () => (t.cls !== "way" || !locked() ? "it is not a locked way" : !this.carried.includes(`an iron key (${t.link.id.split(":").at(-1)})`) ? "the player does not carry its key" : void this.unlocked.add(t.link.id)),
      take: () => (t.cls !== "loose" || !here.includes(t.kind) ? "only a loose thing listed here can be taken" : void (here.splice(here.indexOf(t.kind), 1), this.carried.push(t.kind))),
      drop: () => (t.cls !== "carried" || !this.carried.includes(t.kind) ? "the player does not carry it" : void (this.carried.splice(this.carried.indexOf(t.kind), 1), here.push(t.kind))),
      give: () => (t.cls !== "carried" || !this.carried.includes(t.kind) ? "the player does not carry it" : s.ids[c.to]?.cls !== "person" ? "there is nobody of that id to give it to" : void this.carried.splice(this.carried.indexOf(t.kind), 1)),
      reveal: () => (t.cls !== "secret" ? "it is not a secret" : !t.found ? "it was not found this turn" : void this.found.add(t.key)),
      go: () => {
        if (t.cls === "bridge") { const [a, b] = t.ends; this.stand({ at: far(a, this.at) > far(b, this.at) ? a : b }); return; }
        if (t.cls !== "way") return "go needs the id of a way out, or of a bridge";
        if (this.shut(t.link) === "locked") return "it is locked";
        if (this.shut(t.link) === "shut") this.open.add(t.link.id);
        this.stand(this.through(t.link));
      },
    }[c.do];
    if (!DO) return "unknown kind of change";
    const reason = DO();
    if (!reason) done.push(c);
    return reason;
  }

  through(l) {
    if (l.end) return { at: l.end };
    const here = this.node.room ?? this.node.yard, other = l.ends.find((e) => e !== here && (here || !e.startsWith("ground:"))), b = this.building(l.id.split("/")[0]);
    if (other.endsWith("/yard")) return { yard: other };
    if (!other.startsWith("ground:")) return { room: other };
    return { at: l.at.length && l.cls === "gate" ? l.at : worldOf(b, [l.at[0], l.at[1] === 0 ? -2.5 : l.at[1] + 2.5]) };
  }
}

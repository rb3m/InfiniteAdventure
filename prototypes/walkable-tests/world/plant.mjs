// Proves the checker: plants one fault at a time in a good region and sees that it is caught,
// under the right promise.  node plant.mjs [first] [last]
import fs from "node:fs";
import { check } from "./check.mjs";
import { groundAt } from "./src/sketch.js";
import { orders } from "./run.mjs";
import { World, fingerprint } from "./src/world.js";

const recipe = JSON.parse(fs.readFileSync(new URL("recipe.json", import.meta.url)));
const all = (w, what) => w.hexes.flatMap((h) => h[what]);
const linkOf = (w, test) => w.insides.flatMap((i) => i.links).find(test);
const building = (w, test) => all(w, "buildings").find(test);
const move = (p, by) => { p[0] += by; };
/** Just inside a room, at one of its doors. */
const by = (i, l, room) => { const r = i.rooms.find((x) => x.id === room).rect; return [Math.min(r.x + r.w - 0.25, Math.max(r.x + 0.25, l.at[0])), Math.min(r.y + r.d - 0.25, Math.max(r.y + 0.25, l.at[1]))]; };

// [promise, name, what to break]. A fault that finds nothing to break in this region returns false.
const FAULTS = [
  [1, "a stair to a room that is not there", (w) => { linkOf(w, (l) => l.cls === "stair").ends[1] += "x"; }],
  [1, "a door missing from one room's list", (w) => { w.insides[0].rooms[0].ways.pop(); }],
  [1, "a room listing a door that does not exist", (w) => { w.insides[0].rooms[0].ways.push("nowhere"); }],
  [1, "an inside door moved off its wall", (w) => { const l = linkOf(w, (x) => x.cls === "door" && !x.outside); l.at[l.upright ? 0 : 1] += 0.6; }],
  [1, "a front door in no wall", (w) => { linkOf(w, (l) => l.outside).at[1] += 0.5; }],
  [1, "a stair sticking into the next room", (w) => { linkOf(w, (l) => l.cls === "stair").rect.x += 30; }],
  [1, "a stair on one floor only", (w) => { const l = linkOf(w, (x) => x.cls === "stair"); l.ends[1] = w.insides.find((i) => i.links.includes(l)).rooms.find((r) => r.floor === "g" && r.id !== l.ends[0])?.id ?? "x"; }],
  [1, "a gate away from its yard", (w) => { move(w.hexes.flatMap((h) => h.links).find((l) => l.cls === "gate").at, 2); }],
  [1, "a tunnel that stops short of its cellar", (w) => { const t = all(w, "tunnels")[0]; if (!t) return false; move(t.points[0], 2); }],
  [1, "a hatch away from its tunnel", (w) => { const l = w.hexes.flatMap((h) => h.links).find((x) => x.cls === "hatch"); if (!l) return false; move(l.at, 2); }],
  [1, "a building with no inside", (w) => { w.insides.pop(); }],
  [1, "a door with a third side", (w) => { w.insides[0].links[0].ends.push("nowhere"); }],
  [1, "a front door the street does not know of", (w) => { const h = w.hexes.find((x) => x.buildings.length); h.ways = h.ways.filter((x) => x !== `${h.buildings[0].id}/front`); }],
  [1, "a stair used from the same end on both floors", (w) => { const l = linkOf(w, (x) => x.cls === "stair"); l.stand[l.ends[1]] = { ...l.stand[l.ends[0]] }; }],
  [2, "a stair whose foot is walled in", (w) => { const l = linkOf(w, (x) => x.cls === "stair"), r = w.insides.flatMap((i) => i.rooms).find((x) => x.id === l.ends[0]); r.furniture = [{ kind: "chest", ...l.stand[r.id] }]; }],
  [3, "a key behind a wall of cupboards", (w) => {
    for (const i of w.insides) for (const l of i.links) {
      const r = l.lock && i.rooms.find((x) => x.id === l.lock.key);
      if (!r || i.links.some((x) => x.ends.includes(r.id) && (x.rect || x.at[1] >= r.rect.y + r.rect.d - 2))) continue;
      r.furniture = [{ kind: "cupboards", x: r.rect.x, y: r.rect.y + r.rect.d - 1.5, w: r.rect.w, d: 0.5 }];
      r.hidden = [];
      l.lock.at = [r.rect.x + 0.5, r.rect.y + r.rect.d - 0.25];
      return true;
    }
    return false;
  }],
  [4, "a rock in a way out", (w) => { w.hexes[0].scatter.push({ kind: "rock", at: w.sketch.exits[0].at, r: 3.5 }); }],
  [5, "a creek with no spring", (w) => { w.sketch.creek[0].points.splice(0, 20); }],
  [5, "a creek that doubles back", (w) => { const p = w.sketch.creek[0].points, [a, b] = [p[20], p[21]]; p.splice(22, 0, [a[0], a[1], b[2]], [...b]); }],
  [5, "one low spot on the bank", (w) => { w.dip = true; }],
  [6, "a stranded piece of path", (w) => { const p = w.sketch.paths.find((x) => x.cls === "path"); p.ends = []; p.points = p.points.slice(3, 6); p.bridges = []; }],
  [7, "a room a centimetre into the next", (w) => { const i = w.insides.find((x) => x.rooms.filter((r) => r.floor === "g").length > 1), [a, b] = i.rooms.filter((r) => r.floor === "g"); if (a.rect.x + a.rect.w === b.rect.x) a.rect.w += 0.01; else if (b.rect.x + b.rect.w === a.rect.x) b.rect.w += 0.01; else return false; }],
  [2, "a room with no door", (w) => {
    const i = w.insides.find((x) => x.links.some((l) => l.cls === "door" && !l.outside)), l = i.links.find((x) => x.cls === "door" && !x.outside), end = l.ends.find((e) => i.links.filter((x) => x.ends.includes(e)).length === 1);
    if (!end) return false;
    i.links = i.links.filter((x) => x !== l);
    i.rooms.forEach((r) => { r.ways = r.ways.filter((x) => x !== l.id); });
  }],
  [2, "a wardrobe in front of a door", (w) => { const i = w.insides[0], l = i.links.find((x) => x.outside), r = i.rooms.find((x) => l.ends.includes(x.id)); r.furniture = [{ kind: "wardrobe", x: r.rect.x, y: 0, w: r.rect.w, d: 0.5 }]; }],
  [2, "a table across the whole room", (w) => {
    const i = w.insides.find((x) => x.rooms.some((r) => r.floor === "g" && x.links.filter((l) => l.outside && l.ends.includes(r.id)).length === 2)), r = i?.rooms.find((x) => i.links.filter((l) => l.outside && l.ends.includes(x.id)).length === 2);
    if (!r) return false;
    r.furniture = [{ kind: "table", x: r.rect.x, y: Math.floor(r.rect.d / 2), w: r.rect.w, d: 0.5 }];
  }],
  [3, "a key locked behind its own door", (w) => {
    for (const i of w.insides) for (const l of i.links) if (l.cls === "door" && !l.outside) {
      const end = l.ends.find((e) => i.links.filter((x) => x.ends.includes(e)).length === 1);
      if (end) { l.lock = { key: end, at: by(i, l, end) }; return true; }
    }
    return false;
  }],
  [3, "two keys, each behind the other's door", (w) => {
    for (const i of w.insides) {
      const dead = i.links.filter((l) => l.cls === "door" && !l.outside).map((l) => ({ l, end: l.ends.find((e) => i.links.filter((x) => x.ends.includes(e)).length === 1) })).filter((x) => x.end);
      if (dead.length > 1) { dead[0].l.lock = { key: dead[1].end, at: by(i, dead[1].l, dead[1].end) }; dead[1].l.lock = { key: dead[0].end, at: by(i, dead[0].l, dead[0].end) }; return true; }
    }
    return false;
  }],
  [4, "thickets around a front door", (w) => { const b = building(w, () => true), [ux, uy] = b.dir; for (let i = -b.w; i <= b.w; i++) w.hexes[0].scatter.push({ kind: "thicket", at: [b.at[0] + ux * i + uy * (b.d / 2 + 3), b.at[1] + uy * i - ux * (b.d / 2 + 3)], r: 2 }); }],
  [4, "a wall of rock across a road", (w) => { const p = w.sketch.paths[0].points, m = p[Math.floor(p.length / 2)]; w.hexes[0].scatter.push({ kind: "rock", at: m, r: 6 }); }],
  [4, "a yard with no gap for its gate", (w) => { all(w, "yards")[0].gate.width = 0; }],
  [6, "a missing bridge", (w) => { const p = w.sketch.paths.find((x) => x.bridges.length); p.bridges.pop(); }],
  [5, "a creek that rises", (w) => { w.sketch.creek[0].points[20][2] += 3; }],
  [5, "a creek with a gap", (w) => { w.sketch.creek[0].points.splice(20, 14); }],
  [5, "a creek that stops short", (w) => { w.sketch.creek[0].points.splice(-6); }],
  [5, "a creek that crosses itself", (w) => { const p = w.sketch.creek[0].points, a = p[30], b = p[34]; p[32] = [b[0] + (b[1] - a[1]) + 5, b[1] - (b[0] - a[0]) + 5, p[32][2]]; p[33] = [a[0] - (b[1] - a[1]), a[1] + (b[0] - a[0]), p[33][2]]; p[31] = [b[0] + 9, b[1] + 9, p[31][2]]; }],
  [5, "ground lower than the water", (w) => { w.sink = true; }],
  [6, "a road that stops short of a hub", (w) => { w.sketch.paths[0].points.pop(); }],
  [6, "a way out that is not at the edge", (w) => { move(w.sketch.exits[0].at, 9); }],
  [6, "a track that joins nothing", (w) => { all(w, "tracks")[0].points.at(-1)[0] += 3; }],
  [6, "a road wading beside its bridge", (w) => { const b = w.sketch.paths.find((x) => x.bridges.length).bridges[0]; b.from[0] += 15; b.to[0] += 15; }],
  [6, "a bridge that stops at the bank", (w) => { const b = w.sketch.paths.find((x) => x.bridges.length).bridges[0]; b.to = [b.from[0] + (b.to[0] - b.from[0]) * 0.15, b.from[1] + (b.to[1] - b.from[1]) * 0.15]; }],
  [6, "a bridge along the water", (w) => { const c = w.sketch.creek[0].points, p = w.sketch.paths.find((x) => x.bridges.length); p.bridges[0].from = c[10].slice(0, 2); p.bridges[0].to = c[14].slice(0, 2); }],
  [7, "one building on another", (w) => { const [a, b] = w.hexes.find((h) => h.kind === "town").buildings; b.at = [a.at[0] + 2, a.at[1]]; }],
  [7, "a building in the creek", (w) => { building(w, () => true).at = w.sketch.creek[0].points[15].slice(0, 2); }],
  [7, "a building in the road", (w) => { building(w, () => true).at = [...w.sketch.paths[0].points[3]]; }],
  [7, "a house with one corner in the road", (w) => {
    const p = w.sketch.paths.find((x) => x.cls === "road"), [a, b] = [p.points[2], p.points[3]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], c = building(w, () => true), s = Math.SQRT1_2;
    // Turned so that only a corner points at the road, 20 cm inside its edge.
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], away = (c.w + c.d) * s / 2 + p.width / 2 - 0.2, off = ((c.w - c.d) * s) / 2, u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
    c.dir = [u[0] * s + n[0] * s, u[1] * s + n[1] * s];
    c.at = [mid[0] + n[0] * away + u[0] * off, mid[1] + n[1] * away + u[1] * off];
  }],
  [7, "a room outside its walls", (w) => { w.insides[0].rooms[0].rect.x -= 1; }],
  [7, "two rooms in the same place", (w) => { const r = w.insides.find((i) => i.rooms.filter((x) => x.floor === "g").length > 1).rooms.filter((x) => x.floor === "g"); r[1].rect = { ...r[0].rect }; }],
  [7, "a cellar nobody dug", (w) => { building(w, (b) => b.cellar).cellar = null; }],
  [7, "a tunnel through another cellar", (w) => { const t = all(w, "tunnels")[0]; if (!t) return false; const b = building(w, (x) => x.cellar && x.id !== t.of); t.points[1] = [...b.at]; }],
  [9, "a town of fourteen houses", (w) => { const t = w.hexes.find((h) => h.kind === "town"), gone = new Set(t.buildings.splice(14).map((b) => b.id)); w.insides = w.insides.filter((i) => !gone.has(i.id)); }],
];

const [first, last] = [+process.argv[2] || 1, +process.argv[3] || 4], caught = FAULTS.map(() => [0, 0]);
for (let seed = first; seed <= last; seed++) {
  const whole = new World(recipe, seed).whole(), clean = check(structuredClone(whole), (p) => groundAt(whole.sketch, p));
  if (clean.length) { console.log(`seed ${seed} is not clean`, clean[0]); continue; }
  const [p1, p2] = whole.sketch.creek[0].points.slice(24, 26), run = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), out = whole.sketch.creek[0].width / 2 + 1.5;
  const low = [(p1[0] + p2[0]) / 2 - ((p2[1] - p1[1]) / run) * out, (p1[1] + p2[1]) / 2 + ((p2[0] - p1[0]) / run) * out];
  FAULTS.forEach(([promise, name, harm], i) => {
    const copy = structuredClone(whole);
    try { if (harm(copy) === false) return; } catch (e) { console.log(`seed ${seed}: could not plant "${name}": ${e.message}`); return; }
    let found;
    try { found = check(copy, (p) => groundAt(whole.sketch, p) - (copy.sink || (copy.dip && Math.hypot(p[0] - low[0], p[1] - low[1]) < 1.5) ? 5 : 0)).map(([n]) => n); } catch (e) { found = [`threw ${e.message}`]; }
    caught[i][1]++;
    if (found.includes(promise)) caught[i][0]++; else console.log(`seed ${seed}: missed "${name}" (${promise}); found ${[...new Set(found)]}`);
  });
}
// Promise 8 is a comparison of prints, so its fault is a print that changes with one number.
const w = new World(recipe, 1).whole(), before = fingerprint(w);
w.hexes[3].scatter[5].r += 0.01;
let missed = before === fingerprint(w) ? 1 : 0;
// ...and a world that remembers which building it was asked for first.
class Leaky extends World {
  inside(id) { this.first ??= id; const i = super.inside(id); return id === this.first && id.endsWith(":0") ? i : { ...i, first: this.first }; }
}
class OnlyLast extends World {
  hex(id) { this.asked = true; return super.hex(id); }
  inside(id) { const early = !this.asked; const i = super.inside(id); if (early) i.rooms[0].kind = "changed"; return i; }
}
for (const Region of [Leaky, OnlyLast]) if (new Set(orders(1, Region).prints).size === 1) missed++;
if (missed) console.log(`missed ${missed} order faults (8)`);
const never = FAULTS.filter((_, i) => !caught[i][1]).map(([, n]) => n);
console.log(`${caught.reduce((n, [a]) => n + a, 0)} of ${caught.reduce((n, [, b]) => n + b, 0)} planted faults caught; ${FAULTS.length + 3} kinds; never planted: ${never.join(", ") || "none"}`);
if (missed || never.length || caught.some(([a, b]) => a !== b)) process.exitCode = 1;

// The checker for test E. It is handed a finished region and shares no code with what built it.
// Every function returns the promises it found broken, as [number, what].

const SMALL = 1e-6;          // indoors everything sits on a quarter-metre grid, so there is no slack
const len = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const pieces = (line) => line.slice(1).map((b, i) => [line[i], b]);
const every = (line, step) => pieces(line).flatMap(([a, b]) => {
  const n = Math.max(1, Math.ceil(len(a, b) / step));
  return Array.from({ length: n + 1 }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n]);
});
function gap(p, a, b) {
  const ux = b[0] - a[0], uy = b[1] - a[1], run = ux * ux + uy * uy, t = run ? Math.max(0, Math.min(1, ((p[0] - a[0]) * ux + (p[1] - a[1]) * uy) / run)) : 0;
  return Math.hypot(p[0] - a[0] - ux * t, p[1] - a[1] - uy * t);
}
const gapToLine = (p, line) => Math.min(...pieces(line).map(([a, b]) => gap(p, a, b)));
const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const cross = (a, b, c, d) => turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0;
/** The same, but counting water that bends exactly under the deck. */
const passes = (a, b, c, d) => turn(a, b, c) * turn(a, b, d) <= 0 && turn(c, d, a) * turn(c, d, b) < 0;
// Boxes: local (x, y) with x along the front and y inwards.
const world = (b, x, y) => { const [ux, uy] = b.dir, i = x - b.w / 2, j = y - b.d / 2; return [b.at[0] + ux * i - uy * j, b.at[1] + uy * i + ux * j]; };
const local = (b, p) => { const [ux, uy] = b.dir, x = p[0] - b.at[0], y = p[1] - b.at[1]; return [x * ux + y * uy + b.w / 2, -x * uy + y * ux + b.d / 2]; };
const inBox = (b, p, more = 0) => { const [x, y] = local(b, p); return x > -more && y > -more && x < b.w + more && y < b.d + more; };
/** How far a point is outside a box: round its corners, not past them. */
const offBox = (b, p) => { const [x, y] = local(b, p); return Math.hypot(Math.max(0, -x, x - b.w), Math.max(0, -y, y - b.d)); };
const boxCorners = (b, r = { x: 0, y: 0, w: b.w, d: b.d }) => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.d], [r.x, r.y + r.d]].map(([x, y]) => world(b, x, y));
/** Whether two convex shapes overlap by more than a sliver (separating axes). */
function clash(P, Q) {
  for (const shape of [P, Q]) for (let i = 0; i < shape.length; i++) {
    const a = shape[i], b = shape[(i + 1) % shape.length], l = len(a, b), n = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], on = (S) => S.map((p) => p[0] * n[0] + p[1] * n[1]);
    const p = on(P), q = on(Q);
    if (Math.max(...p) <= Math.min(...q) + 0.05 || Math.max(...q) <= Math.min(...p) + 0.05) return false;
  }
  return true;
}
const rectsClash = (a, b) => a.x < b.x + b.w - SMALL && b.x < a.x + a.w - SMALL && a.y < b.y + b.d - SMALL && b.y < a.y + a.d - SMALL;
const rectIn = (a, b) => a.x >= b.x - SMALL && a.y >= b.y - SMALL && a.x + a.w <= b.x + b.w + SMALL && a.y + a.d <= b.y + b.d + SMALL;
const strip = (a, b, wide) => { const l = len(a, b) || 1, nx = (-(b[1] - a[1]) / l) * wide / 2, ny = ((b[0] - a[0]) / l) * wide / 2; return [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]]; };

export function check(region, groundAt) {
  const bad = [], say = (n, what) => bad.push([n, what]);
  const { sketch, hexes, insides } = region, buildings = hexes.flatMap((h) => h.buildings), yards = hexes.flatMap((h) => h.yards), places = hexes.flatMap((h) => h.places), tunnels = hexes.flatMap((h) => h.tunnels), tracks = hexes.flatMap((h) => h.tracks);
  const byId = Object.fromEntries(buildings.map((b) => [b.id, b])), rooms = insides.flatMap((i) => i.rooms.map((r) => ({ ...r, of: i.id })));
  const nodes = new Map([...rooms, ...yards, ...places, ...tunnels].map((n) => [n.id, n]));
  for (const h of hexes) nodes.set(h.ground, { id: h.ground, cls: "ground", ways: h.ways });
  const links = new Map([...hexes.flatMap((h) => h.links), ...insides.flatMap((i) => i.links.map((l) => ({ ...l, of: i.id })))].map((l) => [l.id, l]));
  const count = hexes.reduce((n, h) => n + h.links.length, 0) + insides.reduce((n, i) => n + i.links.length, 0);
  if (links.size !== count) say(1, "two ways share a name");
  if (insides.length !== buildings.length || insides.some((i) => !byId[i.id])) say(1, "a building has no inside, or an inside has no building");

  waysThrough({ say, nodes, links, byId });
  for (const i of insides) if (byId[i.id]) { indoors(i, byId[i.id], say); locks(i, byId[i.id], say); }
  water(sketch, hexes, groundAt, say);
  roads(sketch, tracks, byId, places, say);
  space({ sketch, buildings, yards, places, tunnels, tracks, insides, byId, say });
  outdoors({ sketch, hexes, buildings, yards, places, tunnels, tracks, insides, say });
  full({ sketch, hexes, buildings, places, insides, tracks, say });
  return bad;
}

// --- 1. Ways through ---

const OUTSIDE = /^(ground|building:.*\/yard)/;

function waysThrough({ say, nodes, links, byId }) {
  for (const n of nodes.values()) {
    if (new Set(n.ways).size !== n.ways.length) say(1, `${n.id} lists a way twice`);
    for (const w of n.ways) {
      const l = links.get(w);
      if (!l) say(1, `${n.id} lists ${w}, which does not exist`);
      else if (!l.ends.includes(n.id)) say(1, `${w} does not lead to ${n.id}`);
    }
    if (n.cls !== "ground" && !n.ways.length) say(1, `${n.id} has no way in`);
    if (n.cls === "tunnel" && n.ways.length !== 2) say(1, `${n.id} should have two ends`);
  }
  for (const l of links.values()) {
    const [a, b] = l.ends.map((e) => nodes.get(e));
    if (l.ends.length !== 2 || !a || !b || a === b) { say(1, `${l.id} does not join two places`); continue; }
    for (const n of [a, b]) if (!n.ways.includes(l.id)) say(1, `${n.id} does not list ${l.id}`);
    if (l.of) builtWay(l, a, b, byId[l.of], nodes, say);
    else if (l.cls === "gate") {
      const [x, y] = local(a, l.at), along = a.gate.side === "rear" ? x : y, wall = a.gate.side === "rear" ? Math.abs(y - a.d) : Math.abs(x - (a.gate.side === "left" ? 0 : a.w)), run = a.gate.side === "rear" ? a.w : a.d;
      if (a.cls !== "yard" || b.cls !== "ground" || wall > 0.1 || along < a.gate.width / 2 - SMALL || along > run - a.gate.width / 2 + SMALL || Math.abs(along - a.gate.slide) > 0.1) say(1, `${l.id} is not in the yard's wall`);
    } else if (l.cls === "hatch") {
      if (a.cls !== "tunnel" || b.cls !== "ground" || len(l.at, a.points[1]) > 0.1) say(1, `${l.id} is not at the tunnel's end`);
    } else if (l.cls === "track") {
      if (a.cls !== "place" || b.cls !== "ground" || !inBox(a, l.at, 2)) say(1, `${l.id} is not at the edge of its place`);
    } else say(1, `${l.id} is of no known kind`);
  }
}

/** Whether a metre-wide door at a point lies in one of a rectangle's walls. */
function inWall(r, [x, y], upright) {
  return upright
    ? Math.min(Math.abs(x - r.x), Math.abs(x - r.x - r.w)) < SMALL && y - 0.5 >= r.y - SMALL && y + 0.5 <= r.y + r.d + SMALL
    : Math.min(Math.abs(y - r.y), Math.abs(y - r.y - r.d)) < SMALL && x - 0.5 >= r.x - SMALL && x + 0.5 <= r.x + r.w + SMALL;
}

function builtWay(l, a, b, building, nodes, say) {
  const inner = [a, b].filter((n) => n.cls === "room"), outer = [a, b].find((n) => n.cls !== "room");
  if (inner.some((r) => r.of !== building.id)) say(1, `${l.id} leads into another building`);
  if (l.cls === "stair") {
    if (inner.length !== 2 || !["cg", "gu"].includes(inner.map((r) => r.floor).sort().join(""))) say(1, `${l.id} does not join two floors`);
    for (const r of inner) if (!rectIn(l.rect, r.rect) || !l.stand?.[r.id] || !rectIn(l.stand[r.id], r.rect)) say(1, `${l.id} does not fit in ${r.id}`);
    const [p, q] = inner.map((r) => l.stand?.[r.id]), s = l.rect, long = s.w > s.d, at = (f) => (long ? [f.x + f.w - s.x, f.x - s.x - s.w, f.y - s.y, f.d - s.d] : [f.y + f.d - s.y, f.y - s.y - s.d, f.x - s.x, f.w - s.w]);
    const end = (f) => { const [before, after, aside, wide] = at(f); return Math.abs(aside) > SMALL || Math.abs(wide) > SMALL ? 0 : Math.abs(before) < SMALL ? -1 : Math.abs(after) < SMALL ? 1 : 0; };
    if (!p || !q || end(p) * end(q) !== -1) say(1, `${l.id} is not walked on at one end and off at the other`);
    return;
  }
  for (const r of inner) if (!inWall(r.rect, l.at, l.upright)) say(1, `${l.id} is not in a wall of ${r.id}`);
  if (inner.length === 2) {
    if (a.floor !== b.floor || rectsClash(a.rect, b.rect)) say(1, `${l.id} joins rooms on different floors`);
    return;
  }
  const at = world(building, ...l.at);
  if (outer.cls === "tunnel") {
    if (inner[0].floor !== "c" || len(at, outer.points[0]) > 0.1) say(1, `${l.id} does not meet its tunnel`);
    return;
  }
  if (!OUTSIDE.test(outer.id) || inner[0].floor !== "g" || !inWall({ x: 0, y: 0, w: building.w, d: building.d }, l.at, l.upright)) say(1, `${l.id} is not in an outside wall`);
  if (outer.cls === "yard" && (outer.of !== building.id || !(Math.abs(local(outer, at)[1]) < 0.1 && inBox(outer, at, 0.1)))) say(1, `${l.id} does not open on its yard`);
}

// --- 2. Indoors: half-metre-wide people on a quarter-metre grid ---

function indoors(inside, b, say) {
  const Q = 0.25;
  for (const r of inside.rooms) {
    const mine = inside.links.filter((l) => l.ends.includes(r.id)), nx = Math.round(r.rect.w / Q), ny = Math.round(r.rect.d / Q);
    const solid = [...r.furniture, ...mine.filter((l) => l.rect).map((l) => l.rect)];
    const free = (i, j) => {
      if (i < 0 || j < 0 || i + 2 > nx || j + 2 > ny) return false;
      const me = { x: r.rect.x + i * Q, y: r.rect.y + j * Q, w: 0.5, d: 0.5 };
      return !solid.some((s) => rectsClash(me, s));
    };
    const label = new Int32Array(nx * ny), touching = [], people = [];
    let labels = 0;
    for (let k = 0; k < nx * ny; k++) {
      if (label[k] || !free(k % nx, Math.floor(k / nx))) continue;
      label[k] = ++labels;
      const queue = [k], met = new Set(), here = [];
      while (queue.length) {
        const c = queue.pop(), i = c % nx, j = Math.floor(c / nx), x = r.rect.x + i * Q, y = r.rect.y + j * Q;
        here.push([x, y]);
        for (const l of mine) if (stands(l, r.id, x, y)) met.add(l.id);
        for (const [p, q] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) if (free(p, q) && !label[q * nx + p]) { label[q * nx + p] = labels; queue.push(q * nx + p); }
      }
      touching.push(met);
      people.push(here);
    }
    const good = touching.findIndex((met) => mine.every((l) => met.has(l.id)));
    if (good < 0) { say(2, `the ways of ${r.id} cannot all be reached across its floor`); continue; }
    // Whatever is kept here must be within arm's length of somebody who came in by a door.
    const inReach = ([x, y]) => people[good].some(([i, j]) => x > i - 0.5 && x < i + 1 && y > j - 0.5 && y < j + 1) && rectIn({ x, y, w: 0, d: 0 }, r.rect);
    for (const f of r.furniture) if (!people[good].some(([i, j]) => rectsClash({ x: i - 0.25, y: j - 0.25, w: 1, d: 1 }, f))) say(2, `the ${f.kind} in ${r.id} cannot be got at`);
    for (const h of r.hidden) if (!inReach(h.at)) say(2, `the ${h.kind} in ${r.id} cannot be got at`);
    for (const l of inside.links) if (l.lock?.key === r.id && !inReach(l.lock.at)) say(3, `the key to ${l.id} cannot be got at in ${r.id}`);
  }
  // From the front door, through everything not concealed.
  const front = inside.links.find((l) => l.outside && l.at[1] === 0), seen = new Set(front ? front.ends : []);
  if (!front) say(2, `${b.id} has no front door`);
  for (let grew = true; grew;) {
    grew = false;
    for (const l of inside.links) if (l.cls !== "concealed door" && seen.has(l.ends[0]) !== seen.has(l.ends[1])) { l.ends.forEach((e) => seen.add(e)); grew = true; }
  }
  for (const r of inside.rooms) if (!seen.has(r.id)) say(2, `${r.id} cannot be reached from the front door`);
}

/** Whether somebody standing at (x, y), half a metre square, is at a door or at the end of a stair. */
function stands(l, room, x, y) {
  if (l.at) {
    const [across, along] = l.upright ? [x, y] : [y, x], [wall, middle] = l.upright ? l.at : [l.at[1], l.at[0]];
    return (Math.abs(across - wall) < SMALL || Math.abs(across + 0.5 - wall) < SMALL) && along >= middle - 0.5 - SMALL && along + 0.5 <= middle + 0.5 + SMALL;
  }
  return !!l.stand?.[room] && rectIn({ x, y, w: 0.5, d: 0.5 }, l.stand[room]);
}

// --- 3. Locks ---

function locks(inside, b, say) {
  for (const l of inside.links) {
    if (!l.lock) continue;
    const seen = new Set([b.front.to]);
    // Another locked door counts as shut until its own key has been reached.
    for (let grew = true; grew;) {
      grew = false;
      for (const w of inside.links) {
        if (w === l || w.cls === "concealed door" || (w.lock && !seen.has(w.lock.key)) || seen.has(w.ends[0]) === seen.has(w.ends[1])) continue;
        w.ends.forEach((e) => seen.add(e));
        grew = true;
      }
    }
    if (!seen.has(l.lock.key)) say(3, `the key to ${l.id} is in ${l.lock.key}, beyond it`);
  }
}

// --- 5. The creek ---

const depthIn = (c, p) => { const x = Math.abs(p[0] - c[0]), y = Math.abs(p[1] - c[1]); return 250 - Math.max(x, x / 2 + (y * Math.sqrt(3)) / 2); };
const depth = (hexes, p) => Math.max(...hexes.map((h) => depthIn(h.centre, p)));

function water(sketch, hexes, groundAt, say) {
  const [main, brook] = sketch.creek, first = main.points[0];
  if (len(first, sketch.spring.at) > 0.1 || Math.abs(first[2] - sketch.spring.water) > 0.1) say(5, "the creek does not begin at its spring");
  if (Math.abs(depth(sketch.hexes, main.points.at(-1))) > 0.5) say(5, "the creek stops short of the region's edge");
  if (brook) {
    const end = brook.points.at(-1), near = main.points.reduce((a, b) => (len(a, end) < len(b, end) ? a : b));
    if (gapToLine(end, main.points) > 0.1 || Math.abs(near[2] - end[2]) > 0.3) say(5, "the brook does not meet the creek");
  }
  for (const c of sketch.creek) {
    const run = pieces(c.points);
    if (run.some(([a, b]) => b[2] > a[2] + 1e-9)) say(5, `${c.id} runs uphill`);
    if (run.some(([a, b]) => len(a, b) > 30)) say(5, `${c.id} has a gap`);
    if (c.points.some((p) => depth(sketch.hexes, p) < -0.5)) say(5, `${c.id} leaves the region early`);
    for (const [a, b] of run) {
      const l = len(a, b);
      if (l < 0.01) continue;
      const n = Math.ceil(l);
      for (let k = 0; k < n; k++) for (const side of [-1, 1]) for (const out of [0.5, 1.5, 3, 6, 14]) {
        const o = side * (c.width / 2 + out), t = k / n, p = [a[0] + (b[0] - a[0]) * t - ((b[1] - a[1]) / l) * o, a[1] + (b[1] - a[1]) * t + ((b[0] - a[0]) / l) * o];
        if (groundAt(p) < a[2] + (b[2] - a[2]) * t) say(5, `the ground beside ${c.id} is below its water at ${p.map(Math.round)}`);
      }
    }
  }
  const all = sketch.creek.flatMap((c) => pieces(c.points).map(([a, b], i) => ({ a, b, c, i })));
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const p = all[i], q = all[j];
    if (Math.abs(p.a[0] - q.a[0]) > 80 || Math.abs(p.a[1] - q.a[1]) > 80) continue;
    if (p.c === q.c && q.i === p.i + 1) {
      const dot = (p.b[0] - p.a[0]) * (q.b[0] - q.a[0]) + (p.b[1] - p.a[1]) * (q.b[1] - q.a[1]);
      if (dot < -0.7 * len(p.a, p.b) * len(q.a, q.b)) say(5, `${p.c.id} doubles back on itself`);
      continue;
    }
    // Only the end of the brook may touch the creek.
    if (p.c !== q.c && len(q.b, brook.points.at(-1)) < 8) continue;
    if (cross(p.a, p.b, q.a, q.b) || Math.min(gap(p.a, q.a, q.b), gap(p.b, q.a, q.b), gap(q.a, p.a, p.b), gap(q.b, p.a, p.b)) < 0.05) say(5, "the water crosses or touches itself");
  }
}

// --- 6. Roads and paths ---

function roads(sketch, tracks, byId, places, say) {
  const hub = Object.fromEntries(sketch.hexes.map((h) => [h.id, h.hub])), exits = Object.fromEntries(sketch.exits.map((e) => [e.id, e])), lines = new Map([...sketch.paths, ...tracks].map((p) => [p.id, p]));
  for (const e of sketch.exits) if (Math.abs(depth(sketch.hexes, e.at)) > 0.5 || !e.to) say(6, `${e.id} is not at the region's edge`);
  for (const e of sketch.exits) if (!sketch.paths.some((p) => p.ends.includes(e.id))) say(6, `nothing leads to ${e.id}`);
  for (const p of sketch.paths) if (p.ends.length !== 2 || p.ends[0] === p.ends[1]) say(6, `${p.id} does not have two ends`);
  for (const p of sketch.paths) p.ends.forEach((end, i) => {
    const at = hub[end] ?? exits[end]?.at;
    if (!at || len(at, i ? p.points.at(-1) : p.points[0]) > 0.1) say(6, `${p.id} does not reach ${end}`);
  });
  for (const t of tracks) {
    const on = lines.get(t.joins), b = byId[t.for], place = places.find((p) => p.id === t.for);
    if (!on || on === t || gapToLine(t.points.at(-1), on.points) > 0.1) say(6, `${t.id} does not join ${t.joins}`);
    if (b ? len(world(b, b.front.x, 0), t.points[0]) > 1.5 : !place || !inBox(place, t.points[0], 0.5)) say(6, `${t.id} does not start at ${t.for}`);
  }
  const runs = sketch.creek.flatMap((c) => pieces(c.points).map(([a, b]) => ({ a, b, half: c.width / 2 })));
  for (const p of lines.values()) {
    const [x0, x1] = [Math.min(...p.points.map((q) => q[0])) - 20, Math.max(...p.points.map((q) => q[0])) + 20], [y0, y1] = [Math.min(...p.points.map((q) => q[1])) - 20, Math.max(...p.points.map((q) => q[1])) + 20];
    const near = runs.filter(({ a }) => a[0] > x0 - 40 && a[0] < x1 + 40 && a[1] > y0 - 40 && a[1] < y1 + 40), wet = (q) => near.some((w) => gap(q, w.a, w.b) < w.half);
    for (const q of every(p.points, 0.5)) if (wet(q) && !p.bridges.some((b) => gap(q, b.from, b.to) < 0.3)) { say(6, `${p.id} is in the water at ${q.map(Math.round)}`); break; }
    for (const b of p.bridges) {
      const under = near.filter((w) => passes(b.from, b.to, w.a, w.b)), run = len(b.from, b.to), widest = Math.max(0, ...under.map((w) => w.half * 2));
      if (!under.length) { say(6, `a bridge of ${p.id} crosses nothing`); continue; }
      if (wet(b.from) || wet(b.to)) say(6, `a bridge of ${p.id} ends in the water`);
      if (run > widest * 2 + 14) say(6, `a bridge of ${p.id} is ${run.toFixed(0)} m long over ${widest} m of water`);
      const steep = Math.max(...under.map((w) => Math.abs((w.b[0] - w.a[0]) * (b.to[1] - b.from[1]) - (w.b[1] - w.a[1]) * (b.to[0] - b.from[0])) / (len(w.a, w.b) * run)));
      if (steep < 0.42) say(6, `a bridge of ${p.id} runs along the water`);
      if (gapToLine(b.from, p.points) > 0.1 || gapToLine(b.to, p.points) > 0.1) say(6, `a bridge of ${p.id} is not on it`);
    }
  }
}

// --- 7. Room to be there ---

function space({ sketch, buildings, yards, places, tunnels, tracks, insides, byId, say }) {
  for (const i of insides) {
    const b = byId[i.id];
    if (!b) continue;
    for (const floor of ["g", "u", "c"]) {
      const list = i.rooms.filter((r) => r.floor === floor), whole = floor === "c" ? b.cellar : { x: 0, y: 0, w: b.w, d: b.d }, wanted = floor === "g" || (floor === "u" ? b.upper : !!b.cellar);
      if (wanted !== list.length > 0) say(7, `${b.id} and its inside disagree about floor ${floor}`);
      if (!wanted || !list.length) continue;
      if (!rectIn(whole, { x: 0, y: 0, w: b.w, d: b.d }) || list.some((r) => !rectIn(r.rect, whole))) say(7, `a room sticks out of ${b.id}`);
      if (list.some((r, n) => list.slice(n + 1).some((s) => rectsClash(r.rect, s.rect)))) say(7, `rooms overlap in ${b.id}`);
      if (Math.abs(list.reduce((sum, r) => sum + r.rect.w * r.rect.d, 0) - whole.w * whole.d) > 0.1) say(7, `the rooms of ${b.id} do not fill floor ${floor}`);
      for (const r of list) if (r.furniture.some((f, n) => !rectIn(f, r.rect) || r.furniture.slice(n + 1).some((g) => rectsClash(f, g)))) say(7, `furniture does not fit in ${r.id}`);
    }
  }
  const boxes = [...buildings, ...yards, ...places], shapes = boxes.map((b) => boxCorners(b));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    if (len(boxes[i].at, boxes[j].at) < 45 && clash(shapes[i], shapes[j])) say(7, `${boxes[i].id} overlaps ${boxes[j].id}`);
  }
  for (const [name, line, half] of [...sketch.creek.map((c) => [c.id, c.points, c.width / 2]), ...[...sketch.paths, ...tracks].map((p) => [p.id, p.points, p.width / 2])]) {
    for (const p of every(line, 1)) for (const b of boxes) {
      if (Math.abs(p[0] - b.at[0]) > 30 || Math.abs(p[1] - b.at[1]) > 30) continue;
      // A track may run up to the door it was made for; a place has a track of its own.
      const own = name === `track:${b.id}` || (b.cls === "yard" && name === `track:${b.of}`);
      if ((own ? inBox(b, p, -0.2) : offBox(b, p) < half) && !(own && b.cls === "place")) { say(7, `${name} runs through ${b.id}`); break; }
    }
  }
  const under = [...buildings.filter((b) => b.cellar).map((b) => ({ id: b.id, own: b.id, shape: boxCorners(b, b.cellar), at: b.at })), ...tunnels.map((t) => ({ id: t.id, own: t.of, shape: strip(...t.points, t.width), at: t.points[0], tunnel: true }))];
  for (let i = 0; i < under.length; i++) for (let j = i + 1; j < under.length; j++) {
    const [p, q] = [under[i], under[j]];
    if (len(p.at, q.at) < 150 && clash(p.shape, q.shape)) say(7, `${p.id} and ${q.id} share the same earth`);
  }
  for (const t of tunnels) for (const c of sketch.creek) if (every(t.points, 1).some((p) => gapToLine(p, c.points) < c.width / 2 + 0.75)) say(7, `${t.id} runs under ${c.id}`);
}

// --- 4. Outdoors, on a one-metre grid ---

function outdoors({ sketch, hexes, buildings, yards, places, tunnels, tracks, insides, say }) {
  const X0 = -1280, Y0 = -1180, NX = 2560, NY = 2360, shut = new Uint8Array(NX * NY).fill(1), cell = ([x, y]) => (Math.floor(y) - Y0) * NX + Math.floor(x) - X0;
  for (const h of sketch.hexes) for (let j = Math.floor(h.centre[1] - 289); j <= h.centre[1] + 289; j++) {
    const y = Math.abs(j + 0.5 - h.centre[1]), half = Math.min(250, 500 - y * Math.sqrt(3));
    if (half > 0) shut.fill(0, cell([h.centre[0] - half, j]), cell([h.centre[0] + half, j]) + 1);
  }
  const around = (at, reach, test, value) => {
    for (let y = Math.floor(at[1] - reach); y <= at[1] + reach; y++) for (let x = Math.floor(at[0] - reach); x <= at[0] + reach; x++) if (test([x + 0.5, y + 0.5])) shut[cell([x, y])] = value;
  };
  for (const c of sketch.creek) for (const [a, b] of pieces(c.points)) around([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], len(a, b) / 2 + c.width / 2 + 1, (p) => gap(p, a, b) < c.width / 2, 1);
  for (const p of [...sketch.paths, ...tracks]) for (const b of p.bridges) around([(b.from[0] + b.to[0]) / 2, (b.from[1] + b.to[1]) / 2], len(b.from, b.to) / 2 + 2, (q) => gap(q, b.from, b.to) < b.width / 2 && depth(sketch.hexes, q) > 0, 0);
  for (const b of buildings) around(b.at, Math.hypot(b.w, b.d) / 2 + 1, (p) => inBox(b, p, 0.3), 1);
  for (const y of yards) {
    const g = y.gate, walls = { left: [[0, 0], [0, y.d]], right: [[y.w, 0], [y.w, y.d]], rear: [[0, y.d], [y.w, y.d]] };
    for (const [side, [a, b]] of Object.entries(walls)) for (const [x, v] of every([a, b], 0.3)) {
      const along = side === "rear" ? x : v;
      if (side !== g.side || Math.abs(along - g.slide) > g.width / 2) shut[cell(world(y, x, v))] = 1;
    }
  }
  for (const s of hexes.flatMap((h) => h.scatter)) around(s.at, s.r + 1, (p) => len(p, s.at) < s.r + 0.2, 1);
  for (const p of places) for (const s of p.holds) around(s.at, s.r + 1, (q) => len(q, s.at) < s.r + 0.2, 1);

  const first = cell(sketch.start.at), seen = new Uint8Array(NX * NY), queue = new Int32Array(NX * NY);
  if (shut[first]) { say(4, "the start is inside something"); return; }
  let head = 0, tail = 1;
  queue[0] = first;
  seen[first] = 1;
  while (head < tail) {
    const k = queue[head++];
    for (const n of [k + 1, k - 1, k + NX, k - NX]) if (!shut[n] && !seen[n]) { seen[n] = 1; queue[tail++] = n; }
  }
  const reach = (p, what) => { if (!seen[cell(p)]) say(4, `${what} cannot be walked to, at ${p.map((v) => v.toFixed(1))}`); };
  for (const i of insides) {
    const b = buildings.find((x) => x.id === i.id);
    if (b) for (const l of i.links) if (l.outside) reach(world(b, l.at[0], l.at[1] === 0 ? -1.4 : l.at[1] + 1.4), l.id);
  }
  for (const e of sketch.exits) {
    const line = sketch.paths.find((p) => p.ends.includes(e.id))?.points, l = line && every(line, 0.25).findLast((q) => depth(sketch.hexes, q) > 0.8);
    if (!l || len(l, e.at) > 3) say(4, `${e.id} has no way up to it`); else reach(l, e.id);
  }
  for (const y of yards) reach(world(y, y.w / 2, y.d / 2), y.id);
  for (const p of places) if (!every([world(p, 1, p.d / 2), world(p, p.w - 1, p.d / 2)], 1).some((q) => seen[cell(q)])) say(4, `${p.id} cannot be walked to`);
  for (const p of places) reach(world(p, p.w / 2, 0.5), p.id);
  for (const t of tunnels) reach(t.points[1], `${t.id}'s mouth`);
  for (const p of [...sketch.paths, ...tracks]) for (const q of every(p.points, 4)) if (depth(sketch.hexes, q) > 2 && !(p.for && len(q, p.points[0]) < 1.5) && !seen[cell(q)]) { say(4, `${p.id} is blocked at ${q.map(Math.round)}`); break; }
  for (const h of hexes) for (const x of h.hidden) if (![[2, 0], [-2, 0], [0, 2], [0, -2], [1.5, 1.5], [-1.5, -1.5], [3, 0], [0, 3], [-3, 0], [0, -3]].some(([i, j]) => seen[cell([x.at[0] + i, x.at[1] + j])])) say(4, `the ${x.kind} cannot be reached`);
}

// --- Not empty ---

export function amounts({ sketch, hexes, buildings, places, insides, tracks }) {
  const town = hexes.find((h) => h.kind === "town"), rooms = insides.flatMap((i) => i.rooms);
  return {
    "hexes the creek crosses": new Set(sketch.creek[0].points.map((p) => sketch.hexes.reduce((a, b) => (depthIn(a.centre, p) > depthIn(b.centre, p) ? a : b)).id)).size,
    "buildings in town": town?.buildings.length ?? 0,
    "places outside town": buildings.length + places.length - (town ? town.buildings.length + town.places.length : 0),
    cellars: buildings.filter((b) => b.cellar).length,
    "upper floors": buildings.filter((b) => b.upper).length,
    "hidden things": rooms.reduce((n, r) => n + r.hidden.length, 0) + hexes.reduce((n, h) => n + h.hidden.length, 0),
    "locked doors": insides.flatMap((i) => i.links).filter((l) => l.lock).length,
    bridges: [...sketch.paths, ...tracks].reduce((n, p) => n + p.bridges.length, 0),
  };
}
const LEAST = { "hexes the creek crosses": 3, "buildings in town": 15, "places outside town": 5, cellars: 5, "upper floors": 5, "hidden things": 5, "locked doors": 5, bridges: 1 };

function full(parts) {
  for (const [what, n] of Object.entries(amounts(parts))) if (n < LEAST[what]) say9(parts.say, what, n);
}
const say9 = (say, what, n) => say(9, `only ${n} ${what}`);

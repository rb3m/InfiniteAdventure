// The region sketch: which ground lies where, the whole creek, and every road and path.
// It is drawn before anything else, so that no place depends on the way you came.
import { Grid, clamp, cm, direction, distance, hash, length, lerp, noise, point, random, round, route, segments, segmentsCross, simplify, toSegment, walkAlong } from "./geometry.js";

export const ACROSS = 500;                       // a hex, flat side to flat side, in metres
const ROWS = ACROSS * 0.8660254037844386, CORNER = ACROSS * 0.5773502691896258;
const STEPS = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]];
const RADIUS = 2, WATER = 1, BANK = 2, PATH = 4;

export const hexName = (q, r) => `${q},${r}`;
export const centre = (q, r) => [ACROSS * (q + r / 2), ROWS * r];

/** How far a point is inside a hex's edge; negative when outside. */
export function insideHex([cx, cy], [x, y]) {
  const dx = Math.abs(x - cx), dy = Math.abs(y - cy);
  return ACROSS / 2 - Math.max(dx, dx * 0.5 + dy * 0.8660254037844386);
}

export function box([cx, cy], extra) {
  return [cx - ACROSS / 2 - extra, cy - CORNER - extra, cx + ACROSS / 2 + extra, cy + CORNER + extra];
}

/** A point on the shared edge of two neighbours: `shift` metres along it from the middle. */
function onEdge(a, step, shift) {
  const [cx, cy] = a.centre, [nx, ny] = centre(a.q + STEPS[step][0], a.r + STEPS[step][1]);
  const ux = (nx - cx) / ACROSS, uy = (ny - cy) / ACROSS;
  return [(cx + nx) / 2 - uy * shift, (cy + ny) / 2 + ux * shift];
}

/** The same edge has one name whichever side you stand on. */
const edgeName = (a, b) => [a, b].sort().join("|");

export function sketch(recipe, seed) {
  for (let salt = 0; salt < 200; salt++) {
    const made = attempt(recipe, seed, salt);
    if (made) return made;
  }
  throw new Error(`no region could be drawn for seed ${seed}`);
}

function attempt(recipe, seed, salt) {
  const rng = random(seed, "sketch", salt), hexes = [], byName = {};
  for (let r = -RADIUS; r <= RADIUS; r++) {
    for (let q = -RADIUS; q <= RADIUS; q++) {
      if (Math.abs(q + r) > RADIUS) continue;
      const hex = { id: hexName(q, r), q, r, centre: centre(q, r) };
      hexes.push(hex);
      byName[hex.id] = hex;
    }
  }
  const beside = (hex, step) => byName[hexName(hex.q + STEPS[step][0], hex.r + STEPS[step][1])];
  const neighbours = (hex) => STEPS.map((_, step) => ({ step, hex: beside(hex, step) })).filter((n) => n.hex);
  const rim = hexes.filter((h) => neighbours(h).length < 6);
  const outward = (hex) => STEPS.map((_, step) => step).filter((step) => !beside(hex, step));

  // --- Which way the water runs: every hex drains into one nearer the outlet ---
  const outlet = rng.pick(rim), level = { [outlet.id]: cm(rng.between(8, 14)) }, drains = {}, open = [[0, outlet]];
  while (open.length) {
    open.sort((a, b) => a[0] - b[0] || (a[1].id < b[1].id ? -1 : 1));
    const [, hex] = open.shift();
    for (const { hex: next } of neighbours(hex)) {
      if (level[next.id] !== undefined) continue;
      level[next.id] = cm(level[hex.id] + rng.between(2, 7));
      drains[next.id] = hex.id;
      open.push([level[next.id] + rng.between(0, 9), next]);
    }
  }
  const downstream = (id) => (id ? [id, ...downstream(drains[id])] : []);
  const longest = Math.max(...hexes.map((h) => downstream(h.id).length));
  const spring = rng.pick(hexes.filter((h) => downstream(h.id).length >= Math.max(4, longest - 1)));
  if (!spring) return null;
  const main = downstream(spring.id);

  // --- The town: where a road can come in on one bank and leave on the other ---
  const stepTo = (a, b) => STEPS.findIndex((_, step) => beside(byName[a], step)?.id === b);
  const outStep = rng.pick(outward(outlet));
  const banks = (id) => {
    const at = main.indexOf(id), inn = stepTo(id, main[at - 1]), out = at === main.length - 1 ? outStep : stepTo(id, main[at + 1]);
    const left = [], right = [];
    for (let s = (inn + 1) % 6; s !== out; s = (s + 1) % 6) left.push(s);
    for (let s = (out + 1) % 6; s !== inn; s = (s + 1) % 6) right.push(s);
    return [left, right].map((side) => side.filter((s) => beside(byName[id], s)));
  };
  const sites = main.slice(1).filter((id) => banks(id).every((side) => side.length) && neighbours(byName[id]).length === 6);
  if (!sites.length) return null;
  const town = byName[rng.pick(sites)];

  // --- The creek ---
  const joins = main.slice(1, -1).filter((id) => id !== town.id);
  const others = hexes.filter((h) => !main.includes(h.id) && joins.includes(downstream(h.id).find((id) => main.includes(id))));
  const second = others.length && rng() < 0.75 ? rng.pick(others) : null;
  const side = {}, sideOf = (a, b) => (side[edgeName(a, b)] ??= rng() < 0.5 ? -1 : 1);
  const heart = Object.fromEntries(hexes.map((h) => {
    const [ux, uy] = direction(rng), far = rng.between(10, 60);
    return [h.id, [h.centre[0] + ux * far, h.centre[1] + uy * far]];
  }));
  // An edge is measured from the hex whose name comes first, so both sides find the same point.
  const crossing = (a, b, shift) => {
    const [first, last] = [a, b].sort();
    return onEdge(byName[first], stepTo(first, last), shift);
  };
  const shiftOf = {}, waterShift = (a, b) => (shiftOf[edgeName(a, b)] ??= sideOf(a, b) * rng.between(15, 70));
  const course = (ids, end) => {
    const marks = [{ at: heart[ids[0]], water: level[ids[0]] + 1 }];
    ids.slice(1).forEach((id, i) => {
      marks.push({ at: crossing(ids[i], id, waterShift(ids[i], id)), water: (level[ids[i]] + level[id]) / 2 });
      marks.push({ at: heart[id], water: level[id] });
    });
    if (end) marks.push(end);
    return marks;
  };
  const outAt = onEdge(outlet, outStep, sideOf(outlet.id, `out${outStep}`) * rng.between(15, 70));
  const width = cm(rng.between(...recipe.region.creek.width));
  const bend = (marks, line, amount) => {
    const out = [];
    marks.slice(1).forEach((b, i) => {
      const a = marks[i], run = distance(a.at, b.at), n = Math.max(2, Math.round(run / 14)), [ux, uy] = [(b.at[0] - a.at[0]) / run, (b.at[1] - a.at[1]) / run];
      for (let k = 0; k < n; k++) {
        const t = k / n, off = (noise(hash(seed, "bend", salt, line), i * 7 + t * 3.5, 0.5) - 0.5) * 4 * t * (1 - t) * run * amount;
        out.push([...lerp(a.at, b.at, t).map((v, c) => v + (c ? ux : -uy) * off), a.water + (b.water - a.water) * t]);
      }
    });
    const end = marks[marks.length - 1];
    out.push([...end.at, end.water]);
    // Rounding averages neighbours, so heights that only fall go on only falling.
    let line3 = out;
    for (let k = 0; k < 2; k++) {
      const next = [line3[0]];
      for (let i = 1; i < line3.length; i++) for (const t of [0.25, 0.75]) next.push(line3[i].map((v, c) => line3[i - 1][c] + (v - line3[i - 1][c]) * t));
      next.push(line3[line3.length - 1]);
      line3 = next;
    }
    return line3;
  };
  const creek = [];
  for (let amount = 0.6; ; amount *= 0.7) {
    creek.length = 0;
    const first = bend(course(main, { at: outAt, water: level[outlet.id] - 1 }), "main", amount);
    creek.push({ id: "creek", width, points: first });
    if (second) {
      const ids = downstream(second.id), join = ids.findIndex((id) => main.includes(id)), marks = course(ids.slice(0, join + 1));
      const heartAt = heart[ids[join]], meet = first.reduce((best, p) => (distance(p, heartAt) < distance(best, heartAt) ? p : best));
      marks[marks.length - 1] = { at: [meet[0], meet[1]], water: meet[2] };
      for (let i = marks.length - 2; i >= 0; i--) marks[i].water = Math.max(marks[i].water, marks[i + 1].water + 0.2);
      creek.push({ id: "brook", width: cm(width * 0.6), points: bend(marks, "brook", amount) });
    }
    if (!tangled(creek)) break;
    if (amount < 0.02) return null;
  }
  for (const reach of creek) reach.points = reach.points.map((p) => p.map(cm));
  if (creek[1]) creek[1].points[creek[1].points.length - 1] = creek[0].points.reduce((best, p) => (distance(p, creek[1].points.at(-1)) < distance(best, creek[1].points.at(-1)) ? p : best));

  // --- What kind of ground ---
  const kinds = { [town.id]: "town" };
  for (const { hex } of rng.shuffle(neighbours(town)).slice(0, rng.whole(2, 3))) kinds[hex.id] = "farmland";
  let moor = rng.pick(rim.filter((h) => !kinds[h.id]));
  for (let n = rng.whole(2, 5); n > 0 && moor; n--) {
    kinds[moor.id] = "heath";
    moor = rng.pick(neighbours(moor).map((x) => x.hex).filter((h) => !kinds[h.id]));
  }
  for (const h of hexes) h.kind = kinds[h.id] ??= "forest";

  // --- Roads: through the town, over the creek, out of the region at both ends ---
  const links = new Map(), exits = [];
  const link = (a, b, cls) => links.has(edgeName(a, b)) || links.set(edgeName(a, b), { a, b, cls });
  const [left, right] = banks(town.id), used = new Set([town.id]), beyond = rng.shuffle(recipe.region.beyond);
  const leave = (hex, cls) => {
    const steps = outward(hex).filter((s) => !(hex === outlet && s === outStep) && !exits.some((e) => e.hex === hex.id));
    if (steps.length) exits.push({ hex: hex.id, step: rng.pick(steps), cls, to: beyond[exits.length % beyond.length] });
    return steps.length > 0;
  };
  for (const way of [left, right]) {
    let here = beside(town, rng.pick(way)), last = town;
    if (used.has(here.id)) return null;
    for (;;) {
      used.add(here.id);
      link(last.id, here.id, "road");
      if (outward(here).length && leave(here, "road")) break;
      const on = neighbours(here).map((n) => n.hex).filter((h) => !used.has(h.id) && neighbours(h).length <= neighbours(here).length);
      if (!on.length) return null;
      [last, here] = [here, rng.pick(on)];
    }
  }
  const joined = new Set([town.id]);
  const spread = () => {
    for (let grew = true; grew;) {
      grew = false;
      for (const { a, b } of links.values()) if (joined.has(a) !== joined.has(b)) { joined.add(a); joined.add(b); grew = true; }
    }
  };
  for (spread(); joined.size < hexes.length; spread()) {
    const gaps = hexes.filter((h) => joined.has(h.id)).flatMap((h) => neighbours(h).filter((n) => !joined.has(n.hex.id)).map((n) => [h.id, n.hex.id]));
    link(...rng.pick(gaps), "path");
  }
  for (let n = rng.whole(2, 5); n > 0; n--) {
    const h = rng.pick(hexes);
    link(h.id, rng.pick(neighbours(h)).hex.id, "path");
  }
  for (let n = rng.whole(1, 2); n > 0; n--) leave(rng.pick(rim), "path");

  // --- Drawing them ---
  const hubs = {}, grids = {}, water = creek.flatMap((c) => segments(c.points).map(([a, b]) => ({ a, b, half: c.width / 2 })));
  for (const h of hexes) {
    const grid = grids[h.id] = new Grid(box(h.centre, 18), 6);
    for (const c of creek) {
      grid.stroke(c.points, c.width / 2 + 16, BANK);
      grid.stroke(c.points, c.width / 2 + 4, WATER);
    }
    for (let i = 0; !hubs[h.id]; i++) {
      const [ux, uy] = direction(rng), far = rng.between(0, 60 + i * 2), p = [h.centre[0] + ux * far, h.centre[1] + uy * far];
      if (!(grid.at(...p) & BANK)) hubs[h.id] = point(p);
    }
  }
  const bumps = hash(seed, "ways", salt);
  const leg = (hex, from, attempt) => {
    const grid = grids[hex.id], goal = grid.index(...hubs[hex.id]), wet = 14 + attempt * 14;
    const found = route(grid, from, (k) => {
      const c = grid.cells[k], p = grid.place(k);
      if (insideHex(hex.centre, p) < -12) return 0;
      const rough = 1 + 1.6 * noise(bumps, p[0] / 70 + attempt * 31, p[1] / 70) + (insideHex(hex.centre, p) < 12 ? 6 : 0);
      return rough * (c & WATER ? wet : c & BANK ? 3 : c & PATH ? 0.55 : 1);
    }, (k) => k === goal);
    return found && [from, ...found.slice(1, -1), hubs[hex.id]];
  };
  const paths = [];
  const lay = (id, cls, ends, make) => {
    const wide = cls === "road" ? 5 : 2.5;
    for (let attempt = 0; attempt < 8; attempt++) {
      const raw = make(attempt);
      const drawn = raw && bridge(round(simplify(raw, 4), 2).map(point), wide, water);
      if (!drawn) continue;
      paths.push({ id, cls, width: wide, ends, points: drawn.points, bridges: drawn.bridges });
      return drawn.points;
    }
    return null;
  };
  // Paths near the water's crossing point take the other half of the edge.
  const pathShift = (a, b) => -sideOf(a, b) * rng.between(45, 90);
  for (const { a, b, cls } of links.values()) {
    const at = crossing(a, b, pathShift(a, b));
    const line = lay(`${cls}:${a}>${b}`, cls, [a, b], (n) => {
      const one = leg(byName[a], at, n), two = leg(byName[b], at, n);
      return one && two && [...one.reverse(), ...two.slice(1)];
    });
    if (!line) return null;
    for (const id of [a, b]) grids[id].stroke(line, 4, PATH);
  }
  for (const e of exits) {
    const hex = byName[e.hex], at = onEdge(hex, e.step, -sideOf(e.hex, `out${e.step}`) * rng.between(45, 90));
    e.id = `exit:${e.hex}:${e.step}`;
    const line = lay(e.id, e.cls, [e.hex, e.id], (n) => leg(hex, at, n)?.reverse());
    if (!line) return null;
    e.at = line[line.length - 1];
    grids[e.hex].stroke(line, 4, PATH);
  }

  // --- The one-of-a-kind buildings: which hex has each ---
  const only = {};
  for (const kind of ["farmland", "forest", "heath"]) {
    const here = hexes.filter((h) => h.kind === kind);
    if (here.length) recipe.kinds[kind].buildings.forEach((b, i) => { if (b.how_many === "one") (only[rng.pick(here).id] ??= []).push(i); });
  }
  const start = rng.pick(hexes.filter((h) => h.kind === "forest"));
  return { seed, spring: { at: point(heart[spring.id]), water: cm(level[spring.id] + 1) }, hexes: hexes.map(({ id, q, r, centre: c, kind }) => ({ id, q, r, centre: point(c), kind, hub: hubs[id], only: only[id] ?? [] })), creek, paths, exits, town: town.id, start: { hex: start.id, at: hubs[start.id] } };
}

/** Whether any two stretches of water cross. A brook may only touch where it joins. */
function tangled(creek) {
  const all = creek.flatMap((c, n) => segments(c.points).map(([a, b], i, list) => ({ a, b, n, i, last: n === 1 && i > list.length - 3 })));
  // A brook comes in at an angle: it never runs along the creek on its way to joining it.
  if (creek[1]) {
    const join = creek[1].points[creek[1].points.length - 1], apart = (creek[0].width + creek[1].width) / 2 + 2;
    for (const p of creek[1].points) {
      const far = distance(p, join), away = Math.min(...segments(creek[0].points).map(([a, b]) => toSegment(p, a, b).away));
      if (away < Math.min(apart, far * 0.4)) return true;
    }
  }
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const p = all[i], q = all[j];
      if (Math.abs(p.a[0] - q.a[0]) > 60 || Math.abs(p.a[1] - q.a[1]) > 60) continue;
      if (segmentsCross(p.a, p.b, q.a, q.b) && !q.last) return true;
      if (p.n === q.n && q.i - p.i > 12 && distance(p.a, q.a) < 16) return true;   // no hairpins
    }
  }
  return false;
}

/** How far a point is from the water's edge: negative in the water. */
export function toWater(p, water) {
  let best = Infinity;
  for (const { a, b, half } of water) best = Math.min(best, toSegment(p, a, b).away - half);
  return best;
}

/**
 * Puts a straight deck wherever a way meets the water. Returns the way and its bridges, or
 * null if it runs along the water, or ends in it.
 */
export function bridge(line, wide, water) {
  const [x0, x1] = [Math.min(...line.map((p) => p[0])) - 20, Math.max(...line.map((p) => p[0])) + 20];
  const [y0, y1] = [Math.min(...line.map((p) => p[1])) - 20, Math.max(...line.map((p) => p[1])) + 20];
  const near = water.filter(({ a, b }) => Math.max(a[0], b[0]) > x0 && Math.min(a[0], b[0]) < x1 && Math.max(a[1], b[1]) > y0 && Math.min(a[1], b[1]) < y1);
  if (!near.length) return { points: line, bridges: [] };
  const steps = walkAlong(line, 1).map((s) => s.at), margin = wide / 2 + 0.8, out = [], bridges = [];
  const wet = steps.map((p) => toWater(p, near) < margin);
  if (wet[0] || wet[wet.length - 1]) return null;
  for (let i = 0; i < steps.length; i++) {
    if (!wet[i]) { out.push(steps[i]); continue; }
    let j = i;
    while (wet[j]) j++;
    const a = steps[Math.max(0, i - 1)], b = steps[j], half = Math.max(...near.map((w) => w.half));
    // It must cross the water, and squarely enough: at 30 degrees or more.
    const over = near.filter((w) => segmentsCross(a, b, w.a, w.b)), run = distance(a, b);
    const square = over.some((w) => Math.abs((w.b[0] - w.a[0]) * (b[1] - a[1]) - (w.b[1] - w.a[1]) * (b[0] - a[0])) >= 0.5 * run * distance(w.a, w.b));
    if (!square || distance(a, b) > half * 4 + wide + 8) return null;
    bridges.push({ from: point(a), to: point(b), width: cm(wide + 0.6) });
    i = j - 1;
  }
  const kept = [];
  let from = 0;
  // Thin the points again, but never across a bridge, or the deck would no longer be under the way.
  const ends = bridges.flatMap((b) => [b.from, b.to]).map((p) => out.findIndex((q) => distance(point(q), p) < 0.001));
  for (const end of [...ends, out.length - 1]) {
    const part = simplify(out.slice(from, end + 1), 0.3);
    kept.push(...(kept.length ? part.slice(1) : part));
    from = end;
  }
  return { points: kept.map(point), bridges };
}

/** The height of the ground: a valley around the water, with hills growing away from it. */
export function groundAt(sk, p) {
  let sum = 0, weight = 0, near = Infinity, bank = -Infinity;
  for (const c of sk.creek) {
    for (let i = 0; i < c.points.length; i++) {
      const [x, y, water] = c.points[i];
      // Near the water the ground is a bank, and stands above that water whatever lies lower down.
      if (i && Math.abs(x - p[0]) < 60 && Math.abs(y - p[1]) < 60) {
        const from = c.points[i - 1], { t, away } = toSegment(p, from, c.points[i]);
        if (away < c.width / 2 + 16) bank = Math.max(bank, from[2] + (water - from[2]) * t + 0.3);
      }
      const d = length(x - p[0], y - p[1]), w = 1 / ((d * d + 9) * (d * d + 9));
      near = Math.min(near, d);
      sum += w * (water + 0.7 + 0.045 * Math.min(d, 260));
      weight += w;
    }
  }
  return cm(Math.max(bank, sum / weight + 9 * (noise(hash(sk.seed, "hills"), p[0] / 160, p[1] / 160) - 0.35) * clamp((near - 25) / 120, 0, 1)));
}

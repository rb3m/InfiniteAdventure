// One hex: its buildings, yards, tracks, tunnels, trees and rocks. It reads the sketch and its own
// seed, and never another hex, so hexes can be built in any order.
import { Grid, apart, cm, keepsOff, distance, hash, length, lerp, noise, outOf, point, random, round, route, segments, simplify, walkAlong } from "./geometry.js";
import { inside } from "./inside.js";
import { box, bridge, centre, insideHex, toWater } from "./sketch.js";

const WET = 1, WAY = 2, BUILT = 4, EDGE = 8, CLEARED = 16, UNDER = 32;
const SOLID = WET | WAY | BUILT | EDGE | CLEARED;
const SCATTER = 10, RING = [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]];

export function build(recipe, sk, id) {
  const hex = sk.hexes.find((h) => h.id === id), rng = random(sk.seed, "hex", id), spec = recipe.kinds[hex.kind], home = [...hex.centre];
  const out = { id, kind: hex.kind, ground: `ground:${id}`, buildings: [], yards: [], places: [], tracks: [], tunnels: [], links: [], scatter: [], hidden: [] };
  const grid = new Grid(box(home, 14), 2), water = sk.creek.flatMap((c) => segments(c.points).map(([a, b]) => ({ a, b, half: c.width / 2 })));
  const [x0, y0, x1, y1] = box(home, 40), nearWater = water.filter(({ a, b }) => Math.max(a[0], b[0]) > x0 && Math.min(a[0], b[0]) < x1 && Math.max(a[1], b[1]) > y0 && Math.min(a[1], b[1]) < y1);
  for (let k = 0; k < grid.cells.length; k++) if (insideHex(home, grid.place(k)) < 6) grid.cells[k] = EDGE;
  for (const w of nearWater) grid.stroke([w.a, w.b], w.half + 3.5, WET);
  const ways = sk.paths.filter((p) => p.points.some((q) => insideHex(home, q) > -30));
  for (const p of ways) grid.stroke(p.points, p.width / 2 + 1.5, WAY);
  // A path sends its own name; streets are where houses may stand in rows.
  const streets = ways.map((p) => ({ id: p.id, width: p.width, points: p.points }));

  /**
   * The grid finds likely spots quickly, but only to within a couple of metres. Nothing is
   * accepted until it has been measured against everything already there.
   */
  const boxes = () => [...out.buildings, ...out.yards, ...out.places];
  const fits = (b) => streets.every((s) => keepsOff(s.points, b, s.width / 2 + 0.3)) && nearWater.every((w) => keepsOff([w.a, w.b], b, w.half + 0.5)) && boxes().every((o) => apart(o, b, 1));
  const clearWay = (line, wide, but = []) => boxes().every((o) => but.includes(o) || keepsOff(line, o, wide / 2 + 0.3));

  const join = (link) => out.links.push({ lock: null, ...link });
  let count = 0;

  /** A track from a spot to the nearest path or street. Null if there is no decent way. */
  const track = (name, from, wide = 2) => {
    const coarse = new Grid(box(home, 0), 4), goals = new Set();
    for (const s of streets) for (const { at } of walkAlong(s.points, 3)) if (insideHex(home, at) > 8 && !(toWaterFast(at) < 4)) goals.add(coarse.index(...at));
    const cells = route(coarse, from, (k) => {
      const c = grid.at(...coarse.place(k));
      if (c === 255 || c & (EDGE | BUILT | CLEARED)) return 0;
      return (c & WET ? 14 : 1) * (1 + 1.2 * noise(hash(sk.seed, id, "tracks"), coarse.place(k)[0] / 40, coarse.place(k)[1] / 40));
    }, (k) => goals.has(k));
    if (!cells) return null;
    const end = cells[cells.length - 1], meet = nearestOn(streets, end), raw = [from, ...cells.slice(1, -1), meet.at];
    const line = bridge(round(simplify(raw, 2), 2).map(point), wide, nearWater);
    if (!line || line.points.some((p, i) => i && blocked(line.points[i - 1], p)) || !clearWay(line.points, wide)) return null;
    return { id: name, cls: "track", width: wide, points: line.points, bridges: line.bridges, joins: meet.id, for: "" };
  };
  const toWaterFast = (p) => (nearWater.length ? toWater(p, nearWater) : Infinity);
  const blocked = (a, b) => walkAlong([a, b], 1).some(({ at }) => grid.at(...at) & (BUILT | EDGE | CLEARED));
  const keep = (t) => {
    out.tracks.push(t);
    grid.stroke(t.points, t.width / 2 + 1.5, WAY);
    streets.push({ id: t.id, width: t.width, points: t.points });
  };

  // --- Buildings ---
  /** Whether some inside fits a building: a small hut cannot have every door, stair and tunnel. */
  const livable = (b) => {
    try { return !!inside(recipe, sk.seed, b); } catch { return false; }
  };
  const dig = ({ w, d }) => {
    const cw = Math.max(3, Math.round(w * rng.between(0.5, 0.9) * 2) / 2), cd = Math.max(3, Math.round(d * rng.between(0.6, 0.9) * 2) / 2);
    return { x: Math.round(rng.between(0, w - cw) * 2) / 2, y: Math.round(rng.between(0, d - cd) * 2) / 2, w: cw, d: cd };
  };
  const raise = (index, at, dir, w, d, yard, way) => {
    const s = spec.buildings[index], name = `building:${id}:${count++}`, ground = out.ground;
    const step = (v) => Math.round(v * 4) / 4;
    const b = { id: name, cls: "building", kind: s.kind, ground: hex.kind, recipe: index, at: point(at), dir, w, d, look: s.look, upper: rng() < s.upper_chance, cellar: null };
    b.front = { x: step(rng.between(1.5, w - 1.5)), y: 0, kind: rng.pick(recipe.doors.front), to: ground };
    b.back = yard || rng() < 0.2 ? { x: step(rng.between(1.5, w - 1.5)), y: d, kind: rng.pick(recipe.doors.back), to: yard ? `${name}/yard` : ground } : null;
    if (rng() < s.cellar_chance) b.cellar = dig(b);
    if (!livable(b)) b.cellar = null;
    if (!livable(b)) b.upper = false;
    grid.fill(b, 3, BUILT);
    out.buildings.push(b);
    if (yard) {
      const y = { id: `${name}/yard`, cls: "yard", kind: "walled yard", of: name, at: point(outOf(b, w / 2, d + yard / 2)), dir, w, d: yard, ways: [] };
      const gate = rng.pick(["rear", "left", "right"]), run = gate === "rear" ? w : yard, slide = rng.between(2, run - 2);
      y.gate = { side: gate, slide: cm(slide), width: 3.2 };
      out.yards.push(y);
      grid.fill(y, 3, BUILT);
      join({ id: `${name}/gate`, cls: "gate", kind: rng.pick(recipe.doors.gate), ends: [y.id, ground], at: point(gate === "rear" ? outOf(b, slide, d + yard) : outOf(b, gate === "left" ? 0 : w, d + slide)) });
    }
    b.way = way;
    return b;
  };
  const sizeOf = (s) => s.size.map((v) => Math.max(6, Math.round((v + rng.between(-1, 1)) * 2) / 2));
  const yardOf = (s) => (rng() < s.yard_chance ? cm(rng.between(5, 8)) : 0);

  /** In a row along the streets, facing them. */
  const frontage = (index, near) => {
    const s = spec.buildings[index], spots = [];
    for (const street of streets) for (const { at, dir } of walkAlong(street.points, 4)) {
      const far = distance(at, hex.hub);
      if (far < 190 && insideHex(home, at) > 20) spots.push({ at, dir, street, sort: (s.near_water ? toWaterFast(at) * 3 : far * (near ? 0.6 : 1)) + rng.between(0, near ? 40 : 90) });
    }
    spots.sort((a, b) => a.sort - b.sort);
    for (const { at, dir, street } of spots.slice(0, 160)) {
      const [w, d] = sizeOf(s), yard = yardOf(s), side = rng() < 0.5 ? 1 : -1, facing = [dir[0] * side, dir[1] * side], n = [-facing[1], facing[0]];
      for (const deep of yard ? [yard, 0] : [0]) {
        const gap = street.width / 2 + rng.between(2, 3.5), mid = gap + d / 2, spot = { at: [at[0] + n[0] * mid, at[1] + n[1] * mid], dir: facing, w, d };
        const whole = { at: [at[0] + n[0] * (gap + (d + deep) / 2), at[1] + n[1] * (gap + (d + deep) / 2)], dir: facing, w: w + 1, d: d + deep + 1 };
        if (grid.clear(whole, SOLID & ~WAY) && grid.clear({ ...spot, w: w + 0.6, d: d + 0.6 }, WAY) && (!deep || grid.clear({ at: outOf(spot, w / 2, d + deep / 2), dir: facing, w, d: deep }, WAY)) && fits({ ...whole, w, d: d + deep })) return raise(index, spot.at, facing, w, d, deep, street.id);
      }
    }
    return null;
  };

  /** On its own, at the end of a track. */
  const alone = (index) => {
    const s = spec.buildings[index];
    for (let tries = 0; tries < 40; tries++) {
      const [w, d] = sizeOf(s), yard = tries < 20 ? yardOf(s) : 0, dir = facings(rng), at = somewhere(rng, home, 200);
      if (s.near_water && tries < 25 && toWaterFast(at) > 25) continue;
      const spot = { at, dir, w, d }, whole = { at: outOf(spot, w / 2, (d + yard) / 2), dir, w: w + 2, d: d + yard + 2 };
      if (!grid.clear(whole, SOLID) || !fits(whole)) continue;
      const saved = grid.cells.slice(), before = [count, out.links.length];
      const b = raise(index, at, dir, w, d, yard, "");
      const step = outOf(b, b.front.x, -5), stoop = clearWay([outOf(b, b.front.x, -1.4), step], 2, [b]) && nearWater.every((w) => toWater(step, [w]) > 2);
      const t = !stoop || grid.at(...step) & SOLID ? null : track(`track:${b.id}`, step);
      if (t) {
        t.points.unshift(point(outOf(b, b.front.x, -0.6)));
        t.for = b.id;
        b.way = t.id;
        keep(t);
        return b;
      }
      grid.cells = saved;
      out.buildings.pop();
      if (yard) out.yards.pop();
      [count] = before;
      out.links.length = before[1];
    }
    return null;
  };

  /** An open place, such as a clearing or a market. */
  const clearing = (index, reach) => {
    const s = spec.open[index];
    for (let tries = 0; tries < 40; tries++) {
      const [w, d] = s.size.map((v) => cm(v * rng.between(0.85, 1.25))), dir = facings(rng), at = somewhere(rng, home, reach);
      if (s.near_water && tries < 30 && toWaterFast(at) > 22) continue;
      const place = { id: `place:${id}:${count}`, cls: "place", kind: s.kind, look: s.look, at: point(at), dir, w, d, holds: [], ways: [] };
      if (!grid.clear({ ...place, w: w + 3, d: d + 3 }, SOLID) || !fits(place)) continue;
      const saved = grid.cells.slice(), door = outOf(place, w / 2, -5.5);
      if (grid.at(...door) & SOLID || !clearWay([outOf(place, w / 2, 0), door], 2)) continue;
      grid.fill(place, 2.8, CLEARED);
      const t = track(`track:${place.id}`, door);
      if (!t) { grid.cells = saved; continue; }
      count++;
      t.for = place.id;
      t.points.unshift(point(outOf(place, w / 2, 1)));
      keep(t);
      s.holds.forEach((kind, i) => {
        const x = w * (0.2 + (0.6 * (i + rng.between(0.2, 0.8))) / s.holds.length), y = d * rng.between(0.35, 0.8);
        place.holds.push({ kind, at: point(outOf(place, x, y)), r: cm(rng.between(0.5, 1)) });
      });
      join({ id: `${place.id}/way`, cls: "track", kind: recipe.region.path.kind, ends: [place.id, out.ground], at: point(outOf(place, w / 2, 0)) });
      out.places.push(place);
      return place;
    }
    return null;
  };

  const kinds = (how) => spec.buildings.map((b, i) => (b.how_many === how ? i : -1)).filter((i) => i >= 0);
  if (hex.kind === "town") {
    rng.shuffle(spec.open.map((_, i) => i)).forEach((i) => clearing(i, 130));
    rng.shuffle(kinds("one")).forEach((i) => frontage(i, true));
    kinds("few").forEach((i) => { for (let n = rng.whole(2, 5); n > 0; n--) frontage(i, false); });
    kinds("many").forEach((i) => { for (let n = rng.whole(8, 20); n > 0; n--) frontage(i, false); });
  } else {
    hex.only.forEach((i) => alone(i));
    const busy = { farmland: [2, 4], forest: [0, 2], heath: [0, 1], mountain: [0, 1] }[hex.kind], weighted = [...kinds("few"), ...kinds("many"), ...kinds("many")];
    for (let n = weighted.length ? rng.whole(...busy) : 0; n > 0; n--) alone(rng.pick(weighted));
    for (const i of rng.shuffle(spec.open.map((_, k) => k)).slice(0, rng.whole(1, 3))) clearing(i, 200);
  }

  // A town always has cellars: the likeliest houses get one until there are enough.
  if (hex.kind === "town") {
    const dry = out.buildings.filter((b) => !b.cellar).sort((a, b) => spec.buildings[b.recipe].cellar_chance - spec.buildings[a.recipe].cellar_chance || (a.id < b.id ? -1 : 1));
    for (let short = 6 - (out.buildings.length - dry.length); short > 0 && dry.length;) {
      const b = dry.shift();
      b.cellar = dig(b);
      if (livable(b)) short--; else b.cellar = null;
    }
  }

  // --- Tunnels, from a cellar to somewhere out of sight ---
  for (const b of rng.shuffle(out.buildings.filter((x) => x.cellar))) {
    if (rng() > 0.35) continue;
    const c = b.cellar, walls = rng.shuffle([[c.x + c.w / 2, c.y, 0, -1], [c.x + c.w / 2, c.y + c.d, 0, 1], [c.x, c.y + c.d / 2, -1, 0], [c.x + c.w, c.y + c.d / 2, 1, 0]]);
    for (const [x, y, i, j] of walls) {
      const edge = i ? (i < 0 ? x : b.w - x) : j < 0 ? y : b.d - y, run = edge + rng.between(14, 45), from = outOf(b, x, y), to = outOf(b, x + i * run, y + j * run), clear = outOf(b, x + i * (edge + 3.2), y + j * (edge + 3.2));
      const under = walkAlong([clear, to], 1).some(({ at }) => grid.at(...at) & (BUILT | WET | EDGE | UNDER)), mouth = { at: to, dir: b.dir, w: 6, d: 6 };
      // Its own building stands on top of the first stretch, but nothing else may, or another tunnel.
      const crossing = out.tunnels.some((t) => distance(t.points[0], from) < 70 && meets(t.points, [from, to]));
      const others = out.buildings.some((o) => o !== b && walkAlong([from, to], 1).some(({ at }) => insideBox(o, at, 1.5)));
      if (under || crossing || others || !grid.clear(mouth, SOLID | UNDER)) continue;
      const name = `${b.id}/tunnel`;
      c.exit = { x: snap(x), y: snap(y), upright: i !== 0, to: name };
      if (!livable(b)) { delete c.exit; continue; }
      const start = outOf(b, c.exit.x, c.exit.y), end = outOf(b, c.exit.x + i * run, c.exit.y + j * run);
      out.tunnels.push({ id: name, cls: "tunnel", kind: recipe.tunnel.kind, look: recipe.tunnel.look, of: b.id, width: 1.5, points: [point(start), point(end)], ways: [] });
      join({ id: `${name}/mouth`, cls: "hatch", kind: rng.pick(recipe.tunnel.mouth), concealed: true, ends: [name, out.ground], at: point(end) });
      grid.stroke([start, end], 2.5, UNDER);
      grid.fill({ ...mouth, at: end }, 0, CLEARED);
      break;
    }
  }

  // --- Trees, thickets and rocks: one to a square of ground at most, so there is always a way between ---
  const [gx0, gy0, gx1, gy1] = box(home, 0), rough = hash(sk.seed, "growth");
  for (let gy = Math.floor(gy0 / SCATTER); gy <= gy1 / SCATTER; gy++) {
    for (let gx = Math.floor(gx0 / SCATTER); gx <= gx1 / SCATTER; gx++) {
      const mid = [(gx + 0.5) * SCATTER, (gy + 0.5) * SCATTER];
      if (insideHex(home, mid) < 0 || sk.hexes.some((h) => h.id < id && Math.abs(insideHex(h.centre, mid)) < 1e-6)) continue;
      const roll = random(sk.seed, "scatter", gx, gy), lush = 0.55 + 0.9 * noise(rough, gx / 9, gy / 9), what = roll();
      const { trees, thickets, rocks } = spec, kind = what < trees * 0.75 * lush ? "tree" : what < (trees * 0.75 + thickets * 0.16) * lush ? "thicket" : what < (trees * 0.75 + thickets * 0.16) * lush + rocks * 0.07 ? "rock" : null;
      if (!kind) continue;
      const r = kind === "tree" ? roll.between(0.3, 0.7) : kind === "thicket" ? roll.between(1.8, 3.3) : roll.between(0.8, 2.6), play = SCATTER / 2 - 1.5 - r;
      const at = [mid[0] + roll.between(-play, play), mid[1] + roll.between(-play, play)], reach = r + 1.2;
      const taken = [0, 0.5, 1].some((part) => RING.some(([i, j]) => grid.at(at[0] + i * reach * part, at[1] + j * reach * part) & (WET | WAY | BUILT | CLEARED)));
      if (!taken) out.scatter.push({ kind, at: point(at), r: cm(r) });
    }
  }
  const loose = recipe.hidden.filter((h) => h.where === "outdoors"), stones = out.scatter.filter((s) => {
    if (s.kind === "thicket") return false;
    const way = nearestOn(streets, s.at);      // near a path, with no water between
    return way.away < 40 && insideHex(home, s.at) > 10 && !walkAlong([s.at, way.at], 1).some(({ at }) => grid.at(...at) & (WET | BUILT | EDGE));
  });
  if (loose.length && stones.length && rng() < 0.5) {
    const s = rng.pick(stones);
    out.hidden.push({ kind: rng.pick(loose).kind, how: `at the foot of a ${s.kind}`, at: s.at, hard: rng.whole(1, 3) });
  }
  // Each way is listed by both of the places it joins.
  out.ways = [];
  const owners = Object.fromEntries([...out.yards, ...out.places, ...out.tunnels].map((o) => [o.id, o]));
  for (const l of out.links) for (const end of l.ends) (owners[end] ?? out).ways.push(l.id);
  for (const b of out.buildings) {
    out.ways.push(`${b.id}/front`);
    if (b.back) (owners[b.back.to] ?? out).ways.push(`${b.id}/back`);
    if (b.cellar?.exit) owners[b.cellar.exit.to].ways.push(`${b.id}/secret`);
  }
  return out;
}

const snap = (v) => Math.round(v * 4) / 4;
const facings = (rng) => {
  for (;;) {
    const x = rng.between(-1, 1), y = rng.between(-1, 1), r = length(x, y);
    if (r > 0.1 && r < 1) return [x / r, y / r];
  }
};
const somewhere = (rng, [cx, cy], reach) => {
  for (;;) {
    const x = rng.between(-reach, reach), y = rng.between(-reach, reach);
    if (length(x, y) < reach) return [cx + x, cy + y];
  }
};
const insideBox = (b, p, extra) => {
  const dx = p[0] - b.at[0], dy = p[1] - b.at[1], [ux, uy] = b.dir;
  return Math.abs(dx * ux + dy * uy) < b.w / 2 + extra && Math.abs(dy * ux - dx * uy) < b.d / 2 + extra;
};
const meets = (a, b) => walkAlong(a, 1).some(({ at }) => walkAlong(b, 1).some((s) => distance(s.at, at) < 2.5));
function nearestOn(streets, p) {
  let best = { away: Infinity };
  for (const s of streets) for (const [a, b] of segments(s.points)) {
    const dx = b[0] - a[0], dy = b[1] - a[1], run = dx * dx + dy * dy, t = run ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / run)) : 0, at = lerp(a, b, t), away = distance(at, p);
    if (away < best.away) best = { away, at, id: s.id };
  }
  return best;
}

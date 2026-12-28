// The inside of one building: floors, rooms, doors, stairs, furniture, locks and hidden things.
// It depends only on the building's own record, so it can be asked for at any time.
import { cm, random } from "./geometry.js";

const LEAST = 2.5, CELL = 0.25;              // the narrowest room; the grid furniture is tried on
const right = (r) => r.x + r.w, top = (r) => r.y + r.d;
export const overlap = (a, b, gap = 0) => a.x < right(b) + gap && right(a) > b.x - gap && a.y < top(b) + gap && top(a) > b.y - gap;
export const within = (a, b, gap = 0) => a.x >= b.x + gap - 1e-9 && right(a) <= right(b) - gap + 1e-9 && a.y >= b.y + gap - 1e-9 && top(a) <= top(b) - gap + 1e-9;

/** Cuts a floor into rooms. `clearOf` are places on the outer walls a new wall must not meet. */
function rooms(rng, floor, wanted, clearOf) {
  const out = [floor];
  for (let tries = 0; out.length < wanted && tries < 30; tries++) {
    const at = out.reduce((best, r, i) => (r.w * r.d > out[best].w * out[best].d ? i : best), 0), r = out[at];
    const upright = r.w >= r.d ? rng() < 0.85 : rng() < 0.15, run = upright ? r.w : r.d;
    if (run < LEAST * 2) { if ((upright ? r.d : r.w) < LEAST * 2) break; continue; }
    const cut = Math.round(rng.between(LEAST, run - LEAST) * 2) / 2;
    if (cut < LEAST || run - cut < LEAST) continue;
    // A new wall must not meet an outside door.
    if (clearOf.some((d) => (upright && !d.upright && (d.y === r.y || d.y === top(r)) && Math.abs(d.x - r.x - cut) < 1) || (!upright && d.upright && (d.x === r.x || d.x === right(r)) && Math.abs(d.y - r.y - cut) < 1))) continue;
    out.splice(at, 1, ...(upright
      ? [{ ...r, w: cut }, { ...r, x: r.x + cut, w: r.w - cut }]
      : [{ ...r, d: cut }, { ...r, y: r.y + cut, d: r.d - cut }]));
  }
  return out;
}

/** The wall two rooms share, if a door fits in it. */
export function sharedWall(a, b) {
  const upright = right(a) === b.x || right(b) === a.x, level = top(a) === b.y || top(b) === a.y;
  if (upright) {
    const low = Math.max(a.y, b.y), high = Math.min(top(a), top(b));
    if (high - low >= 1.5) return { x: right(a) === b.x ? b.x : a.x, low, high, upright: true };
  }
  if (level) {
    const low = Math.max(a.x, b.x), high = Math.min(right(a), right(b));
    if (high - low >= 1.5) return { y: top(a) === b.y ? b.y : a.y, low, high, upright: false };
  }
  return null;
}

/** The floor a door needs clear on both sides. */
export const swing = (d) => (d.upright ? { x: d.x - 1, y: d.y - 0.5, w: 2, d: 1 } : { x: d.x - 0.5, y: d.y - 1, w: 1, d: 2 });

/** Doors joining every room on a floor: enough for one way round, and sometimes one more. */
function doors(rng, list, taken) {
  const walls = [];
  list.forEach((a, i) => list.slice(i + 1).forEach((b, k) => {
    const wall = sharedWall(a, b);
    if (wall) walls.push({ a: i, b: i + 1 + k, wall });
  }));
  const group = list.map((_, i) => i), out = [];
  for (const { a, b, wall } of rng.shuffle(walls)) {
    if (group[a] === group[b] && rng() > 0.2) continue;
    const spots = [];
    for (let t = wall.low + 0.75; t <= wall.high - 0.75; t += 0.25) {
      const d = wall.upright ? { x: wall.x, y: t, upright: true } : { x: t, y: wall.y, upright: false };
      if (![...taken, ...out.map(swing)].some((s) => overlap(swing(d), s))) spots.push(d);
    }
    if (!spots.length) continue;
    out.push({ ...rng.pick(spots), a, b });
    const [from, to] = [group[b], group[a]];
    group.forEach((g, i) => { if (g === from) group[i] = to; });
  }
  return group.every((g) => g === group[0]) ? out : null;
}

/** Somewhere a flight of stairs fits in a room on each of two floors. */
function stair(rng, below, above, taken) {
  const spots = [];
  below.forEach((a, i) => above.forEach((b, j) => {
    for (const [w, d] of [[1, 2.5], [2.5, 1]]) {
      const x0 = Math.max(a.x, b.x), x1 = Math.min(right(a), right(b)) - w, y0 = Math.max(a.y, b.y), y1 = Math.min(top(a), top(b)) - d;
      // Against a wall on one floor at least, so that it does not stand in the middle of both.
      for (let y = y0; y <= y1; y += 0.5) {
        for (let x = x0; x <= x1; x += 0.5) {
          const s = { x, y, w, d };
          const walled = [a, b].some((r) => x === r.x || y === r.y || x + w === right(r) || y + d === top(r));
          if (!walled || taken.some((t) => overlap(s, t))) continue;
          // You step on at one end and off at the other, so each floor needs room at its own end.
          for (const end of [0, 1]) {
            const [on, off] = [foot(s, end), foot(s, 1 - end)];
            if (within(on, a) && within(off, b) && ![on, off].some((f) => taken.some((t) => overlap(f, t)))) spots.push({ ...s, a: i, b: j, end });
          }
        }
      }
    }
  }));
  return spots.length ? rng.pick(spots) : null;
}

/** Whether somebody half a metre wide can get from every target to every other. */
export function passable(room, solids, targets, touch = [], arm = 0.1) {
  const nx = Math.round(room.w / CELL), ny = Math.round(room.d / CELL), shut = new Uint8Array(nx * ny);
  for (const s of solids) {
    const i1 = Math.min(nx, Math.ceil((right(s) - room.x) / CELL)), j1 = Math.min(ny, Math.ceil((top(s) - room.y) / CELL));
    for (let j = Math.max(0, Math.floor((s.y - room.y) / CELL)); j < j1; j++) for (let i = Math.max(0, Math.floor((s.x - room.x) / CELL)); i < i1; i++) shut[j * nx + i] = 1;
  }
  const free = (i, j) => i >= 0 && j >= 0 && i < nx - 1 && j < ny - 1 && !shut[j * nx + i] && !shut[j * nx + i + 1] && !shut[(j + 1) * nx + i] && !shut[(j + 1) * nx + i + 1];
  const seen = new Uint8Array(nx * ny), queue = [];
  const stand = (t) => {
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (free(i, j) && within({ x: room.x + i * CELL, y: room.y + j * CELL, w: 0.5, d: 0.5 }, t)) return j * nx + i;
    return -1;
  };
  const marks = targets.map(stand);
  if (marks.includes(-1)) return false;
  if (!marks.length) return true;
  queue.push(marks[0]);
  seen[marks[0]] = 1;
  while (queue.length) {
    const k = queue.pop(), i = k % nx, j = (k - i) / nx;
    for (const [a, b] of [[i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) if (free(a, b) && !seen[b * nx + a]) { seen[b * nx + a] = 1; queue.push(b * nx + a); }
  }
  const at = (test) => {
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (seen[j * nx + i] && test({ x: room.x + i * CELL, y: room.y + j * CELL, w: 0.5, d: 0.5 })) return true;
    return false;
  };
  return targets.every((t) => at((me) => within(me, t))) && touch.every((t) => at((me) => overlap(me, t, arm)));
}

/** The floor kept free at one of a stair's short ends. */
export const foot = (s, end) => (s.w > s.d ? { x: end ? right(s) : s.x - 0.75, y: s.y, w: 0.75, d: 1 } : { x: s.x, y: end ? top(s) : s.y - 0.75, w: 1, d: 0.75 });

/** Where you stand to go through a door (both sides of it), or to take a stair. */
export const step = (d) => ({ x: d.x - 0.5, y: d.y - 0.5, w: 1, d: 1 });
export const ends = (s) => (s.w > s.d ? [{ x: s.x - 0.5, y: s.y, w: 0.5, d: 1 }, { x: right(s), y: s.y, w: 0.5, d: 1 }] : [{ x: s.x, y: s.y - 0.5, w: 1, d: 0.5 }, { x: s.x, y: top(s), w: 1, d: 0.5 }]);

export function furnish(rng, room, names, taken, targets) {
  const solids = [];
  for (const name of names) {
    for (let tries = 0; tries < 12; tries++) {
      const long = rng.whole(2, 6) * 0.25 + 0.25, deep = rng.whole(2, 3) * 0.25, side = rng.whole(0, 3), flat = side % 2 === 0;
      const w = flat ? long : deep, d = flat ? deep : long;
      if (room.w - w < 0.5 || room.d - d < 0.5) continue;
      const slide = (run) => Math.round(rng.between(0, run) * 4) / 4;
      const piece = { kind: name, x: side === 1 ? right(room) - w : flat ? room.x + slide(room.w - w) : room.x, y: side === 2 ? top(room) - d : flat ? room.y : room.y + slide(room.d - d), w, d };
      if ([...taken, ...solids].some((t) => overlap(piece, t)) || !passable(room, [...taken.filter((t) => t.solid), ...solids, piece], targets, [...solids, piece])) continue;
      solids.push(piece);
      break;
    }
  }
  return solids;
}

export function inside(recipe, seed, building) {
  for (let salt = 0; salt < 60; salt++) {
    const made = attempt(recipe, seed, building, salt);
    if (made) return made;
  }
  throw new Error(`no inside fits ${building.id}`);
}

function attempt(recipe, seed, b, salt) {
  const rng = random(seed, b.id, "inside", salt), spec = recipe.kinds[b.ground].buildings[b.recipe], ease = Math.max(0, 1 - salt / 40);
  const outer = [b.front, ...(b.back ? [b.back] : [])].map((d) => ({ ...d, upright: false }));
  const floor = { x: 0, y: 0, w: b.w, d: b.d }, name = (list, n) => rng.shuffle(list).slice(0, n);
  const plan = [{ code: "g", name: "ground floor", list: rooms(rng, floor, Math.max(1, Math.round(spec.rooms.length * ease)), outer), kinds: [spec.rooms[0], ...name(spec.rooms.slice(1), 9)] }];
  // The recipe's first room is the one the front door opens into: a taproom, not a scullery.
  const hall = plan[0].list.findIndex((r) => r.y === 0 && b.front.x > r.x && b.front.x < right(r));
  plan[0].list.unshift(...plan[0].list.splice(hall, 1));
  if (b.upper) plan.push({ code: "u", name: "upper floor", list: rooms(rng, floor, Math.max(1, Math.round(rng.whole(1, spec.upper.length) * ease)), []), kinds: name(spec.upper, 9) });
  if (b.cellar) plan.push({ code: "c", name: "cellar", list: rooms(rng, b.cellar, ease > 0.5 ? rng.whole(1, 2) : 1, b.cellar.exit ? [b.cellar.exit] : []), kinds: name(recipe.cellar_rooms.map((c) => c.kind), 9) });
  const [ground] = plan, swings = outer.map(swing), stairs = [], flights = {};
  for (const [code, kinds] of [["u", recipe.stairs], ["c", recipe.cellar_stairs]]) {
    const other = plan.find((f) => f.code === code);
    if (!other) continue;
    // The clear floor before a stair counts as taken too, so two flights never block each other.
    const taken = [...swings, ...(code === "c" && b.cellar.exit ? [swing(b.cellar.exit)] : []), ...stairs.flatMap((s) => [s, foot(s, 0), foot(s, 1)])];
    const s = stair(rng, ground.list, other.list, taken);
    if (!s) return null;
    stairs.push({ ...s, code, kind: rng.pick(kinds) });
    flights[code] = s;
  }
  const out = { id: b.id, rooms: [], links: [] }, reach = {}, roomId = (code, i) => `${b.id}/${code}${i}`;
  for (const f of plan) {
    const here = stairs.filter((s) => f.code === "g" || s.code === f.code);
    f.taken = here.map(({ x, y, w, d }) => ({ x, y, w, d, solid: true }));
    f.doors = f.list.length > 1 ? doors(rng, f.list, [...f.taken, ...(f.code === "g" ? swings : f.code === "c" && b.cellar.exit ? [swing(b.cellar.exit)] : [])]) : [];
    if (!f.doors) return null;
    f.doors.forEach((d) => out.links.push({ id: "", cls: "door", kind: rng.pick(recipe.doors.inside), ends: [roomId(f.code, d.a), roomId(f.code, d.b)], at: [d.x, d.y], upright: d.upright, floor: f.code, lock: null }));
  }
  for (const s of stairs) out.links.push({ id: "", cls: "stair", kind: s.kind, ends: [roomId("g", s.a), roomId(s.code, s.b)], rect: { x: s.x, y: s.y, w: s.w, d: s.d }, stand: { [roomId("g", s.a)]: ends(s)[s.end], [roomId(s.code, s.b)]: ends(s)[1 - s.end] }, lock: null });
  const holds = (r, d) => d.x > r.x && d.x < right(r) && (d.y === r.y || d.y === top(r));
  out.links.push({ id: "front", cls: "door", kind: b.front.kind, ends: [roomId("g", ground.list.findIndex((r) => holds(r, b.front))), b.front.to], at: [b.front.x, b.front.y], upright: false, floor: "g", outside: true, lock: null });
  if (b.back) out.links.push({ id: "back", cls: "door", kind: b.back.kind, ends: [roomId("g", ground.list.findIndex((r) => holds(r, b.back))), b.back.to], at: [b.back.x, b.back.y], upright: false, floor: "g", outside: true, lock: null });
  if (b.cellar?.exit) {
    const e = b.cellar.exit, list = plan.find((f) => f.code === "c").list;
    const at = list.findIndex((r) => (e.upright ? (e.x === r.x || e.x === right(r)) && e.y > r.y && e.y < top(r) : holds(r, e)));
    out.links.push({ id: "secret", cls: "concealed door", kind: recipe.tunnel.kind, ends: [roomId("c", at), e.to], at: [e.x, e.y], upright: e.upright, floor: "c", lock: null });
  }
  out.links.forEach((l, i) => { l.id = `${b.id}/${l.id || `way${i}`}`; });

  for (const f of plan) {
    f.list.forEach((r, i) => {
      const id = roomId(f.code, i), kind = f.kinds[i % f.kinds.length], mine = out.links.filter((l) => l.ends.includes(id));
      const clear = mine.filter((l) => l.at).map((l) => swing({ x: l.at[0], y: l.at[1], upright: l.upright }));
      const flightsHere = mine.filter((l) => l.rect).map((l) => l.rect), choose = mine.filter((l) => l.rect).map((l) => l.stand[id]);
      const list = f.code === "c" ? recipe.cellar_rooms.find((c) => c.kind === kind).furniture : recipe.furniture[kind] ?? [];
      const targets = [...mine.filter((l) => l.at).map((l) => step({ x: l.at[0], y: l.at[1], upright: l.upright })), ...choose].map((t) => clip(t, r));
      if (!passable(r, flightsHere, targets)) { out.bad = true; return; }
      const furniture = furnish(rng, r, list, [...flightsHere.map((s) => ({ ...s, solid: true })), ...clear, ...choose], targets);
      reach[id] = (p) => passable(r, [...flightsHere, ...furniture], targets, [{ x: p[0], y: p[1], w: 0, d: 0 }], 0.4);
      out.rooms.push({ id, cls: "room", kind, floor: f.code, rect: { x: r.x, y: r.y, w: r.w, d: r.d }, furniture, ways: mine.map((l) => l.id), hidden: [] });
    });
  }
  if (out.bad) return null;
  lock(rng, out, b, reach, recipe.doors.no_lock);
  const places = { cellar: out.rooms.filter((r) => r.floor === "c"), room: out.rooms.filter((r) => r.floor !== "c") };
  for (const h of recipe.hidden.filter((x) => x.where !== "outdoors")) {
    if (rng() > 0.07 || !places[h.where]?.length) continue;
    const room = rng.pick(places[h.where]);
    const [at, how] = spot(rng, room, out, reach, "in or under the", "under the floor");
    room.hidden.push({ kind: h.kind, how, at, hard: rng.whole(1, 3) });
  }
  return out;
}

export const clip = (a, r) => {
  const x = Math.max(a.x, r.x), y = Math.max(a.y, r.y);
  return { x, y, w: Math.min(right(a), right(r)) - x, d: Math.min(top(a), top(r)) - y };
};

/** Somewhere in a room to keep a thing: at a piece of furniture, or else beside one of its doors. */
function spot(rng, room, out, reach, by, otherwise) {
  for (const f of rng.shuffle(room.furniture)) {
    // Along the middle of the piece, wherever an arm can get to.
    const long = f.w > f.d, n = Math.round((long ? f.w : f.d) / CELL) - 1;
    for (const k of rng.shuffle(Array.from({ length: n }, (_, i) => (i + 1) * CELL))) {
      const at = long ? [f.x + k, f.y + f.d / 2] : [f.x + f.w / 2, f.y + k];
      if (reach[room.id](at)) return [at, `${by} ${f.kind}`];
    }
  }
  const l = out.links.find((x) => room.ways.includes(x.id)), s = clip(l.at ? step({ x: l.at[0], y: l.at[1] }) : l.stand[room.id], room.rect);
  return [[s.x + s.w / 2, s.y + s.d / 2], otherwise];
}

/** Locks some doors, and puts each key where you can get without passing any lock at all. */
export function lock(rng, out, b, reach, never) {
  const shut = out.links.filter((l) => l.cls === "door" && !never.includes(l.kind) && rng() < (l.outside ? 0.15 : 0.2));
  if (!shut.length) return;
  const open = new Set([b.front.to]);
  for (let grew = true; grew;) {
    grew = false;
    for (const l of out.links) {
      if (shut.includes(l) || l.cls === "concealed door" || open.has(l.ends[0]) === open.has(l.ends[1])) continue;
      l.ends.forEach((e) => open.add(e));
      grew = true;
    }
  }
  const rooms = out.rooms.filter((r) => open.has(r.id));
  for (const l of shut) {
    if (!rooms.length || (l.outside && rng() < 0.5)) { l.lock = { key: b.front.to, how: "hidden near the front door", at: [b.front.x, -0.5] }; continue; }
    const room = rng.pick(rooms), [at, how] = spot(rng, room, out, reach, "by the", "on a nail");
    l.lock = { key: room.id, how, at };
  }
}

export const roundRect = (r) => ({ x: cm(r.x), y: cm(r.y), w: cm(r.w), d: cm(r.d) });

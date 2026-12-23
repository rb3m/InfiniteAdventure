// Plane geometry and seeded numbers. Only + - * / and square roots, which every browser
// computes alike; sines and powers may differ in the last digit and would split worlds apart.

export function hash(...values) {
  let h = 0x811c9dc5;
  for (const value of values) {
    const text = String(value);
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    h = Math.imul(h ^ 0x2c, 0x01000193);
  }
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

export function random(...seed) {
  let state = hash(...seed);
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.between = (low, high) => low + (high - low) * next();
  next.whole = (low, high) => low + Math.floor(next() * (high - low + 1));
  next.pick = (list) => list[Math.floor(next() * list.length)];
  next.shuffle = (list) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  return next;
}

const smooth = (t) => t * t * (3 - 2 * t);
export const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
export const cm = (v) => Math.round(v * 100) / 100;
export const point = ([x, y]) => [cm(x), cm(y)];

function lattice(seed, x, y) {
  let h = Math.imul(x, 0x1f123bb5) ^ Math.imul(y, 0x5f356495) ^ seed;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Smooth noise in [0, 1). */
export function noise(seed, x, y) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = smooth(x - ix), fy = smooth(y - iy);
  const low = lattice(seed, ix, iy) * (1 - fx) + lattice(seed, ix + 1, iy) * fx;
  const high = lattice(seed, ix, iy + 1) * (1 - fx) + lattice(seed, ix + 1, iy + 1) * fx;
  return low * (1 - fy) + high * fy;
}

export const length = (x, y) => Math.sqrt(x * x + y * y);
export const distance = (a, b) => length(a[0] - b[0], a[1] - b[1]);
export const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

/** A random direction, without trigonometry. */
export function direction(rng) {
  for (;;) {
    const x = rng.between(-1, 1), y = rng.between(-1, 1), r = length(x, y);
    if (r > 0.1 && r < 1) return [x / r, y / r];
  }
}

export function toSegment(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], run = dx * dx + dy * dy;
  const t = run ? clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / run, 0, 1) : 0;
  return { t, away: length(p[0] - a[0] - dx * t, p[1] - a[1] - dy * t) };
}

export function segmentsCross(a, b, c, d) {
  const side = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}

export const segments = (line) => line.slice(1).map((b, i) => [line[i], b]);

/** Points along a line, no more than `step` apart, each with its direction. */
export function walkAlong(line, step) {
  const out = [];
  for (const [a, b] of segments(line)) {
    const run = distance(a, b), n = Math.max(1, Math.ceil(run / step));
    if (run === 0) continue;
    const dir = [(b[0] - a[0]) / run, (b[1] - a[1]) / run];
    for (let i = 0; i < n; i++) out.push({ at: lerp(a, b, i / n), dir });
  }
  if (out.length) out.push({ at: line[line.length - 1], dir: out[out.length - 1].dir });
  return out;
}

/** Rounds corners, keeping both ends. */
export function round(line, times = 1) {
  for (let k = 0; k < times; k++) {
    const out = [line[0]];
    for (const [a, b] of segments(line)) out.push(lerp(a, b, 0.25), lerp(a, b, 0.75));
    out.push(line[line.length - 1]);
    line = out;
  }
  return line;
}

/** Drops points that hardly change the line. */
export function simplify(line, slack) {
  if (line.length < 3) return line;
  const a = line[0], b = line[line.length - 1];
  let worst = 0, at = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const { away } = toSegment(line[i], a, b);
    if (away > worst) [worst, at] = [away, i];
  }
  if (worst <= slack) return [a, b];
  return [...simplify(line.slice(0, at + 1), slack).slice(0, -1), ...simplify(line.slice(at), slack)];
}

/** An oriented box: centre, unit direction along its width, width, depth. */
export function corners({ at, dir, w, d }) {
  const [x, y] = at, [ux, uy] = dir, [vx, vy] = [-uy, ux];
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + (ux * w * i + vx * d * j) / 2, y + (uy * w * i + vy * d * j) / 2]);
}

/** From a box's own coordinates (x along the front, y inwards from it) to the world's. */
export function outOf(box, x, y) {
  const [ux, uy] = box.dir, [vx, vy] = [-uy, ux], i = x - box.w / 2, j = y - box.d / 2;
  return [box.at[0] + ux * i + vx * j, box.at[1] + uy * i + vy * j];
}

/** How far a point is outside an oriented box; 0 within it. */
export function toBox(b, p) {
  const dx = p[0] - b.at[0], dy = p[1] - b.at[1], [ux, uy] = b.dir;
  return length(Math.max(0, Math.abs(dx * ux + dy * uy) - b.w / 2), Math.max(0, Math.abs(dy * ux - dx * uy) - b.d / 2));
}

/** Whether a line keeps at least `room` metres from a box. Measured every half metre, so allow a little. */
export function keepsOff(line, b, room) {
  const reach = length(b.w, b.d) / 2 + room;
  return segments(line).every(([p, q]) => toSegment(b.at, p, q).away > reach || walkAlong([p, q], 0.5).every(({ at }) => toBox(b, at) >= room));
}

/** Whether two oriented boxes keep at least `room` metres apart (separating axes). */
export function apart(a, b, room) {
  const [P, Q] = [corners(a), corners(b)];
  return [a.dir, [-a.dir[1], a.dir[0]], b.dir, [-b.dir[1], b.dir[0]]].some(([x, y]) => {
    const p = P.map((c) => c[0] * x + c[1] * y), q = Q.map((c) => c[0] * x + c[1] * y);
    return Math.max(...p) + room <= Math.min(...q) || Math.max(...q) + room <= Math.min(...p);
  });
}

/** A square grid over a box of ground, holding small numbers. */
export class Grid {
  constructor([x0, y0, x1, y1], step) {
    Object.assign(this, { x0, y0, step, nx: Math.ceil((x1 - x0) / step) + 1, ny: Math.ceil((y1 - y0) / step) + 1 });
    this.cells = new Uint8Array(this.nx * this.ny);
  }
  index(x, y) {
    const i = Math.round((x - this.x0) / this.step), j = Math.round((y - this.y0) / this.step);
    return i < 0 || j < 0 || i >= this.nx || j >= this.ny ? -1 : j * this.nx + i;
  }
  at(x, y) {
    const k = this.index(x, y);
    return k < 0 ? 255 : this.cells[k];
  }
  place(k) { return [this.x0 + (k % this.nx) * this.step, this.y0 + Math.floor(k / this.nx) * this.step]; }

  /** Sets a flag on every cell within `reach` of a line. */
  stroke(line, reach, flag) {
    for (const [a, b] of segments(line)) {
      const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - reach - this.x0) / this.step));
      const i1 = Math.min(this.nx - 1, Math.ceil((Math.max(a[0], b[0]) + reach - this.x0) / this.step));
      const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - reach - this.y0) / this.step));
      const j1 = Math.min(this.ny - 1, Math.ceil((Math.max(a[1], b[1]) + reach - this.y0) / this.step));
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          if (toSegment([this.x0 + i * this.step, this.y0 + j * this.step], a, b).away <= reach) this.cells[j * this.nx + i] |= flag;
        }
      }
    }
  }

  /** Sets a flag on every cell of an oriented box, grown by `extra`. */
  fill(box, extra, flag) {
    const reach = length(box.w / 2 + extra, box.d / 2 + extra), [ux, uy] = box.dir;
    for (let y = box.at[1] - reach; y <= box.at[1] + reach; y += this.step) {
      for (let x = box.at[0] - reach; x <= box.at[0] + reach; x += this.step) {
        const k = this.index(x, y);
        if (k < 0) continue;
        const [px, py] = this.place(k), dx = px - box.at[0], dy = py - box.at[1];
        if (Math.abs(dx * ux + dy * uy) <= box.w / 2 + extra && Math.abs(dy * ux - dx * uy) <= box.d / 2 + extra) this.cells[k] |= flag;
      }
    }
  }

  /** Whether an oriented box is clear of every flag in `flags`. */
  clear(box, flags) {
    const nx = Math.ceil(box.w / 1.5), ny = Math.ceil(box.d / 1.5);
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const [x, y] = outOf(box, (box.w * i) / nx, (box.d * j) / ny);
        if (this.at(x, y) & flags) return false;
      }
    }
    return true;
  }
}

/**
 * The cheapest way over a grid of ground. `cost(k)` is the price of a cell, or 0 if it is shut.
 * `done(k)` says whether a cell is journey's end. Returns points, or null.
 */
export function route(grid, from, cost, done) {
  const { nx, ny } = grid, start = grid.index(...from), best = new Float64Array(nx * ny).fill(Infinity), back = new Int32Array(nx * ny).fill(-1);
  const heap = [[0, start]];
  const push = (item) => {
    let i = heap.push(item) - 1;
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (heap[up][0] <= heap[i][0]) break;
      [heap[up], heap[i]] = [heap[i], heap[up]];
      i = up;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        let low = i;
        for (const c of [2 * i + 1, 2 * i + 2]) if (c < heap.length && heap[c][0] < heap[low][0]) low = c;
        if (low === i) break;
        [heap[low], heap[i]] = [heap[i], heap[low]];
        i = low;
      }
    }
    return top;
  };
  best[start] = 0;
  while (heap.length) {
    const [spent, k] = pop();
    if (spent > best[k]) continue;
    if (done(k)) {
      const out = [];
      for (let c = k; c >= 0; c = back[c]) out.push(grid.place(c));
      return out.reverse();
    }
    const i = k % nx, j = (k - i) / nx;
    for (let dj = -1; dj <= 1; dj++) {
      for (let di = -1; di <= 1; di++) {
        if ((!di && !dj) || i + di < 0 || j + dj < 0 || i + di >= nx || j + dj >= ny) continue;
        const n = (j + dj) * nx + i + di, price = cost(n);
        if (!price) continue;
        const total = spent + price * (di && dj ? 1.4142135623730951 : 1);
        if (total < best[n]) {
          best[n] = total;
          back[n] = k;
          push([total, n]);
        }
      }
    }
  }
  return null;
}

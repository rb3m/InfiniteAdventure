// The way somebody walks from one door to another: along the roads and tracks that are really there.
import { far } from "./ground.mjs";
import { lerp } from "../../walkable-tests/world/src/geometry.js";

const APART = 8, JOIN = 14, STEP = 2;

export class Routes {
  /** `ways` are the roads and tracks of one town, or all those of the first region. */
  constructor(ground, ways = ground.ways) { Object.assign(this, { ground, ways, known: new Map() }); }

  /** Whether one can walk straight from a to b. */
  isOpen(a, b) { const n = Math.ceil(far(a, b) / STEP); for (let i = 1; i < n; i++) if (!this.ground.isClear(lerp(a, b, i / n))) return false; return true; }

  /** Every road and track as points a few metres apart, joined where they meet. Made on first use. */
  get web() {
    if (this.made) return this.made;
    const nodes = [], links = [], join = (i, j) => { const d = far(nodes[i], nodes[j]); links[i].push([j, d]); links[j].push([i, d]); };
    for (const w of this.ways) w.points.forEach((p, i) => {
      const n = i ? Math.max(1, Math.ceil(far(w.points[i - 1], p) / APART)) : 1;
      for (let k = 1; k <= n; k++) { nodes.push(i ? lerp(w.points[i - 1], p, k / n) : [...p]); links.push([]); if (i) join(nodes.length - 1, nodes.length - 2); }
    });
    const cells = new Map(), key = (x, y) => `${Math.floor(x / JOIN)},${Math.floor(y / JOIN)}`;
    nodes.forEach(([x, y], i) => { const k = key(x, y); cells.get(k)?.push(i) ?? cells.set(k, [i]); });
    nodes.forEach((p, i) => { for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) for (const j of cells.get(key(p[0] + dx * JOIN, p[1] + dy * JOIN)) ?? []) if (j > i + 1 && far(p, nodes[j]) < JOIN && this.isOpen(p, nodes[j])) join(i, j); });
    return (this.made = { nodes, links });
  }

  /** The nearest points of the web to a spot, those in plain reach first. */
  near(p) {
    const { nodes } = this.web, list = nodes.map((q, i) => [i, far(p, q)]).sort((a, b) => a[1] - b[1]).slice(0, 12), open = list.filter(([i]) => this.isOpen(p, nodes[i]));
    return (open.length ? open : list).slice(0, 4);
  }

  /** { points, long } from a to b, by the shortest way along the web, or straight if there is none. */
  between(a, b) {
    const id = `${a}>${b}`;
    if (!this.known.has(id)) this.known.set(id, this.find(a, b));
    return this.known.get(id);
  }

  find(a, b) {
    const measured = (points) => ({ points, long: points.slice(1).reduce((n, p, i) => n + far(points[i], p), 0) });
    if ((far(a, b) < JOIN && !this.ground.isWalled(a, b)) || (far(a, b) < 60 && this.isOpen(a, b))) return measured([a, b]);
    const { nodes, links } = this.web, best = new Map(), from = new Map(), ends = new Map(this.near(b)), open = this.near(a).map(([i, d]) => [d, i]), done = new Set();
    for (const [d, i] of open) best.set(i, d);
    let last = null, total = Infinity;
    while (open.length) {
      let k = 0;
      for (let i = 1; i < open.length; i++) if (open[i][0] < open[k][0]) k = i;
      const [d, i] = open.splice(k, 1)[0];
      if (d >= total) break;
      if (done.has(i)) continue;
      done.add(i);
      if (ends.has(i) && d + ends.get(i) < total) { total = d + ends.get(i); last = i; }
      for (const [j, step] of links[i]) if (d + step < (best.get(j) ?? Infinity)) { best.set(j, d + step); from.set(j, i); open.push([d + step, j]); }
    }
    if (last === null) return measured([a, b]);
    const points = [b];
    for (let i = last; i !== undefined; i = from.get(i)) points.unshift(nodes[i]);
    return measured([a, ...points]);
  }

  /** Where somebody is after walking so many metres of a route. */
  along({ points }, metres) {
    let left = metres;
    for (let i = 1; i < points.length; i++) { const d = far(points[i - 1], points[i]); if (left < d) return this.ground.settle(lerp(points[i - 1], points[i], left / d)); left -= d; }
    return points.at(-1);
  }
}

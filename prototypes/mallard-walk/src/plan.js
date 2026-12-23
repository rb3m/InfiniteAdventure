// Plan-view geometry shared by every setting. Metres; x is east, z is south, y is up.

export const BODY_RADIUS = 0.3;
export const MAX_SLOPE = 1.4;

// turn: quarter turns that make a thing on that side face inward.
export const SIDES = {
  N: { dx: 0, dz: -1, turn: 0 },
  S: { dx: 0, dz: 1, turn: 2 },
  E: { dx: 1, dz: 0, turn: 3 },
  W: { dx: -1, dz: 0, turn: 1 },
};
export const OPPOSITE = { N: "S", S: "N", E: "W", W: "E" };

export const box = (x0, z0, x1, z1) => ({ x0, z0, x1, z1 });
export const centreX = (r) => (r.x0 + r.x1) / 2;
export const centreZ = (r) => (r.z0 + r.z1) / 2;
export const inside = (r, x, z, pad = 0) => x > r.x0 - pad && x < r.x1 + pad && z > r.z0 - pad && z < r.z1 + pad;
export const overlaps = (a, b, pad = 0) =>
  a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.z0 < b.z1 + pad && a.z1 > b.z0 - pad;
export const distanceTo = (r, x, z) => {
  const dx = Math.max(r.x0 - x, 0, x - r.x1), dz = Math.max(r.z0 - z, 0, z - r.z1);
  return Math.sqrt(dx * dx + dz * dz);
};
export const runsEastWest = (r) => r.x1 - r.x0 >= r.z1 - r.z0;

/** What is left of a wall from `start` to `end` once the holes are cut out. */
export function solidRuns(start, end, holes) {
  const runs = [];
  let at = start;
  for (const [from, to] of [...holes].sort((a, b) => a[0] - b[0]).concat([[end, end]])) {
    if (from - at > 0.05) runs.push([at, from]);
    at = Math.max(at, to);
  }
  return runs;
}

// The board on the wall of a house where journeys begin: where it hangs, and what is written on it.

/** Its width and height, and how high up its middle is, in metres. */
export const BOARD = { w: 1.5, h: 1.05, y: 1.52 };
const TALL = /hearth|forge|oven|loom|dresser|shelving|press|bedstead|settle|ladder|cupboard|wardrobe|rack|hanging/, { PI } = Math;

/**
 * Where on the walls it goes: clear of doors, stairs and tall furniture, and facing whoever comes in from outside.
 * { x, z, ry, wall, upright, t }, in the building's own axes, or null if there is no wall for it.
 */
export function boardSpot(r) {
  const { rect } = r, front = r.ways.find((w) => w.link?.endsWith("/front") && w.at)?.at ?? [rect.x + rect.w / 2, rect.y];
  const walls = [[false, 0, rect.y], [false, PI, rect.y + rect.d], [true, PI / 2, rect.x], [true, -PI / 2, rect.x + rect.w]], spots = [];
  for (const [upright, ry, wall] of walls) {
    const from = upright ? rect.y : rect.x, long = upright ? rect.d : rect.w, half = BOARD.w / 2 + 0.15;
    // How far something reaches out from this wall, and along it.
    const isAt = (f, room, deep) => { const [a, b, lo, hi] = upright ? [f.x, f.x + f.w, f.y, f.y + f.d] : [f.y, f.y + f.d, f.x, f.x + f.w]; return (t) => a < wall + deep && b > wall - deep && t > lo - room && t < hi + room; };
    const stairs = r.ways.filter((w) => w.rect).map((w) => isAt(w.rect, half, 0.6)), tall = r.furniture.filter((f) => TALL.test(f.kind)).map((f) => isAt(f, half, 0.6)), low = r.furniture.map((f) => isAt(f, 0.3, 1));
    for (let t = from + half; t <= from + long - half + 1e-6; t += 0.2) {
      if (r.ways.some((w) => w.at && Math.abs((upright ? w.at[0] : w.at[1]) - wall) < 0.4 && Math.abs((upright ? w.at[1] : w.at[0]) - t) < half + 0.7)) continue;
      if ([...stairs, ...tall].some((is) => is(t))) continue;
      const x = upright ? wall : t, z = upright ? t : wall, dx = front[0] - x, dz = front[1] - z, gap = Math.hypot(dx, dz) || 1;
      // It should be read from the door, and stood in front of.
      spots.push({ x, z, ry, wall, upright, t, worth: (dx * Math.sin(ry) + dz * Math.cos(ry)) / gap - (low.some((is) => is(t)) ? 0.5 : 0) - gap * 0.02 });
    }
  }
  return spots.sort((a, b) => b.worth - a.worth)[0] ?? null;
}

/** Breaks a text into lines no wider than there is room for. */
function broken(pen, words, wide) {
  const out = [""];
  for (const word of words.split(" ")) { const next = out.at(-1) ? `${out.at(-1)} ${word}` : word; if (out.at(-1) && pen.measureText(next).width > wide) out.push(word); else out[out.length - 1] = next; }
  return out;
}

/** What is written on it, as a picture. */
export function written({ title, lines }) {
  const W = 1024, H = Math.round((W * BOARD.h) / BOARD.w), canvas = Object.assign(document.createElement("canvas"), { width: W, height: H }), pen = canvas.getContext("2d"), wide = W - 110;
  pen.fillStyle = "#ead9b4"; pen.fillRect(0, 0, W, H); pen.strokeStyle = "#7a4a2a"; pen.lineWidth = 10; pen.strokeRect(22, 22, W - 44, H - 44);
  pen.fillStyle = "#7a2f1e"; pen.textAlign = "center"; pen.textBaseline = "top"; let big = 104; do pen.font = `bold ${big}px Georgia, serif`; while (pen.measureText(title).width > wide && (big -= 6) > 40);
  pen.fillText(title, W / 2, 52); pen.fillRect(90, 66 + big, W - 180, 5);
  // As large as they all fit.
  const top = 92 + big, room = H - top - 48; let size = 58, all;
  do { pen.font = `${size}px Georgia, serif`; all = lines.map((l) => broken(pen, l, wide)); } while (all.flat().length * size * 1.18 + (all.length - 1) * size * 0.4 > room && (size -= 3) > 18);
  pen.fillStyle = "#2f2418"; let y = top; for (const one of all) { for (const l of one) { pen.fillText(l, W / 2, y); y += size * 1.18; } y += size * 0.4; }
  return canvas;
}

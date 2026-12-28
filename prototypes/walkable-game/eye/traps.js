// What lies on the floor under the ground and is better not trodden on. Each is drawn as what it is, for whoever looks where they
// are going; one that has been jammed has a wedge in it, and one that has gone off shows it.
import { tint } from "./houses.js";

const { PI } = Math, IRON = tint("#ffffff", 1.4), OAK = tint("#8a6a4a", 1.1), ROPE = tint("#b79b6a", 1.2), DARK = tint("#000000");

/** A line across the short way of a wire's piece of floor, between two pegs. `sag` lets it lie on the ground once it is cut. */
function across(b, w, d, put) { const isX = w > d, long = Math.max(w, d); for (const s of [-1, 1]) put(isX ? { x: s * (long / 2 - 0.05) } : { z: s * (long / 2 - 0.05) }, s); return { long, turn: isX ? { rz: PI / 2 } : { rx: PI / 2 } }; }
function wire(b, w, d, isOver, surface, shade, thick) {
  const { long, turn } = across(b, w, d, (at) => b.tube("timber", 0.035, 0.045, 0.3, { ...at, y: 0.15, sides: 6, tint: OAK }));
  if (isOver) b.tube(surface, thick, thick, long * 0.45, { ...turn, y: 0.02, sides: 5, tint: shade }); else b.tube(surface, thick, thick, long - 0.1, { ...turn, y: 0.22, sides: 5, tint: shade });
}
const FORMS = {
  plate(b, w, d, isOver) { b.box("soot", w, 0.012, d, { y: 0.006 }).box("ashlar", w * 0.92, 0.05, d * 0.92, { y: isOver ? 0.012 : 0.045, tint: tint("#b3aa98", 1.15) }); if (isOver) for (const [x, z, r] of [[0.15, -0.1, 0.26], [-0.25, 0.2, 0.18], [0.3, 0.3, 0.13]]) b.ball("rock", r, { x, y: r * 0.6, z, detail: 1 }); },
  holes(b, w, d, isOver) { b.box("ashlar", w, 0.03, d, { y: 0.015, tint: tint("#a89c86", 1.1) }); for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const x = -w * 0.36 + i * w * 0.18, z = s * d * 0.3; b.tube("soot", 0.035, 0.035, 0.012, { x, y: 0.035, z, sides: 8, tint: DARK }); if (isOver) b.tube("timber", 0.008, 0.008, 0.26, { x: x + 0.05, y: 0.15, z, rz: 0.35 * s, sides: 4, tint: OAK }); } },
  pit(b, w, d, isOver) {
    b.box("soot", w, 0.012, d, { y: 0.008, tint: DARK }); const n = 5;
    for (let i = 0; i < n; i++) { const x = -w / 2 + ((i + 0.5) * w) / n; if (isOver && i > 0 && i < n - 1) continue; b.box("timber", w / n - 0.05, 0.035, d * (i % 2 ? 0.96 : 1.04), { x, y: 0.035, ry: (i - 2) * 0.02, tint: tint(["#6d543c", "#7b6046", "#5f4a36"][i % 3], 1.05) }); }
  },
  wire(b, w, d, isOver) { wire(b, w, d, isOver, "iron", IRON, 0.007); if (isOver) for (const [x, z, r] of [[0, 0.2, 0.24], [0.1, -0.35, 0.18], [-0.1, 0.5, 0.15]]) b.ball("rock", r, { x, y: r * 0.6, z, detail: 1 }); },
  cans(b, w, d, isOver) { wire(b, w, d, isOver, "cloth", ROPE, 0.012); const isX = w > d; for (let i = -2; i <= 2; i++) b.tube("iron", 0.045, 0.045, 0.11, { [isX ? "x" : "z"]: i * 0.25, [isX ? "z" : "x"]: isOver ? 0.12 * (i % 2) : 0, y: isOver ? 0.05 : 0.14, rz: isOver ? PI / 2 : 0, sides: 8, tint: IRON }); },
  beam(b, w, d, isOver) { const isX = w > d; for (const s of [-1, 1]) b.box("metal", 0.12, 0.34, 0.12, { [isX ? "x" : "z"]: s * (Math.max(w, d) / 2 - 0.06), y: 0.17, tint: tint("#5a6166") }); if (!isOver) b.tube("glow", 0.006, 0.006, Math.max(w, d) - 0.2, { ...(isX ? { rz: PI / 2 } : { rx: PI / 2 }), y: 0.24, sides: 5, tint: tint("#ff4a3a", 1.6) }); },
  loop(b, w, d, isOver) { const n = 16, r = w * 0.38; for (let i = 0; i < n; i++) { const a = (i / n) * 2 * PI; b.box("cloth", 0.17, 0.03, 0.035, { x: Math.cos(a) * r * (isOver ? 0.4 : 1), y: 0.02, z: Math.sin(a) * r * (isOver ? 0.4 : 1), ry: -a + PI / 2, tint: ROPE }); } if (!isOver) b.tube("cloth", 0.014, 0.014, 2.6, { x: r, y: 1.3, z: 0, sides: 5, tint: ROPE }); },
  vent(b, w, d, isOver) { b.tube("copper", 0.11, 0.13, 0.42, { y: 0.21, sides: 12 }).tube("iron", 0.17, 0.17, 0.05, { y: 0.4, sides: 12, tint: IRON }).tube("copper", 0.07, 0.07, w * 0.9, { y: 0.09, rz: PI / 2, sides: 10 }); b.ball(isOver ? "iron" : "copper", 0.09, { x: isOver ? 0.28 : 0, y: isOver ? 0.06 : 0.48, z: isOver ? 0.2 : 0, detail: 1, tint: IRON }); },
  glyph(b, w, d, isOver) { const n = 28, r = w * 0.45, shade = isOver ? tint("#8a8a86") : tint("#8fe0ff", 1.5), on = isOver ? "ashlar" : "glow"; for (let i = 0; i < n; i++) { const a = (i / n) * 2 * PI; b.box(on, 0.15, 0.008, 0.03, { x: Math.cos(a) * r, y: 0.008, z: Math.sin(a) * r, ry: -a + PI / 2, tint: shade }); if (i % 4 === 0) b.box(on, r * 1.1, 0.008, 0.022, { x: Math.cos(a) * r * 0.4, y: 0.009, z: Math.sin(a) * r * 0.4, ry: -a + 0.6, tint: shade }); } },
};
/** Adds one to a room's batch. */
export function trap(b, t) {
  const { x, y, w, d } = t.rect; b.at(x + w / 2, 0, y + d / 2); FORMS[t.form](b, w, d, t.state === "sprung" || (t.state === "jammed" && t.form === "glyph"));
  // A wedge and a rag, so that one can tell from across the room.
  if (t.state === "jammed") b.box("timber", 0.3, 0.09, 0.1, { y: 0.07, ry: 0.5, tint: OAK }).box("cloth", 0.16, 0.012, 0.2, { x: 0.1, y: 0.125, ry: 0.3, tint: tint("#c23a32", 1.3) });
}
/** Whether somebody standing there is on it. */
export const isOn = (t, x, z) => x > t.rect.x + 0.02 && x < t.rect.x + t.rect.w - 0.02 && z > t.rect.y + 0.02 && z < t.rect.y + t.rect.d - 0.02;
export const isLive = (t) => t.state === "set" || t.state === "seen";

// Furniture and things lying about, chosen by the words that name them. Each is built to fit the space the
// world gives it: w along x, d along z, standing on the floor.
import * as THREE from "three";
import { boulder } from "./stones.js";
import { tint } from "./houses.js";

const { PI } = Math, OAK = tint("#a07c56", 1.2), PALE = tint("#d9b988", 1.25), IRON = tint("#ffffff", 1.5), LINEN = tint("#efe4c8", 1.5), STRAW = tint("#ffe6a0", 1.4);
const legs = (b, w, d, h, m = "timber", t = 0.07) => { for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(m, t, h, t, { x: x * (w / 2 - t), y: h / 2, z: z * (d / 2 - t), tint: OAK }); };
const top = (b, w, d, h, wood = OAK) => { b.box("timber", w, 0.06, d, { y: h, tint: wood, scale: 1 }); legs(b, w, d, h); };
/** With its lid up, the dark inside shows and the lid leans back against the wall. */
const chest = (b, w, d, h, isUp, m = "timber") => {
  b.box(m, w, h * 0.7, d, { y: h * 0.35, tint: OAK });
  if (isUp) b.box("soot", w - 0.1, 0.02, d - 0.1, { y: h * 0.7 + 0.005 }).box(m, w + 0.04, h * 0.28, d + 0.04, { y: h * 0.7 + d * 0.45, z: -d * 0.5, rx: -1.75, tint: PALE });
  else b.box(m, w + 0.04, h * 0.28, d + 0.04, { y: h * 0.84, tint: PALE }); for (const x of [-w * 0.3, w * 0.3]) b.box("iron", 0.05, (isUp ? h * 0.7 : h) + (isUp ? -0.01 : 0.02), d + 0.06, { x, y: (isUp ? h * 0.7 : h) / 2, tint: IRON });
};
const barrel = (b, x, z, r, h, y = 0) => { b.add(new THREE.LatheGeometry([[0, 0], [r * 0.78, 0], [r, h * 0.5], [r * 0.78, h], [0, h]].map(([p, q]) => new THREE.Vector2(p, q)), 14), "timber", { x, y, z, tint: PALE, scale: 1 }); for (const k of [0.2, 0.8]) b.tube("iron", r * 0.93, r * 0.93, 0.04, { x, y: y + h * k, z, sides: 14, tint: IRON }); };
const sack = (b, x, y, z, r, rng) => b.ball("cloth", r, { x, y: y + r * 0.7, z, sy: 0.85, sx: 1.15, detail: 2, tint: tint("#c9b184", rng.between(1.2, 1.6)) });
const fire = (lights, x, y, z, power = 5) => lights.push({ x, y, z, power });
const stool = (b, x, z, h = 0.45) => { b.tube("timber", 0.17, 0.17, 0.05, { x, y: h, z, tint: PALE }); for (const a of [0, 2.1, 4.2]) b.tube("timber", 0.022, 0.028, h, { x: x + Math.cos(a) * 0.11, y: h / 2, z: z + Math.sin(a) * 0.11, sides: 5, tint: OAK }); };
const pots = (b, w, d, y, rng, n = 4, m = "iron") => { for (let i = 0; i < n; i++) b.tube(m, 0.06, 0.05, 0.14, { x: rng.between(-w / 2 + 0.1, w / 2 - 0.1), y: y + 0.07, z: rng.between(-d / 2 + 0.08, d / 2 - 0.08), sides: 9, tint: m === "iron" ? IRON : tint("#c98a5e", 1.3) }); };
const along = (w, d, n, fn) => { for (let i = 0; i < n; i++) { const t = (i + 0.5) / n - 0.5; w >= d ? fn(t * w, 0, i) : fn(0, t * d, i); } };

/** First match wins, so the particular comes before the general. */
const KINDS = [
  [/stove/, (b, w, d, rng, L, kind) => {
    const isRound = /bellied/.test(kind), r = Math.min(w, d, 0.9) * 0.42;
    if (isRound) b.add(new THREE.LatheGeometry([[0, 0.12], [r * 0.7, 0.12], [r, 0.45], [r * 0.75, 0.8], [r * 0.8, 0.95], [0, 1]].map(([p, q]) => new THREE.Vector2(p, q)), 16), "iron", { tint: IRON }); else b.box("iron", Math.min(w, 1.1), 0.72, Math.min(d, 0.75), { y: 0.45, tint: IRON }).box("iron", Math.min(w, 1.1) + 0.08, 0.05, Math.min(d, 0.75) + 0.08, { y: 0.83, tint: IRON });
    b.tube("iron", 0.07, 0.07, 1.9, { y: 1.8, z: isRound ? 0 : -Math.min(d, 0.75) * 0.3, sides: 10, tint: IRON }).box("copper", 0.2, 0.12, 0.02, { y: 0.45, z: isRound ? r * 0.98 : Math.min(d, 0.75) / 2 + 0.01, tint: tint("#ffb060", 1.6) }); fire(L, 0, 0.7, 0.35, 3.5);
  }],
  [/piano|organ$/, (b, w, d) => { const l = Math.min(w, 1.5), k = Math.min(d, 0.6); b.box("timber", l, 1.25, k * 0.6, { y: 0.63, z: -k * 0.2, tint: tint("#6b4430", 1.3) }).box("timber", l, 0.08, k, { y: 0.74, tint: tint("#6b4430", 1.3) }).box("cloth", l * 0.86, 0.03, 0.14, { y: 0.8, z: k * 0.32, tint: LINEN }); for (let i = 0; i < 12; i++) if (i % 7 !== 2 && i % 7 !== 6) b.box("soot", 0.025, 0.03, 0.09, { x: -l * 0.38 + (i * l * 0.76) / 11, y: 0.825, z: k * 0.29 }); stool(b, 0, k * 0.5 + 0.35, 0.5); }],
  [/barred/, (b, w, d) => { const isX = w >= d, long = Math.max(w, d), n = Math.max(4, Math.round(long / 0.16)); for (let i = 0; i <= n; i++) { const t = -long / 2 + (i * long) / n; b.tube("iron", 0.018, 0.018, 2.1, { x: isX ? t : 0, y: 1.05, z: isX ? 0 : t, sides: 6, tint: IRON }); } for (const y of [0.1, 1.1, 2.1]) b.box("iron", isX ? long : 0.05, 0.05, isX ? 0.05 : long, { y, tint: IRON }); }],
  [/hand pump/, (b) => b.tube("iron", 0.09, 0.12, 1.1, { y: 0.55, sides: 12, tint: IRON }).box("iron", 0.06, 0.06, 0.4, { y: 0.95, z: 0.2, tint: IRON }).box("iron", 0.05, 0.75, 0.05, { x: 0.22, y: 1.05, rz: -0.7, tint: IRON })],
  [/winding wheel/, (b, w, d) => { b.add(new THREE.TorusGeometry(0.7, 0.06, 6, 24), "timber", { y: 1, tint: PALE }); for (let i = 0; i < 4; i++) b.box("timber", 0.07, 1.35, 0.07, { y: 1, rz: (i * PI) / 4, tint: OAK }); for (const z of [-0.3, 0.3]) b.box("timber", 0.16, 1.1, 0.12, { y: 0.55, z, tint: OAK }); }],
  [/hearth|forge|oven/, (b, w, d, rng, L, kind) => {
    const isOven = /oven/.test(kind), h = isOven ? 1.5 : 1.25, m = isOven || /brick/.test(kind) ? "brick" : "ashlar";
    b.box(m, w, 0.35, d, { y: 0.17 }).box(m, w, h, d * 0.25, { y: h / 2, z: -d * 0.38 });
    for (const x of [-1, 1]) b.box(m, w * 0.18, h, d, { x: x * w * 0.41, y: h / 2 });
    b.box(m, w, 0.3, d, { y: h + 0.1 }).box("soot", w * 0.62, 0.05, d * 0.7, { y: 0.37 }).box(m, w * 0.6, 2.7 - h, d * 0.5, { y: h + (2.7 - h) / 2, z: -d * 0.2 });
    for (let i = 0; i < 4; i++) b.tube("timber", 0.05, 0.05, w * 0.45, { y: 0.45 + (i % 2) * 0.08, z: (i - 1.5) * 0.08, rz: PI / 2, ry: i * 0.5, tint: tint("#3a2a20"), sides: 6 });
    fire(L, 0, 0.62, 0.05, 7);
  }],
  [/brazier/, (b, w, d, rng, L) => { b.tube("iron", Math.min(w, d) * 0.45, 0.14, 0.4, { y: 0.65, tint: IRON }); stool(b, 0, 0, 0.5); fire(L, 0, 0.95, 0, 4); }],
  [/candle|lantern|censer/, (b, w, d, rng, L, kind) => { const isLit = !/cracked|tarnished/.test(kind); b.tube("iron", 0.02, 0.14, 0.95, { y: 0.48, tint: IRON }).tube("iron", 0.13, 0.08, 0.05, { y: 0.97, tint: IRON }).tube("cloth", 0.03, 0.03, 0.16, { y: 1.07, tint: LINEN }); if (isLit) fire(L, 0, 1.2, 0, 2.2); }],
  [/^hanging|coat-rail|tally-sticks|gear-templates|auger rack|weapon rack|plate-rack|pot-crane|bell-rope|hoist/, (b, w, d, rng, L, kind) => {
    const long = Math.max(w, d), ry = w >= d ? 0 : PI / 2, colour = /copper|bronze/.test(kind) ? ["copper", tint("#fff", 1.6)] : /ham|hide/.test(kind) ? ["cloth", tint("#8c4a2b", 1.5)] : /mugwort|onion/.test(kind) ? ["grass", tint("#c9d48a", 1.8)] : /tallow|wick/.test(kind) ? ["cloth", LINEN] : /tankard/.test(kind) ? ["iron", IRON] : ["timber", PALE];
    b.box("timber", ry ? 0.07 : long, 0.08, ry ? long : 0.07, { y: 2.1, tint: OAK });
    along(w, d, Math.max(3, Math.round(long * 4)), (x, z, i) => b.tube(colour[0], 0.055, 0.07, 0.25 + (i % 3) * 0.08, { x, y: 1.88 - (i % 3) * 0.04, z, sides: 8, tint: colour[1] }));
  }],
  [/bed(stead)?$|bed\b|cot$|mat$|pallets|ticks|quilts/, (b, w, d, rng, L, kind) => {
    const isLow = /mat|pallets|ticks|quilts/.test(kind), y = isLow ? 0.12 : 0.45, isX = w >= d, long = isX ? w : d;
    if (!isLow) { b.box("timber", w, 0.12, d, { y: 0.32, tint: OAK }); legs(b, w, d, 0.4); b.box("timber", isX ? 0.08 : w, 0.95, isX ? d : 0.08, { x: isX ? -w / 2 : 0, y: 0.48, z: isX ? 0 : -d / 2, tint: OAK }); }
    b.box("cloth", w * 0.94, 0.2, d * 0.94, { y, tint: LINEN }).box("cloth", isX ? w * 0.6 : w * 0.97, 0.22, isX ? d * 0.97 : d * 0.6, { x: isX ? w * 0.16 : 0, y: y + 0.02, z: isX ? 0 : d * 0.16, tint: tint(rng.pick(["#7a4a3a", "#5a6b52", "#6b5a72"]), 1.5) });
    b.ball("cloth", 0.2, { x: isX ? -long * 0.36 : 0, y: y + 0.17, z: isX ? 0 : -long * 0.36, sy: 0.5, sx: isX ? 0.8 : 1.4, sz: isX ? 1.4 : 0.8, detail: 2, tint: LINEN });
    if (/curtained/.test(kind)) for (const x of [-1, 1]) for (const z of [-1, 1]) b.box("timber", 0.07, 1.95, 0.07, { x: x * w * 0.48, y: 0.98, z: z * d * 0.48, tint: OAK });
  }],
  [/chest|coffer|strongbox|blanket box|grain-chest|toll chest/, (b, w, d, rng, L, kind, isUp) => chest(b, w, d, Math.min(0.62, 0.35 + Math.min(w, d) * 0.4), isUp)],
  [/barrel|puncheon|cask|crock|tub$|quenching|tan-pits/, (b, w, d, rng, L, kind) => { const r = Math.min(w, d) * 0.46, n = Math.max(1, Math.floor(Math.max(w, d) / (r * 2.1))); if (/pits/.test(kind)) return void b.box("timber", w, 0.35, d, { y: 0.17, tint: OAK }).box("water-dark", w * 0.86, 0.02, d * 0.82, { y: 0.34 }); along(w, d, n, (x, z) => barrel(b, x, z, Math.min(r, 0.42), /crock/.test(kind) ? 0.5 : 0.85)); }],
  [/keg|bale|sack|wool|burlap/, (b, w, d, rng, L, kind) => { const r = Math.min(0.32, Math.min(w, d) * 0.45); along(w, d, Math.max(1, Math.round(Math.max(w, d) / (r * 2))), (x, z, i) => (/keg/.test(kind) ? barrel(b, x, z, r, r * 2.2) : /bale/.test(kind) ? b.box("cloth", r * 2, r * 1.6, r * 1.8, { x, y: r * 0.8, z, tint: tint("#8d8468", 1.3) }) : (sack(b, x, 0, z, r, rng), i % 2 && sack(b, x - r, r * 1.1, z, r * 0.9, rng)))); }],
  [/hay|straw|rush sheaves|pitchfork|flail|winnow/, (b, w, d, rng, L, kind) => (/fork|flail|fan/.test(kind) ? KINDS.at(-2)[1](b, w, d, rng, L, kind) : void b.ball("thatch", 0.5, { y: 0.3, sx: w, sz: d, sy: 0.9, detail: 2, tint: STRAW }))],
  [/peat|coal|charcoal|hamper|basket|creel/, (b, w, d, rng, L, kind) => { const r = Math.min(w, d) * 0.45; b.tube("thatch", r, r * 0.8, 0.5, { y: 0.25, sides: 14, tint: PALE }).ball(/laundry/.test(kind) ? "cloth" : "peat", r * 0.86, { y: 0.45, sy: 0.4, detail: 2, tint: /laundry/.test(kind) ? LINEN : tint("#a89080") }); }],
  [/kettle|cauldron|pan(s)?$|pot$|ewer|washbasin|burner/, (b, w, d, rng, L, kind) => { const r = Math.min(0.3, Math.min(w, d) * 0.45); stool(b, 0, 0, 0.35); b.ball(/copper|brass/.test(kind) ? "copper" : "iron", r, { y: 0.35 + r * 0.8, sy: 0.85, detail: 2, tint: IRON }); }],
  [/anvil/, (b) => b.tube("timber", 0.26, 0.3, 0.5, { y: 0.25, tint: OAK }).box("iron", 0.62, 0.17, 0.2, { y: 0.66, tint: IRON }).box("iron", 0.24, 0.12, 0.16, { y: 0.54, tint: IRON })],
  [/bellows/, (b, w, d) => b.box("timber", w * 0.9, 0.07, d * 0.8, { y: 0.75, rz: 0.12, tint: OAK }).box("cloth", w * 0.75, 0.25, d * 0.65, { y: 0.6, tint: tint("#6e4a30", 1.4) }).box("timber", w * 0.9, 0.07, d * 0.8, { y: 0.45, tint: OAK })],
  [/millstone|grinding wheel|quern/, (b, w, d) => { const r = Math.min(w, d) * 0.46; b.box("timber", w, 0.3, d, { y: 0.15, tint: OAK }).tube("ashlar", r, r, 0.24, { y: 0.42, sides: 26 }).tube("ashlar", r, r, 0.24, { y: 0.69, sides: 26, tint: tint("#ddd") }).tube("timber", 0.06, 0.06, 1.6, { y: 1.5, tint: OAK }); }],
  [/loom/, (b, w, d) => { for (const x of [-1, 1]) for (const z of [-1, 1]) b.box("timber", 0.1, 1.75, 0.1, { x: x * w * 0.46, y: 0.87, z: z * d * 0.44, tint: OAK }); b.box("timber", w, 0.1, 0.12, { y: 1.7, z: -d * 0.44, tint: OAK }).box("timber", w, 0.1, 0.12, { y: 1.7, z: d * 0.44, tint: OAK }).box("cloth", w * 0.8, 0.02, d * 0.9, { y: 0.9, tint: tint("#8a5a4a", 1.6) }).tube("timber", 0.07, 0.07, w, { y: 0.85, z: d * 0.42, rz: PI / 2, tint: PALE }); }],
  [/spinning wheel/, (b) => b.add(new THREE.TorusGeometry(0.4, 0.035, 6, 24), "timber", { y: 0.75, tint: PALE }).box("timber", 0.8, 0.06, 0.2, { y: 0.35, rz: 0.15, tint: OAK }).box("timber", 0.05, 0.75, 0.05, { x: 0.3, y: 0.37, tint: OAK })],
  [/altar|offering|kneeler|slab|sink|trough|manger|steps/, (b, w, d, rng, L, kind) => { const h = /kneeler/.test(kind) ? 0.3 : 0.88; b.box("ashlar", w, h, d, { y: h / 2 }).box("ashlar", w + 0.1, 0.1, d + 0.1, { y: h, tint: tint("#f4eedd", 1.2) }); if (/altar/.test(kind)) b.box("cloth", w * 0.5, 0.012, d + 0.14, { y: h + 0.06, tint: LINEN }).box("iron", 0.05, 0.5, 0.05, { y: h + 0.3, tint: IRON }).box("iron", 0.28, 0.05, 0.05, { y: h + 0.4, tint: IRON }); if (/sink|trough/.test(kind)) b.box("water-dark", w * 0.8, 0.02, d * 0.7, { y: h + 0.055 }); }],
  [/cross$|effigy/, (b, w, d, rng, L, kind) => (/cross/.test(kind) ? b.box("timber", 0.1, 1.3, 0.1, { y: 1.1, tint: OAK }).box("timber", 0.65, 0.1, 0.1, { y: 1.35, tint: OAK }) : b.tube("timber", 0.14, 0.22, 1, { y: 0.9, tint: PALE }).ball("timber", 0.14, { y: 1.5, detail: 2, tint: PALE }).box("ashlar", 0.5, 0.4, 0.4, { y: 0.2 }))],
  [/bell/, (b, w, d) => b.tube("copper", 0.12, 0.38, 0.6, { y: 1.2, sides: 16, tint: IRON }).box("timber", w, 0.14, 0.14, { y: 1.6, tint: OAK })],
  [/pew|bench|settle|saw-horse|trestle$|fleshing-beam/, (b, w, d, rng, L, kind) => { const isX = w >= d; b.box("timber", w, 0.06, d * (isX ? 0.7 : 1), { y: 0.45, tint: PALE, scale: 1 }); legs(b, w, d, 0.44); if (/pew|settle/.test(kind)) b.box("timber", isX ? w : 0.06, /high/.test(kind) ? 1.3 : 0.9, isX ? 0.06 : d, { x: isX ? 0 : -w / 2, y: /high/.test(kind) ? 0.65 : 0.45, z: isX ? -d / 2 : 0, tint: OAK }); }],
  [/stool|chair/, (b, w, d, rng, L, kind) => { along(w, d, Math.max(1, Math.round(Math.max(w, d) / 0.7)), (x, z) => stool(b, x, z)); if (/chair/.test(kind)) b.box("timber", 0.36, 0.55, 0.04, { y: 0.75, z: -0.17, tint: OAK }); }],
  [/counter/, (b, w, d, rng) => { b.box("timber", w, 0.95, d, { y: 0.48, tint: OAK }).box("timber", w + 0.1, 0.07, d + 0.12, { y: 0.98, tint: PALE }); pots(b, w, d, 1, rng, 5, "brick"); }],
  [/dresser|sideboard|press|shelving|racks?$|niches|slabs|nesting/, (b, w, d, rng, L, kind) => { const isX = w >= d; b.box("timber", isX ? w : 0.05, 1.9, isX ? 0.05 : d, { x: isX ? 0 : -w / 2 + 0.03, y: 0.95, z: isX ? -d / 2 + 0.03 : 0, tint: OAK }); for (const y of [0.35, 0.95, 1.5]) { b.box("timber", w, 0.05, d, { y, tint: PALE, scale: 1 }); pots(b, w, d, y, rng, 4, y > 1 ? "brick" : "iron"); } }],
  [/table|desk|workbench|block$|trays|trough/, (b, w, d, rng, L, kind) => { top(b, w, d, 0.76, PALE); if (/block/.test(kind)) b.box("timber", w * 0.9, 0.7, d * 0.9, { y: 0.36, tint: OAK }); else pots(b, w, d, 0.79, rng, 4, rng.pick(["iron", "brick"])); if (/desk/.test(kind)) b.box("cloth", 0.4, 0.015, 0.28, { y: 0.8, ry: 0.2, tint: LINEN }); }],
  [/churn|hopper|sifter|chute|bunker|feed bin|flour bin|bin$|scales|steelyard|balance|weighing|vice/, (b, w, d, rng, L, kind, isUp) => { if (/scales|steelyard|balance|weighing/.test(kind)) { b.box("timber", 0.12, 1.3, 0.12, { y: 0.65, tint: OAK }).box("iron", Math.max(w, d) * 0.9, 0.05, 0.05, { y: 1.3, tint: IRON }); for (const x of [-1, 1]) b.tube("copper", 0.16, 0.1, 0.05, { x: x * Math.max(w, d) * 0.4, y: 0.85, tint: IRON }).tube("iron", 0.006, 0.006, 0.45, { x: x * Math.max(w, d) * 0.4, y: 1.08 }); return; } b.box("timber", w * 0.9, 0.75, d * 0.9, { y: 0.38, tint: OAK }); if (isUp) b.box("soot", w * 0.8, 0.02, d * 0.8, { y: 0.76 }).box("timber", w, 0.06, d, { y: 0.76 + d * 0.45, z: -d * 0.48, rx: -1.75, tint: PALE }); else b.box("timber", w, 0.06, d, { y: 0.78, tint: PALE }); }],
  [/wellhead|wall/, (b, w, d, rng) => { for (let i = 0; i < 16; i++) { const a = (i / 16) * PI * 2; if (rng() > 0.2) b.box("ashlar", 0.4, rng.between(0.3, 0.75), 0.3, { x: Math.cos(a) * w * 0.45, y: 0.25, z: Math.sin(a) * d * 0.45, ry: -a + PI / 2, tint: tint("#b9c0a2") }); } }],
  [/wain|wagon|cart|barrow|truck|sled/, (b, w, d) => { b.box("timber", w * 0.95, 0.08, d * 0.7, { y: 0.7, tint: PALE }); for (const z of [-1, 1]) { b.box("timber", w * 0.95, 0.35, 0.05, { y: 0.9, z: z * d * 0.35, tint: OAK }); for (const x of [-0.3, 0.3]) b.add(new THREE.TorusGeometry(0.42, 0.05, 6, 18), "timber", { x: x * w, y: 0.45, z: z * d * 0.43, tint: OAK }); } }],
  [/causeway|log|balk|stump|trunk|snag|beam|headstock|post/, (b, w, d, rng) => { const isX = w >= d; for (let i = 0; i < 3; i++) b.tube("timber", 0.13, 0.15, Math.max(w, d), { x: isX ? 0 : (i - 1) * 0.3, y: 0.13, z: isX ? (i - 1) * 0.3 : 0, rz: isX ? PI / 2 : 0, rx: isX ? 0 : PI / 2, sides: 8, tint: tint("#9a8260", rng.between(0.9, 1.4)) }); }],
  [/stone|boulder|cairn|rock|slate|marker/, (b, w, d, rng, L, kind) => { const isTall = /standing|marker|menhir|monolith/.test(kind), long = Math.min(w, d);
    for (let i = 0; i < (isTall ? 1 : 5); i++) { const r = isTall ? long * 0.4 : long * rng.between(0.16, 0.32); b.add(boulder(rng, { tall: isTall ? 2.6 : 1 }), "rock", { x: isTall ? 0 : rng.between(-w, w) * 0.28, y: r * (isTall ? 0.9 : 0.08), z: isTall ? 0 : rng.between(-d, d) * 0.28, ry: rng() * 6, sx: r, sy: r, sz: r }); } }],
  [/rag|quilt|blanket|cloth|scrap|linen|netting|register|sheet/, (b, w, d, rng) => b.box("cloth", Math.min(w, 0.6), 0.03, Math.min(d, 0.45), { y: 0.03, ry: rng() * 3, tint: tint("#b9a58c", 1.4) })],
  [/spade|shovel|rake|peel|axes|halberd|slane|poles|spud|knife|shears|scoop|hod|flail|fork|fan|ladder|rope|chain|horseshoe|bobbin|template|trap|perch/, (b, w, d, rng) => { for (let i = 0; i < 3; i++) b.tube("timber", 0.022, 0.026, 1.45, { x: (i - 1) * 0.18, y: 0.7, z: 0, rz: (i - 1) * 0.09, sides: 6, tint: PALE }).box("iron", 0.17, 0.24, 0.03, { x: (i - 1) * 0.12, y: 0.12, tint: IRON }); }],
  [/./, (b, w, d, rng) => { b.box("timber", Math.min(w, 0.7), 0.45, Math.min(d, 0.6), { y: 0.23, tint: PALE }); pots(b, w * 0.6, d * 0.6, 0.45, rng, 2); }],
];

/** Builds the thing named, at the batch's present place. Fires and candles are added to `lights`, in its own axes. */
export function thing(b, kind, w, d, rng, lights = [], isUp = false) { KINDS.find(([test]) => test.test(kind))[1](b, Math.max(0.3, w), Math.max(0.3, d), rng, lights, kind, isUp); }

/** Something small enough to carry. */
export function trifle(kind, materials) {
  const g = new THREE.Group(), put = (geometry, m, hex, x = 0, y = 0, z = 0, rx = 0, rz = 0) => { const mat = materials.surface(m, 0.5, 0.25).clone(); mat.vertexColors = false; mat.color.set(hex).multiplyScalar(1.6); const o = new THREE.Mesh(geometry, mat); o.position.set(x, y, z); o.rotation.set(rx, 0, rz); o.castShadow = true; g.add(o); };
  const box = (...s) => new THREE.BoxGeometry(...s), tube = (...s) => new THREE.CylinderGeometry(...s, 10);
  if (/key/.test(kind)) { put(new THREE.TorusGeometry(0.035, 0.01, 6, 14), "iron", "#ffffff", 0, 0.015, 0, PI / 2); put(tube(0.009, 0.009, 0.12), "iron", "#ffffff", 0.09, 0.015, 0, 0, PI / 2); }
  else if (/feather/.test(kind)) put(box(0.22, 0.006, 0.045), "soot", "#8a8a90", 0, 0.01);
  else if (/jug|bottle|phial|cellar|pipe|spoon/.test(kind)) put(new THREE.LatheGeometry([[0, 0], [0.06, 0], [0.075, 0.07], [0.03, 0.14], [0.038, 0.18]].map(([x, y]) => new THREE.Vector2(x, y)), 14), /glass|phial/.test(kind) ? "copper" : "brick", /glass|phial/.test(kind) ? "#9ad0a8" : "#e0c8a8");
  else if (/pebble|charcoal|flint|nodule|cone|bead|arrow/.test(kind)) put(new THREE.IcosahedronGeometry(0.06, 1), /charcoal|cone/.test(kind) ? "soot" : "ashlar", /charcoal|cone/.test(kind) ? "#8a7460" : "#e6e4d8", 0, 0.04);
  else if (/letter/.test(kind)) { put(box(0.2, 0.008, 0.13), "cloth", "#fff4d6", 0, 0.01); put(tube(0.02, 0.02, 0.01), "cloth", "#a01c14", 0, 0.02); }
  else if (/wool|thyme|charm/.test(kind)) put(new THREE.IcosahedronGeometry(0.07, 2), "cloth", /thyme/.test(kind) ? "#8a9a60" : "#f0ead8", 0, 0.05);
  else put(box(0.14, 0.05, 0.08), /iron|brass|hinge|nail|badge|groat|marker|thimble|tin/.test(kind) ? "iron" : "timber", /brass|marker/.test(kind) ? "#f0c050" : "#e8cfa0", 0, 0.03);
  return g;
}

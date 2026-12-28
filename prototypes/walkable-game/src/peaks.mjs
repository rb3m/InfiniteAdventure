// Mountains. They are a layer laid over the gentle land: how much higher the ground stands at a spot because a range passes there.
// Like everything out there it follows from the seed and the place alone, so that it is the same whoever comes and whichever way.
import { clamp, direction, distance as far, hash, noise, random } from "../../walkable-tests/world/src/geometry.js";

const smooth = (t) => { const x = clamp(t, 0, 1); return x * x * (3 - 2 * x); };
export const RELIEFS = ["none", "some", "many"];
/** How high the highest stand, above the land they rise from, in metres. */
export const TALL = 600;
/** How far out a world from before there were mountains stays as it was: well beyond any land its people have been near. */
export const FAR_OFF = 30_000, STILL = 20_000;
/** From where on the trees thin out and end, where snow lies, and where it begins to be cold. All above the sea. */
export const TREES = [170, 330], SNOW = 470, COLD = 260;
/** Ground steeper than this, metres up for each metre along, is a cliff: nobody walks there. */
export const CLIFF = 1.2;
const RANGE = 7000, SHARE = { some: [0.63, 0.12], many: [0.42, 0.16] }, NEAREST = 3000, ROUND = 1750, STEP = 22;

export class Peaks {
  /** `relief` is what the world says of itself, or nothing for one from before anybody asked. `away` is a direction to keep clear of. */
  constructor(seed, relief, away = [0, 0]) {
    this.isOld = !RELIEFS.includes(relief); this.isNone = relief === "none";
    Object.assign(this, { seed, share: SHARE[relief] ?? SHARE.some, names: Object.fromEntries(["range", "ridge", "spur", "rib", "rock", "crag", "bend", "sway"].map((n) => [n, hash(seed, "peaks", n)])) });
    // A new world with mountains always has some in sight of where the story begins, and never where its water runs out.
    const rng = random(seed, "near peaks"); let on = direction(rng); for (let k = 0; k < 60 && on[0] * away[0] + on[1] * away[1] > -0.2 * (far(away, [0, 0]) || 1); k++) on = direction(rng);
    this.near = [on[0] * NEAREST, on[1] * NEAREST];
  }
  /** From 0, no mountains here, to 1, the heart of a range. */
  range(p) {
    if (this.isNone) return 0;
    const [least, over] = this.share, home = far(p, [0, 0]); if (this.isOld && home < FAR_OFF) return 0;
    const own = smooth((noise(this.names.range, p[0] / RANGE, p[1] / RANGE) - least) / over);
    return this.isOld ? own * smooth((home - FAR_OFF) / 3000) : Math.max(own, this.home(p));
  }
  /** How much of the range in sight of the first town stands here. */
  home(p) { return this.isNone || this.isOld ? 0 : smooth((1 - far(p, this.near) / ROUND) * 1.5); }
  /** Metres that the mountains add at a spot. */
  at(p) {
    const range = this.range(p); if (!range) return 0;
    // Ridges run where noise crosses its middle. They are turned and bent first, or they would follow the lines of the grid behind the noise.
    const bend = (name) => (noise(this.names[name], p[0] / 640, p[1] / 640) - 0.5) * 420, x = p[0] * 0.8 - p[1] * 0.6 + bend("bend"), y = p[0] * 0.6 + p[1] * 0.8 + bend("sway");
    const crest = (name, wide) => 1 - Math.abs(2 * noise(this.names[name], x / wide, y / wide) - 1), ridge = crest("ridge", 2100), spur = crest("spur", 740), rib = crest("rib", 250);
    const own = 0.1 + 0.6 * ridge * ridge + 0.3 * spur * ridge, home = this.home(p), top = home * home * (0.42 + 0.48 * spur * (0.4 + 0.6 * home));
    return TALL * (Math.max(range * own, top) + 0.1 * (rib - 0.5) * smooth(range * 1.6));
  }
  /**
   * What broken rock does to a height: in some places a slope goes up in steps, each a shelf and then a cliff. The rest is only a little
   * rough. Between one such place and the next there is always a slope to go round by.
   */
  broken(p, high, range) {
    const rough = 7 * range * (noise(this.names.rock, p[0] / 55, p[1] / 55) - 0.5), much = smooth((noise(this.names.crag, p[0] / 420, p[1] / 420) - 0.52) / 0.1) * smooth(range * 2 - 0.2);
    if (!much) return rough;
    // The shelves tilt and wander, and are not all as far apart, or a mountain would look like a flight of stairs.
    const tall = STEP * (0.75 + noise(this.names.bend, p[0] / 900, p[1] / 900)), lean = high + 34 * (noise(this.names.sway, p[0] / 95, p[1] / 95) - 0.5), n = Math.floor(lean / tall), t = lean / tall - n; return rough + (tall * (n + smooth((t - 0.66) / 0.34)) - lean) * much;
  }
}

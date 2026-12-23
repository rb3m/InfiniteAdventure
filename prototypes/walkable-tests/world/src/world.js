// A region, built as it is asked for.
import { hash } from "./geometry.js";
import { build } from "./hex.js";
import { inside } from "./inside.js";
import { sketch } from "./sketch.js";

export class World {
  #hexes = new Map();
  #insides = new Map();

  constructor(recipe, seed) {
    this.recipe = recipe;
    this.seed = seed;
    this.sketch = sketch(recipe, seed);
  }

  hex(id) {
    if (!this.#hexes.has(id)) this.#hexes.set(id, build(this.recipe, this.sketch, id));
    return this.#hexes.get(id);
  }

  /** The inside of a building, which may be asked for before anybody has been near it. */
  inside(id) {
    if (!this.#insides.has(id)) {
      const b = this.hex(id.split(":")[1]).buildings.find((x) => x.id === id);
      if (!b) throw new Error(`there is no ${id}`);
      this.#insides.set(id, inside(this.recipe, this.seed, b));
    }
    return this.#insides.get(id);
  }

  /** "Is there a cellar?" The answer never depends on when it is asked. */
  has(id, floor) { return this.inside(id).rooms.some((r) => r.floor === floor); }

  /** Everything, in a fixed order, however it came to be built. */
  whole() {
    const hexes = this.sketch.hexes.map((h) => this.hex(h.id));
    return { seed: this.seed, sketch: this.sketch, hexes, insides: hexes.flatMap((h) => h.buildings.map((b) => this.inside(b.id))) };
  }
}

export const fingerprint = (whole) => hash(JSON.stringify(whole)).toString(16).padStart(8, "0");

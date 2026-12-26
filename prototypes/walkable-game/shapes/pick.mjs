import { readFileSync, writeFileSync } from "node:fs";
import { random } from "../../walkable-tests/world/src/geometry.js";
const { loose } = JSON.parse(readFileSync(new URL("../../walkable-tests/telling/forest.life.json", import.meta.url))), named = ["a rusted iron hinge", "a damp lump of charcoal"], rng = random(1, "test H");
const rest = rng.shuffle([...loose.indoors, ...loose.outdoors].filter((x) => !named.includes(x))).slice(0, 8);
writeFileSync(new URL("things.json", import.meta.url), JSON.stringify(rng.shuffle([...named, ...rest]), null, 1));

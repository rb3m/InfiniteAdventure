// People from simple shapes, drawn without a browser: node --test tests/bodies.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";

const THREE_AT = new URL("../../mallard-walk/vendor/three.module.js", import.meta.url).href;
registerHooks({ resolve: (name, context, next) => name === "three" ? { url: THREE_AT, shortCircuit: true } : next(name, context) });
const THREE = await import(THREE_AT), { build, Folk } = await import("../eye/people.js");
const { peoples } = JSON.parse(readFileSync(new URL("../data/peoples.json", import.meta.url), "utf8"));

let strokes;
globalThis.document = { createElement: () => ({
  getContext: () => new Proxy({}, {
    get: (_, name) => name === "createRadialGradient" ? (...args) => { strokes?.update(JSON.stringify(args)); return { addColorStop: () => {} }; } : (...args) => { strokes?.update(JSON.stringify([name, ...args])); },
    set: (_, name, value) => { if (typeof value !== "object") strokes?.update(JSON.stringify([name, value])); return true; },
  }),
}) };

const blank = { tile: () => ({ normalMap: null }) }, cloth = { brown: "#795f49", red: "#9b412e" };
const hats = [null, "cap", "brim", "scarf", "hood", "top", "bowler", "feathers", "helmet"];
function* figures() {
  for (const hat of hats) for (const build of ["thin", "sturdy", "stout"]) for (const age of ["young", "middle", "old"]) for (const sex of ["man", "woman"]) {
    yield { hat, build, age, sex, skin: "#c68f65", hair: "#4b3424", coat: "#726653", cut: sex === "man" ? age === "old" ? "bald" : "long" : age === "old" ? "bun" : "plait", beard: sex === "man" ? "full" : null, nose: "round", mark: "freckles", wears: [sex === "man" ? "a brown coat" : "a dress", "a red scarf", "a brown hat"] };
  }
}

function standing(g, f, label) {
  g.updateMatrixWorld(true);
  g.traverse((o) => {
    assert.ok(o.matrixWorld.elements.every(Number.isFinite), `${label}: a piece is nowhere`);
    for (const at of Object.values(o.geometry?.attributes ?? {})) assert.ok(at.array.every(Number.isFinite), `${label}: a piece has no shape`);
  });
  for (const leg of g.legs) {
    const boot = new THREE.Box3().setFromObject(leg.children[1], true);
    assert.ok(Math.abs(boot.min.y) < 0.02, `${label}: foot at ${boot.min.y} m`);
  }
  const box = new THREE.Box3().setFromObject(g, true);
  assert.ok(Math.abs(box.min.y) < 0.02, `${label}: stands at ${box.min.y} m`);
  if (f.hat) assert.ok(box.max.y < 2.05, `${label}: hat at ${box.max.y} m`);
}

for (const { id, body: { skins, hairs, ...kin } } of peoples) test(`${id} figures stand on the ground and fit under a door`, () => {
  for (const f of figures()) {
    const label = [id, f.hat ?? "bare", f.build, f.age, f.sex].join(" / ");
    standing(build({ ...f, kin, skin: skins[0].hex, hair: hairs[0].hex }, label, cloth, blank), f, label);
  }
});

test("round ears, horns, muzzles and both tails work with every hat, even after a fall", () => {
  for (const hat of hats) for (const tail of ["thin", "bush"]) {
    const figure = { ...figures().next().value, hat, kin: { tall: 1.25, broad: 1.3, ears: "round", tusks: true, horns: true, muzzle: true, tail } }, key = "a visitor";
    const folk = new Folk(new THREE.Scene(), cloth, blank), place = (p) => p.at;
    folk.set([{ key, figure, at: [0, 0] }], place, true);
    const { body } = folk.people.get(key);
    standing(body, figure, [hat, tail].join(" / "));
    body.rotation.y = 1;
    folk.set([{ key, figure, at: [2, 0], flung: 1, state: "unconscious" }], place, true);
    folk.update(0, 0.3, { x: 0, z: 1 });
    assert.ok(body.position.y > 1, "rises when thrown");
    folk.update(0.5, 0.5, { x: 0, z: 1 });
    assert.equal(body.position.x, 2);
    assert.equal(body.rotation.x, -Math.PI / 2);
    const down = new THREE.Box3().setFromObject(body, true);
    assert.ok(Math.abs(down.min.y) < 0.03, `lands on the ground: ${down.min.y} m`);
  }
});

// This is the HEAD that still drew only humans. Read it through Folk, where build was private.
test("humans have the same meshes, poses and ink as before peoples", async () => {
  const before = "2917b4f4f2bbccc1bb38b5a2a5e14780dd75c4ab";
  const source = execFileSync("git", ["show", `${before}:prototypes/walkable-game/eye/people.js`], { cwd: new URL("..", import.meta.url), encoding: "utf8" })
    .replace(/from "(\.\/[^"]+)"/g, (_, path) => `from "${new URL(`../eye/${path}`, import.meta.url)}"`);
  const { Folk: Humans } = await import(`data:text/javascript;base64,${Buffer.from(source).toString("base64")}`);
  function drawing(Kind, figure, key) {
    const folk = new Kind(new THREE.Scene(), cloth, blank);
    strokes = createHash("sha256");
    folk.set([{ key, figure }], () => [0, 0], true);
    const ink = strokes.digest("hex"), meshes = [];
    strokes = null;
    const [{ body }] = folk.people.values();
    body.updateMatrixWorld(true);
    body.traverse((o) => {
      if (o.isMesh) meshes.push([o.geometry.type, o.geometry.index?.array, Object.values(o.geometry.attributes).map((at) => at.array), o.matrixWorld.elements, o.material.color.toArray(), o.visible]);
    });
    return { meshes, ink };
  }
  for (const f of figures()) {
    const key = [f.hat, f.build, f.age, f.sex].join("/");
    assert.deepEqual(drawing(Folk, f, key), drawing(Humans, f, key), key);
  }
});

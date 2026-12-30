import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import test from "node:test";
import { clockWords, speaker } from "../lang/words.js";

const THREE_AT = new URL("../../mallard-walk/vendor/three.module.js", import.meta.url).href;
registerHooks({ resolve: (name, context, next) => (name === "three" ? { url: THREE_AT, shortCircuit: true } : next(name, context)) });
const { Scene } = await import(THREE_AT), { Weather, moonLight } = await import("../eye/weather.js");

test("the moon waxes from the right and wanes from the left", () => {
  const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, `${a} is not ${b}`);
  for (const [phase, lit, side] of [[0, 0, 1], [4, 0.1882550990706332, 1], [7, 0.5, 1], [14, 1, 1], [21, 0.5, -1], [24, 0.1882550990706332, -1]]) {
    const moon = moonLight(phase); close(moon.lit, lit); assert.equal(moon.side, side);
  }
  for (const phase of [undefined, null, NaN, -1, 28, 0.5, "14"]) assert.equal(moonLight(phase), null);
});

test("an open sky has a moon only at night and above the horizon", () => {
  const weather = new Weather(new Scene()), u = weather.sky.material.uniforms;
  const glow = (hour, phase, words = "clear") => { weather.set(hour, words, { phase }); return u.moonGlow.value; };
  assert.equal(glow(0, 0), 0);
  assert.ok(glow(19.5, 4) > 0); assert.equal(glow(5, 4), 0);
  assert.ok(glow(22, 7) > 0); assert.equal(glow(4, 7), 0);
  assert.ok(glow(19.5, 14) > 0); assert.ok(u.moon.value.x > 0);
  assert.ok(glow(6.49, 14) > 0); assert.ok(u.moon.value.x < 0);
  assert.equal(glow(6.5, 14), 0); assert.equal(glow(12, 14), 0);
  assert.equal(glow(21, 21), 0); assert.ok(glow(4, 21) > 0);
  const clear = glow(0, 14);
  assert.ok(glow(0, 14, "lluvia") < clear); assert.equal(glow(0, 14, "niebla"), 0);
  weather.set(0, "clear"); const old = weather.fill.intensity;
  glow(0, 0); assert.ok(weather.fill.intensity < old);
  glow(0, 14); assert.ok(weather.fill.intensity > old);
  weather.closed = { light: "#c9a878", air: "#0b0a0a" };
  assert.equal(glow(0, 14), 0);
});

test("the phase never puts the moon nowhere, even where the sun never rises", () => {
  const weather = new Weather(new Scene()), u = weather.sky.material.uniforms;
  for (const ever of [null, "never", "always"]) {
    weather.ever = ever;
    for (let hour = 0; hour < 24; hour += 0.5) for (let phase = 0; phase < 28; phase++) {
      weather.set(hour, "clear", { phase });
      assert.ok([...u.moon.value.toArray(), u.moonGlow.value, u.moonLit.value, u.moonSide.value, weather.fill.intensity].every(Number.isFinite));
      if (ever === "never" && phase !== 0) {
        assert.deepEqual(u.moon.value.toArray(), weather.way.toArray());
        assert.equal(u.moonLit.value, moonLight(phase).lit);
      }
    }
  }
});

test("the old sky looks the same when the page gets no moon", () => {
  const hash = createHash("sha256");
  // The old lights, sky uniforms, rain and fog, recorded before the moon was added.
  for (const ever of [undefined, "always", "never"]) for (const closed of [undefined, { light: "#c9a878", air: "#0b0a0a" }]) {
    for (const hour of [0, 6.5, 12, 19.5, 23]) for (const words of ["clear", "rain", "fog"]) {
      const scene = new Scene(), weather = new Weather(scene), u = weather.sky.material.uniforms;
      Object.assign(weather, { ever, closed });
      weather.set(hour, words, { phase: 14 }); weather.set(hour, words);
      assert.equal(u.moonGlow.value, 0); assert.equal(u.hasMoon.value, false);
      hash.update(JSON.stringify([weather.exposure, weather.isDark, weather.way, weather.sun.color, weather.sun.intensity, weather.fill.color, weather.fill.groundColor, weather.fill.intensity, scene.fog.color, scene.fog.density, weather.rain.visible, ...["low", "high", "sun", "way", "stars"].map((k) => u[k].value)]) + "\n");
    }
  }
  assert.equal(hash.digest("hex"), "d007b268130fd2602539c1d1b4586a3a99f4002e34ef901ad15247266b69d4b3");
});

test("both clocks speak of the moon by night in English and Spanish", async () => {
  for (const [code, names] of [["en", ["new moon", "waxing moon", "full moon", "waning moon"]], ["es", ["luna nueva", "luna creciente", "luna llena", "luna menguante"]]]) {
    const texts = JSON.parse(readFileSync(new URL(`../lang/${code}/interface.json`, import.meta.url)));
    const t = speaker(code, texts, await import(`../lang/${code}/grammar.js`));
    const clock = { day: 5, time: "23:00", part: "night", dark: true };
    for (const key of ["day.time", "day.dot"]) {
      const before = t(key, { ...clock, part: t.label("part", clock.part) });
      assert.equal(clockWords(t, key, { clock }), before);
      for (let phase = 0; phase < 28; phase++) {
        const name = names[phase <= 1 || phase === 27 ? 0 : phase < 13 ? 1 : phase <= 15 ? 2 : 3], moon = { phase };
        assert.equal(clockWords(t, key, { clock, moon }), `${before} · ${name}`);
        assert.equal(clockWords(t, key, { clock: { ...clock, dark: false }, moon }), before);
      }
    }
  }
});

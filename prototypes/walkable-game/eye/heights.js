// Mountains, as the page shows them: rock and snow on the steep and the high, a clear view of whatever stands above the haze, and the
// far ranges as one coarse sheet of land beyond the pieces that are really there. A fire somebody made up there burns here too.
import * as THREE from "three";

/** The same rule as the game's own (src/peaks.mjs), or people would be stopped by what they cannot see, or walk where they may not. */
export const CLIFF = 1.2;
export const TREES = [170, 330], SNOW = 470;
const BEYOND = 7000, SHEET = 500, PIECES = 64, AWAY = 1e6;

/** Lets one see far, and thins the haze high up. To be called before anything is drawn. */
export function clearAir(camera) {
  camera.far = BEYOND; camera.updateProjectionMatrix();
  const C = THREE.ShaderChunk; if (C.fog_vertex.includes("vFogTop")) return;
  C.fog_pars_vertex = C.fog_pars_vertex.replace("varying float vFogDepth;", "varying float vFogDepth; varying float vFogTop;");
  C.fog_vertex = C.fog_vertex.replace("vFogDepth = - mvPosition.z;", "vFogDepth = - mvPosition.z; vFogTop = max((inverse(viewMatrix) * mvPosition).y, cameraPosition.y);");
  C.fog_pars_fragment = C.fog_pars_fragment.replace("varying float vFogDepth;", "varying float vFogDepth; varying float vFogTop;");
  C.fog_fragment = C.fog_fragment.replace("gl_FragColor.rgb = mix(", `float thin = 0.2 + clamp((fogDensity - 0.0085) * 45.0, 0.0, 0.6);
    thin = mix(1.0, thin + (0.94 - thin) * (1.0 - exp(-vFogDepth * 0.00032)), smoothstep(85.0, 190.0, vFogTop));
    fogFactor = min(fogFactor, mix(thin, 1.0, smoothstep(3600.0, 4700.0, vFogDepth)));
    gl_FragColor.rgb = mix(`);
}

/** What the ground of high country is made of, laid over its grass and before its paths, and then the snow over all. */
export const ROCK = `
        float upright = normalize(vUp).y, bare = smoothstep(0.86, 0.7, upright + (patchy - 0.5) * 0.12);
        bare = max(bare, smoothstep(${TREES[1]}.0, ${SNOW}.0, vHigh + (broad - 0.5) * 120.0) * 0.55);
        float layer = texture2D(map, vec2(vMapUv.x * 0.02 + vMapUv.y * 0.02, vHigh * 0.11)).a, grain = texture2D(cobbleMap, vMapUv * 0.31).a;
        vec3 stoneHue = mix(vec3(0.33, 0.32, 0.31), vec3(0.58, 0.55, 0.51), layer * 0.6 + grain * 0.5) * 0.62;
        turf = mix(turf, stoneHue, bare);`;
export const SNOWS = `
        float snow = smoothstep(${SNOW - 45}.0, ${SNOW + 45}.0, vHigh + (patchy - 0.5) * 110.0) * smoothstep(0.62, 0.8, upright);
        c = mix(c, vec3(0.86, 0.89, 0.93), snow * (1.0 - soil * 0.55));`;

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Ranges {
  /** `tone` is the colour of the bare ground there, and `query` says of which story. */
  constructor(scene, tone, query) {
    Object.assign(this, { scene, tone: new THREE.Color(tone), query, key: null });
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
    // Wherever the real land is already there, the sheet has a hole in it.
    this.pieces = Array.from({ length: PIECES }, () => new THREE.Vector2(AWAY, AWAY));
    this.material.onBeforeCompile = (s) => {
      s.uniforms.pieces = { value: this.pieces };
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vSpot;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvSpot = position;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec3 vSpot; uniform vec2 pieces[${PIECES}];`).replace("#include <map_fragment>", `#include <map_fragment>
        for (int i = 0; i < ${PIECES}; i++) { vec2 d = abs(vSpot.xz - pieces[i]); if (max(d.x, d.x * 0.5 + d.y * 0.8660254) < 249.0) discard; }`);
    };
  }
  /** Which pieces of real land there are now. */
  leaveOut(hexes) { let i = 0; for (const h of hexes) if (i < PIECES) this.pieces[i++].set(...h.centre); while (i < PIECES) this.pieces[i++].set(AWAY, AWAY); }
  /** Fetches the sheet for where the player is, when they have come some way since the last. */
  async see(x, z) {
    const key = `${Math.round(x / SHEET)},${Math.round(z / SHEET)}`; if (key === this.key) return;
    const was = this.key; this.key = key;
    const sheet = await fetch(`/far/${key}${this.query}`).then((r) => (r.ok ? r.json() : null)).catch(() => undefined);
    if (sheet === undefined) { if (this.key === key) this.key = was; return; }
    if (this.key !== key) return;
    if (this.mesh) { this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; }
    if (sheet) this.scene.add((this.mesh = this.#draw(sheet)));
  }
  #draw({ x0, z0, cell, n, h }) {
    const at = [], hue = [], index = [], rock = new THREE.Color("#77736c"), snow = new THREE.Color("#e4e9ef"), c = new THREE.Color(), high = (i, j) => h[Math.max(0, Math.min(n - 1, j)) * n + Math.max(0, Math.min(n - 1, i))];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const y = high(i, j), steep = Math.hypot(high(i + 1, j) - high(i - 1, j), high(i, j + 1) - high(i, j - 1)) / (2 * cell);
      c.copy(this.tone).multiplyScalar(0.62).lerp(rock, Math.max(smooth(0.2, 0.55, steep), smooth(TREES[1], SNOW, y) * 0.6)).lerp(snow, smooth(SNOW - 50, SNOW + 50, y + ((i * 7 + j * 13) % 5) * 12 - 24) * (1 - 0.6 * smooth(0.6, 1.1, steep)));
      at.push(x0 + i * cell, y - 5, z0 + j * cell); hue.push(c.r, c.g, c.b);
      if (i && j) { const d = j * n + i; const [a, b, c2] = [d - n - 1, d - n, d - 1]; if (Math.abs(h[a] - h[d]) < Math.abs(h[b] - h[c2])) index.push(a, c2, d, a, d, b); else index.push(a, c2, b, b, c2, d); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3)); g.setAttribute("color", new THREE.Float32BufferAttribute(hue, 3)); g.setIndex(index); g.computeVertexNormals();
    const m = new THREE.Mesh(g, this.material); m.frustumCulled = false; return m;
  }
}

/** A small fire on the ground: a ring of stones, some wood, and flames that move. */
export class Campfire {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group);
    const stone = new THREE.MeshStandardMaterial({ color: "#6d6963", roughness: 1 }), wood = new THREE.MeshStandardMaterial({ color: "#3a2a1e", roughness: 1 }), flame = new THREE.MeshBasicMaterial({ color: "#ff9a3c", transparent: true, opacity: 0.85, depthWrite: false });
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2, m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.12 + (i % 3) * 0.02), stone); m.position.set(Math.cos(a) * 0.48, 0.05, Math.sin(a) * 0.48); this.group.add(m); }
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.8, 7), wood); m.rotation.set(0, i * 0.8, 1.25); m.position.y = 0.14; this.group.add(m); }
    this.flames = [0, 1, 2].map((i) => { const m = new THREE.Mesh(new THREE.ConeGeometry(0.17 - i * 0.035, 0.6 - i * 0.1, 8), flame); m.position.set(Math.cos(i * 2.1) * 0.09, 0.35, Math.sin(i * 2.1) * 0.09); this.group.add(m); return m; });
    this.light = new THREE.PointLight("#ff9a4a", 0, 18, 1.6); this.light.position.y = 0.7; this.group.add(this.light);
  }
  set(fire, height) { this.group.visible = Boolean(fire); this.light.intensity = 0; if (fire) this.group.position.set(fire.at[0] + 0.9, height(fire.at[0] + 0.9, fire.at[1]), fire.at[1]); }
  flicker(time) { if (!this.group.visible) return; this.light.intensity = 13 + 3 * Math.sin(time * 9) + 2 * Math.sin(time * 23); this.flames.forEach((m, i) => { m.scale.y = 0.9 + 0.25 * Math.sin(time * (8 + i * 3) + i); m.rotation.y = time * (1 + i); }); }
}

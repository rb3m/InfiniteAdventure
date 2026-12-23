// Every surface in the world, computed on the GPU once at start-up. No image files.
// Each recipe paints a seamless tile: colour in rgb, height in a. A second pass turns
// the height into a normal map.

import * as THREE from "three";

const SIZE = 512;
const RECIPES = ["mud", "peat", "cobble", "brick", "ashlar", "plaster", "timber", "thatch", "slate", "iron", "cloth", "grass", "water", "copper", "soot"];
// How rough each is when dry, and how deep its relief reads.
const FINISH = {
  mud: [0.95, 5], peat: [1, 5], cobble: [0.85, 6], brick: [0.92, 4], ashlar: [0.9, 3], plaster: [0.95, 1.5],
  timber: [0.85, 2.5], thatch: [1, 5], slate: [0.7, 3], iron: [0.6, 2], cloth: [1, 1.5], grass: [1, 5], water: [0.06, 1.2],
  copper: [0.5, 2], soot: [1, 3],
};

const VERTEX = "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

const PAINT = /* glsl */ `
varying vec2 vUv;
uniform int recipe; uniform float wear, wet, seed;

float hash(ivec2 p, ivec2 period, float salt) {
  p = ((p % period) + period) % period;
  uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u + uint(salt + seed) * 2246822519u;
  h = (h ^ (h >> 13)) * 1274126177u; h = (h ^ (h >> 16)) * 2654435761u;
  return float((h ^ (h >> 15)) >> 8) / 16777216.0;
}
float noise(vec2 uv, vec2 cells, float salt) {
  vec2 p = uv * cells, f = fract(p); ivec2 i = ivec2(floor(p)), n = ivec2(cells);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i, n, salt), hash(i + ivec2(1, 0), n, salt), f.x),
             mix(hash(i + ivec2(0, 1), n, salt), hash(i + ivec2(1, 1), n, salt), f.x), f.y);
}
// Turns and shrinks each layer so the grid never lines up. Whole numbers keep the tile seamless.
const mat2 TURN = mat2(2.0, -1.0, 1.0, 2.0);
float fbm(vec2 uv, vec2 cells, float salt) {
  float sum = 0.0, w = 0.5;
  for (int i = 0; i < 5; i++) { sum += w * noise(uv, cells, salt + float(i) * 17.0); uv = TURN * uv; w *= 0.5; }
  return sum / 0.97;
}
// Cells: distance to the nearest point, to the nearest border, and a random number per cell.
vec3 cells(vec2 uv, vec2 count, float salt) {
  vec2 p = uv * count; ivec2 i = ivec2(floor(p)), n = ivec2(count); vec2 f = fract(p);
  float a = 9.0, b = 9.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 o = ivec2(x, y);
    vec2 q = vec2(o) + 0.15 + 0.7 * vec2(hash(i + o, n, salt), hash(i + o, n, salt + 5.0)) - f;
    float d = length(q);
    if (d < a) { b = a; a = d; id = hash(i + o, n, salt + 9.0); } else b = min(b, d);
  }
  return vec3(a, b - a, id);
}
// Courses of blocks: x = distance to the joint, y = random per block.
vec2 courses(vec2 uv, vec2 count, float joint, float salt) {
  vec2 p = uv * count; float row = floor(p.y); p.x += 0.5 * mod(row, 2.0);
  vec2 f = fract(p), e = min(f, 1.0 - f) / count;
  float rough = (fbm(uv, vec2(24.0), salt + 3.0) - 0.5) * joint * 1.6;
  return vec2(smoothstep(joint * 0.5, joint * 1.6, min(e.x, e.y) + rough), hash(ivec2(floor(p.x), row), ivec2(count), salt));
}

void main() {
  vec2 uv = vUv; vec3 c = vec3(0.5); float h = 0.5;
  float grime = fbm(uv, vec2(4.0), 90.0), fine = fbm(uv, vec2(12.0), 91.0);

  if (recipe == 0) {                                   // mud
    vec3 stones = cells(uv, vec2(18.0), 1.0);
    float ruts = fbm(uv, vec2(6.0), 2.0);
    float stone = smoothstep(0.24, 0.12, stones.x) * step(0.72, stones.z);
    h = ruts * 0.75 + fine * 0.2 + stone * 0.2;
    c = mix(vec3(0.050, 0.033, 0.020), vec3(0.150, 0.105, 0.066), ruts * 0.8 + fine * 0.3);
    c = mix(c, vec3(0.19, 0.17, 0.145), stone);
  } else if (recipe == 1) {                            // peat
    float fibre = noise(uv + 0.02 * grime, vec2(90.0, 14.0), 3.0) * 0.5 + noise(uv, vec2(14.0, 80.0), 4.0) * 0.5;
    h = grime * 0.6 + fibre * 0.35;
    c = mix(vec3(0.022, 0.017, 0.012), vec3(0.085, 0.062, 0.038), h);
  } else if (recipe == 2) {                            // cobble
    vec3 k = cells(uv, vec2(9.0), 5.0);
    float edge = smoothstep(0.03, 0.22, k.y);
    h = edge * (0.95 - k.x * 0.55) + fine * 0.08;
    c = mix(vec3(0.045, 0.036, 0.026), mix(vec3(0.14, 0.135, 0.125), vec3(0.25, 0.23, 0.20), k.z), edge) * (0.75 + fine * 0.5);
  } else if (recipe == 3) {                            // brick
    vec2 b = courses(uv, vec2(8.0, 24.0), 0.005, 6.0);
    h = b.x * (0.75 + b.y * 0.15) + fine * 0.15;
    vec3 clay = mix(vec3(0.20, 0.070, 0.040), vec3(0.33, 0.15, 0.085), b.y);
    clay = mix(clay, vec3(0.075, 0.050, 0.045), step(0.86, b.y));
    c = mix(vec3(0.17, 0.155, 0.13), clay, b.x) * (0.65 + fine * 0.7);
  } else if (recipe == 4) {                            // ashlar
    vec2 b = courses(uv, vec2(4.0, 8.0), 0.006, 7.0);
    h = b.x * 0.8 + fine * 0.2;
    c = mix(vec3(0.11, 0.10, 0.085), mix(vec3(0.27, 0.25, 0.21), vec3(0.37, 0.34, 0.28), b.y), b.x) * (0.75 + fine * 0.5);
  } else if (recipe == 5) {                            // plaster
    float crack = smoothstep(0.02, 0.0, abs(fbm(uv, vec2(3.0), 8.0) - 0.5)) * wear;
    h = 0.6 + fine * 0.25 - crack * 0.5;
    c = mix(vec3(0.44, 0.36, 0.25), vec3(0.62, 0.54, 0.40), grime) * (0.85 + fine * 0.25) * (1.0 - crack * 0.6);
    c = mix(c, vec3(0.20, 0.13, 0.07), smoothstep(0.52, 0.8, fbm(uv, vec2(3.0), 9.0)) * wear);
  } else if (recipe == 6) {                            // timber: boards run along v
    float n = 6.0, board = floor(uv.x * n), f = fract(uv.x * n);
    float tone = hash(ivec2(int(board), 0), ivec2(6, 1), 10.0);
    float gap = smoothstep(0.0, 0.05, min(f, 1.0 - f));
    vec2 g = vec2(uv.x + tone, uv.y + tone);
    float grain = noise(g + vec2(0.015 * noise(g, vec2(6.0, 4.0), 11.0), 0.0), vec2(120.0, 5.0), 12.0) * 0.6
                + noise(g, vec2(240.0, 12.0), 13.0) * 0.4;
    h = gap * (0.6 + grain * 0.35 + tone * 0.1);
    c = mix(vec3(0.075, 0.042, 0.022), vec3(0.25, 0.155, 0.085), grain * 0.75 + tone * 0.35);
    c = mix(c, vec3(dot(c, vec3(0.4))) * vec3(1.15, 1.1, 1.05), wear * 0.55) * (0.25 + 0.75 * gap);
  } else if (recipe == 7) {                            // thatch: straw runs along v
    float layer = fract(uv.y * 5.0 + 0.25 * noise(uv, vec2(20.0, 5.0), 14.0));
    float straw = noise(uv, vec2(180.0, 10.0), 15.0) * 0.6 + noise(uv, vec2(90.0, 6.0), 16.0) * 0.4;
    h = straw * 0.6 + layer * 0.4;
    c = mix(vec3(0.075, 0.055, 0.030), vec3(0.32, 0.245, 0.13), straw) * (0.5 + 0.6 * layer);
    c = mix(c, vec3(0.055, 0.075, 0.028), smoothstep(0.5, 0.75, grime) * wear * 0.8);
  } else if (recipe == 8) {                            // slate
    vec2 b = courses(uv, vec2(8.0, 12.0), 0.004, 18.0);
    h = b.x * (0.4 + 0.5 * fract(uv.y * 12.0)) + fine * 0.1;
    c = mix(vec3(0.065, 0.075, 0.085), vec3(0.14, 0.15, 0.17), b.y) * (0.3 + 0.7 * b.x);
  } else if (recipe == 9) {                            // iron
    float rust = smoothstep(0.62 - wear * 0.35, 0.72, fbm(uv, vec2(7.0), 19.0));
    h = 0.5 + rust * 0.3 * fine + fine * 0.1;
    c = mix(vec3(0.045, 0.045, 0.05), mix(vec3(0.13, 0.045, 0.016), vec3(0.25, 0.10, 0.035), fine), rust);
  } else if (recipe == 10) {                           // cloth: pale, so it can be tinted
    vec2 w = sin(uv * 6.28318 * 64.0);
    h = 0.5 + 0.25 * w.x * w.y + 0.2 * fine;
    c = vec3(0.62) * (0.7 + 0.3 * h) * (0.75 + 0.45 * grime);
  } else if (recipe == 11) {                           // grass, in winter
    float blade = noise(uv + 0.04 * vec2(grime, fine), vec2(110.0, 26.0), 20.0) * 0.6 + noise(uv, vec2(40.0, 130.0), 21.0) * 0.4;
    h = blade * 0.6 + grime * 0.4;
    c = mix(vec3(0.030, 0.036, 0.016), vec3(0.17, 0.155, 0.070), blade * 0.7 + grime * 0.35);
    c = mix(c, vec3(0.30, 0.31, 0.30), smoothstep(0.58, 0.85, blade) * 0.25);
  } else if (recipe == 13) {                           // copper
    float green = smoothstep(0.6 - wear * 0.3, 0.75, fbm(uv, vec2(6.0), 24.0));
    h = 0.5 + green * 0.25 * fine;
    c = mix(vec3(0.30, 0.115, 0.05) * (0.6 + 0.6 * grime), vec3(0.09, 0.22, 0.17), green);
  } else if (recipe == 14) {                           // soot
    h = grime * 0.6 + fine * 0.4;
    c = mix(vec3(0.010), vec3(0.055, 0.050, 0.046), h);
  } else {                                             // water: only its ripples matter
    h = fbm(uv, vec2(5.0), 22.0) * 0.7 + fbm(uv, vec2(12.0), 23.0) * 0.3;
    c = vec3(0.018, 0.022, 0.018);
  }
  c *= mix(1.0, 0.55 + 0.75 * grime, wear) * mix(1.0, 0.62, wet);
  gl_FragColor = vec4(max(c, 0.0), h);
}`;

const NORMAL = /* glsl */ `
varying vec2 vUv; uniform sampler2D tile; uniform float depth;
void main() {
  float e = 1.0 / ${SIZE}.0;
  float x = texture2D(tile, vUv - vec2(e, 0.0)).a - texture2D(tile, vUv + vec2(e, 0.0)).a;
  float y = texture2D(tile, vUv - vec2(0.0, e)).a - texture2D(tile, vUv + vec2(0.0, e)).a;
  gl_FragColor = vec4(normalize(vec3(x * depth, y * depth, 1.0)) * 0.5 + 0.5, 1.0);
}`;

export class Materials {
  #renderer; #cache = new Map(); #tiles = new Map(); #quad; #camera = new THREE.Camera(); #seed;

  constructor(renderer, seed) {
    this.#renderer = renderer;
    this.#seed = seed % 1000;
    this.#quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.#quad.frustumCulled = false;
  }

  get tileCount() { return this.#tiles.size; }

  #draw(fragmentShader, uniforms, type) {
    const target = new THREE.WebGLRenderTarget(SIZE, SIZE, {
      type, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8,
    });
    const shader = new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false });
    this.#quad.material = shader;
    this.#renderer.setRenderTarget(target);
    this.#renderer.render(this.#quad, this.#camera);
    this.#renderer.setRenderTarget(null);
    shader.dispose();
    return target.texture;
  }

  /** The colour and normal tiles for a surface. Wear and wetness are rounded so tiles get shared. */
  tile(name, wear = 0.5, wet = 0.5) {
    [wear, wet] = [wear, wet].map((v) => Math.round(v * 4) / 4);
    const key = `${name}/${wear}/${wet}`;
    if (!this.#tiles.has(key)) {
      const map = this.#draw(PAINT, {
        recipe: { value: RECIPES.indexOf(name) }, wear: { value: wear }, wet: { value: wet }, seed: { value: this.#seed },
      }, THREE.HalfFloatType);
      const normalMap = this.#draw(NORMAL, { tile: { value: map }, depth: { value: FINISH[name][1] } }, THREE.UnsignedByteType);
      this.#tiles.set(key, { map, normalMap, roughness: FINISH[name][0] * (1 - 0.45 * wet), key });
    }
    return this.#tiles.get(key);
  }

  surface(name, wear, wet) {
    const { map, normalMap, roughness, key } = this.tile(name, wear, wet);
    if (!this.#cache.has(key)) {
      this.#cache.set(key, new THREE.MeshStandardMaterial({
        map, normalMap, roughness, metalness: name === "iron" || name === "copper" ? 0.5 : 0, vertexColors: true, side: THREE.DoubleSide,
      }));
    }
    return this.#cache.get(key);
  }

  /** The ground: up to three surfaces mixed by a weight stored on each vertex. */
  ground(tiles) {
    const [a, b, c] = [tiles[0], tiles[1] ?? tiles[0], tiles[2] ?? tiles[0]];
    const material = new THREE.MeshStandardMaterial({ map: a.map, normalMap: a.normalMap, roughness: 0.8 });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, {
        mapB: { value: b.map }, mapC: { value: c.map },
        rough: { value: new THREE.Vector3(a.roughness, b.roughness, c.roughness) },
      });
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec3 blend; varying vec3 vBlend;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBlend = blend;");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D mapB, mapC; uniform vec3 rough; varying vec3 vBlend; vec3 mixBy;")
        .replace("#include <map_fragment>", `
          vec4 ta = texture2D(map, vMapUv), tb = texture2D(mapB, vMapUv), tc = texture2D(mapC, vMapUv);
          mixBy = vBlend * (0.25 + vec3(ta.a, tb.a, tc.a)); mixBy = mixBy * mixBy * mixBy;
          mixBy /= max(dot(mixBy, vec3(1.0)), 1e-5);
          float broad = texture2D(map, vMapUv * 0.13).a;
          diffuseColor.rgb *= (ta.rgb * mixBy.x + tb.rgb * mixBy.y + tc.rgb * mixBy.z) * (0.6 + 0.9 * broad);`)
        .replace("#include <roughnessmap_fragment>", "float roughnessFactor = dot(rough, mixBy);");
    };
    return material;
  }

  water() {
    const { normalMap } = this.tile("water", 0, 0);
    const material = new THREE.MeshStandardMaterial({
      color: 0x0d1210, roughness: 0.08, normalMap, normalScale: new THREE.Vector2(0.5, 0.5), transparent: true, opacity: 0.84,
    });
    return material;
  }
}

// Sky, sun, mist and drizzle, all following the game's clock.
import * as THREE from "three";
import { clamp } from "./random.js";

const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), clamp(t, 0, 1));
// Hour, sky low down, sky high up, sun colour, sun strength, fill light, haze, exposure.
const HOURS = [
  [0, "#141a26", "#070a12", "#7f95c0", 0.3, 0.32, 0.016, 1.5], [5, "#2a3242", "#111826", "#8ea4c4", 0.35, 0.4, 0.018, 1.45], [7, "#c3b4a0", "#7e92a4", "#ffc890", 1.7, 0.9, 0.014, 1.1],
  [10, "#c9cfc6", "#8ba0ae", "#fff0d6", 2.7, 1.25, 0.0085, 1], [15, "#c9cbbd", "#879cab", "#ffe9c4", 2.7, 1.2, 0.0085, 1], [18, "#d3a67c", "#6f7f96", "#ffa860", 2, 0.85, 0.012, 1.1],
  [20, "#3c3d50", "#1a2032", "#8c98c4", 0.4, 0.42, 0.016, 1.4], [24, "#141a26", "#070a12", "#7f95c0", 0.3, 0.32, 0.016, 1.5],
];

export class Weather {
  constructor(scene, renderer) {
    Object.assign(this, { scene, renderer });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { low: { value: new THREE.Color() }, high: { value: new THREE.Color() }, sun: { value: new THREE.Color() }, way: { value: new THREE.Vector3() }, t: { value: 0 } },
      vertexShader: "varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `varying vec3 d; uniform vec3 low, high, sun, way; uniform float t;
        float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() { vec3 v = normalize(d); float up = max(v.y, 0.0); vec3 c = mix(low, high, smoothstep(0.02, 0.6, up));
          vec2 p = v.xz / (up + 0.22) * 1.6 + t * 0.004; float cloud = n(p) * 0.5 + n(p * 2.1) * 0.3 + n(p * 4.3) * 0.2;
          c = mix(c, mix(low * 0.72, low * 1.12, n(p * 1.7 + 3.0)), smoothstep(0.38, 0.75, cloud) * smoothstep(0.03, 0.3, up) * 0.75);
          c += sun * pow(max(dot(v, way), 0.0), 9.0) * 0.16; gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.sky.frustumCulled = false;
    this.sun = new THREE.DirectionalLight("#fff", 1); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -38, right: 38, top: 38, bottom: -38, near: 1, far: 160 }); this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.05;
    this.fill = new THREE.HemisphereLight("#fff", "#fff", 1);
    scene.fog = new THREE.FogExp2(0, 0.01);
    const n = 900, at = new Float32Array(n * 6);
    for (let i = 0; i < n; i++) { const x = (Math.random() - 0.5) * 24, y = Math.random() * 11, z = (Math.random() - 0.5) * 24; at.set([x, y, z, x + 0.015, y - 0.28, z], i * 6); }
    const rain = new THREE.BufferGeometry(); rain.setAttribute("position", new THREE.BufferAttribute(at, 3));
    this.rain = new THREE.LineSegments(rain, new THREE.LineBasicMaterial({ color: "#cfd8dc", transparent: true, opacity: 0.2 })); this.rain.frustumCulled = false;
    scene.add(this.sky, this.sun, this.sun.target, this.fill, this.rain);
  }

  /** Lamps under a roof: brighter by day, turned down by night, and the dark at the end of the hall. */
  #lamps(hour, { light, air }) {
    const t = clamp((Math.min(hour - 5.5, 21 - hour)) / 1.5, 0, 1), dark = new THREE.Color(air), lamp = new THREE.Color(light), u = this.sky.material.uniforms;
    Object.assign(this, { hour, exposure: 1.25 - 0.15 * t, isDark: t < 0.3, way: new THREE.Vector3(0.22, 1, 0.16).normalize() });
    for (const k of ["low", "high"]) u[k].value.copy(dark); u.sun.value.set(0); u.way.value.copy(this.way);
    this.sun.color.copy(lamp); this.sun.intensity = 0.35 + 0.95 * t; this.fill.color.copy(lamp).lerp(new THREE.Color("#ffffff"), 0.4); this.fill.groundColor.copy(lamp).multiplyScalar(0.4); this.fill.intensity = 0.7 + 1.35 * t;
    this.scene.fog.color.copy(dark); this.scene.fog.density = 0.013 + 0.006 * (1 - t); this.rain.visible = false;
  }

  set(hour, words) {
    if (this.closed) return this.#lamps(hour, this.closed);
    const i = HOURS.findIndex((h) => h[0] > hour), b = HOURS[i < 0 ? HOURS.length - 1 : i], a = HOURS[(i < 0 ? HOURS.length - 1 : i) - 1], t = (hour - a[0]) / (b[0] - a[0]), num = (k) => a[k] + (b[k] - a[k]) * t;
    const isWet = /drizzle|rain|mist/i.test(words), isFoggy = /fog/i.test(words), low = mix(a[1], b[1], t), dull = isFoggy || isWet ? 0.62 : 1;
    this.hour = hour; this.exposure = num(7);
    const u = this.sky.material.uniforms; u.low.value.copy(low); u.high.value.copy(mix(a[2], b[2], t)).lerp(low, isFoggy ? 0.8 : 0.25); u.sun.value.copy(mix(a[3], b[3], t)).multiplyScalar(isFoggy ? 0.3 : 1);
    this.sun.color.copy(mix(a[3], b[3], t)); this.sun.intensity = num(4) * dull;
    this.fill.color.copy(mix(a[2], b[2], t)).lerp(new THREE.Color("#ffffff"), 0.45); this.fill.groundColor.set("#565742"); this.fill.intensity = num(5) * 1.7;
    this.scene.fog.color.copy(low); this.scene.fog.density = num(6) * (isFoggy ? 2.2 : 1);
    this.rain.visible = isWet;
    const swing = clamp((hour - 6) / 12.5, 0.06, 0.94) * Math.PI; // by night the moon takes the evening's place
    this.way = new THREE.Vector3(Math.cos(swing), Math.sin(swing) * 0.72 + 0.2, 0.55).normalize(); u.way.value.copy(this.way);
    this.isDark = hour < 6.5 || hour >= 19.5;
  }

  update(eye, time, dt) {
    this.sky.position.copy(eye); this.sky.material.uniforms.t.value = time;
    // Moved in whole steps, so that shadows do not shimmer as one walks.
    const x = Math.round(eye.x / 3) * 3, z = Math.round(eye.z / 3) * 3, y = Math.round(eye.y / 3) * 3 - 1.5;
    this.sun.target.position.set(x, y, z); this.sun.position.set(x, y, z).addScaledVector(this.way, 75);
    this.rain.position.set(eye.x, eye.y - 5 - ((time * 7) % 1.8), eye.z);
  }
}

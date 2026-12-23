// Turns primitives into a few merged meshes, one per surface.

import * as THREE from "three";

const GRAINED = new Set(["timber", "thatch", "cloth"]);
const WHITE = new THREE.Color(1, 1, 1);

/** Texture coordinates in metres, projected from whichever way each face looks. */
function project(geometry, surface, scale) {
  const { position, normal } = geometry.attributes;
  geometry.computeBoundingBox();
  const size = geometry.boundingBox.getSize(new THREE.Vector3()).toArray();
  const long = size.indexOf(Math.max(...size));
  const uv = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i += 3) {
    const n = [0, 1, 2].map((axis) => Math.abs(normal.getComponent(i, axis) + normal.getComponent(i + 1, axis) + normal.getComponent(i + 2, axis)));
    const facing = n.indexOf(Math.max(...n));
    let [u, v] = [[2, 1], [0, 2], [0, 1]][facing];
    // Grain follows the length of the piece; courses always lie flat.
    if (GRAINED.has(surface) && u === long) [u, v] = [v, u];
    for (let k = i; k < i + 3; k++) {
      uv[k * 2] = position.getComponent(k, u) * scale;
      uv[k * 2 + 1] = position.getComponent(k, v) * scale;
    }
  }
  geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}

export class Batch {
  #parts = new Map();
  constructor(surfaceFor) { this.surfaceFor = surfaceFor; this.origin = new THREE.Matrix4(); }

  /** Where the next pieces are measured from. */
  at(x, y, z, yaw = 0, size = 1) {
    this.origin.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(size, size, size));
    return this;
  }

  add(geometry, surface, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, tint = WHITE, scale = 0.5, flat = false } = {}) {
    let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    g.scale(sx, sy, sz);
    if (flat) { g.deleteAttribute("normal"); g.computeVertexNormals(); }
    project(g, surface, scale);
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    g.applyMatrix4(this.origin);
    const colour = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colour.length; i += 3) tint.toArray(colour, i);
    g.setAttribute("color", new THREE.BufferAttribute(colour, 3));
    if (!this.#parts.has(surface)) this.#parts.set(surface, []);
    this.#parts.get(surface).push(g);
    return this;
  }

  box(surface, w, h, d, options = {}) { return this.add(new THREE.BoxGeometry(w, h, d), surface, options); }
  tube(surface, top, bottom, h, options = {}) { return this.add(new THREE.CylinderGeometry(top, bottom, h, options.sides ?? 10, 1), surface, options); }
  ball(surface, r, options = {}) { return this.add(new THREE.IcosahedronGeometry(r, options.detail ?? 1), surface, options); }

  /** Thin tapering blades, each given as [base, middle, tip, width]. */
  blades(surface, blades, tint) {
    const points = [], normals = [];
    for (const [a, b, c, width] of blades) {
      const dx = c[0] - a[0], dz = c[2] - a[2], len = Math.hypot(dx, dz) || 1;
      const [ox, oz] = [(-dz / len) * width, (dx / len) * width];
      const l = (p, k) => [p[0] - ox * k, p[1], p[2] - oz * k], r = (p, k) => [p[0] + ox * k, p[1], p[2] + oz * k];
      for (const p of [l(a, 1), r(a, 1), r(b, 0.8), l(a, 1), r(b, 0.8), l(b, 0.8), l(b, 0.8), r(b, 0.8), c]) {
        points.push(...p); normals.push(0, 1, 0);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    return this.add(g, surface, { tint });
  }

  meshes() {
    return [...this.#parts].map(([surface, parts]) => {
      const merged = new THREE.BufferGeometry();
      for (const [name, width] of [["position", 3], ["normal", 3], ["uv", 2], ["color", 3]]) {
        const all = new Float32Array(parts.reduce((n, g) => n + g.attributes[name].array.length, 0));
        let at = 0;
        for (const g of parts) { all.set(g.attributes[name].array, at); at += g.attributes[name].array.length; }
        merged.setAttribute(name, new THREE.BufferAttribute(all, width));
      }
      const mesh = new THREE.Mesh(merged, this.surfaceFor(surface));
      mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    });
  }
}

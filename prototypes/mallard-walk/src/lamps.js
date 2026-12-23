// A city has more lamps than a graphics card has patience. Every flame burns, but only
// the nearest few cast light; a lamp fades in before it takes a slot and out before it gives one up.

import * as THREE from "three";
import { smoothstep } from "./random.js";

const SLOTS = 7;
const NEAR = 14, FAR = 24;
const FLAME = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.05, 0.25) });

export class Lamps {
  #lamps = []; #slots;

  constructor(lamps, scene) {
    this.scene = scene;
    // Never fewer slots later: the shaders are built for this many lights.
    this.#slots = Array.from({ length: Math.min(SLOTS, lamps.length) }, () => {
      const light = new THREE.PointLight("#ffffff", 0, 10, 1.8);
      // Walls must stop it. Little nearby moves, so the shadow is drawn only when the light does.
      light.castShadow = true;
      light.shadow.mapSize.set(512, 512);
      light.shadow.camera.near = 0.2;
      light.shadow.bias = -0.004;
      light.shadow.autoUpdate = false;
      scene.add(light);
      return { light, lamp: null };
    });
    this.replace(lamps);
  }

  /** Starts again with a different set of lamps, as after one is lit or put out. */
  replace(lamps) {
    for (const { fire } of this.#lamps) { fire.removeFromParent(); fire.geometry.dispose(); }
    for (const slot of this.#slots) slot.lamp = null;
    this.#lamps = lamps.map((lamp) => {
      const { x, y, z, flame } = lamp, fire = new THREE.Mesh(new THREE.ConeGeometry(flame, flame * 2.4, 6), FLAME);
      fire.position.set(x, y - (flame > 0.1 ? 0.15 : 0.03), z);
      this.scene.add(fire);
      return { ...lamp, fire, phase: x * 7 + z, slot: null };
    });
  }

  redrawShadows() { for (const { light } of this.#slots) light.shadow.needsUpdate = true; }

  get count() { return this.#lamps.length; }

  update(eye, time) {
    for (const lamp of this.#lamps) lamp.distance = Math.hypot(lamp.x - eye.x, (lamp.y - eye.y) * 2, lamp.z - eye.z);
    const nearest = [...this.#lamps].sort((a, b) => a.distance - b.distance).slice(0, this.#slots.length);
    // The lamp just outside the chosen few sets how early the last of them must have faded.
    const next = this.#lamps.length > nearest.length ? Math.min(...this.#lamps.filter((l) => !nearest.includes(l)).map((l) => l.distance)) : Infinity;

    for (const slot of this.#slots) if (slot.lamp && !nearest.includes(slot.lamp)) { slot.lamp.slot = null; slot.lamp = null; }
    for (const lamp of nearest) {
      if (lamp.slot) continue;
      lamp.slot = this.#slots.find((slot) => !slot.lamp);
      lamp.slot.lamp = lamp;
      const { light } = lamp.slot;
      light.position.set(lamp.x, lamp.y, lamp.z);
      light.color.set(lamp.colour);
      light.distance = lamp.reach;
      light.shadow.needsUpdate = true;
    }
    for (const { light, lamp } of this.#slots) {
      if (!lamp) { light.intensity = 0; continue; }
      const flicker = 0.85 + 0.1 * Math.sin(time * 9 + lamp.phase) + 0.08 * Math.sin(time * 23 + lamp.phase * 2);
      const far = Math.min(FAR, next), fade = next === Infinity ? 1 : 1 - smoothstep(Math.min(NEAR, far * 0.75), far, lamp.distance);
      light.intensity = lamp.power * flicker * fade;
      lamp.fire.scale.set(1, 0.8 + flicker * 0.35, 1);
    }
  }
}

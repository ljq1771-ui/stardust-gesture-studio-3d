import * as THREE from 'three';
import type { ShapeId } from '../types';

export interface ShapeGeometryData {
  positions: Float32Array;
  colors: Float32Array;
  /**
   * Per-particle semantic metadata used in vertex shader for living motion:
   * - meta[i*3 + 0]: semantic group (e.g. butterfly wing side: -1 left, +1 right, 0 body; saturn ring flag)
   * - meta[i*3 + 1]: radial distance / wing span factor [0..1]
   * - meta[i*3 + 2]: per-particle random phase [0..1]
   */
  meta: Float32Array;
}

/** Deterministic PRNG (Mulberry32) so shapes stay crisp and reproducible */
function createRng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function setColor(
  colors: Float32Array,
  idx: number,
  r: number,
  g: number,
  b: number,
) {
  colors[idx * 3] = r;
  colors[idx * 3 + 1] = g;
  colors[idx * 3 + 2] = b;
}

function setVec3(
  arr: Float32Array,
  idx: number,
  x: number,
  y: number,
  z: number,
) {
  arr[idx * 3] = x;
  arr[idx * 3 + 1] = y;
  arr[idx * 3 + 2] = z;
}

const tmpColor = new THREE.Color();

function generateTree(count: number): ShapeGeometryData {
  const rand = createRng(101);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const meta = new Float32Array(count * 3);

  const height = 14.5;
  const maxRadius = 5.6;
  const yOffset = -6.8;

  for (let i = 0; i < count; i++) {
    const phase = rand();
    const role = rand();

    if (role < 0.12) {
      // Spiral golden light garland wrapping around the tree
      const t = rand();
      const angle = t * Math.PI * 2 * 5.2 + (rand() - 0.5) * 0.18;
      const r = (1 - t) * maxRadius * 1.03 + 0.15 + (rand() - 0.5) * 0.14;
      const y = yOffset + t * height + (rand() - 0.5) * 0.12;
      setVec3(positions, i, Math.cos(angle) * r, y, Math.sin(angle) * r);
      tmpColor.setHSL(0.11 + rand() * 0.04, 0.96, 0.68 + rand() * 0.22);
      setColor(colors, i, tmpColor.r, tmpColor.g, tmpColor.b);
      setVec3(meta, i, 1.0, t, phase);
    } else if (role < 0.16) {
      // Glowing warm trunk base
      const t = rand();
      const angle = rand() * Math.PI * 2;
      const r = (0.35 + rand() * 0.45) * (1 - t * 0.35);
      const y = yOffset - 0.7 + t * 2.4;
      setVec3(positions, i, Math.cos(angle) * r, y, Math.sin(angle) * r);
      tmpColor.setHSL(0.08, 0.65, 0.34 + rand() * 0.16);
      setColor(colors, i, tmpColor.r, tmpColor.g, tmpColor.b);
      setVec3(meta, i, 0.0, 0.2, phase);
    } else {
      // Layered scalloped pine cone foliage
      const u = 1 - Math.sqrt(rand()); // surface-area weighted
      const y = yOffset + u * height;
      const tierWave = 1 + 0.11 * Math.sin(u * Math.PI * 13);
      const shell = 0.32 + 0.68 * Math.sqrt(rand());
      const r = (1 - u * 0.96) * maxRadius * tierWave * shell;
      const angle = rand() * Math.PI * 2;

      setVec3(positions, i, Math.cos(angle) * r, y, Math.sin(angle) * r);

      const sparkle = rand();
      if (sparkle > 0.92) {
        // Fairy lights (warm gold / ruby / cyan-white)
        const pick = rand();
        if (pick < 0.5) tmpColor.set('#ffe48a');
        else if (pick < 0.8) tmpColor.set('#ff6b8b');
        else tmpColor.set('#9ef0ff');
      } else {
        // Lush emerald-pine gradient with frosty tips
        const hue = 0.37 + (1 - u) * 0.06 + (rand() - 0.5) * 0.04;
        const sat = 0.68 + rand() * 0.22;
        const light = 0.32 + u * 0.26 + shell * 0.14;
        tmpColor.setHSL(hue, sat, Math.min(0.85, light));
      }
      setColor(colors, i, tmpColor.r, tmpColor.g, tmpColor.b);
      setVec3(meta, i, 0.0, shell, phase);
    }
  }

  return { positions, colors, meta };
}

function generateButterfly(count: number): ShapeGeometryData {
  const rand = createRng(202);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const meta = new Float32Array(count * 3);

  const scale = 2.15;

  for (let i = 0; i < count; i++) {
    const phase = rand();
    const role = rand();

    if (role < 0.07) {
      // Slender glowing thorax + abdomen along Y axis
      const t = rand() * 2 - 1; // -1..1
      const bodyRadius = (1 - Math.abs(t) * 0.65) * 0.28 * (t > 0.15 && t < 0.55 ? 1.35 : 1.0);
      const ang = rand() * Math.PI * 2;
      const r = bodyRadius * Math.sqrt(rand());
      const x = Math.cos(ang) * r;
      const y = t * 2.55;
      const z = Math.sin(ang) * r * 0.85;
      setVec3(positions, i, x, y, z);
      tmpColor.setHSL(0.12 + rand() * 0.05, 0.9, 0.72 + rand() * 0.2);
      setColor(colors, i, tmpColor.r, tmpColor.g, tmpColor.b);
      setVec3(meta, i, 0.0, 0.0, phase);
    } else if (role < 0.1) {
      // Two delicate curved antennae
      const side = rand() < 0.5 ? -1 : 1;
      const t = rand();
      const x = side * (0.14 + Math.pow(t, 1.3) * 1.15);
      const y = 2.4 + t * 1.9 + Math.sin(t * Math.PI) * 0.22;
      const z = Math.sin(t * Math.PI * 0.8) * 0.45 + (rand() - 0.5) * 0.06;
      setVec3(positions, i, x, y, z);
      tmpColor.set('#ffe79a');
      setColor(colors, i, tmpColor.r, tmpColor.g, tmpColor.b);
      setVec3(meta, i, 0.0, 0.1, phase);
    } else {
      // Classic Temple H. Fay parametric butterfly curve filled with 3D wing volume
      // t in [0, PI] covers the right half cleanly; mirror for perfect symmetry!
      const side = rand() < 0.5 ? 1 : -1;
      const theta = rand() * Math.PI;
      const rCurve =
        Math.exp(Math.cos(theta)) -
        2.0 * Math.cos(4.0 * theta) +
        Math.pow(Math.sin(theta / 12.0), 5.0);

      // Bias fill toward outer veins and sparkling rim for razor-sharp silhouette
      const edgeBias = rand() < 0.24 ? 0.93 + rand() * 0.07 : Math.pow(rand(), 0.58);
      const r = Math.abs(rCurve) * edgeBias * scale;

      const wx = Math.sin(theta) * r; // positive outward span
      const wy = Math.cos(theta) * r + 0.35;

      // Subtle 3D dihedral camber along wing span so wings feel sculptural
      const spanNorm = Math.min(1, wx / (scale * 3.8));
      const wz =
        Math.sin(spanNorm * Math.PI) * 0.55 -
        Math.cos(theta * 2) * 0.25 +
        (rand() - 0.5) * 0.18;

      setVec3(positions, i, side * wx, wy, wz);

      // Morpho butterfly iridescent palette:
      // Inner core: electric sapphire & cyan; mid-wing: royal violet-blue;
      // outer border: luminous gold & starlight magenta spots
      if (edgeBias > 0.91) {
        if (rand() < 0.55) {
          tmpColor.set('#ffe499'); // golden wing lace
        } else {
          tmpColor.set('#ff8ce6'); // iridescent magenta rim
        }
      } else {
        const veinPattern = Math.abs(Math.sin(theta * 7.0 + spanNorm * 4.0));
        const hue = 0.53 + spanNorm * 0.18 + (wy < 0 ? 0.06 : 0) + (rand() - 0.5) * 0.03;
        const sat = 0.85 + veinPattern * 0.12;
        const light = 0.44 + (1 - spanNorm) * 0.22 + (veinPattern > 0.88 ? 0.18 : 0);
        tmpColor.setHSL(hue % 1, sat, Math.min(0.9, light));
      }
      setColor(colors, i, tmpColor.r, tmpColor.g, tmpColor.b);
      // meta.x = side (-1 left, +1 right), meta.y = spanNorm [0..1]
      setVec3(meta, i, side, spanNorm, phase);
    }
  }

  return { positions, colors, meta };
}

function generateHeart(count: number): ShapeGeometryData {
  const rand = createRng(303);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const meta = new Float32Array(count * 3);

  // 100% pure-particle SOLID volumetric 3D heart (Taubin algebraic heart interior):
  // (x^2 + 9/4 * z^2 + y^2 - 1)^3 - x^2 * y^3 - 9/80 * z^2 * y^3 <= 0
  // Every single particle fills the solid volume uniformly with zero hollow center!
  const scale = 4.65;
  let i = 0;

  while (i < count) {
    const x = (rand() * 2 - 1) * 1.28;
    const y = (rand() * 2 - 1) * 1.25 + 0.1;
    const z = (rand() * 2 - 1) * 0.85;

    const a = x * x + (9 / 4) * z * z + y * y - 1;
    const val = a * a * a - x * x * y * y * y - (9 / 80) * z * z * y * y * y;

    if (val > 0) continue;

    const isSurface = val > -0.055;
    const phase = rand();
    setVec3(positions, i, x * scale, (y + 0.08) * scale, z * scale);

    if (isSurface && rand() < 0.24) {
      // Champagne-gold rim shimmer along the outer heart contour
      tmpColor.set('#ffe4b5');
    } else {
      // Rich deep ruby-rose interior fading smoothly into luminous coral-pink
      const depthNorm = Math.min(1, Math.abs(val) * 2.8);
      const hue = 0.945 + depthNorm * 0.045 + (rand() - 0.5) * 0.018;
      const sat = 0.88 + rand() * 0.1;
      const light = 0.44 + (isSurface ? 0.2 : 0.08) + (rand() - 0.5) * 0.06;
      tmpColor.setHSL(hue % 1, sat, Math.min(0.86, light));
    }
    setColor(colors, i, tmpColor.r, tmpColor.g, tmpColor.b);
    setVec3(meta, i, isSurface ? 1.0 : 0.0, isSurface ? 1.0 : 0.5, phase);
    i++;
  }

  return { positions, colors, meta };
}

function generateNebula(count: number): ShapeGeometryData {
  const rand = createRng(404);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const meta = new Float32Array(count * 3);

  const arms = 4;

  for (let i = 0; i < count; i++) {
    const phase = rand();
    const isHalo = rand() < 0.28;

    if (isHalo) {
      // Spherical starfield halo
      const u = rand();
      const v = rand();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 4.5 + Math.cbrt(rand()) * 11.5;
      setVec3(
        positions,
        i,
        r * Math.sin(phi) * Math.cos(theta),
        r * Math.cos(phi) * 0.68,
        r * Math.sin(phi) * Math.sin(theta),
      );
      tmpColor.setHSL(0.58 + rand() * 0.25, 0.72, 0.62 + rand() * 0.28);
      setColor(colors, i, tmpColor.r, tmpColor.g, tmpColor.b);
      setVec3(meta, i, 0.0, Math.min(1, r / 15), phase);
    } else {
      // 4-arm swirling galaxy disk
      const armIdx = i % arms;
      const radius = Math.pow(rand(), 0.72) * 12.2;
      const spinAngle = radius * 0.52;
      const branchAngle = (armIdx / arms) * Math.PI * 2;
      const scatter = (0.35 + radius * 0.14) * (rand() - 0.5) * 2.2;
      const angle = branchAngle + spinAngle + scatter * 0.22;

      const x = Math.cos(angle) * radius + (rand() - 0.5) * 0.9;
      const y = (rand() - 0.5) * (2.6 / (1 + radius * 0.22)) + Math.sin(angle * 2) * 0.35;
      const z = Math.sin(angle) * radius + (rand() - 0.5) * 0.9;

      setVec3(positions, i, x, y, z);

      const normR = Math.min(1, radius / 12.2);
      if (normR < 0.22) {
        // Warm golden-white galactic core
        tmpColor.setHSL(0.1 + rand() * 0.06, 0.92, 0.72 + (1 - normR * 4) * 0.22);
      } else {
        // Cyan → violet → magenta spiral arms
        const hue = 0.56 + normR * 0.28 + (rand() - 0.5) * 0.06;
        tmpColor.setHSL(hue % 1, 0.85, 0.48 + (1 - normR) * 0.24);
      }
      setColor(colors, i, tmpColor.r, tmpColor.g, tmpColor.b);
      setVec3(meta, i, 1.0, normR, phase);
    }
  }

  return { positions, colors, meta };
}

function generateSaturn(count: number): ShapeGeometryData {
  const rand = createRng(505);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const meta = new Float32Array(count * 3);

  const tilt = THREE.MathUtils.degToRad(24);
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);

  for (let i = 0; i < count; i++) {
    const phase = rand();
    const isPlanet = rand() < 0.38;

    let x = 0;
    let y = 0;
    let z = 0;
    let group = 0;
    let normR = 0;

    if (isPlanet) {
      // Oblate banded sphere
      const u = rand();
      const v = rand();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const r = 3.45 * (0.94 + rand() * 0.06);

      x = r * Math.sin(phi) * Math.cos(theta);
      y = r * Math.cos(phi) * 0.89; // oblateness
      z = r * Math.sin(phi) * Math.sin(theta);
      group = 0;
      normR = Math.abs(Math.cos(phi));

      // Atmospheric latitude bands
      const band = Math.sin(y * 3.1) * 0.5 + 0.5;
      const hue = 0.08 + band * 0.055;
      const sat = 0.68 + band * 0.22;
      const light = 0.48 + band * 0.26;
      tmpColor.setHSL(hue, sat, light);
      setColor(colors, i, tmpColor.r, tmpColor.g, tmpColor.b);
    } else {
      // Concentric planetary rings with Cassini division gap
      const angle = rand() * Math.PI * 2;
      const bandPick = rand();
      let r: number;
      if (bandPick < 0.45) {
        r = 4.65 + rand() * 2.15; // inner bright B-ring
      } else if (bandPick < 0.52) {
        r = 6.8 + rand() * 0.35; // sparse Cassini division
      } else {
        r = 7.15 + rand() * 2.45; // outer A-ring
      }
      x = Math.cos(angle) * r;
      y = (rand() - 0.5) * 0.16;
      z = Math.sin(angle) * r;
      group = 1;
      normR = Math.min(1, (r - 4.5) / 5.2);

      // Pearlescent gold → icy aqua ring gradient
      const ringRipple = Math.sin(r * 7.5) * 0.5 + 0.5;
      if (bandPick < 0.45) {
        tmpColor.setHSL(0.11 + ringRipple * 0.04, 0.72, 0.65 + ringRipple * 0.2);
      } else {
        tmpColor.setHSL(0.54 + ringRipple * 0.06, 0.78, 0.64 + ringRipple * 0.22);
      }
      setColor(colors, i, tmpColor.r, tmpColor.g, tmpColor.b);
    }

    // Apply planetary axial tilt around Z axis
    const tx = x * cosT - y * sinT;
    const ty = x * sinT + y * cosT;
    setVec3(positions, i, tx, ty, z);
    setVec3(meta, i, group, normR, phase);
  }

  return { positions, colors, meta };
}

function generateFlower(count: number): ShapeGeometryData {
  const rand = createRng(606);
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const meta = new Float32Array(count * 3);

  for (let i = 0; i < count; i++) {
    const phase = rand();
    const role = rand();

    if (role < 0.14) {
      // Golden glowing stamen & heart of the lotus
      const angle = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * 1.65;
      const y = -1.2 + Math.cos((r / 1.65) * Math.PI * 0.5) * 1.1 + (rand() - 0.5) * 0.25;
      setVec3(positions, i, Math.cos(angle) * r, y, Math.sin(angle) * r);
      tmpColor.setHSL(0.12 + rand() * 0.04, 0.96, 0.68 + rand() * 0.24);
      setColor(colors, i, tmpColor.r, tmpColor.g, tmpColor.b);
      setVec3(meta, i, 0.0, r / 1.65, phase);
    } else if (role < 0.2) {
      // Floating luminous pollen motes rising above the flower
      const angle = rand() * Math.PI * 2;
      const r = rand() * 5.2;
      const y = 0.5 + rand() * 5.2;
      setVec3(positions, i, Math.cos(angle) * r, y, Math.sin(angle) * r);
      tmpColor.set('#fff1b8');
      setColor(colors, i, tmpColor.r, tmpColor.g, tmpColor.b);
      setVec3(meta, i, 2.0, rand(), phase);
    } else {
      // 3 concentric tiers of sculpted 3D lotus petals
      const tier = rand() < 0.28 ? 0 : rand() < 0.62 ? 1 : 2;
      const petalCount = tier === 0 ? 6 : tier === 1 ? 8 : 10;
      const petalIdx = Math.floor(rand() * petalCount);
      const baseAngle = (petalIdx / petalCount) * Math.PI * 2 + tier * 0.34;

      // Local petal coordinates: u along petal length [0..1], v across width [-1..1]
      const isEdge = rand() < 0.22;
      const u = Math.pow(rand(), 0.68);
      const v = isEdge ? (rand() < 0.5 ? -1 : 1) * (0.88 + rand() * 0.12) : (rand() * 2 - 1);

      // Pointed lotus petal width envelope
      const widthEnvelope = Math.sin(u * Math.PI) * (1 - u * 0.18);
      const petalLen = tier === 0 ? 3.8 : tier === 1 ? 5.6 : 7.4;
      const petalWidth = tier === 0 ? 1.35 : tier === 1 ? 1.75 : 2.15;

      // Radial outward distance and graceful upward cup curl
      const openTilt = tier === 0 ? 0.55 : tier === 1 ? 0.78 : 0.98;
      const radial = 0.8 + u * petalLen * openTilt;
      const cupHeight =
        Math.sin(u * Math.PI * 0.78) * (tier === 0 ? 3.9 : tier === 1 ? 3.2 : 2.1) -
        (1 - widthEnvelope) * 0.35 -
        1.6;
      const lateral = v * widthEnvelope * petalWidth;

      const cosA = Math.cos(baseAngle);
      const sinA = Math.sin(baseAngle);
      const x = cosA * radial - sinA * lateral;
      const z = sinA * radial + cosA * lateral;
      const y = cupHeight + (v * v) * 0.42 + (rand() - 0.5) * 0.08;

      setVec3(positions, i, x, y, z);

      // Luminous sakura-pink to pearl-violet tips with warm peach core
      if (isEdge && u > 0.5) {
        tmpColor.set('#fff0f7');
      } else {
        const hue = 0.91 + u * 0.06 - tier * 0.015 + (rand() - 0.5) * 0.02;
        const sat = 0.72 + (1 - u) * 0.2;
        const light = 0.46 + u * 0.32;
        tmpColor.setHSL((hue + 1) % 1, sat, Math.min(0.9, light));
      }
      setColor(colors, i, tmpColor.r, tmpColor.g, tmpColor.b);
      setVec3(meta, i, 1.0, u, phase);
    }
  }

  return { positions, colors, meta };
}

export function generateAllShapes(
  count: number,
): Record<Exclude<ShapeId, 'brand'>, ShapeGeometryData> {
  return {
    tree: generateTree(count),
    butterfly: generateButterfly(count),
    heart: generateHeart(count),
    nebula: generateNebula(count),
    saturn: generateSaturn(count),
    flower: generateFlower(count),
  };
}

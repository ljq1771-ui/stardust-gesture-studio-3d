import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ControlRefs, ShapeId, ThemeConfig } from '../types';
import { generateAllShapes, type ShapeGeometryData } from './shapeGenerators';

const SHAPE_TO_INDEX: Record<ShapeId, number> = {
  tree: 0,
  butterfly: 1,
  heart: 2,
  nebula: 3,
  saturn: 4,
  flower: 5,
  brand: 6,
};

const VERTEX_SHADER = /* glsl */ `
  attribute vec3 aToPos;
  attribute vec3 aFromCol;
  attribute vec3 aToCol;
  attribute vec3 aFromMeta;
  attribute vec3 aToMeta;

  uniform float uMorph;
  uniform float uTime;
  uniform float uFromShape;
  uniform float uToShape;
  uniform float uWingPhase;
  uniform float uWingAmp;
  uniform float uWindGust;
  uniform float uPointScale;
  uniform vec3 uTintColor;
  uniform float uTintMix;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vGlint;

  vec3 animateShape(vec3 p, vec3 m, float shapeId, float time) {
    // 0: Christmas tree — gentle sway + wind gust wave
    if (shapeId < 0.5) {
      float hFactor = clamp((p.y + 6.8) / 14.5, 0.0, 1.0);
      float sway = sin(time * 1.4 + p.y * 0.45 + m.z * 6.283) * (0.06 + uWindGust * 0.25) * hFactor;
      p.x += sway;
      p.z += cos(time * 1.1 + p.y * 0.35 + m.z * 6.283) * (0.04 + uWindGust * 0.18) * hFactor;
      return p;
    }

    // 1: Morpho Butterfly — true 3D wing flapping hinged along x = 0 spine
    if (shapeId < 1.5) {
      float side = m.x;
      float span = m.y;
      if (abs(side) > 0.5) {
        float angle = sin(uWingPhase - span * 0.42) * uWingAmp * (0.55 + 0.45 * span);
        float c = cos(angle * side);
        float s = sin(angle * side);
        float nx = p.x * c - p.z * s;
        float nz = p.x * s + p.z * c;
        p.x = nx;
        p.z = nz;
        p.y += sin(uWingPhase * 2.0) * 0.08 * span;
      } else {
        p.y -= sin(uWingPhase) * 0.14;
      }
      return p;
    }

    // 2: Radiant Heart — double lub-dub heartbeat pulse
    if (shapeId < 2.5) {
      float beatPhase = fract(time * 0.85);
      float beat1 = exp(-pow((beatPhase - 0.14) * 14.0, 2.0));
      float beat2 = exp(-pow((beatPhase - 0.30) * 16.0, 2.0)) * 0.65;
      float pulse = 1.0 + (beat1 + beat2) * 0.095;
      p *= pulse;
      p.y += sin(time * 1.2 + m.z * 6.283) * 0.06;
      return p;
    }

    // 3: Spiral Nebula — differential galactic rotation
    if (shapeId < 3.5) {
      float r = length(p.xz) + 0.25;
      float spin = time * (0.28 + uWindGust * 0.65) / (0.65 + r * 0.18);
      float c = cos(spin);
      float s = sin(spin);
      p.xz = mat2(c, -s, s, c) * p.xz;
      p.y += sin(time * 0.9 + m.z * 6.283 + r * 0.3) * 0.18;
      return p;
    }

    // 4: Saturn Ring — Keplerian ring orbit around tilted axis
    if (shapeId < 4.5) {
      float tilt = 0.418879;
      float ct = cos(-tilt);
      float st = sin(-tilt);
      vec2 flatXY = vec2(p.x * ct - p.y * st, p.x * st + p.y * ct);
      vec3 up = vec3(flatXY.x, flatXY.y, p.z);
      float speed = m.x > 0.5 ? (0.48 / (0.7 + m.y * 0.8)) : 0.16;
      float ang = time * speed;
      float ca = cos(ang);
      float sa = sin(ang);
      up.xz = mat2(ca, -sa, sa, ca) * up.xz;
      float ct2 = cos(tilt);
      float st2 = sin(tilt);
      p.x = up.x * ct2 - up.y * st2;
      p.y = up.x * st2 + up.y * ct2;
      p.z = up.z;
      return p;
    }

    // 5: Blooming Lotus — breathing petals & rising golden pollen
    if (shapeId < 5.5) {
      float breathe = sin(time * 1.15) * 0.5 + 0.5;
      if (m.x > 1.5) {
        p.y += mod(time * 0.55 + m.z * 4.5, 4.5) - 1.5;
        p.x += sin(time * 0.9 + m.z * 12.0) * 0.25;
        p.z += cos(time * 0.8 + m.z * 10.0) * 0.25;
      } else if (m.x > 0.5) {
        float radialFactor = 1.0 + breathe * 0.11 * m.y;
        p.xz *= radialFactor;
        p.y -= breathe * 0.32 * m.y;
      } else {
        p.y += sin(time * 1.5 + m.z * 6.28) * 0.05;
      }
      return p;
    }

    // 6: Brand Signature Logo/Portrait — gentle holographic breath (zero distortion on faces!)
    if (m.x > 1.5) {
      // Portrait grid: ultra-subtle slow breathing only so facial geometry stays 100% crisp
      p.z += sin(time * 1.1 + p.x * 0.2) * 0.06;
      return p;
    }
    float wave = sin(time * 1.6 + p.x * 0.38) * 0.16;
    p.z += wave + (m.x > 0.5 ? sin(time * 2.6 + m.z * 12.0) * 0.06 : 0.0);
    p.y += cos(time * 1.1 + p.x * 0.22) * 0.05;
    return p;
  }

  void main() {
    // Per-particle staggered morphing (Three.js Morph pattern):
    // Particles cascade organically in waves rather than moving in robotic lockstep
    float delay = aToMeta.z * 0.34;
    float t = smoothstep(delay, delay + 0.66, uMorph);

    vec3 pFrom = animateShape(position, aFromMeta, uFromShape, uTime);
    vec3 pTo = animateShape(aToPos, aToMeta, uToShape, uTime);

    vec3 pos = mix(pFrom, pTo, t);

    // Magical swirling stardust vortex & curl wave mid-morph
    float mid = sin(t * 3.14159265);
    if (mid > 0.001) {
      float swirlAngle = mid * (1.48 + aToMeta.z * 1.05);
      float cs = cos(swirlAngle);
      float ss = sin(swirlAngle);
      pos.xz = mat2(cs, -ss, ss, cs) * pos.xz;
      vec3 dir = normalize(pos + vec3(0.0001, 0.0001, 0.0001));
      pos += dir * mid * (1.2 + aToMeta.z * 1.55);
      pos.y += sin(pos.x * 0.6 + uTime * 3.0) * mid * 0.45;
    }

    vec3 baseCol = mix(aFromCol, aToCol, t);
    vec3 tinted = mix(
      baseCol,
      uTintColor * (0.45 + 0.78 * dot(baseCol, vec3(0.299, 0.587, 0.114))),
      uTintMix
    );

    bool isPortrait = (uToShape > 5.5 && aToMeta.x > 1.5);
    float twinkle = isPortrait
      ? mix(1.0, 0.94 + 0.08 * sin(uTime * 1.8 + aToMeta.z * 25.0), t)
      : 0.78 + 0.36 * sin(uTime * (2.2 + aToMeta.z * 3.6) + aToMeta.z * 31.415);

    vColor = tinted * (twinkle + mid * 0.38);
    // For portraits, let interior additive stardust recede cleanly once the 2.5D relief mesh
    // materializes, while keeping a delicate sparkling stardust halo around the outer perimeter!
    float radialHalo = smoothstep(3.4, 6.2, length(pTo.xy));
    float settledPortraitAlpha = mix(0.08, 0.46, radialHalo);
    float portraitAuraFade = mix(0.95, settledPortraitAlpha, smoothstep(0.45, 0.96, t));
    vAlpha = isPortrait ? (aToMeta.y > 0.01 ? portraitAuraFade : 0.0) : (0.84 + 0.16 * twinkle);
    vGlint = isPortrait
      ? radialHalo * step(0.84, aToMeta.z) * 0.55
      : step(0.78, aToMeta.z) * (0.65 + 0.35 * twinkle);

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float heartBoost = (uToShape > 1.5 && uToShape < 2.5) ? (1.0 + t * 0.34) : 1.0;
    // Halftone portrait dot sizing: bright skin/highlights = crisp dot, dark pupils/brows = tiny dot!
    float portraitDot = mix(0.28, 1.08, clamp(aToMeta.y, 0.0, 1.0));
    float sizeBase = isPortrait
      ? mix(mix(0.82, 1.45, aToMeta.z), portraitDot * 1.15, t) * (1.0 + mid * 0.3)
      : mix(0.82, 1.45, aToMeta.z) * (1.0 + mid * 0.36 + vGlint * 0.25) * heartBoost;
    gl_PointSize = clamp((sizeBase * uPointScale) / max(1.0, -mvPosition.z), 1.4, 32.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vGlint;

  void main() {
    if (vAlpha < 0.01) discard;
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    // Multi-layered bokeh disc + luminous starlight core
    float soft = pow(1.0 - d * 2.0, 2.0);
    float core = exp(-d * d * 26.0) * 0.7;

    // 4-point diamond celestial star glint on highlight particles
    float crossH = exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 6.5);
    float crossV = exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 6.5);
    float starGlint = (crossH + crossV) * 0.55 * vGlint;

    float alpha = (soft * 0.76 + core + starGlint) * vAlpha;
    gl_FragColor = vec4(vColor * (1.0 + core * 0.65 + starGlint * 0.85), alpha);
  }
`;

interface Props {
  activeShape: ShapeId;
  themeConfig: ThemeConfig;
  particleCount: number;
  brandShapeData: ShapeGeometryData | null;
  brandRevision: number;
  controlRef: React.MutableRefObject<ControlRefs>;
}

export function ParticleMorphSystem({
  activeShape,
  themeConfig,
  particleCount,
  brandShapeData,
  brandRevision,
  controlRef,
}: Props) {
  const groupRef = useRef<THREE.Group>(null);
  const pointsRef = useRef<THREE.Points>(null);

  const baseShapes = useMemo(() => generateAllShapes(particleCount), [particleCount]);

  const morphStateRef = useRef({
    fromShape: 'tree' as ShapeId,
    toShape: 'tree' as ShapeId,
    appliedBrandRev: -1,
    progress: 1.0,
    wingPhase: 0,
    posX: 0,
    posY: 0,
    posZ: 0,
    velX: 0,
    velY: 0,
    yaw: 0,
    pitch: 0,
    roll: 0,
    spinY: 0,
    windGust: 0,
    hoverTime: 0,
  });

  const geometry = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    const initial = baseShapes.tree;
    geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array(initial.positions), 3));
    geom.setAttribute('aToPos', new THREE.BufferAttribute(new Float32Array(initial.positions), 3));
    geom.setAttribute('aFromCol', new THREE.BufferAttribute(new Float32Array(initial.colors), 3));
    geom.setAttribute('aToCol', new THREE.BufferAttribute(new Float32Array(initial.colors), 3));
    geom.setAttribute('aFromMeta', new THREE.BufferAttribute(new Float32Array(initial.meta), 3));
    geom.setAttribute('aToMeta', new THREE.BufferAttribute(new Float32Array(initial.meta), 3));
    morphStateRef.current.fromShape = 'tree';
    morphStateRef.current.toShape = 'tree';
    morphStateRef.current.progress = 1.0;
    return geom;
  }, [baseShapes]);

  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uMorph: { value: 1.0 },
        uTime: { value: 0 },
        uFromShape: { value: 0 },
        uToShape: { value: 0 },
        uWingPhase: { value: 0 },
        uWingAmp: { value: 0.72 },
        uWindGust: { value: 0 },
        uPointScale: { value: 82.0 },
        uTintColor: { value: new THREE.Color('#ffffff') },
        uTintMix: { value: 0.0 },
      },
    });
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  // Trigger GPU morph whenever activeShape or brandRevision changes
  useEffect(() => {
    const st = morphStateRef.current;
    const isBrandUpdate = activeShape === 'brand' && st.appliedBrandRev !== brandRevision;
    if (st.toShape === activeShape && !isBrandUpdate) return;

    const targetData: ShapeGeometryData =
      activeShape === 'brand'
        ? brandShapeData || baseShapes.tree
        : baseShapes[activeShape];

    if (targetData.positions.length !== particleCount * 3) return;

    const fromPosAttr = geometry.getAttribute('position') as THREE.BufferAttribute;
    const toPosAttr = geometry.getAttribute('aToPos') as THREE.BufferAttribute;
    const fromColAttr = geometry.getAttribute('aFromCol') as THREE.BufferAttribute;
    const toColAttr = geometry.getAttribute('aToCol') as THREE.BufferAttribute;
    const fromMetaAttr = geometry.getAttribute('aFromMeta') as THREE.BufferAttribute;
    const toMetaAttr = geometry.getAttribute('aToMeta') as THREE.BufferAttribute;

    const fPos = fromPosAttr.array as Float32Array;
    const tPos = toPosAttr.array as Float32Array;
    const fCol = fromColAttr.array as Float32Array;
    const tCol = toColAttr.array as Float32Array;
    const fMeta = fromMetaAttr.array as Float32Array;
    const tMeta = toMetaAttr.array as Float32Array;

    // Exact per-particle staggered snapshot so rapid mid-morph switching NEVER pops!
    const p = Math.min(1, Math.max(0, st.progress));
    if (p >= 0.999) {
      fPos.set(tPos);
      fCol.set(tCol);
      fMeta.set(tMeta);
      st.fromShape = st.toShape;
    } else {
      for (let i = 0; i < particleCount; i++) {
        const i3 = i * 3;
        const delay = tMeta[i3 + 2] * 0.34;
        const u = Math.min(1, Math.max(0, (p - delay) / 0.66));
        const localT = u * u * (3 - 2 * u);
        fPos[i3] = fPos[i3] + (tPos[i3] - fPos[i3]) * localT;
        fPos[i3 + 1] = fPos[i3 + 1] + (tPos[i3 + 1] - fPos[i3 + 1]) * localT;
        fPos[i3 + 2] = fPos[i3 + 2] + (tPos[i3 + 2] - fPos[i3 + 2]) * localT;
        fCol[i3] = fCol[i3] + (tCol[i3] - fCol[i3]) * localT;
        fCol[i3 + 1] = fCol[i3 + 1] + (tCol[i3 + 1] - fCol[i3 + 1]) * localT;
        fCol[i3 + 2] = fCol[i3 + 2] + (tCol[i3 + 2] - fCol[i3 + 2]) * localT;
        fMeta[i3] = fMeta[i3] + (tMeta[i3] - fMeta[i3]) * localT;
        fMeta[i3 + 1] = fMeta[i3 + 1] + (tMeta[i3 + 1] - fMeta[i3 + 1]) * localT;
        fMeta[i3 + 2] = fMeta[i3 + 2] + (tMeta[i3 + 2] - fMeta[i3 + 2]) * localT;
      }
      st.fromShape = p > 0.5 ? st.toShape : st.fromShape;
    }

    tPos.set(targetData.positions);
    tCol.set(targetData.colors);
    tMeta.set(targetData.meta);

    fromPosAttr.needsUpdate = true;
    toPosAttr.needsUpdate = true;
    fromColAttr.needsUpdate = true;
    toColAttr.needsUpdate = true;
    fromMetaAttr.needsUpdate = true;
    toMetaAttr.needsUpdate = true;

    st.toShape = activeShape;
    if (activeShape === 'brand') st.appliedBrandRev = brandRevision;
    st.progress = 0.0;

    material.uniforms.uFromShape.value = SHAPE_TO_INDEX[st.fromShape];
    material.uniforms.uToShape.value = SHAPE_TO_INDEX[activeShape];
    material.uniforms.uMorph.value = 0.0;
  }, [activeShape, baseShapes, brandRevision, brandShapeData, geometry, material, particleCount]);

  const targetTintRef = useRef(new THREE.Color('#ffffff'));

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const st = morphStateRef.current;
    const ctrl = controlRef.current;

    if (st.progress < 1.0) {
      st.progress = Math.min(1.0, st.progress + dt * 0.9);
      material.uniforms.uMorph.value = st.progress;
    }

    targetTintRef.current.set(themeConfig.tintColor);
    (material.uniforms.uTintColor.value as THREE.Color).lerp(
      targetTintRef.current,
      1 - Math.exp(-dt * 4.5),
    );
    // Keep custom brand logo true colors vivid when displaying brand shape
    const effectiveTintMix = activeShape === 'brand' ? 0.0 : themeConfig.tintMix;
    material.uniforms.uTintMix.value = THREE.MathUtils.lerp(
      material.uniforms.uTintMix.value,
      effectiveTintMix,
      1 - Math.exp(-dt * 4.5),
    );

    st.hoverTime += dt;
    const isSteerableFlyer = activeShape === 'butterfly';
    const isSteerableFloater =
      activeShape === 'heart' || activeShape === 'saturn' || activeShape === 'flower';

    if (isSteerableFlyer || isSteerableFloater) {
      const maxSpeed = isSteerableFlyer ? 8.6 : 5.4;
      const accel = isSteerableFlyer ? 6.2 : 4.2;
      const drag = isSteerableFlyer ? 2.4 : 2.8;

      if (ctrl.steerActive) {
        const targetVx = ctrl.steerX * maxSpeed;
        const targetVy = ctrl.steerY * maxSpeed * 0.78;
        st.velX = THREE.MathUtils.lerp(st.velX, targetVx, 1 - Math.exp(-dt * accel));
        st.velY = THREE.MathUtils.lerp(st.velY, targetVy, 1 - Math.exp(-dt * accel));
      } else if (isSteerableFlyer && ctrl.attractCruising) {
        // Graceful autonomous figure-8 patrol during idle Attract Mode
        const targetX = Math.sin(st.hoverTime * 0.45) * 6.4;
        const targetY = Math.sin(st.hoverTime * 0.9) * 2.2;
        st.velX = (targetX - st.posX) * 1.4;
        st.velY = (targetY - st.posY) * 1.4;
      } else {
        st.velX *= Math.exp(-dt * drag);
        st.velY *= Math.exp(-dt * drag);
      }

      st.posX += st.velX * dt;
      st.posY += st.velY * dt;

      const maxX = 10.2;
      const minY = -4.6;
      const maxY = 5.6;
      if (st.posX > maxX) {
        st.posX = maxX;
        st.velX = -Math.abs(st.velX) * 0.55;
      } else if (st.posX < -maxX) {
        st.posX = -maxX;
        st.velX = Math.abs(st.velX) * 0.55;
      }
      if (st.posY > maxY) {
        st.posY = maxY;
        st.velY = -Math.abs(st.velY) * 0.55;
      } else if (st.posY < minY) {
        st.posY = minY;
        st.velY = Math.abs(st.velY) * 0.55;
      }

      const hoverX = Math.sin(st.hoverTime * 0.9) * (isSteerableFlyer ? 0.35 : 0.16);
      const hoverY = Math.sin(st.hoverTime * 1.55) * (isSteerableFlyer ? 0.42 : 0.22);
      const hoverZ = Math.cos(st.hoverTime * 0.75) * (isSteerableFlyer ? 0.55 : 0.18);

      const speed = Math.hypot(st.velX, st.velY);

      if (isSteerableFlyer) {
        const targetYaw = THREE.MathUtils.clamp(st.velX * 0.085, -0.78, 0.78);
        const targetRoll = THREE.MathUtils.clamp(-st.velX * 0.075, -0.58, 0.58);
        const targetPitch = THREE.MathUtils.clamp(
          -0.22 - st.velY * 0.055 + Math.sin(st.hoverTime * 1.3) * 0.06,
          -0.65,
          0.45,
        );
        st.yaw = THREE.MathUtils.lerp(st.yaw, targetYaw, 1 - Math.exp(-dt * 6.5));
        st.roll = THREE.MathUtils.lerp(st.roll, targetRoll, 1 - Math.exp(-dt * 6.5));
        st.pitch = THREE.MathUtils.lerp(st.pitch, targetPitch, 1 - Math.exp(-dt * 6.0));
        st.spinY = THREE.MathUtils.lerp(st.spinY, 0, 1 - Math.exp(-dt * 5.0));

        if (ctrl.wingFlapActive) {
          st.wingPhase += dt * (4.2 + ctrl.wingFlapBoost * 10.0);
          material.uniforms.uWingAmp.value = THREE.MathUtils.lerp(
            material.uniforms.uWingAmp.value,
            0.96,
            1 - Math.exp(-dt * 7.0),
          );
        } else {
          const flapFreq = 4.6 + speed * 0.95;
          st.wingPhase += dt * flapFreq;
          const targetAmp = 0.62 + Math.min(0.42, speed * 0.055);
          material.uniforms.uWingAmp.value = THREE.MathUtils.lerp(
            material.uniforms.uWingAmp.value,
            targetAmp,
            1 - Math.exp(-dt * 5.0),
          );
        }
        material.uniforms.uWingPhase.value = st.wingPhase;
      } else {
        st.spinY += dt * (activeShape === 'saturn' ? 0.22 : 0.32);
        const targetRoll = THREE.MathUtils.clamp(-st.velX * 0.05, -0.35, 0.35);
        const targetPitch = THREE.MathUtils.clamp(st.velY * 0.04, -0.28, 0.28);
        st.roll = THREE.MathUtils.lerp(st.roll, targetRoll, 1 - Math.exp(-dt * 5.0));
        st.pitch = THREE.MathUtils.lerp(st.pitch, targetPitch, 1 - Math.exp(-dt * 5.0));
        st.yaw = THREE.MathUtils.lerp(st.yaw, 0, 1 - Math.exp(-dt * 5.0));
      }

      if (groupRef.current) {
        groupRef.current.position.set(st.posX + hoverX, st.posY + hoverY, st.posZ + hoverZ);
        groupRef.current.rotation.set(st.pitch, st.yaw + st.spinY, st.roll);
      }

      ctrl.entityPos = [st.posX + hoverX, st.posY + hoverY, st.posZ + hoverZ];
      ctrl.entitySpeed = speed;
      st.windGust = THREE.MathUtils.lerp(st.windGust, 0, 1 - Math.exp(-dt * 3.0));
    } else if (activeShape === 'brand') {
      // Brand Signature: stay proudly centered facing the audience, gentle sculptural sway
      st.posX = THREE.MathUtils.lerp(st.posX, 0, 1 - Math.exp(-dt * 3.8));
      st.posY = THREE.MathUtils.lerp(st.posY, 0.4, 1 - Math.exp(-dt * 3.8));
      st.posZ = THREE.MathUtils.lerp(st.posZ, 0, 1 - Math.exp(-dt * 3.8));
      st.velX *= Math.exp(-dt * 4.0);
      st.velY *= Math.exp(-dt * 4.0);

      const swayYaw = Math.sin(st.hoverTime * 0.55) * 0.16 + (ctrl.steerActive ? ctrl.steerX * 0.32 : 0);
      const swayPitch = ctrl.steerActive ? -ctrl.steerY * 0.14 : 0;
      st.yaw = THREE.MathUtils.lerp(st.yaw, swayYaw, 1 - Math.exp(-dt * 4.5));
      st.pitch = THREE.MathUtils.lerp(st.pitch, swayPitch, 1 - Math.exp(-dt * 4.5));
      st.roll = THREE.MathUtils.lerp(st.roll, 0, 1 - Math.exp(-dt * 4.5));
      st.spinY = THREE.MathUtils.lerp(st.spinY, 0, 1 - Math.exp(-dt * 5.0));

      if (groupRef.current) {
        groupRef.current.position.set(st.posX, st.posY, st.posZ);
        groupRef.current.rotation.set(st.pitch, st.yaw, st.roll);
      }
      ctrl.entityPos = [st.posX, st.posY, st.posZ];
      ctrl.entitySpeed = ctrl.steerActive ? 1.5 : 0.2;
    } else {
      // Tree & Nebula: centered stage + vortex spin
      st.posX = THREE.MathUtils.lerp(st.posX, 0, 1 - Math.exp(-dt * 3.2));
      st.posY = THREE.MathUtils.lerp(st.posY, 0, 1 - Math.exp(-dt * 3.2));
      st.posZ = THREE.MathUtils.lerp(st.posZ, 0, 1 - Math.exp(-dt * 3.2));
      st.velX *= Math.exp(-dt * 4.0);
      st.velY *= Math.exp(-dt * 4.0);

      const gustTarget = ctrl.steerActive ? Math.hypot(ctrl.steerX, ctrl.steerY) : 0;
      st.windGust = THREE.MathUtils.lerp(st.windGust, gustTarget, 1 - Math.exp(-dt * 4.5));

      const baseSpin = activeShape === 'tree' ? 0.16 : 0.12;
      const steerSpin = ctrl.steerActive ? ctrl.steerX * 1.45 : 0;
      st.spinY += dt * (baseSpin + steerSpin);

      st.pitch = THREE.MathUtils.lerp(st.pitch, 0, 1 - Math.exp(-dt * 4.5));
      st.roll = THREE.MathUtils.lerp(st.roll, 0, 1 - Math.exp(-dt * 4.5));
      st.yaw = THREE.MathUtils.lerp(st.yaw, 0, 1 - Math.exp(-dt * 4.5));

      if (groupRef.current) {
        groupRef.current.position.set(st.posX, st.posY, st.posZ);
        groupRef.current.rotation.set(st.pitch, st.spinY, st.roll);
      }

      ctrl.entityPos = [st.posX, st.posY, st.posZ];
      ctrl.entitySpeed = gustTarget * 2.5;
    }

    material.uniforms.uWindGust.value = st.windGust;
    material.uniforms.uTime.value += dt;
  });

  return (
    <group ref={groupRef}>
      <points ref={pointsRef} geometry={geometry} material={material} frustumCulled={false} />
    </group>
  );
}

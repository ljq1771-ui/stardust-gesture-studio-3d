import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Float } from '@react-three/drei';
import * as THREE from 'three';
import type { ControlRefs, FireworkTrigger, ShapeId, ThemeConfig } from '../types';
import { SHAPE_MAP } from '../config/shapes';

/* -------------------------------------------------------------------------- */
/* Shared 16-Ray Starburst Diffraction Flare Shader (matches Reference Img 3) */
/* -------------------------------------------------------------------------- */

const STARBURST_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const STARBURST_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColor;
  varying vec2 vUv;

  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    if (r > 1.0) discard;

    float angle = atan(p.y, p.x);

    // 16 razor-sharp golden diffraction spikes (alternating primary & secondary lengths)
    float raysPrimary = pow(abs(cos(angle * 8.0 + uTime * 0.12)), 26.0);
    float raysSecondary = pow(abs(cos(angle * 8.0 + 0.196 + uTime * 0.12)), 38.0) * 0.65;
    float spikes = (raysPrimary + raysSecondary) * exp(-r * 2.35);

    // Blazing white-hot starburst core + warm golden corona
    float core = exp(-r * r * 42.0);
    float corona = exp(-r * 3.8) * 0.55;

    float intensity = (spikes * 1.45 + core * 1.85 + corona) * (1.0 - smoothstep(0.75, 1.0, r));
    vec3 col = mix(uColor, vec3(1.0, 0.98, 0.9), clamp(core * 1.1, 0.0, 1.0));
    gl_FragColor = vec4(col * 1.4, intensity * uOpacity);
  }
`;

/* -------------------------------------------------------------------------- */
/* 1. Tree-only Solid Decorations + Image-3 Long-Exposure Golden Sparkler     */
/*    Spiral Ribbons + 16-Ray Starburst Topper (fades cleanly on morph)       */
/* -------------------------------------------------------------------------- */

const SPARKLER_RIBBON_VERT = /* glsl */ `
  attribute float aPhase;
  attribute float aRadial;
  varying float vPhase;
  varying float vRadial;
  void main() {
    vPhase = aPhase;
    vRadial = aRadial;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SPARKLER_RIBBON_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  varying float vPhase;
  varying float vRadial;

  void main() {
    // Flowing long-exposure golden steel-wool streak shimmer
    float flow = sin(vPhase * 18.0 - uTime * 3.8) * 0.5 + 0.5;
    float sparkle = pow(flow, 2.2);
    vec3 whiteHot = vec3(1.0, 0.96, 0.84);
    vec3 blazingAmber = vec3(1.0, 0.66, 0.18);
    vec3 copperTip = vec3(0.78, 0.32, 0.06);

    vec3 col = mix(copperTip, blazingAmber, smoothstep(0.0, 0.65, vRadial));
    col = mix(col, whiteHot, sparkle * 0.72);

    float alpha = (0.38 + sparkle * 0.62) * smoothstep(0.0, 0.12, vPhase) * smoothstep(1.0, 0.86, vPhase) * uOpacity;
    gl_FragColor = vec4(col * 1.35, alpha);
  }
`;

interface TreeDecorationsProps {
  activeShape: ShapeId;
  themeConfig: ThemeConfig;
}

export function TreeDecorations({ activeShape, themeConfig }: TreeDecorationsProps) {
  const groupRef = useRef<THREE.Group>(null);
  const ornamentsRef = useRef<THREE.InstancedMesh>(null);
  const giftsRef = useRef<THREE.InstancedMesh>(null);
  const visibilityRef = useRef(1.0);

  const ornamentCount = 96;
  const giftCount = 24;

  const {
    ornamentTransforms,
    giftTransforms,
    starGeometry,
    sparklerLineGeo,
    sparklerMat,
    starburstMat,
  } = useMemo(() => {
    const dummy = new THREE.Object3D();
    const oMat: THREE.Matrix4[] = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    for (let i = 0; i < ornamentCount; i++) {
      const t = (i + 0.5) / ornamentCount;
      const y = -6.2 + t * 13.4;
      const r = (1 - t * 0.92) * 5.2 + 0.15;
      const theta = i * goldenAngle * 2.1;
      dummy.position.set(Math.cos(theta) * r, y, Math.sin(theta) * r);
      const s = 0.16 + (i % 4) * 0.035;
      dummy.scale.setScalar(s);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      oMat.push(dummy.matrix.clone());
    }

    const gMat: THREE.Matrix4[] = [];
    for (let i = 0; i < giftCount; i++) {
      const angle = (i / giftCount) * Math.PI * 2 + (i % 2) * 0.2;
      const r = 2.0 + (i % 4) * 1.15;
      const y = -7.05 + (i % 3) * 0.18;
      dummy.position.set(Math.cos(angle) * r, y, Math.sin(angle) * r);
      dummy.rotation.set(0, angle * 1.3, 0);
      const sx = 0.55 + (i % 3) * 0.16;
      const sy = 0.45 + ((i + 1) % 3) * 0.15;
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      gMat.push(dummy.matrix.clone());
    }

    const starShape = new THREE.Shape();
    const spikes = 5;
    for (let i = 0; i < spikes * 2; i++) {
      const rad = i % 2 === 0 ? 0.88 : 0.38;
      const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
      const x = Math.cos(a) * rad;
      const y = Math.sin(a) * rad;
      if (i === 0) starShape.moveTo(x, y);
      else starShape.lineTo(x, y);
    }
    starShape.closePath();
    const starGeom = new THREE.ExtrudeGeometry(starShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 2,
    });
    starGeom.center();

    // Build Image-3 Long-Exposure Golden Steel-Wool Swirling Filaments in ONE draw call!
    const strandCount = 46;
    const segsPerStrand = 44;
    const totalVerts = strandCount * segsPerStrand * 2;
    const positions = new Float32Array(totalVerts * 3);
    const phases = new Float32Array(totalVerts);
    const radials = new Float32Array(totalVerts);

    let ptr = 0;
    for (let s = 0; s < strandCount; s++) {
      const isFlingOut = s >= 24; // 24 wrapping golden ribbons + 22 outward-flinging sparkler arcs!
      const startH = isFlingOut ? (s - 24) / 22 : (s / 24) * 0.45;
      const endH = isFlingOut ? Math.min(0.98, startH + 0.18) : 0.99;
      const baseAngle = s * 1.37;
      const turns = isFlingOut ? 0.65 : 3.4 + (s % 4) * 0.45;
      const radialBoost = isFlingOut ? 1.18 + (s % 5) * 0.12 : 1.04 + (s % 3) * 0.04;

      let prevX = 0;
      let prevY = 0;
      let prevZ = 0;

      for (let k = 0; k <= segsPerStrand; k++) {
        const frac = k / segsPerStrand;
        const h = THREE.MathUtils.lerp(startH, endH, frac);
        const y = -6.8 + h * 14.6 + (isFlingOut ? -frac * frac * 1.15 : 0);
        const coneR = (1 - h * 0.95) * 5.75 * radialBoost;
        const flingExtra = isFlingOut ? Math.pow(frac, 1.5) * 2.2 : Math.sin(h * 14.0 + s) * 0.28;
        const r = coneR + flingExtra;
        const ang = baseAngle + frac * Math.PI * 2 * turns;

        const x = Math.cos(ang) * r;
        const z = Math.sin(ang) * r;

        if (k > 0) {
          positions[ptr * 3] = prevX;
          positions[ptr * 3 + 1] = prevY;
          positions[ptr * 3 + 2] = prevZ;
          phases[ptr] = (k - 1) / segsPerStrand;
          radials[ptr] = isFlingOut ? 1 - frac * 0.7 : 0.85;
          ptr++;

          positions[ptr * 3] = x;
          positions[ptr * 3 + 1] = y;
          positions[ptr * 3 + 2] = z;
          phases[ptr] = frac;
          radials[ptr] = isFlingOut ? 1 - frac * 0.75 : 0.85;
          ptr++;
        }
        prevX = x;
        prevY = y;
        prevZ = z;
      }
    }

    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    sGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    sGeo.setAttribute('aRadial', new THREE.BufferAttribute(radials, 1));

    const sMat = new THREE.ShaderMaterial({
      vertexShader: SPARKLER_RIBBON_VERT,
      fragmentShader: SPARKLER_RIBBON_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 1.0 },
      },
    });

    const flareMat = new THREE.ShaderMaterial({
      vertexShader: STARBURST_VERT,
      fragmentShader: STARBURST_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 1.0 },
        uColor: { value: new THREE.Color('#ffcf68') },
      },
    });

    return {
      ornamentTransforms: oMat,
      giftTransforms: gMat,
      starGeometry: starGeom,
      sparklerLineGeo: sGeo,
      sparklerMat: sMat,
      starburstMat: flareMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      starGeometry.dispose();
      sparklerLineGeo.dispose();
      sparklerMat.dispose();
      starburstMat.dispose();
    };
  }, [starGeometry, sparklerLineGeo, sparklerMat, starburstMat]);

  useEffect(() => {
    const colors = [
      themeConfig.keyLightColor,
      themeConfig.ambientColor,
      themeConfig.stageGlow,
      '#ffffff',
    ];
    const col = new THREE.Color();

    if (ornamentsRef.current) {
      for (let i = 0; i < ornamentCount; i++) {
        ornamentsRef.current.setMatrixAt(i, ornamentTransforms[i]);
        col.set(colors[i % colors.length]);
        ornamentsRef.current.setColorAt(i, col);
      }
      ornamentsRef.current.instanceMatrix.needsUpdate = true;
      if (ornamentsRef.current.instanceColor) {
        ornamentsRef.current.instanceColor.needsUpdate = true;
      }
    }

    if (giftsRef.current) {
      for (let i = 0; i < giftCount; i++) {
        giftsRef.current.setMatrixAt(i, giftTransforms[i]);
        col.set(colors[(i + 1) % colors.length]);
        giftsRef.current.setColorAt(i, col);
      }
      giftsRef.current.instanceMatrix.needsUpdate = true;
      if (giftsRef.current.instanceColor) {
        giftsRef.current.instanceColor.needsUpdate = true;
      }
    }
  }, [giftTransforms, ornamentTransforms, themeConfig]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const targetVis = activeShape === 'tree' ? 1.0 : 0.0;
    visibilityRef.current = THREE.MathUtils.lerp(
      visibilityRef.current,
      targetVis,
      1 - Math.exp(-dt * 4.2),
    );

    sparklerMat.uniforms.uTime.value += dt;
    sparklerMat.uniforms.uOpacity.value = visibilityRef.current;
    starburstMat.uniforms.uTime.value += dt;
    starburstMat.uniforms.uOpacity.value = visibilityRef.current * 0.95;

    if (groupRef.current) {
      const v = visibilityRef.current;
      groupRef.current.visible = v > 0.015;
      groupRef.current.scale.setScalar(Math.max(0.001, v));
      groupRef.current.rotation.y += dt * 0.16;
    }
  });

  return (
    <group ref={groupRef}>
      {/* Original metallic ornaments & gift boxes */}
      <instancedMesh ref={ornamentsRef} args={[undefined, undefined, ornamentCount]}>
        <sphereGeometry args={[1, 14, 14]} />
        <meshStandardMaterial
          roughness={0.22}
          metalness={0.85}
          emissive="#2a1d08"
          emissiveIntensity={0.35}
        />
      </instancedMesh>

      <instancedMesh ref={giftsRef} args={[undefined, undefined, giftCount]}>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.35} metalness={0.55} />
      </instancedMesh>

      {/* Added Image-3 Long-Exposure Golden Steel-Wool Swirling Filaments */}
      <lineSegments geometry={sparklerLineGeo} material={sparklerMat} frustumCulled={false} />

      {/* Top Star + 16-Ray Golden Starburst Diffraction Flare */}
      <Float speed={2.2} rotationIntensity={0.35} floatIntensity={0.25}>
        <mesh geometry={starGeometry} position={[0, 8.15, 0]}>
          <meshStandardMaterial
            color={themeConfig.keyLightColor}
            emissive={themeConfig.keyLightColor}
            emissiveIntensity={2.0}
            toneMapped={false}
          />
        </mesh>
      </Float>
      <mesh position={[0, 8.15, 0.2]} material={starburstMat}>
        <planeGeometry args={[7.4, 7.4]} />
      </mesh>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Morph Shockwave Ring                                                    */
/* -------------------------------------------------------------------------- */

export function MorphShockwave3D({
  activeShape,
  accentColor,
}: {
  activeShape: ShapeId;
  accentColor: string;
}) {
  const meshRef = useRef<THREE.Mesh>(null);
  const progressRef = useRef(1.0);
  const firstMountRef = useRef(true);

  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uColor: { value: new THREE.Color('#7cd4ff') },
        uAlpha: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uAlpha;
        varying vec2 vUv;
        void main() {
          float dist = length(vUv - vec2(0.5)) * 2.0;
          float ring = exp(-pow((dist - 0.82) * 14.0, 2.0));
          gl_FragColor = vec4(uColor * 1.4, ring * uAlpha);
        }
      `,
    });
  }, []);

  useEffect(() => {
    return () => material.dispose();
  }, [material]);

  useEffect(() => {
    if (firstMountRef.current) {
      firstMountRef.current = false;
      return;
    }
    progressRef.current = 0.0;
    (material.uniforms.uColor.value as THREE.Color).set(accentColor);
  }, [activeShape, accentColor, material]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    if (progressRef.current < 1.0) {
      progressRef.current = Math.min(1.0, progressRef.current + dt * 1.35);
      const t = progressRef.current;
      const easeOut = 1 - Math.pow(1 - t, 3);
      if (meshRef.current) {
        meshRef.current.visible = true;
        meshRef.current.scale.setScalar(1.2 + easeOut * 14.5);
      }
      material.uniforms.uAlpha.value = Math.sin(t * Math.PI) * (1 - t * 0.45) * 0.72;
    } else if (meshRef.current && meshRef.current.visible) {
      meshRef.current.visible = false;
      material.uniforms.uAlpha.value = 0;
    }
  });

  return (
    <mesh ref={meshRef} material={material} visible={false}>
      <planeGeometry args={[1.6, 1.6]} />
    </mesh>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Stardust Wake Trail emitted behind flying shapes                        */
/* -------------------------------------------------------------------------- */

const TRAIL_COUNT = 420;

interface FlightTrailProps {
  activeShape: ShapeId;
  trailColorOverride?: string;
  controlRef: React.MutableRefObject<ControlRefs>;
}

export function FlightTrail3D({
  activeShape,
  trailColorOverride,
  controlRef,
}: FlightTrailProps) {
  const geomRef = useRef<THREE.BufferGeometry>(null);
  const cursorRef = useRef(0);

  const { positions, velocities, life, colors } = useMemo(() => {
    const pos = new Float32Array(TRAIL_COUNT * 3);
    const vel = new Float32Array(TRAIL_COUNT * 3);
    const lf = new Float32Array(TRAIL_COUNT);
    const col = new Float32Array(TRAIL_COUNT * 3);
    for (let i = 0; i < TRAIL_COUNT; i++) {
      pos[i * 3 + 1] = -999;
      lf[i] = 0;
    }
    return { positions: pos, velocities: vel, life: lf, colors: col };
  }, []);

  const trailColor = useMemo(() => new THREE.Color(), []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const ctrl = controlRef.current;
    const [ex, ey, ez] = ctrl.entityPos;
    const speed = ctrl.entitySpeed;

    trailColor.set(trailColorOverride || SHAPE_MAP[activeShape].trailColor);

    const emitCount =
      activeShape === 'butterfly'
        ? speed > 0.4
          ? 8
          : 2
        : speed > 0.6
          ? 4
          : 0;

    for (let e = 0; e < emitCount; e++) {
      const idx = cursorRef.current;
      cursorRef.current = (cursorRef.current + 1) % TRAIL_COUNT;

      const spread = activeShape === 'butterfly' ? 1.85 : 2.2;
      positions[idx * 3] = ex + (Math.random() - 0.5) * spread;
      positions[idx * 3 + 1] = ey + (Math.random() - 0.5) * spread * 0.7;
      positions[idx * 3 + 2] = ez + (Math.random() - 0.5) * 1.2;

      velocities[idx * 3] = (Math.random() - 0.5) * 0.9 - ctrl.steerX * 0.6;
      velocities[idx * 3 + 1] = 0.25 + Math.random() * 0.65;
      velocities[idx * 3 + 2] = (Math.random() - 0.5) * 0.7;

      life[idx] = 0.95 + Math.random() * 0.7;

      const bright = 0.8 + Math.random() * 0.45;
      colors[idx * 3] = trailColor.r * bright;
      colors[idx * 3 + 1] = trailColor.g * bright;
      colors[idx * 3 + 2] = trailColor.b * bright;
    }

    for (let i = 0; i < TRAIL_COUNT; i++) {
      if (life[i] > 0) {
        life[i] -= dt;
        if (life[i] <= 0) {
          positions[i * 3 + 1] = -999;
        } else {
          positions[i * 3] += velocities[i * 3] * dt;
          positions[i * 3 + 1] += velocities[i * 3 + 1] * dt;
          positions[i * 3 + 2] += velocities[i * 3 + 2] * dt;
          const fade = Math.max(0.05, Math.min(1, life[i]));
          colors[i * 3] *= 0.985 + 0.015 * fade;
          colors[i * 3 + 1] *= 0.985 + 0.015 * fade;
          colors[i * 3 + 2] *= 0.985 + 0.015 * fade;
        }
      }
    }

    if (geomRef.current) {
      (geomRef.current.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (geomRef.current.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    }
  });

  return (
    <points frustumCulled={false}>
      <bufferGeometry ref={geomRef}>
        <bufferAttribute attach="attributes-position" count={TRAIL_COUNT} array={positions} itemSize={3} />
        <bufferAttribute attach="attributes-color" count={TRAIL_COUNT} array={colors} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial
        size={0.28}
        vertexColors
        transparent
        opacity={0.86}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Image-3 Long-Exposure Golden Steel-Wool Sparkler Fireworks              */
/*    - Ascending golden comet rocket                                         */
/*    - 16-Ray Starburst Diffraction Flare at detonation                      */
/*    - Dense swirling golden-amber cascading filaments + jewel micro-sparks  */
/* -------------------------------------------------------------------------- */

const SHELL_SLOTS = 5;
const STARS_PER_SHELL = 92;
const TRAIL_POINTS = 11; // 11 silky overlapping golden spark beads per arc!
const TOTAL_STARS = SHELL_SLOTS * STARS_PER_SHELL;
const TOTAL_SPARK_POINTS = TOTAL_STARS * TRAIL_POINTS + SHELL_SLOTS * 6;

const SPARK_VERT = /* glsl */ `
  attribute float aSize;
  attribute vec3 aColor;
  varying vec3 vColor;
  void main() {
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp((aSize * 118.0) / max(1.0, -mv.z), 1.4, 38.0);
  }
`;

const SPARK_FRAG = /* glsl */ `
  varying vec3 vColor;
  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    float halo = pow(1.0 - d * 2.0, 2.0);
    float core = exp(-d * d * 28.0);
    float crossH = exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 5.0);
    float crossV = exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 5.0);
    float alpha = halo * 0.78 + core * 0.96 + (crossH + crossV) * 0.45;
    gl_FragColor = vec4(vColor * (1.22 + core * 0.9), alpha);
  }
`;

interface ShellState {
  phase: 'idle' | 'launch' | 'burst';
  age: number;
  launchDuration: number;
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  swirlDir: number;
  primaryColor: THREE.Color;
  secondaryColor: THREE.Color;
}

export function Fireworks3D({ trigger }: { trigger: FireworkTrigger | null }) {
  const pointGeomRef = useRef<THREE.BufferGeometry>(null);
  const flashLightRef = useRef<THREE.PointLight>(null);
  const flareMeshRef = useRef<THREE.Mesh>(null);
  const slotCursorRef = useRef(0);
  const frameTickRef = useRef(0);

  const {
    shells,
    starPos,
    starVel,
    starLife,
    starMaxLife,
    starDrag,
    starGravity,
    starSwirl,
    starColor,
    starHistory,
    pointPositions,
    pointColors,
    pointSizes,
    sparkMaterial,
    flareMaterial,
  } = useMemo(() => {
    const sh: ShellState[] = Array.from({ length: SHELL_SLOTS }, () => ({
      phase: 'idle',
      age: 0,
      launchDuration: 0.36,
      startX: 0,
      startY: -8.2,
      startZ: 0,
      targetX: 0,
      targetY: 4,
      targetZ: 0,
      swirlDir: 1,
      primaryColor: new THREE.Color('#ffda78'),
      secondaryColor: new THREE.Color('#ff8c24'),
    }));

    const sPos = new Float32Array(TOTAL_STARS * 3);
    const sVel = new Float32Array(TOTAL_STARS * 3);
    const sLife = new Float32Array(TOTAL_STARS);
    const sMaxLife = new Float32Array(TOTAL_STARS);
    const sDrag = new Float32Array(TOTAL_STARS);
    const sGrav = new Float32Array(TOTAL_STARS);
    const sSwirl = new Float32Array(TOTAL_STARS);
    const sCol = new Float32Array(TOTAL_STARS * 3);
    const sHist = new Float32Array(TOTAL_STARS * TRAIL_POINTS * 3);

    const pPos = new Float32Array(TOTAL_SPARK_POINTS * 3);
    const pCol = new Float32Array(TOTAL_SPARK_POINTS * 3);
    const pSiz = new Float32Array(TOTAL_SPARK_POINTS);

    for (let i = 0; i < TOTAL_SPARK_POINTS; i++) {
      pPos[i * 3 + 1] = -999;
      pSiz[i] = 0;
    }

    const mat = new THREE.ShaderMaterial({
      vertexShader: SPARK_VERT,
      fragmentShader: SPARK_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const fMat = new THREE.ShaderMaterial({
      vertexShader: STARBURST_VERT,
      fragmentShader: STARBURST_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uColor: { value: new THREE.Color('#ffd36e') },
      },
    });

    return {
      shells: sh,
      starPos: sPos,
      starVel: sVel,
      starLife: sLife,
      starMaxLife: sMaxLife,
      starDrag: sDrag,
      starGravity: sGrav,
      starSwirl: sSwirl,
      starColor: sCol,
      starHistory: sHist,
      pointPositions: pPos,
      pointColors: pCol,
      pointSizes: pSiz,
      sparkMaterial: mat,
      flareMaterial: fMat,
    };
  }, []);

  useEffect(() => {
    return () => {
      sparkMaterial.dispose();
      flareMaterial.dispose();
    };
  }, [sparkMaterial, flareMaterial]);

  useEffect(() => {
    if (!trigger) return;
    const slot = slotCursorRef.current;
    slotCursorRef.current = (slot + 1) % SHELL_SLOTS;
    const shell = shells[slot];

    // Golden Steel-Wool Sparkler dominant palettes with ruby/emerald/champagne accents (Image 3!)
    const palettes: [string, string][] = [
      ['#fff0b8', '#ff9b24'],
      ['#ffe28a', '#e8681a'],
      ['#ffd97d', '#ff5e8a'],
      ['#fff2c6', '#ffaa2b'],
      ['#ffe599', '#5eead4'],
    ];
    const [c1, c2] = palettes[trigger.id % palettes.length];

    shell.phase = 'launch';
    shell.age = 0;
    shell.launchDuration = 0.32 + Math.random() * 0.1;
    shell.startX = trigger.origin[0] * 0.5;
    shell.startY = -7.6;
    shell.startZ = trigger.origin[2];
    shell.targetX = trigger.origin[0];
    shell.targetY = Math.max(2.6, trigger.origin[1]);
    shell.targetZ = trigger.origin[2];
    shell.swirlDir = trigger.id % 2 === 0 ? 1 : -1;
    shell.primaryColor.set(c1);
    shell.secondaryColor.set(c2);
  }, [trigger, shells]);

  const tmpCol = useMemo(() => new THREE.Color(), []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.045);
    frameTickRef.current += 1;
    const shouldShiftHistory = frameTickRef.current % 2 === 0;
    flareMaterial.uniforms.uTime.value += dt;

    let flashIntensity = 0;
    let flashX = 0;
    let flashY = 4;
    let flashZ = 0;
    let flashColor = '#ffdf8a';
    let bestFlareOpacity = 0;

    for (let s = 0; s < SHELL_SLOTS; s++) {
      const shell = shells[s];
      const rocketBase = TOTAL_STARS * TRAIL_POINTS + s * 6;

      if (shell.phase === 'launch') {
        shell.age += dt;
        const t = Math.min(1, shell.age / shell.launchDuration);

        for (let k = 0; k < 6; k++) {
          const pIdx = rocketBase + k;
          const kt = Math.max(0, t - k * 0.042);
          const ke = 1 - Math.pow(1 - kt, 2.0);
          pointPositions[pIdx * 3] = THREE.MathUtils.lerp(shell.startX, shell.targetX, kt);
          pointPositions[pIdx * 3 + 1] = THREE.MathUtils.lerp(shell.startY, shell.targetY, ke);
          pointPositions[pIdx * 3 + 2] = THREE.MathUtils.lerp(shell.startZ, shell.targetZ, kt);
          const fade = 1 - k / 6;
          pointColors[pIdx * 3] = 1.0 * fade;
          pointColors[pIdx * 3 + 1] = 0.86 * fade;
          pointColors[pIdx * 3 + 2] = 0.52 * fade;
          pointSizes[pIdx] = (2.5 - k * 0.3) * fade;
        }

        if (t >= 1) {
          shell.phase = 'burst';
          shell.age = 0;
          for (let k = 0; k < 6; k++) {
            pointPositions[(rocketBase + k) * 3 + 1] = -999;
            pointSizes[rocketBase + k] = 0;
          }

          const startIdx = s * STARS_PER_SHELL;
          for (let i = 0; i < STARS_PER_SHELL; i++) {
            const idx = startIdx + i;
            const u = Math.random();
            const v = Math.random();
            const theta = u * Math.PI * 2;
            const phi = Math.acos(2 * v - 1);
            const spd = 6.0 + Math.random() * 5.2;

            starPos[idx * 3] = shell.targetX;
            starPos[idx * 3 + 1] = shell.targetY;
            starPos[idx * 3 + 2] = shell.targetZ;

            starVel[idx * 3] = Math.sin(phi) * Math.cos(theta) * spd;
            starVel[idx * 3 + 1] = Math.cos(phi) * spd;
            starVel[idx * 3 + 2] = Math.sin(phi) * Math.sin(theta) * spd;

            const maxL = 2.6 + Math.random() * 0.95;
            starLife[idx] = maxL;
            starMaxLife[idx] = maxL;
            starDrag[idx] = 1.45;
            starGravity[idx] = 3.6;
            // Subtle vortex angular curl mimicking long-exposure steel-wool spiral arcs!
            starSwirl[idx] = shell.swirlDir * (1.2 + Math.random() * 0.8);

            // 85% blazing steel-wool gold/amber, 15% ruby/emerald jewel embers like Image 3
            if (i % 7 === 0) {
              tmpCol.set(i % 14 === 0 ? '#ff4d6d' : '#4ade80');
            } else {
              tmpCol.copy(shell.primaryColor).lerp(shell.secondaryColor, Math.random() * 0.72);
            }
            starColor[idx * 3] = tmpCol.r;
            starColor[idx * 3 + 1] = tmpCol.g;
            starColor[idx * 3 + 2] = tmpCol.b;

            const histBase = idx * TRAIL_POINTS * 3;
            for (let k = 0; k < TRAIL_POINTS; k++) {
              starHistory[histBase + k * 3] = shell.targetX;
              starHistory[histBase + k * 3 + 1] = shell.targetY;
              starHistory[histBase + k * 3 + 2] = shell.targetZ;
            }
          }
        }
      } else if (shell.phase === 'burst') {
        shell.age += dt;
        if (shell.age < 0.55) {
          const fRatio = 1 - shell.age / 0.55;
          const intensity = fRatio * 7.5;
          if (intensity > flashIntensity) {
            flashIntensity = intensity;
            flashX = shell.targetX;
            flashY = shell.targetY;
            flashZ = shell.targetZ;
            flashColor = `#${shell.primaryColor.getHexString()}`;
            bestFlareOpacity = Math.pow(fRatio, 1.4);
          }
        }
        if (shell.age > 3.8) shell.phase = 'idle';
      } else {
        for (let k = 0; k < 6; k++) {
          pointPositions[(rocketBase + k) * 3 + 1] = -999;
          pointSizes[rocketBase + k] = 0;
        }
      }
    }

    for (let i = 0; i < TOTAL_STARS; i++) {
      const l = starLife[i];
      const ptBase = i * TRAIL_POINTS;

      if (l <= 0) {
        for (let k = 0; k < TRAIL_POINTS; k++) {
          pointPositions[(ptBase + k) * 3 + 1] = -999;
          pointSizes[ptBase + k] = 0;
        }
        continue;
      }

      const nextLife = l - dt;
      starLife[i] = nextLife;
      const lifeRatio = Math.max(0, nextLife / starMaxLife[i]);

      // Apply tangential vortex swirl + air drag + weeping willow gravity
      const dragFactor = Math.exp(-dt * starDrag[i]);
      const swirlAngle = starSwirl[i] * dt * (0.4 + lifeRatio * 0.6);
      const cs = Math.cos(swirlAngle);
      const sn = Math.sin(swirlAngle);
      const vx0 = starVel[i * 3];
      const vz0 = starVel[i * 3 + 2];

      starVel[i * 3] = (vx0 * cs - vz0 * sn) * dragFactor;
      starVel[i * 3 + 1] = starVel[i * 3 + 1] * dragFactor - starGravity[i] * dt;
      starVel[i * 3 + 2] = (vx0 * sn + vz0 * cs) * dragFactor;

      const nx = starPos[i * 3] + starVel[i * 3] * dt;
      const ny = starPos[i * 3 + 1] + starVel[i * 3 + 1] * dt;
      const nz = starPos[i * 3 + 2] + starVel[i * 3 + 2] * dt;
      starPos[i * 3] = nx;
      starPos[i * 3 + 1] = ny;
      starPos[i * 3 + 2] = nz;

      const histBase = i * TRAIL_POINTS * 3;
      if (shouldShiftHistory) {
        for (let k = TRAIL_POINTS - 1; k > 0; k--) {
          starHistory[histBase + k * 3] = starHistory[histBase + (k - 1) * 3];
          starHistory[histBase + k * 3 + 1] = starHistory[histBase + (k - 1) * 3 + 1];
          starHistory[histBase + k * 3 + 2] = starHistory[histBase + (k - 1) * 3 + 2];
        }
      }
      starHistory[histBase] = nx;
      starHistory[histBase + 1] = ny;
      starHistory[histBase + 2] = nz;

      const hotFlash = Math.pow(lifeRatio, 3.2) * 0.72;
      const crackle =
        lifeRatio < 0.34
          ? 0.3 + 0.7 * Math.abs(Math.sin(nextLife * 38.0 + i * 1.9))
          : 1.0;
      const lifeFade = Math.pow(lifeRatio, 0.6) * crackle;

      const cr = Math.min(1, starColor[i * 3] + hotFlash) * lifeFade;
      const cg = Math.min(1, starColor[i * 3 + 1] + hotFlash) * lifeFade;
      const cb = Math.min(1, starColor[i * 3 + 2] + hotFlash) * lifeFade;

      for (let k = 0; k < TRAIL_POINTS; k++) {
        const pIdx = ptBase + k;
        const hOff = histBase + k * 3;
        const tailFalloff = Math.pow(1 - k / TRAIL_POINTS, 1.35);

        pointPositions[pIdx * 3] = starHistory[hOff];
        pointPositions[pIdx * 3 + 1] = starHistory[hOff + 1];
        pointPositions[pIdx * 3 + 2] = starHistory[hOff + 2];

        pointColors[pIdx * 3] = cr * tailFalloff * 1.28;
        pointColors[pIdx * 3 + 1] = cg * tailFalloff * 1.28;
        pointColors[pIdx * 3 + 2] = cb * tailFalloff * 1.28;

        pointSizes[pIdx] = (k === 0 ? 2.15 : 1.32) * tailFalloff * (0.45 + lifeRatio * 0.85);
      }
    }

    if (flashLightRef.current) {
      flashLightRef.current.intensity = flashIntensity;
      if (flashIntensity > 0.05) {
        flashLightRef.current.position.set(flashX, flashY, flashZ);
        flashLightRef.current.color.set(flashColor);
      }
    }

    if (flareMeshRef.current) {
      flareMeshRef.current.visible = bestFlareOpacity > 0.02;
      if (flareMeshRef.current.visible) {
        flareMeshRef.current.position.set(flashX, flashY, flashZ);
        flareMeshRef.current.scale.setScalar(1.0 + (1 - bestFlareOpacity) * 0.85);
        flareMaterial.uniforms.uOpacity.value = bestFlareOpacity;
      }
    }

    if (pointGeomRef.current) {
      (pointGeomRef.current.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (pointGeomRef.current.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
      (pointGeomRef.current.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    }
  });

  return (
    <group>
      <pointLight ref={flashLightRef} intensity={0} distance={38} decay={1.5} />

      {/* 16-Ray Starburst Diffraction Flare at Detonation Core */}
      <mesh ref={flareMeshRef} material={flareMaterial} visible={false}>
        <planeGeometry args={[10.5, 10.5]} />
      </mesh>

      <points frustumCulled={false} material={sparkMaterial}>
        <bufferGeometry ref={pointGeomRef}>
          <bufferAttribute
            attach="attributes-position"
            count={TOTAL_SPARK_POINTS}
            array={pointPositions}
            itemSize={3}
          />
          <bufferAttribute
            attach="attributes-aColor"
            count={TOTAL_SPARK_POINTS}
            array={pointColors}
            itemSize={3}
          />
          <bufferAttribute
            attach="attributes-aSize"
            count={TOTAL_SPARK_POINTS}
            array={pointSizes}
            itemSize={1}
          />
        </bufferGeometry>
      </points>
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Ambient Cosmic Stardust Background                                      */
/* -------------------------------------------------------------------------- */

export function AmbientStardust({ count = 620 }: { count?: number }) {
  const ref = useRef<THREE.Points>(null);

  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 60;
      arr[i * 3 + 1] = (Math.random() - 0.5) * 38;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 44 - 6;
    }
    return arr;
  }, [count]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    if (ref.current) {
      ref.current.rotation.y += dt * 0.015;
    }
  });

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" count={count} array={positions} itemSize={3} />
      </bufferGeometry>
      <pointsMaterial
        size={0.14}
        color="#f0dfbe"
        transparent
        opacity={0.38}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

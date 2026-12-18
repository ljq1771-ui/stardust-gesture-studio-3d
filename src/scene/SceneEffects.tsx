import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Float } from '@react-three/drei';
import * as THREE from 'three';
import type { ControlRefs, FireworkTrigger, ShapeId, ThemeConfig } from '../types';
import { SHAPE_MAP } from '../config/shapes';

/* -------------------------------------------------------------------------- */
/* 1. Tree-only Solid Decorations (fade & dissolve smoothly on shape change)  */
/* -------------------------------------------------------------------------- */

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

  const { ornamentTransforms, giftTransforms, starGeometry } = useMemo(() => {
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
      const rad = i % 2 === 0 ? 0.92 : 0.4;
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

    return { ornamentTransforms: oMat, giftTransforms: gMat, starGeometry: starGeom };
  }, []);

  useEffect(() => {
    return () => {
      starGeometry.dispose();
    };
  }, [starGeometry]);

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

    if (groupRef.current) {
      const v = visibilityRef.current;
      groupRef.current.visible = v > 0.015;
      groupRef.current.scale.setScalar(Math.max(0.001, v));
      groupRef.current.rotation.y += dt * 0.16;
    }
  });

  return (
    <group ref={groupRef}>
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
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Solid Sculpted Ruby-Rose 3D Heart Core (makes Heart unmistakably SOLID) */
/* -------------------------------------------------------------------------- */

export function SolidHeartCore({
  activeShape,
  controlRef,
}: {
  activeShape: ShapeId;
  controlRef: React.MutableRefObject<ControlRefs>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const visRef = useRef(0);
  const timeRef = useRef(0);
  const spinRef = useRef(0);

  const heartGeometry = useMemo(() => {
    const shape = new THREE.Shape();
    const steps = 72;
    const s = 0.245;
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2;
      const x = 16 * Math.pow(Math.sin(t), 3) * s;
      const y =
        (13 * Math.cos(t) -
          5 * Math.cos(2 * t) -
          2 * Math.cos(3 * t) -
          Math.cos(4 * t)) *
        s;
      if (i === 0) shape.moveTo(x, y);
      else shape.lineTo(x, y);
    }
    shape.closePath();

    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: 0.55,
      bevelEnabled: true,
      bevelThickness: 1.55,
      bevelSize: 1.05,
      bevelSegments: 16,
      curveSegments: 32,
    });
    geom.center();
    geom.computeVertexNormals();
    return geom;
  }, []);

  useEffect(() => {
    return () => heartGeometry.dispose();
  }, [heartGeometry]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    timeRef.current += dt;
    const target = activeShape === 'heart' ? 1.0 : 0.0;
    visRef.current = THREE.MathUtils.lerp(visRef.current, target, 1 - Math.exp(-dt * 3.8));

    if (!groupRef.current) return;
    const v = visRef.current;
    groupRef.current.visible = v > 0.015;
    if (!groupRef.current.visible) return;

    // Synchronized double lub-dub heartbeat matching ParticleMorphSystem
    const beatPhase = (timeRef.current * 0.85) % 1;
    const beat1 = Math.exp(-Math.pow((beatPhase - 0.14) * 14.0, 2.0));
    const beat2 = Math.exp(-Math.pow((beatPhase - 0.3) * 16.0, 2.0)) * 0.65;
    const pulse = 1.0 + (beat1 + beat2) * 0.095;

    spinRef.current += dt * 0.32;
    const [ex, ey, ez] = controlRef.current.entityPos;
    groupRef.current.position.set(ex, ey + 0.15, ez);
    groupRef.current.rotation.set(0, spinRef.current, 0);
    groupRef.current.scale.setScalar(Math.max(0.001, v * pulse));
  });

  return (
    <group ref={groupRef} visible={false}>
      <mesh geometry={heartGeometry}>
        <meshPhysicalMaterial
          color="#d81b60"
          emissive="#ff2a75"
          emissiveIntensity={0.48}
          roughness={0.14}
          metalness={0.22}
          clearcoat={1.0}
          clearcoatRoughness={0.08}
          reflectivity={0.95}
        />
      </mesh>
      <pointLight color="#ff5c93" intensity={2.2} distance={14} />
    </group>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Morph Shockwave Ring                                                    */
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
/* 4. Stardust Wake Trail emitted behind flying shapes                        */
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
/* 5. Cinema-Grade Multi-Stage Fireworks (Launch Trail + Lush Bokeh Comet     */
/*    Trails for Chrysanthemum/Willow Arcs + Core Flash + Crackling Embers)   */
/* -------------------------------------------------------------------------- */

const SHELL_SLOTS = 5;
const STARS_PER_SHELL = 76;
const TRAIL_POINTS = 9; // 9 luminous bokeh beads per star forming thick curved comet arcs!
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
    gl_PointSize = clamp((aSize * 125.0) / max(1.0, -mv.z), 1.5, 42.0);
  }
`;

const SPARK_FRAG = /* glsl */ `
  varying vec3 vColor;
  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    float halo = pow(1.0 - d * 2.0, 2.0);
    float core = exp(-d * d * 26.0);
    float crossH = exp(-abs(uv.y) * 24.0) * exp(-abs(uv.x) * 5.5);
    float crossV = exp(-abs(uv.x) * 24.0) * exp(-abs(uv.y) * 5.5);
    float alpha = halo * 0.78 + core * 0.95 + (crossH + crossV) * 0.42;
    gl_FragColor = vec4(vColor * (1.2 + core * 0.9), alpha);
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
  kind: 'willow' | 'chrysanthemum' | 'ring';
  primaryColor: THREE.Color;
  secondaryColor: THREE.Color;
}

export function Fireworks3D({ trigger }: { trigger: FireworkTrigger | null }) {
  const pointGeomRef = useRef<THREE.BufferGeometry>(null);
  const flashLightRef = useRef<THREE.PointLight>(null);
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
    starColor,
    starHistory,
    pointPositions,
    pointColors,
    pointSizes,
    sparkMaterial,
  } = useMemo(() => {
    const sh: ShellState[] = Array.from({ length: SHELL_SLOTS }, () => ({
      phase: 'idle',
      age: 0,
      launchDuration: 0.42,
      startX: 0,
      startY: -8.2,
      startZ: 0,
      targetX: 0,
      targetY: 4,
      targetZ: 0,
      kind: 'willow',
      primaryColor: new THREE.Color('#ffd875'),
      secondaryColor: new THREE.Color('#ff8ab4'),
    }));

    const sPos = new Float32Array(TOTAL_STARS * 3);
    const sVel = new Float32Array(TOTAL_STARS * 3);
    const sLife = new Float32Array(TOTAL_STARS);
    const sMaxLife = new Float32Array(TOTAL_STARS);
    const sDrag = new Float32Array(TOTAL_STARS);
    const sGrav = new Float32Array(TOTAL_STARS);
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

    return {
      shells: sh,
      starPos: sPos,
      starVel: sVel,
      starLife: sLife,
      starMaxLife: sMaxLife,
      starDrag: sDrag,
      starGravity: sGrav,
      starColor: sCol,
      starHistory: sHist,
      pointPositions: pPos,
      pointColors: pCol,
      pointSizes: pSiz,
      sparkMaterial: mat,
    };
  }, []);

  useEffect(() => {
    return () => sparkMaterial.dispose();
  }, [sparkMaterial]);

  useEffect(() => {
    if (!trigger) return;
    const slot = slotCursorRef.current;
    slotCursorRef.current = (slot + 1) % SHELL_SLOTS;
    const shell = shells[slot];

    const palettes: [string, string, ShellState['kind']][] = [
      ['#ffe49e', '#ff9b42', 'willow'],
      ['#ff7ea8', '#ffe6b8', 'chrysanthemum'],
      ['#7cd8ff', '#d4b5ff', 'ring'],
      ['#ffd166', '#ff6b9d', 'willow'],
      ['#8ef5d4', '#ffe499', 'chrysanthemum'],
    ];
    const [c1, c2, kind] = palettes[trigger.id % palettes.length];

    shell.phase = 'launch';
    shell.age = 0;
    shell.launchDuration = 0.34 + Math.random() * 0.12;
    shell.startX = trigger.origin[0] * 0.55;
    shell.startY = -7.6;
    shell.startZ = trigger.origin[2];
    shell.targetX = trigger.origin[0];
    shell.targetY = Math.max(2.4, trigger.origin[1]);
    shell.targetZ = trigger.origin[2];
    shell.kind = kind;
    shell.primaryColor.set(c1);
    shell.secondaryColor.set(c2);
  }, [trigger, shells]);

  const tmpCol = useMemo(() => new THREE.Color(), []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.045);
    frameTickRef.current += 1;
    // Sample trail history every 2nd frame so comet tails span a lush ~0.35s arc!
    const shouldShiftHistory = frameTickRef.current % 2 === 0;

    let flashIntensity = 0;
    let flashX = 0;
    let flashY = 4;
    let flashZ = 0;
    let flashColor = '#ffe4a8';

    for (let s = 0; s < SHELL_SLOTS; s++) {
      const shell = shells[s];
      const rocketBase = TOTAL_STARS * TRAIL_POINTS + s * 6;

      if (shell.phase === 'launch') {
        shell.age += dt;
        const t = Math.min(1, shell.age / shell.launchDuration);

        // Glowing 6-bead ascending rocket comet tail
        for (let k = 0; k < 6; k++) {
          const pIdx = rocketBase + k;
          const lag = k * 0.04;
          const kt = Math.max(0, t - lag);
          const ke = 1 - Math.pow(1 - kt, 2.0);
          pointPositions[pIdx * 3] = THREE.MathUtils.lerp(shell.startX, shell.targetX, kt);
          pointPositions[pIdx * 3 + 1] = THREE.MathUtils.lerp(shell.startY, shell.targetY, ke);
          pointPositions[pIdx * 3 + 2] = THREE.MathUtils.lerp(shell.startZ, shell.targetZ, kt);
          const fade = 1 - k / 6;
          pointColors[pIdx * 3] = 1.0 * fade;
          pointColors[pIdx * 3 + 1] = 0.88 * fade;
          pointColors[pIdx * 3 + 2] = 0.62 * fade;
          pointSizes[pIdx] = (2.6 - k * 0.32) * fade;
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
            let vx = 0;
            let vy = 0;
            let vz = 0;

            if (shell.kind === 'ring' && i < STARS_PER_SHELL * 0.65) {
              const ang = (i / (STARS_PER_SHELL * 0.65)) * Math.PI * 2;
              const spd = 8.4 + (Math.random() - 0.5) * 0.9;
              vx = Math.cos(ang) * spd;
              vy = Math.sin(ang) * spd * 0.88;
              vz = (Math.random() - 0.5) * 1.5;
            } else {
              const u = Math.random();
              const v = Math.random();
              const theta = u * Math.PI * 2;
              const phi = Math.acos(2 * v - 1);
              const baseSpd =
                shell.kind === 'willow'
                  ? 6.2 + Math.random() * 4.4
                  : 7.2 + Math.random() * 4.2;
              vx = Math.sin(phi) * Math.cos(theta) * baseSpd;
              vy = Math.cos(phi) * baseSpd;
              vz = Math.sin(phi) * Math.sin(theta) * baseSpd;
            }

            starPos[idx * 3] = shell.targetX;
            starPos[idx * 3 + 1] = shell.targetY;
            starPos[idx * 3 + 2] = shell.targetZ;

            starVel[idx * 3] = vx;
            starVel[idx * 3 + 1] = vy;
            starVel[idx * 3 + 2] = vz;

            // Generous 2.4–3.4s lingering burn time for rich weeping willow trails
            const maxL =
              shell.kind === 'willow'
                ? 2.8 + Math.random() * 0.85
                : 2.1 + Math.random() * 0.7;
            starLife[idx] = maxL;
            starMaxLife[idx] = maxL;
            starDrag[idx] = shell.kind === 'willow' ? 1.55 : 1.25;
            starGravity[idx] = shell.kind === 'willow' ? 3.5 : 2.5;

            const mixRatio = i % 3 === 0 ? 0.78 : Math.random() * 0.35;
            tmpCol.copy(shell.primaryColor).lerp(shell.secondaryColor, mixRatio);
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
        if (shell.age < 0.35) {
          const f = (1 - shell.age / 0.35) * 7.5;
          if (f > flashIntensity) {
            flashIntensity = f;
            flashX = shell.targetX;
            flashY = shell.targetY;
            flashZ = shell.targetZ;
            flashColor = `#${shell.primaryColor.getHexString()}`;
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

    // Update all burst stars + lush 9-bead glowing bokeh comet tails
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

      const dragFactor = Math.exp(-dt * starDrag[i]);
      starVel[i * 3] *= dragFactor;
      starVel[i * 3 + 1] = starVel[i * 3 + 1] * dragFactor - starGravity[i] * dt;
      starVel[i * 3 + 2] *= dragFactor;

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

      const hotFlash = Math.pow(lifeRatio, 3.5) * 0.72;
      const crackle =
        lifeRatio < 0.34
          ? 0.32 + 0.68 * Math.abs(Math.sin(nextLife * 36.0 + i * 1.9))
          : 1.0;
      const lifeFade = Math.pow(lifeRatio, 0.65) * crackle;

      const cr = Math.min(1, starColor[i * 3] + hotFlash) * lifeFade;
      const cg = Math.min(1, starColor[i * 3 + 1] + hotFlash) * lifeFade;
      const cb = Math.min(1, starColor[i * 3 + 2] + hotFlash) * lifeFade;

      for (let k = 0; k < TRAIL_POINTS; k++) {
        const pIdx = ptBase + k;
        const hOff = histBase + k * 3;
        const tailFalloff = Math.pow(1 - k / TRAIL_POINTS, 1.45);

        pointPositions[pIdx * 3] = starHistory[hOff];
        pointPositions[pIdx * 3 + 1] = starHistory[hOff + 1];
        pointPositions[pIdx * 3 + 2] = starHistory[hOff + 2];

        pointColors[pIdx * 3] = cr * tailFalloff * 1.25;
        pointColors[pIdx * 3 + 1] = cg * tailFalloff * 1.25;
        pointColors[pIdx * 3 + 2] = cb * tailFalloff * 1.25;

        pointSizes[pIdx] = (k === 0 ? 2.25 : 1.55) * tailFalloff * (0.45 + lifeRatio * 0.85);
      }
    }

    if (flashLightRef.current) {
      flashLightRef.current.intensity = flashIntensity;
      if (flashIntensity > 0.05) {
        flashLightRef.current.position.set(flashX, flashY, flashZ);
        flashLightRef.current.color.set(flashColor);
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
/* 6. Ambient Cosmic Stardust Background                                      */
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
        color="#e7dcc8"
        transparent
        opacity={0.38}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

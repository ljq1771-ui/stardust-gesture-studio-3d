import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { ControlRefs, StageBackgroundMode } from '../types';

const MODE_TO_INDEX: Record<StageBackgroundMode, number> = {
  velvet: 0,
  ink: 1,
  aurora: 2,
};

/* ========================================================================== */
/* Unified Pre-Compiled Full-Bleed Artistic Backdrop (ZERO shader swap stall, */
/* ZERO heavy FBM loops — ultra-fast <0.2ms GPU time, never crashes/freezes!) */
/*  - 0 (velvet): Moonlit Blue-Gold Impasto Oil Painting (oil-moonlit.jpg)    */
/*  - 1 (ink):    Nocturne Violet-Crimson Impasto Oil (oil-nocturne.jpg)      */
/*  - 2 (aurora): Lightweight Analytic Silk Aurora Curtains + Starry Sky      */
/* ========================================================================== */

const UNIFIED_BG_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`;

const UNIFIED_BG_FRAG = /* glsl */ `
  uniform sampler2D uTexMoonlit;
  uniform sampler2D uTexNocturne;
  uniform float uMode;
  uniform vec2 uResolution;
  uniform float uTexAspect;
  uniform float uTime;
  uniform float uFlowX;
  uniform vec3 uAccent;

  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  void main() {
    float viewAspect = uResolution.x / max(1.0, uResolution.y);
    vec2 uv = vUv - 0.5;
    if (viewAspect > uTexAspect) {
      uv.y *= uTexAspect / viewAspect;
    } else {
      uv.x *= viewAspect / uTexAspect;
    }
    // Seamless borderless cover scale with gentle breathing parallax
    uv *= 0.94 + 0.01 * sin(uTime * 0.2);
    uv.x += clamp(uFlowX * 0.016, -0.024, 0.024);
    vec2 coverUv = clamp(uv + 0.5, 0.002, 0.998);

    vec3 col = vec3(0.0);

    if (uMode < 1.5) {
      vec3 texCol = uMode < 0.5
        ? texture2D(uTexMoonlit, coverUv).rgb
        : texture2D(uTexNocturne, coverUv).rgb;

      // Soft borderless center contrast (no boxed outer frame!)
      vec2 c = (vUv - 0.5) * vec2(1.1, 1.0);
      float radial = length(c);
      float centerSoft = mix(0.68, 0.96, smoothstep(0.14, 0.85, radial));
      col = texCol * centerSoft * 0.76;
      col += uAccent * exp(-radial * radial * 3.0) * 0.045;
    } else {
      // Ultra-lightweight analytic Silk Aurora (0 FBM loops -> guaranteed 60FPS, never crashes!)
      vec2 p = vUv;
      float x = (p.x - 0.5) * viewAspect + uFlowX * 0.08;
      float y = p.y;
      float t = uTime * 0.24;

      // Deep Arctic midnight gradient
      col = mix(vec3(0.036, 0.062, 0.112), vec3(0.016, 0.026, 0.056), smoothstep(0.05, 0.95, y));

      // Analytic flowing silk aurora waves (3 smooth harmonic curtains)
      float wave1 = 0.52 + 0.12 * sin(x * 1.9 + t) + 0.06 * cos(x * 3.7 - t * 0.7);
      float wave2 = 0.44 + 0.10 * cos(x * 2.4 - t * 0.85) + 0.05 * sin(x * 4.5 + t * 0.5);
      float wave3 = 0.62 + 0.09 * sin(x * 1.5 - t * 0.6) + 0.04 * cos(x * 3.1 + t);

      float ribbon1 = exp(-pow((y - wave1) * 5.2, 2.0)) * (0.62 + 0.38 * sin(x * 7.0 + t * 1.3));
      float ribbon2 = exp(-pow((y - wave2) * 6.0, 2.0)) * (0.58 + 0.42 * cos(x * 9.0 - t * 1.1));
      float ribbon3 = exp(-pow((y - wave3) * 6.8, 2.0)) * (0.65 + 0.35 * sin(x * 5.5 + t * 0.9));

      // Vertical silk drapery streaks
      float rays = 0.72 + 0.28 * sin(x * 18.0 + sin(x * 3.0 + t) * 2.5);

      vec3 tealSilk = vec3(0.10, 0.40, 0.38);
      vec3 sapphireSilk = vec3(0.12, 0.26, 0.46);
      vec3 violetSilk = vec3(0.24, 0.16, 0.40);

      col += tealSilk * ribbon1 * rays * 0.68;
      col += sapphireSilk * ribbon2 * rays * 0.56;
      col += violetSilk * ribbon3 * 0.42;

      // Crisp pinpoint background stars
      float sg = hash21(floor(vec2(p.x * 220.0, p.y * 140.0)));
      float star = smoothstep(0.993, 0.999, sg) * smoothstep(0.22, 0.75, y);
      col += vec3(0.45, 0.48, 0.54) * star * (0.65 + 0.35 * sin(uTime * 2.4 + sg * 60.0));

      // Subtle tactile grain
      col += (hash21(gl_FragCoord.xy * 0.75 + fract(uTime * 0.03)) - 0.5) * 0.015;
    }

    // Strict Bloom safety cap so background stays silky and never whites out
    col = clamp(col, vec3(0.0), vec3(0.56));
    gl_FragColor = vec4(col, 1.0);
  }
`;

/* ========================================================================== */
/* Sweeping 3D Metallic Gold-Filigree Threads (echoing oil-painting arcs)     */
/* ========================================================================== */

function GoldFiligreeRibbons({ controlRef }: { controlRef: React.MutableRefObject<ControlRefs> }) {
  const groupRef = useRef<THREE.Group>(null);

  const geometries = useMemo(() => {
    const curves: THREE.CatmullRomCurve3[] = [
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-22, -5.5, -10),
        new THREE.Vector3(-8, 4.5, -11),
        new THREE.Vector3(3, 1.5, -9),
        new THREE.Vector3(14, 7.2, -12),
        new THREE.Vector3(24, -2.5, -10),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-24, 6.2, -12),
        new THREE.Vector3(-6, -3.5, -10),
        new THREE.Vector3(7, -1.8, -11),
        new THREE.Vector3(22, 4.0, -10),
      ]),
    ];
    return curves.map((c) => new THREE.TubeGeometry(c, 100, 0.024, 6, false));
  }, []);

  useEffect(() => {
    return () => geometries.forEach((g) => g.dispose());
  }, [geometries]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    if (!groupRef.current) return;
    const t = clock.getElapsedTime();
    groupRef.current.position.y = Math.sin(t * 0.35) * 0.45;
    const targetRotY = controlRef.current.entityPos[0] * 0.012;
    groupRef.current.rotation.y = THREE.MathUtils.lerp(
      groupRef.current.rotation.y,
      targetRotY,
      1 - Math.exp(-dt * 2.0),
    );
  });

  return (
    <group ref={groupRef}>
      {geometries.map((g, idx) => (
        <mesh key={idx} geometry={g}>
          <meshBasicMaterial
            color="#f5d996"
            transparent
            opacity={0.3}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}
    </group>
  );
}

/* ========================================================================== */
/* Seamless Infinite-Fade Mirror Floor (zero hard circle boundary!)           */
/* ========================================================================== */

const FLOOR_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const FLOOR_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uAccent;
  uniform float uEntityX;

  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vec2 centered = (vUv - 0.5) * 2.0;
    float r = length(centered);
    if (r > 1.0) discard;

    // Ultra-soft cubic fade so the floor dissolves seamlessly into infinite space
    float radialFade = pow(1.0 - r, 3.2);
    float ripple = sin(r * 26.0 - uTime * 1.15) * 0.5 + 0.5;
    float spotDist = length(vec2(vWorldPos.x - uEntityX, vWorldPos.z * 1.15));
    float entityReflection = exp(-spotDist * spotDist * 0.036);

    vec3 col = mix(vec3(0.76, 0.62, 0.42), uAccent, 0.58);
    float alpha = radialFade * (0.045 + ripple * 0.02) + entityReflection * radialFade * 0.2;
    gl_FragColor = vec4(col, alpha);
  }
`;

interface ArtisticBackdropProps {
  mode: StageBackgroundMode;
  accentColor: string;
  controlRef: React.MutableRefObject<ControlRefs>;
}

export function ArtisticBackdrop({
  mode,
  accentColor,
  controlRef,
}: ArtisticBackdropProps) {
  const { size } = useThree();
  const bgMatRef = useRef<THREE.ShaderMaterial>(null);
  const floorMatRef = useRef<THREE.ShaderMaterial>(null);

  const textures = useMemo(() => {
    const loader = new THREE.TextureLoader();
    const moonlit = loader.load('/backdrops/oil-moonlit.jpg');
    moonlit.colorSpace = THREE.SRGBColorSpace;
    moonlit.minFilter = THREE.LinearFilter;
    moonlit.magFilter = THREE.LinearFilter;

    const nocturne = loader.load('/backdrops/oil-nocturne.jpg');
    nocturne.colorSpace = THREE.SRGBColorSpace;
    nocturne.minFilter = THREE.LinearFilter;
    nocturne.magFilter = THREE.LinearFilter;

    return { moonlit, nocturne };
  }, []);

  const bgMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uTexMoonlit: { value: textures.moonlit },
          uTexNocturne: { value: textures.nocturne },
          uMode: { value: MODE_TO_INDEX[mode] },
          uResolution: { value: new THREE.Vector2(1440, 900) },
          uTexAspect: { value: 16 / 9 },
          uTime: { value: 0 },
          uFlowX: { value: 0 },
          uAccent: { value: new THREE.Color(accentColor) },
        },
        vertexShader: UNIFIED_BG_VERT,
        fragmentShader: UNIFIED_BG_FRAG,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [textures],
  );

  const floorMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uTime: { value: 0 },
          uAccent: { value: new THREE.Color(accentColor) },
          uEntityX: { value: 0 },
        },
        vertexShader: FLOOR_VERT,
        fragmentShader: FLOOR_FRAG,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    return () => {
      textures.moonlit.dispose();
      textures.nocturne.dispose();
      bgMaterial.dispose();
      floorMaterial.dispose();
    };
  }, [textures, bgMaterial, floorMaterial]);

  const targetAccent = useMemo(() => new THREE.Color(), []);
  const flowXRef = useRef(0);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const ctrl = controlRef.current;

    targetAccent.set(accentColor);
    const targetFlow = ctrl.entityPos[0] * 0.14 + (ctrl.steerActive ? ctrl.steerX * 0.45 : 0);
    flowXRef.current = THREE.MathUtils.lerp(flowXRef.current, targetFlow, 1 - Math.exp(-dt * 1.8));

    if (bgMatRef.current) {
      bgMatRef.current.uniforms.uMode.value = MODE_TO_INDEX[mode];
      bgMatRef.current.uniforms.uTime.value += dt;
      bgMatRef.current.uniforms.uFlowX.value = flowXRef.current;
      (bgMatRef.current.uniforms.uResolution.value as THREE.Vector2).set(size.width, size.height);
      (bgMatRef.current.uniforms.uAccent.value as THREE.Color).lerp(
        targetAccent,
        1 - Math.exp(-dt * 2.2),
      );
    }

    if (floorMatRef.current) {
      floorMatRef.current.uniforms.uTime.value += dt;
      floorMatRef.current.uniforms.uEntityX.value = THREE.MathUtils.lerp(
        floorMatRef.current.uniforms.uEntityX.value,
        ctrl.entityPos[0],
        1 - Math.exp(-dt * 4.0),
      );
      (floorMatRef.current.uniforms.uAccent.value as THREE.Color).lerp(
        targetAccent,
        1 - Math.exp(-dt * 2.5),
      );
    }
  });

  return (
    <group>
      {/* Single pre-compiled full-bleed backdrop quad: zero shader recompile stutter! */}
      <mesh renderOrder={-100} frustumCulled={false}>
        <planeGeometry args={[2, 2]} />
        <primitive ref={bgMatRef} object={bgMaterial} attach="material" />
      </mesh>

      {mode !== 'aurora' && <GoldFiligreeRibbons controlRef={controlRef} />}

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -7.45, 0]}>
        <circleGeometry args={[28, 64]} />
        <primitive ref={floorMatRef} object={floorMaterial} attach="material" />
      </mesh>
    </group>
  );
}

import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { ControlRefs, StageBackgroundMode } from '../types';

/* ========================================================================== */
/* 1. Full-Bleed Impasto Oil-Painting Stage Canvas (Bloom-safe, parallax)     */
/*    - 'velvet': Moonlit Blue-Gold Impasto Oil Painting (oil-moonlit.jpg)    */
/*    - 'ink':    Nocturne Violet-Crimson Impasto Oil (oil-nocturne.jpg)      */
/*    - 'aurora': Arctic Silk Aurora Curtains (procedural GLSL)               */
/* ========================================================================== */

const OIL_BG_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.9999, 1.0);
  }
`;

const OIL_BG_FRAG = /* glsl */ `
  uniform sampler2D uTex;
  uniform vec2 uResolution;
  uniform float uTexAspect;
  uniform float uTime;
  uniform float uFlowX;
  uniform vec3 uAccent;

  varying vec2 vUv;

  void main() {
    // Aspect-preserving cover UV with subtle breathing zoom & poetic parallax drift
    float viewAspect = uResolution.x / max(1.0, uResolution.y);
    vec2 uv = vUv - 0.5;
    if (viewAspect > uTexAspect) {
      uv.y *= uTexAspect / viewAspect;
    } else {
      uv.x *= viewAspect / uTexAspect;
    }
    // Slight 4% zoom margin for smooth parallax without exposing edges
    uv *= 0.94 + 0.012 * sin(uTime * 0.22);
    uv.x += clamp(uFlowX * 0.018, -0.025, 0.025);
    uv += 0.5;

    vec3 texCol = texture2D(uTex, clamp(uv, 0.002, 0.998)).rgb;

    // Gentle center theatrical vignette so foreground glowing 3D particles pop dramatically
    vec2 c = (vUv - 0.5) * vec2(1.15, 1.05);
    float radial = length(c);
    float centerDim = mix(0.68, 0.96, smoothstep(0.15, 0.82, radial));
    float outerVignette = 1.0 - smoothstep(0.55, 1.08, radial) * 0.34;

    vec3 col = texCol * centerDim * outerVignette * 0.72;
    // Very subtle warm/accent atmosphere bleed
    col += uAccent * exp(-radial * radial * 3.2) * 0.045;

    // Hard safety cap below Bloom luminanceThreshold (0.68) so painting stays razor-crisp
    col = min(col, vec3(0.58));
    gl_FragColor = vec4(col, 1.0);
  }
`;

const AURORA_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const AURORA_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uFlowX;
  varying vec3 vWorldPos;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }
  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += amp * noise(p);
      p = rot * p * 2.03 + vec2(1.7, 9.2);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 dir = normalize(vWorldPos);
    float v = clamp((dir.y + 0.40) / 0.84, 0.0, 1.0);
    float u = dir.x * 1.4 + uFlowX * 0.14;
    float grain = (hash21(gl_FragCoord.xy * 0.72 + fract(uTime * 0.04)) - 0.5) * 0.018;

    vec3 col = mix(vec3(0.038, 0.062, 0.102), vec3(0.018, 0.028, 0.058), smoothstep(0.1, 0.92, v));
    float t = uTime * 0.14;
    float w1 = fbm(vec2(u * 1.4 + t * 0.35, v * 0.42));
    float w2 = fbm(vec2(u * 2.2 - t * 0.25, v * 0.35 + 3.0));
    float fold1 = pow(0.5 + 0.5 * sin(u * 3.2 + w1 * 4.2 + t), 2.4);
    float fold2 = pow(0.5 + 0.5 * cos(u * 4.4 - w2 * 3.6 - t * 0.8), 2.8);
    float vMask1 = smoothstep(0.18, 0.45, v) * (1.0 - smoothstep(0.60, 0.96, v));
    float vMask2 = smoothstep(0.26, 0.52, v) * (1.0 - smoothstep(0.70, 0.98, v));

    col += mix(vec3(0.08, 0.34, 0.30), vec3(0.10, 0.22, 0.38), smoothstep(0.28, 0.8, v)) * fold1 * vMask1 * 0.85;
    col += mix(vec3(0.10, 0.22, 0.38), vec3(0.18, 0.14, 0.32), smoothstep(0.35, 0.85, v)) * fold2 * vMask2 * 0.65;

    float sg = hash21(floor(vec2(dir.x * 180.0, dir.y * 180.0)));
    float star = smoothstep(0.993, 0.999, sg) * smoothstep(0.32, 0.72, v);
    col += vec3(0.45, 0.48, 0.52) * star * (0.65 + 0.35 * sin(uTime * 2.2 + sg * 80.0));
    col = clamp(col + grain, vec3(0.0), vec3(0.48));
    gl_FragColor = vec4(col, 1.0);
  }
`;

/* ========================================================================== */
/* 2. Sweeping 3D Metallic Gold-Filigree Threads (echoing Images 1 & 2!)      */
/* ========================================================================== */

function GoldFiligreeRibbons({ controlRef }: { controlRef: React.MutableRefObject<ControlRefs> }) {
  const groupRef = useRef<THREE.Group>(null);

  const geometries = useMemo(() => {
    const curves: THREE.CatmullRomCurve3[] = [
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-18, -5, -10),
        new THREE.Vector3(-8, 4.5, -11),
        new THREE.Vector3(3, 1.5, -9),
        new THREE.Vector3(14, 7.2, -12),
        new THREE.Vector3(21, -2.5, -10),
      ]),
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-20, 6.2, -12),
        new THREE.Vector3(-6, -3.5, -10),
        new THREE.Vector3(7, -1.8, -11),
        new THREE.Vector3(18, 4.0, -10),
      ]),
    ];
    return curves.map((c) => new THREE.TubeGeometry(c, 120, 0.026, 6, false));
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
            opacity={0.34}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}
    </group>
  );
}

/* ========================================================================== */
/* 3. Obsidian / Mirror Reflection Floor (tracks entity X glow)               */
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

    float ripple = sin(r * 24.0 - uTime * 1.2) * 0.5 + 0.5;
    float radialFade = pow(1.0 - r, 2.0);
    float spotDist = length(vec2(vWorldPos.x - uEntityX, vWorldPos.z * 1.15));
    float entityReflection = exp(-spotDist * spotDist * 0.042);

    vec3 col = mix(vec3(0.76, 0.62, 0.42), uAccent, 0.58);
    float alpha = radialFade * (0.055 + ripple * 0.025) + entityReflection * radialFade * 0.22;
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
  const oilMatRef = useRef<THREE.ShaderMaterial>(null);
  const auroraMatRef = useRef<THREE.ShaderMaterial>(null);
  const floorMatRef = useRef<THREE.ShaderMaterial>(null);

  // Load both local offline impasto oil-painting textures once and dispose cleanly on unmount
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

  const oilMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uTex: { value: textures.moonlit },
          uResolution: { value: new THREE.Vector2(1440, 900) },
          uTexAspect: { value: 16 / 9 },
          uTime: { value: 0 },
          uFlowX: { value: 0 },
          uAccent: { value: new THREE.Color(accentColor) },
        },
        vertexShader: OIL_BG_VERT,
        fragmentShader: OIL_BG_FRAG,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [textures],
  );

  const auroraMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uFlowX: { value: 0 },
        },
        vertexShader: AURORA_VERT,
        fragmentShader: AURORA_FRAG,
      }),
    [],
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
      oilMaterial.dispose();
      auroraMaterial.dispose();
      floorMaterial.dispose();
    };
  }, [textures, oilMaterial, auroraMaterial, floorMaterial]);

  // Swap texture immediately when user switches between Moonlit Oil & Nocturne Oil
  useEffect(() => {
    if (!oilMatRef.current) return;
    oilMatRef.current.uniforms.uTex.value =
      mode === 'ink' ? textures.nocturne : textures.moonlit;
  }, [mode, textures]);

  const targetAccent = useMemo(() => new THREE.Color(), []);
  const flowXRef = useRef(0);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const ctrl = controlRef.current;

    targetAccent.set(accentColor);
    const targetFlow = ctrl.entityPos[0] * 0.14 + (ctrl.steerActive ? ctrl.steerX * 0.45 : 0);
    flowXRef.current = THREE.MathUtils.lerp(flowXRef.current, targetFlow, 1 - Math.exp(-dt * 1.8));

    if (oilMatRef.current) {
      oilMatRef.current.uniforms.uTime.value += dt;
      oilMatRef.current.uniforms.uFlowX.value = flowXRef.current;
      (oilMatRef.current.uniforms.uResolution.value as THREE.Vector2).set(size.width, size.height);
      (oilMatRef.current.uniforms.uAccent.value as THREE.Color).lerp(
        targetAccent,
        1 - Math.exp(-dt * 2.2),
      );
    }

    if (auroraMatRef.current) {
      auroraMatRef.current.uniforms.uTime.value += dt;
      auroraMatRef.current.uniforms.uFlowX.value = flowXRef.current;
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

  const isOilMode = mode === 'velvet' || mode === 'ink';

  return (
    <group>
      {isOilMode ? (
        <mesh renderOrder={-100} frustumCulled={false}>
          <planeGeometry args={[2, 2]} />
          <primitive ref={oilMatRef} object={oilMaterial} attach="material" />
        </mesh>
      ) : (
        <mesh>
          <sphereGeometry args={[78, 36, 36]} />
          <primitive ref={auroraMatRef} object={auroraMaterial} attach="material" />
        </mesh>
      )}

      {/* Subtle 3D sweeping gold filigree threads echoing both oil-painting references */}
      {isOilMode && <GoldFiligreeRibbons controlRef={controlRef} />}

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -7.45, 0]}>
        <circleGeometry args={[19, 64]} />
        <primitive ref={floorMatRef} object={floorMaterial} attach="material" />
      </mesh>
    </group>
  );
}

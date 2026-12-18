import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { ControlRefs, StageBackgroundMode } from '../types';

const MODE_TO_INDEX: Record<StageBackgroundMode, number> = {
  velvet: 0,
  ink: 1,
  aurora: 2,
};

/* ========================================================================== */
/* Bloom-Safe Museum-Grade Artistic Backdrop (strictly <= 0.42 luminance so   */
/* Bloom ONLY illuminates 3D particles & fireworks, never washes out sky!)    */
/* ========================================================================== */

const BACKDROP_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const BACKDROP_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uMode;
  uniform vec3 uAccent;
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
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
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
    // Clean normalized vertical view range [0..1]
    float v = clamp((dir.y + 0.40) / 0.84, 0.0, 1.0);
    float u = dir.x * 1.4 + uFlowX * 0.14;

    // Fine cinema film grain (eliminates dark banding)
    float grain = (hash21(gl_FragCoord.xy * 0.72 + fract(uTime * 0.04)) - 0.5) * 0.018;
    vec3 col = vec3(0.0);

    if (uMode < 0.5) {
      // 0: VELVET NOCTURNE GALLERY — Deep warm obsidian velvet + subtle gallery arch glow
      vec3 deep = vec3(0.028, 0.024, 0.038);
      vec3 mid = vec3(0.075, 0.060, 0.088);
      vec3 warmGold = vec3(0.18, 0.135, 0.095);

      float drape = fbm(vec2(u * 1.6, v * 0.7 + uTime * 0.012));
      float spot = exp(-dot(vec2(dir.x - uFlowX * 0.06, (v - 0.58) * 1.1), vec2(dir.x - uFlowX * 0.06, (v - 0.58) * 1.1)) * 2.4);
      float topCone = exp(-pow((dir.x - uFlowX * 0.08) * 1.7, 2.0)) * smoothstep(0.05, 0.95, v);

      col = mix(deep, mid, smoothstep(0.15, 0.85, drape) * 0.62 + v * 0.25);
      col += warmGold * (topCone * 0.28 + spot * 0.22);
      col += uAccent * spot * 0.075;
      col += grain;
    } else if (uMode < 1.5) {
      // 1: ORIENTAL INK WASH MIST — Deep celadon-ink sky + crisp 3-layer Sumi-e mountains + pale moon
      vec3 skyTop = vec3(0.032, 0.055, 0.072);
      vec3 skyBot = vec3(0.095, 0.145, 0.158);
      vec3 mistCol = vec3(0.24, 0.29, 0.28);

      // Subtle Xuan-paper horizontal fiber
      float paper = (noise(gl_FragCoord.xy * vec2(0.04, 0.28)) - 0.5) * 0.014;
      col = mix(skyBot, skyTop, smoothstep(0.12, 0.92, v));

      // Pale misty moon in upper right (capped below Bloom threshold so never whiteouts!)
      vec2 moonPos = vec2(0.28 + uFlowX * 0.03, 0.76);
      float mDist = length(vec2(dir.x - moonPos.x, (v - moonPos.y) * 0.68));
      float moonDisc = smoothstep(0.062, 0.046, mDist);
      float moonHalo = exp(-mDist * mDist * 18.0);
      col += vec3(0.38, 0.41, 0.38) * moonDisc;
      col += vec3(0.14, 0.19, 0.19) * moonHalo;

      // Soft drifting upper ink clouds
      float cloud = fbm(vec2(u * 1.15 - uTime * 0.022, v * 1.8));
      col += mistCol * smoothstep(0.45, 0.85, cloud) * smoothstep(0.3, 0.85, v) * 0.22;

      // 3 distinct layered Sumi-e ink mountain silhouettes
      float mx = u * 1.3;
      float hFar  = 0.45 + 0.08 * sin(mx * 2.0 + 0.4) + 0.04 * cos(mx * 4.5);
      float hMid  = 0.32 + 0.065 * sin(mx * 2.7 - 1.3) + 0.03 * sin(mx * 5.8);
      float hNear = 0.20 + 0.05 * cos(mx * 3.2 + 1.6) + 0.025 * sin(mx * 6.8);

      float fog1 = fbm(vec2(u * 2.1 + uTime * 0.026, v * 3.0));
      float fog2 = fbm(vec2(u * 2.5 - uTime * 0.02, v * 3.4 + 2.0));

      // Back ridge (celadon ink)
      float mFar = smoothstep(hFar + 0.012, hFar - 0.008, v);
      col = mix(col, vec3(0.055, 0.088, 0.102), mFar * 0.9);

      // Valley mist ribbon 1
      float vMist1 = exp(-pow((v - (hMid + 0.045)) * 11.0, 2.0)) * fog1;
      col = mix(col, mistCol, vMist1 * 0.48);

      // Mid ridge (deep slate ink)
      float mMid = smoothstep(hMid + 0.01, hMid - 0.007, v);
      col = mix(col, vec3(0.032, 0.052, 0.064), mMid * 0.94);

      // Valley mist ribbon 2
      float vMist2 = exp(-pow((v - (hNear + 0.035)) * 12.0, 2.0)) * fog2;
      col = mix(col, mistCol, vMist2 * 0.42);

      // Foreground wet-ink mountain
      float mNear = smoothstep(hNear + 0.008, hNear - 0.005, v);
      col = mix(col, vec3(0.016, 0.026, 0.034), mNear * 0.98);

      col += paper + grain;
    } else {
      // 2: SILK AURORA LAKE — Pure Arctic emerald-teal & sapphire silk curtains over starry night
      vec3 skyTop = vec3(0.018, 0.028, 0.058);
      vec3 skyBot = vec3(0.038, 0.062, 0.102);
      col = mix(skyBot, skyTop, smoothstep(0.1, 0.92, v));

      float t = uTime * 0.14;
      float w1 = fbm(vec2(u * 1.4 + t * 0.35, v * 0.42));
      float w2 = fbm(vec2(u * 2.2 - t * 0.25, v * 0.35 + 3.0));

      // Vertical ribbon folds (strictly cool emerald-teal & ice-blue, zero red/pink blotches!)
      float fold1 = pow(0.5 + 0.5 * sin(u * 3.2 + w1 * 4.2 + t), 2.4);
      float fold2 = pow(0.5 + 0.5 * cos(u * 4.4 - w2 * 3.6 - t * 0.8), 2.8);

      float vMask1 = smoothstep(0.18, 0.45, v) * (1.0 - smoothstep(0.60, 0.96, v));
      float vMask2 = smoothstep(0.26, 0.52, v) * (1.0 - smoothstep(0.70, 0.98, v));

      vec3 emerald = vec3(0.08, 0.34, 0.30);
      vec3 sapphire = vec3(0.10, 0.22, 0.38);
      vec3 violet = vec3(0.18, 0.14, 0.32);

      col += mix(emerald, sapphire, smoothstep(0.28, 0.8, v)) * fold1 * vMask1 * 0.85;
      col += mix(sapphire, violet, smoothstep(0.35, 0.85, v)) * fold2 * vMask2 * 0.65;

      // Crisp fine stars in upper Arctic sky
      float sg = hash21(floor(vec2(dir.x * 180.0, dir.y * 180.0)));
      float star = smoothstep(0.993, 0.999, sg) * smoothstep(0.32, 0.72, v);
      col += vec3(0.45, 0.48, 0.52) * star * (0.65 + 0.35 * sin(uTime * 2.2 + sg * 80.0));
      col += grain;
    }

    // Hard safety cap below Bloom threshold so background NEVER whites out
    col = clamp(col, vec3(0.0), vec3(0.48));
    gl_FragColor = vec4(col, 1.0);
  }
`;

/* ========================================================================== */
/* Soft Volumetric Tyndall Light Shafts                                       */
/* ========================================================================== */

const SHAFT_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SHAFT_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uOpacity;
  varying vec2 vUv;

  void main() {
    float spread = mix(0.16, 0.48, 1.0 - vUv.y);
    float dx = abs(vUv.x - 0.5) / spread;
    float beam = exp(-dx * dx * 2.6);
    float verticalFade = smoothstep(0.0, 0.34, vUv.y) * smoothstep(1.0, 0.66, vUv.y);
    float breathe = 0.82 + 0.18 * sin(uTime * 0.55 + vUv.x * 4.0);
    float alpha = beam * verticalFade * breathe * uOpacity;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

/* ========================================================================== */
/* Obsidian / Water Mirror Reflection Stage Floor                             */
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
  uniform float uMode;

  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vec2 centered = (vUv - 0.5) * 2.0;
    float r = length(centered);
    if (r > 1.0) discard;

    float ripple = sin(r * 24.0 - uTime * 1.25) * 0.5 + 0.5;
    float radialFade = pow(1.0 - r, 2.0);

    float spotDist = length(vec2(vWorldPos.x - uEntityX, vWorldPos.z * 1.15));
    float entityReflection = exp(-spotDist * spotDist * 0.042);

    vec3 baseTint = uMode > 0.5 && uMode < 1.5
      ? vec3(0.32, 0.45, 0.46)
      : uMode > 1.5
        ? vec3(0.22, 0.52, 0.56)
        : vec3(0.62, 0.52, 0.38);

    vec3 col = mix(baseTint, uAccent, 0.55);
    float alpha = radialFade * (0.065 + ripple * 0.03) + entityReflection * radialFade * 0.22;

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
  const skyMatRef = useRef<THREE.ShaderMaterial>(null);
  const floorMatRef = useRef<THREE.ShaderMaterial>(null);
  const shaftMatRef = useRef<THREE.ShaderMaterial>(null);
  const shaftsGroupRef = useRef<THREE.Group>(null);

  const skyMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uMode: { value: MODE_TO_INDEX[mode] },
          uAccent: { value: new THREE.Color(accentColor) },
          uFlowX: { value: 0 },
        },
        vertexShader: BACKDROP_VERT,
        fragmentShader: BACKDROP_FRAG,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const shaftMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uColor: { value: new THREE.Color('#e8cfa0') },
          uOpacity: { value: 0.055 },
        },
        vertexShader: SHAFT_VERT,
        fragmentShader: SHAFT_FRAG,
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
          uMode: { value: MODE_TO_INDEX[mode] },
        },
        vertexShader: FLOOR_VERT,
        fragmentShader: FLOOR_FRAG,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    return () => {
      skyMaterial.dispose();
      shaftMaterial.dispose();
      floorMaterial.dispose();
    };
  }, [skyMaterial, shaftMaterial, floorMaterial]);

  const targetAccent = useMemo(() => new THREE.Color(), []);
  const targetShaft = useMemo(() => new THREE.Color(), []);
  const flowXRef = useRef(0);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    const ctrl = controlRef.current;

    targetAccent.set(accentColor);
    const modeIdx = MODE_TO_INDEX[mode];

    const targetFlow = ctrl.entityPos[0] * 0.14 + (ctrl.steerActive ? ctrl.steerX * 0.45 : 0);
    flowXRef.current = THREE.MathUtils.lerp(flowXRef.current, targetFlow, 1 - Math.exp(-dt * 1.8));

    if (skyMatRef.current) {
      skyMatRef.current.uniforms.uTime.value += dt;
      skyMatRef.current.uniforms.uMode.value = modeIdx;
      skyMatRef.current.uniforms.uFlowX.value = flowXRef.current;
      (skyMatRef.current.uniforms.uAccent.value as THREE.Color).lerp(
        targetAccent,
        1 - Math.exp(-dt * 2.2),
      );
    }

    if (floorMatRef.current) {
      floorMatRef.current.uniforms.uTime.value += dt;
      floorMatRef.current.uniforms.uMode.value = modeIdx;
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

    if (shaftMatRef.current) {
      shaftMatRef.current.uniforms.uTime.value += dt;
      if (mode === 'velvet') targetShaft.set('#e8cfa0').lerp(targetAccent, 0.25);
      else if (mode === 'ink') targetShaft.set('#9ec7c2');
      else targetShaft.set('#56c8c0');

      (shaftMatRef.current.uniforms.uColor.value as THREE.Color).lerp(
        targetShaft,
        1 - Math.exp(-dt * 2.5),
      );
      shaftMatRef.current.uniforms.uOpacity.value = mode === 'velvet' ? 0.06 : 0.04;
    }

    if (shaftsGroupRef.current) {
      shaftsGroupRef.current.rotation.z = -0.18 + flowXRef.current * 0.06;
    }
  });

  return (
    <group>
      <mesh>
        <sphereGeometry args={[78, 42, 42]} />
        <primitive ref={skyMatRef} object={skyMaterial} attach="material" />
      </mesh>

      <group ref={shaftsGroupRef} position={[0, 5.5, -14]}>
        <mesh position={[-5.5, 0, 0]} rotation={[0, 0, -0.12]}>
          <planeGeometry args={[12, 34]} />
          <primitive ref={shaftMatRef} object={shaftMaterial} attach="material" />
        </mesh>
        <mesh position={[3.2, 1.5, -2]} rotation={[0, 0, 0.08]}>
          <planeGeometry args={[15, 36]} />
          <primitive object={shaftMaterial} attach="material" />
        </mesh>
      </group>

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -7.45, 0]}>
        <circleGeometry args={[19, 64]} />
        <primitive ref={floorMatRef} object={floorMaterial} attach="material" />
      </mesh>
    </group>
  );
}

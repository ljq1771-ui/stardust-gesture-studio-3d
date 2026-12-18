import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { BrandAssetConfig, ControlRefs, ShapeId } from '../types';

const RELIEF_VERT = /* glsl */ `
  uniform sampler2D uDepthMap;
  uniform float uRelief;
  uniform float uTime;
  uniform float uDissolve;

  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying float vDepth;
  varying float vDissolveLift;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    vUv = uv;
    float depth = texture2D(uDepthMap, uv).r;
    vDepth = depth;

    // Smooth central-difference normal from the blurred sculptural depth map
    float eps = 0.012;
    float dL = texture2D(uDepthMap, uv - vec2(eps, 0.0)).r;
    float dR = texture2D(uDepthMap, uv + vec2(eps, 0.0)).r;
    float dD = texture2D(uDepthMap, uv - vec2(0.0, eps)).r;
    float dU = texture2D(uDepthMap, uv + vec2(0.0, eps)).r;

    float reliefAmp = uRelief * 1.65;
    vec3 localNormal = normalize(vec3(
      (dL - dR) * reliefAmp * 2.4,
      (dD - dU) * reliefAmp * 2.4,
      1.0
    ));

    vec3 pos = position;
    // Sculptural 2.5D bas-relief displacement + ultra-subtle holographic float
    pos.z += (depth - 0.42) * reliefAmp;
    pos.z += sin(uTime * 1.1 + pos.x * 0.25) * 0.04;

    // Edge-to-center stardust peel & outward drift right as dissolve sweeps across
    vec2 centered = (uv - 0.5) * 2.0;
    float radial = clamp(length(centered * vec2(0.95, 0.92)), 0.0, 1.2);
    float n = vnoise(uv * 5.5) * 0.65 + vnoise(uv * 11.0) * 0.35;
    float field = (1.0 - smoothstep(0.08, 1.05, radial)) * 0.54 + n * 0.46;

    float peel = smoothstep(field - 0.22, field + 0.06, uDissolve);
    vDissolveLift = peel;

    if (peel > 0.001) {
      float swirlAng = peel * 2.4 + n * 3.14;
      vec2 radialDir = normalize(centered + vec2(0.0001));
      pos.xy += (radialDir * 1.15 + vec2(cos(swirlAng), sin(swirlAng)) * 0.65) * peel * peel;
      pos.z += (0.8 + n * 1.9) * peel * peel;
    }

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    vViewPos = -mvPosition.xyz;
    vNormalView = normalize(normalMatrix * localNormal);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const RELIEF_FRAG = /* glsl */ `
  uniform sampler2D uColorMap;
  uniform float uHasAlpha;
  uniform float uDissolve;
  uniform float uTime;
  uniform vec3 uAccentColor;

  varying vec2 vUv;
  varying vec3 vNormalView;
  varying vec3 vViewPos;
  varying float vDepth;
  varying float vDissolveLift;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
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
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * vnoise(p);
      p = p * 2.03 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    if (uDissolve >= 0.995) discard;

    vec4 tex = texture2D(uColorMap, vUv);

    // Organic borderless oval feathering for opaque photos; exact silhouette for transparent PNGs
    vec2 centered = (vUv - 0.5) * 2.0;
    float ovalDist = length(centered * vec2(0.96, 0.93));
    float ovalMask = 1.0 - smoothstep(0.74, 0.98, ovalDist);
    float baseAlpha = uHasAlpha > 0.5 ? tex.a : (tex.a * ovalMask);
    if (baseAlpha < 0.02) discard;

    // Noise-driven edge-to-center stardust dissolve & materialize field
    float n = fbm(vUv * 6.2 + vec2(0.0, uTime * 0.06));
    float sparkleNoise = vnoise(vUv * 38.0 + vec2(uTime * 0.5, -uTime * 0.35));
    float edgeOrder = 1.0 - smoothstep(0.06, 1.02, ovalDist);
    float field = edgeOrder * 0.52 + n * 0.48;

    // Map uDissolve [0..1] cleanly across the entire [0..1] field with margin
    float threshold = mix(-0.16, 1.12, uDissolve);
    float diff = field - threshold;
    if (diff < 0.0) discard;

    // Soft anti-aliased cut along the dissolve frontier
    float dissolveAlpha = smoothstep(0.0, 0.045, diff);

    // 3D sculptural bas-relief lighting (preserves 100% photo-crisp dark pupils & lashes!)
    vec3 N = normalize(vNormalView);
    vec3 V = normalize(vViewPos);
    vec3 L = normalize(vec3(0.45, 0.65, 1.0));
    float diffLight = dot(N, L) * 0.5 + 0.5;
    float reliefShade = mix(0.88, 1.08, diffLight);

    // Grazing Fresnel holographic rim + subtle silk light sweep across 3D contours
    float fresnel = pow(1.0 - max(0.0, dot(N, V)), 2.8);
    float sweep = pow(max(0.0, sin(vUv.x * 4.5 - vUv.y * 2.8 - uTime * 0.85)), 12.0);

    vec3 goldTint = mix(vec3(1.0, 0.84, 0.46), uAccentColor, 0.38);

    // Keep portrait base RGB gently below Bloom threshold (0.68) so skin & eyes stay razor-sharp
    vec3 col = tex.rgb * 0.84 * reliefShade;
    // Delicate iridescent rim along sculptural contours & outer feather edge
    float perimeterGlow = (1.0 - smoothstep(0.62, 0.92, ovalDist)) < 0.95
      ? smoothstep(0.62, 0.86, ovalDist) * (1.0 - smoothstep(0.86, 0.98, ovalDist))
      : 0.0;
    col += goldTint * (fresnel * 0.24 + sweep * 0.08 + perimeterGlow * 0.32 * (1.0 - uHasAlpha));

    // Luminous molten-gold stardust wavefront right along the active dissolve/materialize edge!
    float burnBand = (1.0 - smoothstep(0.0, 0.15, diff)) * smoothstep(0.005, 0.08, uDissolve);
    float emberSpark = smoothstep(0.45, 0.92, sparkleNoise) * burnBand;
    // Exceeds Bloom threshold (0.68) ONLY on the thin burning stardust frontier!
    col += goldTint * burnBand * (1.55 + emberSpark * 1.45);

    float finalAlpha = baseAlpha * dissolveAlpha;
    if (finalAlpha < 0.015) discard;

    gl_FragColor = vec4(col, finalAlpha);
  }
`;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

interface ReliefAssets {
  geometry: THREE.PlaneGeometry;
  colorTex: THREE.CanvasTexture;
  depthTex: THREE.CanvasTexture;
  hasAlpha: boolean;
}

function buildReliefAssets(img: HTMLImageElement): ReliefAssets {
  const aspect = Math.max(0.45, Math.min(2.4, img.width / Math.max(1, img.height)));
  const maxDim = 1024;
  const texW = aspect >= 1 ? Math.min(maxDim, Math.max(256, img.width)) : Math.round(Math.min(maxDim, Math.max(256, img.height)) * aspect);
  const texH = Math.max(128, Math.round(texW / aspect));

  // 1. Full-resolution crisp photographic color texture
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = texW;
  colorCanvas.height = texH;
  const cCtx = colorCanvas.getContext('2d');
  if (cCtx) {
    cCtx.imageSmoothingEnabled = true;
    cCtx.imageSmoothingQuality = 'high';
    cCtx.clearRect(0, 0, texW, texH);
    cCtx.drawImage(img, 0, 0, texW, texH);
  }

  const colorTex = new THREE.CanvasTexture(colorCanvas);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.minFilter = THREE.LinearMipmapLinearFilter;
  colorTex.magFilter = THREE.LinearFilter;
  colorTex.generateMipmaps = true;
  colorTex.needsUpdate = true;

  // 2. Smooth 128x128 sculptural depth map (luminance + gentle convex portrait dome + Gaussian blur)
  // Blurring prevents spiky artifacts on eyelashes/hair while sculpting smooth 3D cheeks, nose & forehead
  const dSize = 128;
  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = dSize;
  rawCanvas.height = dSize;
  const rCtx = rawCanvas.getContext('2d');

  let hasAlpha = false;
  if (rCtx) {
    rCtx.clearRect(0, 0, dSize, dSize);
    rCtx.drawImage(img, 0, 0, dSize, dSize);
    const imgData = rCtx.getImageData(0, 0, dSize, dSize);
    const d = imgData.data;

    let transparentCount = 0;
    const total = dSize * dSize;
    for (let i = 0; i < total; i++) {
      if (d[i * 4 + 3] < 40) transparentCount++;
    }
    hasAlpha = transparentCount > total * 0.05;

    for (let y = 0; y < dSize; y++) {
      const ny = (y / (dSize - 1) - 0.5) * 2;
      for (let x = 0; x < dSize; x++) {
        const nx = (x / (dSize - 1) - 0.5) * 2;
        const idx = (y * dSize + x) * 4;
        const a = d[idx + 3] / 255;
        const lum = (d[idx] * 0.299 + d[idx + 1] * 0.587 + d[idx + 2] * 0.114) / 255;

        // Gentle convex oval dome so portraits feel organically sculpted in 3D when tilted
        const r2 = nx * nx + ny * ny;
        const dome = Math.max(0, 1 - r2 * 0.85) * 0.36;
        const depthVal = Math.max(0, Math.min(1, (lum * 0.68 + dome) * a));
        const byte = Math.round(depthVal * 255);

        d[idx] = byte;
        d[idx + 1] = byte;
        d[idx + 2] = byte;
        d[idx + 3] = 255;
      }
    }
    rCtx.putImageData(imgData, 0, 0);
  }

  const depthCanvas = document.createElement('canvas');
  depthCanvas.width = dSize;
  depthCanvas.height = dSize;
  const dCtx = depthCanvas.getContext('2d');
  if (dCtx) {
    dCtx.filter = 'blur(3.5px)';
    dCtx.drawImage(rawCanvas, 0, 0);
    dCtx.filter = 'none';
  }

  const depthTex = new THREE.CanvasTexture(depthCanvas);
  depthTex.colorSpace = THREE.NoColorSpace;
  depthTex.minFilter = THREE.LinearFilter;
  depthTex.magFilter = THREE.LinearFilter;
  depthTex.needsUpdate = true;

  // Match exact world dimensions used by autoDesignEngine.ts so morphing stardust aligns 1:1
  const worldW = aspect >= 1 ? 13.6 : 10.6 * aspect;
  const worldH = worldW / aspect;
  const geometry = new THREE.PlaneGeometry(worldW, worldH, 128, 128);

  return { geometry, colorTex, depthTex, hasAlpha };
}

function disposeReliefAssets(assets: ReliefAssets | null) {
  if (!assets) return;
  assets.geometry.dispose();
  assets.colorTex.dispose();
  assets.depthTex.dispose();
}

interface PortraitCloud3DProps {
  activeShape: ShapeId;
  brand: BrandAssetConfig;
  accentColor?: string;
  controlRef: React.MutableRefObject<ControlRefs>;
}

/**
 * 2.5D Depth-Displaced Holographic Relief Mesh + Noise-Driven Golden Stardust Dissolve Shader:
 * - Delivers 100% photo-crisp eyes, eyelashes, eyebrows & lips via native high-res texture
 *   (replacing dot-cloud rendering which physically blurs facial micro-features).
 * - Smoothly sculpts 3D bas-relief contours with real-time directional & Fresnel rim lighting.
 * - Materializes & dissolves along an organic molten-gold stardust wavefront synchronized
 *   with the 26K/40K morphing stardust particles.
 */
export function PortraitCloud3D({
  activeShape,
  brand,
  accentColor = '#f5d28c',
  controlRef,
}: PortraitCloud3DProps) {
  const groupRef = useRef<THREE.Group>(null);
  // uDissolve: 1.0 = completely dissolved into stardust, 0.0 = 100% materialized 2.5D relief
  const dissolveRef = useRef(1.0);
  const hoverTimeRef = useRef(0);
  const yawRef = useRef(0);
  const pitchRef = useRef(0);

  const [assets, setAssets] = useState<ReliefAssets | null>(null);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: RELIEF_VERT,
        fragmentShader: RELIEF_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
        uniforms: {
          uColorMap: { value: null },
          uDepthMap: { value: null },
          uHasAlpha: { value: 0.0 },
          uRelief: { value: 1.1 },
          uDissolve: { value: 1.0 },
          uTime: { value: 0 },
          uAccentColor: { value: new THREE.Color('#f5d28c') },
        },
      }),
    [],
  );

  useEffect(() => {
    return () => material.dispose();
  }, [material]);

  useEffect(() => {
    material.uniforms.uAccentColor.value.set(accentColor);
  }, [accentColor, material]);

  useEffect(() => {
    const relief = Math.max(0.2, Math.min(2.0, brand.depthRelief || 1.1));
    material.uniforms.uRelief.value = relief;
  }, [brand.depthRelief, material]);

  useEffect(() => {
    let cancelled = false;

    if (brand.mode !== 'image' || !brand.imageDataUrl) {
      setAssets((prev) => {
        disposeReliefAssets(prev);
        return null;
      });
      return;
    }

    (async () => {
      try {
        const img = await loadImage(brand.imageDataUrl!);
        if (cancelled) return;
        const nextAssets = buildReliefAssets(img);
        if (cancelled) {
          disposeReliefAssets(nextAssets);
          return;
        }
        material.uniforms.uColorMap.value = nextAssets.colorTex;
        material.uniforms.uDepthMap.value = nextAssets.depthTex;
        material.uniforms.uHasAlpha.value = nextAssets.hasAlpha ? 1.0 : 0.0;
        // Start from dissolved state so newly uploaded image sweeps in with golden stardust!
        dissolveRef.current = 1.0;
        material.uniforms.uDissolve.value = 1.0;

        setAssets((prev) => {
          disposeReliefAssets(prev);
          return nextAssets;
        });
      } catch {
        // ignore invalid image
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [brand.mode, brand.imageDataUrl, material]);

  useEffect(() => {
    return () => {
      disposeReliefAssets(assets);
    };
  }, [assets]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    hoverTimeRef.current += dt;
    material.uniforms.uTime.value = hoverTimeRef.current;

    const shouldShow = activeShape === 'brand' && brand.mode === 'image' && assets !== null;
    const targetDissolve = shouldShow ? 0.0 : 1.0;
    // Materialize smoothly as stardust converges; dissolve crisply when bursting to next shape
    const speed = shouldShow ? 1.85 : 3.2;
    dissolveRef.current = THREE.MathUtils.lerp(
      dissolveRef.current,
      targetDissolve,
      1 - Math.exp(-dt * speed),
    );
    if (Math.abs(dissolveRef.current - targetDissolve) < 0.002) {
      dissolveRef.current = targetDissolve;
    }

    material.uniforms.uDissolve.value = dissolveRef.current;

    if (!groupRef.current) return;
    groupRef.current.visible = dissolveRef.current < 0.992;
    if (!groupRef.current.visible) return;

    const ctrl = controlRef.current;
    const swayYaw = Math.sin(hoverTimeRef.current * 0.55) * 0.16 + (ctrl.steerActive ? ctrl.steerX * 0.32 : 0);
    const swayPitch = ctrl.steerActive ? -ctrl.steerY * 0.14 : 0;
    yawRef.current = THREE.MathUtils.lerp(yawRef.current, swayYaw, 1 - Math.exp(-dt * 4.5));
    pitchRef.current = THREE.MathUtils.lerp(pitchRef.current, swayPitch, 1 - Math.exp(-dt * 4.5));

    groupRef.current.position.set(0, 0.4, 0.04);
    groupRef.current.rotation.set(pitchRef.current, yawRef.current, 0);
  });

  if (!assets) return null;

  return (
    <group ref={groupRef} visible={false}>
      <mesh geometry={assets.geometry} material={material} frustumCulled={false} renderOrder={4} />
    </group>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { BrandAssetConfig, ControlRefs, ShapeId } from '../types';

const PORTRAIT_VERT = /* glsl */ `
  attribute vec3 aColor;
  attribute float aAlpha;

  uniform float uOpacity;
  uniform float uTime;
  uniform float uPointScale;

  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    vec3 pos = position;
    // Ultra-gentle holographic float so 3D relief feels alive without blurring features
    pos.z += sin(uTime * 1.1 + pos.x * 0.25) * 0.05;

    vColor = aColor;
    vAlpha = aAlpha * uOpacity;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    // Crisp micro-dot sizing: small enough to keep eyelashes & pupils razor-sharp,
    // large enough to form a cohesive velvety portrait!
    gl_PointSize = clamp(uPointScale / max(1.0, -mvPosition.z), 1.8, 12.0);
  }
`;

const PORTRAIT_FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;

  void main() {
    if (vAlpha < 0.01) discard;
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    // Crisp anti-aliased circular micro-dot (no blurry bokeh washout!)
    float disc = smoothstep(0.5, 0.22, d);
    gl_FragColor = vec4(vColor, disc * vAlpha);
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

interface PortraitCloud3DProps {
  activeShape: ShapeId;
  brand: BrandAssetConfig;
  controlRef: React.MutableRefObject<ControlRefs>;
}

/**
 * Dedicated 65,536-particle (256x256) NormalBlending HD 3D Portrait Layer:
 * - NormalBlending renders true dark pupils, eyelashes, eyebrows & lip crevices
 *   (which AdditiveBlending physically cannot do!).
 * - Applies a 3x3 Unsharp Mask before sampling so facial features look photo-crisp.
 * - Smoothly fades in as the morphing stardust converges, and dissolves when switching shapes.
 */
export function PortraitCloud3D({
  activeShape,
  brand,
  controlRef,
}: PortraitCloud3DProps) {
  const groupRef = useRef<THREE.Group>(null);
  const visRef = useRef(0);
  const hoverTimeRef = useRef(0);
  const yawRef = useRef(0);
  const pitchRef = useRef(0);

  const [geometry, setGeometry] = useState<THREE.BufferGeometry | null>(null);

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: PORTRAIT_VERT,
        fragmentShader: PORTRAIT_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        uniforms: {
          uOpacity: { value: 0 },
          uTime: { value: 0 },
          uPointScale: { value: 68.0 },
        },
      }),
    [],
  );

  useEffect(() => {
    return () => material.dispose();
  }, [material]);

  useEffect(() => {
    let cancelled = false;

    if (brand.mode !== 'image' || !brand.imageDataUrl) {
      setGeometry((prev) => {
        prev?.dispose();
        return null;
      });
      return;
    }

    (async () => {
      try {
        const img = await loadImage(brand.imageDataUrl!);
        if (cancelled) return;

        const aspect = Math.max(0.45, Math.min(2.4, img.width / Math.max(1, img.height)));
        const targetTotal = 65536; // 256 x 256 ultra-crisp micro-dot resolution!
        const cols = Math.max(64, Math.floor(Math.sqrt(targetTotal * aspect)));
        const rows = Math.max(64, Math.floor(targetTotal / cols));

        const canvas = document.createElement('canvas');
        canvas.width = cols;
        canvas.height = rows;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.clearRect(0, 0, cols, rows);
        ctx.drawImage(img, 0, 0, cols, rows);
        const src = ctx.getImageData(0, 0, cols, rows).data;

        // Check transparency
        const total = cols * rows;
        let transparentCount = 0;
        for (let i = 0; i < total; i++) {
          if (src[i * 4 + 3] < 40) transparentCount++;
        }
        const hasTransparency = transparentCount > total * 0.05;

        // Fast 3x3 Unsharp Mask (sharpens eyes, lashes, brows, nose & lips!)
        const sharpAmount = 0.52;
        const positions: number[] = [];
        const colors: number[] = [];
        const alphas: number[] = [];

        const worldW = aspect >= 1 ? 13.6 : 10.6 * aspect;
        const worldH = worldW / aspect;
        const relief = Math.max(0.2, Math.min(2.0, brand.depthRelief || 1.1));

        for (let r = 0; r < rows; r++) {
          const vNorm = r / Math.max(1, rows - 1);
          const wy = (0.5 - vNorm) * worldH;
          const ny = (vNorm - 0.5) * 2;

          for (let c = 0; c < cols; c++) {
            const idx = r * cols + c;
            const p4 = idx * 4;
            const a = src[p4 + 3] / 255;
            if (a < 0.08) continue;

            const uNorm = c / Math.max(1, cols - 1);
            const wx = (uNorm - 0.5) * worldW;
            const nx = (uNorm - 0.5) * 2;

            let edgeFade = a;
            if (!hasTransparency) {
              const ovalDist = Math.hypot(nx * 0.94, ny * 0.92);
              edgeFade = Math.max(0, Math.min(1, 1 - Math.max(0, ovalDist - 0.8) * 3.8));
            }
            if (edgeFade < 0.04) continue;

            let red = src[p4] / 255;
            let green = src[p4 + 1] / 255;
            let blue = src[p4 + 2] / 255;

            // Apply 3x3 Unsharp Mask on interior pixels for razor-sharp facial features
            if (r > 0 && r < rows - 1 && c > 0 && c < cols - 1) {
              const up = ((r - 1) * cols + c) * 4;
              const dn = ((r + 1) * cols + c) * 4;
              const lf = (r * cols + (c - 1)) * 4;
              const rt = (r * cols + (c + 1)) * 4;

              const avgR = (src[up] + src[dn] + src[lf] + src[rt]) / (4 * 255);
              const avgG = (src[up + 1] + src[dn + 1] + src[lf + 1] + src[rt + 1]) / (4 * 255);
              const avgB = (src[up + 2] + src[dn + 2] + src[lf + 2] + src[rt + 2]) / (4 * 255);

              red = Math.min(1, Math.max(0, red + (red - avgR) * sharpAmount));
              green = Math.min(1, Math.max(0, green + (green - avgG) * sharpAmount));
              blue = Math.min(1, Math.max(0, blue + (blue - avgB) * sharpAmount));
            }

            const lum = red * 0.299 + green * 0.587 + blue * 0.114;
            const wz = (lum - 0.45) * relief * 1.45;

            // Keep highlights gently capped below Bloom threshold so skin stays crisp & natural
            positions.push(wx, wy, wz);
            colors.push(red * 0.86, green * 0.86, blue * 0.86);
            alphas.push(edgeFade * 0.96);
          }
        }

        if (cancelled) return;

        const geom = new THREE.BufferGeometry();
        geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geom.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
        geom.setAttribute('aAlpha', new THREE.Float32BufferAttribute(alphas, 1));

        setGeometry((prev) => {
          prev?.dispose();
          return geom;
        });
      } catch {
        // ignore invalid image
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [brand.mode, brand.imageDataUrl, brand.depthRelief]);

  useEffect(() => {
    return () => {
      geometry?.dispose();
    };
  }, [geometry]);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    hoverTimeRef.current += dt;
    material.uniforms.uTime.value = hoverTimeRef.current;

    const shouldShow = activeShape === 'brand' && brand.mode === 'image' && geometry !== null;
    const targetVis = shouldShow ? 1.0 : 0.0;
    visRef.current = THREE.MathUtils.lerp(visRef.current, targetVis, 1 - Math.exp(-dt * 2.8));

    material.uniforms.uOpacity.value = visRef.current;

    if (!groupRef.current) return;
    groupRef.current.visible = visRef.current > 0.015;
    if (!groupRef.current.visible) return;

    const ctrl = controlRef.current;
    const swayYaw = Math.sin(hoverTimeRef.current * 0.55) * 0.16 + (ctrl.steerActive ? ctrl.steerX * 0.32 : 0);
    const swayPitch = ctrl.steerActive ? -ctrl.steerY * 0.14 : 0;
    yawRef.current = THREE.MathUtils.lerp(yawRef.current, swayYaw, 1 - Math.exp(-dt * 4.5));
    pitchRef.current = THREE.MathUtils.lerp(pitchRef.current, swayPitch, 1 - Math.exp(-dt * 4.5));

    groupRef.current.position.set(0, 0.4, 0.06);
    groupRef.current.rotation.set(pitchRef.current, yawRef.current, 0);
  });

  if (!geometry) return null;

  return (
    <group ref={groupRef} visible={false}>
      <points geometry={geometry} material={material} frustumCulled={false} renderOrder={4} />
    </group>
  );
}

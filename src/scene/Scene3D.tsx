import { useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, PerformanceMonitor } from '@react-three/drei';
import { EffectComposer, Bloom, Vignette } from '@react-three/postprocessing';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type {
  BrandAssetConfig,
  ControlRefs,
  FireworkTrigger,
  QualityTier,
  ShapeId,
  StageBackgroundMode,
  ThemeConfig,
} from '../types';
import { QUALITY_PARTICLE_COUNTS, SHAPE_MAP } from '../config/shapes';
import type { ShapeGeometryData } from './shapeGenerators';
import { ParticleMorphSystem } from './ParticleMorphSystem';
import { PortraitCloud3D } from './PortraitCloud3D';
import { ArtisticBackdrop } from './ArtisticBackdrop';
import {
  AmbientStardust,
  Fireworks3D,
  FlightTrail3D,
  MorphShockwave3D,
  TreeDecorations,
} from './SceneEffects';

function ResponsiveCameraRig({
  controlRef,
  onCanvasReady,
}: {
  controlRef: React.MutableRefObject<ControlRefs>;
  onCanvasReady?: (canvas: HTMLCanvasElement) => void;
}) {
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const fpsAccRef = useRef({ frames: 0, elapsed: 0 });
  const { camera, size, gl } = useThree();

  useEffect(() => {
    onCanvasReady?.(gl.domElement);
  }, [gl, onCanvasReady]);

  useEffect(() => {
    const aspect = size.width / Math.max(1, size.height);
    const targetZ = aspect < 0.85 ? 31.5 : aspect < 1.25 ? 25.5 : 22.0;
    camera.position.set(0, 1.5, targetZ);
    camera.updateProjectionMatrix();
  }, [camera, size.width, size.height]);

  useFrame((_, rawDelta) => {
    // Zero-allocation FPS meter updated every 0.5s
    const acc = fpsAccRef.current;
    acc.frames += 1;
    acc.elapsed += rawDelta;
    if (acc.elapsed >= 0.5) {
      controlRef.current.fps = Math.round(acc.frames / acc.elapsed);
      acc.frames = 0;
      acc.elapsed = 0;
    }

    const dt = Math.min(rawDelta, 0.05);
    const controls = controlsRef.current;
    if (!controls) return;

    const orbitSpeed = controlRef.current.orbitSpeed;
    if (Math.abs(orbitSpeed) > 0.001) {
      const angle = controls.getAzimuthalAngle() + orbitSpeed * dt;
      const polar = controls.getPolarAngle();
      const dist = controls.object.position.length();
      controls.object.position.set(
        dist * Math.sin(polar) * Math.sin(angle),
        dist * Math.cos(polar),
        dist * Math.sin(polar) * Math.cos(angle),
      );
      controls.update();
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enablePan={false}
      enableDamping
      dampingFactor={0.06}
      minDistance={12}
      maxDistance={40}
      minPolarAngle={Math.PI * 0.2}
      maxPolarAngle={Math.PI * 0.72}
    />
  );
}

interface Scene3DProps {
  activeShape: ShapeId;
  themeConfig: ThemeConfig;
  backgroundMode: StageBackgroundMode;
  qualityTier: QualityTier;
  brandConfig: BrandAssetConfig;
  brandShapeData: ShapeGeometryData | null;
  brandRevision: number;
  brandAccent: string;
  controlRef: React.MutableRefObject<ControlRefs>;
  fireworkTrigger: FireworkTrigger | null;
  onAutoDowngrade?: (nextTier: QualityTier) => void;
  onCanvasReady?: (canvas: HTMLCanvasElement) => void;
}

export function Scene3D({
  activeShape,
  themeConfig,
  backgroundMode,
  qualityTier,
  brandConfig,
  brandShapeData,
  brandRevision,
  brandAccent,
  controlRef,
  fireworkTrigger,
  onAutoDowngrade,
  onCanvasReady,
}: Scene3DProps) {
  const [dpr, setDpr] = useState<[number, number]>(
    qualityTier === 'ultra' ? [1, 2] : qualityTier === 'standard' ? [1, 1.75] : [1, 1.25],
  );
  const [lowPerf, setLowPerf] = useState(qualityTier === 'lite');

  useEffect(() => {
    setDpr(qualityTier === 'ultra' ? [1, 2] : qualityTier === 'standard' ? [1, 1.75] : [1, 1.25]);
    setLowPerf(qualityTier === 'lite');
  }, [qualityTier]);

  const particleCount = QUALITY_PARTICLE_COUNTS[qualityTier];
  const activeAccent =
    activeShape === 'brand' ? brandAccent : SHAPE_MAP[activeShape].accent;

  return (
    <Canvas
      dpr={dpr}
      camera={{ position: [0, 1.5, 22.0], fov: 46, near: 0.1, far: 180 }}
      gl={{
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
        toneMapping: THREE.ACESFilmicToneMapping,
        toneMappingExposure: 1.14,
      }}
    >
      <PerformanceMonitor
        onDecline={() => {
          setLowPerf(true);
          setDpr([1, 1.25]);
          if (qualityTier === 'ultra') onAutoDowngrade?.('standard');
        }}
        onIncline={() => {
          if (qualityTier !== 'lite') {
            setLowPerf(false);
            setDpr(qualityTier === 'ultra' ? [1, 2] : [1, 1.75]);
          }
        }}
      />

      <ArtisticBackdrop
        mode={backgroundMode}
        accentColor={activeAccent}
        controlRef={controlRef}
      />
      <AmbientStardust count={qualityTier === 'lite' ? 320 : 620} />

      <hemisphereLight args={[themeConfig.ambientColor, '#0b0910', 0.78]} />
      <directionalLight position={[9, 14, 10]} intensity={1.18} color={themeConfig.keyLightColor} />
      <pointLight position={[-10, 4, 8]} intensity={1.05} color={themeConfig.ambientColor} distance={38} />
      <pointLight position={[10, -2, 8]} intensity={0.95} color={themeConfig.stageGlow} distance={38} />

      <ParticleMorphSystem
        activeShape={activeShape}
        themeConfig={themeConfig}
        particleCount={particleCount}
        brandShapeData={brandShapeData}
        brandRevision={brandRevision}
        controlRef={controlRef}
      />

      <PortraitCloud3D
        activeShape={activeShape}
        brand={brandConfig}
        accentColor={activeAccent}
        controlRef={controlRef}
      />

      <TreeDecorations activeShape={activeShape} themeConfig={themeConfig} />
      <MorphShockwave3D activeShape={activeShape} accentColor={activeAccent} />
      <FlightTrail3D
        activeShape={activeShape}
        trailColorOverride={activeShape === 'brand' ? brandAccent : undefined}
        controlRef={controlRef}
      />
      <Fireworks3D trigger={fireworkTrigger} />

      <ResponsiveCameraRig controlRef={controlRef} onCanvasReady={onCanvasReady} />

      <EffectComposer multisampling={0}>
        <Bloom
          mipmapBlur
          luminanceThreshold={0.68}
          intensity={lowPerf ? 0.82 : 1.15}
          radius={0.72}
        />
        <Vignette offset={0.34} darkness={0.28} />
      </EffectComposer>
    </Canvas>
  );
}

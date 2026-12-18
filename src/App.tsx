import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CommercialConfig,
  ControlRefs,
  FireworkTrigger,
  LicenseStatus,
  QualityTier,
  ShapeId,
  StageBackgroundMode,
  ThemeId,
} from './types';
import {
  DEFAULT_COMMERCIAL_CONFIG,
  QUALITY_PARTICLE_COUNTS,
  resolveTheme,
  SHAPE_LIST,
  SHAPE_MAP,
  THEME_ORDER,
} from './config/shapes';
import type { ShapeGeometryData } from './scene/shapeGenerators';
import { generateBrandParticles } from './engine/autoDesignEngine';
import { loadCommercialConfig, saveCommercialConfig } from './utils/projectStore';
import { activateLicenseCode, getActiveLicenseStatus } from './utils/licenseManager';
import {
  captureWatermarkedScreenshot,
  recordPromoVideo,
  startLiveVideoRecording,
  type LiveRecorderHandle,
} from './utils/promoCapture';
import { playFireworkChime, playFlightShimmer, playMorphChime } from './utils/soundFx';
import { Scene3D } from './scene/Scene3D';
import { StudioSidebar } from './components/StudioSidebar';
import {
  ExitFullscreenIcon,
  FullscreenIcon,
  MusicIcon,
  PowerIcon,
  ShapeVectorIcon,
  ShieldKeyIcon,
  SlidersIcon,
} from './components/Icons';

const GestureController = lazy(() =>
  import('./components/GestureController').then((m) => ({
    default: m.GestureController,
  })),
);

const SHORT_DOCK_LABELS: Record<ShapeId, string> = {
  tree: '圣诞树',
  butterfly: '蝴蝶',
  heart: '爱心',
  nebula: '星云',
  saturn: '土星',
  flower: '莲花',
  brand: '品牌',
};

export function App() {
  const [config, setConfig] = useState<CommercialConfig>(DEFAULT_COMMERCIAL_CONFIG);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [activeShape, setActiveShape] = useState<ShapeId>('tree');
  const [themeId, setThemeId] = useState<ThemeId>('aurora');
  const [cameraEnabled, setCameraEnabled] = useState(false);
  const [cameraStatus, setCameraStatus] = useState('');
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [immersive, setImmersive] = useState(false);
  const [appExited, setAppExited] = useState(false);
  const [fireworkTrigger, setFireworkTrigger] = useState<FireworkTrigger | null>(null);
  const [quickRecordingSec, setQuickRecordingSec] = useState<number | null>(null);
  const [liveRecordingSec, setLiveRecordingSec] = useState<number | null>(null);

  const [steerHintLive, setSteerHintLive] = useState('');
  const [actorLocked, setActorLocked] = useState(false);
  const [perfStats, setPerfStats] = useState({ fps: 60, inferMs: 0, thread: 'Idle' as 'Idle' | 'Worker' | 'Main' });
  const [holdInfo, setHoldInfo] = useState<{ shape: ShapeId | null; ratio: number }>({
    shape: null,
    ratio: 0,
  });

  const [brandShapeData, setBrandShapeData] = useState<ShapeGeometryData | null>(null);
  const [brandRevision, setBrandRevision] = useState(0);

  const [license, setLicense] = useState<LicenseStatus>(() => getActiveLicenseStatus());
  const [gateInput, setGateInput] = useState('');
  const [gateError, setGateError] = useState('');

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const webglCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const liveRecorderRef = useRef<LiveRecorderHandle | null>(null);
  const fireworkIdRef = useRef(0);
  const mutedRef = useRef(false);
  const keysDownRef = useRef<Set<string>>(new Set());
  const attractCursorRef = useRef(0);

  const controlRef = useRef<ControlRefs>({
    steerX: 0,
    steerY: 0,
    steerActive: false,
    orbitSpeed: 0,
    wingFlapActive: false,
    wingFlapPhase: 0,
    wingFlapBoost: 0,
    handCount: 0,
    rawHandCount: 0,
    primaryActorLocked: false,
    gestureText: '',
    steerText: '',
    holdShape: null,
    holdRatio: 0,
    lastActivityMs: performance.now(),
    attractCruising: false,
    fps: 60,
    inferMs: 0,
    visionThread: 'Idle',
    entityPos: [0, 0, 0],
    entitySpeed: 0,
  });

  // 1. Load saved config from IndexedDB
  useEffect(() => {
    let active = true;
    loadCommercialConfig().then((loaded) => {
      if (!active) return;
      setConfig(loaded);
      setConfigLoaded(true);
      if (loaded.brand.setAsOpening) {
        setActiveShape('brand');
        setThemeId('brand');
      }
      if (loaded.autoStartCamera) {
        setCameraEnabled(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // 2. Save config updates to IndexedDB
  useEffect(() => {
    if (!configLoaded) return;
    saveCommercialConfig(config);
  }, [config, configLoaded]);

  // 3. Regenerate 3D Brand particles on brand/quality change
  const particleCount = QUALITY_PARTICLE_COUNTS[config.qualityTier];
  useEffect(() => {
    let cancelled = false;
    generateBrandParticles(config.brand, particleCount).then((data) => {
      if (cancelled) return;
      setBrandShapeData(data);
      setBrandRevision((r) => r + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [config.brand, particleCount]);

  // 4. 10Hz telemetry sync
  useEffect(() => {
    const timer = window.setInterval(() => {
      const c = controlRef.current;
      const text = c.steerActive ? c.steerText : '';
      setSteerHintLive((prev) => (prev === text ? prev : text));
      setActorLocked((prev) => (prev === c.primaryActorLocked ? prev : c.primaryActorLocked));
      setPerfStats((prev) =>
        prev.fps === c.fps && prev.inferMs === c.inferMs && prev.thread === c.visionThread
          ? prev
          : { fps: c.fps, inferMs: c.inferMs, thread: c.visionThread },
      );
      setHoldInfo((prev) =>
        prev.shape === c.holdShape && Math.abs(prev.ratio - c.holdRatio) < 0.03
          ? prev
          : { shape: c.holdShape, ratio: c.holdRatio },
      );

      if (c.steerActive && c.entitySpeed > 3.2) {
        playFlightShimmer(mutedRef.current);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, []);

  // 5. Optional Attract Mode patrol when idle
  useEffect(() => {
    if (!config.attractEnabled) {
      controlRef.current.attractCruising = false;
      return;
    }

    let lastCycleMs = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const idleMs = now - controlRef.current.lastActivityMs;
      if (idleMs >= config.attractIdleSeconds * 1000) {
        controlRef.current.attractCruising = true;
        if (now - lastCycleMs >= config.attractIntervalSeconds * 1000) {
          lastCycleMs = now;
          const sequence: ShapeId[] = config.brand.includeInAttract
            ? ['tree', 'butterfly', 'heart', 'saturn', 'flower', 'brand']
            : ['tree', 'butterfly', 'heart', 'saturn', 'flower'];
          attractCursorRef.current = (attractCursorRef.current + 1) % sequence.length;
          setActiveShape(sequence[attractCursorRef.current]);
        }
      } else {
        controlRef.current.attractCruising = false;
        lastCycleMs = now;
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [
    config.attractEnabled,
    config.attractIdleSeconds,
    config.attractIntervalSeconds,
    config.brand.includeInAttract,
  ]);

  const markActivity = useCallback(() => {
    controlRef.current.lastActivityMs = performance.now();
    controlRef.current.attractCruising = false;
  }, []);

  const handleSelectShape = useCallback(
    (shape: ShapeId) => {
      markActivity();
      setActiveShape((prev) => {
        if (prev !== shape) playMorphChime(shape, mutedRef.current);
        return shape;
      });
    },
    [markActivity],
  );

  const handleCycleTheme = useCallback(() => {
    markActivity();
    const allThemes: ThemeId[] = [...THEME_ORDER, 'brand'];
    setThemeId((prev) => allThemes[(allThemes.indexOf(prev) + 1) % allThemes.length]);
  }, [markActivity]);

  const handleFirework = useCallback(() => {
    markActivity();
    fireworkIdRef.current += 1;
    const x = (Math.random() - 0.5) * 14;
    const y = 1.5 + Math.random() * 6.5;
    const z = (Math.random() - 0.5) * 6;
    setFireworkTrigger({ id: fireworkIdRef.current, origin: [x, y, z] });
    playFireworkChime(mutedRef.current);
  }, [markActivity]);

  const handleToggleMusic = useCallback(() => {
    if (!audioRef.current) {
      const audio = new Audio('/audio/silent-night-music-box.mp3');
      audio.loop = true;
      audio.volume = 0.34;
      audioRef.current = audio;
    }
    setMusicPlaying((prev) => {
      const next = !prev;
      mutedRef.current = !next;
      if (next) audioRef.current?.play().catch(() => {});
      else audioRef.current?.pause();
      return next;
    });
  }, []);

  const handleSteerButton = useCallback(
    (dx: number, dy: number, active: boolean) => {
      markActivity();
      controlRef.current.steerActive = active;
      controlRef.current.steerX = dx;
      controlRef.current.steerY = dy;
      controlRef.current.steerText = active
        ? dx > 0
          ? '向右引导 →'
          : dx < 0
            ? '向左引导 ←'
            : dy > 0
              ? '向上引导 ↑'
              : '向下引导 ↓'
        : '';
    },
    [markActivity],
  );

  const handleScreenshot = useCallback(() => {
    if (!webglCanvasRef.current) return;
    captureWatermarkedScreenshot(
      webglCanvasRef.current,
      config.brand,
      config.watermarkEnabled,
    );
  }, [config.brand, config.watermarkEnabled]);

  const handleQuickRecord6s = useCallback(async () => {
    if (!webglCanvasRef.current || quickRecordingSec !== null || liveRecordingSec !== null) return;
    setQuickRecordingSec(6);
    try {
      await recordPromoVideo(
        webglCanvasRef.current,
        config.brand,
        config.watermarkEnabled,
        6000,
        (rem) => setQuickRecordingSec(rem),
      );
    } finally {
      setQuickRecordingSec(null);
    }
  }, [config.brand, config.watermarkEnabled, quickRecordingSec, liveRecordingSec]);

  const handleToggleLiveRecord = useCallback(() => {
    if (liveRecordingSec !== null) {
      liveRecorderRef.current?.stop();
      liveRecorderRef.current = null;
      return;
    }
    if (!webglCanvasRef.current || quickRecordingSec !== null) return;
    setLiveRecordingSec(0);
    liveRecorderRef.current = startLiveVideoRecording(
      webglCanvasRef.current,
      config.brand,
      config.watermarkEnabled,
      (sec) => setLiveRecordingSec(sec),
      () => {
        setLiveRecordingSec(null);
        liveRecorderRef.current = null;
      },
    );
  }, [config.brand, config.watermarkEnabled, liveRecordingSec, quickRecordingSec]);

  const handleEnterImmersive = useCallback(() => {
    setImmersive(true);
  }, []);

  const handleExitImmersive = useCallback(() => {
    setImmersive(false);
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  const handleQuitApp = useCallback(() => {
    setCameraEnabled(false);
    audioRef.current?.pause();
    liveRecorderRef.current?.stop();
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    // Notify local Vite server to shut down cleanly
    fetch('/__shutdown', { method: 'POST', keepalive: true }).catch(() => {});
    setAppExited(true);
    window.setTimeout(() => {
      window.close();
    }, 150);
  }, []);

  const handleActivateLicense = useCallback((code: string) => {
    const res = activateLicenseCode(code);
    setLicense(res);
    return res;
  }, []);

  // Keyboard shortcuts
  useEffect(() => {
    const updateKeyboardSteer = () => {
      const keys = keysDownRef.current;
      let dx = 0;
      let dy = 0;
      if (keys.has('ArrowRight') || keys.has('KeyD')) dx += 1;
      if (keys.has('ArrowLeft') || keys.has('KeyA')) dx -= 1;
      if (keys.has('ArrowUp') || keys.has('KeyW')) dy += 1;
      if (keys.has('ArrowDown') || keys.has('KeyS')) dy -= 1;

      if (dx !== 0 || dy !== 0) {
        markActivity();
        const len = Math.hypot(dx, dy);
        controlRef.current.steerActive = true;
        controlRef.current.steerX = dx / len;
        controlRef.current.steerY = dy / len;
        controlRef.current.steerText =
          dx > 0 ? '向右飞行 →' : dx < 0 ? '向左飞行 ←' : dy > 0 ? '向上飞行 ↑' : '向下飞行 ↓';
      } else if (controlRef.current.handCount === 0) {
        controlRef.current.steerActive = false;
        controlRef.current.steerText = '';
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        handleExitImmersive();
        return;
      }

      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      const shapeIdx = Number(e.key) - 1;
      if (shapeIdx >= 0 && shapeIdx < SHAPE_LIST.length) {
        handleSelectShape(SHAPE_LIST[shapeIdx].id);
        return;
      }

      if (
        e.code === 'ArrowRight' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD'
      ) {
        keysDownRef.current.add(e.code);
        updateKeyboardSteer();
        return;
      }

      if (e.code === 'KeyT') handleCycleTheme();
      else if (e.code === 'KeyF') handleFirework();
      else if (e.code === 'KeyM') handleToggleMusic();
      else if (e.code === 'KeyC') setCameraEnabled((v) => !v);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (keysDownRef.current.delete(e.code)) {
        updateKeyboardSteer();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    handleCycleTheme,
    handleExitImmersive,
    handleFirework,
    handleSelectShape,
    handleToggleMusic,
    markActivity,
  ]);

  useEffect(() => {
    return () => {
      audioRef.current?.pause();
      liveRecorderRef.current?.stop();
    };
  }, []);

  const resolvedTheme = useMemo(
    () => resolveTheme(themeId, config.brand),
    [themeId, config.brand],
  );

  const handleAutoDowngrade = useCallback((nextTier: QualityTier) => {
    setConfig((prev) => (prev.qualityTier === nextTier ? prev : { ...prev, qualityTier: nextTier }));
  }, []);

  const showSidebar = !immersive && sidebarOpen;
  const currentShapeDef = SHAPE_MAP[activeShape];
  const displayShapeName =
    activeShape === 'brand' ? config.brand.title || currentShapeDef.name : currentShapeDef.name;

  const cameraMonitorNode = (
    <Suspense fallback={<div className="cam-loading">加载视觉引擎...</div>}>
      <GestureController
        enabled={cameraEnabled}
        variant={showSidebar ? 'inline' : 'floating'}
        mirrorCamera={config.mirrorCamera}
        autoStartCamera={config.autoStartCamera}
        controlRef={controlRef}
        onShapeChange={handleSelectShape}
        onCycleTheme={handleCycleTheme}
        onFirework={handleFirework}
        onStatusChange={setCameraStatus}
        onToggleCamera={() => {
          setCameraEnabled((prev) => {
            if (prev) setCameraStatus('');
            return !prev;
          });
        }}
        onToggleMirror={() =>
          setConfig((p) => ({ ...p, mirrorCamera: !p.mirrorCamera }))
        }
        onToggleAutoStart={(checked) =>
          setConfig((p) => ({ ...p, autoStartCamera: checked }))
        }
      />
    </Suspense>
  );

  return (
    <div className={`studio-shell ${immersive ? 'is-immersive' : ''}`}>
      {/* Desktop Top Header Bar (always accessible in normal studio window) */}
      {!immersive && (
        <header className="studio-topbar">
          <div className="topbar-left">
            <div className="topbar-brand">
              <span className="topbar-brand-name" style={{ color: config.brand.primaryColor }}>
                {config.brand.title || '星尘万象'}
              </span>
              <span className="topbar-brand-tag">3D 手势粒子工作台</span>
            </div>

            <div className="topbar-live-pill">
              <span className={`topbar-dot ${actorLocked ? 'is-locked' : ''}`} />
              <span>{displayShapeName}</span>
              {steerHintLive && <strong className="topbar-steer">{steerHintLive}</strong>}
            </div>

            <div className="topbar-perf-pill" title="实时 WebGL 渲染帧率与视觉推理线程监控">
              <span>{perfStats.fps} FPS</span>
              <span>{Math.round(particleCount / 1000)}K</span>
              {perfStats.thread !== 'Idle' && (
                <span className="topbar-perf-worker">
                  {perfStats.thread} {perfStats.inferMs}ms
                </span>
              )}
            </div>
          </div>

          <div className="topbar-right">
            <div className="topbar-bg-switch" role="group" aria-label="艺术空间背景">
              {(
                [
                  ['velvet', '月夜油画'],
                  ['ink', '暗夜紫金'],
                  ['aurora', '丝绸极光'],
                ] as [StageBackgroundMode, string][]
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  className={`topbar-seg-btn ${config.backgroundMode === mode ? 'is-active' : ''}`}
                  onClick={() => setConfig((p) => ({ ...p, backgroundMode: mode }))}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              className={`topbar-btn ${musicPlaying ? 'is-active' : ''}`}
              onClick={handleToggleMusic}
              title="切换背景音乐与交互音效 (M)"
            >
              <MusicIcon size={15} />
              <span>{musicPlaying ? '声景开' : '声景关'}</span>
            </button>

            <button
              type="button"
              className="topbar-btn"
              onClick={() => setSidebarOpen((v) => !v)}
              title="收起或展开右侧工作台"
            >
              <SlidersIcon size={15} />
              <span>{sidebarOpen ? '收起侧栏' : '展开侧栏'}</span>
            </button>

            <button
              type="button"
              className="topbar-btn is-accent"
              onClick={handleEnterImmersive}
              title="隐藏侧栏进入纯净演示视图（按 Esc 随时退出）"
            >
              <FullscreenIcon size={15} />
              <span>沉浸演示</span>
            </button>

            <button
              type="button"
              className="topbar-btn is-danger"
              onClick={handleQuitApp}
              title="停止本地服务并彻底退出程序"
            >
              <PowerIcon size={15} />
              <span>退出程序</span>
            </button>
          </div>
        </header>
      )}

      {/* Main Split Workspace: Left 3D Stage + Right Docked Sidebar */}
      <div className="studio-main">
        <main className="studio-stage">
          <Scene3D
            activeShape={activeShape}
            themeConfig={resolvedTheme}
            backgroundMode={config.backgroundMode}
            qualityTier={config.qualityTier}
            brandConfig={config.brand}
            brandShapeData={brandShapeData}
            brandRevision={brandRevision}
            brandAccent={config.brand.primaryColor}
            controlRef={controlRef}
            fireworkTrigger={fireworkTrigger}
            onAutoDowngrade={handleAutoDowngrade}
            onCanvasReady={(cvs) => {
              webglCanvasRef.current = cvs;
            }}
          />

          {/* Clear Always-Visible Exit Controls in Immersive Mode */}
          {immersive && (
            <div className="immersive-actions">
              <button
                type="button"
                className="immersive-exit-btn"
                onClick={handleExitImmersive}
                aria-label="退出沉浸演示返回工作台 (Esc)"
              >
                <ExitFullscreenIcon size={16} />
                <span>退出演示 (Esc)</span>
              </button>
              <button
                type="button"
                className="immersive-quit-btn"
                onClick={handleQuitApp}
                aria-label="停止服务并退出程序"
              >
                <PowerIcon size={16} />
                <span>退出程序</span>
              </button>
            </div>
          )}

          {/* Bottom Quick Shape Dock on Stage */}
          <nav className="stage-dock" aria-label="快捷形态切换栏">
            {SHAPE_LIST.map((shape) => {
              const isActive = shape.id === activeShape;
              const isHolding = holdInfo.shape === shape.id && holdInfo.ratio > 0.02;
              const ringAccent = shape.id === 'brand' ? config.brand.primaryColor : shape.accent;
              const circumference = 2 * Math.PI * 20;
              const dashOffset = circumference * (1 - (isHolding ? holdInfo.ratio : 0));

              return (
                <button
                  key={shape.id}
                  type="button"
                  className={`stage-dock-btn ${isActive ? 'is-active' : ''}`}
                  style={isActive ? { color: ringAccent, borderColor: `${ringAccent}88` } : undefined}
                  onClick={() => handleSelectShape(shape.id)}
                  title={`${shape.name} · ${shape.gestureTitle} (快捷键 ${shape.hotkey})`}
                >
                  {isHolding && (
                    <svg className="stage-hold-ring" viewBox="0 0 44 44" aria-hidden="true">
                      <circle
                        cx="22"
                        cy="22"
                        r="20"
                        fill="none"
                        stroke={ringAccent}
                        strokeWidth="2.5"
                        strokeDasharray={circumference}
                        strokeDashoffset={dashOffset}
                        transform="rotate(-90 22 22)"
                      />
                    </svg>
                  )}
                  <ShapeVectorIcon shape={shape.id} size={18} />
                  <span>{SHORT_DOCK_LABELS[shape.id]}</span>
                </button>
              );
            })}
          </nav>

          {/* When sidebar is collapsed or in immersive mode, keep floating camera monitor if camera is ON */}
          {!showSidebar && cameraMonitorNode}
        </main>

        {/* Right Docked Studio Sidebar (with live camera monitor pinned at the top) */}
        {showSidebar && (
          <StudioSidebar
            cameraSlot={cameraMonitorNode}
            config={config}
            activeShape={activeShape}
            themeId={themeId}
            cameraStatus={cameraStatus}
            license={license}
            quickRecordingSec={quickRecordingSec}
            liveRecordingSec={liveRecordingSec}
            onUpdateConfig={setConfig}
            onSelectShape={handleSelectShape}
            onSelectTheme={setThemeId}
            onFirework={handleFirework}
            onSteerButton={handleSteerButton}
            onScreenshot={handleScreenshot}
            onQuickRecord6s={handleQuickRecord6s}
            onToggleLiveRecord={handleToggleLiveRecord}
            onActivateLicense={handleActivateLicense}
            onImportConfig={(imported) => {
              setConfig(imported);
              setThemeId('brand');
              setActiveShape('brand');
            }}
          />
        )}
      </div>

      {/* Clean Shutdown Confirmation Overlay (in case browser tab blocks window.close) */}
      {appExited && (
        <div className="license-gate" role="dialog" aria-label="程序已安全退出">
          <div className="license-gate-card">
            <PowerIcon size={32} />
            <h2>程序已安全退出</h2>
            <p>摄像头与本地后台服务均已停止，现在可以直接关闭此浏览器标签页。</p>
          </div>
        </div>
      )}

      {/* Offline License Expiration Gate */}
      {!license.valid && (
        <div className="license-gate" role="alertdialog" aria-label="商用授权已到期">
          <div className="license-gate-card">
            <ShieldKeyIcon size={32} />
            <h2>星尘万象商用授权已到期</h2>
            <p>请输入新的离线授权码以继续使用桌面工作台。</p>
            <div className="studio-row">
              <input
                type="text"
                className="studio-input"
                value={gateInput}
                onChange={(e) => setGateInput(e.target.value)}
                placeholder="SDX-CLIENT-YYYYMMDD-XXXX"
              />
              <button
                type="button"
                className="studio-btn-primary is-compact"
                onClick={() => {
                  const res = handleActivateLicense(gateInput);
                  if (!res.valid) setGateError('授权码无效或已过期');
                  else setGateError('');
                }}
              >
                解锁激活
              </button>
            </div>
            {gateError && <div className="license-error">{gateError}</div>}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;

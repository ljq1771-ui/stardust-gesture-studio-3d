import { useEffect, useRef, useState } from 'react';
import { FilesetResolver, GestureRecognizer } from '@mediapipe/tasks-vision';
import type { ControlRefs, ShapeId } from '../types';
import { analyzeHands, type HandFrameInput } from '../vision/gestureAnalyzer';
import { GestureStateMachine } from '../vision/gestureStateMachine';
import { CameraIcon } from './Icons';

const HAND_CONNECTIONS: [number, number][] = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

interface GestureControllerProps {
  enabled: boolean;
  variant: 'inline' | 'floating';
  mirrorCamera: boolean;
  autoStartCamera: boolean;
  controlRef: React.MutableRefObject<ControlRefs>;
  onShapeChange: (shape: ShapeId) => void;
  onCycleTheme: () => void;
  onFirework: () => void;
  onStatusChange: (status: string) => void;
  onToggleCamera: () => void;
  onToggleMirror: () => void;
  onToggleAutoStart: (checked: boolean) => void;
}

export function GestureController({
  enabled,
  variant,
  mirrorCamera,
  autoStartCamera,
  controlRef,
  onShapeChange,
  onCycleTheme,
  onFirework,
  onStatusChange,
  onToggleCamera,
  onToggleMirror,
  onToggleAutoStart,
}: GestureControllerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hudBadge, setHudBadge] = useState('准备离线视觉引擎...');
  const [holdRatio, setHoldRatio] = useState(0);
  const [inFrameHands, setInFrameHands] = useState(0);
  const [threadTag, setThreadTag] = useState<'Worker' | 'Main' | ''>('');

  const callbacksRef = useRef({ onShapeChange, onCycleTheme, onFirework, onStatusChange });
  callbacksRef.current = { onShapeChange, onCycleTheme, onFirework, onStatusChange };

  const mirrorRef = useRef(mirrorCamera);
  mirrorRef.current = mirrorCamera;

  useEffect(() => {
    if (!enabled) {
      const c = controlRef.current;
      c.steerActive = false;
      c.wingFlapActive = false;
      c.handCount = 0;
      c.rawHandCount = 0;
      c.primaryActorLocked = false;
      c.holdShape = null;
      c.holdRatio = 0;
      c.inferMs = 0;
      c.visionThread = 'Idle';
      setInFrameHands(0);
      setHoldRatio(0);
      setThreadTag('');
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let worker: Worker | null = null;
    let mainRecognizer: GestureRecognizer | null = null;
    let useWorker = false;
    let workerBusy = false;
    let rafId = 0;
    let reconnectTimer = 0;
    let lastDrawnHands: HandFrameInput[] = [];
    let lastLockedIndices: number[] = [];
    let lastSteerVec = { active: false, x: 0, y: 0 };

    const stateMachine = new GestureStateMachine();

    function processInferenceResult(rawHands: HandFrameInput[], inferMs: number) {
      if (cancelled) return;
      const nowMs = performance.now();
      const mirror = mirrorRef.current;
      const analysis = analyzeHands(rawHands, mirror);
      const out = stateMachine.update(analysis, nowMs);

      lastDrawnHands = rawHands;
      lastLockedIndices = analysis.lockedIndices;
      lastSteerVec = { active: out.steerActive, x: out.steerX, y: out.steerY };

      const ctrl = controlRef.current;
      ctrl.rawHandCount = rawHands.length;
      ctrl.handCount = analysis.lockedIndices.length;
      ctrl.primaryActorLocked = analysis.lockedIndices.length > 0;
      ctrl.gestureText = analysis.gestureLabel;
      ctrl.steerText = out.steerLabel;
      ctrl.steerActive = out.steerActive;
      ctrl.steerX = out.steerX;
      ctrl.steerY = out.steerY;
      ctrl.wingFlapActive = out.wingFlapActive;
      ctrl.wingFlapBoost = out.wingFlapBoost;
      ctrl.holdShape = out.holdShape;
      ctrl.holdRatio = out.holdRatio;
      ctrl.inferMs = Math.round(inferMs * 10) / 10;

      if (ctrl.primaryActorLocked) {
        ctrl.lastActivityMs = nowMs;
        ctrl.attractCruising = false;
      }

      if (out.triggeredShape) {
        callbacksRef.current.onShapeChange(out.triggeredShape);
      }
      if (out.triggeredAction === 'theme') {
        callbacksRef.current.onCycleTheme();
      } else if (out.triggeredAction === 'firework') {
        callbacksRef.current.onFirework();
      }

      setInFrameHands(analysis.lockedIndices.length);
      setHoldRatio(out.holdRatio);
      setHudBadge(out.displayBadge);
    }

    function drawPreviewCanvas(vid: HTMLVideoElement) {
      const cvs = canvasRef.current;
      if (!cvs) return;
      const ctx = cvs.getContext('2d');
      if (!ctx) return;

      const mirror = mirrorRef.current;
      const w = cvs.width;
      const h = cvs.height;
      ctx.clearRect(0, 0, w, h);

      ctx.save();
      if (mirror) {
        ctx.translate(w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(vid, 0, 0, w, h);
      ctx.restore();

      ctx.fillStyle = 'rgba(5, 8, 22, 0.24)';
      ctx.fillRect(0, 0, w, h);

      const lockedSet = new Set(lastLockedIndices);
      lastDrawnHands.forEach((hand, hIdx) => {
        const isPrimary = lockedSet.has(hIdx);
        ctx.strokeStyle = isPrimary ? '#7cd4ff' : 'rgba(148, 163, 184, 0.35)';
        ctx.lineWidth = isPrimary ? 2.2 : 1.2;

        for (const [a, b] of HAND_CONNECTIONS) {
          const pa = hand.landmarks[a];
          const pb = hand.landmarks[b];
          const ax = (mirror ? 1 - pa.x : pa.x) * w;
          const bx = (mirror ? 1 - pb.x : pb.x) * w;
          ctx.beginPath();
          ctx.moveTo(ax, pa.y * h);
          ctx.lineTo(bx, pb.y * h);
          ctx.stroke();
        }

        ctx.fillStyle = isPrimary ? '#ffffff' : 'rgba(148, 163, 184, 0.4)';
        for (const p of hand.landmarks) {
          const px = (mirror ? 1 - p.x : p.x) * w;
          ctx.beginPath();
          ctx.arc(px, p.y * h, isPrimary ? 2.4 : 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      if (lastSteerVec.active && lastLockedIndices.length > 0) {
        const anchorHand = lastDrawnHands[lastLockedIndices[0]];
        if (anchorHand) {
          const tip = anchorHand.landmarks[8];
          const sx = (mirror ? 1 - tip.x : tip.x) * w;
          const sy = tip.y * h;
          const ex = sx + lastSteerVec.x * 48;
          const ey = sy - lastSteerVec.y * 48;

          ctx.strokeStyle = '#e8c78a';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(ex, ey);
          ctx.stroke();

          ctx.fillStyle = '#e8c78a';
          ctx.beginPath();
          ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    async function initWorkerOrFallback(): Promise<boolean> {
      // 1. Prefer dedicated Web Worker (MediaPipe official Web pattern)
      if (typeof Worker !== 'undefined' && typeof createImageBitmap === 'function') {
        try {
          const w = new Worker(new URL('../vision/gesture.worker.ts', import.meta.url), {
            type: 'module',
          });
          const ready = await new Promise<boolean>((resolve) => {
            const timeout = window.setTimeout(() => resolve(false), 12000);
            w.onmessage = (ev) => {
              if (ev.data?.type === 'READY') {
                window.clearTimeout(timeout);
                resolve(true);
              } else if (ev.data?.type === 'ERROR') {
                window.clearTimeout(timeout);
                resolve(false);
              }
            };
            w.onerror = () => {
              window.clearTimeout(timeout);
              resolve(false);
            };
            w.postMessage({ type: 'INIT', baseUrl: window.location.origin });
          });

          if (ready && !cancelled) {
            worker = w;
            useWorker = true;
            worker.onmessage = (ev) => {
              if (ev.data?.type === 'RESULT') {
                workerBusy = false;
                processInferenceResult(ev.data.hands, ev.data.inferMs);
              } else if (ev.data?.type === 'ERROR') {
                workerBusy = false;
              }
            };
            controlRef.current.visionThread = 'Worker';
            setThreadTag('Worker');
            return true;
          }
          w.terminate();
        } catch {
          // Fall through cleanly to main-thread fallback
        }
      }

      if (cancelled) return false;

      // 2. Graceful main-thread fallback
      const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
      if (cancelled) return false;
      try {
        mainRecognizer = await GestureRecognizer.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/mediapipe/models/gesture_recognizer.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numHands: 4,
          minHandDetectionConfidence: 0.52,
          minHandPresenceConfidence: 0.52,
          minTrackingConfidence: 0.5,
        });
      } catch {
        mainRecognizer = await GestureRecognizer.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/mediapipe/models/gesture_recognizer.task',
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numHands: 4,
        });
      }
      useWorker = false;
      controlRef.current.visionThread = 'Main';
      setThreadTag('Main');
      return true;
    }

    async function startCameraSession() {
      if (cancelled) return;
      try {
        setHudBadge('启动独立推理线程...');
        callbacksRef.current.onStatusChange('正在初始化离线 Web Worker 手势引擎...');

        if (!worker && !mainRecognizer) {
          const ok = await initWorkerOrFallback();
          if (!ok || cancelled) return;
        }

        setHudBadge('正在请求摄像头...');
        stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 320, height: 240, facingMode: 'user' },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          videoTrack.onended = () => {
            if (!cancelled) {
              setHudBadge('镜头断开，4秒后自动重连...');
              callbacksRef.current.onStatusChange('摄像头断开，正在自动重连...');
              reconnectTimer = window.setTimeout(startCameraSession, 4000);
            }
          };
        }

        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play();
        }

        setHudBadge('请将手举入虚线框内');
        callbacksRef.current.onStatusChange(
          useWorker
            ? '离线 Web Worker 独立线程追踪中（1 Euro 滤波 + 遮挡容忍）'
            : '离线主线程追踪中（1 Euro 滤波 + 遮挡容忍）',
        );

        let lastVideoTime = -1;

        const loop = () => {
          if (cancelled) return;
          rafId = requestAnimationFrame(loop);

          const vid = videoRef.current;
          if (!vid || vid.readyState < 2) return;

          // Always keep preview canvas silky smooth at display refresh rate
          drawPreviewCanvas(vid);

          if (vid.currentTime === lastVideoTime) return;
          lastVideoTime = vid.currentTime;

          if (useWorker && worker) {
            // Backpressure gate: never queue multiple frames into the worker
            if (!workerBusy) {
              workerBusy = true;
              const ts = performance.now();
              createImageBitmap(vid)
                .then((bitmap) => {
                  if (cancelled || !worker) {
                    bitmap.close();
                    workerBusy = false;
                    return;
                  }
                  worker.postMessage({ type: 'FRAME', bitmap, timestamp: ts }, [bitmap]);
                })
                .catch(() => {
                  workerBusy = false;
                });
            }
          } else if (mainRecognizer) {
            const t0 = performance.now();
            const res = mainRecognizer.recognizeForVideo(vid, t0);
            const inferMs = performance.now() - t0;
            const rawHands: HandFrameInput[] = (res.landmarks || []).map((lms, idx) => ({
              landmarks: lms,
              categoryName: res.gestures?.[idx]?.[0]?.categoryName ?? 'None',
              categoryScore: res.gestures?.[idx]?.[0]?.score ?? 0,
            }));
            processInferenceResult(rawHands, inferMs);
          }
        };

        rafId = requestAnimationFrame(loop);
      } catch (err) {
        const msg = err instanceof Error ? err.message : '摄像头未就绪';
        setHudBadge('无法打开摄像头，4秒后重试...');
        callbacksRef.current.onStatusChange(`摄像头未就绪：${msg}`);
        reconnectTimer = window.setTimeout(startCameraSession, 4000);
      }
    }

    startCameraSession();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(reconnectTimer);
      stateMachine.reset();
      if (stream) stream.getTracks().forEach((t) => t.stop());
      if (worker) {
        worker.postMessage({ type: 'CLOSE' });
        worker.terminate();
      }
      if (mainRecognizer) mainRecognizer.close();
      const c = controlRef.current;
      c.steerActive = false;
      c.wingFlapActive = false;
      c.handCount = 0;
      c.rawHandCount = 0;
      c.primaryActorLocked = false;
      c.holdShape = null;
      c.holdRatio = 0;
      c.inferMs = 0;
      c.visionThread = 'Idle';
    };
  }, [enabled, controlRef]);

  if (!enabled && variant === 'floating') return null;

  if (!enabled && variant === 'inline') {
    return (
      <section className="cam-card is-idle" aria-label="手势摄像头入镜监测">
        <div className="cam-placeholder">
          <div className="cam-placeholder-icon">
            <CameraIcon size={24} />
          </div>
          <div className="cam-placeholder-title">实时手势入镜监测</div>
          <div className="cam-placeholder-sub">
            独立 Web Worker 离线推理 · 1 Euro 抗抖滤波 · 距离自适应
          </div>
          <button type="button" className="studio-btn-primary" onClick={onToggleCamera}>
            <CameraIcon size={15} />
            <span>开启手势摄像头 (C)</span>
          </button>
          <label className="cam-autostart-check">
            <input
              type="checkbox"
              checked={autoStartCamera}
              onChange={(e) => onToggleAutoStart(e.target.checked)}
            />
            <span>下次打开自动开启摄像头</span>
          </label>
        </div>
      </section>
    );
  }

  return (
    <section
      className={`cam-card ${variant === 'floating' ? 'is-floating' : 'is-inline'} ${
        inFrameHands > 0 ? 'is-in-frame' : ''
      }`}
      aria-label="实时摄像头手势入镜画面"
    >
      <video ref={videoRef} playsInline muted className="cam-video-hidden" />

      <div className="cam-header">
        <span className={`cam-dot ${inFrameHands > 0 ? 'is-locked' : ''}`} />
        <span className="cam-title">{hudBadge}</span>
        {threadTag && <span className="cam-thread-tag">{threadTag}</span>}
        <button
          type="button"
          className="cam-mini-btn"
          onClick={onToggleMirror}
          title="切换水平镜像"
        >
          {mirrorCamera ? '镜像' : '原向'}
        </button>
        <button
          type="button"
          className="cam-mini-btn is-danger"
          onClick={onToggleCamera}
          title="关闭摄像头 (C)"
        >
          关闭
        </button>
      </div>

      <div className="cam-viewport">
        <canvas ref={canvasRef} width={320} height={210} className="cam-canvas" />
        <div className={`cam-frame-guide ${inFrameHands > 0 ? 'is-locked' : ''}`}>
          <span className="cam-frame-tag">
            {inFrameHands > 0 ? `已入镜 · ${inFrameHands} 只手` : '手势入镜区'}
          </span>
        </div>
        {holdRatio > 0.02 && holdRatio < 1 && (
          <div className="cam-hold-bar">
            <div
              className="cam-hold-fill"
              style={{ width: `${Math.round(holdRatio * 100)}%` }}
            />
          </div>
        )}
      </div>
    </section>
  );
}

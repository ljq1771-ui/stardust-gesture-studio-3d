import { useEffect, useRef, useState } from 'react';
import { FilesetResolver, GestureRecognizer } from '@mediapipe/tasks-vision';
import type { ControlRefs, ShapeId } from '../types';
import { analyzeHands, type HandFrameInput } from '../vision/gestureAnalyzer';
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
  /** 'inline' docks at the top of the right studio sidebar; 'floating' keeps tracking & compact preview when sidebar is hidden */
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

  const callbacksRef = useRef({ onShapeChange, onCycleTheme, onFirework, onStatusChange });
  callbacksRef.current = { onShapeChange, onCycleTheme, onFirework, onStatusChange };

  const mirrorRef = useRef(mirrorCamera);
  mirrorRef.current = mirrorCamera;

  useEffect(() => {
    if (!enabled) {
      controlRef.current.steerActive = false;
      controlRef.current.wingFlapActive = false;
      controlRef.current.handCount = 0;
      controlRef.current.rawHandCount = 0;
      controlRef.current.primaryActorLocked = false;
      controlRef.current.holdShape = null;
      controlRef.current.holdRatio = 0;
      setInFrameHands(0);
      setHoldRatio(0);
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let recognizer: GestureRecognizer | null = null;
    let rafId = 0;
    let reconnectTimer = 0;

    let pendingShape: ShapeId | null = null;
    let pendingStartMs = 0;
    let lastMorphTriggerMs = 0;
    let lastSteerActiveMs = -9999;
    let lastThemeMs = 0;
    let lastFireworkMs = 0;
    let prevFlapY: number | null = null;
    let smoothSteerX = 0;
    let smoothSteerY = 0;

    async function ensureRecognizer() {
      if (recognizer) return recognizer;
      setHudBadge('加载离线双手模型...');
      callbacksRef.current.onStatusChange('正在加载离线视觉模型...');

      const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
      if (cancelled) return null;

      try {
        recognizer = await GestureRecognizer.createFromOptions(vision, {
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
        recognizer = await GestureRecognizer.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/mediapipe/models/gesture_recognizer.task',
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          numHands: 4,
        });
      }
      return recognizer;
    }

    async function startCameraSession() {
      if (cancelled) return;
      try {
        const rec = await ensureRecognizer();
        if (cancelled || !rec) return;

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
        callbacksRef.current.onStatusChange('离线双手识别运行中');

        let lastVideoTime = -1;

        const loop = () => {
          if (cancelled) return;
          rafId = requestAnimationFrame(loop);

          const vid = videoRef.current;
          const cvs = canvasRef.current;
          if (!vid || !recognizer || vid.readyState < 2) return;
          if (vid.currentTime === lastVideoTime) return;
          lastVideoTime = vid.currentTime;

          const nowMs = performance.now();
          const result = recognizer.recognizeForVideo(vid, nowMs);

          const rawHands: HandFrameInput[] = (result.landmarks || []).map((lms, idx) => ({
            landmarks: lms,
            categoryName: result.gestures?.[idx]?.[0]?.categoryName ?? 'None',
            categoryScore: result.gestures?.[idx]?.[0]?.score ?? 0,
          }));

          const mirror = mirrorRef.current;
          const analysis = analyzeHands(rawHands, mirror);
          const ctrl = controlRef.current;

          ctrl.rawHandCount = rawHands.length;
          ctrl.handCount = analysis.lockedIndices.length;
          ctrl.primaryActorLocked = analysis.lockedIndices.length > 0;
          ctrl.gestureText = analysis.gestureLabel;
          ctrl.steerText = analysis.steerLabel;

          if (ctrl.primaryActorLocked) {
            ctrl.lastActivityMs = nowMs;
            ctrl.attractCruising = false;
          }

          // 1. Directional steering + flight guard
          if (analysis.steerActive) {
            lastSteerActiveMs = nowMs;
            smoothSteerX = smoothSteerX * 0.65 + analysis.steerX * 0.35;
            smoothSteerY = smoothSteerY * 0.65 + analysis.steerY * 0.35;
            ctrl.steerActive = true;
            ctrl.steerX = smoothSteerX;
            ctrl.steerY = smoothSteerY;
          } else {
            ctrl.steerActive = false;
            smoothSteerX *= 0.8;
            smoothSteerY *= 0.8;
          }

          const inFlightGuard = nowMs - lastSteerActiveMs < 1200;

          // 2. Butterfly wing-flap sync
          if (analysis.butterflyFlapY !== null) {
            ctrl.wingFlapActive = true;
            if (prevFlapY !== null) {
              const delta = Math.abs(analysis.butterflyFlapY - prevFlapY);
              ctrl.wingFlapBoost = Math.min(1.8, delta * 35);
            }
            prevFlapY = analysis.butterflyFlapY;
          } else {
            ctrl.wingFlapActive = false;
            ctrl.wingFlapBoost *= 0.85;
            prevFlapY = null;
          }

          // 3. Tiered hold debounce (two-hand 400ms / one-hand 750ms) + 1.2s flight guard
          const blockedByFlightGuard =
            inFlightGuard && analysis.shapeSource === 'one-hand';
          const effectiveCandidate = blockedByFlightGuard ? null : analysis.shapeCandidate;
          const holdMs = analysis.shapeSource === 'two-hand' ? 400 : 750;

          if (effectiveCandidate) {
            if (pendingShape === effectiveCandidate) {
              const elapsed = nowMs - pendingStartMs;
              const ratio = Math.min(1, elapsed / holdMs);
              setHoldRatio(ratio);
              ctrl.holdShape = effectiveCandidate;
              ctrl.holdRatio = ratio;
              if (elapsed >= holdMs && nowMs - lastMorphTriggerMs > 650) {
                lastMorphTriggerMs = nowMs;
                callbacksRef.current.onShapeChange(effectiveCandidate);
                pendingStartMs = nowMs + 99999;
                ctrl.holdRatio = 0;
              }
            } else {
              pendingShape = effectiveCandidate;
              pendingStartMs = nowMs;
              setHoldRatio(0.05);
              ctrl.holdShape = effectiveCandidate;
              ctrl.holdRatio = 0.05;
            }
          } else {
            pendingShape = null;
            setHoldRatio(0);
            ctrl.holdShape = null;
            ctrl.holdRatio = 0;
          }

          // 4. Action gestures shielded during flight guard
          if (!inFlightGuard) {
            if (analysis.actionCandidate === 'theme' && nowMs - lastThemeMs > 1400) {
              lastThemeMs = nowMs;
              callbacksRef.current.onCycleTheme();
            } else if (analysis.actionCandidate === 'firework' && nowMs - lastFireworkMs > 1100) {
              lastFireworkMs = nowMs;
              callbacksRef.current.onFirework();
            }
          }

          setInFrameHands(analysis.lockedIndices.length);
          setHudBadge(
            blockedByFlightGuard
              ? '飞行防误切保护中...'
              : analysis.lockedIndices.length > 0
                ? analysis.gestureLabel
                : '请将手举入虚线框内',
          );

          // 5. Render mirrored camera + skeletons + pointing vector onto preview canvas
          if (cvs) {
            const ctx = cvs.getContext('2d');
            if (ctx) {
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

              ctx.fillStyle = 'rgba(5, 8, 22, 0.25)';
              ctx.fillRect(0, 0, w, h);

              const lockedSet = new Set(analysis.lockedIndices);
              rawHands.forEach((hand, hIdx) => {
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

              if (analysis.steerActive && analysis.lockedIndices.length > 0) {
                const anchorHand = rawHands[analysis.lockedIndices[0]];
                if (anchorHand) {
                  const tip = anchorHand.landmarks[8];
                  const sx = (mirror ? 1 - tip.x : tip.x) * w;
                  const sy = tip.y * h;
                  const ex = sx + analysis.steerX * 48;
                  const ey = sy - analysis.steerY * 48;

                  ctx.strokeStyle = '#f5d08a';
                  ctx.lineWidth = 3;
                  ctx.beginPath();
                  ctx.moveTo(sx, sy);
                  ctx.lineTo(ex, ey);
                  ctx.stroke();

                  ctx.fillStyle = '#f5d08a';
                  ctx.beginPath();
                  ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
                  ctx.fill();
                }
              }
            }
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
      if (stream) stream.getTracks().forEach((t) => t.stop());
      if (recognizer) recognizer.close();
      controlRef.current.steerActive = false;
      controlRef.current.wingFlapActive = false;
      controlRef.current.handCount = 0;
      controlRef.current.rawHandCount = 0;
      controlRef.current.primaryActorLocked = false;
      controlRef.current.holdShape = null;
      controlRef.current.holdRatio = 0;
    };
  }, [enabled, controlRef]);

  // If camera is OFF and we're in floating/immersive mode, render nothing
  if (!enabled && variant === 'floating') return null;

  // When camera is OFF inside the right studio sidebar, render a crystal-clear framing placeholder card
  if (!enabled && variant === 'inline') {
    return (
      <section className="cam-card is-idle" aria-label="手势摄像头入镜监测">
        <div className="cam-placeholder">
          <div className="cam-placeholder-icon">
            <CameraIcon size={24} />
          </div>
          <div className="cam-placeholder-title">实时手势入镜监测</div>
          <div className="cam-placeholder-sub">
            开启后可在此实时确认双手是否入镜与手势识别状态
          </div>
          <button
            type="button"
            className="studio-btn-primary"
            onClick={onToggleCamera}
          >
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
        <button
          type="button"
          className="cam-mini-btn"
          onClick={onToggleMirror}
          title="切换水平镜像"
        >
          {mirrorCamera ? '镜像开' : '原向'}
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

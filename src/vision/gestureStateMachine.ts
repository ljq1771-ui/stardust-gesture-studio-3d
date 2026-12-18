import type { ShapeId } from '../types';
import { OneEuroFilter2D } from './oneEuroFilter';
import type { GestureAnalysisResult } from './gestureAnalyzer';

export interface ProcessedGestureFrame {
  steerActive: boolean;
  steerX: number;
  steerY: number;
  steerLabel: string;
  wingFlapActive: boolean;
  wingFlapBoost: number;
  holdShape: ShapeId | null;
  holdRatio: number;
  triggeredShape: ShapeId | null;
  triggeredAction: 'theme' | 'firework' | null;
  blockedByFlightGuard: boolean;
  inOcclusionGrace: boolean;
  displayBadge: string;
}

/**
 * SketchMotion-inspired Gesture Stability State Machine:
 * 1. One Euro Filter on steering vector (jitter-free when still, instant when fast)
 * 2. Dual-threshold Hysteresis on shape hold confirmation (no flicker on borderline poses)
 * 3. 220ms Occlusion Grace Period (survives brief 2-5 frame tracking drops / motion blur)
 * 4. 1.2s Post-Steering Flight Guard (shields one-hand morphs during & right after pointing)
 */
export class GestureStateMachine {
  private readonly steerFilter = new OneEuroFilter2D(1.8, 0.08, 1.0);

  private pendingShape: ShapeId | null = null;
  private pendingStartMs = 0;
  private lastCandidateSeenMs = 0;
  private lastMorphTriggerMs = 0;

  private lastSteerSeenMs = -9999;
  private lastSteerX = 0;
  private lastSteerY = 0;
  private lastSteerLabel = '';

  private lastThemeMs = 0;
  private lastFireworkMs = 0;
  private prevFlapY: number | null = null;
  private wingFlapBoost = 0;

  private readonly OCCLUSION_GRACE_MS = 220;
  private readonly FLIGHT_GUARD_MS = 1200;

  public reset(): void {
    this.steerFilter.reset();
    this.pendingShape = null;
    this.pendingStartMs = 0;
    this.lastCandidateSeenMs = 0;
    this.lastSteerSeenMs = -9999;
    this.prevFlapY = null;
    this.wingFlapBoost = 0;
  }

  public update(analysis: GestureAnalysisResult, nowMs: number): ProcessedGestureFrame {
    // ---------------------------------------------------------------------
    // 1. Steering with One Euro Filter + 220ms Occlusion Grace Period
    // ---------------------------------------------------------------------
    let steerActive = false;
    let steerX = 0;
    let steerY = 0;
    let steerLabel = '';
    let inOcclusionGrace = false;

    if (analysis.steerActive) {
      this.lastSteerSeenMs = nowMs;
      const [fx, fy] = this.steerFilter.filter(analysis.steerX, analysis.steerY, nowMs);
      const len = Math.hypot(fx, fy) || 1;
      this.lastSteerX = fx / len;
      this.lastSteerY = fy / len;
      this.lastSteerLabel = analysis.steerLabel;
      steerActive = true;
      steerX = this.lastSteerX;
      steerY = this.lastSteerY;
      steerLabel = this.lastSteerLabel;
    } else if (nowMs - this.lastSteerSeenMs < this.OCCLUSION_GRACE_MS) {
      // Hold steady through brief tracking drop
      steerActive = true;
      steerX = this.lastSteerX;
      steerY = this.lastSteerY;
      steerLabel = this.lastSteerLabel;
      inOcclusionGrace = true;
    } else {
      this.steerFilter.reset();
    }

    const inFlightGuard = nowMs - this.lastSteerSeenMs < this.FLIGHT_GUARD_MS;

    // ---------------------------------------------------------------------
    // 2. Butterfly live wing-flap velocity sync
    // ---------------------------------------------------------------------
    let wingFlapActive = false;
    if (analysis.butterflyFlapY !== null) {
      wingFlapActive = true;
      if (this.prevFlapY !== null) {
        const delta = Math.abs(analysis.butterflyFlapY - this.prevFlapY);
        this.wingFlapBoost = Math.min(1.8, delta * 36);
      }
      this.prevFlapY = analysis.butterflyFlapY;
    } else {
      this.wingFlapBoost *= 0.84;
      this.prevFlapY = null;
    }

    // ---------------------------------------------------------------------
    // 3. Hysteresis Shape Confirmation + 220ms Occlusion Grace
    // ---------------------------------------------------------------------
    const blockedByFlightGuard =
      inFlightGuard && analysis.shapeSource === 'one-hand';
    const rawCandidate = blockedByFlightGuard ? null : analysis.shapeCandidate;
    const holdMs = analysis.shapeSource === 'two-hand' ? 380 : 720;

    let holdShape: ShapeId | null = null;
    let holdRatio = 0;
    let triggeredShape: ShapeId | null = null;

    if (rawCandidate) {
      this.lastCandidateSeenMs = nowMs;
      if (this.pendingShape === rawCandidate) {
        const elapsed = nowMs - this.pendingStartMs;
        holdShape = rawCandidate;
        holdRatio = Math.min(1, elapsed / holdMs);
        if (elapsed >= holdMs && nowMs - this.lastMorphTriggerMs > 650) {
          this.lastMorphTriggerMs = nowMs;
          triggeredShape = rawCandidate;
          this.pendingStartMs = nowMs + 99999; // lock out repeat until pose changes
          holdRatio = 0;
        }
      } else {
        this.pendingShape = rawCandidate;
        this.pendingStartMs = nowMs;
        holdShape = rawCandidate;
        holdRatio = 0.05;
      }
    } else if (
      this.pendingShape !== null &&
      nowMs - this.lastCandidateSeenMs < this.OCCLUSION_GRACE_MS &&
      nowMs >= this.pendingStartMs
    ) {
      // Brief occlusion tolerance: keep pending hold alive without resetting progress bar!
      inOcclusionGrace = true;
      holdShape = this.pendingShape;
      holdRatio = Math.min(0.95, (nowMs - this.pendingStartMs) / 500);
    } else {
      this.pendingShape = null;
      holdShape = null;
      holdRatio = 0;
    }

    // ---------------------------------------------------------------------
    // 4. Action Gestures (shielded during flight guard)
    // ---------------------------------------------------------------------
    let triggeredAction: 'theme' | 'firework' | null = null;
    if (!inFlightGuard) {
      if (analysis.actionCandidate === 'theme' && nowMs - this.lastThemeMs > 1400) {
        this.lastThemeMs = nowMs;
        triggeredAction = 'theme';
      } else if (
        analysis.actionCandidate === 'firework' &&
        nowMs - this.lastFireworkMs > 1050
      ) {
        this.lastFireworkMs = nowMs;
        triggeredAction = 'firework';
      }
    }

    const displayBadge = blockedByFlightGuard
      ? '飞行防误切保护中...'
      : analysis.lockedIndices.length > 0
        ? analysis.gestureLabel
        : inOcclusionGrace
          ? '信号平滑维持中...'
          : '请将手举入虚线框内';

    return {
      steerActive,
      steerX,
      steerY,
      steerLabel,
      wingFlapActive,
      wingFlapBoost: this.wingFlapBoost,
      holdShape,
      holdRatio,
      triggeredShape,
      triggeredAction,
      blockedByFlightGuard,
      inOcclusionGrace,
      displayBadge,
    };
  }
}

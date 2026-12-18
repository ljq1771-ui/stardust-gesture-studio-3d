import type { ShapeId } from '../types';

export interface Landmark {
  x: number;
  y: number;
  z: number;
}

export interface HandFrameInput {
  landmarks: Landmark[];
  categoryName: string;
  categoryScore: number;
}

export interface GestureAnalysisResult {
  shapeCandidate: ShapeId | null;
  shapeSource: 'one-hand' | 'two-hand' | null;
  actionCandidate: 'theme' | 'firework' | null;
  steerActive: boolean;
  steerX: number;
  steerY: number;
  steerLabel: string;
  butterflyFlapY: number | null;
  gestureLabel: string;
  /** Indices of the hands locked as the primary foreground actor (ignores background passersby) */
  lockedIndices: number[];
}

function dist2D(a: Landmark, b: Landmark): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function getHandScale(lm: Landmark[]): number {
  return dist2D(lm[0], lm[9]) + dist2D(lm[5], lm[17]) * 0.5;
}

/**
 * Crowd-proof Primary Actor Lock:
 * When 3+ hands appear (e.g. passersby behind the player in a mall/expo),
 * lock onto the single closest, most centered foreground player (1 or 2 hands)
 * and ignore smaller background hands.
 */
export function selectPrimaryActorHands(allHands: HandFrameInput[]): {
  hands: HandFrameInput[];
  lockedIndices: number[];
} {
  if (allHands.length === 0) return { hands: [], lockedIndices: [] };
  if (allHands.length === 1) return { hands: allHands, lockedIndices: [0] };

  const scored = allHands.map((hand, index) => {
    const scale = getHandScale(hand.landmarks);
    const centerPenalty = Math.abs(hand.landmarks[0].x - 0.5) * 0.35;
    return {
      hand,
      index,
      scale,
      score: scale * 2.2 - centerPenalty,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  const anchor = scored[0];

  // Find a compatible partner hand belonging to the same foreground person
  let partner: (typeof scored)[number] | null = null;
  for (let i = 1; i < scored.length; i++) {
    const cand = scored[i];
    const scaleRatio = cand.scale / Math.max(0.01, anchor.scale);
    const wristGap = dist2D(anchor.hand.landmarks[0], cand.hand.landmarks[0]);
    if (scaleRatio >= 0.55 && scaleRatio <= 1.75 && wristGap < 0.72) {
      partner = cand;
      break;
    }
  }

  if (partner) {
    return {
      hands: [anchor.hand, partner.hand],
      lockedIndices: [anchor.index, partner.index],
    };
  }
  return {
    hands: [anchor.hand],
    lockedIndices: [anchor.index],
  };
}

function fingerStraightCos3D(
  lm: Landmark[],
  mcpIdx: number,
  pipIdx: number,
  tipIdx: number,
): number {
  const mcp = lm[mcpIdx];
  const pip = lm[pipIdx];
  const tip = lm[tipIdx];

  const v1x = pip.x - mcp.x;
  const v1y = pip.y - mcp.y;
  const v1z = (pip.z - mcp.z) * 0.65;

  const v2x = tip.x - pip.x;
  const v2y = tip.y - pip.y;
  const v2z = (tip.z - pip.z) * 0.65;

  const len1 = Math.hypot(v1x, v1y, v1z);
  const len2 = Math.hypot(v2x, v2y, v2z);
  if (len1 < 1e-4 || len2 < 1e-4) return 0;

  return (v1x * v2x + v1y * v2y + v1z * v2z) / (len1 * len2);
}

function isFingerExtended3D(
  lm: Landmark[],
  mcpIdx: number,
  pipIdx: number,
  tipIdx: number,
  cosThreshold = 0.58,
): boolean {
  const cos = fingerStraightCos3D(lm, mcpIdx, pipIdx, tipIdx);
  const dTip = dist2D(lm[0], lm[tipIdx]);
  const dMcp = dist2D(lm[0], lm[mcpIdx]);
  return cos > cosThreshold && dTip > dMcp * 1.12;
}

function isFingerCurled3D(
  lm: Landmark[],
  mcpIdx: number,
  pipIdx: number,
  tipIdx: number,
): boolean {
  const cos = fingerStraightCos3D(lm, mcpIdx, pipIdx, tipIdx);
  const dTip = dist2D(lm[0], lm[tipIdx]);
  const dPip = dist2D(lm[0], lm[pipIdx]);
  return cos < 0.35 || dTip < dPip * 1.08;
}

function getFingerStates(lm: Landmark[]) {
  return {
    index: isFingerExtended3D(lm, 5, 6, 8, 0.52),
    middle: isFingerExtended3D(lm, 9, 10, 12, 0.58),
    ring: isFingerExtended3D(lm, 13, 14, 16, 0.58),
    pinky: isFingerExtended3D(lm, 17, 18, 20, 0.55),
    middleCurled: isFingerCurled3D(lm, 9, 10, 12),
    ringCurled: isFingerCurled3D(lm, 13, 14, 16),
    pinkyCurled: isFingerCurled3D(lm, 17, 18, 20),
  };
}

function describeDirection(dx: number, dy: number): string {
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (angle >= -25 && angle <= 25) return '指向右边 →';
  if (angle > 25 && angle < 65) return '指向右上 ↗';
  if (angle >= 65 && angle <= 115) return '指向上方 ↑';
  if (angle > 115 && angle < 155) return '指向左上 ↖';
  if (angle >= 155 || angle <= -155) return '指向左边 ←';
  if (angle > -155 && angle < -115) return '指向左下 ↙';
  if (angle >= -115 && angle <= -65) return '指向下方 ↓';
  return '指向右下 ↘';
}

export function analyzeHands(
  allHands: HandFrameInput[],
  mirrorX = true,
): GestureAnalysisResult {
  const { hands, lockedIndices } = selectPrimaryActorHands(allHands);

  const empty: GestureAnalysisResult = {
    shapeCandidate: null,
    shapeSource: null,
    actionCandidate: null,
    steerActive: false,
    steerX: 0,
    steerY: 0,
    steerLabel: '',
    butterflyFlapY: null,
    gestureLabel: hands.length === 0 ? '等待观众入场' : '已锁定主控观众',
    lockedIndices,
  };

  if (hands.length === 0) return empty;

  const toScreenX = (rawX: number) => (mirrorX ? 1 - rawX : rawX);

  // -----------------------------------------------------------------------
  // 1. Two-Hand Iconic Gestures
  // -----------------------------------------------------------------------
  if (hands.length >= 2) {
    const sorted = [...hands].sort(
      (a, b) => toScreenX(a.landmarks[0].x) - toScreenX(b.landmarks[0].x),
    );
    const left = sorted[0].landmarks;
    const right = sorted[1].landmarks;

    const lFingers = getFingerStates(left);
    const rFingers = getFingerStates(right);

    const thumbTipDist = dist2D(left[4], right[4]);
    const thumbMcpDist = dist2D(left[2], right[2]);
    const indexTipDist = dist2D(left[8], right[8]);
    const wristDist = dist2D(left[0], right[0]);

    const leftExtCount =
      Number(lFingers.index) +
      Number(lFingers.middle) +
      Number(lFingers.ring) +
      Number(lFingers.pinky);
    const rightExtCount =
      Number(rFingers.index) +
      Number(rFingers.middle) +
      Number(rFingers.ring) +
      Number(rFingers.pinky);

    // 1. TWO-HAND HEART
    const avgIndexY = (left[8].y + right[8].y) * 0.5;
    const avgThumbY = (left[4].y + right[4].y) * 0.5;
    if (
      indexTipDist < 0.145 &&
      thumbTipDist < 0.165 &&
      avgIndexY < avgThumbY - 0.025 &&
      wristDist > 0.09
    ) {
      return {
        ...empty,
        shapeCandidate: 'heart',
        shapeSource: 'two-hand',
        gestureLabel: '双手比心 · 炽热爱心',
      };
    }

    // 2. TWO-HAND CLOSED FIST → Christmas Tree
    const leftIsFist =
      (sorted[0].categoryName === 'Closed_Fist' && sorted[0].categoryScore > 0.5) ||
      (!lFingers.index && lFingers.middleCurled && lFingers.ringCurled && lFingers.pinkyCurled);
    const rightIsFist =
      (sorted[1].categoryName === 'Closed_Fist' && sorted[1].categoryScore > 0.5) ||
      (!rFingers.index && rFingers.middleCurled && rFingers.ringCurled && rFingers.pinkyCurled);

    if (leftIsFist && rightIsFist) {
      return {
        ...empty,
        shapeCandidate: 'tree',
        shapeSource: 'two-hand',
        gestureLabel: '双手握拳 · 璀璨圣诞树',
      };
    }

    // 3. TWO-HAND BUTTERFLY
    const lCenterX = toScreenX(left[0].x);
    const rCenterX = toScreenX(right[0].x);
    const lWingTipX = toScreenX(left[12].x);
    const rWingTipX = toScreenX(right[12].x);

    const thumbsOrWristsClose =
      thumbTipDist < 0.21 || thumbMcpDist < 0.23 || wristDist < 0.25;
    const wingsSpreadOutward =
      lWingTipX < lCenterX + 0.035 &&
      rWingTipX > rCenterX - 0.035 &&
      rWingTipX - lWingTipX > 0.24;

    if (
      thumbsOrWristsClose &&
      wingsSpreadOutward &&
      leftExtCount >= 2 &&
      rightExtCount >= 2
    ) {
      const avgFlapY = (left[12].y + right[12].y + left[8].y + right[8].y) * 0.25;
      return {
        ...empty,
        shapeCandidate: 'butterfly',
        shapeSource: 'two-hand',
        butterflyFlapY: avgFlapY,
        gestureLabel: '双手比蝴蝶 · 幻彩蝶影',
      };
    }

    // 4. TWO-HAND LOTUS FLOWER
    const bothPointingUp =
      left[12].y < left[0].y - 0.11 && right[12].y < right[0].y - 0.11;
    const tipsOpenWiderThanWrists = indexTipDist > wristDist * 1.15 && indexTipDist > 0.14;
    if (
      wristDist < 0.18 &&
      bothPointingUp &&
      tipsOpenWiderThanWrists &&
      leftExtCount >= 3 &&
      rightExtCount >= 3
    ) {
      return {
        ...empty,
        shapeCandidate: 'flower',
        shapeSource: 'two-hand',
        gestureLabel: '双手捧花 · 绽放莲花',
      };
    }

    // 5. BOTH HANDS RAISED HIGH OPEN PALMS → Brand Signature Logo/Text
    if (
      left[12].y < 0.28 &&
      right[12].y < 0.28 &&
      wristDist > 0.24 &&
      leftExtCount >= 4 &&
      rightExtCount >= 4
    ) {
      return {
        ...empty,
        shapeCandidate: 'brand',
        shapeSource: 'two-hand',
        gestureLabel: '双手高举 · 品牌专属光雕',
      };
    }
  }

  // -----------------------------------------------------------------------
  // 2. Single-Hand 360° Pointing Steering & Non-Conflicting Gestures
  // -----------------------------------------------------------------------
  const primary = hands[0];
  const lm = primary.landmarks;
  const f = getFingerStates(lm);
  const cat = primary.categoryName;
  const score = primary.categoryScore;

  const isPointing = f.index && f.middleCurled && f.ringCurled && f.pinkyCurled;

  if (isPointing) {
    const signX = mirrorX ? -1 : 1;
    let rawDx = signX * (lm[8].x - lm[5].x);
    let rawDy = -(lm[8].y - lm[5].y);
    let len = Math.hypot(rawDx, rawDy);

    if (len < 0.04) {
      rawDx = signX * (lm[8].x - lm[0].x);
      rawDy = -(lm[8].y - lm[0].y);
      len = Math.hypot(rawDx, rawDy);
    }

    if (len > 0.035) {
      const nx = rawDx / len;
      const ny = rawDy / len;
      const label = describeDirection(nx, ny);
      return {
        ...empty,
        steerActive: true,
        steerX: nx,
        steerY: ny,
        steerLabel: label,
        gestureLabel: label,
      };
    }
  }

  const pinchDist = dist2D(lm[4], lm[8]);
  const handScale = Math.max(0.08, dist2D(lm[0], lm[9]));
  if (pinchDist / handScale < 0.42 && f.middle && f.ring && f.pinky) {
    return {
      ...empty,
      shapeCandidate: 'saturn',
      shapeSource: 'one-hand',
      gestureLabel: '单手 OK · 土星光环',
    };
  }

  if (
    (cat === 'Victory' && score > 0.58) ||
    (f.index && f.middle && f.ringCurled && f.pinkyCurled)
  ) {
    return {
      ...empty,
      actionCandidate: 'theme',
      gestureLabel: '剪刀手 · 切换主题',
    };
  }

  if (cat === 'Thumb_Up' && score > 0.62 && !f.index && f.middleCurled && f.ringCurled) {
    return {
      ...empty,
      actionCandidate: 'firework',
      gestureLabel: '点赞 · 绽放烟花',
    };
  }

  const allExtended = f.index && f.middle && f.ring && f.pinky;
  if ((cat === 'Open_Palm' && score > 0.58 && allExtended) || allExtended) {
    return {
      ...empty,
      shapeCandidate: 'nebula',
      shapeSource: 'one-hand',
      gestureLabel: '五指张开 · 宇宙星云',
    };
  }

  return empty;
}

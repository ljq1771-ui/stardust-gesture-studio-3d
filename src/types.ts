export type ShapeId =
  | 'tree'
  | 'butterfly'
  | 'heart'
  | 'nebula'
  | 'saturn'
  | 'flower'
  | 'brand';

export type ThemeId = 'aurora' | 'gold' | 'sakura' | 'ice' | 'brand';

export type QualityTier = 'ultra' | 'standard' | 'lite';

export type StageBackgroundMode = 'velvet' | 'ink' | 'aurora';

export interface ShapeDefinition {
  id: ShapeId;
  name: string;
  english: string;
  hotkey: string;
  gestureTitle: string;
  gestureDetail: string;
  steerHint: string;
  accent: string;
  trailColor: string;
}

export interface ThemeConfig {
  id: ThemeId;
  name: string;
  dot: string;
  skyTop: string;
  skyBottom: string;
  stageGlow: string;
  tintColor: string;
  tintMix: number;
  ambientColor: string;
  keyLightColor: string;
}

export interface BrandAssetConfig {
  mode: 'none' | 'text' | 'image';
  title: string;
  subtitle: string;
  imageDataUrl: string | null;
  primaryColor: string;
  accentColor: string;
  skyTop: string;
  skyBottom: string;
  stageGlow: string;
  depthRelief: number;
  setAsOpening: boolean;
  includeInAttract: boolean;
}

export interface CommercialConfig {
  backgroundMode: StageBackgroundMode;
  showCornerBrand: boolean;
  showSilhouetteDock: boolean;
  autoStartCamera: boolean;
  mirrorCamera: boolean;
  attractEnabled: boolean;
  attractIdleSeconds: number;
  attractIntervalSeconds: number;
  qualityTier: QualityTier;
  watermarkEnabled: boolean;
  brand: BrandAssetConfig;
}

export interface LicenseStatus {
  valid: boolean;
  isTrial: boolean;
  clientName: string;
  expiresAt: string;
  daysRemaining: number;
  code: string;
}

export interface ControlRefs {
  /** Normalized 2D steering vector from index-finger pointing or keyboard: +x right, +y up */
  steerX: number;
  steerY: number;
  steerActive: boolean;
  /** Gentle camera orbit delta */
  orbitSpeed: number;
  /** Live wing flap override when user holds butterfly pose and flaps hands */
  wingFlapActive: boolean;
  wingFlapPhase: number;
  wingFlapBoost: number;
  /** Live telemetry for HUD / Kiosk Halo */
  handCount: number;
  rawHandCount: number;
  primaryActorLocked: boolean;
  gestureText: string;
  steerText: string;
  holdShape: ShapeId | null;
  holdRatio: number;
  /** Last timestamp (performance.now()) when any hand or manual interaction occurred */
  lastActivityMs: number;
  /** True when idle Attract Mode is cruising the butterfly */
  attractCruising: boolean;
  /** Live telemetry for HUD & Performance Monitor */
  fps: number;
  inferMs: number;
  visionThread: 'Idle' | 'Worker' | 'Main';
  /** Current world position of the morphed particle assembly */
  entityPos: [number, number, number];
  entitySpeed: number;
}

export interface FireworkTrigger {
  id: number;
  origin: [number, number, number];
}

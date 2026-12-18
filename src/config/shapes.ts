import type { BrandAssetConfig, CommercialConfig, QualityTier, ShapeDefinition, ShapeId, ThemeConfig, ThemeId } from '../types';

export const QUALITY_PARTICLE_COUNTS: Record<QualityTier, number> = {
  ultra: 40000,
  standard: 26000,
  lite: 14000,
};

export const SHAPE_LIST: ShapeDefinition[] = [
  {
    id: 'tree',
    name: '璀璨圣诞树',
    english: 'GRAND TREE',
    hotkey: '1',
    gestureTitle: '双手握拳',
    gestureDetail: '双手同时握拳，粒子聚拢为璀璨圣诞树',
    steerHint: '食指指向左右可卷起星光旋风加速旋转',
    accent: '#ffd875',
    trailColor: '#ffe082',
  },
  {
    id: 'butterfly',
    name: '幻彩蝴蝶',
    english: 'MORPHO BUTTERFLY',
    hotkey: '2',
    gestureTitle: '双手比蝴蝶',
    gestureDetail: '双手拇指靠拢、四指分向左右张开如蝶翼',
    steerHint: '食指指向任意方向，蝴蝶振翅飞去并带出星尘拖尾',
    accent: '#7cd4ff',
    trailColor: '#82d8ff',
  },
  {
    id: 'heart',
    name: '炽热爱心',
    english: 'RADIANT HEART',
    hotkey: '3',
    gestureTitle: '双手比心',
    gestureDetail: '双手食指与拇指指尖靠拢合围成心形',
    steerHint: '食指指向任意方向，爱心轻盈漂移并微微倾侧',
    accent: '#ff78a5',
    trailColor: '#ff8ab4',
  },
  {
    id: 'nebula',
    name: '宇宙星云',
    english: 'SPIRAL NEBULA',
    hotkey: '4',
    gestureTitle: '五指张开',
    gestureDetail: '单手或双手张掌，粒子绽放为螺旋星河',
    steerHint: '食指指向左右可带动星云涡旋加速流转',
    accent: '#a78bfa',
    trailColor: '#c4b5fd',
  },
  {
    id: 'saturn',
    name: '土星光环',
    english: 'SATURN RING',
    hotkey: '5',
    gestureTitle: '单手 OK',
    gestureDetail: '单手拇指食指成环，凝聚出带星环的土星',
    steerHint: '食指指向任意方向，土星拖曳星环优雅滑行',
    accent: '#f7c873',
    trailColor: '#a8e4ff',
  },
  {
    id: 'flower',
    name: '绽放莲花',
    english: 'BLOOMING LOTUS',
    hotkey: '6',
    gestureTitle: '双手捧花',
    gestureDetail: '双手手腕靠拢、十指向上微张如盛开莲台',
    steerHint: '食指指向任意方向，莲花浮空漂移并洒落光粉',
    accent: '#ffa3c8',
    trailColor: '#ffc2dc',
  },
  {
    id: 'brand',
    name: '品牌专属',
    english: 'BRAND SIGNATURE',
    hotkey: '7',
    gestureTitle: '双手高举 / 巡演压轴',
    gestureDetail: '将客户 Logo 或活动标语自动生成 3D 立体粒子',
    steerHint: '食指指向左右可轻柔摆动品牌光雕',
    accent: '#f5d08a',
    trailColor: '#ffe4a8',
  },
];

export const SHAPE_MAP: Record<ShapeId, ShapeDefinition> = SHAPE_LIST.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<ShapeId, ShapeDefinition>,
);

export const THEME_ORDER: ThemeId[] = ['aurora', 'gold', 'sakura', 'ice'];

export const BASE_THEMES: Record<Exclude<ThemeId, 'brand'>, ThemeConfig> = {
  aurora: {
    id: 'aurora',
    name: '幻彩原色',
    dot: '#7cd4ff',
    skyTop: '#040713',
    skyBottom: '#0c142c',
    stageGlow: '#3b82f6',
    tintColor: '#ffffff',
    tintMix: 0.0,
    ambientColor: '#8ab4ff',
    keyLightColor: '#ffe7c2',
  },
  gold: {
    id: 'gold',
    name: '鎏金星夜',
    dot: '#f5c76e',
    skyTop: '#07050c',
    skyBottom: '#1a1222',
    stageGlow: '#f5b942',
    tintColor: '#ffd478',
    tintMix: 0.48,
    ambientColor: '#ffdca8',
    keyLightColor: '#ffdf9e',
  },
  sakura: {
    id: 'sakura',
    name: '绯樱梦境',
    dot: '#ff8ab4',
    skyTop: '#0a0512',
    skyBottom: '#210f28',
    stageGlow: '#ec4899',
    tintColor: '#ff9ec4',
    tintMix: 0.48,
    ambientColor: '#ffb8d4',
    keyLightColor: '#ffd1e3',
  },
  ice: {
    id: 'ice',
    name: '极光冰晶',
    dot: '#7ce8ff',
    skyTop: '#030914',
    skyBottom: '#0b1e36',
    stageGlow: '#38bdf8',
    tintColor: '#8ae8ff',
    tintMix: 0.5,
    ambientColor: '#9be7ff',
    keyLightColor: '#d9f6ff',
  },
};

export function resolveTheme(themeId: ThemeId, brand: BrandAssetConfig): ThemeConfig {
  if (themeId === 'brand') {
    return {
      id: 'brand',
      name: '品牌自动配色',
      dot: brand.primaryColor,
      skyTop: brand.skyTop,
      skyBottom: brand.skyBottom,
      stageGlow: brand.stageGlow,
      tintColor: brand.primaryColor,
      tintMix: 0.18,
      ambientColor: brand.accentColor,
      keyLightColor: brand.primaryColor,
    };
  }
  return BASE_THEMES[themeId];
}

export const DEFAULT_BRAND_CONFIG: BrandAssetConfig = {
  mode: 'text',
  title: '星尘万象',
  subtitle: 'STARDUST INTERACTIVE',
  imageDataUrl: null,
  primaryColor: '#f5d08a',
  accentColor: '#7cd4ff',
  skyTop: '#040713',
  skyBottom: '#101830',
  stageGlow: '#f5c76e',
  depthRelief: 1.15,
  setAsOpening: false,
  includeInAttract: true,
};

export const DEFAULT_COMMERCIAL_CONFIG: CommercialConfig = {
  backgroundMode: 'velvet',
  showCornerBrand: true,
  showSilhouetteDock: true,
  autoStartCamera: false,
  mirrorCamera: true,
  attractEnabled: true,
  attractIdleSeconds: 25,
  attractIntervalSeconds: 10,
  qualityTier: 'standard',
  watermarkEnabled: true,
  brand: DEFAULT_BRAND_CONFIG,
};

import { useRef, useState } from 'react';
import type {
  BrandAssetConfig,
  CommercialConfig,
  LicenseStatus,
  QualityTier,
  ShapeId,
  StageBackgroundMode,
  ThemeId,
} from '../types';
import { BASE_THEMES, SHAPE_LIST, THEME_ORDER } from '../config/shapes';
import {
  autoDesignFromImage,
  autoDesignFromText,
  harmonizeBrandPalette,
} from '../engine/autoDesignEngine';
import { exportConfigJson, parseImportedConfig } from '../utils/projectStore';
import { generateLicenseCode } from '../utils/licenseManager';
import {
  DownloadIcon,
  ShapeVectorIcon,
  ShieldKeyIcon,
  SlidersIcon,
  SparkleIcon,
  UploadIcon,
  VideoIcon,
} from './Icons';

type StudioTab = 'stage' | 'brand' | 'media' | 'license';

interface StudioSidebarProps {
  cameraSlot: React.ReactNode;
  config: CommercialConfig;
  activeShape: ShapeId;
  themeId: ThemeId;
  cameraStatus: string;
  license: LicenseStatus;
  quickRecordingSec: number | null;
  liveRecordingSec: number | null;
  onUpdateConfig: (updater: (prev: CommercialConfig) => CommercialConfig) => void;
  onSelectShape: (shape: ShapeId) => void;
  onSelectTheme: (theme: ThemeId) => void;
  onFirework: () => void;
  onSteerButton: (dx: number, dy: number, active: boolean) => void;
  onScreenshot: () => void;
  onQuickRecord6s: () => void;
  onToggleLiveRecord: () => void;
  onActivateLicense: (code: string) => LicenseStatus;
  onImportConfig: (cfg: CommercialConfig) => void;
}

export function StudioSidebar({
  cameraSlot,
  config,
  activeShape,
  themeId,
  cameraStatus,
  license,
  quickRecordingSec,
  liveRecordingSec,
  onUpdateConfig,
  onSelectShape,
  onSelectTheme,
  onFirework,
  onSteerButton,
  onScreenshot,
  onQuickRecord6s,
  onToggleLiveRecord,
  onActivateLicense,
  onImportConfig,
}: StudioSidebarProps) {
  const [tab, setTab] = useState<StudioTab>('stage');
  const [dragOver, setDragOver] = useState(false);
  const [autoDesignMsg, setAutoDesignMsg] = useState('');
  const [licenseInput, setLicenseInput] = useState('');
  const [licenseFeedback, setLicenseFeedback] = useState('');
  const [genClient, setGenClient] = useState('MALLVIP');
  const [genDays, setGenDays] = useState(30);
  const [generatedCode, setGeneratedCode] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const updateBrand = (patch: Partial<BrandAssetConfig>) => {
    onUpdateConfig((prev) => ({
      ...prev,
      brand: { ...prev.brand, ...patch },
    }));
  };

  const handleImageFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setAutoDesignMsg('请拖入 PNG / SVG / WebP 图片文件');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      setAutoDesignMsg('正在自动提取品牌配色并生成 3D 浮雕粒子...');
      const palette = await autoDesignFromImage(dataUrl);
      updateBrand({
        mode: 'image',
        imageDataUrl: dataUrl,
        ...palette,
      });
      onSelectTheme('brand');
      onSelectShape('brand');
      setAutoDesignMsg('已自动完成品牌配色、光晕匹配与 3D 粒子建模');
    };
    reader.readAsDataURL(file);
  };

  const handleAutoDesignText = () => {
    const palette = autoDesignFromText(config.brand.title);
    updateBrand({
      mode: 'text',
      ...palette,
    });
    onSelectTheme('brand');
    onSelectShape('brand');
    setAutoDesignMsg('已根据标语语境自动生成奢华配色与 3D 立体字粒子');
  };

  const handlePrimaryColorPick = (hex: string) => {
    const palette = harmonizeBrandPalette(hex, config.brand.accentColor);
    updateBrand(palette);
  };

  const handleActivate = () => {
    const res = onActivateLicense(licenseInput);
    if (res.valid) {
      setLicenseFeedback(`授权激活成功：${res.clientName}（有效期至 ${res.expiresAt}）`);
      setLicenseInput('');
    } else {
      setLicenseFeedback('授权码无效或已过期，请检查拼写');
    }
  };

  return (
    <aside className="studio-sidebar" aria-label="右侧控制工作台">
      {/* Pinned Top: Live Camera Hand-Framing Monitor */}
      <div className="sidebar-camera-slot">{cameraSlot}</div>

      {/* 4 Disciplined Studio Tabs */}
      <div className="studio-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'stage'}
          className={`studio-tab ${tab === 'stage' ? 'is-active' : ''}`}
          onClick={() => setTab('stage')}
        >
          <SlidersIcon size={15} />
          <span>演艺控制</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'brand'}
          className={`studio-tab ${tab === 'brand' ? 'is-active' : ''}`}
          onClick={() => setTab('brand')}
        >
          <SparkleIcon size={15} />
          <span>品牌设计</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'media'}
          className={`studio-tab ${tab === 'media' ? 'is-active' : ''}`}
          onClick={() => setTab('media')}
        >
          <VideoIcon size={15} />
          <span>录制导出</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'license'}
          className={`studio-tab ${tab === 'license' ? 'is-active' : ''}`}
          onClick={() => setTab('license')}
        >
          <ShieldKeyIcon size={15} />
          <span>配置授权</span>
        </button>
      </div>

      <div className="sidebar-scroll">
        {/* TAB 1: STAGE & GESTURE CONTROLS */}
        {tab === 'stage' && (
          <div className="studio-stack">
            {cameraStatus && <div className="studio-status-banner">{cameraStatus}</div>}

            <div className="studio-card">
              <div className="studio-label">粒子形态与手势一览（点击或按 1-7 切换）</div>
              <div className="studio-shape-grid">
                {SHAPE_LIST.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`studio-shape-card ${activeShape === s.id ? 'is-active' : ''}`}
                    onClick={() => onSelectShape(s.id)}
                  >
                    <div className="studio-shape-head">
                      <ShapeVectorIcon shape={s.id} size={16} />
                      <span>{s.name}</span>
                      <kbd>{s.hotkey}</kbd>
                    </div>
                    <div className="studio-shape-gesture">{s.gestureTitle}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="studio-card">
              <div className="studio-label">飞行方向引导 & 烟花测试（支持方向键 / WASD）</div>
              <div className="studio-row">
                <div className="studio-dpad">
                  <button
                    type="button"
                    onPointerDown={() => onSteerButton(-1, 0, true)}
                    onPointerUp={() => onSteerButton(0, 0, false)}
                    onPointerLeave={() => onSteerButton(0, 0, false)}
                    title="向左飞"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => onSteerButton(0, 1, true)}
                    onPointerUp={() => onSteerButton(0, 0, false)}
                    onPointerLeave={() => onSteerButton(0, 0, false)}
                    title="向上飞"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => onSteerButton(0, -1, true)}
                    onPointerUp={() => onSteerButton(0, 0, false)}
                    onPointerLeave={() => onSteerButton(0, 0, false)}
                    title="向下飞"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onPointerDown={() => onSteerButton(1, 0, true)}
                    onPointerUp={() => onSteerButton(0, 0, false)}
                    onPointerLeave={() => onSteerButton(0, 0, false)}
                    title="向右飞"
                  >
                    →
                  </button>
                </div>
                <button type="button" className="studio-btn-secondary" onClick={onFirework}>
                  绽放烟花 (F)
                </button>
              </div>
            </div>

            <div className="studio-card">
              <div className="studio-label">光影配色主题 (快捷键 T)</div>
              <div className="studio-theme-bar">
                <button
                  type="button"
                  className={`studio-theme-chip ${themeId === 'brand' ? 'is-active' : ''}`}
                  onClick={() => onSelectTheme('brand')}
                >
                  <i style={{ background: config.brand.primaryColor }} />
                  <span>品牌自动</span>
                </button>
                {THEME_ORDER.map((id) => {
                  const t = BASE_THEMES[id as Exclude<ThemeId, 'brand'>];
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`studio-theme-chip ${themeId === id ? 'is-active' : ''}`}
                      onClick={() => onSelectTheme(id)}
                    >
                      <i style={{ background: t.dot }} />
                      <span>{t.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="studio-card">
              <div className="studio-label">画质性能档位与巡演</div>
              <div className="studio-tier-grid">
                {(
                  [
                    ['ultra', '旗舰 4K', '40,000 粒子'],
                    ['standard', '标准高清', '26,000 粒子'],
                    ['lite', '轻薄流畅', '14,000 粒子'],
                  ] as [QualityTier, string, string][]
                ).map(([tier, name, sub]) => (
                  <button
                    key={tier}
                    type="button"
                    className={`studio-tier-btn ${config.qualityTier === tier ? 'is-active' : ''}`}
                    onClick={() => onUpdateConfig((p) => ({ ...p, qualityTier: tier }))}
                  >
                    <strong>{name}</strong>
                    <span>{sub}</span>
                  </button>
                ))}
              </div>

              <label className="studio-toggle-row">
                <span>无人操作自动巡演展示</span>
                <input
                  type="checkbox"
                  checked={config.attractEnabled}
                  onChange={(e) =>
                    onUpdateConfig((p) => ({ ...p, attractEnabled: e.target.checked }))
                  }
                />
              </label>
            </div>
          </div>
        )}

        {/* TAB 2: BRAND AUTO-DESIGN */}
        {tab === 'brand' && (
          <div className="studio-stack">
            <div
              className={`studio-dropzone ${dragOver ? 'is-dragover' : ''}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                const f = e.dataTransfer.files?.[0];
                if (f) handleImageFile(f);
              }}
              onClick={() => fileInputRef.current?.click()}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/svg+xml,image/webp,image/jpeg"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleImageFile(f);
                }}
              />
              {config.brand.imageDataUrl && config.brand.mode === 'image' ? (
                <img
                  src={config.brand.imageDataUrl}
                  alt="已导入的品牌 Logo"
                  className="studio-logo-preview"
                />
              ) : (
                <UploadIcon size={24} />
              )}
              <div className="studio-dropzone-title">拖入人像照片或客户 Logo（JPG / PNG / SVG）</div>
              <div className="studio-dropzone-sub">
                Sobel 五官边缘高精度采样 + 智能去底 + 明暗 3D 立体浮雕
              </div>
            </div>

            <div className="studio-card">
              <label className="studio-label" htmlFor="brand-title-input">
                品牌 / 活动标语（自动生成 3D 粒子字）
              </label>
              <input
                id="brand-title-input"
                type="text"
                className="studio-input"
                value={config.brand.title}
                onChange={(e) => updateBrand({ title: e.target.value })}
                placeholder="例如：2026 星耀盛典"
              />
              <label className="studio-label" htmlFor="brand-sub-input">
                英文副标题
              </label>
              <input
                id="brand-sub-input"
                type="text"
                className="studio-input"
                value={config.brand.subtitle}
                onChange={(e) => updateBrand({ subtitle: e.target.value })}
                placeholder="例如：STARDUST INTERACTIVE"
              />
              <button
                type="button"
                className="studio-btn-primary"
                onClick={handleAutoDesignText}
              >
                <SparkleIcon size={15} />
                <span>一键自动设计并预览</span>
              </button>
              {autoDesignMsg && <div className="studio-hint-ok">{autoDesignMsg}</div>}
            </div>

            <div className="studio-card">
              <div className="studio-label">自动提取配色（支持微调）</div>
              <div className="studio-color-row">
                <label className="studio-color-chip">
                  <input
                    type="color"
                    value={config.brand.primaryColor}
                    onChange={(e) => handlePrimaryColorPick(e.target.value)}
                  />
                  <span>主色</span>
                </label>
                <label className="studio-color-chip">
                  <input
                    type="color"
                    value={config.brand.accentColor}
                    onChange={(e) => updateBrand({ accentColor: e.target.value })}
                  />
                  <span>辅色</span>
                </label>
                <label className="studio-color-chip">
                  <input
                    type="color"
                    value={config.brand.stageGlow}
                    onChange={(e) => updateBrand({ stageGlow: e.target.value })}
                  />
                  <span>光晕</span>
                </label>
              </div>

              <label className="studio-label" htmlFor="relief-range">
                3D 浮雕纵深厚度：{config.brand.depthRelief.toFixed(2)}
              </label>
              <input
                id="relief-range"
                type="range"
                min={0.4}
                max={2.0}
                step={0.05}
                value={config.brand.depthRelief}
                onChange={(e) => updateBrand({ depthRelief: Number(e.target.value) })}
                className="studio-range"
              />

              <label className="studio-toggle-row">
                <span>设为启动默认开场形态</span>
                <input
                  type="checkbox"
                  checked={config.brand.setAsOpening}
                  onChange={(e) => updateBrand({ setAsOpening: e.target.checked })}
                />
              </label>
              <label className="studio-toggle-row">
                <span>加入自动巡演压轴展示</span>
                <input
                  type="checkbox"
                  checked={config.brand.includeInAttract}
                  onChange={(e) => updateBrand({ includeInAttract: e.target.checked })}
                />
              </label>
            </div>
          </div>
        )}

        {/* TAB 3: LIVE RECORDING & OBS BACKGROUND */}
        {tab === 'media' && (
          <div className="studio-stack">
            <div className="studio-card">
              <div className="studio-label">艺术展陈空间背景</div>
              <div className="studio-tier-grid">
                {(
                  [
                    ['velvet', '月夜油画', '青蓝厚涂弯月'],
                    ['ink', '暗夜紫金', '紫金厚涂光环'],
                    ['aurora', '丝绸极光', '冰湖流光幕'],
                  ] as [StageBackgroundMode, string, string][]
                ).map(([mode, name, sub]) => (
                  <button
                    key={mode}
                    type="button"
                    className={`studio-tier-btn ${config.backgroundMode === mode ? 'is-active' : ''}`}
                    onClick={() => onUpdateConfig((p) => ({ ...p, backgroundMode: mode }))}
                  >
                    <strong>{name}</strong>
                    <span>{sub}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="studio-card">
              <div className="studio-label">高清截屏与自由录屏导出</div>
              <label className="studio-toggle-row">
                <span>导出时叠加品牌高定边框与水印</span>
                <input
                  type="checkbox"
                  checked={config.watermarkEnabled}
                  onChange={(e) =>
                    onUpdateConfig((p) => ({ ...p, watermarkEnabled: e.target.checked }))
                  }
                />
              </label>

              <button type="button" className="studio-btn-primary" onClick={onScreenshot}>
                <DownloadIcon size={15} />
                <span>一键高清截屏 (PNG)</span>
              </button>

              <button
                type="button"
                className={
                  liveRecordingSec !== null ? 'studio-btn-danger' : 'studio-btn-secondary'
                }
                disabled={quickRecordingSec !== null}
                onClick={onToggleLiveRecord}
              >
                <VideoIcon size={15} />
                <span>
                  {liveRecordingSec !== null
                    ? `停止录制并保存 (${liveRecordingSec}s)`
                    : '自由开始录制视频 (WebM)'}
                </span>
              </button>

              <button
                type="button"
                className="studio-btn-secondary"
                disabled={quickRecordingSec !== null || liveRecordingSec !== null}
                onClick={onQuickRecord6s}
              >
                <VideoIcon size={15} />
                <span>
                  {quickRecordingSec !== null
                    ? `正在快录... 剩余 ${quickRecordingSec}s`
                    : '6 秒宣传片快录 (WebM)'}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* TAB 4: CONFIG & LICENSE */}
        {tab === 'license' && (
          <div className="studio-stack">
            <div className="studio-card">
              <div className="studio-label">客户活动配置包（1秒切换方案）</div>
              <div className="studio-row">
                <button
                  type="button"
                  className="studio-btn-secondary"
                  onClick={() => exportConfigJson(config)}
                >
                  <DownloadIcon size={15} />
                  <span>导出 JSON</span>
                </button>
                <button
                  type="button"
                  className="studio-btn-secondary"
                  onClick={() => importInputRef.current?.click()}
                >
                  <UploadIcon size={15} />
                  <span>导入 JSON</span>
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json"
                  hidden
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      const imported = await parseImportedConfig(f);
                      onImportConfig(imported);
                    }
                  }}
                />
              </div>
            </div>

            <div className="studio-card">
              <div className="studio-label">离线商用授权状态</div>
              <div className="studio-license-box">
                <div>
                  <strong>{license.clientName}</strong>
                  <span className={`studio-badge ${license.valid ? 'is-ok' : 'is-err'}`}>
                    {license.valid ? `剩余 ${license.daysRemaining} 天` : '已过期'}
                  </span>
                </div>
                <div className="studio-muted-line">到期日：{license.expiresAt}</div>
              </div>

              <div className="studio-row">
                <input
                  type="text"
                  className="studio-input"
                  value={licenseInput}
                  onChange={(e) => setLicenseInput(e.target.value)}
                  placeholder="SDX-CLIENT-YYYYMMDD-XXXX"
                />
                <button
                  type="button"
                  className="studio-btn-primary is-compact"
                  onClick={handleActivate}
                >
                  激活
                </button>
              </div>
              {licenseFeedback && <div className="studio-hint-ok">{licenseFeedback}</div>}
            </div>

            <div className="studio-card">
              <div className="studio-label">发码工具（按期发放客户离线码）</div>
              <div className="studio-row">
                <input
                  type="text"
                  className="studio-input"
                  value={genClient}
                  onChange={(e) => setGenClient(e.target.value)}
                  placeholder="客户代号"
                />
                <select
                  className="studio-select"
                  value={genDays}
                  onChange={(e) => setGenDays(Number(e.target.value))}
                >
                  <option value={7}>7 天</option>
                  <option value={30}>30 天</option>
                  <option value={365}>365 天</option>
                </select>
              </div>
              <button
                type="button"
                className="studio-btn-secondary"
                onClick={() => setGeneratedCode(generateLicenseCode(genClient, genDays))}
              >
                <ShieldKeyIcon size={15} />
                <span>生成离线授权码</span>
              </button>
              {generatedCode && <div className="studio-code-output">{generatedCode}</div>}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

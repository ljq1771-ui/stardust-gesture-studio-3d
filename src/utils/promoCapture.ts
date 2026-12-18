import type { BrandAssetConfig } from '../types';

function drawWatermarkFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  brand: BrandAssetConfig,
) {
  // Subtle luxury editorial border
  ctx.save();
  ctx.strokeStyle = `${brand.primaryColor}44`;
  ctx.lineWidth = Math.max(2, Math.round(width * 0.0018));
  const inset = Math.round(Math.min(width, height) * 0.03);
  ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);

  // Bottom gradient scrim for legible watermark
  const grad = ctx.createLinearGradient(0, height - 120, 0, height);
  grad.addColorStop(0, 'rgba(4, 7, 19, 0)');
  grad.addColorStop(1, 'rgba(4, 7, 19, 0.72)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, height - 120, width, 120);

  // Brand title & subtitle
  const titleSize = Math.max(20, Math.round(width * 0.018));
  const subSize = Math.max(12, Math.round(width * 0.0095));
  ctx.fillStyle = '#f8fafc';
  ctx.font = `700 ${titleSize}px "PingFang SC", "Microsoft YaHei", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText(brand.title || '星尘万象', inset + 18, height - inset - subSize - 8);

  ctx.fillStyle = brand.primaryColor;
  ctx.font = `500 ${subSize}px "Segoe UI", sans-serif`;
  ctx.fillText(
    (brand.subtitle || 'STARDUST INTERACTIVE EXHIBITION').toUpperCase(),
    inset + 18,
    height - inset - 4,
  );

  // Date stamp right-aligned
  const dateStr = new Date().toISOString().slice(0, 10);
  ctx.fillStyle = 'rgba(226, 232, 240, 0.65)';
  ctx.textAlign = 'right';
  ctx.fillText(dateStr, width - inset - 18, height - inset - 6);
  ctx.restore();
}

export function captureWatermarkedScreenshot(
  webglCanvas: HTMLCanvasElement,
  brand: BrandAssetConfig,
  withWatermark: boolean,
): void {
  const out = document.createElement('canvas');
  out.width = webglCanvas.width;
  out.height = webglCanvas.height;
  const ctx = out.getContext('2d');
  if (!ctx) return;

  ctx.drawImage(webglCanvas, 0, 0);
  if (withWatermark) {
    drawWatermarkFrame(ctx, out.width, out.height, brand);
  }

  const url = out.toDataURL('image/png');
  const a = document.createElement('a');
  const slug = (brand.title || 'stardust').replace(/[^\w\u4e00-\u9fa5-]/g, '_');
  a.href = url;
  a.download = `stardust-${slug}-${Date.now()}.png`;
  a.click();
}

export function recordPromoVideo(
  webglCanvas: HTMLCanvasElement,
  brand: BrandAssetConfig,
  withWatermark: boolean,
  durationMs = 6000,
  onTick?: (remainingSec: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const out = document.createElement('canvas');
    out.width = Math.min(1920, webglCanvas.width);
    out.height = Math.round((out.width / Math.max(1, webglCanvas.width)) * webglCanvas.height);
    const ctx = out.getContext('2d');
    if (!ctx) {
      reject(new Error('无法创建录制画布'));
      return;
    }

    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';

    const stream = out.captureStream(30);
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: 6_000_000,
    });

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunks.push(e.data);
    };

    let rafId = 0;
    const startMs = performance.now();

    const pump = () => {
      ctx.drawImage(webglCanvas, 0, 0, out.width, out.height);
      if (withWatermark) {
        drawWatermarkFrame(ctx, out.width, out.height, brand);
      }
      const elapsed = performance.now() - startMs;
      const rem = Math.max(0, Math.ceil((durationMs - elapsed) / 1000));
      onTick?.(rem);

      if (elapsed < durationMs && recorder.state === 'recording') {
        rafId = requestAnimationFrame(pump);
      } else if (recorder.state === 'recording') {
        recorder.stop();
      }
    };

    recorder.onstop = () => {
      cancelAnimationFrame(rafId);
      const blob = new Blob(chunks, { type: mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const slug = (brand.title || 'stardust').replace(/[^\w\u4e00-\u9fa5-]/g, '_');
      a.href = url;
      a.download = `stardust-promo-${slug}-${Date.now()}.webm`;
      a.click();
      URL.revokeObjectURL(url);
      resolve();
    };

    recorder.onerror = () => {
      cancelAnimationFrame(rafId);
      reject(new Error('录屏编码失败'));
    };

    recorder.start(250);
    rafId = requestAnimationFrame(pump);
  });
}

export interface LiveRecorderHandle {
  stop: () => void;
}

/**
 * Free-form start/stop video recorder (unlimited duration for live demos & short-video creation)
 */
export function startLiveVideoRecording(
  webglCanvas: HTMLCanvasElement,
  brand: BrandAssetConfig,
  withWatermark: boolean,
  onElapsedSec?: (sec: number) => void,
  onFinished?: () => void,
): LiveRecorderHandle {
  const out = document.createElement('canvas');
  out.width = Math.min(1920, webglCanvas.width);
  out.height = Math.round((out.width / Math.max(1, webglCanvas.width)) * webglCanvas.height);
  const ctx = out.getContext('2d');

  if (!ctx) {
    onFinished?.();
    return { stop: () => {} };
  }

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';

  const stream = out.captureStream(30);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 6_500_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size > 0) chunks.push(e.data);
  };

  let rafId = 0;
  let stopped = false;
  const startMs = performance.now();

  const pump = () => {
    if (stopped || recorder.state !== 'recording') return;
    ctx.drawImage(webglCanvas, 0, 0, out.width, out.height);
    if (withWatermark) {
      drawWatermarkFrame(ctx, out.width, out.height, brand);
    }
    onElapsedSec?.(Math.floor((performance.now() - startMs) / 1000));
    rafId = requestAnimationFrame(pump);
  };

  recorder.onstop = () => {
    cancelAnimationFrame(rafId);
    const blob = new Blob(chunks, { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const slug = (brand.title || 'stardust').replace(/[^\w\u4e00-\u9fa5-]/g, '_');
    a.href = url;
    a.download = `stardust-studio-${slug}-${Date.now()}.webm`;
    a.click();
    URL.revokeObjectURL(url);
    onFinished?.();
  };

  recorder.start(250);
  rafId = requestAnimationFrame(pump);

  return {
    stop: () => {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(rafId);
      if (recorder.state === 'recording') {
        recorder.stop();
      }
    },
  };
}

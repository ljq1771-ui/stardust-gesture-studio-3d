import * as THREE from 'three';
import type { BrandAssetConfig } from '../types';
import type { ShapeGeometryData } from '../scene/shapeGenerators';

export interface AutoDesignPalette {
  primaryColor: string;
  accentColor: string;
  skyTop: string;
  skyBottom: string;
  stageGlow: string;
}

function hslToHex(h: number, s: number, l: number): string {
  const c = new THREE.Color().setHSL(
    ((h % 1) + 1) % 1,
    Math.min(1, Math.max(0, s)),
    Math.min(1, Math.max(0, l)),
  );
  return `#${c.getHexString()}`;
}

export function harmonizeBrandPalette(
  primaryHex: string,
  secondaryHex?: string,
): AutoDesignPalette {
  const primary = new THREE.Color(primaryHex);
  const hsl = { h: 0, s: 0, l: 0 };
  primary.getHSL(hsl);

  const glowingPrimary = hslToHex(
    hsl.h,
    Math.max(0.52, hsl.s),
    Math.max(0.6, Math.min(0.78, hsl.l)),
  );

  let accentColor: string;
  if (secondaryHex) {
    const sec = new THREE.Color(secondaryHex);
    const secHsl = { h: 0, s: 0, l: 0 };
    sec.getHSL(secHsl);
    accentColor = hslToHex(
      secHsl.h,
      Math.max(0.52, secHsl.s),
      Math.max(0.64, Math.min(0.82, secHsl.l)),
    );
  } else {
    accentColor = hslToHex(hsl.h + 0.12, Math.min(0.9, Math.max(0.58, hsl.s)), 0.72);
  }

  const skyTop = hslToHex(hsl.h, Math.min(0.4, hsl.s * 0.42), 0.035);
  const skyBottom = hslToHex(hsl.h + 0.04, Math.min(0.45, hsl.s * 0.5), 0.1);
  return {
    primaryColor: glowingPrimary,
    accentColor,
    skyTop,
    skyBottom,
    stageGlow: glowingPrimary,
  };
}

export async function autoDesignFromImage(dataUrl: string): Promise<AutoDesignPalette> {
  const img = await loadImage(dataUrl);
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return harmonizeBrandPalette('#f5d08a', '#7cd4ff');

  ctx.clearRect(0, 0, size, size);
  const scale = Math.min(size / img.width, size / img.height);
  const w = img.width * scale;
  const h = img.height * scale;
  ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);

  const data = ctx.getImageData(0, 0, size, size).data;
  const buckets = Array.from({ length: 18 }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));
  const tmp = new THREE.Color();
  const hsl = { h: 0, s: 0, l: 0 };

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 80) continue;
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    tmp.setRGB(r, g, b).getHSL(hsl);
    if (hsl.s < 0.14 || hsl.l < 0.08 || hsl.l > 0.95) continue;

    const bucketIdx = Math.min(17, Math.floor(hsl.h * 18));
    const weight = (a / 255) * (0.4 + hsl.s * 1.4);
    buckets[bucketIdx].weight += weight;
    buckets[bucketIdx].r += r * weight;
    buckets[bucketIdx].g += g * weight;
    buckets[bucketIdx].b += b * weight;
  }

  const ranked = buckets
    .map((b, idx) => ({ ...b, idx }))
    .filter((b) => b.weight > 1)
    .sort((a, b) => b.weight - a.weight);

  if (ranked.length === 0) return harmonizeBrandPalette('#f5d08a', '#7cd4ff');

  const top = ranked[0];
  const primaryHex = `#${new THREE.Color(
    top.r / top.weight,
    top.g / top.weight,
    top.b / top.weight,
  ).getHexString()}`;

  const second = ranked.find(
    (b) => Math.min(Math.abs(b.idx - top.idx), 18 - Math.abs(b.idx - top.idx)) >= 2,
  );
  const secondaryHex = second
    ? `#${new THREE.Color(
        second.r / second.weight,
        second.g / second.weight,
        second.b / second.weight,
      ).getHexString()}`
    : undefined;

  return harmonizeBrandPalette(primaryHex, secondaryHex);
}

export function autoDesignFromText(title: string): AutoDesignPalette {
  const lower = title.toLowerCase();
  if (/樱|爱|心|花|恋|婚|粉|rose|love|sakura/.test(lower)) {
    return harmonizeBrandPalette('#ff8eb8', '#ffd89b');
  }
  if (/科|智|未|星|海|蓝|光|ai|tech|cyber|future/.test(lower)) {
    return harmonizeBrandPalette('#68d5ff', '#b392ff');
  }
  if (/森|春|绿|自然|茶|eco|green/.test(lower)) {
    return harmonizeBrandPalette('#5eead4', '#fde047');
  }
  return harmonizeBrandPalette('#f5d08a', '#7cd4ff');
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (e) => reject(e);
    img.src = src;
  });
}

/**
 * Portrait & Logo High-Precision 3D Particle Sampler:
 * - Uses 3x3 Sobel gradient edge detection so facial features (eyes, brows, nose, lips, hair)
 *   receive high-density importance-weighted particles via CDF sampling.
 * - Automatically strips uniform studio backgrounds on opaque JPG portraits with soft portrait framing.
 * - Sculpts luminance-driven 3D bas-relief depth so faces emerge volumetrically in 3D space.
 */
export async function generateBrandParticles(
  brand: BrandAssetConfig,
  count: number,
): Promise<ShapeGeometryData> {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const meta = new Float32Array(count * 3);

  const canvas = document.createElement('canvas');
  let width = 560;
  let height = 320;
  let isImageMode = false;

  if (brand.mode === 'image' && brand.imageDataUrl) {
    try {
      const img = await loadImage(brand.imageDataUrl);
      // Preserve exact portrait/logo aspect ratio at high resolution for crisp facial detail
      const maxDim = 460;
      const scale = Math.min(maxDim / Math.max(1, img.width), maxDim / Math.max(1, img.height));
      width = Math.max(64, Math.round(img.width * scale));
      height = Math.max(64, Math.round(img.height * scale));
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return { positions, colors, meta };
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      isImageMode = true;
    } catch {
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return { positions, colors, meta };
      drawTextToCanvas(ctx, width, height, brand.title || '星尘万象', brand.subtitle);
    }
  } else {
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { positions, colors, meta };
    drawTextToCanvas(ctx, width, height, brand.title || '星尘万象', brand.subtitle);
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return { positions, colors, meta };
  const imgData = ctx.getImageData(0, 0, width, height).data;
  const totalPixels = width * height;

  // 1. Precompute luminance & alpha, and detect whether image has transparency
  const lum = new Float32Array(totalPixels);
  const alpha = new Float32Array(totalPixels);
  let transparentCount = 0;

  for (let i = 0; i < totalPixels; i++) {
    const p4 = i * 4;
    const a = imgData[p4 + 3] / 255;
    alpha[i] = a;
    if (a < 0.25) transparentCount++;
    lum[i] = (imgData[p4] * 0.299 + imgData[p4 + 1] * 0.587 + imgData[p4 + 2] * 0.114) / 255;
  }

  const hasTransparency = transparentCount > totalPixels * 0.04;

  // Sample average 4-corner color for opaque portrait background removal
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  if (isImageMode && !hasTransparency) {
    const corners = [
      0,
      width - 1,
      (height - 1) * width,
      height * width - 1,
      Math.floor(width * 0.5),
    ];
    for (const cIdx of corners) {
      bgR += imgData[cIdx * 4] / 255;
      bgG += imgData[cIdx * 4 + 1] / 255;
      bgB += imgData[cIdx * 4 + 2] / 255;
    }
    bgR /= corners.length;
    bgG /= corners.length;
    bgB /= corners.length;
  }

  // 2. 3x3 Sobel Edge & Importance Weight Map (concentrates particles on eyes, brows, nose, lips!)
  const weights = new Float32Array(totalPixels);
  const edges = new Float32Array(totalPixels);
  let totalWeight = 0;
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;

  for (let y = 1; y < height - 1; y++) {
    const ny = (y / height - 0.5) * 2;
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      const a = alpha[idx];
      if (a < 0.2) continue;

      // 3x3 Sobel operator on luminance
      const tl = lum[idx - width - 1];
      const tc = lum[idx - width];
      const tr = lum[idx - width + 1];
      const ml = lum[idx - 1];
      const mr = lum[idx + 1];
      const bl = lum[idx + width - 1];
      const bc = lum[idx + width];
      const br = lum[idx + width + 1];

      const gx = -tl + tr - 2 * ml + 2 * mr - bl + br;
      const gy = -tl - 2 * tc - tr + bl + 2 * bc + br;
      const grad = Math.min(1, Math.hypot(gx, gy) * 0.9);
      edges[idx] = grad;

      let w = 0;
      if (isImageMode) {
        let mask = a;
        if (!hasTransparency) {
          const p4 = idx * 4;
          const dr = imgData[p4] / 255 - bgR;
          const dg = imgData[p4 + 1] / 255 - bgG;
          const db = imgData[p4 + 2] / 255 - bgB;
          const bgDist = Math.hypot(dr, dg, db);
          const nx = (x / width - 0.5) * 2;
          const ovalDist = Math.hypot(nx * 0.92, ny * 0.88);

          // Softly suppress flat corner background while preserving center subject
          const bgSuppress = bgDist < 0.14 && grad < 0.08 ? 0.06 : 1.0;
          const ovalFade = Math.max(0, 1 - Math.max(0, ovalDist - 0.72) * 2.4);
          mask = bgSuppress * ovalFade;
        }
        if (mask < 0.05) continue;

        // Strong feature importance: facial edges (eyes/nose/lips/hair) get ~4.5x denser particles!
        const lVal = lum[idx];
        w = mask * (0.12 + Math.pow(grad, 0.82) * 4.8 + lVal * 0.58);
      } else {
        // Crisp text mode: highlight edges + solid fill
        const isEdge =
          alpha[idx - 1] < 0.2 ||
          alpha[idx + 1] < 0.2 ||
          alpha[idx - width] < 0.2 ||
          alpha[idx + width] < 0.2;
        edges[idx] = isEdge ? 1.0 : 0.0;
        w = isEdge ? 3.2 : 1.0;
      }

      if (w > 0.001) {
        weights[idx] = w;
        totalWeight += w;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (totalWeight <= 0) {
    const c1 = new THREE.Color(brand.primaryColor);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const r = 4.2 + (Math.random() - 0.5) * 0.5;
      positions[i * 3] = Math.cos(ang) * r;
      positions[i * 3 + 1] = Math.sin(ang) * r;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
      colors[i * 3] = c1.r;
      colors[i * 3 + 1] = c1.g;
      colors[i * 3 + 2] = c1.b;
      meta[i * 3] = 1.0;
      meta[i * 3 + 1] = 0.5;
      meta[i * 3 + 2] = Math.random();
    }
    return { positions, colors, meta };
  }

  // 3. Build compact CDF of active weighted pixels for O(log N) exact importance sampling
  const activeIndices: number[] = [];
  const cdf: number[] = [];
  let running = 0;
  for (let i = 0; i < totalPixels; i++) {
    if (weights[i] > 0) {
      running += weights[i];
      activeIndices.push(i);
      cdf.push(running);
    }
  }

  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const centerX = (minX + maxX) * 0.5;
  const centerY = (minY + maxY) * 0.5;

  // Frame portrait/logo generously on stage
  const worldScale = Math.min(13.8 / spanX, 9.6 / spanY);
  const relief = Math.max(0.3, Math.min(2.2, brand.depthRelief || 1.15));

  const primaryCol = new THREE.Color(brand.primaryColor);
  const accentCol = new THREE.Color(brand.accentColor);
  const tmpCol = new THREE.Color();

  for (let i = 0; i < count; i++) {
    // Stratified + random CDF binary search for silky even facial coverage
    const target = ((i + Math.random()) / count) * running;
    let lo = 0;
    let hi = cdf.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (cdf[mid] < target) lo = mid + 1;
      else hi = mid;
    }

    const pixIdx = activeIndices[lo];
    const px = pixIdx % width;
    const py = (pixIdx - px) / width;
    const edgeVal = edges[pixIdx];
    const lVal = lum[pixIdx];

    // Tighter sub-pixel precision on facial feature lines (eyes/lips/brows) so features stay razor-sharp!
    const jitter = edgeVal > 0.25 ? 0.28 : 0.65;
    const wx = (px - centerX + (Math.random() - 0.5) * jitter) * worldScale;
    const wy = -(py - centerY + (Math.random() - 0.5) * jitter) * worldScale;

    let wz = 0;
    if (isImageMode) {
      // Luminance-driven 3D bas-relief: bright forehead/nose/cheeks protrude forward cleanly!
      wz = (lVal - 0.44) * relief * 1.35 + edgeVal * 0.14 + (Math.random() - 0.5) * 0.08;
    } else {
      const nx = (px - centerX) / (spanX * 0.5 + 1);
      const ny = (py - centerY) / (spanY * 0.5 + 1);
      const radial = Math.min(1, Math.hypot(nx, ny));
      wz = (1 - radial * 0.45) * relief * 0.45 + (Math.random() - 0.5) * relief * 0.65;
    }

    positions[i * 3] = wx;
    positions[i * 3 + 1] = wy;
    positions[i * 3 + 2] = wz;

    if (isImageMode) {
      // True portrait color fidelity with balanced glow so skin tones & dark eyes stay legible
      const p4 = pixIdx * 4;
      const r = imgData[p4] / 255;
      const g = imgData[p4 + 1] / 255;
      const b = imgData[p4 + 2] / 255;
      const lift = edgeVal > 0.28 ? 0.12 : 0.05;
      colors[i * 3] = Math.min(1, Math.pow(r, 0.92) * 0.95 + lift);
      colors[i * 3 + 1] = Math.min(1, Math.pow(g, 0.92) * 0.95 + lift);
      colors[i * 3 + 2] = Math.min(1, Math.pow(b, 0.92) * 0.95 + lift);
    } else {
      const nx = (px - centerX) / (spanX * 0.5 + 1);
      const gradT = Math.min(1, Math.max(0, (nx + 1) * 0.5 + (Math.random() - 0.5) * 0.1));
      tmpCol.copy(primaryCol).lerp(accentCol, gradT);
      if (edgeVal > 0.5) tmpCol.lerp(new THREE.Color('#ffffff'), 0.3);
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }

    // meta.x = 2.0 signals fine portrait particle sizing in vertex shader
    meta[i * 3] = isImageMode ? 2.0 : edgeVal > 0.5 ? 1.0 : 0.0;
    meta[i * 3 + 1] = edgeVal;
    meta[i * 3 + 2] = Math.random();
  }

  return { positions, colors, meta };
}

function drawTextToCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  title: string,
  subtitle: string,
) {
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const cleanTitle = title.trim() || '星尘万象';
  const charWeight = Array.from(cleanTitle).reduce(
    (sum, ch) => sum + (ch.charCodeAt(0) > 255 ? 1.0 : 0.62),
    0,
  );
  const titleFontSize = Math.max(44, Math.min(126, Math.floor(460 / Math.max(2.2, charWeight))));

  ctx.font = `800 ${titleFontSize}px "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif`;
  const hasSub = subtitle.trim().length > 0;
  ctx.fillText(cleanTitle, width / 2, hasSub ? height * 0.44 : height * 0.5);

  if (hasSub) {
    const cleanSub = subtitle.trim().toUpperCase();
    const subSize = Math.max(22, Math.min(34, Math.floor(420 / Math.max(8, cleanSub.length * 0.72))));
    ctx.font = `600 ${subSize}px "Segoe UI", "PingFang SC", sans-serif`;
    ctx.fillText(cleanSub, width / 2, height * 0.74);
  }
}

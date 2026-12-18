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
 * High-Fidelity 3D Portrait & Logo Particle Engine:
 * - For uploaded photos/portraits/logos (mode === 'image'):
 *   Uses a 1:1 structured pixel grid (e.g. ~160x160 for 26K, ~200x200 for 40K) with ZERO clumping
 *   and ZERO random jitter so eyes, pupils, eyebrows, nose, and lips stay photo-recognizable!
 *   Encodes pixel luminance into meta.y for halftone size modulation so dark facial features
 *   remain sharp and dark while lit skin & catchlights glow cleanly without Bloom washout.
 * - For text slogans (mode === 'text'):
 *   Samples crisp high-contrast glowing 3D typography.
 */
export async function generateBrandParticles(
  brand: BrandAssetConfig,
  count: number,
): Promise<ShapeGeometryData> {
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const meta = new Float32Array(count * 3);

  // -------------------------------------------------------------------------
  // PATH A: 1:1 Structured Grid High-Precision Portrait / Logo Sampler
  // -------------------------------------------------------------------------
  if (brand.mode === 'image' && brand.imageDataUrl) {
    try {
      const img = await loadImage(brand.imageDataUrl);
      const aspect = Math.max(0.4, Math.min(2.6, img.width / Math.max(1, img.height)));

      // Compute exact grid dimensions (cols * rows <= count) matching image aspect ratio
      const cols = Math.max(32, Math.floor(Math.sqrt(count * aspect)));
      const rows = Math.max(32, Math.floor(count / cols));

      const canvas = document.createElement('canvas');
      canvas.width = cols;
      canvas.height = rows;
      const ctx = canvas.getContext('2d');
      if (!ctx) return { positions, colors, meta };

      ctx.clearRect(0, 0, cols, rows);
      ctx.drawImage(img, 0, 0, cols, rows);
      const data = ctx.getImageData(0, 0, cols, rows).data;

      // Detect whether image has transparency (cutout PNG) or is an opaque portrait photo (JPG)
      let transparentPixels = 0;
      const totalGrid = cols * rows;
      for (let i = 0; i < totalGrid; i++) {
        if (data[i * 4 + 3] < 40) transparentPixels++;
      }
      const hasTransparency = transparentPixels > totalGrid * 0.05;

      // Fit portrait cleanly in center stage
      const worldW = aspect >= 1 ? 13.6 : 10.6 * aspect;
      const worldH = worldW / aspect;
      const relief = Math.max(0.2, Math.min(2.0, brand.depthRelief || 1.1));

      let outIdx = 0;
      for (let r = 0; r < rows && outIdx < count; r++) {
        const vNorm = r / Math.max(1, rows - 1); // 0 top .. 1 bottom
        const wy = (0.5 - vNorm) * worldH;
        const ny = (vNorm - 0.5) * 2;

        for (let c = 0; c < cols && outIdx < count; c++) {
          const uNorm = c / Math.max(1, cols - 1);
          const wx = (uNorm - 0.5) * worldW;
          const nx = (uNorm - 0.5) * 2;

          const p4 = (r * cols + c) * 4;
          const a = data[p4 + 3] / 255;
          const red = data[p4] / 255;
          const green = data[p4 + 1] / 255;
          const blue = data[p4 + 2] / 255;

          const lum = red * 0.299 + green * 0.587 + blue * 0.114;

          // Gentle oval vignette only at far corners of opaque photos so subject blends seamlessly
          let edgeFade = a;
          if (!hasTransparency) {
            const ovalDist = Math.hypot(nx * 0.92, ny * 0.92);
            edgeFade = Math.max(0, Math.min(1, 1 - Math.max(0, ovalDist - 0.82) * 3.8));
          }

          if (edgeFade < 0.04) {
            // Hide unused/transparent pixel far behind camera with zero brightness
            positions[outIdx * 3] = wx;
            positions[outIdx * 3 + 1] = wy;
            positions[outIdx * 3 + 2] = -40;
            colors[outIdx * 3] = 0;
            colors[outIdx * 3 + 1] = 0;
            colors[outIdx * 3 + 2] = 0;
            meta[outIdx * 3] = 2.0;
            meta[outIdx * 3 + 1] = 0.0;
            meta[outIdx * 3 + 2] = (outIdx % 997) / 997;
            outIdx++;
            continue;
          }

          // Smooth luminance-driven 3D bas-relief (nose, forehead, cheeks rise forward cleanly)
          const wz = (lum - 0.45) * relief * 1.45;

          positions[outIdx * 3] = wx;
          positions[outIdx * 3 + 1] = wy;
          positions[outIdx * 3 + 2] = wz;

          // True photographic RGB kept strictly below Bloom threshold (0.68) so facial contrast stays razor-sharp!
          const exposure = 0.62 * edgeFade;
          colors[outIdx * 3] = red * exposure;
          colors[outIdx * 3 + 1] = green * exposure;
          colors[outIdx * 3 + 2] = blue * exposure;

          // meta.x = 2.0 (portrait mode flag), meta.y = pixel luminance * edgeFade (drives halftone dot size!)
          meta[outIdx * 3] = 2.0;
          meta[outIdx * 3 + 1] = lum * edgeFade;
          meta[outIdx * 3 + 2] = ((r * 31 + c * 17) % 1000) / 1000;
          outIdx++;
        }
      }

      // Park any leftover particles cleanly invisible
      while (outIdx < count) {
        positions[outIdx * 3] = 0;
        positions[outIdx * 3 + 1] = 0;
        positions[outIdx * 3 + 2] = -40;
        colors[outIdx * 3] = 0;
        colors[outIdx * 3 + 1] = 0;
        colors[outIdx * 3 + 2] = 0;
        meta[outIdx * 3] = 2.0;
        meta[outIdx * 3 + 1] = 0.0;
        meta[outIdx * 3 + 2] = Math.random();
        outIdx++;
      }

      return { positions, colors, meta };
    } catch {
      // Fall through to text mode if image fails to load
    }
  }

  // -------------------------------------------------------------------------
  // PATH B: Crisp 3D Typography Slogan Sampler
  // -------------------------------------------------------------------------
  const width = 560;
  const height = 280;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { positions, colors, meta };

  ctx.clearRect(0, 0, width, height);
  drawTextToCanvas(ctx, width, height, brand.title || '星尘万象', brand.subtitle);
  const imgData = ctx.getImageData(0, 0, width, height).data;

  const edgePixels: number[] = [];
  const fillPixels: number[] = [];
  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;

  for (let y = 2; y < height - 2; y += 2) {
    for (let x = 2; x < width - 2; x += 2) {
      const idx = y * width + x;
      if (imgData[idx * 4 + 3] < 55) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      const isEdge =
        imgData[(idx - 2) * 4 + 3] < 45 ||
        imgData[(idx + 2) * 4 + 3] < 45 ||
        imgData[(idx - width * 2) * 4 + 3] < 45 ||
        imgData[(idx + width * 2) * 4 + 3] < 45;
      if (isEdge) edgePixels.push(idx);
      else fillPixels.push(idx);
    }
  }

  if (edgePixels.length === 0 && fillPixels.length === 0) {
    const c1 = new THREE.Color(brand.primaryColor);
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      positions[i * 3] = Math.cos(ang) * 4.2;
      positions[i * 3 + 1] = Math.sin(ang) * 4.2;
      positions[i * 3 + 2] = 0;
      colors[i * 3] = c1.r;
      colors[i * 3 + 1] = c1.g;
      colors[i * 3 + 2] = c1.b;
      meta[i * 3] = 1.0;
      meta[i * 3 + 1] = 0.5;
      meta[i * 3 + 2] = Math.random();
    }
    return { positions, colors, meta };
  }

  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const centerX = (minX + maxX) * 0.5;
  const centerY = (minY + maxY) * 0.5;
  const worldScale = Math.min(14.2 / spanX, 8.2 / spanY);
  const relief = Math.max(0.3, Math.min(2.2, brand.depthRelief || 1.15));

  const primaryCol = new THREE.Color(brand.primaryColor);
  const accentCol = new THREE.Color(brand.accentColor);
  const tmpCol = new THREE.Color();
  const edgeQuota = edgePixels.length > 0 ? Math.floor(count * 0.34) : 0;

  for (let i = 0; i < count; i++) {
    const isEdgeSlot = i < edgeQuota && edgePixels.length > 0;
    const pool = isEdgeSlot ? edgePixels : fillPixels.length > 0 ? fillPixels : edgePixels;
    const pixIdx = pool[Math.floor(Math.random() * pool.length)];
    const px = pixIdx % width;
    const py = (pixIdx - px) / width;

    const jitter = isEdgeSlot ? 0.4 : 1.0;
    const wx = (px - centerX + (Math.random() - 0.5) * jitter) * worldScale;
    const wy = -(py - centerY + (Math.random() - 0.5) * jitter) * worldScale;
    const nx = (px - centerX) / (spanX * 0.5 + 1);
    const ny = (py - centerY) / (spanY * 0.5 + 1);
    const radial = Math.min(1, Math.hypot(nx, ny));
    const wz = (1 - radial * 0.45) * relief * 0.45 + (Math.random() - 0.5) * relief * 0.65;

    positions[i * 3] = wx;
    positions[i * 3 + 1] = wy;
    positions[i * 3 + 2] = wz;

    const gradT = Math.min(1, Math.max(0, (nx + 1) * 0.5 + (Math.random() - 0.5) * 0.1));
    tmpCol.copy(primaryCol).lerp(accentCol, gradT);
    if (isEdgeSlot) tmpCol.lerp(new THREE.Color('#ffffff'), 0.3);
    colors[i * 3] = tmpCol.r;
    colors[i * 3 + 1] = tmpCol.g;
    colors[i * 3 + 2] = tmpCol.b;

    meta[i * 3] = isEdgeSlot ? 1.0 : 0.0;
    meta[i * 3 + 1] = radial;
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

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
  const c = new THREE.Color().setHSL(((h % 1) + 1) % 1, Math.min(1, Math.max(0, s)), Math.min(1, Math.max(0, l)));
  return `#${c.getHexString()}`;
}

/**
 * Derive a cohesive luxury exhibition dark-stage palette from a brand primary color.
 */
export function harmonizeBrandPalette(primaryHex: string, secondaryHex?: string): AutoDesignPalette {
  const primary = new THREE.Color(primaryHex);
  const hsl = { h: 0, s: 0, l: 0 };
  primary.getHSL(hsl);

  // Boost dark/muted inputs so particles glow vividly under AdditiveBlending + Bloom
  const glowingPrimary = hslToHex(hsl.h, Math.max(0.55, hsl.s), Math.max(0.62, Math.min(0.8, hsl.l)));

  let accentColor: string;
  if (secondaryHex) {
    const sec = new THREE.Color(secondaryHex);
    const secHsl = { h: 0, s: 0, l: 0 };
    sec.getHSL(secHsl);
    accentColor = hslToHex(secHsl.h, Math.max(0.55, secHsl.s), Math.max(0.66, Math.min(0.84, secHsl.l)));
  } else {
    // Analogous/split-complementary luminous accent
    accentColor = hslToHex(hsl.h + 0.12, Math.min(0.92, Math.max(0.6, hsl.s)), 0.74);
  }

  // Deep obsidian sky subtly tinted by brand hue
  const skyTop = hslToHex(hsl.h, Math.min(0.42, hsl.s * 0.45), 0.035);
  const skyBottom = hslToHex(hsl.h + 0.04, Math.min(0.48, hsl.s * 0.55), 0.105);
  const stageGlow = glowingPrimary;

  return {
    primaryColor: glowingPrimary,
    accentColor,
    skyTop,
    skyBottom,
    stageGlow,
  };
}

/**
 * Extract dominant vibrant brand colors from an uploaded PNG/SVG image.
 */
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

  // 18 hue buckets (20 deg each) to find dominant & secondary brand hues
  const buckets = Array.from({ length: 18 }, () => ({
    weight: 0,
    r: 0,
    g: 0,
    b: 0,
  }));

  const tmp = new THREE.Color();
  const hsl = { h: 0, s: 0, l: 0 };

  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    if (a < 80) continue;
    const r = data[i] / 255;
    const g = data[i + 1] / 255;
    const b = data[i + 2] / 255;
    tmp.setRGB(r, g, b).getHSL(hsl);

    // Skip near-pure white/black when searching for brand hues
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

  if (ranked.length === 0) {
    // Monochrome white/black logo → default luxury champagne gold + ice blue
    return harmonizeBrandPalette('#f5d08a', '#7cd4ff');
  }

  const top = ranked[0];
  const primaryHex = `#${new THREE.Color(
    top.r / top.weight,
    top.g / top.weight,
    top.b / top.weight,
  ).getHexString()}`;

  // Pick a distinct secondary bucket at least 2 bins away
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

/**
 * Curated luxury palettes automatically matched to text slogans.
 */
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
  // Default Grand Luxury Gold + Aurora Cyan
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
 * Sample a 3D relief particle cloud from either an uploaded Logo image or custom Text slogan.
 * Automatically boosts edges with luminous rim sparkles and adds sculpted Z-depth relief.
 */
export async function generateBrandParticles(
  brand: BrandAssetConfig,
  count: number,
): Promise<ShapeGeometryData> {
  const width = 560;
  const height = 280;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const meta = new Float32Array(count * 3);

  if (!ctx) return { positions, colors, meta };

  ctx.clearRect(0, 0, width, height);

  let usePixelColors = false;

  if (brand.mode === 'image' && brand.imageDataUrl) {
    try {
      const img = await loadImage(brand.imageDataUrl);
      const pad = 26;
      const scale = Math.min((width - pad * 2) / img.width, (height - pad * 2) / img.height);
      const drawW = img.width * scale;
      const drawH = img.height * scale;
      ctx.drawImage(img, (width - drawW) / 2, (height - drawH) / 2, drawW, drawH);
      usePixelColors = true;
    } catch {
      drawTextToCanvas(ctx, width, height, brand.title || '星尘万象', brand.subtitle);
    }
  } else {
    drawTextToCanvas(ctx, width, height, brand.title || '星尘万象', brand.subtitle);
  }

  const imgData = ctx.getImageData(0, 0, width, height).data;

  interface SamplePixel {
    x: number;
    y: number;
    r: number;
    g: number;
    b: number;
    isEdge: boolean;
  }

  const edgePixels: SamplePixel[] = [];
  const fillPixels: SamplePixel[] = [];

  let minX = width;
  let maxX = 0;
  let minY = height;
  let maxY = 0;

  // Step 2px for crisp high-speed sampling
  for (let y = 2; y < height - 2; y += 2) {
    for (let x = 2; x < width - 2; x += 2) {
      const idx = (y * width + x) * 4;
      const a = imgData[idx + 3];
      if (a < 55) continue;

      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;

      // Edge check against 4 neighbors
      const aL = imgData[(y * width + (x - 2)) * 4 + 3];
      const aR = imgData[(y * width + (x + 2)) * 4 + 3];
      const aU = imgData[((y - 2) * width + x) * 4 + 3];
      const aD = imgData[((y + 2) * width + x) * 4 + 3];
      const isEdge = aL < 45 || aR < 45 || aU < 45 || aD < 45;

      const sample: SamplePixel = {
        x,
        y,
        r: imgData[idx] / 255,
        g: imgData[idx + 1] / 255,
        b: imgData[idx + 2] / 255,
        isEdge,
      };
      if (isEdge) edgePixels.push(sample);
      else fillPixels.push(sample);
    }
  }

  const allFallback = edgePixels.length > 0 || fillPixels.length > 0;
  if (!allFallback) {
    // Fallback luminous ring if empty input
    const c1 = new THREE.Color(brand.primaryColor);
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const r = 4.2 + (Math.random() - 0.5) * 0.6;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = Math.sin(a) * r;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 0.8;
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

  // Normalize neatly into 3D stage bounds
  const worldScale = Math.min(14.4 / spanX, 8.2 / spanY);
  const relief = Math.max(0.3, Math.min(2.4, brand.depthRelief || 1.15));

  const primaryCol = new THREE.Color(brand.primaryColor);
  const accentCol = new THREE.Color(brand.accentColor);
  const tmpCol = new THREE.Color();

  // Dedicate 34% of particles to razor-sharp glowing edges, 66% to sculpted 3D fill
  const edgeQuota = edgePixels.length > 0 ? Math.floor(count * 0.34) : 0;

  for (let i = 0; i < count; i++) {
    const isEdgeSlot = i < edgeQuota && edgePixels.length > 0;
    const pool = isEdgeSlot
      ? edgePixels
      : fillPixels.length > 0
        ? fillPixels
        : edgePixels;
    const p = pool[Math.floor(Math.random() * pool.length)];

    const jitter = isEdgeSlot ? 0.45 : 1.1;
    const wx = (p.x - centerX + (Math.random() - 0.5) * jitter) * worldScale;
    const wy = -(p.y - centerY + (Math.random() - 0.5) * jitter) * worldScale;

    // 3D sculpted relief: center of emblem domes gently outward, edges stay crisp
    const nx = (p.x - centerX) / (spanX * 0.5 + 1);
    const ny = (p.y - centerY) / (spanY * 0.5 + 1);
    const radial = Math.min(1, Math.hypot(nx, ny));
    const domeZ = (1 - radial * 0.45) * relief * 0.45;
    const thickness = isEdgeSlot ? relief * 0.42 : relief * 0.95;
    const wz = domeZ + (Math.random() - 0.5) * thickness;

    positions[i * 3] = wx;
    positions[i * 3 + 1] = wy;
    positions[i * 3 + 2] = wz;

    if (usePixelColors) {
      // Blend true logo colors with luminous lift so dark logos still shine in 3D space
      const lum = p.r * 0.299 + p.g * 0.587 + p.b * 0.114;
      if (lum < 0.18) {
        tmpCol.copy(primaryCol).lerp(accentCol, (nx + 1) * 0.5);
      } else {
        tmpCol.setRGB(
          Math.min(1, p.r * 1.15 + 0.08),
          Math.min(1, p.g * 1.15 + 0.08),
          Math.min(1, p.b * 1.15 + 0.08),
        );
      }
      if (isEdgeSlot && Math.random() < 0.4) {
        tmpCol.lerp(new THREE.Color('#ffffff'), 0.45);
      }
    } else {
      // Gradient gold/aurora typography with bright specular rim
      const gradT = Math.min(1, Math.max(0, (nx + 1) * 0.5 + (Math.random() - 0.5) * 0.12));
      tmpCol.copy(primaryCol).lerp(accentCol, gradT);
      if (isEdgeSlot) {
        tmpCol.lerp(new THREE.Color('#ffffff'), 0.32);
      }
    }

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
  // Dynamically fit font size based on string length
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

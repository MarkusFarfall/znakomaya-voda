import type { FishDef } from '../types';

/** Цвет 0..1 (sRGB, как в палитре 2D-версии). */
export type RGB = [number, number, number];

export const PI = Math.PI;
export const TAU = Math.PI * 2;

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};

export function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export const mixRgb = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const lumaRgb = (c: RGB) => c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114;
export const satRgb = (c: RGB, k: number): RGB => {
  const l = lumaRgb(c);
  return [clamp(l + (c[0] - l) * k, 0, 1), clamp(l + (c[1] - l) * k, 0, 1), clamp(l + (c[2] - l) * k, 0, 1)];
};
export const scaleRgb = (c: RGB, k: number): RGB => [clamp(c[0] * k, 0, 1), clamp(c[1] * k, 0, 1), clamp(c[2] * k, 0, 1)];

/** Детерминированный генератор: правила проекта запрещают недетерминированный рандом в рендере. */
export function seeded(seed: string): () => number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

export const genusOf = (f: FishDef) => f.latin.split(' ')[0];
export const inGenus = (f: FishDef, ...g: string[]) => g.includes(genusOf(f));

/**
 * Разбор CSS-цвета (`#rgb`, `#rrggbb`, `rgb()`, `rgba()`) → 0..1 + альфа.
 * Нужен для режима силуэта: сцена передаёт строку `rgba(4,10,18,0.72)`.
 */
export function parseCssColor(css: string): { rgb: RGB; a: number } {
  const s = css.trim();
  if (s[0] === '#') {
    if (s.length === 4) {
      const r = parseInt(s[1] + s[1], 16), g = parseInt(s[2] + s[2], 16), b = parseInt(s[3] + s[3], 16);
      return { rgb: [r / 255, g / 255, b / 255], a: 1 };
    }
    const rgb = hexToRgb(s);
    const a = s.length >= 9 ? parseInt(s.slice(7, 9), 16) / 255 : 1;
    return { rgb, a };
  }
  const m = s.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?/i);
  if (m) {
    const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return { rgb: [parseFloat(m[1]) / 255, parseFloat(m[2]) / 255, parseFloat(m[3]) / 255], a: clamp(a, 0, 1) };
  }
  return { rgb: [0.02, 0.04, 0.07], a: 0.8 };
}

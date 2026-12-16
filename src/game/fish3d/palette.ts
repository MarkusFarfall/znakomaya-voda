import type { FishDef, Variant } from '../types';
import { genusOf, hexToRgb, inGenus, lumaRgb, mixRgb, satRgb, type RGB } from './math';

/**
 * Палитра 3D-рыбы. Логика цветов и мутаций — та же, что в `fishDraw2d.ts` (makePal),
 * чтобы вид, его окраска и редкие варианты узнавались при переходе на 3D.
 */
export interface FishPalette {
  back: RGB;
  body: RGB;
  belly: RGB;
  fin: RGB;
  accent: RGB;
  hasAccent: boolean;
  pat: RGB;
  iris: RGB;
  pupil: RGB;
  /** серебристая рыба: перламутровая боковая полоса */
  silver: boolean;
  /** «металличность» блика 0..1 */
  metal: number;
  /** искры золотой мутации */
  sparkle: number;
  variant: Variant | null;
  glow: RGB | null;
}

const RED_EYE = ['Tinca', 'Scardinius', 'Rutilus', 'Lates', 'Myripristis', 'Sargocentron', 'Pterois'];
const GREEN_EYE = ['Centrophorus', 'Hexanchus', 'Notorynchus', 'Macropinna'];
const SILVER_GENERA = ['Clupea', 'Sardina', 'Engraulis', 'Atherina', 'Megalops', 'Albula', 'Argyropelecus', 'Mugil', 'Chelon', 'Coregonus', 'Osmerus', 'Sprattus', 'Thunnus', 'Scomber', 'Trachurus', 'Katsuwonus', 'Auxis', 'Sarda', 'Pomatomus', 'Caranx', 'Seriola', 'Salmo', 'Rutilus', 'Alosa'];

export function makePalette(f: FishDef, v: Variant | null | undefined): FishPalette {
  let body = hexToRgb(f.colors.body);
  let belly = hexToRgb(f.colors.belly);
  let fin = hexToRgb(f.colors.fin);
  let accent: RGB | null = f.colors.accent ? hexToRgb(f.colors.accent) : null;
  let iris: RGB = inGenus(f, ...RED_EYE) ? [0.77, 0.17, 0.14] : inGenus(f, ...GREEN_EYE) ? [0.35, 0.86, 0.55] : mixRgb(body, [0.87, 0.74, 0.39], 0.62);
  let pupil: RGB = [0.02, 0.03, 0.04];
  let metal = 0.25;
  let sparkle = 0;
  const silver = f.pattern === 'gradient' || SILVER_GENERA.includes(genusOf(f));
  if (silver) metal = 0.55;

  if (v === 'albino') {
    body = [0.96, 0.925, 0.9];
    belly = [1, 0.99, 0.975];
    fin = [0.96, 0.82, 0.82];
    accent = accent ? mixRgb(accent, [1, 1, 1], 0.72) : null;
    iris = [0.93, 0.63, 0.63];
    pupil = [0.63, 0.1, 0.16];
    metal = 0.1;
  } else if (v === 'golden') {
    body = [0.87, 0.64, 0.12];
    belly = [1, 0.93, 0.66];
    fin = [0.82, 0.56, 0.09];
    accent = accent ? [1, 0.89, 0.55] : null;
    iris = [1, 0.84, 0.43];
    metal = 0.95;
    sparkle = 1;
  } else if (v === 'melanist') {
    body = [0.12, 0.12, 0.15];
    belly = [0.24, 0.24, 0.29];
    fin = [0.07, 0.07, 0.1];
    accent = accent ? mixRgb(accent, [0.08, 0.08, 0.11], 0.75) : null;
    metal = 0.35;
  } else if (v === 'trophy') {
    body = satRgb(body, 1.3);
    belly = satRgb(belly, 1.1);
    fin = satRgb(fin, 1.35);
    accent = accent ? satRgb(accent, 1.35) : null;
    metal = Math.min(1, metal + 0.25);
  }
  const back = mixRgb(body, [0, 0, 0], v === 'melanist' ? 0.45 : 0.32);
  const pat = accent ?? (lumaRgb(body) < 0.235 ? mixRgb(body, [1, 1, 1], 0.42) : mixRgb(body, [0, 0, 0], 0.45));
  return {
    back, body, belly, fin,
    accent: accent ?? fin,
    hasAccent: !!accent,
    pat, iris, pupil,
    silver: silver && v !== 'melanist',
    metal, sparkle,
    variant: v ?? null,
    glow: f.glow ? hexToRgb(f.glow.startsWith('#') ? f.glow : '#7fe8ff') : null,
  };
}

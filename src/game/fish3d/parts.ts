import * as THREE from 'three';
import type { FishDef } from '../types';
import type { Morph } from '../morph';
import type { FishPalette } from './palette';
import { buildEyeGeo, buildPairedFin, buildTube, buildSpike, type BodyProfile } from './geometry';
import { clamp, type RGB } from './math';

/** Всё, что шейдер кожи знает о виде: узор, чешуя, жабры, рот, пятна. */
export interface SkinSpec {
  /** 0 нет, 1 пятна, 2 полосы, 3 перевязи, 5 пластины */
  pattern: number;
  density: number;
  pscale: number;
  seed: number;
  /** размер ячейки чешуи в долях L; 0 — без чешуи */
  scale: number;
  silver: number;
  gillX: number;
  gillBow: number;
  lateral: 0 | 1 | 2;
  lateralEy: number;
  mouth: [number, number, number, number];
  lips: boolean;
  mouthTh: number;
  eye: [number, number, number];
  spots: [number, number, number, number][];
  band: [number, number, number];
  scars: boolean;
  glow: number;
  gills: [number, number, number];
  dermal: boolean;
  salmonid: boolean;
  metal: number;
}

export const defaultSkin = (): SkinSpec => ({
  pattern: 0, density: 1, pscale: 1, seed: 0,
  scale: 0.03, silver: 0,
  gillX: 9, gillBow: 0, lateral: 0, lateralEy: 0.1,
  mouth: [0, 0, 0, 0], lips: false, mouthTh: 0.0042,
  eye: [0, 0, 0.02], spots: [], band: [0, 0, 0], scars: false,
  glow: 0, gills: [0, 0, 0], dermal: false, salmonid: false, metal: 0.25,
});

export interface EyeStyle {
  pupil: number;
  vertical: number;
  slit: boolean;
  irisR: number;
}
export interface FinStyle {
  alpha: number;
  rayStrength: number;
  edge: number;
  edgeColor: RGB;
  tip: RGB;
  color: RGB;
}

export interface SwimSpec {
  amp: number;
  xNose: number;
  len: number;
  waveK: number;
  /** (вертикальная, боковая) составляющие волны */
  bend: [number, number];
  flap: number;
  span: number;
  sway: number;
}

export interface Parts {
  body: THREE.BufferGeometry[];
  fins: THREE.BufferGeometry[];
  eyes: THREE.BufferGeometry[];
  solids: THREE.BufferGeometry[];
  skin: SkinSpec;
  eyeStyle: EyeStyle;
  finStyle: FinStyle;
  swim: SwimSpec;
  /** ракурс по умолчанию: наклон (вид сверху) и поворот носом к зрителю */
  view: { pitch: number; yaw: number };
  /** рамка в L-единицах, если нужна точнее габаритов геометрии */
  frame?: { x0: number; x1: number; y0: number; y1: number };
}

export function newParts(f: FishDef, M: Morph, pal: FishPalette, len = 0.91): Parts {
  const skin = defaultSkin();
  skin.metal = pal.metal;
  skin.silver = pal.silver ? 1 : 0;
  skin.seed = ((f.id.length * 7 + (f.id.charCodeAt(0) | 0)) % 97) * 0.37;
  skin.pscale = M.patScale;
  skin.density = M.patDensity;
  skin.pattern = f.pattern === 'spots' ? 1 : f.pattern === 'stripes' ? 2 : f.pattern === 'bars' ? 3 : 0;
  skin.glow = f.glow ? 1 : 0;
  const edgeColor: RGB = M.finEdge ? hexLike(M.finEdge) : pal.hasAccent ? pal.accent : [pal.fin[0] * 0.55, pal.fin[1] * 0.55, pal.fin[2] * 0.55];
  return {
    body: [], fins: [], eyes: [], solids: [],
    skin,
    eyeStyle: { pupil: 0.52, vertical: 1, slit: false, irisR: 0.64 },
    finStyle: {
      alpha: 0.84,
      rayStrength: 0.75,
      edge: M.finEdge ? 0.85 : 0.35,
      edgeColor,
      tip: [Math.min(1, pal.fin[0] * 1.25 + 0.08), Math.min(1, pal.fin[1] * 1.25 + 0.08), Math.min(1, pal.fin[2] * 1.25 + 0.08)],
      color: pal.fin,
    },
    swim: { amp: 0.03, xNose: 0.5, len, waveK: 3.4, bend: [0.45, 0.89], flap: 0, span: 0.3, sway: 0.01 },
    view: { pitch: 0.3, yaw: -0.2 },
  };
}

function hexLike(h: string): RGB {
  const n = parseInt(h.replace('#', '').slice(0, 6), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

/* ─────────────── общие хелперы сборки ─────────────── */

export function addEyePair(parts: Parts, profile: BodyProfile, x: number, y: number, r: number, opts: { forward?: number; embed?: number; zScale?: number; zAbs?: number } = {}) {
  const z = opts.zAbs ?? profile.zAt(x, y) * (opts.zScale ?? 0.9);
  const embed = opts.embed ?? 0.3;
  for (const side of [1, -1]) {
    const out = new THREE.Vector3(opts.forward ?? 0.22, 0.04, side).normalize();
    const c = new THREE.Vector3(x, y, side * (z - r * 0.0)).addScaledVector(out, -r * embed);
    parts.eyes.push(buildEyeGeo(c, r, out));
  }
  parts.skin.eye = [x, y, r];
}

export function addPectoralPair(parts: Parts, profile: BodyProfile, x: number, y: number, size: number, opts: { shape?: 'round' | 'pointed' | 'sickle' | 'wing'; width?: number; out?: number; down?: number; kind?: number } = {}) {
  for (const side of [1, -1]) {
    const z = profile.zAt(x, y) * 0.92;
    const root = new THREE.Vector3(x, y, side * z);
    parts.fins.push(
      buildPairedFin({
        root,
        dir: new THREE.Vector3(-1, -(opts.down ?? 0.28), side * (opts.out ?? 0.5)),
        across: new THREE.Vector3(0.12, 1, -side * 0.18),
        len: size,
        width: size * (opts.width ?? 0.62),
        shape: opts.shape ?? 'round',
        kind: opts.kind ?? 3,
        rays: 10,
        seed: side > 0 ? 0 : 0.5,
      }),
    );
  }
}

export function addPelvicPair(parts: Parts, profile: BodyProfile, x: number, size: number, opts: { shape?: 'round' | 'pointed' | 'sickle' | 'wing' } = {}) {
  for (const side of [1, -1]) {
    const y = profile.botAt(x) + profile.hhAt(x) * 0.28;
    const z = Math.max(0.006, profile.zAt(x, y) * 0.85);
    parts.fins.push(
      buildPairedFin({
        root: new THREE.Vector3(x, y, side * z),
        dir: new THREE.Vector3(-0.62, -0.78, side * 0.28),
        across: new THREE.Vector3(1, 0, -side * 0.35),
        len: size,
        width: size * 0.5,
        shape: opts.shape ?? 'pointed',
        kind: 3,
        rays: 7,
        sway: 0.006,
        seed: side > 0 ? 0.2 : 0.7,
      }),
    );
  }
}

/** Усики: n пар/штук, свисающих с подбородка. */
export function addBarbels(parts: Parts, profile: BodyProfile, x: number, y: number, kind: number) {
  const n = kind === 1 ? 1 : kind === 2 ? 2 : 4;
  const len = kind === 1 ? 0.055 : kind === 2 ? 0.07 : 0.17;
  for (let i = 0; i < n; i++) {
    const side = n === 1 ? 0 : i % 2 === 0 ? 1 : -1;
    const k = Math.floor(i / 2);
    const z0 = side * (0.012 + k * 0.01);
    const p0 = new THREE.Vector3(x - k * 0.012, y, z0);
    const p1 = new THREE.Vector3(x - 0.01 - len * 0.35, y - len * 0.5, z0 * 1.5 + side * len * (kind === 3 ? 0.35 : 0.1));
    const p2 = new THREE.Vector3(x - 0.02 - len * (kind === 3 ? 1.1 : 0.7), y - len * 0.8, z0 * 2 + side * len * (kind === 3 ? 0.6 : 0.15));
    const curve = new THREE.QuadraticBezierCurve3(p0, p1, p2);
    parts.body.push(buildTube({ path: (t) => curve.getPoint(t), radius: (t) => (kind === 3 ? 0.0055 : 0.0038) * (1 - t * 0.7), segs: 8, sides: 5, bodyT: 0.08, sway: (t) => t * 0.9, ey: -0.2 }));
  }
  void profile;
}

/** Клыки вдоль линии рта (обе стороны). */
export function addTeeth(parts: Parts, x0: number, x1: number, y: number, z: number, size: number, count = 6, up = false) {
  for (const side of [1, -1]) {
    for (let i = 0; i < count; i++) {
      const x = x0 + ((x1 - x0) * (i + 0.5)) / count;
      const s = size * (0.7 + 0.5 * Math.sin((i / (count - 1 || 1)) * Math.PI));
      const zz = side * z;
      parts.solids.push(buildSpike(new THREE.Vector3(x, y, zz), new THREE.Vector3(x - size * 0.2, y + (up ? s : -s), zz), size * 0.28, [0.96, 0.95, 0.9], 0, 5));
    }
  }
}

export const clampN = clamp;

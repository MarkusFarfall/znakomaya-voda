import * as THREE from 'three';
import type { FishDef } from '../types';
import type { Morph } from '../morph';
import type { FishPalette } from './palette';
import { buildBodyFin, buildCaudal, buildDisc, buildEllipsoid, buildEyeGeo, buildFinGrid, buildPairedFin, buildRingBody, buildSpike, buildTube, buildGlowBall } from './geometry';
import { PI, clamp, genusOf, inGenus, seeded } from './math';
import { newParts, type Parts } from './parts';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function eyeAt(parts: Parts, c: THREE.Vector3, r: number, out: THREE.Vector3) {
  const o = out.clone().normalize();
  parts.eyes.push(buildEyeGeo(c.clone().addScaledVector(o, -r * 0.3), r, o));
}

/* ───────────── камбалы: вид сверху, бахрома плавников по краю ───────────── */

export function buildFlat(f: FishDef, M: Morph, pal: FishPalette): Parts {
  const parts = newParts(f, M, pal);
  const sole = inGenus(f, 'Solea', 'Microstomus');
  const turbot = inGenus(f, 'Scophthalmus');
  const halibut = inGenus(f, 'Hippoglossus', 'Reinhardtius', 'Paralichthys');
  const elong = sole ? 0.62 : turbot ? 1.08 : halibut ? 0.78 : 0.85;
  const halfW = clamp(0.28 * elong * M.depth, 0.1, 0.34);
  const xn = 0.42, xr = sole ? -0.4 : -0.38;
  const half = (a: number) => {
    const s = Math.pow(a, 0.82);
    return halfW * Math.pow(Math.max(0, 1 - Math.pow(2 * s - 1, 2)), 0.5) * (a > 0.88 ? 1 - (a - 0.88) * 1.8 : 1);
  };
  const body = buildDisc({
    planform: (a) => ({ x: xn + (xr - xn) * a, half: Math.max(0.002, half(a)) }),
    thick: (a, b) => 0.05 * Math.pow(Math.max(0, 1 - b * b), 0.55) * Math.pow(Math.max(0, Math.sin(PI * Math.min(1, a * 1.05))), 0.6),
    under: 0.3,
  });
  parts.body.push(body);
  const sk = parts.skin;
  sk.scale = 0;
  sk.gillX = 9;
  sk.dermal = !sole;
  sk.metal = 0.12;
  const xAt = (a: number) => xn + (xr - xn) * a;
  // бахрома спинного и анального плавников по краю тела
  for (const side of [1, -1] as const) {
    parts.fins.push(
      buildFinGrid({
        cols: 40, rows: 4, rays: 54, kind: 0, sway: 0.003,
        point: (u, r) => {
          const a = 0.1 + 0.84 * u;
          const h = (0.02 + 0.035 * Math.sin(PI * u) ** 0.7) * M.dorsalH;
          return V(xAt(a) - 0.01 * r, side * (half(a) * 0.99 + h * r), 0.003);
        },
      }),
    );
  }
  parts.fins.push(buildCaudal({ kind: 'round', xb: xr + 0.015, ped: 0.02, len: 0.1, span: 0.07, yc: 0 }));
  const ex = xn - 0.12;
  for (const s of [1, -1]) eyeAt(parts, V(ex - (s > 0 ? 0 : 0.01), s * 0.036, 0.04), 0.017 + 0.012 * M.eye, V(0.05, s * 0.2, 1));
  sk.eye = [ex, 0, 0.02];
  // грудной плавник у головы
  parts.fins.push(buildPairedFin({ root: V(xn - 0.2, half(0.25) * 0.9, 0.02), dir: V(-0.5, 0.55, 0.1), across: V(0.6, 0.5, 0), len: 0.1, width: 0.06, shape: 'round', kind: 0, rays: 9 }));
  parts.fins.push(buildPairedFin({ root: V(xn - 0.2, -half(0.25) * 0.9, 0.02), dir: V(-0.5, -0.55, 0.1), across: V(0.6, -0.5, 0), len: 0.1, width: 0.06, shape: 'round', kind: 0, rays: 9 }));
  parts.swim = { amp: 0, xNose: xn, len: xn - xr, waveK: 3, bend: [0.45, 0.89], flap: 0.3, span: halfW, sway: 0.006 };
  parts.view = { pitch: 0.3, yaw: -0.1 };
  parts.finStyle.alpha = 0.86;
  return parts;
}

/* ───────────── скаты, манты, пилильщики-ангелы: диск + хлыст ───────────── */

export function buildRay(f: FishDef, M: Morph, pal: FishPalette): Parts {
  const parts = newParts(f, M, pal);
  const g = genusOf(f);
  const manta = g === 'Mobula';
  const eagle = g === 'Aetobatus';
  const angel = g === 'Squatina';
  const W = (manta ? 0.95 : eagle ? 0.85 : angel ? 0.5 : 0.62) * clamp(M.depth, 0.75, 1.3);
  const halfW = W * 0.5;
  const xn = manta ? 0.36 : 0.4;
  const xr = manta ? -0.1 : -0.12;
  const half = (a: number) => {
    if (manta) return halfW * Math.pow(Math.sin(PI * Math.pow(a, 0.5)), 1.15);
    if (eagle) return halfW * Math.pow(Math.sin(PI * Math.pow(a, 0.62)), 1.0);
    if (angel) return halfW * Math.pow(Math.sin(PI * Math.pow(a, 0.58)), 0.85);
    return halfW * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * Math.pow(a, 0.85) - 1), 1.8)), 0.85);
  };
  const T = (angel ? 0.085 : manta ? 0.06 : 0.07) * M.depth;
  const body = buildDisc({
    planform: (a) => ({ x: xn + (xr - xn) * a - (manta ? 0.12 * Math.pow(Math.abs(Math.sin(PI * a * 0.9)), 2) * 0 : 0), half: Math.max(0.002, half(a)) }),
    thick: (a, b) => {
      const edge = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(b), 1.7)), 0.75);
      const env = Math.pow(Math.max(0, Math.sin(PI * Math.min(1, a * 1.04))), 0.55);
      const ridge = 0.055 * Math.exp(-Math.pow(b / (angel ? 0.28 : 0.16), 2)) * Math.pow(Math.max(0, Math.sin(PI * clamp((a - 0.05) / 0.8, 0, 1))), 1.2);
      return T * edge * env + ridge * (eagle ? 1.2 : 1);
    },
    under: 0.3,
    nA: 44,
    nB: 40,
  });
  parts.body.push(body);
  const sk = parts.skin;
  sk.scale = 0;
  sk.dermal = !manta && !eagle;
  sk.metal = 0.14;
  sk.gillX = 9;
  const tl = (eagle ? 0.95 : manta ? 0.35 : angel ? 0.34 : 0.5) * M.tailSize;
  const tRad = angel ? 0.032 : 0.011;
  parts.body.push(
    buildTube({
      path: (t) => V(xr + 0.03 - t * tl, Math.sin(t * 4) * 0.012 * t, 0.004),
      radius: (t) => tRad * (1 - t * 0.92) + 0.0012,
      segs: 20, sides: 8, bodyT: 0.9, sway: (t) => t * t * 0.9, ey: 0.45,
    }),
  );
  if (!eagle && !manta && !angel) parts.solids.push(buildSpike(V(xr - tl * 0.3, 0.0, 0.012), V(xr - tl * 0.3 - 0.07, 0.003, 0.012), 0.006, [0.85, 0.82, 0.74], 0, 4));
  if (angel) parts.fins.push(buildCaudal({ kind: 'hetero', xb: xr + 0.03 - tl, ped: 0.012, len: 0.1, span: 0.09, upper: 1.1, lower: 0.85, yc: 0, sway: 0.004 }));
  if (manta) {
    for (const s of [1, -1]) {
      parts.body.push(
        buildTube({ path: (t) => V(xn + 0.02 + t * 0.1, s * (0.065 - t * 0.035), 0.01), radius: (t) => 0.017 * (1 - t * 0.6), segs: 8, sides: 8, bodyT: 0.0, flat: 0.5, ey: 0.4 }),
      );
    }
  }
  if (eagle) parts.body.push(buildEllipsoid(V(xn + 0.04, 0, 0.012), V(0.075, 0.07, 0.03), 0.0));
  const ex = xn - (eagle ? 0.02 : 0.15);
  const ey = halfW * (manta ? 0.2 : 0.2) + (eagle ? 0.0 : 0.02);
  for (const s of [1, -1]) eyeAt(parts, V(ex, s * (eagle ? 0.07 : ey), T * (eagle ? 0.9 : 0.85) + 0.018), 0.014 + 0.01 * M.eye, V(0.1, s * 0.6, 1));
  sk.eye = [ex, ey, 0.02];
  parts.swim = { amp: 0, xNose: xn, len: xn - xr, waveK: 3, bend: [0.45, 0.89], flap: manta ? 0.75 : angel ? 0.28 : 0.55, span: halfW, sway: 0.01 };
  parts.view = { pitch: 0.34, yaw: -0.12 };
  return parts;
}

/* ───────────── кальмары ───────────── */

export function buildSquid(f: FishDef, M: Morph, pal: FishPalette): Parts {
  const parts = newParts(f, M, pal);
  const colossal = genusOf(f) === 'Mesonychoteuthis';
  const R = (colossal ? 0.14 : 0.115) * clamp(M.depth, 0.8, 1.25);
  const xn = 0.5, xt = colossal ? -0.12 : -0.07;
  const prof = (t: number) => Math.pow(t, 0.55) * (1 - (colossal ? 0.22 : 0.36) * Math.pow(t, 2.6));
  const { geo, profile } = buildRingBody({ xNose: xn, xTail: xt, top: (t) => R * prof(t), bot: (t) => -R * prof(t), hw: (t) => R * prof(t) * 0.95, exp: 2, stations: 56, sides: 26 });
  parts.body.push(geo);
  const headX = xt - 0.03;
  parts.body.push(buildEllipsoid(V(headX + 0.015, 0, 0), V(0.055, R * 0.62, R * 0.62), 0.9));
  const sk = parts.skin;
  sk.scale = 0;
  sk.metal = 0.3;
  if (sk.pattern === 0) { sk.pattern = 1; sk.pscale = 0.5; sk.density = 1.3; }
  // плавники-ромб на кончике мантии
  const Wm = (colossal ? 0.2 : 0.17) * clamp(M.depth, 0.8, 1.2);
  for (const s of [1, -1] as const) {
    parts.fins.push(
      buildFinGrid({
        cols: 20, rows: 7, rays: 14, kind: 0, sway: 0.006,
        point: (u, r) => {
          const x = 0.485 - u * 0.2;
          const yb = s * R * prof(1 - (0.485 - x) / 0.57) * 0.92;
          const w = Wm * Math.pow(Math.sin(PI * (0.07 + 0.93 * Math.pow(u, 0.9) * 0.92)), 0.9);
          return V(x - r * 0.03 * (1 + u), yb + s * w * r, 0.0);
        },
      }),
    );
  }
  // восемь рук и два ловчих щупальца
  const arms = 10;
  for (let i = 0; i < arms; i++) {
    const long = i < 2;
    const len = long ? (colossal ? 0.5 : 0.62) : colossal ? 0.34 : 0.4;
    const th = (i / arms) * PI * 2 + 0.3;
    const y0 = Math.cos(th) * R * 0.45, z0 = Math.sin(th) * R * 0.45;
    const rad = (long ? 0.0075 : 0.0135) * (colossal ? 1.2 : 1);
    parts.body.push(
      buildTube({
        path: (t) => V(headX - 0.02 - t * len, y0 * (1 - 0.4 * t) + Math.sin(t * 5 + i) * 0.02 * t, z0 * (1 - 0.35 * t) + Math.cos(t * 4 + i * 1.7) * 0.025 * t),
        radius: (t) => rad * (1 - t * 0.78) + (long ? 0.011 * Math.exp(-Math.pow((t - 0.9) / 0.07, 2)) : 0) + 0.0008,
        segs: 22, sides: 7, bodyT: 0.95, sway: (t) => 0.2 + t * 1.2, ey: 0.15 + 0.1 * Math.cos(th),
      }),
    );
  }
  const er = (colossal ? 0.052 : 0.042) * M.eye;
  for (const s of [1, -1]) eyeAt(parts, V(headX + 0.015, R * 0.08, s * R * 0.6), er, V(0.3, 0.05, s));
  sk.eye = [headX + 0.015, 0, er];
  parts.eyeStyle = { pupil: 0.55, vertical: 1, slit: true, irisR: 0.7 };
  parts.swim = { amp: 0.016, xNose: 0.5, len: 1.15, waveK: 2.0, bend: [0.4, 0.92], flap: 0, span: 0.2, sway: 0.03 };
  parts.view = { pitch: 0.28, yaw: -0.14 };
  void profile;
  return parts;
}

/* ───────────── осьминоги и «Дамбо» ───────────── */

export function buildOctopus(f: FishDef, M: Morph, pal: FishPalette, dumbo: boolean): Parts {
  const parts = newParts(f, M, pal);
  const R = 0.15 * clamp(M.depth, 0.8, 1.2);
  const xn = 0.44, xt = -0.02;
  const prof = (t: number) => Math.pow(Math.sin(PI * Math.pow(Math.min(t, 1), 0.62) * 0.5 + 0.0001), 0.9) * (1 - 0.3 * Math.pow(t, 3)) * 1.02;
  const { geo } = buildRingBody({ xNose: xn, xTail: xt, top: (t) => R * 1.1 * prof(t), bot: (t) => -R * 0.9 * prof(t), hw: (t) => R * 0.95 * prof(t), exp: 2, stations: 52, sides: 26 });
  parts.body.push(geo);
  const sk = parts.skin;
  sk.scale = 0;
  sk.metal = 0.2;
  if (sk.pattern === 0) { sk.pattern = 1; sk.pscale = 0.9; sk.density = 1.1; }
  const arms = 8;
  const len = dumbo ? 0.3 : 0.42;
  for (let i = 0; i < arms; i++) {
    const th = (i / arms) * PI * 2 + 0.2;
    const y0 = Math.cos(th) * R * 0.55 - R * 0.1, z0 = Math.sin(th) * R * 0.65;
    parts.body.push(
      buildTube({
        path: (t) => V(xt + 0.01 - t * len, y0 * (1 - 0.3 * t) + Math.sin(t * 6 + i * 0.9) * 0.03 * t - 0.03 * t * t, z0 * (1 - 0.2 * t) + Math.cos(t * 5 + i) * 0.03 * t),
        radius: (t) => (dumbo ? 0.02 : 0.03) * Math.pow(1 - t, 0.9) + 0.002,
        segs: 22, sides: 8, bodyT: 0.95, sway: (t) => 0.25 + t * 1.1, ey: 0.1 + 0.2 * Math.cos(th),
      }),
    );
  }
  const er = 0.034 * M.eye;
  for (const s of [1, -1]) eyeAt(parts, V(0.12, R * 0.35, s * R * 0.78), er, V(0.2, 0.25, s));
  sk.eye = [0.12, R * 0.35, er];
  parts.eyeStyle = { pupil: 0.5, vertical: 0.4, slit: true, irisR: 0.72 };
  if (dumbo) {
    for (const s of [1, -1]) {
      parts.fins.push(buildPairedFin({ root: V(0.26, R * 0.45, s * R * 0.75), dir: V(-0.15, 0.7, s * 0.8), across: V(1, 0, 0), len: 0.17, width: 0.15, shape: 'round', kind: 4, sway: 0.03, rays: 6 }));
    }
    parts.finStyle.alpha = 0.9;
  }
  parts.swim = { amp: 0.014, xNose: xn, len: 1.0, waveK: 2.2, bend: [0.4, 0.92], flap: 0, span: 0.2, sway: 0.03 };
  parts.view = { pitch: 0.26, yaw: -0.16 };
  return parts;
}

/* ───────────── морской конёк ───────────── */

export function buildSeahorse(f: FishDef, M: Morph, pal: FishPalette): Parts {
  const parts = newParts(f, M, pal);
  const pts = [V(0.2, 0.37, 0), V(0.13, 0.31, 0), V(0.06, 0.2, 0), V(0.0, 0.05, 0), V(-0.01, -0.1, 0), V(0.03, -0.25, 0), V(0.11, -0.37, 0), V(0.17, -0.31, 0), V(0.13, -0.23, 0), V(0.08, -0.27, 0)];
  const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.5);
  const rp = (t: number) => {
    if (t < 0.1) return 0.044 + t * 0.1;
    if (t < 0.2) return 0.05 - (t - 0.1) * 0.18;
    if (t < 0.55) return 0.032 + 0.055 * Math.sin(((t - 0.2) / 0.35) * PI) ** 0.8;
    return 0.03 * Math.pow(1 - (t - 0.55) / 0.45, 0.8) + 0.004;
  };
  parts.body.push(
    buildTube({
      path: (t) => curve.getPoint(t),
      radius: (t) => rp(t) * (1 + (t > 0.18 ? 0.07 * Math.sin(t * 70) : 0)) * (t > 0.2 && t < 0.55 ? M.depth : 1),
      segs: 70, sides: 14, bodyT: (t) => 0.1 + t * 0.5, sway: (t) => (t > 0.6 ? (t - 0.6) * 1.2 : 0), flat: 0.85,
    }),
  );
  const sn = 0.1 + M.snoutLen * 0.9;
  parts.body.push(buildTube({ path: (t) => V(0.235 + sn * t, 0.373 - 0.012 * t, 0), radius: (t) => 0.019 - 0.004 * t, segs: 8, sides: 10, bodyT: 0.0 }));
  for (let i = 0; i < 3; i++) parts.solids.push(buildSpike(V(0.19 - i * 0.02, 0.405, 0), V(0.175 - i * 0.025, 0.45 - i * 0.01, 0), 0.007, [pal.fin[0], pal.fin[1], pal.fin[2]], 0, 5));
  for (const s of [1, -1]) eyeAt(parts, V(0.215, 0.385, s * 0.034), 0.014 + 0.006 * M.eye, V(0.3, 0.1, s));
  parts.skin.eye = [0.215, 0.385, 0.014];
  parts.skin.scale = 0;
  parts.skin.dermal = true;
  // спинной плавник на спине, грудной у шеи
  parts.fins.push(
    buildFinGrid({
      cols: 14, rows: 5, rays: 16, kind: 0, sway: 0.012,
      point: (u, r) => {
        const p = curve.getPoint(0.27 + u * 0.15);
        return p.clone().add(V(-(0.012 + 0.055 * r * Math.sin(PI * (0.15 + 0.7 * u))), 0, 0));
      },
    }),
  );
  for (const s of [1, -1]) parts.fins.push(buildPairedFin({ root: V(0.115, 0.28, s * 0.035), dir: V(-0.6, 0.5, s * 0.5), across: V(0.5, 0.6, 0), len: 0.06, width: 0.04, shape: 'round', rays: 8, sway: 0.01 }));
  parts.swim = { amp: 0.008, xNose: 0.3, len: 0.7, waveK: 2.0, bend: [0.5, 0.86], flap: 0, span: 0.2, sway: 0.03 };
  parts.view = { pitch: 0.14, yaw: -0.38 };
  parts.frame = { x0: -0.14, x1: 0.34 + sn * 0.5, y0: -0.43, y1: 0.47 };
  return parts;
}

/* ───────────── луна-рыба ───────────── */

export function buildMola(f: FishDef, M: Morph, pal: FishPalette): Parts {
  const parts = newParts(f, M, pal);
  const H = 0.3 * clamp(M.depth, 0.8, 1.2);
  const xn = 0.43, xt = -0.34;
  const env = (t: number) => Math.pow(Math.max(0, Math.sin(PI * Math.pow(t, 0.82))), 0.62);
  const { geo, profile } = buildRingBody({ xNose: xn, xTail: xt, top: (t) => H * env(t), bot: (t) => -H * env(t), hw: (t) => H * env(t) * 0.3, exp: 2.2, stations: 60, sides: 26 });
  parts.body.push(geo);
  const sk = parts.skin;
  sk.scale = 0;
  sk.dermal = true;
  sk.metal = 0.2;
  sk.gillX = 0.2;
  sk.gillBow = 0.02;
  parts.finStyle.rayStrength = 0.3;
  const fin = (side: 1 | -1) =>
    parts.fins.push(buildBodyFin({ profile, x0: 0.0, x1: -0.3, side, h: (u) => 0.3 * Math.pow(Math.sin(PI * (0.08 + 0.72 * Math.pow(u, 0.8))), 0.8) * M.dorsalH, rake: 1.0, rays: 30, kind: 4, sway: 0.006, sink: 0.3 }));
  fin(1);
  fin(-1);
  // «клавус» — волнистый задний край
  parts.fins.push(
    buildFinGrid({
      cols: 40, rows: 4, rays: 40, kind: 4, sway: 0.004,
      point: (u, r) => V(xt + 0.02 - r * (0.05 + 0.014 * Math.sin(u * 50)) - Math.sin(PI * u) * 0.04 * r, (u - 0.5) * 2 * H * 0.7, 0),
    }),
  );
  const ex = 0.3, ey = 0.06;
  for (const s of [1, -1]) eyeAt(parts, V(ex, ey, s * profile.zAt(ex, ey) * 0.9), 0.016 + 0.01 * M.eye, V(0.25, 0.05, s));
  sk.eye = [ex, ey, 0.02];
  sk.mouth = [xn - 0.002, xn - 0.04, -0.02, -0.03];
  for (const s of [1, -1]) parts.fins.push(buildPairedFin({ root: V(0.2, -0.03, s * 0.03), dir: V(-0.4, -0.2, s * 0.8), across: V(0, 1, 0), len: 0.09, width: 0.08, shape: 'round', rays: 8 }));
  parts.swim = { amp: 0.016, xNose: xn, len: xn - xt, waveK: 2.4, bend: [0.5, 0.86], flap: 0, span: 0.3, sway: 0.01 };
  parts.view = { pitch: 0.2, yaw: -0.3 };
  return parts;
}

/* ───────────── иглобрюх ───────────── */

export function buildPuffer(f: FishDef, M: Morph, pal: FishPalette): Parts {
  const parts = newParts(f, M, pal);
  const rx = 0.34;
  const ry = rx * 0.92 * clamp(M.depth, 0.8, 1.2);
  const env = (t: number) => Math.sqrt(Math.max(0, 1 - Math.pow(2 * t - 1, 2)));
  const { geo, profile } = buildRingBody({ xNose: rx, xTail: -rx, top: (t) => ry * env(t), bot: (t) => -ry * env(t) * 0.96, hw: (t) => ry * env(t) * 0.92, exp: 2, stations: 48, sides: 28 });
  parts.body.push(geo);
  const sk = parts.skin;
  sk.scale = 0;
  sk.dermal = true;
  sk.metal = 0.18;
  sk.mouth = [rx - 0.005, rx - 0.05, -ry * 0.12, -ry * 0.2];
  sk.lips = true;
  const rnd = seeded(f.id + ':spines');
  const n = Math.round(34 * M.patDensity);
  const col: [number, number, number] = [clamp(pal.belly[0] * 0.95, 0, 1), clamp(pal.belly[1] * 0.95, 0, 1), clamp(pal.belly[2] * 0.95, 0, 1)];
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const rr = Math.sqrt(1 - y * y);
    const phi = i * 2.399963 + rnd() * 0.2;
    const d = V(rr * Math.cos(phi), y, rr * Math.sin(phi));
    if (d.x > 0.62 && Math.abs(d.y) < 0.45) continue;
    const p = V(d.x * rx * 0.97, d.y * ry * 0.97, d.z * ry * 0.92 * 0.97);
    const nn = V(d.x / rx, d.y / ry, d.z / (ry * 0.92)).normalize();
    parts.solids.push(buildSpike(p, p.clone().addScaledVector(nn, 0.04 + rnd() * 0.012).add(V(-0.012, 0, 0)), 0.0065, col, 0, 4));
  }
  const ex = rx * 0.62, ey = ry * 0.28;
  for (const s of [1, -1]) eyeAt(parts, V(ex, ey, s * profile.zAt(ex, ey) * 0.94), 0.03 * M.eye + 0.008, V(0.3, 0.1, s));
  sk.eye = [ex, ey, 0.032];
  parts.fins.push(buildCaudal({ kind: 'round', xb: -rx * 0.97, ped: 0.04, len: 0.1, span: ry * 0.62, yc: 0, sway: 0.01 }));
  parts.fins.push(buildBodyFin({ profile, x0: -0.2, x1: -0.3, side: 1, h: (u) => 0.1 * Math.sin(PI * (0.1 + 0.8 * u)), rake: 0.5, rays: 10, sink: 0.2 }));
  parts.fins.push(buildBodyFin({ profile, x0: -0.19, x1: -0.29, side: -1, h: (u) => 0.09 * Math.sin(PI * (0.1 + 0.8 * u)), rake: 0.5, rays: 9, sink: 0.2 }));
  for (const s of [1, -1]) parts.fins.push(buildPairedFin({ root: V(0.08, -ry * 0.08, s * profile.zAt(0.08, -ry * 0.08) * 0.9), dir: V(-0.7, -0.15, s * 0.7), across: V(0.2, 1, 0), len: 0.12, width: 0.11, shape: 'round', rays: 9, sway: 0.02 }));
  parts.swim = { amp: 0.022, xNose: rx, len: rx * 2, waveK: 3, bend: [0.45, 0.89], flap: 0, span: 0.3, sway: 0.01 };
  parts.view = { pitch: 0.26, yaw: -0.22 };
  return parts;
}

/* ───────────── кузовок ───────────── */

export function buildBoxfish(f: FishDef, M: Morph, pal: FishPalette): Parts {
  const parts = newParts(f, M, pal);
  const H = 0.17 * clamp(M.depth, 0.8, 1.3);
  const xn = 0.4, xt = -0.26;
  const env = (t: number) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * t - 1), 4.5)), 1 / 4.5);
  const { geo, profile } = buildRingBody({ xNose: xn, xTail: xt, top: (t) => H * env(t), bot: (t) => -H * env(t) * 0.92, hw: (t) => H * env(t) * 0.92, exp: 4.2, stations: 48, sides: 32 });
  parts.body.push(geo);
  const sk = parts.skin;
  sk.pattern = 5;
  sk.pscale = 1;
  sk.scale = 0;
  sk.metal = 0.2;
  sk.mouth = [xn - 0.003, xn - 0.03, -H * 0.18, -H * 0.2];
  sk.lips = true;
  parts.body.push(buildTube({ path: (t) => V(xt + 0.01 - t * 0.12, 0, 0), radius: (t) => 0.034 * (1 - t * 0.5), segs: 6, sides: 12, bodyT: 0.9 }));
  parts.fins.push(buildCaudal({ kind: 'round', xb: xt - 0.1, ped: 0.014, len: 0.12 * M.tailSize, span: 0.085, yc: 0 }));
  parts.fins.push(buildBodyFin({ profile, x0: -0.1, x1: -0.2, side: 1, h: (u) => 0.07 * Math.sin(PI * (0.1 + 0.8 * u)), rake: 0.3, rays: 8, sink: 0.4 }));
  parts.fins.push(buildBodyFin({ profile, x0: -0.1, x1: -0.2, side: -1, h: (u) => 0.065 * Math.sin(PI * (0.1 + 0.8 * u)), rake: 0.3, rays: 8, sink: 0.4 }));
  for (const s of [1, -1]) parts.fins.push(buildPairedFin({ root: V(0.2, -H * 0.1, s * profile.zAt(0.2, -H * 0.1) * 0.96), dir: V(-0.5, -0.1, s * 0.8), across: V(0, 1, 0), len: 0.07, width: 0.06, shape: 'round', rays: 8, sway: 0.016 }));
  const ex = 0.27, ey = H * 0.28;
  for (const s of [1, -1]) eyeAt(parts, V(ex, ey, s * profile.zAt(ex, ey) * 0.96), 0.022 * M.eye + 0.006, V(0.3, 0.1, s));
  sk.eye = [ex, ey, 0.024];
  parts.swim = { amp: 0.012, xNose: xn, len: 0.8, waveK: 3, bend: [0.5, 0.86], flap: 0, span: 0.2, sway: 0.01 };
  parts.view = { pitch: 0.3, yaw: -0.24 };
  return parts;
}

/* ───────────── капля (рыба-капля, ночная) ───────────── */

export function buildBlob(f: FishDef, M: Morph, pal: FishPalette): Parts {
  const parts = newParts(f, M, pal);
  const H = 0.25 * clamp(M.depth, 0.85, 1.2);
  const xn = 0.38, xt = -0.38;
  const env = (t: number) => (t < 0.5 ? Math.pow(Math.sin(PI * 0.5 * Math.pow(t / 0.5, 0.62)), 0.9) : Math.pow(Math.cos(((t - 0.5) / 0.5) * PI * 0.5), 1.1) * 0.93 + 0.07);
  const { geo, profile } = buildRingBody({ xNose: xn, xTail: xt, top: (t) => H * 1.0 * env(t), bot: (t) => -H * 0.82 * env(t), hw: (t) => H * 0.84 * env(t), exp: 2, stations: 56, sides: 28 });
  parts.body.push(geo);
  const sk = parts.skin;
  sk.scale = 0;
  sk.metal = 0.05;
  sk.gillX = 9;
  parts.body.push(buildEllipsoid(V(xn - 0.005, -H * 0.12, 0), V(0.085, 0.065, 0.07), 0.02));
  sk.mouth = [xn - 0.06, 0.18, -H * 0.26, -H * 0.5];
  sk.mouthTh = 0.007;
  const ex = 0.25, ey = H * 0.3;
  for (const s of [1, -1]) eyeAt(parts, V(ex, ey, s * profile.zAt(ex, ey) * 0.95), 0.018 * M.eye + 0.006, V(0.3, 0.1, s));
  sk.eye = [ex, ey, 0.02];
  parts.eyeStyle = { pupil: 0.5, vertical: 1, slit: false, irisR: 0.55 };
  parts.fins.push(buildCaudal({ kind: 'round', xb: xt + 0.02, ped: 0.015, len: 0.1, span: 0.07, yc: 0, sway: 0.01 }));
  for (const s of [1, -1]) parts.fins.push(buildPairedFin({ root: V(0.1, -H * 0.2, s * profile.zAt(0.1, -H * 0.2) * 0.9), dir: V(-0.6, -0.3, s * 0.7), across: V(0.2, 1, 0), len: 0.09, width: 0.07, shape: 'round', rays: 8, sway: 0.016 }));
  parts.swim = { amp: 0.022, xNose: xn, len: xn - xt, waveK: 2.6, bend: [0.5, 0.86], flap: 0, span: 0.2, sway: 0.01 };
  parts.view = { pitch: 0.28, yaw: -0.22 };
  parts.finStyle.alpha = 0.7;
  return parts;
}

/* ───────────── удильщики ───────────── */

export function buildAngler(f: FishDef, M: Morph, pal: FishPalette): Parts {
  const parts = newParts(f, M, pal);
  const g = genusOf(f);
  const lophius = g === 'Lophius';
  const deepA = inGenus(f, 'Melanocetus', 'Linophryne', 'Leviathan');
  const star = g === 'Uranoscopus';
  const Hf = clamp((deepA ? 0.56 : lophius ? 0.4 : star ? 0.3 : 0.42) * M.depth, 0.22, 0.64);
  const xn = 0.46, xt = -0.38;
  const tm = 0.3;
  const env = (t: number) => {
    if (t < tm) return Math.pow(1 - Math.pow(1 - t / tm, 2), 0.6);
    const s = clamp((t - tm) / (1 - tm), 0, 1);
    return 0.07 + 0.93 * Math.pow(Math.cos(s * PI * 0.5), 1.1);
  };
  const jaw = (t: number) => 0.18 * Hf * Math.pow(Math.max(0, 1 - t / 0.2), 1.5);
  const { geo, profile } = buildRingBody({
    xNose: xn, xTail: xt,
    top: (t) => 0.5 * Hf * 0.98 * env(t) * (t < 0.12 ? 0.8 : 1),
    bot: (t) => -0.5 * Hf * env(t) - jaw(t),
    hw: (t) => 0.5 * Hf * env(t) * (lophius ? 1.35 : 0.78),
    exp: 2.1, stations: 64, sides: 30,
  });
  parts.body.push(geo);
  const sk = parts.skin;
  sk.scale = 0;
  sk.dermal = true;
  sk.metal = 0.1;
  sk.gillX = 9;
  const my = -0.02 * Hf;
  sk.mouth = [xn - 0.002, 0.14, my - 0.01, -0.015 - Hf * 0.08];
  sk.mouthTh = 0.0055;
  const teethN = deepA ? 7 : 9;
  for (const side of [1, -1]) {
    for (let i = 0; i < teethN; i++) {
      const x = xn - 0.03 - ((xn - 0.17) * i) / teethN;
      const yy = my - 0.01 - (i / teethN) * Hf * 0.07;
      const z = profile.zAt(x, yy) * 0.8;
      const len = (deepA ? 0.07 : 0.045) * (0.6 + 0.4 * Math.sin((i / (teethN - 1)) * PI));
      parts.solids.push(buildSpike(V(x, yy + 0.002, side * z), V(x + 0.012, yy + len, side * z * 0.9), 0.0045, [0.96, 0.95, 0.88], 0, 4));
      parts.solids.push(buildSpike(V(x - 0.01, yy - 0.004, side * z), V(x - 0.002, yy - len * 0.9, side * z * 0.9), 0.0042, [0.96, 0.95, 0.88], 0, 4));
    }
  }
  // приманка
  const topY = profile.topAt(0.3);
  const lure = [V(0.3, topY - 0.005, 0), V(0.36, topY + (lophius ? 0.08 : 0.17), 0), V(0.5, topY + (lophius ? 0.09 : 0.2), 0), V(0.56, topY + (lophius ? 0.04 : 0.1), 0)];
  const curve = new THREE.CatmullRomCurve3(lure);
  parts.body.push(buildTube({ path: (t) => curve.getPoint(t), radius: () => 0.0042, segs: 16, sides: 6, bodyT: 0.0, sway: (t) => t * 0.4, ey: 0.5 }));
  const glowC = pal.glow ?? [0.98, 0.85, 0.35];
  parts.solids.push(buildGlowBall(lure[3], lophius ? 0.014 : 0.024, [glowC[0], glowC[1], glowC[2]], 1));
  if (!lophius) for (let i = 0; i < 4; i++) parts.solids.push(buildSpike(lure[3].clone().add(V(0.005, -0.012, 0)), lure[3].clone().add(V(0.02 * Math.cos(i * 1.9), -0.05 - 0.01 * i, 0.03 * Math.sin(i * 1.9))), 0.003, [glowC[0] * 0.8, glowC[1] * 0.8, glowC[2] * 0.8], 0.6, 4));
  const ex = 0.3, ey = profile.ycAt(0.3) + Hf * 0.12;
  for (const s of [1, -1]) eyeAt(parts, V(ex, ey, s * profile.zAt(ex, ey) * 0.95), 0.012 + Hf * 0.04 * M.eye, V(0.3, 0.2, s));
  sk.eye = [ex, ey, 0.02];
  parts.fins.push(buildCaudal({ kind: 'round', xb: xt + 0.02, ped: 0.012, len: 0.1, span: Hf * 0.3, yc: 0 }));
  parts.fins.push(buildBodyFin({ profile, x0: -0.1, x1: -0.3, side: 1, h: (u) => 0.1 * Math.sin(PI * (0.08 + 0.84 * u)), rake: 0.4, rays: 10 }));
  parts.fins.push(buildBodyFin({ profile, x0: -0.1, x1: -0.28, side: -1, h: (u) => 0.08 * Math.sin(PI * (0.08 + 0.84 * u)), rake: 0.4, rays: 9 }));
  for (const s of [1, -1]) parts.fins.push(buildPairedFin({ root: V(0.12, -Hf * 0.1, s * profile.zAt(0.12, -Hf * 0.1) * 0.95), dir: V(-0.5, -0.4, s * 0.7), across: V(0.3, 1, 0), len: 0.15, width: 0.1, shape: 'round', kind: 4, rays: 8, sway: 0.012 }));
  parts.swim = { amp: 0.02, xNose: xn, len: xn - xt, waveK: 2.8, bend: [0.5, 0.86], flap: 0, span: 0.2, sway: 0.01 };
  parts.view = { pitch: 0.26, yaw: -0.22 };
  return parts;
}

import * as THREE from 'three';
import type { FishDef } from '../types';
import type { Morph } from '../morph';
import type { FishPalette } from './palette';
import { buildBodyFin, buildCaudal, buildEllipsoid, buildPairedFin, buildRingBody, buildSpike, buildTube, type CaudalKind } from './geometry';
import { PI, clamp, genusOf, inGenus, lerp } from './math';
import { addBarbels, addEyePair, addPectoralPair, addPelvicPair, addTeeth, newParts, type Parts } from './parts';

/** Огибающая высоты тела: t от носа (0) к хвосту (1). */
function envelope(t: number, tm: number, c: number, p: number, ped: number, q: number): number {
  if (t <= 0) return 0;
  if (t < tm) {
    const s = t / tm;
    return Math.pow(1 - Math.pow(1 - s, p), 1 / c);
  }
  const s = clamp((t - tm) / (1 - tm), 0, 1);
  return ped + (1 - ped) * Math.pow(Math.cos((s * PI) / 2), q);
}
/** Форма плавника: подъём до пика pk, затем спад до endH. */
const peaked = (u: number, pk: number, endH: number) =>
  u < pk ? Math.pow(u / pk, 0.78) : endH + (1 - endH) * Math.pow(1 - (u - pk) / (1 - pk), 1.05);
const jag = (u: number, n: number) => 0.72 + 0.28 * Math.pow(Math.abs(Math.cos(PI * n * u)), 2.2);
const bump = (t: number, c: number, w: number) => Math.exp(-Math.pow((t - c) / w, 2));

const FINE_SCALE = ['Thunnus', 'Katsuwonus', 'Auxis', 'Scomber', 'Sarda', 'Gymnosarda', 'Euthynnus', 'Acanthocybium', 'Pomatomus'];
const BIG_SCALE = ['Rutilus', 'Leuciscus', 'Cyprinus', 'Abramis', 'Squalius', 'Scardinius', 'Carassius', 'Barbus', 'Aspius', 'Blicca', 'Idus', 'Labrus', 'Sparisoma', 'Scarus', 'Chlorurus', 'Mugil', 'Chelon', 'Epinephelus', 'Cheilinus', 'Pimelometopon'];
const NO_SCALE = ['Anguilla', 'Conger', 'Gymnothorax', 'Enchelycore', 'Anarhichas', 'Anarrhichthys', 'Silurus', 'Acipenser', 'Huso', 'Myxine', 'Lota', 'Lotella', 'Gobius', 'Neogobius', 'Regalecus', 'Eurypharynx', 'Saccopharynx', 'Chauliodus', 'Chaenocephalus', 'Cryodraco', 'Channichthys', 'Lycodes', 'Zoarces', 'Gaidropsarus', 'Gymnodraco', 'Bathydraco', 'Cyclopterus', 'Gasterosteus', 'Nemichthys', 'Lophius', 'Opsanus'];

export function buildBony(f: FishDef, M: Morph, pal: FishPalette): Parts {
  const parts = newParts(f, M, pal);
  const g = genusOf(f);
  const shape = f.shape;
  const eel = shape === 'eel';
  const long = shape === 'long';
  const deep = shape === 'deep';
  const sturgeon = inGenus(f, 'Acipenser', 'Huso');
  const moray = inGenus(f, 'Gymnothorax', 'Enchelycore');
  const wolf = inGenus(f, 'Anarhichas', 'Anarrhichthys');
  const cat = g === 'Silurus';
  const oar = g === 'Regalecus';
  const pike = inGenus(f, 'Esox', 'Atractosteus');
  const beakFish = M.jaw === 'beak' || inGenus(f, 'Belone', 'Hemiramphus', 'Nemichthys', 'Syngnathus', 'Oxycirrhites');
  const rat = M.ratTail;
  const lion = g === 'Pterois';
  const flyer = g === 'Exocoetus';
  const coel = g === 'Latimeria';
  const tuna = inGenus(f, 'Thunnus', 'Katsuwonus', 'Auxis', 'Euthynnus', 'Gymnosarda');

  let Hf = deep ? 0.4 * M.depth : eel ? (moray || wolf || cat ? 0.13 : oar ? 0.11 : 0.095) * M.depth : long ? 0.15 * M.depth : 0.285 * M.depth;
  if (rat) Hf = 0.19 * M.depth;
  if (sturgeon) Hf = 0.17 * M.depth;
  Hf = clamp(Hf, 0.06, 0.66);

  const bl = sturgeon ? M.snoutLen : beakFish ? clamp(M.snoutLen * 2 + 0.08, 0.1, 0.22) : 0;
  const xNose = 0.5 - bl;
  const xTail = rat ? -0.47 : eel ? -0.44 : -0.41;
  const sn = M.snout;
  const tm = eel ? 0.3 : clamp((deep ? 0.4 : 0.36) - M.hump * 0.6, 0.24, 0.5);
  const cNose = eel ? 1.7 : lerp(2.3, 1.2, sn);
  const ped = eel ? 0.11 : rat ? 0.05 : clamp(M.ped * (deep ? 1.9 : 2.9), 0.08, 0.36);
  const q = eel ? 0.62 : rat ? 2.3 : deep ? 1.05 : 1.4;
  const noseOff = M.jaw === 'up' ? 0.05 * Hf : M.jaw === 'down' ? -0.05 * Hf : 0;
  const bulge = wolf || cat ? 0.2 : pike ? 0.05 : 0;
  const Ht = 0.5 * Hf * 0.98;
  const Hb = 0.5 * Hf * clamp(M.belly, 0.85, 1.15) * 0.96;
  const wr = eel ? 0.92 : long ? 0.8 : deep ? 0.34 : 0.56;

  const env = (t: number) => envelope(t, tm, cNose, 2, ped, q) * (1 + bulge * bump(t, 0.13, 0.1));
  const yc0 = (t: number) => noseOff * Math.pow(Math.max(0, 1 - t / tm), 2);
  const top = (t: number) => yc0(t) + Ht * env(t) * (1 + (M.headBump ? 0.16 * bump(t, 0.13, 0.07) : 0));
  const bot = (t: number) => yc0(t) - Hb * env(t);
  const hw = (t: number) => ((top(t) - bot(t)) / 2) * wr * (1 + 0.22 * clamp((t - 0.72) / 0.28, 0, 1));
  const { geo, profile } = buildRingBody({ xNose, xTail, top, bot, hw, exp: eel ? 2 : deep ? 2.1 : 2.35, stations: 76, sides: 30 });
  parts.body.push(geo);
  parts.swim = { ...parts.swim, xNose, len: xNose - xTail, amp: eel ? 0.075 : long ? 0.05 : deep ? 0.022 : 0.036, waveK: eel ? 6 : 3.4, bend: [0.45, 0.89], span: 0.3 };

  // ── голова: глаз, жабры, рот ──
  const headLen = eel ? 0.1 : long ? 0.2 : 0.265 + sn * 0.03;
  const gillX = xNose - headLen - bl * 0.0;
  const eyeX = xNose - headLen * (eel ? 0.62 : 0.57) - (pike || beakFish ? 0.04 : 0);
  const eyeY = profile.ycAt(eyeX) + profile.hhAt(eyeX) * (pike || wolf ? 0.2 : 0.14);
  const eyeR = (0.062 * Hf * M.eye + 0.0105) * (eel ? 0.85 : 1);
  addEyePair(parts, profile, eyeX, eyeY, eyeR, { forward: 0.28 });
  const sk = parts.skin;
  sk.gillX = gillX;
  sk.gillBow = eel ? 0.014 : 0.03;
  const noseY = profile.ycAt(xNose + 0.0001);
  const mlen = (0.07 + 0.03 * (1 - sn) + (M.visibleTeeth || pike || moray ? 0.035 : 0) + (cat || wolf ? 0.02 : 0)) * (long ? 0.8 : 1);
  if (M.jaw === 'down') {
    const x0 = xNose - 0.035 - bl * 0.0;
    const y0 = profile.botAt(x0) + 0.012;
    sk.mouth = [x0, x0 - mlen * 0.9, y0, y0 + 0.004];
  } else if (M.jaw === 'up') {
    sk.mouth = [xNose - 0.004, xNose - mlen, noseY - Hf * 0.04, noseY + Hf * 0.1];
  } else {
    sk.mouth = [xNose - 0.004, xNose - mlen, noseY - Hf * 0.02, noseY - Hf * (moray || pike ? 0.07 : 0.15)];
  }
  sk.lips = M.lips;
  sk.mouthTh = 0.0034 + Hf * 0.004;
  sk.lateral = M.lateralScutes ? 2 : M.lateral ? 1 : 0;
  sk.lateralEy = 0.1;
  sk.eye = [eyeX, eyeY, eyeR];
  sk.salmonid = inGenus(f, 'Salmo', 'Salvelinus', 'Oncorhynchus', 'Thymallus') && pal.hasAccent;
  if (M.visibleTeeth || pike || moray) addTeeth(parts, sk.mouth[1] + 0.012, sk.mouth[0] - 0.004, sk.mouth[2] - 0.001, profile.zAt(xNose - 0.05, sk.mouth[2]) * 0.55, 0.011 + Hf * 0.02, moray || pike ? 7 : 5);
  if (M.barbels) addBarbels(parts, profile, xNose - (M.barbels === 3 ? 0.03 : 0.05), profile.botAt(xNose - 0.05) + 0.004, M.barbels);
  if (M.headCirri) {
    for (const s of [0.6, 1]) {
      for (const side of [1, -1]) {
        const p0 = new THREE.Vector3(eyeX + 0.01 * s, eyeY + eyeR * 0.9, side * profile.zAt(eyeX, eyeY) * 0.6);
        const p1 = p0.clone().add(new THREE.Vector3(-0.012, 0.045 * s, side * 0.012));
        parts.body.push(buildTube({ path: (t) => p0.clone().lerp(p1, t), radius: (t) => 0.0035 * (1 - t * 0.8), segs: 4, sides: 4, bodyT: 0.1, sway: (t) => t * 0.6 }));
      }
    }
  }
  if (bl > 0) {
    // клюв / вытянутое рыло: продолжение тела вперёд
    const r0 = Math.max(0.006, profile.hhAt(xNose + 0.002) * 0.7);
    const flat = sturgeon ? 0.5 : 1;
    parts.body.push(buildTube({ path: (t) => new THREE.Vector3(xNose + bl * t, noseY - r0 * 0.08 * t, 0), radius: (t) => (sturgeon ? r0 * (1 - t * 0.7) : r0 * 0.62 * (1 - t * 0.55)), segs: 14, sides: 12, bodyT: 0.0, flat }));
    if (beakFish) {
      // нижняя челюсть длиннее верхней у сарганов
      parts.body.push(buildTube({ path: (t) => new THREE.Vector3(xNose + bl * 1.0 * t, noseY - r0 * 0.75 - r0 * 0.1 * t, 0), radius: (t) => r0 * 0.38 * (1 - t * 0.7), segs: 12, sides: 8, bodyT: 0.0 }));
    }
    sk.mouth = [xNose + bl * 0.95, xNose - 0.01, noseY - r0 * 0.3, noseY - r0 * 0.3];
  }

  // ── кожа ──
  const noScale = eel || wolf || cat || sturgeon || inGenus(f, ...NO_SCALE);
  sk.scale = noScale ? 0 : inGenus(f, ...FINE_SCALE) ? 0.017 : inGenus(f, ...BIG_SCALE) ? 0.046 : 0.032 * (0.85 + 0.25 * M.patScale);
  if (moray) sk.pattern = sk.pattern || 1;

  // ── спинной плавник ──
  const H0 = clamp(Hf * 0.42 * M.dorsalH, 0.03, 0.34) * (lion ? 1.5 : 1);
  const bf = (x0: number, x1: number, side: 1 | -1, h: (u: number) => number, o: { kind?: number; rays?: number; rake?: number; sway?: number; seed?: number } = {}) =>
    parts.fins.push(buildBodyFin({ profile, x0, x1, side, h, kind: o.kind ?? 0, rays: o.rays ?? 16, rake: o.rake ?? 0.4, sway: o.sway ?? 0.006, seed: o.seed ?? 0 }));
  const nsp = Math.max(3, M.dorsalSpines);
  if (eel) {
    bf(0.28, xTail + 0.03, 1, (u) => 0.55 * Hf * M.dorsalH * (0.75 + 0.25 * Math.sin(u * 20)) * Math.min(1, u * 12 + 0.2) * (1 - 0.5 * Math.pow(u, 6)), { rays: 60, rake: 0.1, sway: 0.004 });
    bf(0.0, xTail + 0.03, -1, (u) => 0.5 * Hf * M.analH * Math.min(1, u * 10 + 0.15) * (1 - 0.5 * Math.pow(u, 6)), { rays: 50, rake: 0.1, sway: 0.004 });
  } else {
    switch (M.dorsal) {
      case 'double':
        bf(0.2, 0.02, 1, (u) => H0 * 1.05 * peaked(u, 0.15, 0.55) * jag(u, nsp), { kind: 1, rays: nsp * 2 });
        bf(-0.05, -0.25, 1, (u) => H0 * 0.78 * peaked(u, 0.3, 0.3), { rays: 14, seed: 0.3 });
        break;
      case 'triple':
        bf(0.21, 0.06, 1, (u) => H0 * 0.95 * peaked(u, 0.4, 0.35) * 1.0, { rays: 12 });
        bf(0.0, -0.14, 1, (u) => H0 * 0.9 * peaked(u, 0.35, 0.35), { rays: 12, seed: 0.2 });
        bf(-0.17, -0.3, 1, (u) => H0 * 0.7 * peaked(u, 0.4, 0.3), { rays: 10, seed: 0.5 });
        break;
      case 'long':
        bf(0.24, -0.36, 1, (u) => H0 * 0.62 * (0.8 + 0.2 * Math.sin(u * 14)) * Math.min(1, u * 8 + 0.15) * Math.min(1, (1 - u) * 6 + 0.2), { rays: 40, rake: 0.15 });
        break;
      case 'spiny':
        bf(0.27, -0.04, 1, (u) => H0 * 1.12 * peaked(u, 0.22, 0.6) * jag(u, nsp), { kind: 1, rays: nsp * 2 });
        bf(-0.08, -0.27, 1, (u) => H0 * 0.66 * peaked(u, 0.3, 0.3), { rays: 14, seed: 0.4 });
        break;
      case 'sail':
        bf(0.22, -0.22, 1, (u) => H0 * 1.75 * Math.pow(Math.sin(Math.min(1, u * 2.4) * PI * 0.5), 0.6) * (1 - 0.5 * Math.pow(u, 1.8)), { rays: 28, rake: 0.55 });
        break;
      case 'low':
        bf(0.14, -0.12, 1, (u) => H0 * 0.5 * peaked(u, 0.35, 0.4), { rays: 12 });
        break;
      case 'filament':
        bf(0.15, -0.1, 1, (u) => H0 * (0.8 * peaked(u, 0.2, 0.45) + (u < 0.1 ? (1 - u / 0.1) * 1.1 : 0)), { rays: 14, rake: 0.8 });
        break;
      default:
        bf(0.17, -0.1, 1, (u) => H0 * peaked(u, 0.2, 0.5), { rays: 15, rake: 0.5 });
    }
  }
  // ── анальный плавник ──
  if (!eel) {
    const A0 = clamp(Hf * 0.3 * M.analH, 0.025, 0.22);
    if (deep) bf(-0.04, -0.27, -1, (u) => A0 * peaked(u, 0.3, 0.4) * (u < 0.3 ? jag(u * 3, 3) : 1), { kind: 1, rays: 12 });
    else if (M.dorsal === 'long') bf(-0.02, -0.36, -1, (u) => A0 * 0.62 * Math.min(1, u * 8 + 0.15) * Math.min(1, (1 - u) * 6 + 0.2), { rays: 34, rake: 0.15 });
    else bf(-0.06, -0.28, -1, (u) => A0 * peaked(u, 0.25, 0.45), { rays: 13, rake: 0.45, seed: 0.1 });
  }
  if (M.finlets) {
    for (let i = 0; i < 7; i++) {
      const x = -0.14 - i * 0.028;
      bf(x + 0.012, x - 0.014, 1, () => 0.03 - i * 0.0015, { rays: 3, rake: 0.8, sway: 0.002 });
      bf(x + 0.004 - 0.05, x - 0.022 - 0.05, -1, () => 0.028 - i * 0.0015, { rays: 3, rake: 0.8, sway: 0.002 });
    }
  }
  if (M.adipose) bf(-0.29, -0.325, 1, (u) => 0.03 * Math.sin(u * PI), { kind: 4, rays: 2, rake: 0.5, sway: 0.002 });

  // ── парные плавники ──
  const pecX = gillX - 0.03;
  const pecY = profile.ycAt(pecX) - profile.hhAt(pecX) * (deep ? 0.15 : 0.2);
  if (M.pectoralWing || flyer) addPectoralPair(parts, profile, pecX, pecY + profile.hhAt(pecX) * 0.2, 0.3 * M.pectoral, { shape: 'wing', width: 0.78, out: 0.8, down: flyer ? -0.1 : 0.2 });
  else if (lion) addPectoralPair(parts, profile, pecX, pecY + profile.hhAt(pecX) * 0.15, 0.3, { shape: 'wing', width: 0.85, out: 0.75, down: 0.1, kind: 1 });
  else if (coel) addPectoralPair(parts, profile, pecX, pecY, 0.13, { shape: 'round', width: 0.55, kind: 4 });
  else addPectoralPair(parts, profile, pecX, pecY, clamp(0.12 * M.pectoral + Hf * 0.1, 0.05, 0.3) * (eel ? 0.5 : 1), { shape: tuna || M.finlets ? 'sickle' : 'round', width: tuna ? 0.34 : 0.55 });
  if (!eel) addPelvicPair(parts, profile, pecX - (deep ? 0.04 : 0.08), clamp(0.07 + Hf * 0.15, 0.05, 0.16), { shape: deep ? 'pointed' : 'round' });
  if (M.pelvicDisc) {
    const x = pecX - 0.03;
    const y = profile.botAt(x) + 0.006;
    parts.body.push(buildEllipsoid(new THREE.Vector3(x, y, 0), new THREE.Vector3(0.034, 0.008, 0.026), 0.3));
  }

  // ── хвост ──
  const tailKind: CaudalKind = coel ? 'round' : eel ? 'pointed' : (M.tail as CaudalKind);
  const tspan = clamp(Hf * (deep ? 0.46 : 0.58), 0.045, 0.3) * M.tailSize * (tuna ? 1.2 : 1) * (eel ? 0.55 : 1);
  const tlen = (eel ? 0.07 : rat ? 0.04 : 0.19) * M.tailSize * (tuna ? 1.05 : 1);
  parts.fins.push(buildCaudal({ kind: tuna && tailKind === 'fork' ? 'tuna' : tailKind, xb: xTail + 0.012, ped: Math.max(0.006, profile.hhAt(xTail) * 0.95), len: tlen, span: tspan, yc: profile.ycAt(xTail) }));

  // ── щитки осетровых и колюшки ──
  if (M.scutes) {
    const rows: [number, number][] = sturgeon ? [[1, 0], [0.35, 0.65], [-1, 0]] : [[0.1, 1]];
    for (const [ey, zk] of rows) {
      const n = sturgeon ? 11 : 7;
      for (let i = 0; i < n; i++) {
        const x = xNose - 0.14 - (i * (sturgeon ? 0.5 : 0.36)) / n;
        const hh = profile.hhAt(x);
        const yc = profile.ycAt(x);
        for (const side of zk ? [1, -1] : [1]) {
          const y = yc + hh * ey * 0.98;
          const z = zk ? side * profile.zAt(x, y) * 0.98 : 0;
          const out = zk ? new THREE.Vector3(0, 0.3, side).normalize() : new THREE.Vector3(0, 1, 0);
          parts.solids.push(buildSpike(new THREE.Vector3(x, y, z), new THREE.Vector3(x - 0.018, y, z).addScaledVector(out, sturgeon ? 0.018 : 0.012), 0.008, [0.86, 0.82, 0.7], 0, 5));
        }
      }
    }
  }
  if (g === 'Gasterosteus') {
    for (const dx of [0.17, 0.1]) parts.solids.push(buildSpike(new THREE.Vector3(dx, profile.topAt(dx) - 0.004, 0), new THREE.Vector3(dx - 0.03, profile.topAt(dx) + 0.05, 0), 0.007, [0.7, 0.75, 0.7], 0, 4));
  }

  // ── метки видов ──
  if (M.lateralOcellus) sk.spots.push([0.015, profile.ycAt(0.015) + profile.hhAt(0.015) * 0.06, 0.052, 1]);
  else if (M.shoulderSpot) sk.spots.push([gillX - 0.03, profile.ycAt(gillX) + profile.hhAt(gillX) * 0.25, 0.026, 2]);
  if (M.opercularSpot) sk.spots.push([gillX + 0.03, profile.ycAt(gillX) + profile.hhAt(gillX) * 0.1, 0.022, 3]);
  if (M.caudalOcellus) sk.spots.push([xTail + 0.1, profile.ycAt(xTail + 0.1), 0.03, 4]);
  if (M.caudalBand) sk.band = [-0.405, -0.315, 0.85];
  return parts;
}

/* ───────────────────────────── акулы ───────────────────────────── */

export function buildShark(f: FishDef, M: Morph, pal: FishPalette): Parts {
  const parts = newParts(f, M, pal);
  const g = genusOf(f);
  const whale = g === 'Rhincodon';
  const saw = g === 'Pristis';
  const goblin = g === 'Mitsukurina';
  const basking = g === 'Cetorhinus';
  const Hf = clamp(0.245 * M.depth, 0.12, 0.34) * (whale ? 1.05 : 1);
  const bl = saw ? 0.22 : goblin ? 0.11 : 0;
  const xNose = 0.5 - bl - (M.hammer ? 0.04 : 0);
  const xTail = -0.42;
  const sn = M.snout;
  const tm = whale ? 0.3 : 0.3;
  const cN = whale ? 2.6 : lerp(1.9, 1.15, sn);
  const ped = 0.1;
  const Ht = 0.5 * Hf * 1.0;
  const Hb = 0.5 * Hf * 0.92;
  const env = (t: number) => envelope(t, tm, cN, 2, ped, 1.45);
  const top = (t: number) => Ht * env(t);
  const bot = (t: number) => -Hb * env(t);
  const hw = (t: number) => ((top(t) - bot(t)) / 2) * (whale ? 1.5 * (t < 0.2 ? 1.2 : 1) : 0.88);
  const { geo, profile } = buildRingBody({ xNose, xTail, top, bot, hw, exp: 2.1, stations: 76, sides: 30 });
  parts.body.push(geo);
  parts.swim = { ...parts.swim, xNose, len: xNose - xTail, amp: 0.04, waveK: 3.4 };
  const sk = parts.skin;
  sk.scale = 0;
  sk.dermal = true;
  sk.gillX = 0;
  sk.gillBow = 0;
  sk.lateral = 0;
  sk.metal = 0.18;
  sk.gills = [xNose - 0.215, 0.0145, clamp(M.gills, 5, 7)];

  const eyeX = xNose - 0.095;
  const eyeY = profile.ycAt(eyeX) + profile.hhAt(eyeX) * 0.12;
  const eyeR = 0.012 + Hf * 0.03 * M.eye;
  if (M.hammer) {
    const span = 0.22 * clamp(M.depth, 0.8, 1.2);
    parts.body.push(buildEllipsoid(new THREE.Vector3(xNose + 0.015, profile.ycAt(xNose + 0.02) + 0.003, 0), new THREE.Vector3(0.04, 0.024, span), 0.02));
    for (const side of [1, -1]) {
      const out = new THREE.Vector3(0.3, 0.05, side).normalize();
      void out;
    }
    addEyePair(parts, profile, xNose + 0.02, profile.ycAt(xNose) + 0.002, eyeR * 1.1, { zAbs: span * 0.97, forward: 0.4 });
    sk.eye = [xNose + 0.02, profile.ycAt(xNose), eyeR];
  } else {
    addEyePair(parts, profile, eyeX, eyeY, eyeR, { forward: 0.35 });
  }
  const my = profile.botAt(xNose - 0.1) + 0.02;
  sk.mouth = [xNose - 0.06, xNose - 0.16, my, my + 0.012];
  sk.mouthTh = 0.004;
  if (bl > 0) {
    const r0 = Math.max(0.01, profile.hhAt(xNose + 0.002) * 0.75);
    parts.body.push(buildTube({ path: (t) => new THREE.Vector3(xNose + bl * t, -r0 * 0.1 * t, 0), radius: (t) => r0 * (1 - t * (saw ? 0.55 : 0.8)), segs: 14, sides: 12, bodyT: 0, flat: saw ? 0.22 : 0.4 }));
    if (saw) {
      for (let i = 0; i < 12; i++) {
        const x = xNose + bl * (0.15 + i * 0.07);
        for (const side of [1, -1]) parts.solids.push(buildSpike(new THREE.Vector3(x, -0.002, side * r0 * (1 - (i / 12) * 0.4) * 0.5), new THREE.Vector3(x - 0.006, -0.002, side * (0.045 - i * 0.002)), 0.004, [0.92, 0.9, 0.82], 0, 4));
      }
    }
  }
  if (!whale && !basking && M.visibleTeeth) addTeeth(parts, sk.mouth[1], sk.mouth[0], sk.mouth[2] - 0.002, 0.03, 0.012, 6);

  const D = Hf * 0.95 * M.dorsalH;
  const bf = (x0: number, x1: number, side: 1 | -1, h: (u: number) => number, rake = 0.9, rays = 8) =>
    parts.fins.push(buildBodyFin({ profile, x0, x1, side, h, rake, rays, kind: 4, sway: 0.003, sink: 0.3 }));
  if (M.dorsal === 'double' || M.dorsal === 'spiny' || true) {
    bf(0.12, -0.04, 1, (u) => D * Math.pow(1 - u, 0.55) * (1 - 0.2 * u) * (u < 0.05 ? 0.4 + u * 12 : 1), 1.0);
    bf(-0.2, -0.27, 1, (u) => D * 0.3 * Math.pow(1 - u, 0.7), 0.7);
    bf(-0.19, -0.26, -1, (u) => D * 0.28 * Math.pow(1 - u, 0.7), 0.7);
  }
  addPectoralPair(parts, profile, xNose - 0.28, profile.ycAt(xNose - 0.28) - profile.hhAt(xNose - 0.28) * 0.35, 0.17 * M.pectoral, { shape: 'pointed', width: 0.5, out: 0.7, down: 0.3, kind: 4 });
  addPelvicPair(parts, profile, -0.06, 0.09, { shape: 'pointed' });
  const thr = M.thresher ? 2.5 : 1;
  parts.fins.push(buildCaudal({ kind: 'hetero', xb: xTail + 0.015, ped: Math.max(0.01, profile.hhAt(xTail) * 0.9), len: 0.16, span: Hf * 0.8, upper: 1.2 * thr, lower: 0.62, yc: profile.ycAt(xTail), sway: 0.004 }));
  parts.finStyle.alpha = 0.97;
  parts.finStyle.rayStrength = 0.1;
  parts.finStyle.edge = 0.12;
  if (sk.glow) sk.glow = 0.6;
  if (M.hammer) parts.view = { pitch: 0.42, yaw: -0.6 };
  return parts;
}

/* ───────────────────────────── марлины и меч-рыба ───────────────────────────── */

export function buildBillfish(f: FishDef, M: Morph, pal: FishPalette): Parts {
  const parts = newParts(f, M, pal);
  const g = genusOf(f);
  const sword = g === 'Xiphias';
  const sail = g === 'Istiophorus';
  const bl = clamp(M.snoutLen || 0.26, 0.12, 0.36) * (sword ? 1.05 : 1);
  const xNose = 0.5 - bl;
  const xTail = -0.4;
  const Hf = clamp(0.21 * M.depth, 0.12, 0.3);
  const tm = 0.4;
  const env = (t: number) => envelope(t, tm, 1.3, 2, 0.06, 1.35);
  const top = (t: number) => 0.5 * Hf * 1.02 * env(t);
  const bot = (t: number) => -0.5 * Hf * 0.95 * env(t);
  const hw = (t: number) => ((top(t) - bot(t)) / 2) * 0.55;
  const { geo, profile } = buildRingBody({ xNose, xTail, top, bot, hw, exp: 2.3, stations: 72, sides: 28 });
  parts.body.push(geo);
  parts.swim = { ...parts.swim, xNose, len: xNose - xTail, amp: 0.034, waveK: 3.2 };
  const sk = parts.skin;
  sk.scale = 0.02;
  sk.silver = 1;
  sk.gillX = xNose - 0.17;
  sk.gillBow = 0.026;
  sk.lateral = 1;
  const r0 = Math.max(0.01, profile.hhAt(xNose + 0.002) * 0.55);
  parts.body.push(buildTube({ path: (t) => new THREE.Vector3(xNose + bl * t, 0, 0), radius: (t) => r0 * (sword ? 1.1 : 0.75) * (1 - t * 0.93), segs: 16, sides: 12, bodyT: 0, flat: sword ? 0.28 : 1 }));
  const eyeX = xNose - 0.05;
  const eyeY = profile.ycAt(eyeX) + profile.hhAt(eyeX) * 0.06;
  addEyePair(parts, profile, eyeX, eyeY, 0.012 + Hf * 0.07 * M.eye, { forward: 0.3 });
  sk.mouth = [xNose + 0.002, xNose - 0.07, -r0 * 0.5, -r0 * 1.1];
  const H0 = Hf * (sail ? 1.75 : sword ? 0.5 : 0.62) * M.dorsalH;
  parts.fins.push(buildBodyFin({ profile, x0: xNose - 0.12, x1: sail ? -0.3 : -0.14, side: 1, h: (u) => H0 * Math.pow(Math.sin(Math.min(1, u * 2.4) * PI * 0.5), 0.6) * (1 - 0.6 * Math.pow(u, sail ? 1.4 : 2.4)), rake: 0.6, rays: sail ? 34 : 20, sway: 0.004 }));
  parts.fins.push(buildBodyFin({ profile, x0: -0.22, x1: -0.3, side: 1, h: (u) => 0.05 * (1 - u * 0.4), rake: 0.9, rays: 5 }));
  parts.fins.push(buildBodyFin({ profile, x0: -0.2, x1: -0.3, side: -1, h: (u) => 0.045 * (1 - u * 0.4), rake: 0.9, rays: 5 }));
  parts.fins.push(buildBodyFin({ profile, x0: -0.04, x1: -0.14, side: -1, h: (u) => 0.07 * Math.pow(1 - u, 0.6), rake: 0.9, rays: 6 }));
  addPectoralPair(parts, profile, xNose - 0.2, profile.ycAt(xNose - 0.2) - profile.hhAt(xNose - 0.2) * 0.55, 0.2 * M.pectoral, { shape: 'sickle', width: 0.15, out: 0.5, down: 0.55 });
  for (const side of [1, -1]) {
    const x = xNose - 0.22;
    parts.fins.push(buildPairedFin({ root: new THREE.Vector3(x, profile.botAt(x) + 0.01, side * 0.012), dir: new THREE.Vector3(-0.5, -0.8, side * 0.12), across: new THREE.Vector3(1, 0, 0), len: sail ? 0.22 : 0.14, width: 0.016, shape: 'pointed', rays: 3, kind: 0 }));
  }
  parts.fins.push(buildCaudal({ kind: 'lunate', xb: xTail + 0.012, ped: 0.012, len: 0.14 * M.tailSize, span: Hf * 0.95 * M.tailSize, yc: 0 }));
  parts.finStyle.alpha = 0.7;
  if (g === 'Makaira' || g === 'Kajikia' || g === 'Tetrapturus') sk.pattern = sk.pattern || 3;
  return parts;
}

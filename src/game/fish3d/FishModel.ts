import * as THREE from 'three';
import type { FishDef, Variant } from '../types';
import { getMorph } from '../morph';
import { makePalette, type FishPalette } from './palette';
import { genusOf } from './math';
import { createShared, makeBodyMaterial, makeEyeMaterial, makeFinMaterial, makeSolidMaterial } from './materials';
import { mergeGeos, boundsOf } from './geometry';
import { buildBillfish, buildBony, buildShark } from './anatomy';
import { buildAngler, buildBlob, buildBoxfish, buildFlat, buildMola, buildOctopus, buildPuffer, buildRay, buildSeahorse, buildSquid } from './special';
import type { Parts } from './parts';

export interface FishRenderState {
  /** фаза плавания (как `wag` в старом API) */
  wag: number;
  still?: boolean;
  /** затемнение глубиной 0..1 */
  deep?: number;
  /** режим силуэта: плоский цвет */
  sil?: { rgb: [number, number, number]; a: number } | null;
  /** 0..1 — доля мелких деталей (чешуя, лучи), зависит от размера в пикселях */
  detail?: number;
}

export interface FishModel {
  fish: FishDef;
  variant: Variant | null;
  /** корень сцены: уже повёрнут в 2.5D-ракурс */
  root: THREE.Group;
  pivot: THREE.Group;
  /** габариты в долях L в покое (до наклона), с запасом на взмах */
  bounds: { x0: number; x1: number; y0: number; y1: number };
  view: { pitch: number; yaw: number };
  /** штатный ракурс вида: от него отсчитываются смещения поворота */
  readonly baseView: { readonly pitch: number; readonly yaw: number };
  update: (s: FishRenderState) => void;
  setView: (pitch: number, yaw: number) => void;
  dispose: () => void;
}

export function buildParts(f: FishDef, pal: FishPalette): Parts {
  const M = getMorph(f);
  const g = genusOf(f);
  if (g === 'Hippocampus') return buildSeahorse(f, M, pal);
  if (g === 'Mola') return buildMola(f, M, pal);
  if (g === 'Enteroctopus' || g === 'Grimpoteuthis') return buildOctopus(f, M, pal, g === 'Grimpoteuthis');
  if (g === 'Ostracion') return buildBoxfish(f, M, pal);
  if (g === 'Squatina') return buildRay(f, M, pal);
  switch (f.shape) {
    case 'flat': return buildFlat(f, M, pal);
    case 'shark': return buildShark(f, M, pal);
    case 'billfish': return buildBillfish(f, M, pal);
    case 'ray': return buildRay(f, M, pal);
    case 'angler': return buildAngler(f, M, pal);
    case 'squid': return buildSquid(f, M, pal);
    case 'puffer': return buildPuffer(f, M, pal);
    case 'blob': return buildBlob(f, M, pal);
    default: return buildBony(f, M, pal);
  }
}

export function createFishModel(f: FishDef, variant: Variant | null = null): FishModel {
  const pal = makePalette(f, variant);
  const parts = buildParts(f, pal);
  const shared = createShared();
  const root = new THREE.Group();
  const pivot = new THREE.Group();
  root.add(pivot);
  const disposables: { dispose: () => void }[] = [];

  const add = (list: THREE.BufferGeometry[], mat: THREE.Material, order: number) => {
    const geo = mergeGeos(list);
    if (!geo) return;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    pivot.add(mesh);
    disposables.push(geo, mat);
  };
  add(parts.body, makeBodyMaterial(shared, pal, parts), 0);
  add(parts.eyes, makeEyeMaterial(shared, pal, parts.eyeStyle), 1);
  add(parts.solids, makeSolidMaterial(shared), 2);
  add(parts.fins, makeFinMaterial(shared, parts.finStyle), 3);

  // габариты
  const box = boundsOf([...parts.body, ...parts.fins, ...parts.eyes, ...parts.solids]);
  const zExt = Math.max(Math.abs(box.min.z), Math.abs(box.max.z));
  const a = parts.swim.amp;
  const padY = a * 0.62 + 0.018 + zExt * 0.4;
  const padX = 0.025 + zExt * 0.22;
  const bounds = parts.frame
    ? { ...parts.frame }
    : { x0: box.min.x - padX, x1: box.max.x + padX, y0: box.min.y - padY, y1: box.max.y + padY };

  const view = { ...parts.view };
  const baseView = Object.freeze({ ...parts.view });
  const setView = (pitch: number, yaw: number) => {
    view.pitch = pitch;
    view.yaw = yaw;
    pivot.rotation.set(pitch, yaw, 0, 'XYZ');
  };
  setView(view.pitch, view.yaw);

  const sw = parts.swim;
  const U = shared;
  const update = (s: FishRenderState) => {
    U.uPhase.value = s.wag;
    U.uAmp.value = s.still ? 0 : sw.amp;
    U.uXNose.value = sw.xNose;
    U.uLen.value = sw.len;
    U.uWaveK.value = sw.waveK;
    U.uBendDir.value.set(sw.bend[0], sw.bend[1]);
    U.uFlap.value = s.still ? 0 : sw.flap;
    U.uSpan.value = sw.span;
    U.uSway.value = s.still ? 0 : sw.sway;
    U.uDeep.value = s.deep ?? 0;
    U.uDetail.value = s.detail ?? 1;
    U.uTime.value = s.wag * 0.4;
    if (s.sil) U.uSil.value.set(s.sil.rgb[0], s.sil.rgb[1], s.sil.rgb[2], 1);
    else U.uSil.value.set(0, 0, 0, 0);
  };

  return {
    fish: f,
    variant,
    root,
    pivot,
    bounds,
    view,
    baseView,
    update,
    setView,
    dispose: () => {
      for (const d of disposables) d.dispose();
      root.clear();
    },
  };
}

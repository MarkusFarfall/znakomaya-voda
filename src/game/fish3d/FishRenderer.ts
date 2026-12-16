import * as THREE from 'three';
import type { FishDef, Variant } from '../types';
import { createFishModel, type FishModel, type FishRenderState } from './FishModel';
import { parseCssColor } from './math';

/**
 * Общий offscreen-рендерер рыб.
 *
 * В игре рыбы рисуются десятками мест (сцена, кодекс, аквариум, экран входа) в обычные
 * Canvas 2D контексты. Заводить WebGL-контекст на каждое — нельзя (лимит ~16 в браузере),
 * поэтому на всё приложение один скрытый WebGL-канвас: рыба рендерится в его тайл
 * и сразу копируется `drawImage` в целевой 2D-канвас. Поэтому `drawFish(ctx, …)` остаётся
 * синхронным и совместимым со старым API.
 */

const TILE = 1024;
const CAM_DIST = 3.4;

export class FishGL {
  private static inst: FishGL | null | undefined;
  readonly canvas: HTMLCanvasElement;
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(20, 1, 0.1, 40);
  lost = false;

  static get(): FishGL | null {
    if (FishGL.inst !== undefined) return FishGL.inst && !FishGL.inst.lost ? FishGL.inst : null;
    try {
      FishGL.inst = typeof document === 'undefined' ? null : new FishGL();
    } catch {
      FishGL.inst = null;
    }
    return FishGL.inst;
  }

  static available() {
    return FishGL.get() !== null;
  }

  private constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = TILE;
    this.canvas.height = TILE;
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      alpha: true,
      antialias: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'default',
    });
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(TILE, TILE, false);
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.autoClear = false;
    this.renderer.setScissorTest(true);
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
    });
  }

  /** Рендерит модель в левый-нижний тайл w×h пикселей. Возвращает прямоугольник источника для drawImage. */
  renderTile(model: FishModel, w: number, h: number, pxPerL: number, cx: number, cy: number) {
    const r = this.renderer;
    // поле в 1 px вокруг рыбы: билинейная выборка на краю тайла не должна цеплять чужие пиксели
    const W = w + 2, H = h + 2;
    r.setViewport(0, 0, W, H);
    r.setScissor(0, 0, W, H);
    r.clear(true, true, false);
    const viewH = H / pxPerL;
    this.cam.fov = (2 * Math.atan(viewH / (2 * CAM_DIST)) * 180) / Math.PI;
    this.cam.aspect = W / H;
    this.cam.position.set(cx, cy, CAM_DIST);
    this.cam.updateProjectionMatrix();
    this.cam.updateMatrixWorld();
    this.scene.add(model.root);
    r.render(this.scene, this.cam);
    this.scene.remove(model.root);
    return { sx: 1, sy: TILE - H + 1, sw: w, sh: h };
  }
}

/* ─────────────── кэш моделей ─────────────── */

const MODELS = new Map<string, FishModel>();
const MAX_MODELS = 48;

export function getFishModel(f: FishDef, variant: Variant | null): FishModel {
  const key = `${f.id}|${variant ?? ''}`;
  let m = MODELS.get(key);
  if (m) {
    MODELS.delete(key);
    MODELS.set(key, m);
    return m;
  }
  m = createFishModel(f, variant);
  MODELS.set(key, m);
  if (MODELS.size > MAX_MODELS) {
    const oldest = MODELS.keys().next().value;
    if (oldest !== undefined) {
      MODELS.get(oldest)?.dispose();
      MODELS.delete(oldest);
    }
  }
  return m;
}

export interface Fish3DOpts {
  alpha?: number;
  silhouette?: string | null;
  variant?: Variant | null;
  wag?: number;
  darken?: number;
  detail?: 0 | 1 | 2;
  still?: boolean;
  /** поворот относительно штатного ракурса (рад.): «покрутить рыбу» в карточке; 0 — штатный вид */
  pitchOffset?: number;
  yawOffset?: number;
}

/**
 * Рисует рыбу носом вправо (dir=1) или влево (−1), центр в (x,y), длина L — как старый drawFish.
 * Возвращает false, если WebGL недоступен (вызывающий откатывается на 2D).
 */
export function drawFish3D(ctx: CanvasRenderingContext2D, f: FishDef, x: number, y: number, L: number, dir: 1 | -1, o: Fish3DOpts = {}): boolean {
  const gl = FishGL.get();
  if (!gl) return false;
  const model = getFishModel(f, o.variant ?? null);
  const t = ctx.getTransform();
  const sc = Math.hypot(t.a, t.b) || 1;
  const b = model.bounds;
  const bw = b.x1 - b.x0;
  const bh = b.y1 - b.y0;
  let ppl = L * sc;
  ppl = Math.min(ppl, (TILE - 6) / bw, (TILE - 6) / bh);
  const w = Math.max(2, Math.ceil(bw * ppl));
  const h = Math.max(2, Math.ceil(bh * ppl));
  const detail = o.detail === 0 ? 0 : o.detail === 2 ? 1 : Math.min(1, Math.max(0, (ppl - 90) / 170));
  const sil = o.silhouette ? parseCssColor(o.silhouette) : null;
  // модель живёт в кэше и общая для всех вызовов: ракурс выставляем каждый раз, а не «если задан»,
  // иначе поворот из карточки залипал бы и у этой же рыбы в сцене
  model.setView(model.baseView.pitch + (o.pitchOffset ?? 0), model.baseView.yaw + (o.yawOffset ?? 0));
  model.update({ wag: o.wag ?? 0.6, still: o.still, deep: Math.min(1, Math.max(0, o.darken ?? 0)), sil, detail });
  const cx = (b.x0 + b.x1) / 2;
  const cy = (b.y0 + b.y1) / 2;
  const s = gl.renderTile(model, w, h, ppl, cx, cy);
  const dw = (w / ppl) * L;
  const dh = (h / ppl) * L;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  ctx.globalAlpha *= (o.alpha ?? 1) * (sil ? sil.a : 1);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(gl.canvas, s.sx, s.sy, s.sw, s.sh, cx * L - dw / 2, -cy * L - dh / 2, dw, dh);
  ctx.restore();
  return true;
}

export type { FishRenderState };

export function disposeFishModels() {
  for (const m of MODELS.values()) m.dispose();
  MODELS.clear();
}

/** Кадрирование рыбы в рамке w×h (аналог fishFrame из FishIcon, но по точным габаритам 3D-модели). */
export function fishFrame3D(f: FishDef, w: number, h: number, variant: Variant | null = null) {
  const b = getFishModel(f, variant).bounds;
  const bw = Math.max(0.2, b.x1 - b.x0);
  const bh = Math.max(0.2, b.y1 - b.y0);
  const L = Math.min((w * 0.96) / bw, (h * 0.94) / bh);
  const midX = (b.x0 + b.x1) / 2;
  const midY = (b.y0 + b.y1) / 2;
  return { L, cx: w / 2 - midX * L, cy: h / 2 + midY * L };
}

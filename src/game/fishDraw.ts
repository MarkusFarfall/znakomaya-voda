import type { FishDef } from './types';
import { drawFish as drawFish2D, drawFishGlow, fishScreenLen, glowDot, mixHex, type FishDrawOpts as FishDrawOpts2D } from './fishDraw2d';
import { FishGL, drawFish3D } from './fish3d/FishRenderer';

/**
 * Точка входа отрисовки рыб:
 *   drawFish(ctx, fish, x, y, L, dir, opts) · drawFishGlow · glowDot · fishScreenLen · mixHex
 *
 * Рыба рисуется Three.js-моделью 2.5D с шейдерами (`src/game/fish3d`). Рендер идёт в один общий
 * скрытый WebGL-канвас и копируется в обычный 2D-контекст вызывающего, поэтому `drawFish`
 * синхронный и работает везде, где раньше работал Canvas-рендер (сцена, кодекс, аквариум, вход).
 *
 * Запасной Canvas-рендер (`fishDraw2d.ts`) остаётся для трёх случаев:
 *   · WebGL недоступен или контекст потерян;
 *   · игрок выключил «3D-модели рыб» в настройках;
 *   · рыба на экране меньше `MIN_3D_PX` — там это пятно в несколько пикселей, и дорогой
 *     проход через GPU ничего не добавил бы.
 */
export type FishDrawOpts = FishDrawOpts2D & {
  /** поворот 3D-модели относительно штатного ракурса (рад.) — «покрутить рыбу» в карточке */
  pitchOffset?: number;
  yawOffset?: number;
};
export { drawFishGlow, fishScreenLen, glowDot, mixHex };

export type FishRendererMode = 'auto' | '3d' | '2d';
let mode: FishRendererMode = 'auto';

export function setFishRenderer(next: FishRendererMode) {
  mode = next;
}
export function getFishRenderer(): FishRendererMode {
  return mode;
}
/** true, если сейчас рыбы реально рисуются через WebGL. */
export function fishRenderer3DActive(): boolean {
  return mode !== '2d' && FishGL.available();
}

/** Ниже этого размера на экране (px) модель неотличима от силуэта — рисуем дешёвым 2D. */
const MIN_3D_PX = 26;

export function drawFish(ctx: CanvasRenderingContext2D, f: FishDef, x: number, y: number, L: number, dir: 1 | -1, o: FishDrawOpts = {}) {
  if (L < 2) return;
  if (mode !== '2d') {
    const t = ctx.getTransform();
    const px = L * (Math.hypot(t.a, t.b) || 1);
    // косяки на экране входа и дальний план: десятки крошечных силуэтов за кадр
    if (px >= MIN_3D_PX && drawFish3D(ctx, f, x, y, L, dir, o)) return;
  }
  drawFish2D(ctx, f, x, y, L, dir, o);
}

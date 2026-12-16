import { SPOT_WORLD_WIDTH } from "../navigation";
import type { SpotDef } from "../types";

export const TERRAIN_CHUNK_WIDTH = 600;

/** Контракт места не содержит Canvas, Three.js, DOM или изменяемого движка. */
export interface TerrainView {
  readonly spot: SpotDef;
  readonly worldWidth: number;
  readonly viewLeft: number;
  readonly viewWidth: number;
  readonly chunkWidth: number;
  readonly visibleChunks: readonly number[];
}

export interface TerrainBackend<TFrame, TTerrain> {
  readonly kind: "canvas2d" | "webgl";
  readonly view: TerrainView | null;
  update(frame: TFrame, left: number, width: number, direction: number): void;
  draw(frame: TFrame, draw: (terrain: TTerrain, frame: TFrame) => void): void;
  dispose(): void;
}

export function terrainView(spot: SpotDef, left: number, width: number): TerrainView {
  const viewWidth = Math.max(1, Math.min(SPOT_WORLD_WIDTH, Number.isFinite(width) ? width : SPOT_WORLD_WIDTH));
  const viewLeft = Math.max(0, Math.min(SPOT_WORLD_WIDTH - viewWidth, Number.isFinite(left) ? left : 0));
  const first = Math.floor(viewLeft / TERRAIN_CHUNK_WIDTH);
  const last = Math.ceil((viewLeft + viewWidth) / TERRAIN_CHUNK_WIDTH) - 1;
  return {
    spot, worldWidth: SPOT_WORLD_WIDTH, viewLeft, viewWidth, chunkWidth: TERRAIN_CHUNK_WIDTH,
    visibleChunks: Array.from({ length: last - first + 1 }, (_, i) => first + i),
  };
}
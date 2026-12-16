import { normalizeWaterPosition, REGION_WIDTH, regionAt, waterRegions, waterWidth, type WaterPosition } from "./aquatory";
import { normalizeLocalPosition, type LocalPosition } from "./navigation";
import type { LocId, SpotDef } from "./types";
import { bedFrac, SPOT_BY_ID, spotsOf } from "./world";

export const SUBLOCATION_SAVE_VERSION = 4;
export const LOCAL_TRAVEL_MINUTES = 20;

export interface SublocationPosition {
  spot: string;
  localPosition: LocalPosition;
  waterPosition: WaterPosition;
}

/** Общие координаты нужны только для старых клиентов и протокола друзей. */
export function toWaterPosition(location: LocId, position: LocalPosition): WaterPosition {
  const list = waterRegions(location);
  const index = Math.max(0, list.findIndex((spot) => spot.id === position.spot));
  return { location, x: ((index + position.x) * REGION_WIDTH) / waterWidth(location), heading: position.heading };
}

/** Одна миграция для движка и сервера: v3 хранит точку в общей воде, v4 - внутри места. */
export function normalizeSublocationPosition(raw: {
  location: LocId;
  spot?: unknown;
  version?: unknown;
  localPosition?: unknown;
  waterPosition?: unknown;
}): SublocationPosition {
  const { location } = raw;
  let spot = typeof raw.spot === "string" && SPOT_BY_ID[raw.spot]?.loc === location
    ? raw.spot : spotsOf(location)[0].id;
  const water = raw.waterPosition && typeof raw.waterPosition === "object"
    ? raw.waterPosition as Partial<WaterPosition> : {};
  const validWater = water.location === location && typeof water.x === "number" && Number.isFinite(water.x);
  const useWater = validWater && (typeof raw.version !== "number" || raw.version < SUBLOCATION_SAVE_VERSION || raw.localPosition === undefined);
  let localPosition: LocalPosition;
  if (useWater) {
    const normalized = normalizeWaterPosition(water, location, spot);
    const region = regionAt(location, normalized.x * waterWidth(location));
    spot = region.spot.id;
    localPosition = normalizeLocalPosition({ spot, x: region.nx, heading: normalized.heading }, spot);
  } else {
    localPosition = normalizeLocalPosition(raw.localPosition, spot);
  }
  return { spot, localPosition, waterPosition: toWaterPosition(location, localPosition) };
}

export function sublocationBedAt(spot: SpotDef, nx: number) {
  return spot.maxDepth * bedFrac(spot, Math.max(0, Math.min(1, Number.isFinite(nx) ? nx : 0)));
}

/** Позиции друзей остаются совместимы с v3, но чужое место никогда не рисуется. */
export function localFriendPosition(spot: SpotDef, globalX: number, globalVelocity: number, age: number) {
  const list = waterRegions(spot.loc);
  const nx = globalX * list.length - list.findIndex((entry) => entry.id === spot.id);
  if (nx < 0 || nx >= 1) return null;
  const velocity = globalVelocity * list.length;
  return { x: Math.max(0.1, Math.min(0.9, nx + velocity * age)), velocity };
}
import "./path2d-polyfill";
import assert from "node:assert/strict";
import test from "node:test";
import { FISH } from "../src/game/fish";
import { createFishModel } from "../src/game/fish3d/FishModel";
import { drawFish, fishRenderer3DActive, getFishRenderer, setFishRenderer } from "../src/game/fishDraw";
import type { Variant } from "../src/game/types";

const VARIANTS: (Variant | null)[] = [null, "albino", "golden", "melanist", "trophy", "scarred"];

test("every species builds a 3D model with finite, sane bounds (no WebGL needed)", () => {
  for (const fish of FISH) {
    const m = createFishModel(fish, null);
    try {
      const b = m.bounds;
      for (const v of [b.x0, b.x1, b.y0, b.y1]) assert.ok(Number.isFinite(v), `${fish.id}: bounds must be finite`);
      assert.ok(b.x1 > b.x0 && b.y1 > b.y0, `${fish.id}: bounds must be non-empty`);
      assert.ok(b.x1 - b.x0 < 4 && b.y1 - b.y0 < 4, `${fish.id}: bounds must stay within a few body lengths`);
      assert.ok(m.pivot.children.length > 0, `${fish.id}: model must have meshes`);
    } finally {
      m.dispose();
    }
  }
});

test("model geometry is deterministic: same species, same bounds and vertex counts", () => {
  for (const fish of FISH.filter((_, i) => i % 7 === 0)) {
    const a = createFishModel(fish, null);
    const b = createFishModel(fish, null);
    assert.deepEqual(a.bounds, b.bounds, `${fish.id}: bounds`);
    const count = (m: typeof a) => m.pivot.children.map((c) => (c as unknown as { geometry: { attributes: { position: { count: number } } } }).geometry.attributes.position.count);
    assert.deepEqual(count(a), count(b), `${fish.id}: vertices`);
    a.dispose();
    b.dispose();
  }
});

test("every colour variant builds for a representative set of body plans", () => {
  const shapes = new Set<string>();
  for (const fish of FISH) {
    if (shapes.has(fish.shape)) continue;
    shapes.add(fish.shape);
    for (const v of VARIANTS) {
      const m = createFishModel(fish, v);
      assert.ok(Number.isFinite(m.bounds.x1), `${fish.id}/${v}`);
      m.dispose();
    }
  }
  assert.equal(shapes.size, 12, "all 12 base silhouettes are covered");
});

test("view offsets never stick: setView is absolute, baseView stays frozen", () => {
  const m = createFishModel(FISH[0], null);
  const base = { ...m.baseView };
  m.setView(base.pitch + 0.5, base.yaw + 1);
  assert.equal(m.pivot.rotation.y, base.yaw + 1);
  assert.deepEqual({ ...m.baseView }, base);
  m.setView(base.pitch, base.yaw);
  assert.equal(m.pivot.rotation.y, base.yaw);
  m.dispose();
});

test("without WebGL drawFish falls back to the 2D renderer and keeps drawing", () => {
  assert.equal(fishRenderer3DActive(), false, "node has no WebGL");
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (t, k: string) => {
      if (k === "getTransform") return () => ({ a: 1, b: 0 });
      if (k === "createLinearGradient" || k === "createRadialGradient") return () => ({ addColorStop() {} });
      if (k in t) return t[k];
      return (...a: unknown[]) => { calls.push(k); void a; };
    },
    set: (t, k: string, v) => { t[k] = v; return true; },
  }) as unknown as CanvasRenderingContext2D;
  assert.doesNotThrow(() => drawFish(ctx, FISH[0], 100, 100, 120, 1, { wag: 0.5 }));
  assert.ok(calls.length > 20, "the 2D fallback actually painted");
});

test("renderer mode can be forced to 2D and restored", () => {
  const prev = getFishRenderer();
  setFishRenderer("2d");
  assert.equal(fishRenderer3DActive(), false);
  setFishRenderer(prev);
  assert.equal(getFishRenderer(), prev);
});

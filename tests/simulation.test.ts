import test from "node:test";
import assert from "node:assert/strict";
import { Engine } from "../src/game/engine";
import { SimulationClock } from "../src/game/simulation";

function cast(fps: number) {
  const game = new Engine();
  const clock = new SimulationClock();
  game.paused = false;
  game.pointerDown();
  for (let i = 0; i < fps / 2; i++) clock.advance(game, 1 / fps);
  game.pointerUp();
  for (let i = 0; i < fps; i++) clock.advance(game, 1 / fps);
  return [
    game.phase,
    game.hookDepth,
    game.castDist,
    game.s.minutes,
    game.s.stats.playSeconds,
  ];
}
test("заброс, погружение и часы не зависят от частоты кадров", () => {
  assert.deepEqual(cast(10), cast(144));
  assert.deepEqual(cast(30), cast(144));
  assert.ok(Number(cast(30)[1]) > 0);
});
test("пауза, сон и неверное время не продвигают мир и не накапливают долг", () => {
  const game = new Engine();
  const clock = new SimulationClock();
  const start = game.s.minutes;
  clock.advance(game, 0.1);
  game.paused = false;
  for (const seconds of [NaN, -1, Infinity, 40]) clock.advance(game, seconds);
  assert.equal(game.s.minutes, start);
  clock.advance(game, 1 / 60);
  assert.equal(game.s.stats.playSeconds, 1 / 60);
});
test("отмена предвестника не запускает и не открывает событие", () => {
  const director = new Engine().eventDirector;
  const messages: string[] = [];
  director.on((m) => messages.push(m.type));
  assert.ok(director.trigger("gulls", { force: true }));
  const uid = director.save().live.find((l) => l.id === "gulls")!.uid;
  director.stop(uid);
  director.stop(uid);
  assert.deepEqual(messages, ["omen", "end"]);
});

import { launchCast, castArc } from "../src/game/casting";
test("ветер изменяет дальность, а сила — время полёта", () => {
  const calm = launchCast(0.5, 0);
  assert.ok(launchCast(0.5, 1).distance > calm.distance);
  assert.ok(launchCast(0.5, -1).distance < calm.distance);
  assert.ok(launchCast(1, 0).duration > launchCast(0, 0).duration);
  assert.ok(launchCast(3, 2).distance <= 1);
  assert.deepEqual([castArc(0), castArc(0.5), castArc(1)], [0, 1, 0]);
});
test("нельзя подменить наживку после заброса", () => {
  const g = new Engine();
  g.paused = false;
  g.setBait("shrimp");
  g.pointerDown();
  g.pointerUp();
  g.setBait("worm");
  assert.equal(g.s.currentBait, "shrimp");
});

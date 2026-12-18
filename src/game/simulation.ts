import type { Engine } from "./engine";

// Реальные секунды. Один и тот же шаг для движения, заброса, часов и режиссёра.
// После сна вкладки не проигрываем пропущенные поклёвки и не копим долг.
const STEP = 1 / 60;
export class SimulationClock {
  private remainder = 0;
  advance(game: Engine, elapsed: number) {
    if (!Number.isFinite(elapsed) || elapsed <= 0 || elapsed > 1) {
      this.remainder = 0;
      return;
    }
    if (game.paused) {
      this.remainder = 0;
      game.update(Math.min(elapsed, 0.1), elapsed);
      return;
    }
    this.remainder += Math.min(0.25, elapsed);
    const steps = Math.floor((this.remainder + 1e-9) / STEP);
    this.remainder -= steps * STEP;
    const initial = game.phase;
    for (let i = 0; i < steps; i++) game.update(STEP);
    if (initial !== game.phase) game.emit();
  }
}

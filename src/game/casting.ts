// Полёт грузила с сопротивлением вдоль заброса. Направление и ветер
// фиксируются при отпускании, а не пересчитываются после смены погоды.
export function launchCast(charge: number, tailWind: number) {
  const p = Math.max(0, Math.min(1, charge));
  const wind = Math.max(-1, Math.min(1, tailWind));
  const vertical = 1.6 + 2.25 * p;
  const duration =
    (vertical + Math.sqrt(vertical ** 2 + 2 * 9.81 * 0.85)) / 9.81;
  const horizontal = 6 + 18 * p;
  const carried = 4 * wind;
  const range =
    carried * duration +
    ((horizontal - carried) * -Math.expm1(-0.42 * duration)) / 0.42;
  return { duration, distance: Math.min(1, Math.max(0.12, range / 18)) };
}
export function castArc(progress: number) {
  return 4 * progress * (1 - progress);
}

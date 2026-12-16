import type { Engine, Trip } from "@/game/engine";
import type { Scene } from "@/game/render/scene";
import { spotsOf } from "@/game/world";
import { HABITAT_CUES, habitatActivityText } from "@/game/exploration";
import { DEFAULT_SETTINGS, type Settings } from "@/game/settings";
import { HoldControl } from "./HoldControl";
import { memo, useEffect, useMemo, useReducer, type CSSProperties } from "react";

export const LocalNavigationPanel = memo(function LocalNavigationPanel({
  engine: e,
  scene,
  landscape,
  mobile = false,
  controls = DEFAULT_SETTINGS.controls,
  onSettings,
  onTravel,
}: {
  engine: Engine;
  scene: Scene;
  landscape: boolean;
  mobile?: boolean;
  controls?: Settings["controls"];
  onSettings?: () => void;
  onTravel?: (trip: Trip) => void;
}) {
  const [, refresh] = useReducer((value: number) => value + 1, 0);
  useEffect(() => e.subscribeNavigation(refresh), [e]);
  const n = e.navigation,
    W = n.worldWidth,
    manual = mobile && controls.sailing === "arrows";
  const pos = n.nx * 1000,
    target = n.target === null || n.manual ? null : (n.target / W) * 1000;
  const regions = spotsOf(e.s.location);
  const targetDepth = Math.min(e.s.targetDepth, e.maxDepth);
  const castSpot = e.spot;
  const activeHabitatCount = e.candidates(targetDepth).filter(({ fish }) => castSpot.bias.includes(fish.id)).length;
  const cue = HABITAT_CUES[castSpot.feature];
  const readoutTitle = castSpot.name === cue.title ? cue.title : `${castSpot.name} · ${cue.title}`;
  const profile = useMemo(() => Array.from(
    { length: 121 },
    (_, i) =>
      `${(i / 120) * 1000},${26 + (e.bedAt(i / 120) / castSpot.maxDepth) * 32}`,
  ).join(" "), [e, castSpot]);
  const state =
    n.state === "turning"
      ? "Разворачиваемся"
      : n.state === "braking"
        ? "Тормозим"
        : n.manual
          ? n.manual < 0
            ? "Идём влево"
            : "Идём вправо"
          : n.moving
            ? "Идём к точке"
            : "Лодка остановлена";
  const pct = Math.round(((n.nx - n.left) / (n.right - n.left)) * 100);
  const hint = e.returningToFishing
    ? "Тормозим — после остановки откроется рыбалка"
    : manual
      ? n.moving
        ? "Стрелки — ход · «Рыбачить» плавно тормозит"
        : "Держите стрелку для хода · отпустите для остановки"
      : n.moving
        ? "«Рыбачить» плавно остановит лодку; заброс — вручную"
        : "Нажмите на воду или выберите точку на карте";
  const arrow = (dir: -1 | 1) =>
    manual ? (
      <HoldControl
        label={dir < 0 ? "Двигаться влево" : "Двигаться вправо"}
        className="local-navigation__edge water-hold"
        disabled={e.paused}
        onPress={() => e.steerNavigation(dir)}
        onRelease={() => {
          if (n.manual === dir) e.steerNavigation(0);
        }}
      >
        {dir < 0 ? "←" : "→"}
      </HoldControl>
    ) : (
      <button
        className="local-navigation__edge"
        onClick={() => e.navigateTo(dir < 0 ? n.left : n.right)}
        aria-label={dir < 0 ? "Плыть к левой границе" : "Плыть к правой границе"}
      >
        {dir < 0 ? "←" : "→"}
      </button>
    );
  return (
    <section
      aria-label="Перемещение по подлокации"
      className={`zv-ui local-navigation ${landscape ? "local-navigation--land" : ""} ${manual ? "local-navigation--manual" : ""}`}
      style={
        {
          "--control-size": `${56 * controls.size}px`,
          opacity: mobile ? controls.opacity : 1,
        } as CSSProperties
      }
      onPointerDown={(ev) => ev.stopPropagation()}
    >
      <div className="local-navigation__state">
        <span className="local-navigation__eyebrow">
          {e.loc.name} · {e.spot.name}
        </span>
        <strong className="local-navigation__title" role="status">
          {state}
        </strong>
        <span className="local-navigation__cue" title={`${cue.hint} · ${habitatActivityText(activeHabitatCount, targetDepth)}`}>
          <span className="local-navigation__cue-mark" aria-hidden="true">{cue.mark}</span>
          <span className="local-navigation__cue-text">{readoutTitle}</span>
          <span className="local-navigation__cue-count" aria-label={`${activeHabitatCount} активных видов`}>
            {activeHabitatCount}
          </span>
        </span>
      </div>

      <div className="local-navigation__map">
        <div className="local-navigation__chartrow">
          {arrow(-1)}
          <div className="local-navigation__chartcell">
            <div className="local-navigation__chart">
              <svg viewBox="0 0 1000 64" preserveAspectRatio="none" aria-hidden="true">
                <path d="M0 22H1000" stroke="#99c7bc" strokeOpacity=".18" />
                <polygon points={`0,64 ${profile} 1000,64`} fill="#728e80" fillOpacity=".28" />
                <polyline points={profile} fill="none" stroke="#b8c9b1" strokeOpacity=".75" />
                <rect
                  x={(scene.cameraX / W) * 1000}
                  y="2"
                  width={(scene.viewWidth / W) * 1000}
                  height="59"
                  rx="4"
                  fill="#d6d5ad"
                  fillOpacity=".06"
                  stroke="#d6d5ad"
                  strokeOpacity=".3"
                />
                {target !== null && (
                  <>
                    <path d={`M${pos} 20H${target}`} stroke="#dfc68f" strokeDasharray="5 6" />
                    <path d={`M${target} 8V32`} stroke="#f1d69d" strokeWidth="2" />
                  </>
                )}
                <path d={`M${pos} 15H${pos + 13}L${pos + 8} 25H${pos - 8}L${pos - 13} 15Z`} fill="#f7e2b5" />
              </svg>
              {!manual && (
                <input
                  type="range"
                  min="0"
                  max="1000"
                  step="2"
                  value={Math.round(target ?? pos)}
                  aria-label="Точка назначения в подлокации"
                  onChange={(ev) => e.navigateTo(Number(ev.target.value) / 1000)}
                />
              )}
            </div>
            <div className="local-navigation__regions" aria-label="Подлокации акватории">
              {regions.map((r) => (
                <button
                  type="button"
                  key={r.id}
                  className={e.spot.id === r.id ? "is-current" : ""}
                  aria-current={e.spot.id === r.id ? "location" : undefined}
                  disabled={e.spot.id === r.id || n.moving || !!e.navigationBlock || e.paused}
                  onClick={() => onTravel ? onTravel({ kind: "loc", loc: e.s.location, spot: r.id }) : e.moveSpot(r.id)}
                  title={r.desc}
                >
                  {r.name}
                </button>
              ))}
            </div>
          </div>
          {arrow(1)}
        </div>
      </div>

      <div className="local-navigation__actions">
        {onSettings && (
          <button
            className="local-navigation__icon"
            onClick={onSettings}
            aria-label="Настройки"
            title="Настройки"
          >
            ⚙
          </button>
        )}
        <button
          className="local-navigation__icon local-navigation__stop"
          onClick={() => e.stopNavigation()}
          disabled={!n.moving}
          aria-label="Остановить лодку"
          title={n.moving ? "Остановить лодку" : "Лодка уже стоит"}
        >
          <span aria-hidden="true">■</span>
        </button>
        <button
          className="local-navigation__go"
          onClick={() => e.requestFishingMode()}
          disabled={e.returningToFishing}
          title={
            n.moving
              ? "Лодка плавно затормозит и вернётся к рыбалке; заброс не начнётся сам"
              : "Вернуться к рыбалке; заброс выполняется вручную"
          }
        >
          {e.returningToFishing ? "Тормозим…" : "Рыбачить"}
        </button>
      </div>

      <p className="local-navigation__hint">
        <span>{hint}</span>
        <span>{pct} % подлокации</span>
      </p>
    </section>
  );
});

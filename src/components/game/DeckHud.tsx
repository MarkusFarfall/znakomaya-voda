import { useEffect, useReducer, useState } from "react";
import {
  Anchor,
  BookMarked,
  ChevronDown,
  ChevronUp,
  CloudSun,
  CloudRain,
  Map as Atlas,
  MapPin,
  Minus,
  Plus,
  Settings,
  Sun,
  Volume2,
  VolumeX,
  Wind,
  Fish,
  Waves,
  Users,
  Ship,
  Camera,
  ArrowLeft,
  ArrowRight,
  Moon,
  X,
} from "lucide-react";
import type { Engine } from "@/game/engine";
import { xpForLevel, MAX_LEVEL } from "@/game/progress";
import { BAITS } from "@/game/world";
import { BaitIcon } from "./Icons";
import "./deck.css";

type Props = {
  game: Engine;
  sound: boolean;
  mute: () => void;
  settings: () => void;
  map: () => void;
  port: () => void;
  camera: () => void;
  profile: () => void;
  panel: (p: "journal" | "codex" | "friends" | "cooler") => void;
};
const pad = (v: number) => String(Math.floor(v)).padStart(2, "0");
const labels = {
  idle: "Забросить",
  charging: "Отпустить",
  casting: "Заброс…",
  sinking: "Смотать",
  waiting: "Смотать",
  bite: "Подсечь!",
  fight: "Тянуть",
  caught: "Улов",
};
export default function DeckHud({
  game: g,
  sound,
  mute,
  settings,
  map,
  port,
  camera,
  profile,
  panel,
}: Props) {
  const [popup, setPopup] = useState("");
  const [, refresh] = useReducer((x) => x + 1, 0);
  useEffect(() => {
    let last = g.phase;
    const timer = setInterval(() => {
      if (g.phase !== last || g.phase !== "idle") refresh();
      last = g.phase;
    }, 70);
    const close = (e: PointerEvent) => {
      if (!(e.target as Element).closest(".d-tools")) setPopup("");
    };
    window.addEventListener("pointerdown", close);
    return () => {
      clearInterval(timer);
      window.removeEventListener("pointerdown", close);
    };
  }, [g]);
  const s = g.s,
    a = g.atmosphere.summary(),
    phase = g.phase,
    h = phase === "fight" ? g.hooked : null;
  const Weather = g.isNight
    ? Moon
    : g.weather === "clear"
      ? Sun
      : ["storm", "rain"].includes(g.weather)
        ? CloudRain
        : CloudSun;
  const lo = g.level === 1 ? 0 : xpForLevel(g.level - 1),
    xp = g.level === MAX_LEVEL ? 1 : (s.xp - lo) / (xpForLevel(g.level) - lo);
  const text = h
    ? h.jump > 0
      ? "Прыжок! Отпустите"
      : h.surgeWarning > 0
        ? "Скоро рывок!"
        : `Натяжение ${Math.round(h.tension * 100)}% · ${h.motion.lineOut.toFixed(1)} м`
    : phase === "charging"
      ? `Сила ${Math.round(g.power * 100)}%`
      : phase === "sinking"
        ? `Погружение · ${g.hookDepth.toFixed(1)} м`
        : phase === "waiting"
          ? g.nibbling
            ? "Пробует наживку…"
            : "Ждём поклёвку…"
          : phase === "bite"
            ? "Поклёвка!"
            : null;
  const notice = g.banner ?? g.toasts.at(-1);
  const toggle = (p: string) => setPopup(popup === p ? "" : p);
  return (
    <div className="deck-ui">
      <div className="d-player">
        <button className="d-box d-id" onClick={profile} aria-label="Профиль">
          <span className="d-face">
            <b>{g.level}</b>
          </span>
          <span className="d-info">
            <strong>{s.name}</strong>
            <small>{g.title}</small>
            <span className="d-track">
              <i style={{ width: `${xp * 100}%` }} />
            </span>
          </span>
        </button>
        <span className="d-box d-cash">
          <b>₽</b>
          {s.money.toLocaleString("ru-RU")}
        </span>
      </div>
      <div className="d-location">
        <button className="d-box" title={g.spot.name} onClick={map}>
          <MapPin size={19} />
          {g.loc.name}
          <ChevronDown size={16} />
        </button>
        <div>
          <Weather size={19} />
          {pad(g.hour)}:{pad(s.minutes % 60)}
          <span /> {g.temperature > 0 ? "+" : ""}
          {g.temperature}°C
          <span />
          <Wind size={17} />
          {a.wind} м/с
        </div>
      </div>
      <div className="d-options">
        <button aria-label="Звук" className="d-box" onClick={mute}>
          {sound ? <Volume2 /> : <VolumeX />}
        </button>
        <button className="d-box" aria-label="Настройки" onClick={settings}>
          <Settings />
        </button>
      </div>
      <nav>
        {(
          [
            [Atlas, "Карта", map],
            [BookMarked, "Журнал", () => panel("journal")],
            [Fish, "Кодекс", () => panel("codex")],
            [Anchor, "В порт", port],
          ] as const
        ).map(([I, title, action]) => (
          <button key={title} aria-label={title} onClick={action}>
            <span className="d-box">
              <I />
              {title === "Журнал" &&
                (g.hasLetter ||
                  g.daily.tasks.some((t) => t.done && !t.claimed)) && <i />}
            </span>
            {title}
          </button>
        ))}
      </nav>
      <div className="d-side">
        <button className="d-box" title="Смена камеры" onClick={camera}>
          <Camera />
        </button>
        <button
          className="d-box"
          title="Перемещение"
          disabled={!!g.navigationBlock}
          onClick={() => g.setNavigationMode(true)}
        >
          <Ship />
        </button>
        <button
          className="d-box"
          title="Друзья"
          onClick={() => panel("friends")}
        >
          <Users />
        </button>
      </div>
      {notice &&
        !text &&
        notice.text !== "Новые задания дня" &&
        g.time - notice.t < 5 && (
          <div className="d-box d-note">{notice.text}</div>
        )}
      <div className="d-tools d-box">
        {popup && (
          <section className="d-box">
            <header>
              {popup === "bait" ? "Наживка" : "Глубина ловли"}
              <button aria-label="Закрыть" onClick={() => setPopup("")}>
                <X size={17} />
              </button>
            </header>
            {popup === "bait" ? (
              BAITS.map((b) => (
                <button
                  key={b.id}
                  disabled={b.id !== "worm" && !s.baits[b.id]}
                  onClick={() => {
                    g.setBait(b.id);
                    setPopup("");
                  }}
                >
                  <BaitIcon id={b.id} />
                  {b.name}
                  <b>{b.id === "worm" ? "∞" : (s.baits[b.id] ?? 0)}</b>
                </button>
              ))
            ) : (
              <div>
                <button onClick={() => g.setDepth(s.targetDepth - 1)}>
                  <Minus />
                </button>
                {s.targetDepth} м
                <button onClick={() => g.setDepth(s.targetDepth + 1)}>
                  <Plus />
                </button>
                <input
                  type="range"
                  min={1}
                  max={g.maxDepth}
                  value={s.targetDepth}
                  onChange={(e) => g.setDepth(+e.target.value)}
                />
              </div>
            )}
          </section>
        )}
        <button disabled={phase !== "idle"} onClick={() => toggle("bait")}>
          <BaitIcon id={s.currentBait} size={34} />
          <span>
            <small>Наживка</small>
            {g.bait.name}
          </span>
          <ChevronUp size={15} />
        </button>
        <button onClick={() => toggle("depth")}>
          <Waves className="aqua" size={27} />
          <span>
            <small>Глубина</small>
            {s.targetDepth} м
          </span>
          <ChevronUp size={15} />
        </button>
      </div>
      <div className="d-center">
        {text && (
          <div className="d-box d-status" role="status">
            {text}
            {(h || phase === "charging" || phase === "bite") && (
              <div className="d-track">
                <i
                  style={{
                    width: `${Math.min(1, h ? h.tension : phase === "bite" ? 1 - g.biteProgress : g.power) * 100}%`,
                    background: h && h.tension > 0.85 ? "#ff7158" : "#ffca59",
                  }}
                />
              </div>
            )}
          </div>
        )}
        <div className="d-buttons">
          {h && (
            <button
              className="d-box"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                g.setPointerDir(-1);
              }}
              onLostPointerCapture={() => g.setPointerDir(0)}
            >
              <ArrowLeft />
            </button>
          )}
          <button
            className="d-cast"
            disabled={phase === "casting"}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.preventDefault();
              e.currentTarget.setPointerCapture(e.pointerId);
              g.pointerDown();
              refresh();
            }}
            onPointerUp={() => {
              g.pointerUp();
              refresh();
            }}
            onPointerCancel={() => g.cancelInput()}
            onClick={(e) => {
              if (e.detail === 0) {
                g.pointerDown();
                g.pointerUp();
              }
            }}
          >
            <svg
              width="32"
              height="32"
              viewBox="0 0 32 32"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M3 28 20 6Q23 2 27 6v13m0-3c-4 4-3 7 0 7s4-3 0-7ZM4 27l6-8" />
              <circle cx="12" cy="22" r="3" />
            </svg>
            {labels[phase]}
          </button>
          {h && (
            <button
              className="d-box"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                g.setPointerDir(1);
              }}
              onLostPointerCapture={() => g.setPointerDir(0)}
            >
              <ArrowRight />
            </button>
          )}
        </div>
        <small>
          {phase === "idle" || phase === "charging"
            ? "Удерживайте для силы заброса"
            : h
              ? "Тяните против рывка"
              : "Пробел или нажатие"}
        </small>
      </div>
      <button className="d-box d-cooler" onClick={() => panel("cooler")}>
        <span className="basket">
          <Fish size={31} />
        </span>
        <span>
          <small>Садок</small>
          {s.cooler.length} <em>/ {g.coolerCap}</em>
        </span>
        <ChevronUp size={16} />
      </button>
    </div>
  );
}

import { castArc } from "../casting";
import type { Engine } from "../engine";

// Геометрия в экранных координатах; вершинка следует за реальным изгибом бланка.
export function drawDeck(
  c: CanvasRenderingContext2D,
  e: Engine,
  w: number,
  h: number,
) {
  c.clearRect(0, 0, w, h);
  c.save();
  const t = e.time,
    s = Math.max(0.65, Math.min(w / 1250, h / 770, 1.5));
  const fight = e.phase === "fight" ? e.hooked : null;
  const flight = e.phase === "casting" ? e.castT : 1;
  const back =
    e.phase === "charging"
      ? e.power
      : e.phase === "casting"
        ? e.power * (1 - flight)
        : 0;
  const bend = fight?.motion.rodBend ?? 0;
  const tx = w * (0.568 + 0.19 * back + (fight?.motion.rodSide ?? 0) * 0.16),
    ty = h * (0.36 - 0.17 * back + 0.11 * bend) + 4 * Math.sin(t * 1.65);
  const bx = w * 0.88,
    by = h * 1.04;
  const dx = bx - tx,
    dy = by - ty,
    L = Math.hypot(dx, dy);
  const curve = (p: number) => p * (1 - p) * (-26 - 135 * bend);
  const idle = ["idle", "charging", "caught"].includes(e.phase);
  const targetX =
    w * (0.51 + (0.45 - e.castDist) * 0.1 + (fight?.swayV ?? 0) * 0.084);
  const startX = tx - 26 * s + Math.sin(t * 1.6) * 5;
  const x = idle ? startX : startX + (targetX - startX) * flight;
  const startY = ty + h * 0.23;
  const y =
    (idle
      ? startY
      : startY + (h * (0.69 - e.castDist * 0.18) - startY) * flight) -
    castArc(flight) * h * (0.1 + 0.12 * e.castDist) +
    Math.sin(t * 3) * 2 +
    (e.nibbling ? Math.sin(t * 20) * 6 : 0) +
    (e.phase === "bite" ? 25 : 0);
  c.lineWidth = 1.2 * s;
  c.strokeStyle = "#fff6d7d9";
  c.beginPath();
  c.moveTo(tx, ty);
  c.quadraticCurveTo(x - 12 * s, (ty + y) * 0.49, x, y);
  c.stroke();
  if (!idle && flight === 1) {
    for (let i = 0; i < 3; i++) {
      const f = (t * 0.57 + i / 3) % 1;
      c.strokeStyle = `rgba(232,255,255,${0.85 * (1 - f)})`;
      c.lineWidth = s * 1.8;
      c.beginPath();
      c.ellipse(x, y, (10 + f * 65) * s, (2 + f * 12) * s, 0, 0, 7);
      c.stroke();
    }
  }
  if (!fight) {
    c.save();
    c.translate(x, y);
    c.scale(s, s);
    c.rotate(0.1 * Math.sin(t * 2));
    c.fillStyle = "#152332";
    c.fillRect(-1.5, -27, 3, 39);
    c.fillStyle = "#ff4614";
    c.fillRect(-2, -32, 4, 11);
    c.beginPath();
    c.ellipse(0, -6, 6, 12, 0, 0, 7);
    c.fillStyle = "#fff4d6";
    c.fill();
    c.strokeStyle = "#261c1a";
    c.lineWidth = 1.6;
    c.stroke();
    c.clip();
    c.fillStyle = "#fb4212";
    c.fillRect(-6, -19, 12, 11);
    c.fillStyle = "#301c16";
    c.fillRect(-6, -9, 12, 2);
    c.fillStyle = "#ffffffad";
    c.fillRect(-3, -15, 2, 6);
    c.restore();
  }
  c.translate(tx, ty);
  c.rotate(Math.atan2(dy, dx));
  const radius = (p: number) => s * (1.4 + p * p * 10);
  const band = (a: number, b: number, r: number, colors: string[]) => {
    const g = c.createLinearGradient(0, -r, 0, r);
    colors.forEach((col, i) => g.addColorStop(i / (colors.length - 1), col));
    c.fillStyle = g;
    c.fillRect(a, -r, b - a, r * 2);
  };
  const gold = ["#54230d", "#ffcd62", "#fff3a4", "#b26922", "#462312"];
  const red = ["#491207", "#ff7630", "#ad3011", "#490e04"];
  c.beginPath();
  for (let j = 0; j <= 36; j++) {
    const p = j / 36;
    c.lineTo(L * p, curve(p) - radius(p));
  }
  for (let j = 36; j >= 0; j--) {
    const p = j / 36;
    c.lineTo(L * p, curve(p) + radius(p));
  }
  c.closePath();
  c.fillStyle = "#08131b";
  c.fill();
  c.save();
  c.clip();
  // Непрерывные блики вместо градиента на каждом сегменте удилища.
  for (const [offset, color, width] of [
    [-0.56, "#90b1b9", 0.31],
    [-0.25, "#325269", 0.42],
    [0.7, "#294256", 0.19],
  ] as const) {
    c.beginPath();
    for (let j = 0; j <= 36; j++) {
      const p = j / 36;
      c.lineTo(L * p, curve(p) + radius(p) * offset);
    }
    c.strokeStyle = color;
    c.lineWidth = width * 6 * s;
    c.stroke();
  }
  c.restore();
  c.beginPath();
  c.moveTo(0, 0);
  const rings = [0, 0.085, 0.21, 0.38, 0.6, 0.865];
  for (const p of rings) c.lineTo(p * L, curve(p) + radius(p) * 2.4);
  c.strokeStyle = "#f5dfada8";
  c.lineWidth = 1.1 * s;
  c.stroke();
  for (const p of rings) {
    c.save();
    c.translate(p * L, curve(p));
    c.rotate(((curve(p + 0.01) - curve(p)) * 100) / L);
    const r = radius(p) + s;
    band(-r, 3 * r, r, red);
    band(-r, 0, r, gold);
    band(r * 2.6, r * 3.2, r, gold);
    c.beginPath();
    c.moveTo(0, r * 0.7);
    c.lineTo(0, r * 2.6);
    c.lineTo(r * 2, r);
    c.strokeStyle = "#10151c";
    c.lineWidth = Math.max(1.6, r * 0.4);
    c.stroke();
    c.beginPath();
    c.ellipse(0, r * 2.6, r * 0.58, r, 0, 0, 7);
    c.stroke();
    c.lineWidth = 1;
    c.strokeStyle = "#f8d496";
    c.stroke();
    c.restore();
  }
  c.restore();
}

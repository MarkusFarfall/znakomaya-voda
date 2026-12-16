import * as THREE from 'three';
import { PI, TAU, clamp } from './math';

/**
 * Построители геометрии. Все детали одного материала склеиваются в один BufferGeometry,
 * поэтому рыба рисуется ~4 draw-call'ами независимо от числа плавников.
 *
 * Атрибуты:
 *   тело   — position, normal, aBody(vec4: t вдоль тела, ey высота −1..1, s дуга сечения, w качание)
 *   плавник — position, normal, aFin(vec4: u, r, лучей, тип), aSway(vec3)
 *   глаз   — position, normal, aEye(vec3)
 *   твёрдое — position, normal, aSolid(vec4: rgb + свечение)
 */

const sgnPow = (v: number, e: number) => Math.sign(v) * Math.pow(Math.abs(v), e);

/* ─────────────────────────── тело вращения-сечений ─────────────────────────── */

export interface RingBodyOpts {
  xNose: number;
  xTail: number;
  /** абсолютная верхняя / нижняя границы силуэта и полуширина, t: 0 нос → 1 хвост */
  top: (t: number) => number;
  bot: (t: number) => number;
  hw: (t: number) => number;
  /** показатель суперэллипса: 2 — эллипс, больше — «квадратнее» */
  exp?: number | ((t: number) => number);
  stations?: number;
  sides?: number;
  closeTail?: boolean;
  sway?: (t: number) => number;
}

export interface BodyProfile {
  xNose: number;
  xTail: number;
  topAt: (x: number) => number;
  botAt: (x: number) => number;
  hwAt: (x: number) => number;
  ycAt: (x: number) => number;
  hhAt: (x: number) => number;
  /** z на поверхности тела в точке (x, y) — для посадки глаз и плавников */
  zAt: (x: number, y: number) => number;
  expAt: (x: number) => number;
}

export function buildRingBody(o: RingBodyOpts): { geo: THREE.BufferGeometry; profile: BodyProfile } {
  const N = o.stations ?? 64;
  const M = o.sides ?? 28;
  const expAt = (t: number) => (typeof o.exp === 'function' ? o.exp(t) : o.exp ?? 2.2);
  const xs = new Float32Array(N), tops = new Float32Array(N), bots = new Float32Array(N), hws = new Float32Array(N), exps = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const t = 0.5 - 0.5 * Math.cos((PI * i) / (N - 1));
    xs[i] = o.xNose + (o.xTail - o.xNose) * t;
    tops[i] = o.top(t);
    bots[i] = Math.min(o.bot(t), tops[i] - 1e-5);
    hws[i] = Math.max(1e-5, o.hw(t));
    exps[i] = expAt(t);
  }
  const pos: number[] = [];
  const body: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < N; i++) {
    const t = (xs[i] - o.xNose) / (o.xTail - o.xNose);
    const yc = (tops[i] + bots[i]) / 2;
    const hh = (tops[i] - bots[i]) / 2;
    const e = 2 / exps[i];
    const sw = o.sway ? o.sway(t) : 0;
    for (let k = 0; k < M; k++) {
      const phi = (k / M) * TAU;
      const ey = sgnPow(Math.cos(phi), e);
      const ez = sgnPow(Math.sin(phi), e);
      pos.push(xs[i], yc + hh * ey, hws[i] * ez);
      const ph = phi > PI ? phi - TAU : phi;
      body.push(t, ey, ph * (hh + hws[i]) * 0.5, sw);
    }
  }
  for (let i = 0; i < N - 1; i++) {
    for (let k = 0; k < M; k++) {
      const a = i * M + k, b = i * M + ((k + 1) % M), c = (i + 1) * M + k, d = (i + 1) * M + ((k + 1) % M);
      idx.push(a, c, b, b, c, d);
    }
  }
  if (o.closeTail !== false) {
    const i = N - 1;
    const cIdx = pos.length / 3;
    pos.push(xs[i], (tops[i] + bots[i]) / 2, 0);
    body.push(1, 0, 0, 0);
    for (let k = 0; k < M; k++) idx.push(i * M + k, cIdx, i * M + ((k + 1) % M));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aBody', new THREE.Float32BufferAttribute(body, 4));
  geo.setIndex(idx);
  geo.computeVertexNormals();

  const find = (x: number) => {
    // xs монотонно меняется от xNose к xTail
    const dir = o.xTail < o.xNose ? -1 : 1;
    const f = (x - xs[0]) / (xs[N - 1] - xs[0]);
    let i = Math.min(N - 2, Math.floor(clamp(f, 0, 1) * (N - 1)));
    while (i > 0 && (xs[i] - x) * dir > 0) i--;
    while (i < N - 2 && (xs[i + 1] - x) * dir <= 0) i++;
    const x0 = xs[i], x1 = xs[i + 1];
    const k = x1 === x0 ? 0 : clamp((x - x0) / (x1 - x0), 0, 1);
    return { i, k };
  };
  const mix = (arr: Float32Array, x: number) => {
    const { i, k } = find(x);
    return arr[i] + (arr[i + 1] - arr[i]) * k;
  };
  const profile: BodyProfile = {
    xNose: o.xNose,
    xTail: o.xTail,
    topAt: (x) => mix(tops, x),
    botAt: (x) => mix(bots, x),
    hwAt: (x) => mix(hws, x),
    ycAt: (x) => (mix(tops, x) + mix(bots, x)) / 2,
    hhAt: (x) => (mix(tops, x) - mix(bots, x)) / 2,
    expAt: (x) => mix(exps, x),
    zAt: (x, y) => {
      const yc = (mix(tops, x) + mix(bots, x)) / 2;
      const hh = Math.max(1e-5, (mix(tops, x) - mix(bots, x)) / 2);
      const ey = clamp((y - yc) / hh, -0.999, 0.999);
      const n = mix(exps, x);
      return mix(hws, x) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(ey), n)), 1 / n);
    },
  };
  return { geo, profile };
}

/* ─────────────────────────── плавники ─────────────────────────── */

export interface FinGridOpts {
  cols: number;
  rows: number;
  /** u ∈ [0,1] вдоль основания, r ∈ [0,1] от основания к краю */
  point: (u: number, r: number) => THREE.Vector3;
  rays: number;
  /** 0 — перепонка, 1 — колючий, 2 — хвостовой, 3 — грудной, 4 — мясистый */
  kind?: number;
  sway?: number;
  seed?: number;
}

export function buildFinGrid(o: FinGridOpts): THREE.BufferGeometry {
  const pos: number[] = [], fin: number[] = [], sway: number[] = [], idx: number[] = [];
  const kind = o.kind ?? 0;
  for (let j = 0; j <= o.rows; j++) {
    const r = j / o.rows;
    for (let i = 0; i <= o.cols; i++) {
      const u = i / o.cols;
      const p = o.point(u, r);
      pos.push(p.x, p.y, p.z);
      fin.push(u, r, o.rays, kind);
      sway.push((o.sway ?? 0) * Math.pow(r, 1.5), o.seed ?? 0, 0);
    }
  }
  const W = o.cols + 1;
  for (let j = 0; j < o.rows; j++) {
    for (let i = 0; i < o.cols; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aFin', new THREE.Float32BufferAttribute(fin, 4));
  g.setAttribute('aSway', new THREE.Float32BufferAttribute(sway, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export interface BodyFinOpts {
  profile: BodyProfile;
  x0: number; // передний край основания
  x1: number; // задний край
  side: 1 | -1; // 1 — спинной, −1 — брюшной/анальный
  /** высота плавника в точке u (0 спереди, 1 сзади), в долях L */
  h: (u: number) => number;
  /** загиб кончиков назад (доля высоты) */
  rake?: number;
  rays?: number;
  kind?: number;
  sway?: number;
  seed?: number;
  /** заглубление основания в тело */
  sink?: number;
  /** боковое смещение (для парных плавничков) */
  z?: number;
}

export function buildBodyFin(o: BodyFinOpts): THREE.BufferGeometry {
  const rake = o.rake ?? 0.35;
  const sink = o.sink ?? 0.15;
  const v = new THREE.Vector3();
  return buildFinGrid({
    cols: 28,
    rows: 6,
    rays: o.rays ?? 16,
    kind: o.kind ?? 0,
    sway: o.sway ?? 0.006,
    seed: o.seed ?? 0,
    point: (u, r) => {
      const x = o.x0 + (o.x1 - o.x0) * u;
      const by = o.side > 0 ? o.profile.topAt(x) : o.profile.botAt(x);
      const hh = o.profile.hhAt(x);
      const h = o.h(u);
      const y = by - o.side * hh * sink * (1 - r) + o.side * h * r;
      return v.set(x - rake * h * r * r, y, o.z ?? 0).clone();
    },
  });
}

/** Парный плавник (грудной/брюшной): лист с корнем на боку тела. */
export interface PairedFinOpts {
  root: THREE.Vector3;
  /** направление лучей (будет нормировано) */
  dir: THREE.Vector3;
  /** направление ширины внутри плоскости плавника */
  across: THREE.Vector3;
  len: number;
  width: number;
  shape?: 'round' | 'pointed' | 'sickle' | 'wing';
  rays?: number;
  kind?: number;
  sway?: number;
  seed?: number;
}
export function buildPairedFin(o: PairedFinOpts): THREE.BufferGeometry {
  const D = o.dir.clone().normalize();
  const A = o.across.clone().sub(D.clone().multiplyScalar(o.across.dot(D))).normalize();
  const shape = o.shape ?? 'round';
  const p = new THREE.Vector3();
  return buildFinGrid({
    cols: 14,
    rows: 8,
    rays: o.rays ?? 11,
    kind: o.kind ?? 3,
    sway: o.sway ?? 0.012,
    seed: o.seed ?? 0,
    point: (u, r) => {
      const w = u - 0.5;
      let wr: number;
      let lenK = 1;
      let shift = 0;
      if (shape === 'pointed') {
        wr = 0.35 + 0.65 * Math.sin(Math.min(1, r * 1.1) * PI * 0.55);
        lenK = 1 - 0.55 * Math.pow(Math.abs(w) * 2, 1.4);
        shift = 0.3 * w * r;
      } else if (shape === 'sickle') {
        wr = 0.3 + 0.55 * Math.sin(r * PI * 0.5);
        lenK = 1 - 0.8 * Math.pow(Math.abs(w) * 2, 1.2) + (w < 0 ? 0.25 * (-w) * 2 : 0);
        shift = 0.5 * Math.abs(w) * r;
      } else if (shape === 'wing') {
        wr = 0.55 + 0.45 * Math.sin(r * PI * 0.5);
        lenK = 1 - 0.38 * Math.pow(Math.abs(w) * 2, 2.2);
      } else {
        wr = 0.4 + 0.6 * Math.sin(r * PI * 0.5);
        lenK = Math.sqrt(Math.max(0.0, 1 - Math.pow(Math.abs(w) * 2, 2.2) * 0.85));
      }
      const rr = r * lenK;
      return p
        .copy(o.root)
        .addScaledVector(D, o.len * rr)
        .addScaledVector(A, (w * o.width * wr + shift * o.width * 0.6))
        .clone();
    },
  });
}

/* ─────────────────────────── хвостовой плавник ─────────────────────────── */

export type CaudalKind = 'fork' | 'deepfork' | 'lunate' | 'round' | 'truncate' | 'emarg' | 'pointed' | 'hetero' | 'tuna';

export interface CaudalOpts {
  kind: CaudalKind;
  xb: number;
  ped: number;
  len: number;
  /** полуразмах (от оси до края лопасти) */
  span: number;
  /** асимметрия акульего хвоста: верхняя лопасть длиннее/выше */
  upper?: number;
  lower?: number;
  yc?: number;
  sway?: number;
  accentRays?: number;
}

export function buildCaudal(o: CaudalOpts): THREE.BufferGeometry {
  const up = o.upper ?? 1;
  const lo = o.lower ?? 1;
  const p = new THREE.Vector3();
  let notch = 0.55, pw = 1.1, sweepK = 0, spanK = 1, lenK = 1;
  switch (o.kind) {
    case 'fork': notch = 0.55; pw = 1.1; break;
    case 'deepfork': notch = 0.26; pw = 1.0; spanK = 1.08; break;
    case 'lunate': notch = 0.38; pw = 1.5; sweepK = 0.42; spanK = 1.22; lenK = 1.12; break;
    case 'tuna': notch = 0.34; pw = 1.3; sweepK = 0.3; spanK = 1.18; lenK = 1.08; break;
    case 'round': notch = 0.62; pw = 2.2; spanK = 0.95; break;
    case 'truncate': notch = 0.98; pw = 1; break;
    case 'emarg': notch = 0.8; pw = 1.4; break;
    case 'pointed': notch = 0.0; pw = 1.25; spanK = 0.62; lenK = 1.1; break;
    case 'hetero': notch = 0.42; pw = 1.2; sweepK = 0.22; break;
  }
  const trail = (a: number) => {
    if (o.kind === 'round') return notch + (1 - notch) * Math.sqrt(Math.max(0, 1 - Math.pow(a, 2.4)));
    if (o.kind === 'pointed') return 1 - 0.9 * Math.pow(a, pw);
    return notch + (1 - notch) * Math.pow(a, pw);
  };
  return buildFinGrid({
    cols: 26,
    rows: 8,
    rays: o.accentRays ?? 20,
    kind: 2,
    sway: o.sway ?? 0.008,
    point: (u, r) => {
      const v = u * 2 - 1; // −1 низ … +1 верх
      const a = Math.abs(v);
      const lobeLen = o.len * lenK * (v >= 0 ? up : lo);
      const lobeSpan = o.span * spanK * (v >= 0 ? up : lo);
      const sp = Math.pow(r, 0.78);
      const y = (o.yc ?? 0) + Math.sign(v) * a * (o.ped + (lobeSpan - o.ped) * sp);
      const x = o.xb - r * lobeLen * trail(a) - sweepK * lobeLen * a * a * r;
      return p.set(x, y, 0).clone();
    },
  });
}

/* ─────────────────────────── трубки (щупальца, клюв, усики) ─────────────────────────── */

export interface TubeOpts {
  path: (t: number) => THREE.Vector3;
  radius: (t: number) => number;
  segs?: number;
  sides?: number;
  /** значение aBody.x для всей трубки либо функция от t */
  bodyT?: number | ((t: number) => number);
  sway?: (t: number) => number;
  /** сплющивание по Z */
  flat?: number;
  capEnd?: boolean;
  /** принудительное значение ey (например, чтобы щупальца не темнели «спиной») */
  ey?: number;
}

export function buildTube(o: TubeOpts): THREE.BufferGeometry {
  const S = o.segs ?? 16;
  const M = o.sides ?? 8;
  const pos: number[] = [], body: number[] = [], idx: number[] = [];
  const up0 = new THREE.Vector3(0, 0, 1);
  const T = new THREE.Vector3(), Nn = new THREE.Vector3(), B = new THREE.Vector3(), tmp = new THREE.Vector3();
  for (let i = 0; i <= S; i++) {
    const t = i / S;
    const c = o.path(t);
    const c2 = o.path(Math.min(1, t + 0.01));
    const c1 = o.path(Math.max(0, t - 0.01));
    T.subVectors(c2, c1);
    if (T.lengthSq() < 1e-12) T.set(1, 0, 0);
    T.normalize();
    tmp.copy(Math.abs(T.z) > 0.92 ? new THREE.Vector3(0, 1, 0) : up0);
    Nn.crossVectors(tmp, T).normalize();
    B.crossVectors(T, Nn).normalize();
    const r = Math.max(1e-5, o.radius(t));
    const bt = typeof o.bodyT === 'function' ? o.bodyT(t) : o.bodyT ?? t;
    const sw = o.sway ? o.sway(t) : 0;
    for (let k = 0; k < M; k++) {
      const a = (k / M) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const dx = Nn.x * ca + B.x * sa, dy = Nn.y * ca + B.y * sa, dz = Nn.z * ca + B.z * sa;
      pos.push(c.x + dx * r, c.y + dy * r, c.z + dz * r * (o.flat ?? 1));
      body.push(bt, o.ey ?? dy, (a > PI ? a - TAU : a) * r, sw);
    }
  }
  for (let i = 0; i < S; i++) {
    for (let k = 0; k < M; k++) {
      const a = i * M + k, b = i * M + ((k + 1) % M), c = (i + 1) * M + k, d = (i + 1) * M + ((k + 1) % M);
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aBody', new THREE.Float32BufferAttribute(body, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ─────────────────────────── эллипсоид (молот, нос, приманка) ─────────────────────────── */

export function buildEllipsoid(c: THREE.Vector3, r: THREE.Vector3, tBody = 0, sway = 0, seg = 18): THREE.BufferGeometry {
  const sph = new THREE.SphereGeometry(1, seg, Math.max(8, Math.round(seg * 0.7)));
  const p = sph.getAttribute('position');
  const n = sph.getAttribute('normal');
  const body: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const nx = p.getX(i), ny = p.getY(i), nz = p.getZ(i);
    p.setXYZ(i, c.x + nx * r.x, c.y + ny * r.y, c.z + nz * r.z);
    n.setXYZ(i, nx / r.x, ny / r.y, nz / r.z);
    const l = Math.hypot(nx / r.x, ny / r.y, nz / r.z) || 1;
    n.setXYZ(i, nx / r.x / l, ny / r.y / l, nz / r.z / l);
    body.push(tBody, ny, Math.atan2(nx, nz) * (r.y + r.z) * 0.5, sway);
  }
  sph.deleteAttribute('uv');
  sph.setAttribute('aBody', new THREE.Float32BufferAttribute(body, 4));
  return sph;
}

/* ─────────────────────────── диск (скаты, камбала, луна-рыба сверху) ─────────────────────────── */

export interface DiscOpts {
  /** a: 0 нос → 1 задний край; возвращает x и полуразмах */
  planform: (a: number) => { x: number; half: number };
  /** высота спинной поверхности для (a, b), b ∈ [−1,1] */
  thick: (a: number, b: number) => number;
  /** толщина брюшной стороны (доля) */
  under?: number;
  nA?: number;
  nB?: number;
}

export function buildDisc(o: DiscOpts): THREE.BufferGeometry {
  const nA = o.nA ?? 40, nB = o.nB ?? 36;
  const pos: number[] = [], body: number[] = [], idx: number[] = [];
  const W = nB + 1;
  const under = o.under ?? 0.35;
  for (const dorsal of [true, false]) {
    const base = pos.length / 3;
    for (let i = 0; i <= nA; i++) {
      const a = 0.5 - 0.5 * Math.cos((PI * i) / nA);
      const pf = o.planform(a);
      for (let j = 0; j <= nB; j++) {
        const b = -1 + (2 * j) / nB;
        const th = o.thick(a, b);
        const z = dorsal ? th : -th * under;
        pos.push(pf.x, b * pf.half, z);
        body.push(a, dorsal ? 0.3 + 0.25 * (1 - Math.abs(b)) : -1, b * pf.half * 1.0, 0);
      }
    }
    for (let i = 0; i < nA; i++) {
      for (let j = 0; j < nB; j++) {
        const a0 = base + i * W + j, b0 = a0 + 1, c0 = a0 + W, d0 = c0 + 1;
        if (dorsal) idx.push(a0, b0, c0, b0, d0, c0);
        else idx.push(a0, c0, b0, b0, c0, d0);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aBody', new THREE.Float32BufferAttribute(body, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/* ─────────────────────────── глаз и твёрдые мелочи ─────────────────────────── */

export function buildEyeGeo(center: THREE.Vector3, r: number, outward: THREE.Vector3): THREE.BufferGeometry {
  const sph = new THREE.SphereGeometry(1, 20, 14);
  const p = sph.getAttribute('position');
  const n = sph.getAttribute('normal');
  const zA = outward.clone().normalize();
  const xA = new THREE.Vector3(1, 0, 0).sub(zA.clone().multiplyScalar(zA.x)).normalize();
  const yA = new THREE.Vector3().crossVectors(zA, xA).normalize();
  const eye: number[] = [];
  for (let i = 0; i < p.count; i++) {
    const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i);
    p.setXYZ(i, center.x + vx * r, center.y + vy * r, center.z + vz * r);
    n.setXYZ(i, vx, vy, vz);
    eye.push(vx * xA.x + vy * xA.y + vz * xA.z, vx * yA.x + vy * yA.y + vz * yA.z, vx * zA.x + vy * zA.y + vz * zA.z);
  }
  sph.deleteAttribute('uv');
  sph.setAttribute('aEye', new THREE.Float32BufferAttribute(eye, 3));
  return sph;
}

/** Конус/шип: основание в точке `from`, остриё в `to`. */
export function buildSpike(from: THREE.Vector3, to: THREE.Vector3, r: number, color: [number, number, number], emissive = 0, sides = 6): THREE.BufferGeometry {
  const dir = new THREE.Vector3().subVectors(to, from);
  const len = dir.length();
  const g = new THREE.ConeGeometry(r, len, sides, 1, false);
  g.translate(0, len / 2, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  g.applyQuaternion(q);
  g.translate(from.x, from.y, from.z);
  g.deleteAttribute('uv');
  const arr: number[] = [];
  for (let i = 0; i < g.getAttribute('position').count; i++) arr.push(color[0], color[1], color[2], emissive);
  g.setAttribute('aSolid', new THREE.Float32BufferAttribute(arr, 4));
  return g;
}

export function buildGlowBall(c: THREE.Vector3, r: number, color: [number, number, number], emissive = 1): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 14, 10);
  g.translate(c.x, c.y, c.z);
  g.deleteAttribute('uv');
  const arr: number[] = [];
  for (let i = 0; i < g.getAttribute('position').count; i++) arr.push(color[0], color[1], color[2], emissive);
  g.setAttribute('aSolid', new THREE.Float32BufferAttribute(arr, 4));
  return g;
}

/* ─────────────────────────── слияние ─────────────────────────── */

export function mergeGeos(list: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (!list.length) return null;
  const names = Object.keys(list[0].attributes);
  const out = new THREE.BufferGeometry();
  const total = list.reduce((s, g) => s + g.getAttribute('position').count, 0);
  const itemSize: Record<string, number> = {};
  for (const n of names) itemSize[n] = list[0].getAttribute(n).itemSize;
  const arrays: Record<string, Float32Array> = {};
  for (const n of names) arrays[n] = new Float32Array(total * itemSize[n]);
  const index: number[] = [];
  let off = 0;
  for (const g of list) {
    const cnt = g.getAttribute('position').count;
    for (const n of names) {
      const a = g.getAttribute(n);
      if (!a) throw new Error(`fish3d: у геометрии нет атрибута ${n}`);
      arrays[n].set(a.array as Float32Array, off * itemSize[n]);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) index.push(g.index.getX(i) + off);
    else for (let i = 0; i < cnt; i++) index.push(off + i);
    off += cnt;
  }
  for (const n of names) out.setAttribute(n, new THREE.BufferAttribute(arrays[n], itemSize[n]));
  out.setIndex(index);
  return out;
}

export function boundsOf(list: THREE.BufferGeometry[]): THREE.Box3 {
  const box = new THREE.Box3();
  for (const g of list) {
    g.computeBoundingBox();
    if (g.boundingBox) box.union(g.boundingBox);
  }
  return box;
}

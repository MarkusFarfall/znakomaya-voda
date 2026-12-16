/**
 * GLSL рыбы. Четыре материала делят общий блок «плавания» (swimBend) и общий свет:
 *  • body  — кожа тела: противотень, узоры, чешуя, перламутр, жабры, рот, глаз-впадина, пятна, фотофоры;
 *  • fin   — просвечивающие плавники с лучами, каймой и подсветкой на просвет;
 *  • eye   — глаз: радужка, зрачок, лимб, блики;
 *  • solid — клыки, шипы, приманки (вершинный цвет + самосвечение).
 *
 * Координаты модели: нос к +X, спина к +Y, зритель на +Z. Длина тела ≈ 1.
 */

export const SWIM_GLSL = /* glsl */ `
uniform float uPhase;
uniform float uAmp;
uniform float uXNose;
uniform float uLen;
uniform float uWaveK;
uniform vec2  uBendDir;
uniform float uFlap;
uniform float uSpan;
uniform float uSway;

vec3 swimBend(vec3 p, inout vec3 n) {
  vec3 q = p;
  if (uFlap > 0.0) {
    // скаты и крыловидные: взмах «крыльев», вид сверху
    float w = clamp(abs(p.y) / max(uSpan, 0.001), 0.0, 1.0);
    float f = sin(uPhase * 0.9 - (uXNose - p.x) * 2.6) * uFlap;
    q.z += f * w * w * uSpan * 0.55;
    q.y *= 1.0 - 0.15 * abs(f) * w;
    float slope = 1.1 * f * w;
    n = normalize(vec3(n.x, n.y - sign(p.y) * slope * n.z, n.z + sign(p.y) * slope * n.y * 0.0));
    return q;
  }
  float k = clamp((uXNose - p.x) / uLen, 0.0, 1.0);
  float env = 0.10 + 0.90 * k * k;
  float ph = uPhase - k * uWaveK;
  float s = sin(ph);
  float d = uAmp * env * s;
  float dd = uAmp * (1.8 * k * s - env * uWaveK * cos(ph)) * (-1.0 / uLen);
  q.y += d * uBendDir.x;
  q.z += d * uBendDir.y;
  n = normalize(vec3(n.x - dd * (uBendDir.x * n.y + uBendDir.y * n.z), n.y, n.z));
  return q;
}
`;

export const FRAG_COMMON = /* glsl */ `
uniform float uDeep;
uniform vec3  uDeepCol;
uniform vec4  uSil;
uniform float uDetail;
uniform float uTime;

float h21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
vec2 h22(vec2 p) {
  float n = h21(p);
  return vec2(n, h21(p + n + 17.3));
}
// клеточный шум: x = F1, y = F2, z = случайное число ячейки
vec3 cell(vec2 p) {
  vec2 ip = floor(p);
  vec2 fp = fract(p);
  float f1 = 9.0, f2 = 9.0, id = 0.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = h22(ip + g);
      vec2 r = g + o - fp;
      float d = dot(r, r);
      if (d < f1) { f2 = f1; f1 = d; id = h21(ip + g + 7.7); }
      else if (d < f2) { f2 = d; }
    }
  }
  return vec3(sqrt(f1), sqrt(f2), id);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}

const vec3 LKEY = vec3(-0.27, 0.80, 0.54);

vec3 shadeSkin(vec3 alb, vec3 N, vec3 V, float metal) {
  vec3 Ld = normalize(LKEY);
  float wrap = clamp(dot(N, Ld) * 0.5 + 0.5, 0.0, 1.0);
  float diff = wrap * wrap;
  vec3 amb = mix(vec3(0.34, 0.43, 0.54), vec3(0.96, 0.99, 1.0), N.y * 0.5 + 0.5);
  vec3 lit = alb * (amb * 0.72 + vec3(1.0, 0.97, 0.9) * diff * 0.58);
  vec3 H = normalize(Ld + V);
  float nh = max(dot(N, H), 0.0);
  float spec = pow(nh, 80.0) * (0.22 + metal * 0.8) + pow(nh, 10.0) * 0.07 * (0.4 + metal);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);
  vec3 rimC = mix(alb, vec3(0.62, 0.86, 1.0), 0.55);
  lit += rimC * fres * (0.16 + 0.3 * metal) * (0.45 + 0.55 * (N.y * 0.5 + 0.5));
  lit += vec3(1.0, 0.98, 0.94) * spec;
  return lit;
}

vec3 deepMix(vec3 c) { return mix(c, uDeepCol, uDeep); }
`;

/* ───────────────────────── тело ───────────────────────── */

export const BODY_VERT = /* glsl */ `
${SWIM_GLSL}
attribute vec4 aBody;
varying vec4 vBody;
varying vec3 vPos;
varying vec3 vNo;
varying vec3 vN;
varying vec3 vVP;
void main() {
  vec3 p = position;
  vec3 n = normal;
  vBody = aBody;
  vPos = p;
  vNo = n;
  vec3 q = swimBend(p, n);
  if (aBody.w > 0.0) {
    float sw = aBody.w * uSway;
    q.y += sin(uPhase * 1.3 + p.x * 12.0 + p.z * 9.0) * sw;
    q.z += cos(uPhase * 1.1 + p.x * 10.0 + p.y * 8.0) * sw * 0.8;
  }
  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  vVP = mv.xyz;
  vN = normalize(normalMatrix * n);
  gl_Position = projectionMatrix * mv;
}
`;

export const BODY_FRAG = /* glsl */ `
${FRAG_COMMON}
uniform vec3 uBack;
uniform vec3 uBody;
uniform vec3 uBelly;
uniform vec3 uPat;
uniform vec3 uAccent;
uniform vec4 uPatA;   // тип, плотность, масштаб, зерно
uniform vec4 uSkinA;  // размер чешуи, серебро, металл, искры
uniform vec4 uHeadA;  // x жаберной крышки, изгиб, режим боковой линии, ey линии
uniform vec4 uMouth;  // x носа, x угла, y носа, y угла
uniform vec4 uMouthB; // губы, толщина
uniform vec4 uEyeS;   // x глаза, y глаза, радиус, x крышки
uniform vec4 uSpotA;
uniform vec4 uSpotB;
uniform vec4 uBand;   // x0, x1, сила, шрамы
uniform vec4 uGlowC;  // цвет, сила
uniform vec4 uGillS;  // x первой щели, шаг, число, зарезервировано
uniform vec4 uFlags;  // x: кожа-дермальная, y: 1 — рыба плоская/скат, z: рисовать «светлый низ»

varying vec4 vBody;
varying vec3 vPos;
varying vec3 vNo;
varying vec3 vN;
varying vec3 vVP;

vec3 applySpot(vec3 col, vec4 sp, float side) {
  if (sp.z <= 0.0) return col;
  vec2 d = vec2(vPos.x - sp.x, vPos.y - sp.y) / vec2(sp.z, sp.z * 0.84);
  float r = length(d);
  float kind = sp.w;
  if (kind < 1.5) {
    // боковое пятно с светлым кольцом (солнечник)
    float core = 1.0 - smoothstep(0.62, 0.82, r);
    float ring = smoothstep(0.78, 0.92, r) * (1.0 - smoothstep(1.02, 1.2, r));
    col = mix(col, uBack * 0.22, core * 0.92 * side);
    col = mix(col, mix(uBelly, vec3(1.0), 0.5), ring * 0.9 * side);
  } else if (kind < 2.5) {
    // тёмное плечевое пятно (пикша)
    col = mix(col, uBack * 0.3, (1.0 - smoothstep(0.55, 1.0, r)) * 0.88 * side);
  } else if (kind < 3.5) {
    // золотистое пятно на жаберной крышке
    col = mix(col, vec3(1.0, 0.8, 0.28), (1.0 - smoothstep(0.5, 1.0, r)) * 0.8 * side);
  } else {
    // хвостовой глазок: тёмное ядро и яркий ободок
    float core = 1.0 - smoothstep(0.5, 0.7, r);
    float ring = smoothstep(0.66, 0.85, r) * (1.0 - smoothstep(0.95, 1.12, r));
    col = mix(col, uBack * 0.18, core * 0.95 * side);
    col = mix(col, mix(uAccent, vec3(1.0), 0.45), ring * 0.9 * side);
  }
  return col;
}

void main() {
  if (uSil.w > 0.5) { gl_FragColor = vec4(uSil.rgb, 1.0); return; }

  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(-vVP);
  float X = vPos.x;
  float Y = vPos.y;
  float ey = vBody.y;
  float s = vBody.z;
  float hv = ey * 0.5 + 0.5;
  float flank = smoothstep(0.0, 0.45, abs(vNo.z));
  float side = smoothstep(0.1, 0.5, vNo.z);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 2.0);

  // противотень: тёмная спина → тело → светлое брюхо
  vec3 col = mix(uBelly, uBody, smoothstep(0.10, 0.46, hv));
  col = mix(col, uBack, smoothstep(0.54, 0.96, hv));

  float bellyMask = smoothstep(-0.96, -0.55, ey);
  float headK = 1.0 - 0.5 * smoothstep(uEyeS.w - 0.05, uEyeS.w + 0.02, X);
  float ptype = uPatA.x;
  float dens = uPatA.y;
  float pscale = uPatA.z;
  float seed = uPatA.w;

  // ─── узор ───
  vec3 pc = uPat;
  float pa = 0.0;
  if (ptype > 0.5 && ptype < 1.5) {
    vec3 c = cell(vec2(X + seed, s) / (0.085 * pscale));
    float keep = step(c.z, 0.30 + 0.28 * dens);
    float rad = 0.13 + 0.2 * fract(c.z * 13.7);
    pa = keep * (1.0 - smoothstep(rad * 0.7, rad, c.x));
    float halo = keep * (1.0 - smoothstep(rad, rad * 1.7, c.x));
    col = mix(col, mix(col, uBelly, 0.5), halo * 0.35 * bellyMask * (1.0 - pa) * step(0.5, fract(c.z * 3.1)) * uFlags.w);
    if (uFlags.w < 0.5) pc = uPat;
    else pc = mix(uPat, uAccent, step(0.66, fract(c.z * 7.3)));
  } else if (ptype > 1.5 && ptype < 2.5) {
    float lv0 = dens > 1.05 ? -0.38 : -0.26;
    float stp = dens > 1.05 ? 0.24 : 0.24;
    for (int i = 0; i < 4; i++) {
      if (i == 3 && dens <= 1.05) break;
      float lv = lv0 + float(i) * stp + sin(X * 9.0 + float(i) * 1.7) * 0.02;
      float w = 0.065 * pscale;
      pa = max(pa, 1.0 - smoothstep(w * 0.55, w, abs(ey - lv)));
    }
    pa *= smoothstep(-0.34, 0.0, X + 0.34) * smoothstep(uEyeS.w + 0.02, uEyeS.w - 0.06, X);
  } else if (ptype > 2.5 && ptype < 3.5) {
    float nb = dens > 1.1 ? 6.0 : 5.0;
    for (int i = 0; i < 7; i++) {
      if (float(i) >= nb) break;
      float cx = 0.30 - (0.12 + float(i) / (nb - 1.0) * 0.70) * 0.72;
      float wob = sin(ey * 5.0 + float(i) * 1.9) * 0.012 * pscale;
      float w = 0.036 * pscale;
      float v = 1.0 - smoothstep(w * 0.45, w, abs(X - cx + wob));
      v *= 1.0 - smoothstep(0.35, 0.8, -ey);
      pa = max(pa, v);
    }
  } else if (ptype > 4.5 && ptype < 5.5) {
    // костные пластины (кузовок): границы ячеек + точка в центре
    vec3 c = cell(vec2(X, s) / (0.062 * pscale));
    float border = 1.0 - smoothstep(0.02, 0.12, c.y - c.x);
    float dot1 = 1.0 - smoothstep(0.1, 0.19, c.x);
    pa = max(border * 0.85, dot1 * 0.55);
  }
  col = mix(col, pc, clamp(pa * bellyMask * headK, 0.0, 1.0) * 0.9);

  // ─── чешуя ───
  float sc = 0.0;
  if (uSkinA.x > 0.0) {
    float cs = uSkinA.x;
    vec2 q = vec2(X, s) / cs;
    vec2 a = fract(q) - 0.5;
    vec2 b = fract(q + 0.5) - 0.5;
    vec2 g = dot(a, a) < dot(b, b) ? a : b;
    float d = length(g);
    float px = cs * 0.0 + 1.0;
    sc = flank * uDetail * bellyMask * smoothstep(-0.1, 0.25, X + 0.38);
    float crease = smoothstep(0.30, 0.56, d);
    float rear = 0.55 + 0.45 * smoothstep(0.2, -0.35, g.x);
    float hl = smoothstep(0.40, 0.0, d);
    col *= 1.0 - crease * 0.21 * rear * sc * px;
    col += hl * (0.05 + uSkinA.z * 0.07) * sc;
    N = normalize(N + vec3(-g.x * 0.26, -g.y * 0.12, 0.0) * sc);
  }
  if (uFlags.x > 0.5) {
    // шагрень акулы / бархат кожи
    float n = h21(floor(vec2(X, s) * 260.0));
    col *= 0.95 + 0.1 * n * uDetail;
  }

  // ─── серебро / перламутр ───
  float silver = uSkinA.y;
  if (silver > 0.0) {
    float band = smoothstep(0.10, 0.34, hv) * (1.0 - smoothstep(0.50, 0.74, hv));
    vec3 th = 0.5 + 0.5 * cos(6.2832 * (fres * 0.9 + X * 1.35 + vec3(0.0, 0.33, 0.67)));
    vec3 sheen = mix(mix(uBelly, vec3(1.0), 0.35), th, 0.34);
    col = mix(col, sheen, band * silver * 0.5 * flank);
  }

  // ─── боковая линия ───
  if (uHeadA.z > 0.5 && uHeadA.z < 1.5) {
    float ll = (1.0 - smoothstep(0.015, 0.05, abs(ey - uHeadA.w)));
    ll *= smoothstep(uHeadA.x - 0.01, uHeadA.x - 0.05, X) * smoothstep(-0.40, -0.32, X);
    float dots = 0.65 + 0.35 * step(0.35, fract(X * 64.0));
    col *= 1.0 - 0.24 * ll * dots * flank * uDetail;
  } else if (uHeadA.z > 1.5) {
    // костные щитки ставриды: ряд пластин на хвостовой половине
    float m = (1.0 - smoothstep(0.05, 0.12, abs(ey - uHeadA.w)));
    m *= smoothstep(-0.38, -0.3, X) * smoothstep(0.02, -0.04, X);
    float pl = step(fract(X * 46.0), 0.62);
    col = mix(col, mix(uBack, vec3(0.9), 0.15), m * pl * 0.62 * flank);
    float ll = (1.0 - smoothstep(0.015, 0.05, abs(ey - uHeadA.w)));
    ll *= smoothstep(uHeadA.x - 0.01, uHeadA.x - 0.05, X) * smoothstep(-0.40, -0.32, X);
    col *= 1.0 - 0.2 * ll * flank;
  }

  // ─── жаберная крышка ───
  if (uHeadA.x > -5.0 && uHeadA.x < 5.0 && uHeadA.y > 0.0) {
    float xg = uHeadA.x - uHeadA.y * (1.0 - ey * ey);
    float dg = X - xg;
    float edge = (1.0 - smoothstep(0.0025, 0.0075, abs(dg))) * (1.0 - smoothstep(0.74, 0.92, abs(ey))) * flank;
    float catchL = (1.0 - smoothstep(0.003, 0.009, abs(dg - 0.011))) * (1.0 - smoothstep(0.7, 0.9, abs(ey))) * flank;
    col *= 1.0 - 0.46 * edge;
    col += vec3(0.16) * catchL * (1.0 - edge);
    // скула: лёгкий блик на крышке и тень за ней
    float cover = smoothstep(0.0, 0.03, dg) * (1.0 - smoothstep(0.03, 0.11, dg)) * flank;
    col += vec3(0.05, 0.05, 0.045) * cover;
    float behind = smoothstep(0.0, -0.05, dg) * (1.0 - smoothstep(-0.05, -0.12, dg));
    col *= 1.0 - 0.07 * behind * flank;
  }

  // ─── жаберные щели акул ───
  if (uGillS.z > 0.5) {
    for (int i = 0; i < 7; i++) {
      if (float(i) >= uGillS.z) break;
      float xi = uGillS.x - float(i) * uGillS.y + ey * 0.012;
      float m = (1.0 - smoothstep(0.0025, 0.0065, abs(X - xi))) * smoothstep(-0.55, -0.2, ey) * (1.0 - smoothstep(0.45, 0.7, ey));
      col *= 1.0 - 0.55 * m * flank;
    }
  }

  // ─── рот ───
  if (uMouth.x - uMouth.y > 0.001) {
    float u = clamp((uMouth.x - X) / (uMouth.x - uMouth.y), 0.0, 1.0);
    float ym = mix(uMouth.z, uMouth.w, pow(u, 1.6));
    float dm = abs(Y - ym);
    float inr = smoothstep(uMouth.y - 0.004, uMouth.y + 0.003, X) * smoothstep(uMouth.x + 0.006, uMouth.x - 0.002, X);
    float th = uMouthB.y;
    float mm = (1.0 - smoothstep(th * 0.45, th * 1.2, dm)) * inr * side;
    col = mix(col, vec3(0.04, 0.025, 0.025), mm * 0.9);
    if (uMouthB.x > 0.5) {
      float lip = (1.0 - smoothstep(th * 1.1, th * 3.3, dm)) * inr * side * (1.0 - mm);
      col = mix(col, col * vec3(1.08, 0.82, 0.82) + 0.04, lip * 0.55);
    }
  }

  // ─── впадина глаза ───
  {
    float de = length(vec2(X - uEyeS.x, Y - uEyeS.y)) / max(uEyeS.z, 0.001);
    float sock = (1.0 - smoothstep(1.1, 2.0, de)) * side;
    col *= 1.0 - 0.34 * sock;
  }

  // ─── пятна (ocelli) ───
  col = applySpot(col, uSpotA, flank);
  col = applySpot(col, uSpotB, flank);

  // ─── поперечное кольцо хвостового стебля ───
  if (uBand.z > 0.0) {
    float b = smoothstep(uBand.x - 0.006, uBand.x + 0.006, X) * (1.0 - smoothstep(uBand.y - 0.006, uBand.y + 0.006, X));
    col = mix(col, uBack * 0.42, b * uBand.z);
  }
  // ─── шрамы ───
  if (uBand.w > 0.5) {
    float m = 0.0;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float cx = 0.12 - fi * 0.17;
      float cy = 0.015 - fi * 0.01;
      float dx = X - cx;
      float line = abs((Y - cy) - dx * (0.9 + fi * 0.2) * 0.6 - sin(dx * 90.0) * 0.003);
      float inr = (1.0 - smoothstep(0.045, 0.07, abs(dx)));
      m = max(m, (1.0 - smoothstep(0.0016, 0.0042, line)) * inr);
    }
    col = mix(col, vec3(0.96, 0.78, 0.74), m * 0.8 * flank);
  }

  // ─── искры золотой мутации ───
  if (uSkinA.w > 0.0) {
    float sp = h21(floor(vec2(X, s) * 170.0) + floor(uTime * 2.5));
    col += vec3(1.0, 0.95, 0.7) * pow(sp, 34.0) * 3.2 * uSkinA.w * flank * uDetail;
  }

  N = normalize(N);
  vec3 lit = shadeSkin(col, N, V, uSkinA.z);

  // ─── свечение: фотофоры по брюху ───
  if (uGlowC.w > 0.0) {
    vec2 pp = vec2((fract(X * 20.0) - 0.5) * 0.05, (ey + 0.56) * 0.1);
    float dotg = 1.0 - smoothstep(0.005, 0.0125, length(pp));
    dotg *= smoothstep(-0.34, -0.22, X) * smoothstep(0.38, 0.26, X) * side;
    float pulse = 0.7 + 0.3 * sin(uTime * 2.0 + floor(X * 20.0) * 1.3);
    lit += uGlowC.rgb * (dotg * pulse * 1.4 + 0.04) * uGlowC.w;
  }

  gl_FragColor = vec4(deepMix(lit), 1.0);
}
`;

/* ───────────────────────── плавники ───────────────────────── */

export const FIN_VERT = /* glsl */ `
${SWIM_GLSL}
attribute vec4 aFin;   // u вдоль основания, r от основания к краю, число лучей, тип
attribute vec3 aSway;  // сила колебания, зерно, зарезервировано
varying vec4 vFin;
varying vec3 vN;
varying vec3 vVP;
void main() {
  vec3 p = position;
  vec3 n = normal;
  vFin = aFin;
  vec3 q = swimBend(p, n);
  if (aSway.x > 0.0) {
    float ph = uPhase * 1.7 + aSway.y * 6.2832 + aFin.y * 2.4;
    q.z += sin(ph) * aSway.x;
    q.y += cos(ph * 0.9) * aSway.x * 0.35;
  }
  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  vVP = mv.xyz;
  vN = normalize(normalMatrix * n);
  gl_Position = projectionMatrix * mv;
}
`;

export const FIN_FRAG = /* glsl */ `
${FRAG_COMMON}
uniform vec3 uFinCol;
uniform vec3 uFinTip;
uniform vec3 uEdge;
uniform vec4 uFinA;   // прозрачность основы, сила лучей, сила каймы, зарезервировано
varying vec4 vFin;
varying vec3 vN;
varying vec3 vVP;
void main() {
  if (uSil.w > 0.5) { gl_FragColor = vec4(uSil.rgb, 1.0); return; }
  float u = vFin.x;
  float r = vFin.y;
  float rays = vFin.z;
  float kind = vFin.w;
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(-vVP);

  float f = fract(u * rays);
  float dl = min(f, 1.0 - f);
  float w = 0.17 + 0.12 * r;
  float ray = (1.0 - smoothstep(0.0, w, dl)) * uDetail;
  float spiny = step(0.5, kind) * step(kind, 1.5);
  float fleshy = step(3.5, kind);

  vec3 base = mix(uFinCol, uFinTip, smoothstep(0.0, 1.0, r) * 0.55);
  vec3 col = mix(base, base * 0.52, ray * uFinA.y);
  col = mix(col, uFinCol * 0.35, spiny * ray * 0.5);
  float edge = smoothstep(0.9, 0.995, r);
  col = mix(col, uEdge, edge * uFinA.z);

  vec3 Ld = normalize(LKEY);
  float nl = abs(dot(N, Ld));
  col *= 0.58 + 0.55 * nl;
  float back = pow(1.0 - abs(dot(N, V)), 2.0);
  col += uFinTip * 0.32 * back * (0.4 + 0.6 * nl);
  col += vec3(1.0, 0.98, 0.94) * pow(max(dot(N, normalize(Ld + V)), 0.0), 40.0) * 0.1;

  float alpha = uFinA.x * mix(0.58, 1.0, ray) * (1.0 - 0.46 * r * r);
  alpha = max(alpha, 1.0 - smoothstep(0.0, 0.14, r));
  alpha = mix(alpha, 0.98, fleshy);
  alpha *= 1.0 - 0.7 * smoothstep(0.985, 1.0, r) * (1.0 - fleshy);
  gl_FragColor = vec4(deepMix(col), clamp(alpha, 0.0, 1.0));
}
`;

/* ───────────────────────── глаз ───────────────────────── */

export const EYE_VERT = /* glsl */ `
${SWIM_GLSL}
attribute vec3 aEye;
varying vec3 vL;
varying vec3 vN;
varying vec3 vVP;
void main() {
  vec3 p = position;
  vec3 n = normal;
  vL = aEye;
  vec3 q = swimBend(p, n);
  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  vVP = mv.xyz;
  vN = normalize(normalMatrix * n);
  gl_Position = projectionMatrix * mv;
}
`;

export const EYE_FRAG = /* glsl */ `
${FRAG_COMMON}
uniform vec3 uIris;
uniform vec3 uPupil;
uniform vec3 uSkin;
uniform vec4 uEyeA;  // зрачок: x радиус, y вытянутость по вертикали, z: режим (0 круг, 1 щель), w: радиус радужки
varying vec3 vL;
varying vec3 vN;
varying vec3 vVP;
void main() {
  if (uSil.w > 0.5) { gl_FragColor = vec4(uSil.rgb, 1.0); return; }
  vec3 N = normalize(vN);
  vec3 V = normalize(-vVP);
  vec3 l = normalize(vL);
  float rho = acos(clamp(l.z, -1.0, 1.0)) / 1.5708;   // 0 в центре, 1 на краю полусферы
  float irisR = uEyeA.w;
  vec2 pv = l.xy * vec2(1.0, uEyeA.y);
  float pr = length(pv) / 1.5708 * 1.35;
  float pupilR = uEyeA.x * irisR;
  vec3 col;
  // склера / веко: цвет кожи с тёмным лимбом
  vec3 sclera = mix(uSkin, vec3(0.92, 0.9, 0.82), 0.25) * 0.8;
  float ang = atan(l.y, l.x);
  float streak = 0.82 + 0.18 * sin(ang * 26.0 + rho * 9.0);
  vec3 iris = mix(uIris * 1.25, uIris * 0.55, smoothstep(0.1, irisR, rho)) * streak;
  iris = mix(iris, mix(uIris, vec3(1.0, 0.92, 0.7), 0.5), smoothstep(pupilR, pupilR + 0.12, rho) * (1.0 - smoothstep(pupilR + 0.12, pupilR + 0.35, rho)) * 0.35);
  col = mix(iris, sclera, smoothstep(irisR - 0.04, irisR + 0.06, rho));
  float limbus = smoothstep(irisR - 0.1, irisR, rho) * (1.0 - smoothstep(irisR, irisR + 0.12, rho));
  col = mix(col, vec3(0.02), limbus * 0.75);
  float pup = 1.0 - smoothstep(pupilR - 0.025, pupilR + 0.03, uEyeA.z > 0.5 ? length(vec2(pv.x * 2.6, pv.y)) / 1.5708 * 1.35 : pr);
  col = mix(col, uPupil, pup);
  // веко — плавный переход в кожу
  col = mix(col, uSkin * 0.7, smoothstep(0.82, 1.0, rho));

  vec3 Ld = normalize(LKEY);
  float diff = clamp(dot(N, Ld) * 0.5 + 0.5, 0.0, 1.0);
  col *= 0.62 + 0.55 * diff;
  // стеклянный блик
  vec3 H = normalize(Ld + V);
  float nh = max(dot(N, H), 0.0);
  col += vec3(1.0) * pow(nh, 140.0) * 1.6 + vec3(0.9, 0.96, 1.0) * pow(nh, 22.0) * 0.12;
  vec3 L2 = normalize(vec3(0.5, -0.35, 0.8));
  col += vec3(0.7, 0.85, 1.0) * pow(max(dot(N, normalize(L2 + V)), 0.0), 120.0) * 0.4;
  gl_FragColor = vec4(deepMix(col), 1.0);
}
`;

/* ───────────────────────── твёрдые детали ───────────────────────── */

export const SOLID_VERT = /* glsl */ `
${SWIM_GLSL}
attribute vec4 aSolid;
varying vec4 vSolid;
varying vec3 vN;
varying vec3 vVP;
void main() {
  vec3 p = position;
  vec3 n = normal;
  vSolid = aSolid;
  vec3 q = swimBend(p, n);
  vec4 mv = modelViewMatrix * vec4(q, 1.0);
  vVP = mv.xyz;
  vN = normalize(normalMatrix * n);
  gl_Position = projectionMatrix * mv;
}
`;

export const SOLID_FRAG = /* glsl */ `
${FRAG_COMMON}
varying vec4 vSolid;
varying vec3 vN;
varying vec3 vVP;
void main() {
  if (uSil.w > 0.5) { gl_FragColor = vec4(uSil.rgb, 1.0); return; }
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(-vVP);
  vec3 lit = shadeSkin(vSolid.rgb, N, V, 0.2);
  float pulse = 0.8 + 0.2 * sin(uTime * 2.4);
  lit = mix(lit, vSolid.rgb * 1.25 + vec3(0.25), clamp(vSolid.w, 0.0, 1.0) * pulse);
  gl_FragColor = vec4(deepMix(lit), 1.0);
}
`;

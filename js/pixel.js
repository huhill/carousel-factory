// 픽셀아트 그림: 받은 그림을 일정한 격자로 다시 찍어, 모든 장의 픽셀 한 칸 크기를 똑같이 맞춥니다.
// 어떤 그림이 픽셀아트인지는 이미지 객체에 붙여 기억합니다 (되돌리기·보관함에서도 따라감).

const marked = new WeakSet();
export const isPixel = (img) => Boolean(img) && marked.has(img);
export const markPixel = (img) => { if (img) marked.add(img); };

const CELL = 8;      // 1080px 카드에서 픽셀 한 칸 (가로 135칸)
const COLORS = 24;   // 그림 한 장에 쓰는 색 수
const SAMPLE = 4;    // 한 칸을 4×4 로 살펴 가장 많은 색을 고름

/** 카드 크기에 맞는 픽셀 한 칸 (정수) */
export const pixelCell = (s) => Math.max(2, Math.round(CELL * s));

const key15 = (r, g, b) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
const dist = (a, r, g, b) => 2 * (a[0] - r) ** 2 + 4 * (a[1] - g) ** 2 + 3 * (a[2] - b) ** 2;

const palettes = new WeakMap();
/** 그림에서 대표 색을 뽑음. 그림마다 한 번만 계산해서 옮기거나 확대해도 색이 흔들리지 않음 */
function paletteOf(img) {
  if (palettes.has(img)) return palettes.get(img);
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingEnabled = false;
  g.drawImage(img, 0, 0, size, size);
  const px = g.getImageData(0, 0, size, size).data;
  const buckets = new Map();
  for (let i = 0; i < px.length; i += 4) {
    const k = key15(px[i], px[i + 1], px[i + 2]);
    const b = buckets.get(k) ?? { n: 0, r: 0, g: 0, b: 0 };
    b.n += 1;
    b.r += px[i];
    b.g += px[i + 1];
    b.b += px[i + 2];
    buckets.set(k, b);
  }
  // 많이 쓰인 색부터, 이미 고른 색과 멀수록 먼저 (작은 포인트 색도 살아남게)
  const list = [...buckets.values()].filter((b) => b.n > 3 || buckets.size < 64)
    .map((b) => ({ rgb: [b.r / b.n, b.g / b.n, b.b / b.n].map(Math.round), w: Math.sqrt(b.n), d: Infinity }));
  const colors = [];
  let pick = list.reduce((a, b) => (!a || b.w > a.w ? b : a), null);
  while (pick && colors.length < COLORS) {
    colors.push(pick.rgb);
    let next = null;
    for (const it of list) {
      it.d = Math.min(it.d, dist(pick.rgb, ...it.rgb));
      if (it.d > 900 && (!next || it.w * it.d > next.w * next.d)) next = it;
    }
    pick = next;
  }
  const result = { colors, near: new Map() };
  palettes.set(img, result);
  return result;
}

function nearest(pal, r, g, b) {
  const k = key15(r, g, b);
  let hit = pal.near.get(k);
  if (!hit) {
    let best = Infinity;
    for (const c of pal.colors) {
      const d = dist(c, r, g, b);
      if (d < best) { best = d; hit = c; }
    }
    pal.near.set(k, hit);
  }
  return hit;
}

// ── AI 가 그린 픽셀 칸 찾기 ──────────────────────
// AI 그림의 칸은 크기가 제각각이고 조금씩 밀려 있어서, 칸 경계를 따라가며 원래 픽셀 그림(한 칸 = 1픽셀)을 되살림

/** 이웃한 줄끼리 색이 얼마나 달라지는지 (칸 경계에서 커짐) */
function edgeEnergy(px, W, H, vertical) {
  const n = vertical ? H : W;
  const m = vertical ? W : H;
  const e = new Float64Array(n);
  const stepN = (vertical ? W : 1) * 4;
  const stepM = (vertical ? 1 : W) * 4;
  for (let a = 1; a < n; a++) {
    let sum = 0;
    for (let b = 0; b < m; b += 2) {
      const i = a * stepN + b * stepM;
      const j = i - stepN;
      const d = Math.abs(px[i] - px[j]) + Math.abs(px[i + 1] - px[j + 1]) + Math.abs(px[i + 2] - px[j + 2]);
      if (d > 40) sum += d;
    }
    e[a] = sum;
  }
  return e;
}

/** 칸 크기가 p 일 때 경계가 얼마나 잘 맞는지 (0 = 우연 수준, 1 = 완벽). 조금씩 밀려도 되게 구간을 나눠 봄 */
function periodScore(e, p) {
  const span = Math.max(p * 10, 160);
  let hit = 0;
  let all = 0;
  for (let from = 1; from + span <= e.length; from += span) {
    let total = 0;
    for (let i = from; i < from + span; i++) total += e[i];
    if (!total) continue;
    let best = 0;
    for (let phase = 0; phase < p; phase += 0.5) {
      let sum = 0;
      for (let x = from + phase; x < from + span - 1; x += p) {
        const i = Math.round(x);
        sum += e[i] + (e[i - 1] + (e[i + 1] ?? 0)) * 0.5;
      }
      best = Math.max(best, sum);
    }
    hit += best;
    all += total;
  }
  return all ? hit / all - 2 / p : 0; // 우연히 맞는 몫(2/p)은 뺌
}

/** 경계 줄 위치들: p 간격으로 가되 근처에서 가장 뚜렷한 경계에 맞춤 */
function gridLines(e, p) {
  let start = 0;
  let best = -1;
  for (let phase = 0; phase < p; phase += 0.5) {
    let sum = 0;
    for (let x = phase, k = 0; x < e.length && k < 24; x += p, k++) sum += e[Math.round(x)] ?? 0;
    if (sum > best) { best = sum; start = phase; }
  }
  const strong = e.reduce((a, b) => a + b, 0) / e.length * 1.5;
  const reach = Math.max(1, Math.floor(p * 0.25));
  const lines = [start];
  for (let x = start + p; x < e.length; x += p) {
    let at = x;
    let top = strong;
    for (let i = Math.round(x) - reach; i <= Math.round(x) + reach; i++) if ((e[i] ?? 0) > top) { top = e[i]; at = i; }
    x += (at - x) * 0.6;
    lines.push(x);
  }
  if (lines[0] > p * 0.5) lines.unshift(0);
  if (e.length - lines[lines.length - 1] > p * 0.5) lines.push(e.length);
  return lines;
}

const sprites = new WeakMap();
/** 되살린 픽셀 그림 { cols, rows, px } · 칸을 못 찾으면 null */
export function spriteOf(img) {
  if (sprites.has(img)) return sprites.get(img);
  sprites.set(img, null);
  const W = img.naturalWidth || img.width;
  const H = img.naturalHeight || img.height;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, W, H).data;
  const ex = edgeEnergy(px, W, H, false);
  const ey = edgeEnergy(px, W, H, true);
  const scores = [];
  for (let p = 4; p <= 32; p += 0.25) scores.push({ p, v: periodScore(ex, p) + periodScore(ey, p) });
  // 2배 크기는 경계를 절반 놓치고, 절반 크기는 우연히 맞는 몫이 커서 점수가 낮음 → 가장 높은 것이 한 칸
  const top = scores.reduce((a, b) => (b.v > a.v ? b : a));
  if (top.v < 0.5) return null;
  const xs = gridLines(ex, top.p);
  const ys = gridLines(ey, top.p);
  const pal = paletteOf(img);
  const cols = xs.length - 1;
  const rows = ys.length - 1;
  const out = new Uint8ClampedArray(cols * rows * 4);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      // 칸 가운데쪽만 봄 (경계는 흐릿함)
      const seen = new Map();
      let best = pal.colors[0];
      let most = 0;
      for (let j = 1; j < 6; j++) {
        const sy = Math.min(H - 1, Math.floor(ys[y] + (ys[y + 1] - ys[y]) * (0.14 + j * 0.12)));
        for (let k = 1; k < 6; k++) {
          const sx = Math.min(W - 1, Math.floor(xs[x] + (xs[x + 1] - xs[x]) * (0.14 + k * 0.12)));
          const i = (sy * W + sx) * 4;
          const col = nearest(pal, px[i], px[i + 1], px[i + 2]);
          const n = (seen.get(col) ?? 0) + 1;
          seen.set(col, n);
          if (n > most) { most = n; best = col; }
        }
      }
      out.set([...best, 255], (y * cols + x) * 4);
    }
  }
  const sprite = { cols, rows, px: out, period: top.p, score: top.v };
  sprites.set(img, sprite);
  return sprite;
}

/**
 * 되살린 픽셀 하나를 카드의 한 칸에 그대로 찍을 수 있는지.
 * 그림이 자리보다 조금 작으면 가장자리 색을 늘려 채우고, 너무 작거나 크면 null (크기를 맞춰 다시 찍음)
 */
export function nativeFit(img, w, h, cell, zoom) {
  if (Math.abs(zoom - 1) > 0.01) return null;
  let sprite = null;
  try { sprite = spriteOf(img); } catch { return null; }
  if (!sprite) return null;
  const cover = Math.min(sprite.cols / (w / cell), sprite.rows / (h / cell));
  return cover >= 0.65 && cover <= 1.4 ? sprite : null;
}

function nativeGrid(sprite, cols, rows, focus) {
  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const out = canvas.getContext('2d');
  const data = out.createImageData(cols, rows);
  const ox = Math.round((cols - sprite.cols) * focus.x);
  const oy = Math.round((rows - sprite.rows) * focus.y);
  const clamp = (v, max) => Math.min(max - 1, Math.max(0, v));
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = (clamp(y - oy, sprite.rows) * sprite.cols + clamp(x - ox, sprite.cols)) * 4;
      data.data.set(sprite.px.subarray(i, i + 4), (y * cols + x) * 4);
    }
  }
  out.putImageData(data, 0, 0);
  return canvas;
}

const cache = new WeakMap(); // 그림 → 마지막 결과 (릴스처럼 같은 그림을 여러 번 그릴 때)

/**
 * w×h 영역을 cell 크기 격자로 찍은 작은 그림(한 칸 = 1픽셀)
 * paint(ctx): 그 영역의 원래 모습을 0,0 기준 w×h 로 그리는 함수. id: 배치가 같은지 비교하는 글자
 */
export function pixelGrid(img, { w, h, cell, id, paint, native = null, focus = null }) {
  const key = `${w}|${h}|${cell}|${id}`;
  const last = cache.get(img);
  if (last?.key === key) return last.canvas;
  const cols = Math.ceil(w / cell);
  const rows = Math.ceil(h / cell);
  if (native) {
    const canvas = nativeGrid(native, cols, rows, { x: focus?.x ?? 0.5, y: focus?.y ?? 0.5 });
    cache.set(img, { key, canvas });
    return canvas;
  }
  const src = document.createElement('canvas');
  src.width = cols * SAMPLE;
  src.height = rows * SAMPLE;
  const sc = src.getContext('2d', { willReadFrequently: true });
  sc.imageSmoothingEnabled = false;
  sc.scale(SAMPLE / cell, SAMPLE / cell);
  paint(sc);
  const px = sc.getImageData(0, 0, src.width, src.height).data;
  const pal = paletteOf(img);
  const canvas = document.createElement('canvas');
  canvas.width = cols;
  canvas.height = rows;
  const out = canvas.getContext('2d');
  const data = out.createImageData(cols, rows);
  const seen = new Map();
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      seen.clear();
      let best = pal.colors[0];
      let most = 0;
      for (let j = 0; j < SAMPLE; j++) {
        let i = ((y * SAMPLE + j) * src.width + x * SAMPLE) * 4;
        for (let k = 0; k < SAMPLE; k++, i += 4) {
          if (px[i + 3] < 128) continue; // 영역 밖
          const c = nearest(pal, px[i], px[i + 1], px[i + 2]);
          const n = (seen.get(c) ?? 0) + 1;
          seen.set(c, n);
          if (n > most) { most = n; best = c; }
        }
      }
      const o = (y * cols + x) * 4;
      [data.data[o], data.data[o + 1], data.data[o + 2]] = best;
      data.data[o + 3] = 255;
    }
  }
  out.putImageData(data, 0, 0);
  cache.set(img, { key, canvas });
  return canvas;
}

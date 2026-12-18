// 콜라주 썸네일: 그림에서 주인공만 오려내고, 하프톤(망점)과 흰 가위 테두리를 입힙니다. 모두 브라우저 안에서 무료로 처리

const MAX_SIDE = 1536;
const sizeOf = (img) => [img.naturalWidth || img.width, img.naturalHeight || img.height];

function canvasOf(w, h, read = false) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return [c, c.getContext('2d', { willReadFrequently: read })];
}

/** 위·왼쪽·오른쪽 가장자리 픽셀 번호 (아래는 주인공이 닿을 수 있어 뺌) */
function borderPixels(w, h) {
  const list = [];
  for (let x = 0; x < w; x += 2) list.push(x, w + x);
  for (let y = 0; y < h * 0.7; y += 2) list.push(y * w, y * w + w - 1);
  return list;
}

const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

/**
 * AI 가 초록 단색 배경에 그린 그림 → 배경을 지운 PNG 주소. 배경이 초록이 아니면 null
 * 고리 안쪽처럼 막힌 곳의 초록도 지우고, 가장자리에 번진 초록은 뺌
 */
export function removeGreen(img) {
  const [w, h] = sizeOf(img);
  const [c, g] = canvasOf(w, h, true);
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, w, h);
  const px = data.data;
  const green = (i) => px[i + 1] - Math.max(px[i], px[i + 2]);
  const border = borderPixels(w, h).map((p) => green(p * 4));
  const key = median(border);
  if (key < 60 || border.filter((v) => v > key * 0.6).length < border.length * 0.7) return null;
  for (let i = 0; i < px.length; i += 4) {
    const k = green(i);
    if (k <= 0) continue;
    px[i + 3] = Math.round(255 * Math.min(1, Math.max(0, (key * 0.72 - k) / (key * 0.3))));
    px[i + 1] = Math.max(px[i], px[i + 2]);
  }
  g.putImageData(data, 0, 0);
  return c.toDataURL('image/png');
}

const alphas = new WeakMap();
/** 투명한 배경이 있는 그림인지 */
export function hasAlpha(img) {
  if (!img) return false;
  if (!alphas.has(img)) {
    let yes = false;
    try {
      const [, g] = canvasOf(64, 64, true);
      g.drawImage(img, 0, 0, 64, 64);
      const px = g.getImageData(0, 0, 64, 64).data;
      let n = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i] < 128) n += 1;
      yes = n > 64 * 64 * 0.04;
    } catch { /* 읽을 수 없으면 불투명으로 봄 */ }
    alphas.set(img, yes);
  }
  return alphas.get(img);
}

/** 가장자리에서 이어진, 배경색과 비슷한 곳을 투명하게. 배경이 단색이 아니면 false */
function clearFlatBackground(px, w, h) {
  const border = borderPixels(w, h);
  const bg = [0, 1, 2].map((k) => median(border.map((p) => px[p * 4 + k])));
  const near = (p) => {
    const i = p * 4;
    return Math.abs(px[i] - bg[0]) + Math.abs(px[i + 1] - bg[1]) + Math.abs(px[i + 2] - bg[2]) < 54;
  };
  const stack = border.filter(near);
  if (stack.length < border.length * 0.88) return false;
  const seen = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) stack.push((h - 1) * w + x);
  while (stack.length) {
    const p = stack.pop();
    if (seen[p] || !near(p)) continue;
    seen[p] = 1;
    px[p * 4 + 3] = 0;
    const x = p % w;
    if (x) stack.push(p - 1);
    if (x < w - 1) stack.push(p + 1);
    if (p >= w) stack.push(p - w);
    if (p < w * (h - 1)) stack.push(p + w);
  }
  return true;
}

/** 초록이 아닌 한 가지 색 배경 → 가장자리에서 이어진 배경을 지운 PNG 주소. 단색이 아니면 null */
export function removeFlat(img) {
  const [w, h] = sizeOf(img);
  const [c, g] = canvasOf(w, h, true);
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, w, h);
  if (!clearFlatBackground(data.data, w, h)) return null;
  g.putImageData(data, 0, 0);
  return c.toDataURL('image/png');
}

const cutouts = new WeakMap();
/** 오린 주인공 { canvas, touchBottom } · 배경이 복잡해 오릴 수 없으면 null. 그림마다 한 번만 계산 */
export function cutoutOf(img) {
  if (!img) return null;
  if (!cutouts.has(img)) {
    let result = null;
    try { result = makeCutout(img); } catch { /* 읽을 수 없는 그림 */ }
    cutouts.set(img, result);
  }
  return cutouts.get(img);
}

function makeCutout(img) {
  const [iw, ih] = sizeOf(img);
  const k = Math.min(1, MAX_SIDE / Math.max(iw, ih));
  const [c, g] = canvasOf(iw * k, ih * k, true);
  const w = c.width;
  const h = c.height;
  g.drawImage(img, 0, 0, w, h);
  const data = g.getImageData(0, 0, w, h);
  const px = data.data;
  if (!hasAlpha(img)) {
    if (!clearFlatBackground(px, w, h)) return null;
    g.putImageData(data, 0, 0);
  }
  // 주인공이 있는 범위 (먼지 같은 점은 무시)
  const cols = new Uint32Array(w);
  const rows = new Uint32Array(h);
  let area = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (px[(y * w + x) * 4 + 3] > 128) { cols[x] += 1; rows[y] += 1; area += 1; }
    }
  }
  if (area < w * h * 0.04 || area > w * h * 0.9) return null;
  const range = (list) => {
    const on = (n) => n > 2;
    return [list.findIndex(on), list.length - 1 - [...list].reverse().findIndex(on)];
  };
  const [x0, x1] = range(cols);
  const [y0, y1] = range(rows);
  const [out, o] = canvasOf(x1 - x0 + 1, y1 - y0 + 1);
  o.drawImage(c, -x0, -y0);
  return { canvas: out, touchBottom: y1 >= h - 4 };
}

/** 흑백 망점으로 바꾸기. 밝기 범위를 넓혀 인쇄물처럼 또렷하게 */
function halftone(px, w, h, pitch) {
  const hist = new Uint32Array(256);
  const gray = new Uint8Array(w * h);
  let n = 0;
  for (let p = 0, i = 0; p < gray.length; p++, i += 4) {
    gray[p] = px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11;
    if (px[i + 3] > 128) { hist[gray[p]] += 1; n += 1; }
  }
  const at = (q) => {
    let sum = 0;
    for (let v = 0; v < 256; v++) { sum += hist[v]; if (sum >= n * q) return v; }
    return 255;
  };
  const lo = at(0.03);
  const span = Math.max(40, at(0.95) - lo);
  const f = (2 * Math.PI) / pitch;
  const cos = Math.cos(0.66) * f;
  const sin = Math.sin(0.66) * f;
  let noise = 7;
  for (let y = 0, p = 0; y < h; y++) {
    for (let x = 0; x < w; x++, p++) {
      const i = p * 4;
      if (!px[i + 3]) continue;
      const v = Math.min(1, Math.max(0, (gray[p] - lo) / span)) ** 0.85;
      const dot = (Math.cos(x * cos + y * sin) + Math.cos(y * cos - x * sin)) / 4 + 0.5;
      noise = (noise * 16807) % 2147483647; // 매번 같은 거친 질감
      const ink = Math.min(1, Math.max(0, ((1 - v) * 1.08 - dot) * 5 + 0.5 + (noise / 2147483647 - 0.5) * 0.2));
      px[i] = 246 - 220 * ink;
      px[i + 1] = 242 - 216 * ink;
      px[i + 2] = 232 - 204 * ink;
    }
  }
}

const stickers = new WeakMap(); // 오린 그림 → 마지막 결과
/** 카드에 붙일 모양: 폭 w 로 맞춘 주인공 + 흰 테두리. 그림은 pad 만큼 안쪽에 있음 */
export function cutoutSticker(cut, { w, border, pitch, color }) {
  const key = [Math.round(w), border, pitch, color].join();
  const last = stickers.get(cut);
  if (last?.key === key) return last;
  const h = (w * cut.canvas.height) / cut.canvas.width;
  const pad = Math.ceil(border + 2);
  const [photo, g] = canvasOf(w + pad * 2, h + pad * 2, true);
  g.imageSmoothingQuality = 'high';
  g.drawImage(cut.canvas, pad, pad, w, h);
  // 테두리: 흰 실루엣을 둥글게 돌려 찍음
  const [white, b] = canvasOf(photo.width, photo.height);
  b.drawImage(photo, 0, 0);
  b.globalCompositeOperation = 'source-in';
  b.fillStyle = '#FFFFFF';
  b.fillRect(0, 0, white.width, white.height);
  const [canvas, o] = canvasOf(photo.width, photo.height);
  for (const r of [border, border * 0.55]) {
    for (let a = 0; a < 32; a++) o.drawImage(white, Math.cos((a * Math.PI) / 16) * r, Math.sin((a * Math.PI) / 16) * r);
  }
  if (!color) {
    const data = g.getImageData(0, 0, photo.width, photo.height);
    halftone(data.data, photo.width, photo.height, pitch);
    g.putImageData(data, 0, 0);
  }
  o.drawImage(photo, 0, 0);
  const result = { key, canvas, pad, w, h };
  stickers.set(cut, result);
  return result;
}

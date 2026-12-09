// 픽셀아트 그림: 받은 그림을 일정한 격자로 다시 찍어, 모든 장의 픽셀 한 칸 크기를 똑같이 맞춥니다.
// 어떤 그림이 픽셀아트인지는 이미지 객체에 붙여 기억합니다 (되돌리기·보관함에서도 따라감).

const marked = new WeakSet();
export const isPixel = (img) => Boolean(img) && marked.has(img);
export const markPixel = (img) => { if (img) marked.add(img); };

const CELL = 5;      // 1080px 카드에서 픽셀 한 칸 (가로 216칸)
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

const cache = new WeakMap(); // 그림 → 마지막 결과 (릴스처럼 같은 그림을 여러 번 그릴 때)

/**
 * w×h 영역을 cell 크기 격자로 찍은 작은 그림(한 칸 = 1픽셀)
 * paint(ctx): 그 영역의 원래 모습을 0,0 기준 w×h 로 그리는 함수. id: 배치가 같은지 비교하는 글자
 */
export function pixelGrid(img, { w, h, cell, id, paint }) {
  const key = `${w}|${h}|${cell}|${id}`;
  const last = cache.get(img);
  if (last?.key === key) return last.canvas;
  const cols = Math.ceil(w / cell);
  const rows = Math.ceil(h / cell);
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

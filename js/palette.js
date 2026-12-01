// 이미지에서 대표 색을 뽑습니다 (무료, 브라우저 안에서 계산).
// 썸네일 색감을 본문 이미지 프롬프트에 글로 넣어 톤을 맞추는 데 씁니다.

const cache = new WeakMap();

/**
 * @param {HTMLImageElement} img
 * @param {number} count 뽑을 색 개수
 * @returns {string[]} '#RRGGBB' 배열 (많이 쓰인 순)
 */
export function extractPalette(img, count = 5) {
  if (cache.has(img)) return cache.get(img);
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, size, size);
  let pixels;
  try {
    pixels = ctx.getImageData(0, 0, size, size).data;
  } catch {
    return []; // 다른 출처 이미지라 읽을 수 없는 경우
  }

  // 채널당 16단계로 묶어서 많이 나온 색 찾기
  const buckets = new Map();
  for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue; // 투명한 부분 제외
    const key = ((pixels[i] >> 4) << 8) | ((pixels[i + 1] >> 4) << 4) | (pixels[i + 2] >> 4);
    const b = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
    b.n += 1;
    b.r += pixels[i];
    b.g += pixels[i + 1];
    b.b += pixels[i + 2];
    buckets.set(key, b);
  }

  const sorted = [...buckets.values()]
    .map((b) => ({ n: b.n, rgb: [b.r / b.n, b.g / b.n, b.b / b.n] }))
    .sort((a, b) => b.n - a.n);

  // 서로 너무 비슷한 색은 건너뛰기
  const picked = [];
  for (const c of sorted) {
    if (picked.every((p) => distance(p, c.rgb) > 48)) picked.push(c.rgb);
    if (picked.length >= count) break;
  }
  const result = picked.map(toHex);
  cache.set(img, result);
  return result;
}

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const toHex = (rgb) => `#${rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()}`;

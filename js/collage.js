// 콜라주 썸네일: 제목을 종이 조각으로 나누고 배치합니다.
// 모양(색·기울기·글꼴·가위질)은 seed 로만 정해져서, 같은 seed 면 언제 그려도 같은 그림이 나옵니다.

import { fontById, fontStack } from './fonts.js?v=20261209100457';

/** 제목 글꼴과 번갈아 쓰는 글꼴 */
export const COLLAGE_FONTS = [fontById('notoserif'), fontById('blackhansans')];

// 조각 종이 색 (형광펜 단어는 포인트 색)
const PAPERS = ['#1D1D1F', '#FFFFFF', '#1F5FA8', '#E9DFC9', '#2F6B4F'];
const BIG = 1.65;  // 한 글자씩 오린 조각의 크기 배율
const MARK = 1.25; // 형광펜 단어의 크기 배율
const MAX_ROWS = 5;
const LONG = 8;    // 이보다 긴 단어는 여러 조각으로 나눔
const ROW_GROW = [1.6, 1.35, 1.15, 1]; // 짧은 줄을 키우는 한도 (차례로 시도)
const ROW_WIDTH = [1, 0.8, 0.62];      // 줄을 나누는 폭 (차례로 시도)

/** seed 와 번호로 정해지는 0~1 난수 생성기 */
export function seeded(seed, n = 0) {
  let a = (Math.imul(seed + 1, 0x9E3779B1) ^ Math.imul(n + 1, 0x85EBCA6B)) >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 아주 긴 단어는 비슷한 길이로 나눔 */
function chunks(text) {
  const list = letters(text);
  if (list.length <= LONG) return [text];
  const size = Math.ceil(list.length / Math.ceil(list.length / LONG));
  return Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size).join(''));
}

/** 한 글자씩 나누기. 문장부호는 혼자 두지 않고 옆 글자에 붙임 */
function letters(text) {
  const chars = typeof Intl !== 'undefined' && Intl.Segmenter
    ? [...new Intl.Segmenter('ko').segment(text)].map((x) => x.segment) : [...text];
  const out = [];
  let lead = '';
  for (const ch of chars) {
    if (/^[\p{Ps}\p{Pi}]$/u.test(ch)) lead += ch;
    else if (/^\p{P}$/u.test(ch) && out.length && !lead) out[out.length - 1] += ch;
    else { out.push(lead + ch); lead = ''; }
  }
  if (lead) out.push(lead);
  return out;
}

/**
 * 꾸밈 조각(runs) → 줄 → 단어 → 종이 조각.
 * 띄어쓰기마다 한 조각, 굵게는 한 글자씩, 굵게가 없으면 첫 단어를 한 글자씩 크게
 */
function toLines(runs) {
  const lines = [[]];
  let word = null;
  for (const run of runs) {
    for (const token of run.text.split(/(\s+)/)) {
      if (!token) continue;
      if (/^\s+$/.test(token)) {
        word = null;
        if (token.includes('\n')) lines.push([]);
        continue;
      }
      if (!word) { word = []; lines[lines.length - 1].push(word); }
      word.push({ text: token, big: run.bold, mark: run.mark, italic: run.italic });
    }
  }
  const filled = lines.filter((l) => l.length);
  const first = filled[0]?.[0];
  if (first && !runs.some((r) => r.bold && r.text.trim())
    && first.reduce((n, p) => n + letters(p.text).length, 0) <= 4) first.forEach((p) => { p.big = true; });
  return filled.map((line) => line.map((w) => w.flatMap((p) => (p.big ? letters(p.text) : chunks(p.text)).map((text) => ({ ...p, text })))));
}

function setPieceFont(ctx, p, size) {
  ctx.font = `${p.italic ? 'italic ' : ''}${p.font.weights.heavy} ${size}px ${fontStack(p.font)}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${(p.big ? 0 : -0.02 * size).toFixed(2)}px`;
}

/** 조각 배치. 자리에 들어갈 때까지 글자를 줄임 → { pieces, height, overflow } (좌표는 조각 가운데) */
export function layoutCollage(ctx, runs, { titleFont, seed, accent, maxWidth, maxHeight, size, minSize, align }) {
  const lines = toLines(runs);
  const r0 = seeded(seed);
  const fonts = [titleFont, ...COLLAGE_FONTS.filter((f) => f.id !== titleFont.id)];
  const paperFrom = Math.floor(r0() * PAPERS.length);
  const paperStep = 1 + Math.floor(r0() * (PAPERS.length - 1));
  const fontFrom = Math.floor(r0() * fonts.length);
  let n = 0;
  for (const p of lines.flat(2)) {
    const r = seeded(seed, n + 1);
    p.font = fonts[(fontFrom + n) % fonts.length];
    p.paper = p.mark ? accent : PAPERS[(paperFrom + n * paperStep) % PAPERS.length];
    p.scale = (p.big ? BIG : p.mark ? MARK : 1) * (0.94 + r() * 0.14);
    p.angle = (r() - 0.5) * (p.big ? 0.2 : 0.09);
    p.dy = (r() - 0.5) * 0.16;
    p.corners = Array.from({ length: 8 }, () => r() - 0.5);
    setPieceFont(ctx, p, 100);
    p.em = ctx.measureText(p.text).width / 100; // 크기 1일 때의 폭
    n += 1;
  }

  const place = (unit, grow, narrow) => {
    const gap = unit * 0.16;
    const tight = unit * 0.02; // 같은 단어 안의 조각은 바짝
    let fits = true;
    // 어절을 폭 limit 안에서 줄로 나눔 (폭보다 긴 단어는 조각 사이에서 나눔)
    const wrap = (words, limit) => {
      const rows = [];
      let row = null;
      const newRow = () => { row = { items: [], w: 0, h: 0 }; rows.push(row); };
      newRow();
      for (const { items, w } of words) {
        if (row.items.length && row.w + gap + w > limit) newRow();
        items.forEach((it, k) => {
          let lead = row.items.length ? (k ? tight : gap) : 0;
          if (row.items.length && row.w + lead + it.w > maxWidth + 0.5) { newRow(); lead = 0; }
          row.items.push({ ...it, x: row.w + lead });
          row.w += lead + it.w;
          row.h = Math.max(row.h, it.h);
        });
      }
      return rows;
    };
    const rows = lines.flatMap((line) => {
      const words = line.map((word) => {
        const items = word.map((p) => {
          let fs = unit * p.scale;
          let w = fs * (p.em + (p.big ? 0.3 : 0.42));
          if (w > maxWidth) { fits = false; fs *= maxWidth / w; w = maxWidth; }
          return { p, fs, w, h: fs * (p.big ? 1.24 : 1.36) };
        });
        const w = items.reduce((sum, it) => sum + it.w, 0) + tight * (items.length - 1);
        if (w > maxWidth && word.length < 2) fits = false;
        return { items, w };
      });
      // 줄 수는 그대로 두고 폭을 좁혀, 한 단어만 덩그러니 남지 않게 고르게 나눔
      let best = wrap(words, maxWidth * narrow);
      for (let k = narrow - 0.05; best.length > 1 && k > 0.4; k -= 0.05) {
        const next = wrap(words, maxWidth * k);
        if (next.length > best.length) break;
        best = next;
      }
      return best;
    });
    // 짧은 줄은 키워서 폭을 채움
    for (const row of rows) {
      const k = Math.max(1, Math.min(grow, maxWidth / row.w));
      row.items = row.items.map((it) => ({ ...it, fs: it.fs * k, w: it.w * k, h: it.h * k, x: it.x * k }));
      row.w *= k;
      row.h *= k;
    }
    const height = rows.reduce((sum, row) => sum + row.h, 0) + unit * 0.12 * (rows.length - 1);
    // 가장 작은 글자가 클수록, 줄이 폭을 채울수록 좋은 배치
    const smallest = Math.min(...rows.flatMap((row) => row.items.map((it) => it.fs / (it.p.mark && !it.p.big ? MARK : 1))));
    const fill = rows.reduce((sum, row) => sum + row.w / maxWidth, 0) / Math.max(1, rows.length);
    const score = smallest * (0.5 + 0.5 * fill);
    return { unit, rows, height, score, fits: fits && rows.length <= Math.max(MAX_ROWS, lines.length) && height <= maxHeight };
  };

  // 들어가는 배치 가운데 점수가 가장 높은 것을 고름
  let res = null;
  for (let u = size; u > minSize; u *= 0.96) {
    for (const grow of ROW_GROW) {
      for (const narrow of ROW_WIDTH) {
        const next = place(u, grow, narrow);
        if (next.fits && (!res || next.score > res.score * 1.02)) res = next;
      }
    }
  }
  res ??= place(minSize, 1, 1);
  const { unit } = res;

  const pieces = [];
  let y = 0;
  for (const row of res.rows) {
    const left = align === 'center' ? (maxWidth - row.w) / 2 : align === 'right' ? maxWidth - row.w : 0;
    for (const it of row.items) {
      pieces.push({ ...it.p, size: it.fs, w: it.w, h: it.h, cx: left + it.x + it.w / 2, cy: y + row.h / 2 + it.p.dy * unit });
    }
    y += row.h + unit * 0.12;
  }
  return { pieces, height: res.height, overflow: !res.fits };
}

/** 종이 조각 하나: 가위로 살짝 삐뚤게 자른 네모 + 글자. x, y 는 배치 기준점 */
export function drawPiece(ctx, p, x, y, s, ink) {
  ctx.save();
  ctx.translate(x + p.cx, y + p.cy);
  ctx.rotate(p.angle);
  const j = p.size * 0.1;
  const c = p.corners;
  ctx.beginPath();
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy], i) => {
    ctx.lineTo((sx * p.w) / 2 + c[i * 2] * j, (sy * p.h) / 2 + c[i * 2 + 1] * j);
  });
  ctx.closePath();
  paperShadow(ctx, s);
  ctx.fillStyle = p.paper;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  setPieceFont(ctx, p, p.size);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  // 글꼴마다 기준선이 달라서 한글 '가'의 실제 높이로 세로 가운데를 맞춤
  const box = ctx.measureText('가');
  ctx.fillStyle = ink;
  ctx.fillText(p.text, 0, (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2);
  ctx.restore();
}

export function paperShadow(ctx, s) {
  ctx.shadowColor = 'rgba(0,0,0,0.28)';
  ctx.shadowBlur = 12 * s;
  ctx.shadowOffsetX = 2 * s;
  ctx.shadowOffsetY = 5 * s;
}

/** 찢은 종이 모양의 길 (가운데 0,0 기준 w×h). depth = 들쭉날쭉한 깊이 */
export function tornPath(ctx, w, h, { seed, n, depth, step }) {
  const r = seeded(seed, n);
  const corners = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
  ctx.beginPath();
  corners.forEach(([x0, y0], i) => {
    const [x1, y1] = corners[(i + 1) % 4];
    const len = Math.hypot(x1 - x0, y1 - y0);
    const count = Math.max(2, Math.round(len / step));
    const nx = (y0 - y1) / len; // 안쪽 방향
    const ny = (x1 - x0) / len;
    let d = r() * depth;
    for (let k = 0; k < count; k++) {
      const t = (k + (k ? (r() - 0.5) * 0.7 : 0)) / count;
      d = Math.min(depth, Math.max(0, d + (r() - 0.5) * depth * 0.9));
      ctx.lineTo(x0 + (x1 - x0) * t + nx * d, y0 + (y1 - y0) * t + ny * d);
    }
  });
  ctx.closePath();
}

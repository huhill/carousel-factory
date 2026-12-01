// 캔버스 렌더러: 슬라이드 하나를 지정 해상도로 그립니다.
// 모든 수치는 1080px 기준으로 잡고 짧은 변 길이에 비례해 축소/확대합니다.

import { BRAND, EMPHASIS_STYLE } from './config.js?v=20261201160001';
import { fontStack } from './fonts.js?v=20261201160001';

const C = BRAND.colors;

// 렌더러가 그리는 안내 문구 (폰트 미리 불러오기에 사용)
export const PLACEHOLDERS = {
  title: '썸네일 타이틀을 입력하세요',
  body: '본문을 입력하세요',
  cta: 'CTA 문구를 입력하세요',
  image: '이미지 생성 전',
};

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('이미지를 불러오지 못했습니다.'));
    img.src = src;
  });
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {object} slide  { kind:'cover'|'body'|'cta', ... }
 * @param {{width:number, height:number, logo:HTMLImageElement|null, bodyImages:boolean,
 *          fonts:{title:object, body:object}}} opts
 * @returns {{overflow:boolean}}
 */
export function renderSlide(canvas, slide, { width, height, logo, bodyImages, fonts }) {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, width, height);
  ctx.textBaseline = 'middle';
  const s = Math.min(width, height) / 1080;

  if (slide.kind === 'cover') return drawCover(ctx, width, height, s, fonts, slide);
  if (slide.kind === 'body' && slide.layout === 'emphasis') {
    return drawEmphasis(ctx, width, height, s, fonts, { ...slide, useImage: bodyImages });
  }
  if (slide.kind === 'body') return drawBody(ctx, width, height, s, fonts, { ...slide, useImage: bodyImages });
  return drawCta(ctx, width, height, s, fonts, { ...slide, logo });
}

// ── 슬라이드 ──────────────────────────────────

function drawCover(ctx, W, H, s, fonts, { title, image }) {
  if (image) drawImageCover(ctx, image, 0, 0, W, H);
  else drawPlaceholder(ctx, 0, 0, W, H, s, fonts.body);

  const shade = ctx.createLinearGradient(0, H * 0.35, 0, H);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(1, 'rgba(0,0,0,0.78)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);

  const m = 80 * s;
  const empty = !title.trim();
  const font = fonts.title;
  const fit = fitText(ctx, empty ? PLACEHOLDERS.title : title, {
    font,
    weight: font.weights.heavy,
    maxWidth: W - m * 2,
    maxLines: 3,
    size: 96 * s,
    minSize: 56 * s,
    tracking: -0.03,
    lineHeight: 1.28,
  });
  const lineH = fit.size * 1.28;
  const top = H - m - fit.lines.length * lineH;

  ctx.fillStyle = C.accent;
  ctx.fillRect(m, top - 44 * s, 72 * s, 10 * s);

  ctx.globalAlpha = empty ? 0.5 : 1;
  ctx.fillStyle = C.coverText;
  drawLines(ctx, fit.lines, m, top, lineH, 'left');
  ctx.globalAlpha = 1;
  return { overflow: fit.overflow };
}

function drawBody(ctx, W, H, s, fonts, { text, image, index, total, useImage }) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);
  const font = fonts.body;

  const m = 88 * s;
  let areaTop = 0;
  if (useImage) {
    const imgH = Math.round(H * (H / W > 1.1 ? 0.54 : 0.5));
    if (image) drawImageCover(ctx, image, 0, 0, W, imgH);
    else drawPlaceholder(ctx, 0, 0, W, imgH, s, font);
    areaTop = imgH;
  }

  // 페이지 번호 "02 / 07"
  const pageSize = 30 * s;
  const pageY = areaTop + (useImage ? 64 * s : m) + pageSize / 2;
  setFont(ctx, font, font.weights.bold, pageSize, 0);
  ctx.textAlign = 'left';
  ctx.fillStyle = C.accent;
  const num = pad(index);
  ctx.fillText(num, m, pageY);
  const numW = ctx.measureText(num).width;
  setFont(ctx, font, font.weights.body, pageSize, 0);
  ctx.fillStyle = C.sub;
  ctx.fillText(` / ${pad(total)}`, m + numW, pageY);

  // 본문
  const textTop = pageY + pageSize / 2 + 40 * s;
  const textBottom = H - m;
  const empty = !text.trim();
  const base = {
    font,
    weight: font.weights.body,
    maxWidth: W - m * 2,
    maxHeight: textBottom - textTop,
    tracking: -0.02,
    lineHeight: 1.55,
  };
  let fit = fitText(ctx, empty ? PLACEHOLDERS.body : text, {
    ...base,
    maxLines: 3,
    size: (useImage ? 50 : 62) * s,
    minSize: (useImage ? 40 : 48) * s,
  });
  let overflow = false;
  if (fit.overflow) {
    // 가독성 하한까지 줄여도 3줄에 안 들어가면 4줄까지 허용하고 경고 표시
    overflow = true;
    fit = fitText(ctx, text, { ...base, maxLines: 4, size: fit.size, minSize: 30 * s });
  }

  const lineH = fit.size * 1.55;
  const blockH = fit.lines.length * lineH;
  const y = useImage
    ? textTop + Math.max(0, (textBottom - textTop - blockH) / 2) * 0.6
    : Math.max(textTop, (H - blockH) / 2);

  ctx.globalAlpha = empty ? 0.35 : 1;
  ctx.fillStyle = C.text;
  drawLines(ctx, fit.lines, m, y, lineH, 'left');
  ctx.globalAlpha = 1;
  return { overflow: overflow || fit.overflow };
}

/** 텍스트 강조형: 흐리게 처리한 배경 이미지 + 검은색 80% 덮개 + 흰 글씨 (권장 200자) */
function drawEmphasis(ctx, W, H, s, fonts, { text, image, index, total, useImage }) {
  const font = fonts.body;
  if (!useImage) {
    ctx.fillStyle = C.text;
    ctx.fillRect(0, 0, W, H);
  } else if (image) {
    drawBlurredCover(ctx, image, W, H, EMPHASIS_STYLE.blur * s);
  } else {
    drawPlaceholder(ctx, 0, 0, W, H, s, font, false);
  }
  ctx.fillStyle = EMPHASIS_STYLE.overlay;
  ctx.fillRect(0, 0, W, H);

  const m = 96 * s;

  // 페이지 번호
  const pageSize = 30 * s;
  const pageY = m + pageSize / 2;
  setFont(ctx, font, font.weights.bold, pageSize, 0);
  ctx.textAlign = 'left';
  ctx.fillStyle = C.accent;
  const num = pad(index);
  ctx.fillText(num, m, pageY);
  const numW = ctx.measureText(num).width;
  setFont(ctx, font, font.weights.body, pageSize, 0);
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.fillText(` / ${pad(total)}`, m + numW, pageY);

  // 본문
  const textTop = pageY + pageSize / 2 + 48 * s;
  const textBottom = H - m;
  const empty = !text.trim();
  const base = {
    font,
    weight: font.weights.body,
    maxWidth: W - m * 2,
    maxHeight: textBottom - textTop,
    tracking: -0.02,
    lineHeight: 1.6,
  };
  let fit = fitText(ctx, empty ? PLACEHOLDERS.body : text, { ...base, maxLines: 8, size: 52 * s, minSize: 38 * s });
  let overflow = false;
  if (fit.overflow) {
    overflow = true;
    fit = fitText(ctx, text, { ...base, maxLines: 12, size: fit.size, minSize: 30 * s });
  }

  const lineH = fit.size * 1.6;
  const blockH = fit.lines.length * lineH;
  const y = Math.max(textTop, textTop + (textBottom - textTop - blockH) / 2);

  ctx.globalAlpha = empty ? 0.45 : 1;
  ctx.fillStyle = '#FFFFFF';
  drawLines(ctx, fit.lines, m, y, lineH, 'left');
  ctx.globalAlpha = 1;
  return { overflow: overflow || fit.overflow };
}

function drawCta(ctx, W, H, s, fonts, { text, logo }) {
  ctx.fillStyle = C.ctaBg;
  ctx.fillRect(0, 0, W, H);
  const font = fonts.title;

  const m = 96 * s;
  const fit = fitText(ctx, text.trim() || PLACEHOLDERS.cta, {
    font,
    weight: font.weights.bold,
    maxWidth: W - m * 2,
    maxLines: 4,
    size: 68 * s,
    minSize: 40 * s,
    tracking: -0.02,
    lineHeight: 1.4,
  });
  const lineH = fit.size * 1.4;
  const textH = fit.lines.length * lineH;

  let logoW = 0;
  let logoH = 0;
  if (logo) {
    logoH = 110 * s;
    logoW = (logo.naturalWidth / logo.naturalHeight) * logoH;
    const maxLogoW = W * 0.5;
    if (logoW > maxLogoW) {
      logoH *= maxLogoW / logoW;
      logoW = maxLogoW;
    }
  }
  const gap = 80 * s;
  const total = textH + (logo ? gap + logoH : 0);
  const top = (H - total) / 2;

  ctx.fillStyle = C.ctaText;
  drawLines(ctx, fit.lines, W / 2, top, lineH, 'center');

  if (logo) ctx.drawImage(logo, (W - logoW) / 2, top + textH + gap, logoW, logoH);
  else {
    setFont(ctx, font, font.weights.heavy, 44 * s, 0.02);
    ctx.textAlign = 'center';
    ctx.fillText(BRAND.name, W / 2, top + textH + gap + 22 * s);
  }
  return { overflow: fit.overflow };
}

// ── 텍스트 ─────────────────────────────────────

function setFont(ctx, font, weight, size, tracking) {
  ctx.font = `${weight} ${size}px ${fontStack(font)}`;
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${(tracking * size).toFixed(2)}px`;
}

/** 어절(띄어쓰기) 단위로 줄바꿈하고, 한 어절이 너무 길면 글자 단위로 자릅니다. */
function wrapLines(ctx, text, maxWidth) {
  const lines = [];
  for (const para of text.replace(/\r/g, '').split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const candidate = line ? `${line} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      if (ctx.measureText(word).width <= maxWidth) {
        line = word;
        continue;
      }
      line = '';
      for (const ch of word) {
        if (line && ctx.measureText(line + ch).width > maxWidth) {
          lines.push(line);
          line = ch;
        } else line += ch;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** 지정 줄 수·높이 안에 들어갈 때까지 글자 크기를 줄입니다. */
function fitText(ctx, text, { font, weight, maxWidth, maxHeight = Infinity, maxLines, size, minSize, tracking, lineHeight }) {
  const step = Math.max(1, size * 0.03);
  let current = size;
  let lines;
  for (;;) {
    setFont(ctx, font, weight, current, tracking);
    lines = wrapLines(ctx, text, maxWidth);
    const fits = lines.length <= maxLines && lines.length * current * lineHeight <= maxHeight;
    if (fits || current <= minSize) {
      return { lines, size: current, overflow: !fits };
    }
    current = Math.max(minSize, current - step);
  }
}

function drawLines(ctx, lines, x, top, lineH, align) {
  ctx.textAlign = align;
  lines.forEach((line, i) => ctx.fillText(line, x, top + lineH * i + lineH / 2));
}

// ── 이미지 ─────────────────────────────────────

function drawImageCover(ctx, img, x, y, w, h) {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}

/**
 * 이미지를 꽉 채워 그리면서 가우시안 블러를 적용합니다.
 * 가장자리가 흐려지며 비지 않도록 블러 반경만큼 크게 그립니다.
 * ctx.filter 를 지원하지 않는 브라우저는 축소 후 확대하는 방식으로 비슷하게 흐립니다.
 */
function drawBlurredCover(ctx, img, W, H, blur) {
  const bleed = blur * 3;
  if ('filter' in ctx) {
    ctx.save();
    ctx.filter = `blur(${blur}px)`;
    drawImageCover(ctx, img, -bleed, -bleed, W + bleed * 2, H + bleed * 2);
    ctx.restore();
    return;
  }
  const factor = Math.max(2, blur / 2);
  const tmp = document.createElement('canvas');
  tmp.width = Math.max(1, Math.round(W / factor));
  tmp.height = Math.max(1, Math.round(H / factor));
  const t = tmp.getContext('2d');
  t.imageSmoothingQuality = 'high';
  drawImageCover(t, img, 0, 0, tmp.width, tmp.height);
  ctx.save();
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(tmp, 0, 0, W, H);
  ctx.restore();
}

function drawPlaceholder(ctx, x, y, w, h, s, font, withLabel = true) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, '#D9CFC2');
  g.addColorStop(1, '#A89B8C');
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
  if (!withLabel) return;
  setFont(ctx, font, font.weights.body, 28 * s, 0);
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.fillText(PLACEHOLDERS.image, x + w / 2, y + Math.min(h / 2, h * 0.3));
}

const pad = (n) => String(n).padStart(2, '0');

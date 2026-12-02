// 슬라이드형 릴스: 지금 카드들을 9:16(1080×1920) 영상으로 이어 붙여 MP4로 내보냄 (PC 전용)
//  - 카드 사이즈가 9:16 이면 카드가 화면을 꽉 채움
//  - 그 외 사이즈(4:5, 1:1 …)는 카드를 화면 가운데에 놓고, 뒤에는 같은 카드를 흐리게 깔아 채움
//    (릴스 화면 위·아래의 계정명·캡션 영역에 글자가 가려지지 않도록 여백을 둠)
//  - 장 넘김: 페이드 / 밀기 / 없음, 카드 천천히 확대(켜기·끄기)
//  - 형광펜 칠하기: 장이 자리 잡으면 형광펜이 왼쪽부터 순서대로 칠해짐(켜기·끄기). 하나하나 이즈 인·아웃
//  - 영상 인코딩은 브라우저의 WebCodecs(H.264) + mp4-muxer. 소리 없는 영상 (음악은 인스타 앱에서 추가)

import { drawStickers } from './stickers.js?v=20261202150027';
import { renderSlide } from './render.js?v=20261202150027';
import { $, currentFonts, currentSize, effectiveColors, isTouchDevice, slides, state, usesImage } from './app-state.js?v=20261202150027';
import { notify } from './app-ui.js?v=20261202150027';
import { downloadBlob } from './app-export.js?v=20261202150027';

const MUXER_URL = 'https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.min.js';
const W = 1080;
const H = 1920;
const FIT_W = 0.92;        // 카드를 가운데 놓을 때 최대 폭 (화면 폭 대비)
const FPS = 30;
const TRANSITION = 0.45;   // 장 넘김 시간(초)
const ZOOM = 0.035;        // 한 장 동안 커지는 비율
const MARK_TIME = 0.6;     // 형광펜 하나 칠하는 시간(초)
const MARK_DELAY = 0.25;   // 장이 자리 잡은 뒤 칠하기 시작까지(초)
const MARK_STAGGER = 0.25; // 다음 형광펜이 출발하는 간격(초). 앞 것이 다 칠해지기 전에 겹쳐 출발
const MARK_TAIL = 0.4;     // 다 칠한 뒤 넘어가기 전까지 보여주는 시간(초)
// 릴스 화면에서 인스타 UI가 덮는 대략적인 영역 (1080×1920 기준, 미리보기에만 표시)
const UI_TOP = 220;
const UI_BOTTOM = 380;
const SAFE_H = H - UI_TOP - UI_BOTTOM; // 카드를 가운데 놓을 때는 이 사이에 들어가게 함

let running = false;
let cancelled = false;

/** 휴대폰·좁은 화면에서는 영상 만들기를 막음 */
export const isMobileLike = () => isTouchDevice() || window.innerWidth < 860;

/** 카드 사이즈가 9:16 이면 화면을 꽉 채움 */
const isFullScreen = () => {
  const { width, height } = currentSize();
  return Math.abs(width / height - W / H) < 0.01;
};

export function initReels() {
  $('reelsOpen').addEventListener('click', openReels);
  $('reelsClose').addEventListener('click', () => { if (!running) $('reelsDialog').close(); });
  $('reelsRun').addEventListener('click', runReels);
  $('reelsCancel').addEventListener('click', () => { cancelled = true; });
  for (const id of ['reelsDuration', 'reelsTransition', 'reelsZoom', 'reelsMarker']) {
    $(id).addEventListener('change', () => { updateReelsSummary(); drawPreview(); });
  }
}

function openReels() {
  if (isMobileLike()) {
    notify('릴스 만들기는 PC에서 진행해주세요. 휴대폰에서는 영상 만들기가 느리거나 멈출 수 있어요.', 'error');
    return;
  }
  $('reelsError').hidden = true;
  $('reelsProgress').hidden = true;
  $('reelsRun').hidden = false;
  $('reelsCancel').hidden = true;
  updateReelsSummary();
  $('reelsDialog').showModal();
  drawPreview();
}

function options() {
  return {
    duration: Number($('reelsDuration').value) || 3,
    transition: $('reelsTransition').value,
    zoom: $('reelsZoom').checked,
    marker: $('reelsMarker').checked,
  };
}

function updateReelsSummary(scene = null) {
  const count = slides().length;
  const { duration } = options();
  const full = isFullScreen();
  const total = scene ? scene.total : count * duration;
  const extra = scene ? scene.lens.filter((l) => l > duration).length : 0;
  $('reelsSummary').textContent = `${count}장 × ${duration}초 = 약 ${Math.round(total)}초`
    + (extra ? ` (형광펜 많은 ${extra}장은 조금 길게)` : '') + ' · 1080×1920 · 소리 없음';
  $('reelsMode').textContent = full
    ? '9:16 카드라 화면을 꽉 채웁니다. 위·아래 빗금 부분은 인스타 계정명·캡션에 가려질 수 있어요.'
    : '카드를 화면 가운데에 놓고 남는 곳은 흐린 배경으로 채웁니다. 9:16(1080×1920)으로 만들면 화면을 꽉 채워요.';
  $('reelsMode').classList.toggle('warn', full);
}

// ── 장면 준비 ──────────────────────────────────

/** 카드 한 장 그리기 옵션. 꽉 채우기면 1080×1920, 아니면 폭 1080 기준으로 지금 비율 그대로 */
function cardOptions(full) {
  const fonts = currentFonts();
  const colors = effectiveColors();
  const size = currentSize();
  const height = full ? H : Math.round((W * size.height) / size.width);
  return (slide, markReveal) => ({
    width: W, height, logo: state.logo, bodyImages: usesImage(slide), fonts,
    align: state.settings.align, colors, markReveal,
  });
}

/**
 * 카드들을 그림. 장마다 다 칠한 모습(final)과, 형광펜이 있으면 칠하기 전 모습(blank)도 만들어 둠.
 * 칠하는 도중의 모습은 영상 만들 때 그때그때 그림 (redraw)
 */
function renderCards(full, marker) {
  const optsFor = cardOptions(full);
  return slides().map((slide) => {
    const final = document.createElement('canvas');
    // 스티커는 카드 위에 그대로 붙여 그림 (붙는 효과는 다음 단계)
    const paint = (c, opts) => {
      const r = renderSlide(c, slide, opts);
      drawStickers(c.getContext('2d'), slide.slot.stickers, c.width, c.height);
      return r;
    };
    const { markCount } = paint(final, optsFor(slide));
    const card = { final, marks: marker ? markCount : 0 };
    if (card.marks) {
      card.blank = document.createElement('canvas');
      paint(card.blank, optsFor(slide, 0));
      const work = document.createElement('canvas');
      card.redraw = (t) => { paint(work, optsFor(slide, t)); return work; };
    }
    return card;
  });
}

/** 장 시작 후 local 초 시점에 보여줄 카드 그림 (형광펜 칠하기 반영) */
function cardAt(scene, i, local) {
  const card = scene.cards[i];
  if (!card.marks) return card.final;
  // 형광펜마다 MARK_STAGGER 간격으로 겹쳐 출발, 하나하나는 항상 MARK_TIME 동안 이즈 인·아웃으로 칠해짐
  const t = local - markStart(scene, i);
  if (t <= 0) return card.blank;
  if (t >= MARK_STAGGER * (card.marks - 1) + MARK_TIME) return card.final;
  return card.redraw((k) => easeMark(Math.min(1, Math.max(0, (t - k * MARK_STAGGER) / MARK_TIME))));
}

/** 장 시작부터 형광펜을 칠하기 시작하는 시점(초) */
const markStart = (scene, i) => (i > 0 && scene.transition !== 'none' ? TRANSITION : 0) + MARK_DELAY;

/** 장마다 보여줄 시간: 기본은 고른 시간, 형광펜이 다 칠해지기에 모자라면 그 장만 늘림 */
function cardLength(scene, i) {
  const { marks } = scene.cards[i];
  if (!marks) return scene.duration;
  const need = markStart(scene, i) + MARK_STAGGER * (marks - 1) + MARK_TIME + MARK_TAIL;
  return Math.max(scene.duration, Math.ceil(need * 10) / 10);
}

/** 카드를 크게 키워 흐리게 깐 배경 */
function makeBackdrop(card) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  const scale = Math.max(W / card.width, H / card.height) * 1.12;
  const dw = card.width * scale;
  const dh = card.height * scale;
  x.filter = 'blur(42px)';
  x.drawImage(card, (W - dw) / 2, (H - dh) / 2, dw, dh);
  x.filter = 'none';
  x.fillStyle = 'rgba(0,0,0,0.38)';
  x.fillRect(0, 0, W, H);
  return c;
}

/** 형광펜 칠하기 속도 곡선 (ease-in-out quint: 천천히 → 가운데서 확 → 부드럽게) */
const easeMark = (p) => (p < 0.5 ? 16 * p ** 5 : 1 - (-2 * p + 2) ** 5 / 2);
const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);

function drawCard(ctx, scene, card, { offsetX = 0, zoom = 1, alpha = 1 }) {
  ctx.save();
  ctx.globalAlpha = alpha;
  if (scene.full) {
    // 화면 전체: 확대는 가운데 기준으로 살짝 잘라내며 커짐
    const w = W * zoom;
    const h = H * zoom;
    ctx.drawImage(card, (W - w) / 2 + offsetX, (H - h) / 2, w, h);
    ctx.restore();
    return;
  }
  const w = scene.cardW * zoom;
  const h = scene.cardH * zoom;
  const x = (W - w) / 2 + offsetX;
  const y = UI_TOP + (SAFE_H - h) / 2;
  ctx.shadowColor = 'rgba(0,0,0,0.35)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 12;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 18);
  ctx.fillStyle = '#000';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.clip();
  ctx.drawImage(card, x, y, w, h);
  ctx.restore();
}

function drawBack(ctx, scene, i, alpha = 1) {
  if (scene.full) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.drawImage(scene.backdrops[i], 0, 0);
  ctx.restore();
}

/** t 초 시점의 화면 그리기 */
function drawFrame(ctx, scene, t) {
  const { cards, transition, zoom, starts, lens } = scene;
  let i = cards.length - 1;
  while (i > 0 && t < starts[i]) i -= 1;
  const local = t - starts[i];
  const z = (l, k) => (zoom ? 1 + ZOOM * Math.min(1, Math.max(0, l / lens[k])) : 1);
  const inTransition = i > 0 && transition !== 'none' && local < TRANSITION;

  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  if (!inTransition) {
    drawBack(ctx, scene, i);
    drawCard(ctx, scene, cardAt(scene, i, local), { zoom: z(local, i) });
    return;
  }
  const p = ease(local / TRANSITION);
  const prevLocal = lens[i - 1] + local; // 앞 장은 계속 확대되던 흐름 그대로
  drawBack(ctx, scene, i - 1);
  drawBack(ctx, scene, i, p);
  if (transition === 'fade') {
    // 꽉 채우기는 앞 장을 그대로 두고 새 장을 겹쳐 올림 (가운데 놓기는 카드끼리 교차)
    drawCard(ctx, scene, cards[i - 1].final, { zoom: z(prevLocal, i - 1), alpha: scene.full ? 1 : 1 - p });
    drawCard(ctx, scene, cardAt(scene, i, local), { zoom: z(local, i), alpha: p });
  } else {
    drawCard(ctx, scene, cards[i - 1].final, { zoom: z(prevLocal, i - 1), offsetX: -W * p });
    drawCard(ctx, scene, cardAt(scene, i, local), { zoom: z(local, i), offsetX: W * (1 - p) });
  }
}

function buildScene() {
  const opts = options();
  const full = isFullScreen();
  const cards = renderCards(full, opts.marker);
  const scene = { ...opts, full, cards, backdrops: full ? [] : cards.map((c) => makeBackdrop(c.final)) };
  scene.lens = cards.map((_, i) => cardLength(scene, i));
  scene.starts = scene.lens.map((_, i) => scene.lens.slice(0, i).reduce((a, b) => a + b, 0));
  scene.total = scene.lens.reduce((a, b) => a + b, 0);
  if (!full) {
    const { width, height } = cards[0].final;
    const fit = Math.min((W * FIT_W) / width, SAFE_H / height);
    scene.cardW = width * fit;
    scene.cardH = height * fit;
  }
  return scene;
}

/** 미리보기: 첫 장면 + 인스타 UI가 덮는 영역(빗금) 표시 */
function drawPreview() {
  const canvas = $('reelsPreview');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  const scene = buildScene();
  drawFrame(ctx, scene, scene.lens[0] - 0.1); // 첫 장 끝무렵 (형광펜까지 다 칠해진 모습)
  updateReelsSummary(scene);
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(0, 0, W, UI_TOP);
  ctx.fillRect(0, H - UI_BOTTOM, W, UI_BOTTOM);
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  for (let x = -H; x < W + H; x += 48) {
    ctx.moveTo(x, 0); ctx.lineTo(x + UI_TOP, UI_TOP);
    ctx.moveTo(x, H - UI_BOTTOM); ctx.lineTo(x + UI_BOTTOM, H);
  }
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.font = '700 40px "Noto Sans KR", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('인스타 UI 자리', W / 2, UI_TOP / 2);
  ctx.fillText('캡션·버튼 자리', W / 2, H - UI_BOTTOM / 2);
  ctx.restore();
}

// ── 영상 만들기 ────────────────────────────────

async function loadMuxer() {
  if (window.Mp4Muxer) return window.Mp4Muxer;
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = MUXER_URL;
    s.onload = resolve;
    s.onerror = () => reject(new Error('영상 도구를 불러오지 못했습니다. 인터넷 연결을 확인하세요.'));
    document.head.appendChild(s);
  });
  return window.Mp4Muxer;
}

async function pickCodec() {
  // 1080×1920 은 H.264 레벨 4.0(…28)까지로 충분. 지원되는 첫 번째 설정을 사용
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.420028']) {
    const config = { codec, width: W, height: H, bitrate: 8_000_000, framerate: FPS };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return config;
    } catch { /* 다음 후보 */ }
  }
  return null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 영상을 만들어 Blob 으로 돌려줌 (취소하면 null) */
export async function makeReel(onProgress = () => {}) {
  if (!('VideoEncoder' in window) || !('VideoFrame' in window)) {
    throw new Error('이 브라우저는 영상 만들기를 지원하지 않아요. PC의 최신 Chrome이나 Edge를 써주세요.');
  }
  const { Muxer, ArrayBufferTarget } = await loadMuxer();
  const config = await pickCodec();
  if (!config) throw new Error('이 브라우저에서 H.264 영상 인코딩을 쓸 수 없어요. PC의 최신 Chrome이나 Edge를 써주세요.');

  const scene = buildScene();
  const total = Math.round(scene.total * FPS);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width: W, height: H, frameRate: FPS },
    fastStart: 'in-memory',
  });
  let encodeError = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => { encodeError = e; },
  });
  encoder.configure(config);

  for (let f = 0; f < total; f++) {
    if (cancelled || encodeError) break;
    drawFrame(ctx, scene, f / FPS);
    const frame = new VideoFrame(canvas, { timestamp: Math.round((f * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    encoder.encode(frame, { keyFrame: f % (FPS * 2) === 0 });
    frame.close();
    while (encoder.encodeQueueSize > 6) await sleep(4);
    if (f % 10 === 0) {
      onProgress(f / total);
      await sleep(0);
    }
  }
  if (encodeError) throw new Error(`영상 인코딩 오류: ${encodeError.message}`);
  if (cancelled) {
    encoder.close();
    return null;
  }
  await encoder.flush();
  encoder.close();
  muxer.finalize();
  onProgress(1);
  return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}

async function runReels() {
  if (running) return;
  if (isMobileLike()) {
    notify('릴스 만들기는 PC에서 진행해주세요.', 'error');
    return;
  }
  running = true;
  cancelled = false;
  $('reelsError').hidden = true;
  $('reelsRun').hidden = true;
  $('reelsCancel').hidden = false;
  $('reelsProgress').hidden = false;
  const setProgress = (p) => {
    $('reelsBar').style.width = `${Math.round(p * 100)}%`;
    $('reelsPercent').textContent = `${Math.round(p * 100)}%`;
  };
  setProgress(0);
  try {
    const blob = await makeReel(setProgress);
    if (blob) {
      const d = new Date();
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
      downloadBlob(blob, `reels_${stamp}.mp4`);
      $('reelsDialog').close();
      notify(`릴스 영상을 저장했습니다 (${(blob.size / 1024 / 1024).toFixed(1)}MB). 음악은 인스타그램 앱에서 추가하세요.`);
    }
  } catch (e) {
    $('reelsError').textContent = e?.message || String(e);
    $('reelsError').hidden = false;
  } finally {
    running = false;
    $('reelsRun').hidden = false;
    $('reelsCancel').hidden = true;
    $('reelsProgress').hidden = true;
  }
}

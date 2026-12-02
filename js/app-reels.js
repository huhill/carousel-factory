// 슬라이드형 릴스: 지금 카드들을 9:16(1080×1920) 영상으로 이어 붙여 MP4로 내보냄 (PC 전용)
//  - 카드는 4:5(1080×1350)로 다시 그려 화면 가운데에 놓고, 뒤에는 같은 카드를 흐리게 깔아 채움
//    (릴스 화면 위·아래의 계정명·캡션 영역에 글자가 가려지지 않도록 여백을 둠)
//  - 장 넘김: 페이드 / 밀기 / 없음, 카드 천천히 확대(켜기·끄기)
//  - 영상 인코딩은 브라우저의 WebCodecs(H.264) + mp4-muxer. 소리 없는 영상 (음악은 인스타 앱에서 추가)

import { renderSlide } from './render.js?v=20261202114041';
import { $, currentFonts, effectiveColors, isTouchDevice, slides, state, usesImage } from './app-state.js?v=20261202114041';
import { notify } from './app-ui.js?v=20261202114041';
import { downloadBlob } from './app-export.js?v=20261202114041';

const MUXER_URL = 'https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.min.js';
const W = 1080;
const H = 1920;
const CARD_W = 1080;
const CARD_H = 1350;
const CARD_SCALE = 0.92;   // 화면 폭 대비 카드 크기 (위아래 약 340px 여백)
const FPS = 30;
const TRANSITION = 0.45;   // 장 넘김 시간(초)
const ZOOM = 0.035;        // 한 장 동안 커지는 비율

let running = false;
let cancelled = false;

/** 휴대폰·좁은 화면에서는 영상 만들기를 막음 */
export const isMobileLike = () => isTouchDevice() || window.innerWidth < 860;

export function initReels() {
  $('reelsOpen').addEventListener('click', openReels);
  $('reelsClose').addEventListener('click', () => { if (!running) $('reelsDialog').close(); });
  $('reelsRun').addEventListener('click', runReels);
  $('reelsCancel').addEventListener('click', () => { cancelled = true; });
  for (const id of ['reelsDuration', 'reelsTransition', 'reelsZoom']) {
    $(id).addEventListener('change', updateReelsSummary);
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
  };
}

function updateReelsSummary() {
  const count = slides().length;
  const { duration } = options();
  $('reelsSummary').textContent = `${count}장 × ${duration}초 = 약 ${Math.round(count * duration)}초 · 1080×1920 · 소리 없음`;
}

// ── 장면 준비 ──────────────────────────────────

/** 카드들을 4:5 로 다시 그림 (지금 화면과 같은 설정) */
function renderCards() {
  const fonts = currentFonts();
  const colors = effectiveColors();
  return slides().map((slide) => {
    const c = document.createElement('canvas');
    renderSlide(c, slide, {
      width: CARD_W, height: CARD_H, logo: state.logo, bodyImages: usesImage(slide), fonts,
      align: state.settings.align, colors,
    });
    return c;
  });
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

const ease = (p) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);

function drawCard(ctx, card, { offsetX = 0, zoom = 1, alpha = 1 }) {
  const w = CARD_W * CARD_SCALE * zoom;
  const h = CARD_H * CARD_SCALE * zoom;
  const x = (W - w) / 2 + offsetX;
  const y = (H - h) / 2;
  ctx.save();
  ctx.globalAlpha = alpha;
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

/** t 초 시점의 화면 그리기 */
function drawFrame(ctx, scene, t) {
  const { cards, backdrops, duration, transition, zoom } = scene;
  const n = cards.length;
  const i = Math.min(n - 1, Math.floor(t / duration));
  const local = t - i * duration;
  const z = (l) => (zoom ? 1 + ZOOM * Math.min(1, Math.max(0, l / duration)) : 1);
  const inTransition = i > 0 && transition !== 'none' && local < TRANSITION;

  if (!inTransition) {
    ctx.drawImage(backdrops[i], 0, 0);
    drawCard(ctx, cards[i], { zoom: z(local) });
    return;
  }
  const p = ease(local / TRANSITION);
  const prevLocal = duration + local; // 앞 장은 계속 확대되던 흐름 그대로
  ctx.drawImage(backdrops[i - 1], 0, 0);
  ctx.save();
  ctx.globalAlpha = p;
  ctx.drawImage(backdrops[i], 0, 0);
  ctx.restore();
  if (transition === 'fade') {
    drawCard(ctx, cards[i - 1], { zoom: z(prevLocal), alpha: 1 - p });
    drawCard(ctx, cards[i], { zoom: z(local), alpha: p });
  } else {
    drawCard(ctx, cards[i - 1], { zoom: z(prevLocal), offsetX: -W * p });
    drawCard(ctx, cards[i], { zoom: z(local), offsetX: W * (1 - p) });
  }
}

function buildScene() {
  const opts = options();
  const cards = renderCards();
  return { ...opts, cards, backdrops: cards.map(makeBackdrop) };
}

function drawPreview() {
  const canvas = $('reelsPreview');
  canvas.width = W;
  canvas.height = H;
  const scene = buildScene();
  drawFrame(canvas.getContext('2d'), scene, Math.min(scene.duration * 0.5, 1));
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
  const total = Math.round(scene.cards.length * scene.duration * FPS);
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

// 스티커 레이어: 카드 위에 자유롭게 붙이는 이미지 (그리기 · 맞히기 계산)
// 스티커 { id, image, x, y, w, rot }
//  - x, y: 스티커 가운데 위치 (카드 폭·높이 대비 0~1)
//  - w: 스티커 폭 (카드 폭 대비), 높이는 이미지 비율대로
//  - rot: 회전 (라디안)
// anim(선택): { scale, alpha, dx, dy, rot } — 릴스에서 붙는 효과용

export const stickerSize = (st, W) => {
  const w = st.w * W;
  return { w, h: w * (st.image.naturalHeight / st.image.naturalWidth || 1) };
};

/** 스티커들을 순서대로(뒤 → 앞) 그림 */
export function drawStickers(ctx, stickers, W, H, animFor = null) {
  if (!stickers?.length) return;
  stickers.forEach((st, i) => {
    const a = animFor ? animFor(i) : null;
    if (a && a.alpha <= 0) return;
    const { w, h } = stickerSize(st, W);
    ctx.save();
    ctx.translate(st.x * W + (a?.dx ?? 0) * W, st.y * H + (a?.dy ?? 0) * H);
    ctx.rotate(st.rot + (a?.rot ?? 0));
    const s = a?.scale ?? 1;
    ctx.scale(s, s);
    ctx.globalAlpha = a?.alpha ?? 1;
    ctx.shadowColor = 'rgba(0,0,0,0.22)';
    ctx.shadowBlur = 0.012 * W;
    ctx.shadowOffsetY = 0.005 * W;
    ctx.drawImage(st.image, -w / 2, -h / 2, w, h);
    ctx.restore();
  });
}

/** 카드 좌표(px)의 점이 닿는 맨 위 스티커 */
export function hitSticker(stickers, pt, W, H) {
  for (let i = (stickers?.length ?? 0) - 1; i >= 0; i--) {
    const st = stickers[i];
    const { w, h } = stickerSize(st, W);
    const dx = pt.x - st.x * W;
    const dy = pt.y - st.y * H;
    const c = Math.cos(-st.rot);
    const s = Math.sin(-st.rot);
    const lx = dx * c - dy * s;
    const ly = dx * s + dy * c;
    if (Math.abs(lx) <= w / 2 && Math.abs(ly) <= h / 2) return st;
  }
  return null;
}

// ── 릴스에서 스티커가 붙는 효과 ──────────────────

export const STICKER_EFFECTS = [
  { id: 'slap', label: '착 · 손으로 붙이기' },
  { id: 'pop', label: '뿅 · 튀어나오기' },
  { id: 'drop', label: '툭 · 위에서 떨어지기' },
  { id: 'fade', label: '페이드 · 서서히' },
  { id: 'none', label: '없음 · 처음부터 붙어 있음' },
];
export const DEFAULT_EFFECT = 'slap';
export const STICKER_TIME = 0.45; // 스티커 하나가 붙는 시간(초)

const easeOutCubic = (p) => 1 - (1 - p) ** 3;
const easeInQuad = (p) => p * p;
const easeOutBack = (p) => { const c = 1.9; return 1 + (c + 1) * (p - 1) ** 3 + c * (p - 1) ** 2; };
function easeOutBounce(p) {
  const n = 7.5625;
  const d = 2.75;
  if (p < 1 / d) return n * p * p;
  if (p < 2 / d) { const q = p - 1.5 / d; return n * q * q + 0.75; }
  if (p < 2.5 / d) { const q = p - 2.25 / d; return n * q * q + 0.9375; }
  const q = p - 2.625 / d;
  return n * q * q + 0.984375;
}

/**
 * 효과 진행도 p(붙기 시작 전 < 0, 0~1 진행, 1 이상 끝)에 따른 모양.
 * null 이면 그대로(다 붙은 상태)
 */
export function stickerAnim(effect, p) {
  if (effect === 'none' || p >= 1) return null;
  if (p <= 0) return { alpha: 0 };
  switch (effect) {
    case 'pop':
      return { scale: Math.max(0, easeOutBack(p)), alpha: Math.min(1, p * 5) };
    case 'drop':
      return { dy: -0.3 * (1 - easeOutBounce(p)), alpha: Math.min(1, p * 5) };
    case 'fade':
      return { alpha: easeOutCubic(p), scale: 0.97 + 0.03 * easeOutCubic(p) };
    default: {
      // 착: 크고 기울어진 채 내려와 살짝 눌렸다가 제자리
      if (p < 0.65) {
        const q = easeInQuad(p / 0.65);
        return { scale: 1.5 - 0.56 * q, rot: -0.18 * (1 - q), alpha: Math.min(1, p * 6) };
      }
      const q = easeOutCubic((p - 0.65) / 0.35);
      return { scale: 0.94 + 0.06 * q };
    }
  }
}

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

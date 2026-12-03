// AI 이미지 생성 · 예상/실제 비용 · 톤 기준 표시 · 로딩 화면

import { BRAND, IMAGE_STYLES } from './config.js?v=20261203140232';
import { addSpend, costFromUsage, estimateCost, formatKrw, formatUsd, getSpend, recordUsage } from './pricing.js?v=20261203140232';
import { getProvider } from './providers/index.js?v=20261203140232';
import { buildImagePrompt, imageShapeFor, SHOTS } from './prompt.js?v=20261203140232';
import { loadImage, plainText } from './render.js?v=20261203140232';
import { extractPalette } from './palette.js?v=20261203140232';
import { $, CENTER, currentModel, currentSize, hasContent, slides, state, toneBase, usesImage } from './app-state.js?v=20261203140232';
import { hideNotice, notify } from './app-ui.js?v=20261203140232';
import { toggleSettings } from './app-settings.js?v=20261203140232';
import { scheduleRender } from './app-cards.js?v=20261203140232';
import { downloadZip } from './app-export.js?v=20261203140232';

// ── 이미지 생성 ─────────────────────────────────

export function pendingSlides() {
  return slides().filter((s) => usesImage(s) && hasContent(s) && !s.slot.image);
}

export const QUALITY_RANK = ['low', 'medium', 'high', 'xhigh', 'max'];

/** 썸네일 옵션이 켜져 있으면 최소 high, 기본 품질이 더 높으면 기본 품질을 따름 */
export function qualityFor(slide) {
  const base = state.settings.quality;
  if (slide.kind !== 'cover' || !state.settings.coverHigh) return base;
  return QUALITY_RANK.indexOf(base) > QUALITY_RANK.indexOf('high') ? base : 'high';
}

/** 톤 기준 이미지 참고 강도 (예전 체크박스 설정도 읽음) */
export const refStrength = () => state.settings.refStrength
  ?? (state.settings.coverReference === false ? 'weak' : 'medium');
const attachesReference = () => refStrength() !== 'weak';

export function sizeKeyFor(slide, willHaveBase = Boolean(toneBase())) {
  const { width, height } = currentSize();
  const shape = imageShapeFor(slide.kind, width, height, slide.layout);
  let provider;
  try { provider = getProvider(state.settings.provider); } catch { return shape; }
  const size = provider.sizeFor?.(shape) ?? shape;
  const base = toneBase();
  const isBase = base && base.slot === slide.slot;
  return !isBase && willHaveBase && attachesReference() && provider.supportsReference ? `${size}+ref` : size;
}

/** 본문 장을 만들 때 썸네일을 참고 이미지로 함께 보낼지 */
/** 이 장을 만들 때 톤 기준 이미지를 참고 이미지로 함께 보낼지 */
export function usesReference(slide, provider, base = toneBase()) {
  return Boolean(base && base.slot !== slide.slot && attachesReference() && provider?.supportsReference);
}

/** 대상 장들의 예상 비용. 하나라도 추정 불가면 unknown 에 개수 */
export function costOf(targets) {
  let usd = 0;
  let unknown = 0;
  let measured = 0;
  const baseComing = Boolean(toneBase()) || targets.some((t) => t.kind === 'cover');
  for (const slide of targets) {
    const est = estimateCost(currentModel(), qualityFor(slide), sizeKeyFor(slide, baseComing));
    if (!est) { unknown += 1; continue; }
    usd += est.usd;
    if (est.measured) measured += 1;
  }
  return { usd, unknown, measured, total: targets.length };
}

export function costText(targets) {
  const c = costOf(targets);
  if (c.unknown === c.total) return '예상 비용은 첫 생성 후 표시';
  const basis = c.measured === c.total ? '실측 평균' : c.measured ? `실측 ${c.measured}/${c.total}장` : '추정';
  const extra = c.unknown ? ` + ${c.unknown}장 미정` : '';
  return `예상 약 ${formatUsd(c.usd)} · ${formatKrw(c.usd)}${extra} (${basis})`;
}

export function updateActions() {
  const pending = pendingSlides();
  const gen = $('generate');
  gen.disabled = state.busy || pending.length === 0;
  gen.textContent = state.busy ? '생성 중…' : `이미지 생성 (${pending.length}장)`;
  $('downloadZip').disabled = state.busy;
  $('cost').textContent = pending.length ? costText(pending) : '';

  const spend = getSpend();
  renderToneStrip();
  $('spendTotal').textContent = `누적 실사용 ${formatUsd(spend.usd)} · ${formatKrw(spend.usd)} (${spend.count}회)`;
  const since = new Date(spend.since);
  $('spend').title = Number.isNaN(since.getTime()) ? '' : `${since.toLocaleDateString('ko-KR')}부터 이 브라우저에서 생성한 합계`;
}

export async function generate(targets) {
  if (!targets.length) return;
  if (!state.apiKey) {
    toggleSettings(true);
    $('apiKey').focus();
    return notify('OpenAI API 키를 먼저 입력하세요.', 'error');
  }
  let provider;
  try { provider = getProvider(state.settings.provider); } catch (e) { return notify(e.message, 'error'); }

  hideNotice();
  state.busy = true;
  targets.forEach((s) => { s.slot.status = 'loading'; s.slot.error = ''; });
  scheduleRender();

  const { width, height } = currentSize();
  // 톤 기준이 아직 없으면 썸네일을 먼저 만들어 기준으로 삼음 (있으면 전부 동시에)
  const cover = toneBase() ? null : targets.find((t) => t.kind === 'cover');
  const queue = targets.filter((t) => t !== cover);
  let done = 0;
  showLoader(targets.length);
  if (cover) {
    await generateOne(provider, cover, width, height);
    done += 1;
    updateLoader(done, targets.length);
    scheduleRender();
  }
  const worker = async () => {
    while (queue.length) {
      const slide = queue.shift();
      await generateOne(provider, slide, width, height);
      done += 1;
      updateLoader(done, targets.length);
      scheduleRender();
    }
  };
  try {
    if (queue.length) await Promise.all(Array.from({ length: Math.min(state.settings.concurrency, queue.length) }, worker));
  } finally {
    hideLoader();
  }

  state.busy = false;
  const failed = targets.filter((s) => s.slot.status === 'error');
  if (failed.length) notify(`${failed.length}장 생성에 실패했습니다. 카드의 메시지를 확인하세요.`, 'error');
  scheduleRender();
}

export function renderToneStrip() {
  const strip = $('toneStrip');
  const base = toneBase();
  strip.hidden = !base;
  if (!base) return;
  const what = base.kind === 'photo' ? '직접 넣은 사진' : 'AI 이미지';
  const where = base.slide.kind === 'cover' ? '#1 썸네일' : `#${base.slide.index}`;
  const mode = { strong: '그림체 최대한 맞춤', medium: '그림체만 참고 · 장면은 다르게', weak: '색감만 반영' }[refStrength()];
  $('toneLabel').textContent = `톤 기준: ${where} ${what} · ${mode}${base.manual ? ' · 직접 지정' : ''}`;
  $('toneChips').innerHTML = extractPalette(base.slot.image)
    .map((c) => `<span class="chip" style="background:${c}" title="${c}"></span>`).join('');
}

// ── 생성 중 로딩 화면 ─────────────────────────

export const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function showLoader(total) {
  updateLoader(0, total);
  $('loader').hidden = false;
  const video = $('loaderVideo');
  if (!reduceMotion()) video.play().catch(() => { /* 자동 재생이 막히면 포스터 이미지만 표시 */ });
}

export function updateLoader(done, total) {
  $('loaderCount').textContent = `${done} / ${total}장 완료`;
  $('loaderBar').style.width = `${total ? (done / total) * 100 : 0}%`;
}

export function hideLoader() {
  $('loader').hidden = true;
  $('loaderVideo').pause();
}

export async function generateOne(provider, slide, width, height) {
  const { slot } = slide;
  // 다시 생성하면 권하는 구도를 다음 것으로 (같은 느낌 반복 방지)
  if (slot.image && slot.source === 'ai') slot.shotShift = (slot.shotShift ?? 0) + 1;
  // 톤 기준 이미지: 대표 색은 항상(무료), 그림 자체는 설정이 켜져 있을 때만 참고 이미지로 함께 보냄
  const base = toneBase();
  const baseImage = base && base.slot !== slot ? base.slot.image : null;
  const palette = baseImage ? extractPalette(baseImage) : [];
  const withReference = usesReference(slide, provider, base);
  const prompt = buildImagePrompt({
    kind: slide.kind,
    layout: slide.layout,
    title: plainText(state.title),
    text: slide.kind === 'body' ? plainText(slot.text) : '',
    bodies: state.bodies.map((b) => plainText(b.text)),
    style: (IMAGE_STYLES.find((st) => st.id === state.settings.imageStyle) ?? IMAGE_STYLES[0]).text,
    palette,
    withReference,
    referenceKind: base?.kind ?? 'ai',
    strength: refStrength(),
    textPos: slide.textPos ?? 'bottom',
    shot: slide.kind === 'body' && slide.layout === 'basic'
      ? SHOTS[((slide.index - 2) + (slot.shotShift ?? 0)) % SHOTS.length]
      : null,
  });
  const model = currentModel();
  const quality = qualityFor(slide);
  const shape = imageShapeFor(slide.kind, width, height, slide.layout);
  try {
    const result = await provider.generate({
      prompt, shape, quality, model, apiKey: state.apiKey, reference: withReference ? baseImage : null,
    });
    const { src, usage } = typeof result === 'string' ? { src: result, usage: null } : result;
    slot.image = await loadImage(src);
    slot.source = 'ai';
    slot.focus = CENTER();
    slot.status = 'done';

    // 실제 비용 기록: 응답에 사용량이 있을 때만 (단가를 모르면 금액은 비움)
    if (usage) {
      const usd = costFromUsage(model, usage);
      slot.lastUsage = { usd, quality, outputTokens: usage.output_tokens, reference: withReference };
      if (usd != null) {
        addSpend(usd);
        const size = provider.sizeFor?.(shape) ?? shape;
        recordUsage(model, quality, withReference ? `${size}+ref` : size, usd);
      }
    } else {
      slot.lastUsage = null;
    }
  } catch (e) {
    slot.status = 'error';
    slot.error = e?.message || String(e);
  }
}

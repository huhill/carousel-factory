// 원문으로 구성 · 인스타 캡션

import { clearRecords, exportCount, exportRecords, hasDrafts, initDrafts, pastLeft, scoreText, showDrafts } from './app-drafts.js?v=20261208174319';
import { COMPOSE_MODES, MAX_BODY_COUNT, TEST_BODY_COUNT, TEXT_EFFORTS, TEXT_MODEL } from './config.js?v=20261208174319';
import { addSpend, formatKrw, formatUsd } from './pricing.js?v=20261208174319';
import { buildComposeRequest, normalizeComposition, TONES } from './compose.js?v=20261208174319';
import { issueText, liveIssues, makeChecker, SHORT_TEXT } from './fact-check.js?v=20261208174319';
import { requestStructured } from './providers/openai-text.js?v=20261208174319';
import { $, checkedText, makeBody, saveDraft, slides, state } from './app-state.js?v=20261208174319';
import { changed, notify } from './app-ui.js?v=20261208174319';
import { toggleSettings } from './app-settings.js?v=20261208174319';
import { updateActions } from './app-generate.js?v=20261208174319';

// ── 시작 ───────────────────────────────────────

// ── 원문으로 카드 구성 ─────────────────────────

export function initCompose() {
  const dialog = $('composeDialog');
  $('composeCount').innerHTML = '<option value="auto">자동 (내용에 맞게)</option>'
    + Array.from({ length: MAX_BODY_COUNT - 1 }, (_, i) => i + 2)
      .map((n) => `<option value="${n}">${n}장</option>`).join('');
  $('composeTone').innerHTML = TONES.map((t) => `<option value="${t.id}">${t.label}</option>`).join('');
  $('composeEffort').innerHTML = TEXT_EFFORTS.map((e) => `<option value="${e.id}">${e.label}</option>`).join('');
  $('composeEffort').value = state.settings.composeEffort ?? TEXT_MODEL.reasoning;
  $('composeEffort').addEventListener('change', () => { state.settings.composeEffort = $('composeEffort').value; saveDraft(); });
  $('composeMode').innerHTML = COMPOSE_MODES.map((m) => `<option value="${m.id}">${m.label}</option>`).join('');
  $('composeMode').value = COMPOSE_MODES.some((m) => m.id === state.settings.composeMode) ? state.settings.composeMode : COMPOSE_MODES[0].id;
  $('composeMode').addEventListener('change', () => { state.settings.composeMode = $('composeMode').value; updateModeInfo(); saveDraft(); });
  $('tallyClear').addEventListener('click', () => { if (confirm('시안과 선택 기록을 모두 지울까요? 내보내지 않은 기록은 되살릴 수 없어요.')) { clearRecords(); updateModeInfo(); } });
  $('tallyExport').addEventListener('click', exportRecords);
  $('draftReopen').addEventListener('click', () => { dialog.close(); showDrafts(); });
  initDrafts({
    onChange: updateModeInfo,
    confirm: confirmReplace,
    apply: (result, record) => finishCompose(result, record.source, record.usd, 'auto'),
  });
  const source = $('composeSource');
  const updateLength = () => { $('composeLength').textContent = `${[...source.value].length.toLocaleString('ko-KR')}자`; };
  source.addEventListener('input', updateLength);
  $('composeOpen').addEventListener('click', () => {
    $('composeError').hidden = true;
    updateLength();
    updateModeInfo();
    dialog.showModal();
    source.focus();
  });
  $('composeClose').addEventListener('click', () => dialog.close());
  $('composeRun').addEventListener('click', runCompose);
}

export async function runCompose() {
  const source = $('composeSource').value.trim();
  const showError = (text) => { $('composeError').textContent = text; $('composeError').hidden = false; };
  $('composeError').hidden = true;
  if ([...source].length < 30) return showError('원문을 30자 이상 붙여넣어 주세요.');
  if (!state.apiKey) {
    $('composeDialog').close();
    toggleSettings(true);
    $('apiKey').focus();
    return notify('OpenAI API 키를 먼저 입력하세요.', 'error');
  }
  const mode = $('composeMode').value;
  if (mode === 'single' && !confirmReplace()) return;

  // 시안을 장마다 견주려면 두 시안의 장수가 같아야 함
  const exact = mode !== 'single';
  const count = exact && $('composeCount').value === 'auto' ? String(TEST_BODY_COUNT) : $('composeCount').value;
  const makeRequest = (guide) => buildComposeRequest({
    source,
    slideCount: count === 'auto' ? 'auto' : Number(count),
    tone: $('composeTone').value,
    allowSchedule: $('composeSchedule').checked,
    exact,
    guide,
  });
  const effort = $('composeEffort').value || TEXT_MODEL.reasoning;
  const btn = $('composeRun');
  btn.disabled = true;
  btn.textContent = '구성 중… (수십 초 걸릴 수 있어요)';
  try {
    if (mode === 'single') {
      const { result, usd } = await composeOnce(TEXT_MODEL, effort, makeRequest('now'));
      finishCompose(result, source, usd, count);
      return;
    }
    const sides = [{ id: 'now', name: '새 프롬프트' }, { id: 'trial', name: '최종안' }];
    // 좌우는 동전 던지기. 단, 세 번 내리 같은 쪽이면 다음은 바꿈 (4:0 방지)
    const past = pastLeft().slice(-3);
    const stuck = past.length === 3 && past.every((id) => id === past[0]);
    if (stuck ? past[0] === 'now' : Math.random() < 0.5) sides.reverse();
    const settled = await Promise.allSettled(sides.map((v) => composeOnce(TEXT_MODEL, effort, makeRequest(v.id))));
    const drafts = settled.flatMap((r, k) => (r.status === 'fulfilled' ? [{ ...sides[k], result: r.value.result }] : []));
    const failed = settled.find((r) => r.status === 'rejected');
    if (!drafts.length) throw failed.reason;
    const usd = settled.reduce((sum, r) => sum + (r.value?.usd ?? r.reason?.usd ?? 0), 0);
    $('composeDialog').close();
    showDrafts({
      drafts,
      source,
      blind: true,
      effort,
      count: Number(count),
      usd,
      note: failed ? `시안 하나는 만들지 못했어요 (이번은 기록하지 않음): ${failed.reason?.message || failed.reason}` : '',
    });
  } catch (e) {
    showError(e?.message || String(e));
  } finally {
    btn.disabled = false;
    btn.textContent = '카드 만들기';
    updateModeInfo();
  }
}

function confirmReplace() {
  const hasText = state.title.trim() || state.bodies.some((b) => b.text.trim() || b.schedule.rows.some((r) => r.value.trim()));
  return !hasText || confirm('지금 카드의 글을 새 내용으로 바꿉니다. 진행할까요?');
}

/** 글 모델에 한 번 요청하고 비용 기록 */
async function composeOnce(model, reasoning, request) {
  const { data, usage } = await requestStructured({ apiKey: state.apiKey, model: model.id, reasoning, ...request });
  const result = normalizeComposition(data);
  const usd = usage
    ? ((usage.input_tokens ?? 0) * model.price.input + (usage.output_tokens ?? 0) * model.price.output) / 1e6
    : null;
  if (usd != null) addSpend(usd);
  // 원문 정보가 부족하면 카드는 그대로 두고 창에서 안내만
  if (result.insufficient || !result.slides.length) {
    throw Object.assign(new Error(`원문 정보가 부족해 카드를 만들지 않았어요. ${result.missing || '기사, 보도자료, 메모처럼 구체적인 내용이 담긴 글을 더 붙여넣어 주세요.'}`
      + (usd != null ? ` (이번 요청 비용 ${formatKrw(usd)})` : '')), { usd });
  }
  return { result, usd };
}

function finishCompose(result, source, usd, count) {
  const flagged = applyComposition(result, source);
  const fewer = count !== 'auto' && result.slides.length < Number(count)
    ? ` 원문 내용에 맞춰 본문을 ${count}장 대신 ${result.slides.length}장으로 줄였어요.` : '';
  const review = flagged ? ` '확인 필요' 표시가 ${flagged}곳 있으니 원문과 비교해 보세요.` : '';
  const cost = usd != null ? ` (실사용 ${formatUsd(usd)} · ${formatKrw(usd)})` : '';
  notify(`카드 ${result.slides.length + 2}장과 캡션을 만들었습니다.${cost} 글자를 눌러 다듬은 뒤 이미지를 생성하세요.${fewer}${review}`);
  if ($('composeDialog').open) $('composeDialog').close();
}

/** 원문 구성 창의 시험 기록·지난 시안 버튼 */
function updateModeInfo() {
  const single = $('composeMode').value === 'single';
  $('composeCount').options[0].textContent = single ? '자동 (내용에 맞게)' : `자동 (시안 비교는 ${TEST_BODY_COUNT}장 고정)`;
  $('tallyRow').hidden = single && !exportCount();
  $('tallyText').textContent = scoreText();
  $('tallyExport').textContent = `기록 내보내기 (${exportCount()}세트)`;
  $('tallyExport').disabled = !exportCount();
  $('draftReopen').hidden = !hasDrafts();
}

/** 카드에 반영하고 원문과 대조. @returns {number} 확인이 필요한 곳 수 */
export function applyComposition(result, source = '') {
  state.title = result.title;
  state.titleAlts = [...new Set([result.title, ...(result.titleAlternatives ?? [])].filter(Boolean))];
  // 후보 타이틀 모두 같은 핵심어 (주제가 같으므로)
  if (result.fileKeyword) for (const t of state.titleAlts) state.fileKeys[t] = result.fileKeyword;
  if (result.cta) state.cta = result.cta;
  state.bodies = result.slides.map((sl) => makeBody(sl.text, sl.layout, sl.layout === 'schedule'
    ? { rows: sl.rows, captions: sl.captions.join('\n') }
    : null));
  const check = source ? makeChecker(source) : () => [];
  state.bodies.forEach((b, i) => {
    const sl = result.slides[i];
    b.check = check(checkedText({ kind: 'body', ...b }), sl.evidence);
    if (sl.layout !== 'schedule' && [...sl.text].length < SHORT_TEXT) b.check.push({ type: 'short', value: '' });
  });
  // 후보를 바꿔 끼워도 그 타이틀에 있는 문제만 보이도록 후보 전체를 한꺼번에 검사
  state.cover.check = state.titleAlts.flatMap((t) => check(t));
  state.ctaSlot.check = check(state.cta);
  state.captionCheck = check(result.caption);
  state.caption = result.caption;
  state.hashtags = result.hashtags.join(' ');
  renderCaption();
  changed();
  updateActions();
  return slides().filter((s) => liveIssues(s.slot.check, checkedText(s)).length).length
    + (liveIssues(state.captionCheck, state.caption).length ? 1 : 0);
}

// ── 인스타 캡션 ────────────────────────────────

export function initCaption() {
  $('captionText').addEventListener('input', () => { state.caption = $('captionText').value; renderCaptionCheck(); saveDraft(); });
  $('captionCheckOk').addEventListener('click', () => { state.captionCheck = []; renderCaptionCheck(); saveDraft(); });
  $('captionTags').addEventListener('input', () => { state.hashtags = $('captionTags').value; saveDraft(); });
  $('captionCopy').addEventListener('click', async () => {
    const text = captionForCopy();
    try {
      await navigator.clipboard.writeText(text);
      $('captionCopy').textContent = '복사됨 ✓';
    } catch {
      // 클립보드 권한이 없으면 직접 선택해서 복사할 수 있게
      $('captionText').select();
      $('captionCopy').textContent = 'Ctrl+C 로 복사하세요';
    }
    setTimeout(() => { $('captionCopy').textContent = '캡션 복사'; }, 1800);
  });
  renderCaption();
}

function renderCaptionCheck() {
  const issues = liveIssues(state.captionCheck, state.caption);
  $('captionCheck').hidden = !issues.length;
  $('captionCheckText').textContent = `확인 필요: ${issueText(issues)}`;
}

export function renderCaption() {
  renderCaptionCheck();
  const has = Boolean(state.caption.trim() || state.hashtags.trim());
  $('captionPanel').hidden = !has;
  if (document.activeElement !== $('captionText')) $('captionText').value = state.caption;
  if (document.activeElement !== $('captionTags')) $('captionTags').value = state.hashtags;
}

export function captionForCopy() {
  return [state.caption.trim(), state.hashtags.trim()].filter(Boolean).join('\n\n');
}

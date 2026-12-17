// 원문으로 구성 · 인스타 캡션

import { MAX_BODY_COUNT, TEXT_EFFORTS, TEXT_MODEL } from './config.js?v=20261217155649';
import { addSpend, formatKrw, formatUsd } from './pricing.js?v=20261217155649';
import { KIND_LABELS, modernBlock, normalizeComposition, TONES } from './compose.js?v=20261217155649';
import { composeOnce } from './compose-check.js?v=20261217155649';
import { planNote, resultTexts, reviewNote, runPlan, runWrite, SCORE_KEYS, selectPlan, signatureCheck, signatureText } from './compose-v5.js?v=20261217155649';
import { emptyLinks, fetchLinks, hasChoice, pickedModern, renderPicker } from './modern-picker.js?v=20261217155649';
import { issueText, liveIssues, makeChecker, SHORT_TEXT } from './fact-check.js?v=20261217155649';
import { $, checkedText, makeBody, saveDraft, slides, state } from './app-state.js?v=20261217155649';
import { changed, notify } from './app-ui.js?v=20261217155649';
import { toggleSettings } from './app-settings.js?v=20261217155649';
import { updateActions } from './app-generate.js?v=20261217155649';

// ── 시작 ───────────────────────────────────────

// ── 원문으로 카드 구성 ─────────────────────────

export function initCompose() {
  const dialog = $('composeDialog');
  $('composeCount').innerHTML = '<option value="auto">자동 (내용에 맞게)</option>'
    + Array.from({ length: MAX_BODY_COUNT - 1 }, (_, i) => i + 2)
      .map((n) => `<option value="${n}">${n}장</option>`).join('');
  $('composeTone').innerHTML = TONES.map((t) => `<option value="${t.id}">${t.label}</option>`).join('');
  // 기본은 AI 가 원문을 보고 판단. 판단이 틀렸을 때만 골라서 다시 구성
  $('composeKind').innerHTML = '<option value="auto">자동 (AI가 판단)</option>'
    + Object.entries(KIND_LABELS).map(([id, label]) => `<option value="${id}">${label}</option>`).join('');
  $('composeEffort').innerHTML = TEXT_EFFORTS.map((e) => `<option value="${e.id}">${e.label}</option>`).join('');
  $('composeEffort').value = state.settings.composeEffort ?? TEXT_MODEL.reasoning;
  $('composeEffort').addEventListener('change', () => { state.settings.composeEffort = $('composeEffort').value; saveDraft(); });
  const source = $('composeSource');
  // 원문이 바뀌면 찾은 후보·기획안은 다시 (적어 둔 직접 입력 방향은 남김)
  source.addEventListener('input', () => { updateLength(); clearPlans(); if (hasChoice(links)) resetLinks(); });
  $('composeModern').addEventListener('change', () => { clearPlans(); resetLinks(); });
  $('composePlanMode').addEventListener('change', clearPlans);
  for (const id of ['composeCount', 'composeTone', 'composeKind', 'composeSchedule']) $(id).addEventListener('change', clearPlans);
  $('composeOpen').addEventListener('click', () => {
    $('composeError').hidden = true;
    updateLength();
    if ($('composeModern').checked && !links) resetLinks();
    dialog.showModal();
    if (!plans) source.focus();
  });
  $('composeClose').addEventListener('click', () => dialog.close());
  $('composeRun').addEventListener('click', runCompose);
}

const updateLength = () => { $('composeLength').textContent = `${[...$('composeSource').value].length.toLocaleString('ko-KR')}자`; };
const showError = (text) => { $('composeError').textContent = text; $('composeError').hidden = false; };
const spendText = (usd) => (usd != null ? ` (이번 요청 비용 ${formatKrw(usd)})` : '');

function readOpts() {
  const count = $('composeCount').value;
  return {
    source: $('composeSource').value.trim(),
    slideCount: count === 'auto' ? 'auto' : Number(count),
    tone: $('composeTone').value,
    allowSchedule: $('composeSchedule').checked,
    modern: pickedModern(links),
    kind: $('composeKind').value,
  };
}

function needsApiKey() {
  if (state.apiKey) return false;
  $('composeDialog').close();
  toggleSettings(true);
  $('apiKey').focus();
  notify('OpenAI API 키를 먼저 입력하세요.', 'error');
  return true;
}

const hasCardText = () => state.title.trim() || state.bodies.some((b) => b.text.trim() || b.schedule.rows.some((r) => r.value.trim()));

export async function runCompose() {
  $('composeError').hidden = true;
  // 기획안을 받아 둔 상태: 고른 안으로 쓰기
  if (plans) return writePicked();
  const source = $('composeSource').value.trim();
  if ([...source].length < 30) return showError('원문을 30자 이상 붙여넣어 주세요.');
  if (needsApiKey()) return;

  const btn = $('composeRun');
  // 요즘 이야기로 시작: 후보를 먼저 받아 보여주고, 고른 뒤 다시 누르면 구성
  if ($('composeModern').checked && !hasChoice(links)) {
    btn.disabled = true;
    btn.textContent = '요즘 이야기 찾는 중…';
    try {
      links = await fetchLinks(state.apiKey, source, links);
      renderLinks();
      updateActions();
    } catch (e) {
      showError(e?.message || String(e));
    } finally {
      btn.disabled = false;
      runLabel();
    }
    return;
  }
  const opts = readOpts();
  const reasoning = $('composeEffort').value || TEXT_MODEL.reasoning;
  let usd = null;
  const spend = (v) => { usd = (usd ?? 0) + v; addSpend(v); };
  btn.disabled = true;
  try {
    if ($('composePlanMode').checked && opts.kind !== 'notice') {
      // 선택 기능: 기획 세 안을 먼저 받아 보여주고, 사람이 고르면 집필 (runCompose 다시 → writePicked)
      btn.textContent = '기획 세 안 만드는 중… (수십 초 걸릴 수 있어요)';
      const data = await runPlan({ apiKey: state.apiKey, reasoning, opts, onSpend: spend });
      const pick = selectPlan(data);
      if (data.insufficient || !Array.isArray(data.plans) || data.plans.length !== 3) {
        throw new Error(`원문 정보가 부족해 기획을 만들지 못했어요. ${data.missing || pick.reason || '구체적인 내용이 담긴 글을 더 붙여넣어 주세요.'}`);
      }
      setPlans({ data, opts, picked: pick.index ?? firstAlive(data) });
      updateActions();
      notify(`기획 세 안을 만들었어요${spendText(usd)}. 하나 고르고 '고른 기획으로 쓰기'를 누르세요.`);
      return;
    }
    // 기본: 한 번에 쓰고 본문만 가볍게 검토 (공지는 검토 없음)
    if (hasCardText() && !confirm('지금 카드의 글을 새 내용으로 바꿉니다. 진행할까요?')) return;
    btn.textContent = '구성 중… (수십 초 걸릴 수 있어요)';
    const onStep = () => { btn.textContent = '빠진 설명이 없는지 검토하는 중…'; };
    finishCompose(await composeOnce({ apiKey: state.apiKey, reasoning, opts, onSpend: spend, onStep }), opts, usd, null);
  } catch (e) {
    showError((e?.message || String(e)) + spendText(usd));
  } finally {
    btn.disabled = false;
    runLabel();
  }
}

/** 고른 기획안으로 집필 (호출 2) */
async function writePicked() {
  if (needsApiKey()) return;
  const { data: planData, opts, picked } = plans;
  const plan = planData.plans[picked - 1];
  if (!plan) return showError('기획안을 하나 골라 주세요.');
  if ((plan.essential_missing ?? []).length
    && !confirm(`이 기획안은 꼭 필요한 자료가 빠져 있어요: ${plan.essential_missing.join(' / ')}\n\n그래도 이 안으로 쓸까요?`)) return;
  if (hasCardText() && !confirm('지금 카드의 글을 새 내용으로 바꿉니다. 진행할까요?')) return;
  const btn = $('composeRun');
  const reasoning = $('composeEffort').value || TEXT_MODEL.reasoning;
  let usd = null;
  const spend = (v) => { usd = (usd ?? 0) + v; addSpend(v); };
  btn.disabled = true;
  btn.textContent = '고른 기획으로 쓰는 중… (수십 초 걸릴 수 있어요)';
  try {
    const onStep = () => { btn.textContent = '처음 읽는 독자 눈으로 다시 검토하는 중…'; };
    const data = await runWrite({ apiKey: state.apiKey, reasoning, opts, planData, index: picked, onSpend: spend, onStep });
    finishCompose(data, opts, usd, { plan, planData });
  } catch (e) {
    showError((e?.message || String(e)) + spendText(usd));
  } finally {
    btn.disabled = false;
    runLabel();
  }
}

/** 받은 글을 카드에 반영하고 알림. v5 = { plan, planData } (기획 세 안으로 썼을 때만, 아니면 null) */
function finishCompose(data, opts, usd, v5) {
  const result = normalizeComposition(data);
  // 원문 정보가 부족하면 카드는 그대로 두고 창에서 안내만
  if (result.insufficient || !result.slides.length) {
    throw new Error(`원문 정보가 부족해 카드를 만들지 않았어요. ${result.missing || '기사, 보도자료, 메모처럼 구체적인 내용이 담긴 글을 더 붙여넣어 주세요.'}`);
  }
  const flagged = applyComposition(result, opts.source + modernBlock(opts.modern), { emptyCta: Boolean(v5) || Boolean(data.review_notes) });
  const count = opts.slideCount;
  const fewer = count !== 'auto' && result.slides.length < count
    ? ` 원문 내용에 맞춰 본문을 ${count}장 대신 ${result.slides.length}장으로 줄였어요.` : '';
  const review = flagged ? ` '확인 필요' 표시가 ${flagged}곳 있으니 원문과 비교해 보세요.` : '';
  const sig = v5 ? signatureText(signatureCheck(v5.planData.signature_elements, resultTexts(result))) : '';
  const kindNote = !v5 && opts.kind === 'auto' ? ` '${KIND_LABELS[result.kind]}' 구성으로 썼어요.` : '';
  const again = v5 ? ' 다른 기획안으로 다시 쓰려면 원문 구성 창을 다시 여세요(기획안은 남아 있어요).' : '';
  notify(`카드 ${result.slides.length + 2}장과 캡션을 만들었습니다.${usd != null ? ` (실사용 ${formatUsd(usd)} · ${formatKrw(usd)})` : ''} 글자를 눌러 다듬은 뒤 이미지를 생성하세요.${v5 ? ` ${planNote(v5.plan)}.` : ''}${data.review_notes ? ` ${reviewNote(data)}` : ''}${kindNote}${fewer}${review}${sig ? ` ⚠ ${sig}` : ''}${again}`,
    sig ? 'error' : undefined);
  $('composeDialog').close();
}

// ── 기획안 세 개 고르기 ────────────────────────

let plans = null; // { data, opts, picked } : 받아 둔 기획안 (원문·설정이 바뀌면 지움)

const firstAlive = (data) => [1, 2, 3].find((i) => !(data.evaluations ?? []).find((e) => e.plan_id === i)?.disqualified) ?? null;

function clearPlans() {
  if (!plans) return;
  plans = null;
  $('composePlans').hidden = true;
  $('composePlans').replaceChildren();
  runLabel();
}

function setPlans(next) {
  plans = next;
  renderPlans();
  runLabel();
}

/** 자동 제작 원고 검수에서: 받아 둔 기획안으로 원문 구성 창 열기 (기획 호출 없이 집필만) */
export function openComposeWithPlans({ source, opts, planData, index }) {
  $('composeSource').value = source;
  updateLength();
  if (opts?.slideCount) $('composeCount').value = String(opts.slideCount);
  if (opts?.tone) $('composeTone').value = opts.tone;
  $('composeKind').value = 'auto';
  $('composeSchedule').checked = opts?.allowSchedule !== false;
  $('composeModern').checked = false;
  $('composePlanMode').checked = true;
  resetLinks();
  setPlans({ data: planData, opts: { ...opts, source, kind: 'auto' }, picked: index ?? firstAlive(planData) });
  $('composeError').hidden = true;
  $('composeDialog').showModal();
}

function renderPlans() {
  const box = $('composePlans');
  const { data, picked } = plans;
  const evals = new Map((data.evaluations ?? []).map((e) => [e.plan_id, e]));
  const rec = selectPlan(data).index;
  const head = document.createElement('p');
  head.className = 'modern-head';
  head.innerHTML = '어떤 기획으로 쓸까요? <small>AI가 매긴 점수와 추천은 참고만 하세요. 고른 안으로 글을 쓰고 한 번 더 검토할 때 비용이 들어요(약 30~40원).</small>';
  const rows = data.plans.map((p, k) => {
    const i = k + 1;
    const ev = evals.get(i) ?? {};
    const total = SCORE_KEYS.reduce((sum, key) => sum + (Number(ev[key]) || 0), 0);
    const label = document.createElement('label');
    label.className = `plan-option${ev.disqualified ? ' out' : ''}`;
    label.innerHTML = '<input type="radio" name="composePlan"><div><b class="plan-title"></b><dl></dl><small class="modern-check"></small></div>';
    const radio = label.querySelector('input');
    radio.value = String(i);
    radio.checked = i === picked;
    radio.disabled = Boolean(ev.disqualified);
    radio.addEventListener('change', () => { plans.picked = i; runLabel(); });
    label.querySelector('.plan-title').textContent = `${p.plan_type} · ${total}점${i === rec ? ' · 추천' : ''}`;
    const dl = label.querySelector('dl');
    for (const [name, value] of [['표지 제목', p.headline], ['첫 장', p.first_slide], ['결말', p.ending_line], ['보낼 상대', p.send_line], ['분위기', `${p.opening_type} · ${p.mood}`], ['약점', ev.weakness]]) {
      if (!value) continue;
      const dt = document.createElement('dt');
      dt.textContent = name;
      const dd = document.createElement('dd');
      dd.textContent = value;
      dl.append(dt, dd);
    }
    const warn = ev.disqualified ? '탈락: 원문과 맞지 않거나 사실을 비튼 안이에요.'
      : (p.essential_missing ?? []).length ? `꼭 필요한 자료가 빠져 있어요: ${p.essential_missing.join(' / ')}` : '';
    label.querySelector('.modern-check').textContent = warn;
    return label;
  });
  const again = document.createElement('button');
  again.type = 'button';
  again.className = 'ghost';
  again.textContent = '기획 다시 만들기';
  again.addEventListener('click', () => { clearPlans(); runCompose(); });
  box.replaceChildren(head, ...rows, again);
  box.hidden = false;
}

// ── 요즘 이야기 후보 ──────────────────────────

let links = null; // 고르기 상태 (modern-picker)

/** 체크하면 빈 고르기 화면(AI 후보 찾기 · 직접 입력), 풀면 숨김 */
function resetLinks() {
  const on = $('composeModern').checked;
  links = on ? emptyLinks(links?.hint ?? '') : null;
  if (on) renderLinks();
  else { $('composeLinks').hidden = true; $('composeLinks').replaceChildren(); }
  runLabel();
}

function runLabel() {
  if (plans) { $('composeRun').textContent = plans.picked ? `${plans.picked}안으로 글 쓰기 (약 30~40원)` : '기획안을 하나 고르세요'; return; }
  $('composeRun').textContent = !links ? '카드 만들기' : hasChoice(links) ? '고른 이야기로 카드 만들기' : 'AI 후보 찾기 (약 5원)';
}

function renderLinks() {
  renderPicker($('composeLinks'), links, {
    name: 'composeLink', source: () => $('composeSource').value, apiKey: () => state.apiKey,
    notReady: () => ([...$('composeSource').value.trim()].length < 30 ? '원문을 30자 이상 먼저 붙여넣어 주세요.' : ''),
    onChange: () => { clearPlans(); runLabel(); }, onSpend: updateActions,
  });
}

/** AI 가 준 글을 원문과 대조해 장마다 확인할 곳을 찾음 (화면은 바꾸지 않음) */
export function checkComposition(result, source = '') {
  const check = source ? makeChecker(source) : () => [];
  const titleAlts = [...new Set([result.title, ...(result.titleAlternatives ?? [])].filter(Boolean))];
  const ctaAlts = result.cta ? [...new Set([result.cta, ...(result.ctaAlternatives ?? [])])] : [];
  return {
    titleAlts,
    ctaAlts,
    bodies: result.slides.map((sl) => {
      const text = checkedText({ kind: 'body', layout: sl.layout, text: sl.text, schedule: { rows: sl.rows, captions: sl.captions.join('\n') } });
      const issues = check(text, sl.evidence);
      return sl.layout !== 'schedule' && [...sl.text].length < SHORT_TEXT ? [...issues, { type: 'short', value: '' }] : issues;
    }),
    // 후보를 바꿔 끼워도 그 타이틀에 있는 문제만 보이도록 후보 전체를 한꺼번에 검사
    cover: titleAlts.flatMap((t) => check(t)),
    cta: ctaAlts.flatMap((t) => check(t)),
    caption: check(result.caption),
  };
}

/** 카드에 반영하고 원문과 대조. @returns {number} 확인이 필요한 곳 수 */
export function applyComposition(result, source = '', opts = {}) {
  const check = checkComposition(result, source);
  state.title = result.title;
  state.titleAlts = check.titleAlts;
  // 후보 타이틀 모두 같은 핵심어 (주제가 같으므로)
  if (result.fileKeyword) for (const t of state.titleAlts) state.fileKeys[t] = result.fileKeyword;
  // 이야기 글은 CTA 를 비움 → 마지막 장은 로고만. 공지는 받은 문구가 있을 때만 바꿈
  if (result.cta || opts.emptyCta) state.cta = result.cta;
  state.ctaAlts = check.ctaAlts;
  state.bodies = result.slides.map((sl) => makeBody(sl.text, sl.layout, sl.layout === 'schedule'
    ? { rows: sl.rows, captions: sl.captions.join('\n') }
    : null));
  state.bodies.forEach((b, i) => { b.check = check.bodies[i]; });
  state.cover.check = check.cover;
  state.ctaSlot.check = check.cta;
  state.captionCheck = check.caption;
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

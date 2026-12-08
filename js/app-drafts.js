// 시안 비교: 글 시안 2개를 나란히 보고 하나를 골라 카드에 넣기
//  - 이름 숨긴 시험에서는 고르기 전까지 어느 모델이 썼는지 보이지 않고, 첫 선택만 기록
//  - 창을 닫아도 방금 만든 시안은 새로고침 전까지 남아 있음 (다시 만드는 비용을 아끼려고)

import { $, store } from './app-state.js?v=20261208142755';
import { issueText, makeChecker } from './fact-check.js?v=20261208142755';

const TALLY_KEY = 'cardnews.draftTest';

let current = null; // { drafts: [{ model, result }], source, blind, picked, note, onPick }

// ── 시험 기록 ──────────────────────────────────

function readTally() {
  try {
    const t = JSON.parse(store.get(TALLY_KEY) || '{}');
    return t && typeof t === 'object' ? t : {};
  } catch { return {}; }
}
function addTally(id) {
  const t = readTally();
  t[id] = (Number(t[id]) || 0) + 1;
  store.set(TALLY_KEY, JSON.stringify(t));
}
export function tallyText(models) {
  const t = readTally();
  const n = (id) => Number(t[id]) || 0;
  return `${models.map((m) => `${m.name} ${n(m.id)}`).join(' : ')}${n('none') ? ` · 둘 다 별로 ${n('none')}` : ''}`;
}
export const clearTally = () => store.del(TALLY_KEY);

// ── 화면 ───────────────────────────────────────

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

/** 원문 대조에서 걸린 곳 (카드에 넣기 전 미리 알려줌) */
function issuesOf(result, source) {
  const check = makeChecker(source);
  return [
    ['제목', check(result.title)],
    ...result.slides.map((s, i) => [`${i + 2}장`, check([s.text, ...s.rows.flatMap((r) => [r.label, r.value]), ...s.captions].join('\n'), s.evidence)]),
    ['마지막 장', check(result.cta)],
    ['캡션', check(result.caption)],
  ].filter(([, list]) => list.length).map(([where, list]) => `${where}: ${issueText(list)}`);
}

function draftColumn(draft, i) {
  const { result, model } = draft;
  const named = !current.blind || current.picked;
  const col = el('section', 'draft-col');
  col.append(el('h3', '', `시안 ${'AB'[i]}${named ? ` · ${model.name}` : ''}`));
  col.append(el('p', 'draft-title', result.title));
  if (result.titleAlternatives.length) {
    const alts = el('details', 'draft-more');
    alts.append(el('summary', '', `다른 제목 ${result.titleAlternatives.length}개`));
    result.titleAlternatives.forEach((t) => alts.append(el('p', '', t.replace(/\n/g, ' '))));
    col.append(alts);
  }
  const list = el('ol', 'draft-slides');
  list.start = 2;
  for (const s of result.slides) {
    list.append(el('li', '', s.layout === 'schedule' ? s.rows.map((r) => `${r.label}: ${r.value}`).join('\n') : s.text));
  }
  list.append(el('li', 'draft-cta', result.cta));
  col.append(list);
  const cap = el('details', 'draft-more');
  cap.append(el('summary', '', '캡션'), el('p', '', result.caption));
  col.append(cap);
  const issues = issuesOf(result, current.source);
  if (issues.length) {
    const warn = el('details', 'draft-more draft-warn');
    warn.append(el('summary', '', `확인 필요 ${issues.length}곳`));
    issues.forEach((t) => warn.append(el('p', '', t)));
    col.append(warn);
  }
  const btn = el('button', 'primary wide', `시안 ${'AB'[i]} 넣기`);
  btn.type = 'button';
  btn.addEventListener('click', () => pick(draft));
  col.append(btn);
  return col;
}

function render() {
  const { drafts, blind, picked, note } = current;
  $('draftNote').textContent = note || (blind && !picked
    ? '어느 모델이 썼는지는 고른 뒤에 알려드려요. 실제로 올리고 싶은 쪽을 고르세요.'
    : '마음에 드는 쪽을 카드에 넣으세요.');
  $('draftCols').replaceChildren(...drafts.map(draftColumn));
  $('draftNone').hidden = !blind || picked || drafts.length < 2;
}

const names = () => current.drafts.map((d, i) => `${'AB'[i]} = ${d.model.name}`).join(', ');
const tallyModels = () => current.drafts.map((d) => d.model).sort((a, b) => a.id.localeCompare(b.id));

/** 첫 선택이면 기록하고, 시험 결과 문구를 돌려줌 */
function record(id) {
  if (!current.blind || current.drafts.length < 2) return '';
  if (!current.picked) addTally(id);
  current.picked = true;
  return `${names()} · 지금까지 ${tallyText(tallyModels())}`;
}

function pick(draft) {
  // 덮어쓰기 확인에서 취소하면 기록하지 않음
  if (!current.onPick.confirm()) return;
  const reveal = record(draft.model.id);
  $('draftDialog').close();
  current.onPick.apply(draft.result, current.source, reveal);
}

export function showDrafts(data) {
  if (data) current = { picked: false, ...data };
  if (!current) return;
  render();
  $('draftBody').scrollTop = 0;
  $('draftDialog').showModal();
}

export const hasDrafts = () => Boolean(current);

export function initDrafts(onClose) {
  $('draftClose').addEventListener('click', () => $('draftDialog').close());
  $('draftDialog').addEventListener('close', onClose);
  $('draftNone').addEventListener('click', () => {
    current.note = `기록했어요. ${record('none')}`;
    render();
  });
}

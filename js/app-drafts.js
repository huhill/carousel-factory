// 시안 비교 시험 (임시): 시안 A·B를 장마다 견줘 고르고, 선택 기록을 md 파일로 내보내기
//  - 이름 숨긴 시험에서는 '마치기'를 누를 때까지 어느 프롬프트로 썼는지 보이지 않음
//  - 시안·선택·메모는 바로 이 브라우저에 저장 (새로고침해도 남음)

import { $, store } from './app-state.js?v=20261208153209';
import { downloadBlob } from './app-export.js?v=20261208153209';
import { issueText, makeChecker } from './fact-check.js?v=20261208153209';

const TEST_ID = 'prompt-1'; // 시험이 바뀌면 새 이름으로 (지난 시험 기록은 합산·내보내기에서 빠짐)
const BLOCK = 8; // 이만큼 하면 새 프롬프트가 왼쪽·오른쪽에 같은 횟수로 나옴
const RECORDS_KEY = 'cardnews.draftRecords.v1';
const CHOICES = [['a', 'A'], ['b', 'B'], ['bad', '둘 다 별로'], ['good', '둘 다 좋다']];
const choiceName = (id) => CHOICES.find(([c]) => c === id)?.[1] ?? '선택 안 함';
const PROMPT_VERSION = new URL(import.meta.url).searchParams.get('v') ?? '';

// 기록 1개: { at, blind, effort, count, version, source, usd, note, done, drafts: [{ id, name, result }], marks: { 항목: { pick, memo } } }
let records = readRecords();
let hooks = null; // { confirm, apply, onChange }

function readRecords() {
  try {
    const list = JSON.parse(store.get(RECORDS_KEY) || '[]');
    return Array.isArray(list) ? list.filter((r) => r?.drafts?.length && r.marks) : [];
  } catch { return []; }
}
function save() {
  const text = JSON.stringify(records);
  store.set(RECORDS_KEY, text);
  $('draftSaveError').hidden = store.get(RECORDS_KEY) === text;
}

const last = () => records[records.length - 1];
const isMarked = (r) => Object.values(r.marks).some((m) => m.pick || m.memo);
/** 내보낼 기록: 시안이 둘 다 있고 하나라도 고르거나 적은 것 */
const exportable = () => records.filter((r) => r.test === TEST_ID && r.drafts.length === 2 && (r.done || isMarked(r)));

/** 새 프롬프트를 왼쪽(A)에 둘지: 예측할 수 없게 섞되 8세트 안에서 4:4 */
export function newGoesFirst() {
  const list = exportable();
  const block = list.slice(list.length - (list.length % BLOCK));
  const first = block.filter((r) => r.drafts[0].id === 'trial').length;
  return Math.random() < (BLOCK / 2 - first) / (BLOCK - block.length);
}

// ── 비교할 항목 ────────────────────────────────

const slideText = (s) => (s.layout === 'schedule'
  ? [...s.rows.map((r) => `${r.label}: ${r.value}`), ...s.captions.map((c) => `* ${c}`)].join('\n') : s.text);

/** 제목 → 본문 → 마지막 장 → 캡션 → 전체 흐름 */
function rowsOf(record) {
  const n = Math.max(...record.drafts.map((d) => d.result.slides.length));
  return [
    { key: 'title', label: '제목', text: (r) => r.title, extra: (r) => r.titleAlternatives },
    ...Array.from({ length: n }, (_, i) => ({
      key: `s${i}`, label: `${i + 2}장`, text: (r) => (r.slides[i] ? slideText(r.slides[i]) : '(이 장 없음)'), evidence: (r) => r.slides[i]?.evidence,
    })),
    { key: 'cta', label: '마지막 장', text: (r) => r.cta },
    { key: 'caption', label: '캡션', text: (r) => r.caption },
    { key: 'all', label: '전체 흐름', text: null },
  ];
}

// ── 점수 ───────────────────────────────────────

/** 마친 시험만 합산 ('전체 흐름'은 따로) */
function score() {
  const done = exportable().filter((r) => r.done);
  const parts = {};
  const all = {};
  let good = 0;
  let bad = 0;
  for (const r of done) {
    for (const [key, { pick }] of Object.entries(r.marks)) {
      const name = r.drafts['ab'.indexOf(pick)]?.name;
      if (pick && name) (key === 'all' ? all : parts)[name] = ((key === 'all' ? all : parts)[name] ?? 0) + 1;
      else if (key !== 'all' && pick === 'good') good++;
      else if (key !== 'all' && pick === 'bad') bad++;
    }
  }
  return { sets: done.length, parts, all, good, bad };
}
export function scoreText() {
  const s = score();
  if (!s.sets) return '아직 마친 시험이 없어요';
  const vs = (o) => `지금 ${o['지금 프롬프트'] ?? 0} : 새것 ${o['새 프롬프트'] ?? 0}`;
  return `${s.sets}세트 · 항목 ${vs(s.parts)} · 둘 다 좋다 ${s.good} · 둘 다 별로 ${s.bad} · 전체 흐름 ${vs(s.all)}`;
}
export const exportCount = () => exportable().length;
export const hasDrafts = () => records.length > 0;
export function clearRecords() {
  records = [];
  store.del(RECORDS_KEY);
}

// ── 내보내기 ───────────────────────────────────

const pad = (n) => String(n).padStart(2, '0');
const stamp = (at) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const quote = (text) => (text || '(없음)').split('\n').map((l) => `> ${l}`).join('\n');

export function recordsMarkdown() {
  const list = exportable();
  const out = ['# 카드뉴스 공장 시안 비교 기록', '', `- 내보낸 때: ${stamp(Date.now())}`, `- 세트: ${list.length}개`, `- 마친 시험 합계: ${scoreText()}`];
  list.forEach((r, i) => {
    const [a, b] = r.drafts;
    out.push('', '---', '', `## 세트 ${i + 1}: ${a.result.title.replace(/\n/g, ' ')}`, '',
      `- 만든 때: ${stamp(r.at)}`, `- A = ${a.name}, B = ${b.name}`,
      `- 시험 ${r.test}${r.done ? '' : ' · 마치지 않음'}`,
      `- 생각 깊이(API 값): ${r.effort} · 본문 ${r.count}장 고정 · 버전 ${r.version}`,
      '', '### 선택 요약', '', '| 항목 | 선택 | 메모 |', '|---|---|---|');
    const rows = rowsOf(r);
    for (const row of rows) {
      const m = r.marks[row.key] ?? {};
      const d = r.drafts['ab'.indexOf(m.pick || '-')];
      out.push(`| ${row.label} | ${choiceName(m.pick)}${d ? ` (${d.name})` : ''} | ${(m.memo ?? '').replace(/\|/g, '/')} |`);
    }
    for (const row of rows.filter((x) => x.text)) {
      const m = r.marks[row.key] ?? {};
      out.push('', `### ${row.label} → ${choiceName(m.pick)}`);
      if (m.memo) out.push('', `메모: ${m.memo}`);
      r.drafts.forEach((d, k) => {
        out.push('', `**${'AB'[k]} (${d.name})**`, '', quote(row.text(d.result)));
        const extra = row.extra?.(d.result) ?? [];
        if (extra.length) out.push('', `다른 제목: ${extra.map((t) => t.replace(/\n/g, ' ')).join(' / ')}`);
      });
    }
    out.push('', '### 원문', '', quote(r.source));
  });
  return `${out.join('\n')}\n`;
}
export function exportRecords() {
  const day = stamp(Date.now()).slice(0, 10).replace(/-/g, '');
  downloadBlob(new Blob([recordsMarkdown()], { type: 'text/markdown;charset=utf-8' }), `${day}_시안비교_${exportCount()}세트.md`);
}

// ── 카드에 넣을 글 만들기 ──────────────────────

/** 고른 장만 모은 글. '둘 다'이거나 안 고른 항목은 더 많이 고른 쪽 시안을 씀 */
function mixed(record) {
  const { drafts, marks } = record;
  if (drafts.length < 2) return drafts[0].result;
  const picks = Object.values(marks).map((m) => m.pick);
  const count = (c) => picks.filter((p) => p === c).length;
  const overall = 'ab'.indexOf(marks.all?.pick || '-');
  const lead = overall >= 0 ? overall : Number(count('b') > count('a'));
  const of = (key) => {
    const k = 'ab'.indexOf(marks[key]?.pick || '-');
    return drafts[k >= 0 ? k : lead].result;
  };
  const n = Math.max(...drafts.map((d) => d.result.slides.length));
  const title = of('title');
  return {
    ...title,
    titleAlternatives: [...title.titleAlternatives, ...drafts.map((d) => d.result.title).filter((t) => t !== title.title)],
    slides: Array.from({ length: n }, (_, i) => of(`s${i}`).slides[i]).filter(Boolean),
    cta: of('cta').cta,
    caption: of('caption').caption,
    hashtags: of('caption').hashtags,
  };
}

// ── 화면 ───────────────────────────────────────

const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

function choiceRow(record, row) {
  const mark = () => (record.marks[row.key] ??= { pick: '', memo: '' });
  const box = el('fieldset', 'draft-choice');
  box.disabled = record.done;
  box.append(el('legend', 'sr-only', `${row.label} 선택`));
  for (const [id, label] of CHOICES) {
    const lab = el('label');
    const input = el('input');
    input.type = 'radio';
    input.name = `draft-${row.key}`;
    input.value = id;
    input.checked = record.marks[row.key]?.pick === id;
    input.addEventListener('change', () => { mark().pick = id; save(); updateFoot(); });
    lab.append(input, el('span', '', label));
    box.append(lab);
  }
  const memo = el('input', 'draft-memo');
  memo.type = 'text';
  memo.maxLength = 300;
  memo.placeholder = '메모 (선택) 예: 끝줄이 어색함';
  memo.setAttribute('aria-label', `${row.label} 메모`);
  memo.value = record.marks[row.key]?.memo ?? '';
  memo.addEventListener('input', () => { mark().memo = memo.value.replace(/\s+/g, ' ').trim(); save(); });
  box.append(memo);
  return box;
}

function rowView(record, row, check) {
  const sec = el('section', `draft-row draft-${row.key}`);
  sec.append(el('h3', '', row.label));
  if (row.text) {
    const pair = el('div', 'draft-pair');
    record.drafts.forEach((d, k) => {
      const cell = el('div', 'draft-cell');
      cell.append(el('b', 'draft-tag', `${'AB'[k]}${!record.blind || record.done ? ` · ${d.name}` : ''}`), el('p', '', row.text(d.result)));
      const extra = row.extra?.(d.result) ?? [];
      if (extra.length) cell.append(el('small', 'draft-extra', extra.map((t) => `· ${t.replace(/\n/g, ' ')}`).join('\n')));
      const issues = check([row.text(d.result), ...extra].join('\n'), row.evidence?.(d.result) ?? null);
      if (issues.length) cell.append(el('small', 'draft-warn', `확인 필요: ${issueText(issues)}`));
      pair.append(cell);
    });
    sec.append(pair);
  }
  if (record.drafts.length === 2) sec.append(choiceRow(record, row));
  return sec;
}

function updateFoot() {
  const record = last();
  const two = record.drafts.length === 2;
  const rows = rowsOf(record);
  const left = rows.filter((r) => !record.marks[r.key]?.pick).length;
  $('draftNote').textContent = record.note || (record.done ? `마친 시험이에요. ${scoreText()}`
    : `장마다 나은 쪽을 고르세요. ${record.blind ? '어느 프롬프트인지는 마친 뒤에 나와요. ' : ''}같은 번호라도 다루는 내용이 다를 수 있어요.`);
  $('draftLeft').textContent = !two || record.done ? '' : left ? `${left}개 남음` : '다 골랐어요';
  $('draftFinish').hidden = !two || record.done;
  $('draftFinish').disabled = left > 0;
  $('draftApply').textContent = two ? '고른 글을 카드에 넣기' : '카드에 넣기';
  $('draftApply').hidden = two && !record.done;
}

function render() {
  const record = last();
  const check = makeChecker(record.source);
  $('draftRows').replaceChildren(...rowsOf(record).filter((r) => r.text || record.drafts.length === 2).map((r) => rowView(record, r, check)));
  updateFoot();
}

/** 새 시안을 저장하고 보여줌. 값 없이 부르면 마지막 시안을 다시 봄 */
export function showDrafts(data) {
  if (data) {
    // 하나도 고르지 않고 넘어간 지난 시안은 정리
    records = records.filter((r) => r.drafts.length === 2 && (r.done || isMarked(r)));
    records.push({ at: Date.now(), test: TEST_ID, version: PROMPT_VERSION, note: '', done: false, marks: {}, ...data });
    save();
  }
  if (!last()) return;
  render();
  $('draftDialog').showModal();
  $('draftBody').scrollTop = 0;
}

export function initDrafts(h) {
  hooks = h;
  $('draftClose').addEventListener('click', () => $('draftDialog').close());
  $('draftDialog').addEventListener('close', hooks.onChange);
  $('draftFinish').addEventListener('click', () => {
    last().done = true;
    save();
    render();
    $('draftBody').scrollTop = 0;
  });
  $('draftApply').addEventListener('click', () => {
    if (!hooks.confirm()) return;
    const record = last();
    $('draftDialog').close();
    hooks.apply(mixed(record), record);
  });
}

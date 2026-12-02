import {
  BRAND, SIZE_PRESETS, SIZE_LIMIT, SLIDE_LAYOUTS, SCHEDULE_DEFAULTS, DEFAULT_BODY_COUNT, MAX_BODY_COUNT,
  IMAGE_DEFAULTS, FONTS, MODEL_OPTIONS, TEXT_MODEL, CREDIT_FONT,
} from './config.js?v=20261202094429';
import {
  addSpend, costFromUsage, estimateCost, formatKrw, formatUsd, getSpend, qualityOptionsFor,
  recordUsage,
} from './pricing.js?v=20261202094429';
import { getProvider } from './providers/index.js?v=20261202094429';
import { buildImagePrompt, imageShapeFor } from './prompt.js?v=20261202094429';
import { PLACEHOLDERS, ZOOM_MAX, ZOOM_MIN, contrastText, loadImage, plainText, renderSlide } from './render.js?v=20261202094429';
import { TONES, buildComposeRequest, normalizeComposition } from './compose.js?v=20261202094429';
import { requestStructured } from './providers/openai-text.js?v=20261202094429';
import { extractPalette } from './palette.js?v=20261202094429';
import { fontById, fontStack, loadGlyphs } from './fonts.js?v=20261202094429';

const $ = (id) => document.getElementById(id);
const DRAFT_KEY = 'cardnews.draft.v1';
const API_KEY_KEY = 'cardnews.apiKey';

// localStorage 는 막혀 있을 수 있으므로 항상 try/catch
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 무시 */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* 무시 */ } },
};

let uid = 0;
const DEFAULT_ALIGN = { title: 'left', body: 'left', cta: 'center', credit: 'left' };
const ALIGNS = ['left', 'center', 'right'];
const makeSlot = (id) => ({
  id, image: null, source: null, focus: { x: 0.5, y: 0.5, zoom: 1 }, status: 'idle', error: '', overflow: false, lastUsage: null,
});
const CENTER = () => ({ x: 0.5, y: 0.5, zoom: 1 });
const UPSCALE_WARN = 1.6; // 원본 1픽셀이 이보다 크게 늘어나면 화질 경고
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const isTouchDevice = () => window.matchMedia?.('(pointer: coarse)').matches;
const layoutById = (id) => SLIDE_LAYOUTS.find((l) => l.id === id) ?? SLIDE_LAYOUTS[0];
const normalizeSchedule = (sc) => ({
  bandColor: sc?.bandColor || SCHEDULE_DEFAULTS.bandColor,
  captionColor: sc?.captionColor || SCHEDULE_DEFAULTS.captionColor,
  captions: sc?.captions ?? '',
  rows: (sc?.rows ?? []).map((r) => ({ label: r.label ?? '', value: r.value ?? '' })),
});
const makeBody = (text = '', layout = SLIDE_LAYOUTS[0].id, schedule = null, credit = '') => ({
  ...makeSlot(`body-${++uid}`), text, layout: layoutById(layout).id, schedule: normalizeSchedule(schedule), credit,
});
/** 출처 표기를 넣을 수 있는 형식 */
const CREDIT_LAYOUTS = ['basic', 'emphasis'];
const MAX_SCHEDULE_ROWS = 10;
const COLOR_SWATCHES = ['#D9583B', '#E83000', '#028BCC', '#1D1D1F'];

const state = {
  title: '',
  cta: BRAND.defaultCta,
  bodies: [],
  cover: makeSlot('cover'),
  ctaSlot: makeSlot('cta'),
  sizePreset: SIZE_PRESETS[0].id,
  customW: 1080,
  customH: 1350,
  settings: { ...IMAGE_DEFAULTS, titleFont: BRAND.titleFont, bodyFont: BRAND.bodyFont, align: { ...DEFAULT_ALIGN }, colors: {} },
  apiKey: '',
  logo: null,
  busy: false,
  baseSlotId: null, // 사용자가 '기준으로' 지정한 장 (없으면 자동)
  caption: '',
  hashtags: '',
};

// ── 저장 / 복원 ─────────────────────────────────

function loadDraft() {
  let draft = null;
  try { draft = JSON.parse(store.get(DRAFT_KEY) || 'null'); } catch { draft = null; }
  if (draft) {
    state.title = draft.title ?? '';
    state.cta = draft.cta ?? state.cta;
    // 예전 저장 형식(문자열 배열)도 읽을 수 있게
    state.bodies = (draft.bodies ?? []).map((b) => (typeof b === 'string' ? makeBody(b) : makeBody(b.text ?? '', b.layout, b.schedule, b.credit ?? '')));
    state.sizePreset = draft.sizePreset ?? state.sizePreset;
    state.customW = draft.customW ?? state.customW;
    state.customH = draft.customH ?? state.customH;
    Object.assign(state.settings, draft.settings ?? {});
    // 브랜드 컬러: 올바른 #RRGGBB 값만 남김
    const savedColors = state.settings.colors ?? {};
    state.settings.colors = Object.fromEntries(Object.entries(savedColors)
      .filter(([k, v]) => k in BRAND.colors && /^#[0-9a-f]{6}$/i.test(v)));
    const savedAlign = state.settings.align ?? {};
    state.settings.align = Object.fromEntries(Object.entries(DEFAULT_ALIGN)
      .map(([k, v]) => [k, ALIGNS.includes(savedAlign[k]) ? savedAlign[k] : v]));
    state.caption = draft.caption ?? '';
    state.hashtags = draft.hashtags ?? '';
  }
  if (!state.bodies.length) {
    state.bodies = Array.from({ length: DEFAULT_BODY_COUNT }, () => makeBody());
  }
  state.apiKey = store.get(API_KEY_KEY) ?? '';
}

let saveTimer;
function saveDraft() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    store.set(DRAFT_KEY, JSON.stringify({
      title: state.title,
      cta: state.cta,
      bodies: state.bodies.map((b) => ({ text: b.text, layout: b.layout, schedule: b.schedule, credit: b.credit })),
      sizePreset: state.sizePreset,
      customW: state.customW,
      customH: state.customH,
      settings: state.settings,
      caption: state.caption,
      hashtags: state.hashtags,
    }));
  }, 300);
}

// ── 사이즈 / 슬라이드 목록 ─────────────────────

const clampSize = (v) => Math.min(SIZE_LIMIT.max, Math.max(SIZE_LIMIT.min, Math.round(Number(v) || 1080)));

function currentSize() {
  if (state.sizePreset === 'custom') {
    return { width: clampSize(state.customW), height: clampSize(state.customH) };
  }
  const preset = SIZE_PRESETS.find((p) => p.id === state.sizePreset) ?? SIZE_PRESETS[0];
  return { width: preset.w, height: preset.h };
}

function slides() {
  const total = state.bodies.length + 2;
  return [
    { kind: 'cover', slot: state.cover, label: '#1 썸네일', title: state.title, image: state.cover.image, focus: state.cover.focus },
    ...state.bodies.map((b, i) => ({
      kind: 'body', slot: b, label: `#${i + 2} ${layoutById(b.layout).label}`, layout: b.layout,
      text: b.text, credit: b.credit, schedule: b.schedule, image: b.image, focus: b.focus, index: i + 2, total,
    })),
    { kind: 'cta', slot: state.ctaSlot, label: `#${total} CTA`, text: state.cta },
  ];
}

/** 이 장에 이미지를 넣을 수 있는지 (일정 공지·CTA 는 불가) */
const canHoldImage = (slide) =>
  slide.kind === 'cover' || (slide.kind === 'body' && !layoutById(slide.layout).noImage);

/** 이 장을 그릴 때 이미지를 쓰는지. 직접 넣은 사진은 '본문 장에도 이미지 넣기'와 관계없이 사용 */
const usesImage = (slide) =>
  canHoldImage(slide)
  && (slide.kind === 'cover' || state.settings.bodyImages || slide.slot.source === 'upload');

const isUploaded = (slide) => slide.slot.source === 'upload' && Boolean(slide.slot.image);

function hasContent(slide) {
  if (slide.kind === 'cover') return state.title.trim() !== '';
  if (slide.layout === 'schedule') return slide.schedule.rows.some((r) => r.label.trim() || r.value.trim());
  return slide.text.trim() !== '';
}

// ── 에디터 ─────────────────────────────────────

function initEditor() {

  const presetSel = $('sizePreset');
  presetSel.innerHTML = SIZE_PRESETS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('');
  presetSel.value = state.sizePreset;
  $('customW').value = state.customW;
  $('customH').value = state.customH;
  $('customW').min = $('customH').min = SIZE_LIMIT.min;
  $('customW').max = $('customH').max = SIZE_LIMIT.max;
  $('customSize').hidden = state.sizePreset !== 'custom';

  presetSel.addEventListener('change', () => {
    state.sizePreset = presetSel.value;
    $('customSize').hidden = state.sizePreset !== 'custom';
    changed();
  });
  for (const id of ['customW', 'customH']) {
    $(id).addEventListener('input', () => { state[id] = $(id).value; changed(); });
    $(id).addEventListener('change', () => { $(id).value = clampSize($(id).value); });
  }

  initFontPickers();
  initBrandColors();

  $('settingsToggle').addEventListener('click', () => toggleSettings());
  $('settingsClose').addEventListener('click', () => toggleSettings(false));
  // 설정 창 바깥을 누르거나 Esc 를 누르면 닫힘
  document.addEventListener('pointerdown', (e) => {
    if ($('settingsDrawer').hidden) return;
    if (e.target.closest('#settingsDrawer, #settingsToggle')) return;
    toggleSettings(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('settingsDrawer').hidden) toggleSettings(false);
  });
  initCompose();
  initCaption();
  $('scheduleDone').addEventListener('click', () => $('scheduleDialog').close());
  $('scheduleDialog').addEventListener('close', () => scheduleRender());

  // 설정
  $('apiKey').value = state.apiKey;
  $('apiKey').addEventListener('input', () => {
    state.apiKey = $('apiKey').value.trim();
    if (state.apiKey) store.set(API_KEY_KEY, state.apiKey);
    else store.del(API_KEY_KEY);
    updateKeyState();
  });
  $('clearKey').addEventListener('click', () => {
    state.apiKey = '';
    $('apiKey').value = '';
    store.del(API_KEY_KEY);
    updateKeyState();
  });
  // 모델: 목록에서 선택, 목록에 없는 모델은 '직접 입력'
  const CUSTOM = '__custom__';
  const modelSel = $('modelSelect');
  const modelInput = $('model');
  modelSel.innerHTML = MODEL_OPTIONS.map((m) => `<option value="${m.id}">${m.label}</option>`).join('')
    + `<option value="${CUSTOM}">직접 입력…</option>`;
  const known = MODEL_OPTIONS.some((m) => m.id === state.settings.model);
  modelSel.value = known ? state.settings.model : CUSTOM;
  modelInput.value = known ? '' : state.settings.model;
  modelInput.hidden = known;
  const applyModel = (id) => {
    state.settings.model = id;
    refreshQualityOptions();
    changed();
  };
  modelSel.addEventListener('change', () => {
    const custom = modelSel.value === CUSTOM;
    modelInput.hidden = !custom;
    if (custom) {
      modelInput.focus();
      applyModel(modelInput.value.trim());
    } else applyModel(modelSel.value);
  });
  modelInput.addEventListener('input', () => applyModel(modelInput.value.trim()));
  refreshQualityOptions();
  $('quality').addEventListener('change', () => {
    state.settings.quality = $('quality').value;
    updateQualityNote();
    changed();
  });
  $('coverHigh').checked = state.settings.coverHigh;
  $('coverHigh').addEventListener('change', () => { state.settings.coverHigh = $('coverHigh').checked; changed(); });
  $('coverReference').checked = state.settings.coverReference;
  $('coverReference').addEventListener('change', () => { state.settings.coverReference = $('coverReference').checked; changed(); });
  $('bodyImages').checked = state.settings.bodyImages;
  $('bodyImages').addEventListener('change', () => { state.settings.bodyImages = $('bodyImages').checked; changed(); });
  if (!state.apiKey) toggleSettings(true);
  updateKeyState();

  $('generate').addEventListener('click', () => generate(pendingSlides()));
  $('downloadZip').addEventListener('click', downloadZip);
}

/** 모델에 맞는 품질 목록으로 바꾸고, 지원하지 않는 값이면 medium 으로 */
function refreshQualityOptions() {
  const sel = $('quality');
  const options = qualityOptionsFor(currentModel());
  sel.innerHTML = options
    .map((q) => `<option value="${q}">${HEAVY_QUALITIES.includes(q) ? `${q} (토큰 사용량 높음)` : q}</option>`)
    .join('');
  if (!options.includes(state.settings.quality)) {
    state.settings.quality = options.includes('medium') ? 'medium' : options[0];
  }
  sel.value = state.settings.quality;
  updateQualityNote();
}

const HEAVY_QUALITIES = ['xhigh', 'max'];

function updateQualityNote() {
  $('qualityNote').hidden = !HEAVY_QUALITIES.includes(state.settings.quality);
}

const currentModel = () => state.settings.model || IMAGE_DEFAULTS.model;

function initFontPickers() {
  const pickers = [
    { el: $('titleFont'), key: 'titleFont', allowTitleOnly: true },
    { el: $('bodyFont'), key: 'bodyFont', allowTitleOnly: false },
  ];
  for (const { el, key, allowTitleOnly } of pickers) {
    const groups = new Map();
    for (const f of FONTS) {
      if (f.titleOnly && !allowTitleOnly) continue;
      if (!groups.has(f.group)) groups.set(f.group, []);
      groups.get(f.group).push(f);
    }
    el.innerHTML = [...groups].map(([group, list]) =>
      `<optgroup label="${group}">${list.map((f) => `<option value="${f.id}">${f.label}</option>`).join('')}</optgroup>`,
    ).join('');
    // 저장된 값이 목록에 없으면 기본값으로
    const valid = [...el.options].some((o) => o.value === state.settings[key]);
    if (!valid) state.settings[key] = el.options[0]?.value;
    el.value = state.settings[key];
    el.addEventListener('change', () => {
      state.settings[key] = el.value;
      updateFontSample();
      changed();
    });
  }
  updateFontSample();

  // 정렬 (제목 / 본문 / CTA)
  for (const seg of document.querySelectorAll('#alignRows .seg')) {
    seg.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-align]');
      if (!btn) return;
      state.settings.align = { ...state.settings.align, [seg.dataset.key]: btn.dataset.align };
      updateAlignButtons();
      updateFontSample();
      changed();
    });
  }
  updateAlignButtons();
}

// ── 브랜드 컬러 ────────────────────────────────

/** 배경을 바꿨는데 짝이 되는 글자색은 그대로면, 글자색을 대비에 맞춰 자동으로 */
const AUTO_TEXT = { text: 'bg', ctaText: 'ctaBg' };
const isAutoColor = (key) => key in AUTO_TEXT
  && !(key in state.settings.colors) && AUTO_TEXT[key] in state.settings.colors;

function effectiveColors() {
  const colors = { ...BRAND.colors, ...state.settings.colors };
  for (const key of Object.keys(AUTO_TEXT)) {
    if (isAutoColor(key)) colors[key] = contrastText(colors[AUTO_TEXT[key]]);
  }
  // 페이지 번호 '/ 07' 같은 보조 글자도 배경이 어두우면 밝은 회색으로
  if ('bg' in state.settings.colors && !('sub' in state.settings.colors)) {
    colors.sub = contrastText(colors.bg) === '#FFFFFF' ? '#A9AEB8' : BRAND.colors.sub;
  }
  return colors;
}

const brandColor = (key) => effectiveColors()[key];

function initBrandColors() {
  const box = $('brandColors');
  // 색 칸을 누르면 색상 선택기가 열림 (스포이드·RGB 입력 포함)
  box.innerHTML = BRAND.editableColors.map(({ key, label, hint }) => `
    <label class="color-item" data-key="${key}" title="${hint ?? label}">
      <input type="color" aria-label="${label} 색">
      <span class="color-label">${label}<small class="color-hex"></small></span>
    </label>`).join('');
  const setColor = (key, value) => {
    const color = value.toUpperCase();
    if (color === BRAND.colors[key].toUpperCase()) delete state.settings.colors[key];
    else state.settings.colors = { ...state.settings.colors, [key]: color };
    syncBrandColors();
    changed();
  };
  for (const item of box.querySelectorAll('.color-item')) {
    const { key } = item.dataset;
    item.querySelector('input[type="color"]').addEventListener('input', (e) => setColor(key, e.target.value));
  }
  $('resetColors').addEventListener('click', () => {
    state.settings.colors = {};
    syncBrandColors();
    changed();
  });
  syncBrandColors();
}

function syncBrandColors() {
  for (const item of $('brandColors').querySelectorAll('.color-item')) {
    const value = brandColor(item.dataset.key).toUpperCase();
    item.querySelector('input[type="color"]').value = value.toLowerCase();
    item.querySelector('.color-hex').textContent = isAutoColor(item.dataset.key) ? `${value} · 자동` : value;
  }
  $('resetColors').hidden = !Object.keys(state.settings.colors).length;
  document.documentElement.style.setProperty('--mark', brandColor('mark'));
  document.documentElement.style.setProperty('--mark-text', contrastText(brandColor('mark')));
}

function updateAlignButtons() {
  for (const seg of document.querySelectorAll('#alignRows .seg')) {
    const current = state.settings.align[seg.dataset.key];
    for (const btn of seg.querySelectorAll('button')) {
      const on = btn.dataset.align === current;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-checked', String(on));
    }
  }
}

function updateFontSample() {
  const title = fontById(state.settings.titleFont);
  const body = fontById(state.settings.bodyFont);
  const sample = $('fontSample');
  sample.querySelector('strong').style.fontFamily = fontStack(title);
  sample.querySelector('strong').style.fontWeight = title.weights.heavy;
  sample.querySelector('span').style.fontFamily = fontStack(body);
  sample.querySelector('span').style.fontWeight = body.weights.body;
  sample.querySelector('strong').style.textAlign = state.settings.align.title;
  sample.querySelector('span').style.textAlign = state.settings.align.body;
}

// ── 장 관리 (카드 도구 막대에서 사용) ─────────────

function toggleSettings(force) {
  const drawer = $('settingsDrawer');
  const open = force ?? drawer.hidden;
  drawer.hidden = !open;
  $('settingsToggle').setAttribute('aria-expanded', String(open));
  $('settingsToggle').classList.toggle('active', open);
}

function openScheduleEditor(body) {
  renderScheduleEditor($('scheduleEditor'), body);
  const dialog = $('scheduleDialog');
  if (!dialog.open) dialog.showModal();
}

function setBodyLayout(body, layout) {
  body.layout = layoutById(layout).id;
  if (body.layout === 'schedule' && !body.schedule.rows.length) {
    body.schedule.rows = SCHEDULE_DEFAULTS.labels.map((label) => ({ label, value: '' }));
  }
  changed();
  if (body.layout === 'schedule') openScheduleEditor(body);
}

function addBodySlide() {
  if (state.bodies.length >= MAX_BODY_COUNT) return;
  const body = makeBody();
  state.bodies.push(body);
  changed();
  // 새 장이 그려진 뒤 바로 입력 시작
  setTimeout(() => {
    const card = cards.get(body.id);
    card?.root.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    card?.startEdit('text');
  }, 60);
}

/**
 * 본문 카드 순서 바꾸기: 도구 막대의 손잡이(⠿ #번호)를 잡고 다른 본문 카드 위로 끌기.
 * 마우스·터치 모두 포인터 이벤트로 처리 (손잡이는 touch-action: none 이라 끄는 동안 화면이 밀리지 않음).
 * 썸네일과 CTA 는 맨 앞·맨 뒤 고정.
 */
function enableReorder(card, body) {
  let drag = null;
  const onMove = (e) => {
    if (!drag) return;
    if (!drag.active) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      drag.active = true;
      card.root.classList.add('reordering');
      document.body.classList.add('is-reordering');
    }
    e.preventDefault();
    // 손가락·커서 아래의 본문 카드를 찾아 그 자리로 이동
    const under = document.elementFromPoint(e.clientX, e.clientY)?.closest('.slide-card');
    const target = under && state.bodies.find((b) => b.id === under.dataset.id);
    if (target && target !== body) {
      const from = state.bodies.indexOf(body);
      const to = state.bodies.indexOf(target);
      state.bodies.splice(from, 1);
      state.bodies.splice(to, 0, body);
      renderNow();
      saveDraft();
    }
    // 모바일 좌우 넘김 화면: 가장자리로 끌면 자동으로 넘김
    const strip = $('slides');
    if (strip.scrollWidth > strip.clientWidth) {
      const r = strip.getBoundingClientRect();
      if (e.clientX < r.left + 40) strip.scrollBy({ left: -24 });
      else if (e.clientX > r.right - 40) strip.scrollBy({ left: 24 });
    }
  };
  const onUp = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onUp);
    card.root.classList.remove('reordering');
    document.body.classList.remove('is-reordering');
    drag = null;
  };
  // 휴대폰에서 꾹 눌렀을 때 글자 선택·복사 메뉴가 뜨지 않게
  const blockNative = (e) => { if (card.handle.classList.contains('draggable')) e.preventDefault(); };
  card.handle.addEventListener('touchstart', blockNative, { passive: false });
  card.handle.addEventListener('contextmenu', blockNative);
  card.handle.addEventListener('selectstart', blockNative);
  card.handle.addEventListener('pointerdown', (e) => {
    if (!card.handle.classList.contains('draggable') || e.button > 0) return;
    e.preventDefault();
    drag = { x: e.clientX, y: e.clientY, active: false };
    // 카드가 다시 그려지며 DOM 에서 잠깐 빠져도 끊기지 않도록 창 전체에서 추적
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  });
}

function moveBody(body, delta) {
  const i = state.bodies.indexOf(body);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= state.bodies.length) return;
  [state.bodies[i], state.bodies[j]] = [state.bodies[j], state.bodies[i]];
  changed();
}

function removeBody(body) {
  if (state.bodies.length <= 1) return;
  const i = state.bodies.indexOf(body);
  if (!confirm(`#${i + 2} 장을 삭제할까요?`)) return;
  state.bodies = state.bodies.filter((b) => b !== body);
  changed();
}

let addTile = null;
function getAddTile() {
  if (!addTile) {
    addTile = document.createElement('div');
    addTile.className = 'add-tile';
    addTile.dataset.id = 'add';
    addTile.innerHTML = '<button type="button" class="add-slide">+ 본문 장 추가</button>';
    addTile.querySelector('button').addEventListener('click', addBodySlide);
  }
  addTile.querySelector('button').disabled = state.bodies.length >= MAX_BODY_COUNT;
  return addTile;
}

/** 일정 공지 입력: 항목/일정 행 + 캡션 + 색 선택 */
function renderScheduleEditor(el, body) {
  const sc = body.schedule;
  const swatches = (key) => COLOR_SWATCHES
    .map((c) => `<button type="button" class="swatch" data-key="${key}" data-color="${c}" style="background:${c}" aria-label="${c}"></button>`)
    .join('');
  el.innerHTML = `
    <div class="sched-head"><span>항목</span><span>일정</span></div>
    <div class="sched-rows"></div>
    <button type="button" class="ghost wide sched-add">+ 항목 추가</button>
    <label class="field sched-captions">
      <span>*캡션 <small>한 줄에 하나씩 · 앞에 *가 자동으로 붙어요</small></span>
      <textarea rows="3" placeholder="본 행사는 선착순으로 접수되며, …"></textarea>
    </label>
    <div class="sched-colors">
      <div class="color-row">
        <span>항목 띠 색</span>
        <input type="color" data-key="bandColor" aria-label="항목 띠 색">
        ${swatches('bandColor')}
      </div>
      <div class="color-row">
        <span>캡션 색</span>
        <input type="color" data-key="captionColor" aria-label="캡션 색">
        ${swatches('captionColor')}
      </div>
    </div>
    <small class="hint">일정 칸에서 줄을 바꾸면 둘째 줄부터 회색 보조 문구가 됩니다. **별표 두 개** 사이 글자는 굵게 표시돼요.</small>`;

  const rowsEl = el.querySelector('.sched-rows');
  const addBtn = el.querySelector('.sched-add');
  const fitRows = (ta) => { ta.rows = Math.max(1, ta.value.split('\n').length); };

  const drawRows = () => {
    rowsEl.innerHTML = '';
    sc.rows.forEach((row, r) => {
      const rowEl = document.createElement('div');
      rowEl.className = 'sched-row';
      rowEl.innerHTML = `
        <input class="sched-label" maxlength="10" placeholder="항목" aria-label="항목 ${r + 1}">
        <textarea class="sched-value" rows="1" placeholder="일정·내용" aria-label="일정 ${r + 1}"></textarea>
        <button type="button" class="ghost icon" aria-label="항목 ${r + 1} 삭제">✕</button>`;
      const [label, value, del] = [rowEl.children[0], rowEl.children[1], rowEl.children[2]];
      label.value = row.label;
      value.value = row.value;
      fitRows(value);
      label.addEventListener('input', () => { row.label = label.value; changed(); });
      value.addEventListener('input', () => { row.value = value.value; fitRows(value); changed(); });
      del.addEventListener('click', () => { sc.rows.splice(r, 1); drawRows(); changed(); });
      rowsEl.appendChild(rowEl);
    });
    addBtn.disabled = sc.rows.length >= MAX_SCHEDULE_ROWS;
  };
  addBtn.addEventListener('click', () => {
    sc.rows.push({ label: '', value: '' });
    drawRows();
    changed();
    rowsEl.lastElementChild?.querySelector('input')?.focus();
  });

  const captions = el.querySelector('.sched-captions textarea');
  captions.value = sc.captions;
  captions.addEventListener('input', () => { sc.captions = captions.value; changed(); });

  const colorInputs = [...el.querySelectorAll('input[type="color"]')];
  const syncColors = () => colorInputs.forEach((input) => { input.value = sc[input.dataset.key]; });
  colorInputs.forEach((input) => input.addEventListener('input', () => { sc[input.dataset.key] = input.value; changed(); }));
  el.querySelectorAll('.swatch').forEach((btn) => btn.addEventListener('click', () => {
    sc[btn.dataset.key] = btn.dataset.color;
    syncColors();
    changed();
  }));
  syncColors();
  drawRows();
}

function updateKeyState() {
  const el = $('keyState');
  el.textContent = state.apiKey ? '· 키 입력됨' : '· 키 필요';
  el.classList.toggle('ok', Boolean(state.apiKey));
}

// ── 미리보기 ───────────────────────────────────

const cards = new Map(); // slot.id → { root, canvas, overlay, msg, regen, label }

function syncCards() {
  const list = slides();
  const container = $('slides');
  const wanted = list.map((s) => s.slot.id);
  wanted.splice(wanted.length - 1, 0, 'add');
  const current = [...container.children].map((el) => el.dataset.id);
  if (wanted.join() !== current.join()) {
    container.innerHTML = '';
    for (const id of wanted) {
      if (id === 'add') { container.appendChild(getAddTile()); continue; }
      let card = cards.get(id);
      if (!card) {
        card = createCard(list.find((sl) => sl.slot.id === id).slot);
        cards.set(id, card);
      }
      container.appendChild(card.root);
    }
    for (const id of cards.keys()) if (!wanted.includes(id)) cards.delete(id);
  }
  getAddTile();
  return list;
}

function createCard(slot) {
  const root = document.createElement('article');
  root.className = 'slide-card';
  root.dataset.id = slot.id;
  root.innerHTML = `
    <div class="card-tools">
      <span class="drag-handle" title="끌어서 순서 바꾸기" aria-label="끌어서 순서 바꾸기">
        <svg viewBox="0 0 12 16" width="10" height="14" aria-hidden="true"><g fill="currentColor"><circle cx="3" cy="3" r="1.4"/><circle cx="9" cy="3" r="1.4"/><circle cx="3" cy="8" r="1.4"/><circle cx="9" cy="8" r="1.4"/><circle cx="3" cy="13" r="1.4"/><circle cx="9" cy="13" r="1.4"/></g></svg>
        <span class="label"></span>
      </span>
      <span class="base-badge" hidden>톤 기준</span>
      <select class="layout-select" aria-label="형식" hidden>
        ${SLIDE_LAYOUTS.map((l) => `<option value="${l.id}">${l.label}</option>`).join('')}
      </select>
      <span class="counter" hidden></span>
      <span class="format-tools" aria-label="선택한 글자 꾸미기">
        <button type="button" class="ghost icon tool fmt-btn fmt-mark" data-fmt="==" title="형광펜 (Ctrl+Shift+H)" aria-label="형광펜">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M4.5 2.5v5a3.5 3.5 0 0 0 7 0v-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect class="fmt-bar" x="2" y="12.2" width="12" height="2.6" rx="1.2"/></svg>
        </button>
        <button type="button" class="ghost icon tool fmt-btn fmt-bold" data-fmt="**" title="굵게 (Ctrl+B)" aria-label="굵게">B</button>
      </span>
      <span class="tools-spacer"></span>
      <button type="button" class="ghost icon tool" data-act="remove" title="이 장 삭제" aria-label="이 장 삭제">✕</button>
    </div>
    <div class="slide-frame">
      <canvas></canvas>
      <textarea class="inline-edit" rows="1" spellcheck="false" hidden></textarea>
      <div class="overlay" hidden>생성 중…</div>
      <div class="drop-hint" aria-hidden="true">여기에 사진을 놓으세요</div>
      <div class="adjust-hint" aria-hidden="true">사진을 끌어서 위치를 맞추세요</div>
    </div>
    <div class="slide-meta">
      <span class="msg" hidden></span>
      <span class="usage" hidden></span>
      <label class="credit-row" hidden>
        <span>출처</span>
        <input class="credit-input" maxlength="60" spellcheck="false" placeholder="비워두면 표시 안 함 · ⓒ는 자동">
      </label>
      <label class="zoom-row" hidden>
        <span>크기</span>
        <input type="range" min="${Math.round(ZOOM_MIN * 100)}" max="${Math.round(ZOOM_MAX * 100)}" step="5" value="100" aria-label="사진 크기">
        <output>100%</output>
      </label>
      <div class="row">
        <button type="button" class="ghost icon" data-act="regen">다시 생성</button>
        <label class="button-like ghost icon" data-act="upload">
          사진 선택<input type="file" accept="image/*" hidden>
        </label>
        <button type="button" class="ghost icon danger-outline" data-act="clear">사진 빼기</button>
        <button type="button" class="ghost icon" data-act="adjust">위치 조정</button>
        <button type="button" class="ghost icon" data-act="save">PNG 저장</button>
      </div>
    </div>`;
  const card = {
    root,
    canvas: root.querySelector('canvas'),
    overlay: root.querySelector('.overlay'),
    label: root.querySelector('.label'),
    msg: root.querySelector('.msg'),
    usage: root.querySelector('.usage'),
    creditRow: root.querySelector('.credit-row'),
    creditInput: root.querySelector('.credit-input'),
    zoomRow: root.querySelector('.zoom-row'),
    zoomInput: root.querySelector('.zoom-row input'),
    zoomOut: root.querySelector('.zoom-row output'),
    regen: root.querySelector('[data-act="regen"]'),
    upload: root.querySelector('[data-act="upload"]'),
    fileInput: root.querySelector('input[type="file"]'),
    clear: root.querySelector('[data-act="clear"]'),
    adjust: root.querySelector('[data-act="adjust"]'),
    adjusting: false,
    imageFrame: null,
    textBoxes: [],
    editing: null,
    editor: root.querySelector('.inline-edit'),
    layoutSel: root.querySelector('.layout-select'),
    counter: root.querySelector('.counter'),
    handle: root.querySelector('.drag-handle'),
    remove: root.querySelector('[data-act="remove"]'),
    save: root.querySelector('[data-act="save"]'),
    baseBadge: root.querySelector('.base-badge'),
  };
  const slideOf = () => slides().find((s) => s.slot.id === slot.id);

  // 도구 막대 (본문 장만)
  card.layoutSel.addEventListener('change', () => setBodyLayout(slot, card.layoutSel.value));
  card.remove.addEventListener('click', () => removeBody(slot));
  card.creditInput.addEventListener('input', () => {
    slot.credit = card.creditInput.value;
    changed();
  });
  enableReorder(card, slot);

  // 카드 위에서 바로 글자 수정
  const getText = (field) => (field === 'title' ? state.title : field === 'cta' ? state.cta : slot.text);
  const setText = (field, value) => {
    if (field === 'title') state.title = value;
    else if (field === 'cta') state.cta = value;
    else slot.text = value;
  };
  const startEdit = (field) => {
    if (card.editing === field) return;
    card.editing = field;
    card.editor.value = getText(field);
    card.editor.hidden = false;
    root.classList.add('editing');
    renderCardSoon(slot.id);
    requestAnimationFrame(() => {
      positionEditor(card);
      card.editor.focus({ preventScroll: true });
      const end = card.editor.value.length;
      card.editor.setSelectionRange(end, end);
      if (isTouchDevice()) {
        // 화면 키보드가 올라온 뒤 입력칸이 가려지지 않게
        setTimeout(() => card.editor.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350);
      }
    });
  };
  const stopEdit = () => {
    if (!card.editing) return;
    card.editing = null;
    card.editor.hidden = true;
    root.classList.remove('editing');
    scheduleRender();
  };
  card.startEdit = startEdit;
  card.editor.addEventListener('input', () => {
    if (!card.editing) return;
    setText(card.editing, card.editor.value);
    changed();
  });
  card.editor.addEventListener('blur', (e) => {
    // 꾸밈 버튼(형광펜·굵게)을 누르느라 포커스가 옮겨간 경우엔 편집을 유지
    if (e.relatedTarget?.closest?.('[data-fmt]') && root.contains(e.relatedTarget)) return;
    stopEdit();
  });
  card.editor.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) {
      e.preventDefault();
      card.editor.blur();
    }
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.shiftKey && e.key.toLowerCase() === 'b') { e.preventDefault(); applyFormat('**'); }
    if (mod && e.shiftKey && e.key.toLowerCase() === 'h') { e.preventDefault(); applyFormat('=='); }
  });

  // 선택한 글자를 ==형광펜== / **굵게** 로 감싸거나, 이미 감싸져 있으면 풀기
  const applyFormat = (marker) => {
    const ed = card.editor;
    if (!card.editing) return;
    let v = ed.value;
    let a = ed.selectionStart;
    let b = ed.selectionEnd;
    if (a === b) {
      // 선택이 없으면 커서가 있는 어절 전체
      while (a > 0 && !/\s/.test(v[a - 1])) a -= 1;
      while (b < v.length && !/\s/.test(v[b])) b += 1;
      if (a === b) return;
    }
    const sel = v.slice(a, b);
    const n = marker.length;
    if (v.slice(a - n, a) === marker && v.slice(b, b + n) === marker) {
      v = v.slice(0, a - n) + sel + v.slice(b + n);
      a -= n;
      b -= n;
    } else if (sel.length >= n * 2 && sel.startsWith(marker) && sel.endsWith(marker)) {
      const inner = sel.slice(n, -n);
      v = v.slice(0, a) + inner + v.slice(b);
      b = a + inner.length;
    } else {
      v = v.slice(0, a) + marker + sel + marker + v.slice(b);
      a += n;
      b += n;
    }
    ed.value = v;
    ed.focus({ preventScroll: true });
    ed.setSelectionRange(a, b);
    ed.dispatchEvent(new Event('input'));
  };
  for (const btn of root.querySelectorAll('[data-fmt]')) {
    // 누르는 순간 바로 적용 (클릭 시점엔 포커스 이동으로 편집이 이미 끝났을 수 있어서)
    // textarea 는 포커스를 잃어도 선택 범위를 기억하므로 그대로 감싸고 다시 포커스
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      applyFormat(btn.dataset.fmt);
    });
    btn.addEventListener('mousedown', (e) => e.preventDefault());
    // 키보드(Tab → Enter)로 누른 경우
    btn.addEventListener('click', (e) => { if (e.detail === 0) applyFormat(btn.dataset.fmt); });
  }

  card.fileInput.addEventListener('change', () => {
    const file = card.fileInput.files?.[0];
    card.fileInput.value = '';
    if (file) setUploadedImage(slot, file);
  });
  card.clear.addEventListener('click', () => {
    slot.image = null;
    slot.source = null;
    slot.focus = CENTER();
    slot.lastUsage = null;
    slot.status = 'idle';
    scheduleRender();
  });

  // 사진 위치·크기 맞추기
  //  - 마우스: 사진 위에서 끌어서 이동, 휠로 확대/축소, 더블클릭하면 처음 상태로
  //  - 터치: '위치 조정'을 켠 동안 한 손가락으로 이동, 두 손가락으로 확대/축소
  //  - 공통: 카드 아래 '크기' 슬라이더
  const canvas = card.canvas;
  const toCanvas = (e) => {
    const r = canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * (canvas.width / r.width), y: (e.clientY - r.top) * (canvas.height / r.height) };
  };
  const editable = () => Boolean(slot.image && card.imageFrame && slot.status !== 'loading');
  const inFrame = (pt) => {
    const f = card.imageFrame;
    return editable() && pt.x >= f.x && pt.x <= f.x + f.w && pt.y >= f.y && pt.y <= f.y + f.h;
  };
  const hitText = (pt) => {
    const pad = 16 * (canvas.width / 1080);
    return card.textBoxes.find((b) => pt.x >= b.x - pad && pt.x <= b.x + b.w + pad
      && pt.y >= b.y - pad && pt.y <= b.y + b.h + pad);
  };
  let moved = 0;
  canvas.addEventListener('click', (e) => {
    if (card.adjusting || moved > 4) return;
    const box = hitText(toCanvas(e));
    if (!box) return;
    if (box.field === 'schedule') openScheduleEditor(slot);
    else startEdit(box.field);
  });
  const setZoom = (zoom) => {
    const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom));
    slot.focus = { ...slot.focus, zoom: Math.round(z * 100) / 100 };
    renderCardSoon(slot.id);
  };
  const pointers = new Map();
  let pan = null;
  let pinch = null;
  const startPan = (pt) => { pan = { start: pt, focus: { ...slot.focus }, frame: { ...card.imageFrame } }; };
  const pinchDistance = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };

  canvas.addEventListener('pointerdown', (e) => {
    moved = 0;
    if (e.pointerType !== 'mouse' && !card.adjusting) return;
    if (e.button > 0) return;
    const pt = toCanvas(e);
    if (!card.adjusting && hitText(pt)) return; // 글자 위에서는 이동 대신 수정
    if (!inFrame(pt) && !pointers.size) return;
    e.preventDefault();
    try { canvas.setPointerCapture(e.pointerId); } catch { /* 캡처가 안 되는 환경에선 그대로 진행 */ }
    pointers.set(e.pointerId, pt);
    if (pointers.size === 2) {
      pan = null;
      pinch = { dist: pinchDistance(), zoom: slot.focus.zoom ?? 1 };
    } else if (pointers.size === 1) {
      startPan(pt);
    }
    root.classList.add('panning');
  });
  canvas.addEventListener('pointermove', (e) => {
    const pt = toCanvas(e);
    if (!pointers.has(e.pointerId)) {
      if (e.pointerType === 'mouse') canvas.style.cursor = hitText(pt) ? 'text' : inFrame(pt) ? 'grab' : '';
      return;
    }
    pointers.set(e.pointerId, pt);
    if (pinch && pointers.size >= 2) {
      const dist = pinchDistance();
      if (pinch.dist > 0) setZoom(pinch.zoom * (dist / pinch.dist));
      return;
    }
    if (!pan) return;
    moved = Math.max(moved, Math.hypot(pt.x - pan.start.x, pt.y - pan.start.y) * (canvas.clientWidth / canvas.width));
    const f = pan.frame;
    slot.focus = {
      ...slot.focus,
      x: Math.abs(f.overflowX) > 1 ? clamp01(pan.focus.x - (pt.x - pan.start.x) / f.overflowX) : pan.focus.x,
      y: Math.abs(f.overflowY) > 1 ? clamp01(pan.focus.y - (pt.y - pan.start.y) / f.overflowY) : pan.focus.y,
    };
    renderCardSoon(slot.id);
  });
  const endPointer = (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = null;
    if (pointers.size === 1) {
      // 두 손가락 중 하나를 떼면 남은 손가락으로 이어서 이동 (최신 크기 기준)
      requestAnimationFrame(() => { if (pointers.size === 1) startPan([...pointers.values()][0]); });
    }
    if (!pointers.size) {
      pan = null;
      root.classList.remove('panning');
    }
  };
  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);
  canvas.addEventListener('wheel', (e) => {
    if (!inFrame(toCanvas(e))) return;
    e.preventDefault();
    setZoom((slot.focus.zoom ?? 1) * Math.exp(-e.deltaY * 0.0015));
  }, { passive: false });
  canvas.addEventListener('dblclick', (e) => {
    if (!inFrame(toCanvas(e))) return;
    slot.focus = CENTER();
    renderCardSoon(slot.id);
  });
  card.zoomInput.addEventListener('input', () => setZoom(Number(card.zoomInput.value) / 100));
  card.adjust.addEventListener('click', () => {
    card.adjusting = !card.adjusting;
    updateCard(card, slideOf());
  });

  // 드래그 앤 드롭 (PC)
  let dragDepth = 0;
  const canDrop = () => { const sl = slideOf(); return sl && canHoldImage(sl) && slot.status !== 'loading'; };
  root.addEventListener('dragenter', (e) => {
    if (!hasFiles(e) || !canDrop()) return;
    e.preventDefault();
    dragDepth += 1;
    root.classList.add('dragover');
  });
  root.addEventListener('dragover', (e) => {
    if (!hasFiles(e) || !canDrop()) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  });
  root.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) root.classList.remove('dragover');
  });
  root.addEventListener('drop', (e) => {
    dragDepth = 0;
    root.classList.remove('dragover');
    if (!canDrop()) return;
    e.preventDefault();
    const file = [...(e.dataTransfer?.files ?? [])].find((f) => f.type.startsWith('image/') || /\.(heic|heif)$/i.test(f.name));
    if (file) setUploadedImage(slot, file);
    else notify('이미지 파일만 넣을 수 있습니다.', 'error');
  });
  card.regen.addEventListener('click', () => {
    const slide = slides().find((s) => s.slot === slot || s.slot.id === slot.id);
    if (!slide) return;
    if (!hasContent(slide)) return notify('먼저 이 장의 텍스트를 입력하세요.', 'error');
    if (isUploaded(slide) && !confirm('직접 넣은 사진을 AI 이미지로 바꿀까요? (비용이 발생합니다)')) return;
    generate([slide]);
  });
  card.save.addEventListener('click', async () => {
    const list = slides();
    const i = list.findIndex((s) => s.slot.id === slot.id);
    const { width, height } = currentSize();
    downloadBlob(await canvasBlob(card.canvas), fileName(i, list[i].kind, width, height));
  });
  return card;
}

let renderQueued = false;
function scheduleRender() {
  if (renderQueued) return;
  renderQueued = true;
  requestAnimationFrame(() => { renderQueued = false; renderNow(); });
}

function currentFonts() {
  return { title: fontById(state.settings.titleFont), body: fontById(state.settings.bodyFont) };
}

function renderNow() {
  const list = syncCards();
  const { width, height } = currentSize();
  const fonts = currentFonts();
  for (const slide of list) {
    const card = cards.get(slide.slot.id);
    drawCard(card, slide, width, height, fonts);
    updateCard(card, slide);
  }
  updateActions();
  // 아직 내려받지 않은 글자가 있으면 불러온 뒤 다시 그립니다.
  prepareFonts().then((loaded) => { if (loaded) scheduleRender(); });
}

function drawCard(card, slide, width, height, fonts) {
  const result = renderSlide(card.canvas, slide, {
    width, height, logo: state.logo, bodyImages: usesImage(slide), fonts, hideField: card.editing,
    align: state.settings.align,
    colors: effectiveColors(),
  });
  card.textBoxes = result.textBoxes ?? [];
  slide.slot.overflow = result.overflow;
  card.imageFrame = slide.slot.image && usesImage(slide) ? result.imageFrame : null;
}

/** 사진 위치를 끄는 동안에는 그 카드만 다시 그림 */
const cardRenderQueue = new Set();
function renderCardSoon(slotId) {
  if (cardRenderQueue.has(slotId)) return;
  cardRenderQueue.add(slotId);
  requestAnimationFrame(() => {
    cardRenderQueue.delete(slotId);
    const slide = slides().find((sl) => sl.slot.id === slotId);
    const card = cards.get(slotId);
    if (!slide || !card) return;
    const { width, height } = currentSize();
    drawCard(card, slide, width, height, currentFonts());
    updateCard(card, slide);
  });
}

/** 현재 입력된 글자를 선택된 폰트·굵기로 미리 불러옵니다. */
async function prepareFonts() {
  const { title, body } = currentFonts();
  const digits = '0123456789/';
  const titleText = state.title + state.cta + BRAND.name + PLACEHOLDERS.title + PLACEHOLDERS.cta;
  const scheduleText = state.bodies
    .map((b) => b.schedule.rows.map((r) => r.label + r.value).join('') + b.schedule.captions)
    .join('');
  const bodyText = state.bodies.map((b) => b.text).join('') + scheduleText + digits + '*'
    + PLACEHOLDERS.body + PLACEHOLDERS.image;
  const results = await Promise.all([
    loadGlyphs(title, [title.weights.heavy, title.weights.bold], titleText),
    loadGlyphs(body, [body.weights.body, body.weights.bold, body.weights.heavy, 400], bodyText),
    loadGlyphs(CREDIT_FONT, [700], `ⓒ©${state.bodies.map((b) => b.credit ?? '').join('')}`),
  ]);
  return results.some(Boolean);
}

function updateCard(card, slide) {
  const { slot } = slide;
  const isBody = slide.kind === 'body';
  card.label.textContent = isBody ? `#${slide.index}` : slide.label;
  card.layoutSel.hidden = !isBody;
  if (isBody && document.activeElement !== card.layoutSel) card.layoutSel.value = slide.layout;
  card.remove.hidden = !isBody;
  card.handle.classList.toggle('draggable', isBody && state.bodies.length > 1);
  if (isBody) card.remove.disabled = state.bodies.length <= 1;
  const creditable = isBody && CREDIT_LAYOUTS.includes(slide.layout);
  card.creditRow.hidden = !creditable;
  if (creditable && document.activeElement !== card.creditInput) card.creditInput.value = slot.credit ?? '';
  const limit = isBody ? layoutById(slide.layout).limit : null;
  card.counter.hidden = !limit;
  if (limit) {
    const len = [...plainText(slide.text)].length;
    card.counter.textContent = `${len} / ${limit}`;
    card.counter.classList.toggle('warn', len > Math.round(limit * 1.1));
  }
  positionEditor(card);
  card.overlay.hidden = slot.status !== 'loading';
  const holdable = canHoldImage(slide);
  const loading = slot.status === 'loading';
  card.regen.hidden = !usesImage(slide);
  card.regen.disabled = loading;
  card.regen.textContent = isUploaded(slide) ? 'AI로 바꾸기' : slot.image ? '다시 생성' : '이미지 생성';
  const uploaded = isUploaded(slide);
  card.upload.hidden = !holdable || uploaded;
  card.upload.classList.toggle('disabled', loading);
  card.fileInput.disabled = loading;
  card.clear.hidden = !holdable || !uploaded;
  const base = toneBase();
  const isBase = Boolean(base && base.slot === slot);
  card.baseBadge.hidden = !isBase;
  card.baseBadge.textContent = isBase && base.manual ? '톤 기준 · 직접 지정' : '톤 기준';
  card.clear.disabled = loading;
  const f = card.imageFrame;
  const canAdjust = Boolean(slot.image && f) && !loading;
  card.zoomRow.hidden = !canAdjust;
  if (canAdjust) {
    const pct = Math.round((slot.focus.zoom ?? 1) * 100);
    if (document.activeElement !== card.zoomInput) card.zoomInput.value = pct;
    card.zoomOut.textContent = `${pct}%`;
  }
  if (!canAdjust) card.adjusting = false;
  card.adjust.hidden = !canAdjust || !isTouchDevice();
  card.adjust.textContent = card.adjusting ? '완료' : '위치 조정';
  card.adjust.classList.toggle('active', card.adjusting);
  card.root.classList.toggle('adjusting', card.adjusting);
  card.canvas.title = canAdjust && !isTouchDevice() ? '끌어서 위치 · 휠로 크기 조정 · 더블클릭하면 처음 상태로' : '';

  let msg = '';
  let cls = '';
  const upscaled = Boolean(slot.image && card.imageFrame && slide.layout !== 'emphasis'
    && (slot.focus.zoom ?? 1) > 1 && card.imageFrame.scale > UPSCALE_WARN);
  if (slot.status === 'error') { msg = `생성 실패: ${slot.error}`; cls = 'error'; }
  else if (upscaled) { msg = '사진을 원본보다 크게 확대해서 화질이 떨어질 수 있어요.'; cls = 'warn'; }
  else if (slot.overflow) {
    if (slide.kind === 'body' && slide.layout === 'schedule') msg = '내용이 많아 글자를 최소 크기까지 줄였습니다. 항목이나 줄 수를 줄여주세요.';
    else if (slide.kind === 'body' && slide.layout === 'emphasis') msg = '글이 길어 글자를 작게 줄였습니다. 200자 안팎으로 맞춰주세요.';
    else if (slide.kind === 'body') msg = '3줄을 넘어 4줄로 줄였습니다. 문장을 조금 줄여주세요.';
    else msg = '글이 길어 잘릴 수 있습니다.';
    cls = 'warn';
  }
  card.msg.hidden = !msg;
  card.msg.textContent = msg;
  card.msg.className = `msg ${cls}`;

  // 마지막 생성의 실제 비용 (직접 넣은 사진은 비용 없음)
  const u = slot.lastUsage;
  const showUsage = (Boolean(u) || isUploaded(slide)) && usesImage(slide) && slot.image;
  card.usage.hidden = !showUsage;
  if (showUsage && isUploaded(slide)) {
    card.usage.textContent = '직접 넣은 사진 · 비용 없음';
  } else if (showUsage) {
    const tokens = `출력 ${(u.outputTokens ?? 0).toLocaleString('ko-KR')}토큰`;
    card.usage.textContent = u.usd == null
      ? `실사용: 단가 정보 없음 · ${tokens}`
      : `실사용 ${formatUsd(u.usd)} (${formatKrw(u.usd)}) · ${u.quality}${u.reference ? ' · 썸네일 참고' : ''} · ${tokens}`;
  }
}

/** 카드 위 입력칸을 캔버스 글자와 같은 위치·글꼴로 맞춤 */
function positionEditor(card) {
  if (!card.editing) return;
  const box = card.textBoxes.find((b) => b.field === card.editing);
  if (!box || !card.canvas.clientWidth) return;
  const ds = card.canvas.clientWidth / card.canvas.width;
  const st = card.editor.style;
  st.left = `${box.x * ds}px`;
  st.width = `${box.w * ds}px`;
  st.font = `${box.weight} ${box.size * ds}px ${box.family}`;
  st.lineHeight = `${box.lineH * ds}px`;
  st.letterSpacing = `${box.tracking * box.size * ds}px`;
  st.color = box.color;
  st.textAlign = box.align;
  card.editor.placeholder = box.placeholder ?? '';
  st.height = 'auto';
  st.height = `${Math.max(card.editor.scrollHeight, box.lineH * ds)}px`;
  if (box.anchor === 'bottom') {
    st.top = '';
    st.bottom = `${(card.canvas.height - (box.y + box.h)) * ds}px`;
  } else {
    st.bottom = '';
    st.top = `${box.y * ds}px`;
  }
}

window.addEventListener('resize', () => cards.forEach((card) => positionEditor(card)));

// ── 직접 넣은 사진 ─────────────────────────────

const MAX_UPLOAD_SIDE = 2048; // 긴 변 기준. 이보다 크면 줄여서 메모리 사용을 줄임

const hasFiles = (e) => [...(e.dataTransfer?.types ?? [])].includes('Files');

async function setUploadedImage(slot, file) {
  if (/\.(heic|heif)$/i.test(file.name) || /heic|heif/i.test(file.type)) {
    return notify('HEIC(아이폰 원본) 사진은 이 브라우저에서 열 수 없습니다. JPG나 PNG로 바꿔서 넣어주세요.', 'error');
  }
  if (!file.type.startsWith('image/')) return notify('이미지 파일만 넣을 수 있습니다.', 'error');
  const url = URL.createObjectURL(file);
  try {
    const original = await loadImage(url);
    const scale = Math.min(1, MAX_UPLOAD_SIDE / Math.max(original.naturalWidth, original.naturalHeight));
    let image = original;
    if (scale < 1) {
      const c = document.createElement('canvas');
      c.width = Math.round(original.naturalWidth * scale);
      c.height = Math.round(original.naturalHeight * scale);
      const ctx = c.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(original, 0, 0, c.width, c.height);
      const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
      image = await loadImage(c.toDataURL(type, 0.92));
    }
    slot.image = image;
    slot.source = 'upload';
    slot.focus = CENTER();
    slot.status = 'done';
    slot.error = '';
    slot.lastUsage = null;
    hideNotice();
    scheduleRender();
  } catch {
    notify('사진을 열 수 없습니다. 다른 파일로 시도해주세요.', 'error');
  } finally {
    // 줄이지 않은 경우 image 가 이 주소를 계속 쓰므로, 줄였을 때만 해제
    if (slot.image?.src !== url) URL.revokeObjectURL(url);
  }
}

// 카드 밖에 파일을 떨어뜨려도 브라우저가 파일을 열어버리지 않게
window.addEventListener('dragover', (e) => { if (hasFiles(e)) e.preventDefault(); });
window.addEventListener('drop', (e) => { if (hasFiles(e)) e.preventDefault(); });

// ── 이미지 생성 ─────────────────────────────────

function pendingSlides() {
  return slides().filter((s) => usesImage(s) && hasContent(s) && !s.slot.image);
}

const QUALITY_RANK = ['low', 'medium', 'high', 'xhigh', 'max'];

/** 썸네일 옵션이 켜져 있으면 최소 high, 기본 품질이 더 높으면 기본 품질을 따름 */
function qualityFor(slide) {
  const base = state.settings.quality;
  if (slide.kind !== 'cover' || !state.settings.coverHigh) return base;
  return QUALITY_RANK.indexOf(base) > QUALITY_RANK.indexOf('high') ? base : 'high';
}

/**
 * 톤 기준 이미지: ① 직접 지정한 장 → ② 직접 넣은 사진(썸네일 우선, 앞 장부터) → ③ 썸네일
 * @returns {{slot:object, slide:object, kind:'photo'|'ai', manual:boolean} | null}
 */
function toneBase() {
  const list = slides().filter((sl) => canHoldImage(sl) && sl.slot.image);
  const pick = (sl, manual) => sl && { slot: sl.slot, slide: sl, kind: sl.slot.source === 'upload' ? 'photo' : 'ai', manual };
  const manual = list.find((sl) => sl.slot.id === state.baseSlotId);
  if (manual) return pick(manual, true);
  const photo = list.find((sl) => sl.slot.source === 'upload');
  if (photo) return pick(photo, false);
  return pick(list.find((sl) => sl.kind === 'cover'), false);
}

function sizeKeyFor(slide, willHaveBase = Boolean(toneBase())) {
  const { width, height } = currentSize();
  const shape = imageShapeFor(slide.kind, width, height, slide.layout);
  let provider;
  try { provider = getProvider(state.settings.provider); } catch { return shape; }
  const size = provider.sizeFor?.(shape) ?? shape;
  const base = toneBase();
  const isBase = base && base.slot === slide.slot;
  return !isBase && willHaveBase && state.settings.coverReference && provider.supportsReference ? `${size}+ref` : size;
}

/** 본문 장을 만들 때 썸네일을 참고 이미지로 함께 보낼지 */
/** 이 장을 만들 때 톤 기준 이미지를 참고 이미지로 함께 보낼지 */
function usesReference(slide, provider, base = toneBase()) {
  return Boolean(base && base.slot !== slide.slot && state.settings.coverReference && provider?.supportsReference);
}

/** 대상 장들의 예상 비용. 하나라도 추정 불가면 unknown 에 개수 */
function costOf(targets) {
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

function costText(targets) {
  const c = costOf(targets);
  if (c.unknown === c.total) return '예상 비용은 첫 생성 후 표시';
  const basis = c.measured === c.total ? '실측 평균' : c.measured ? `실측 ${c.measured}/${c.total}장` : '추정';
  const extra = c.unknown ? ` + ${c.unknown}장 미정` : '';
  return `예상 약 ${formatUsd(c.usd)} · ${formatKrw(c.usd)}${extra} (${basis})`;
}

function updateActions() {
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

async function generate(targets) {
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

function renderToneStrip() {
  const strip = $('toneStrip');
  const base = toneBase();
  strip.hidden = !base;
  if (!base) return;
  const what = base.kind === 'photo' ? '직접 넣은 사진' : 'AI 이미지';
  const where = base.slide.kind === 'cover' ? '#1 썸네일' : `#${base.slide.index}`;
  const mode = state.settings.coverReference ? '그림체·색감 참고' : '컬러칩만 반영';
  $('toneLabel').textContent = `톤 기준: ${where} ${what} · ${mode}${base.manual ? ' · 직접 지정' : ''}`;
  $('toneChips').innerHTML = extractPalette(base.slot.image)
    .map((c) => `<span class="chip" style="background:${c}" title="${c}"></span>`).join('');
}

// ── 생성 중 로딩 화면 ─────────────────────────

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function showLoader(total) {
  updateLoader(0, total);
  $('loader').hidden = false;
  const video = $('loaderVideo');
  if (!reduceMotion()) video.play().catch(() => { /* 자동 재생이 막히면 포스터 이미지만 표시 */ });
}

function updateLoader(done, total) {
  $('loaderCount').textContent = `${done} / ${total}장 완료`;
  $('loaderBar').style.width = `${total ? (done / total) * 100 : 0}%`;
}

function hideLoader() {
  $('loader').hidden = true;
  $('loaderVideo').pause();
}

async function generateOne(provider, slide, width, height) {
  const { slot } = slide;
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
    style: BRAND.imageStyle,
    palette,
    withReference,
    referenceKind: base?.kind ?? 'ai',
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

// ── 다운로드 ───────────────────────────────────

const canvasBlob = (canvas) => new Promise((resolve, reject) => {
  canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG 변환 실패'))), 'image/png');
});

const fileName = (i, kind, w, h) => `${String(i + 1).padStart(2, '0')}_${kind}_${w}x${h}.png`;

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function downloadZip() {
  if (!window.JSZip) return notify('ZIP 라이브러리를 불러오지 못했습니다. 네트워크를 확인하세요.', 'error');
  renderNow();
  const { width, height } = currentSize();
  const zip = new window.JSZip();
  const list = slides();
  for (let i = 0; i < list.length; i++) {
    const card = cards.get(list[i].slot.id);
    zip.file(fileName(i, list[i].kind, width, height), await canvasBlob(card.canvas));
  }
  const captionText = captionForCopy();
  if (captionText) zip.file('caption.txt', captionText);
  const blob = await zip.generateAsync({ type: 'blob' });
  const d = new Date();
  const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  downloadBlob(blob, `cardnews_${stamp}_${width}x${height}.zip`);
}

// ── 알림 ───────────────────────────────────────

function notify(text, type = 'info') {
  const el = $('notice');
  el.textContent = text;
  el.className = `notice ${type === 'error' ? 'error' : ''}`;
  el.hidden = false;
}
const hideNotice = () => { $('notice').hidden = true; };

function changed() {
  saveDraft();
  scheduleRender();
}

// ── 시작 ───────────────────────────────────────

// ── 원문으로 카드 구성 ─────────────────────────

function initCompose() {
  const dialog = $('composeDialog');
  $('composeCount').innerHTML = '<option value="auto">자동 (내용에 맞게)</option>'
    + Array.from({ length: MAX_BODY_COUNT - 1 }, (_, i) => i + 2)
      .map((n) => `<option value="${n}">${n}장</option>`).join('');
  $('composeTone').innerHTML = TONES.map((t) => `<option value="${t.id}">${t.label}</option>`).join('');
  const source = $('composeSource');
  const updateLength = () => { $('composeLength').textContent = `${[...source.value].length.toLocaleString('ko-KR')}자`; };
  source.addEventListener('input', updateLength);
  $('composeOpen').addEventListener('click', () => {
    $('composeError').hidden = true;
    updateLength();
    dialog.showModal();
    source.focus();
  });
  $('composeClose').addEventListener('click', () => dialog.close());
  $('composeRun').addEventListener('click', runCompose);
}

async function runCompose() {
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
  const hasText = state.title.trim() || state.bodies.some((b) => b.text.trim() || b.schedule.rows.some((r) => r.value.trim()));
  if (hasText && !confirm('지금 카드의 글을 새 내용으로 바꿉니다. 진행할까요?')) return;

  const count = $('composeCount').value;
  const request = buildComposeRequest({
    source,
    slideCount: count === 'auto' ? 'auto' : Number(count),
    tone: $('composeTone').value,
    allowSchedule: $('composeSchedule').checked,
  });
  const btn = $('composeRun');
  btn.disabled = true;
  btn.textContent = '구성 중… (수십 초 걸릴 수 있어요)';
  try {
    const { data, usage } = await requestStructured({
      apiKey: state.apiKey, model: TEXT_MODEL.id, reasoning: TEXT_MODEL.reasoning, ...request,
    });
    const result = normalizeComposition(data);
    if (!result.slides.length) throw new Error('본문을 만들지 못했습니다. 원문을 확인해주세요.');
    applyComposition(result);
    if (usage) {
      const usd = ((usage.input_tokens ?? 0) * TEXT_MODEL.price.input + (usage.output_tokens ?? 0) * TEXT_MODEL.price.output) / 1e6;
      addSpend(usd);
      notify(`카드 ${result.slides.length + 2}장과 캡션을 만들었습니다. (실사용 ${formatUsd(usd)} · ${formatKrw(usd)}) 글자를 눌러 다듬은 뒤 이미지를 생성하세요.`);
    }
    $('composeDialog').close();
  } catch (e) {
    showError(e?.message || String(e));
  } finally {
    btn.disabled = false;
    btn.textContent = '카드 만들기';
  }
}

function applyComposition(result) {
  state.title = result.title;
  if (result.cta) state.cta = result.cta;
  state.bodies = result.slides.map((sl) => makeBody(sl.text, sl.layout, sl.layout === 'schedule'
    ? { rows: sl.rows, captions: sl.captions.join('\n') }
    : null));
  state.caption = result.caption;
  state.hashtags = result.hashtags.join(' ');
  renderCaption();
  changed();
  updateActions();
}

// ── 인스타 캡션 ────────────────────────────────

function initCaption() {
  $('captionText').addEventListener('input', () => { state.caption = $('captionText').value; saveDraft(); });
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

function renderCaption() {
  const has = Boolean(state.caption.trim() || state.hashtags.trim());
  $('captionPanel').hidden = !has;
  if (document.activeElement !== $('captionText')) $('captionText').value = state.caption;
  if (document.activeElement !== $('captionTags')) $('captionTags').value = state.hashtags;
}

function captionForCopy() {
  return [state.caption.trim(), state.hashtags.trim()].filter(Boolean).join('\n\n');
}

async function main() {
  loadDraft();
  initEditor();
  try { state.logo = await loadImage(BRAND.logo); } catch { state.logo = null; }
  await prepareFonts();
  renderNow();
}

main();

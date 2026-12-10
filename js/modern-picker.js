// 요즘 이야기 후보: AI 후보 받기 · 직접 적은 방향 다듬기 · 고르기 화면 ('원문으로 구성'과 자동 제작이 함께 씀)

import { TEXT_MODEL } from './config.js?v=20261210092312';
import { addSpend } from './pricing.js?v=20261210092312';
import { buildLinkRequest, buildRefineRequest, LINK_RELATIONS, normalizeLinks, normalizeRefined } from './compose.js?v=20261210092312';
import { requestStructured } from './providers/openai-text.js?v=20261210092312';

const HINT_PLACEHOLDER = '[무엇] 시작할 장면·사건·책과 저자\n[사실] 확실히 아는 것만 (애매한 연도·수치는 빼기)\n[연결] 같은 현상 / 흔한 생각 뒤집기 / 비유 · 어떻게 맺을지';

async function ask(apiKey, request) {
  const { data, usage } = await requestStructured({ apiKey, model: TEXT_MODEL.id, reasoning: 'low', ...request });
  if (usage) addSpend(((usage.input_tokens ?? 0) * TEXT_MODEL.price.input + (usage.output_tokens ?? 0) * TEXT_MODEL.price.output) / 1e6);
  return data;
}

/** AI 후보 받기. @returns 고르기 상태 { core, heavy, none, links, pick, hint } */
export async function fetchLinks(apiKey, source) {
  const links = normalizeLinks(await ask(apiKey, buildLinkRequest({ source })));
  return { ...links, pick: links.none ? 'none' : 0, hint: '' };
}

/** 저장해 둔 고르기 상태가 쓸 만한지 (자동 제작 원문 칸에 저장) */
export function cleanLinks(saved) {
  if (!saved || typeof saved !== 'object' || !Array.isArray(saved.links)) return null;
  const links = saved.links
    .filter((l) => l && typeof l.story === 'string' && LINK_RELATIONS[l.relation])
    .map((l) => ({ relation: l.relation, title: String(l.title ?? ''), story: l.story, why: String(l.why ?? ''), check: String(l.check ?? ''),
      ...(l.custom ? { custom: true, conflict: String(l.conflict ?? ''), direction: String(l.direction ?? '') } : {}) }));
  const pick = saved.pick === 'none' || !(Number(saved.pick) >= 0 && Number(saved.pick) < links.length) ? 'none' : Number(saved.pick);
  return { core: String(saved.core ?? ''), heavy: Boolean(saved.heavy), none: Boolean(saved.none), links, pick, hint: String(saved.hint ?? '') };
}

/** 고른 요즘 이야기 → 글 만들기에 넘길 값 (없이 만들기면 null) */
export function pickedModern(state) {
  if (!state || state.pick === 'none') return null;
  const l = state.links[state.pick];
  if (!l?.story.trim()) return null;
  return { story: l.story.trim(), relation: l.relation, core: state.core, ...(l.custom && l.direction ? { direction: l.direction } : {}) };
}

/**
 * 고르기 화면을 host 안에 그림. state 를 직접 고치고, 바뀔 때마다 onChange
 * @param opts { name: 라디오 묶음 이름, source: () => 원문, apiKey: () => 키, onChange }
 */
export function renderPicker(host, state, opts) {
  const head = document.createElement('p');
  head.className = 'modern-head';
  head.innerHTML = '어떤 요즘 이야기로 시작할까요? <small>AI가 기억으로 쓴 내용이라 틀릴 수 있어요. 확인하고 필요하면 고쳐 주세요.</small>';
  const parts = [head];
  if (state.core) {
    const core = document.createElement('p');
    core.className = 'modern-core';
    core.textContent = `원문의 핵심: ${state.core}`;
    parts.push(core);
  }
  if (state.heavy && state.links.length) {
    const heavy = document.createElement('p');
    heavy.className = 'modern-heavy';
    heavy.textContent = '무거운 주제예요. 일상 장면과 이으면 가볍게 보일 수 있으니 직접 판단해 골라 주세요.';
    parts.push(heavy);
  }

  const select = (value) => { state.pick = value; opts.onChange?.(); };
  const item = (value, build) => {
    const label = document.createElement('label');
    label.className = 'modern-link';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = opts.name;
    radio.checked = state.pick === value;
    radio.addEventListener('change', () => select(value));
    const box = document.createElement('div');
    label.append(radio, box);
    build(box, () => { radio.checked = true; select(value); });
    return label;
  };

  state.links.forEach((l, i) => parts.push(item(i, (box, choose) => {
    box.innerHTML = '<b><span class="modern-rel"></span></b><textarea rows="3"></textarea><small class="hint"></small><small class="modern-check"></small><small class="modern-check modern-conflict"></small>';
    box.querySelector('b').prepend(l.custom ? `직접 입력 · ${l.title}` : l.title);
    box.querySelector('.modern-rel').textContent = LINK_RELATIONS[l.relation];
    const area = box.querySelector('textarea');
    area.value = l.story;
    area.setAttribute('aria-label', `${l.title} 내용`);
    area.addEventListener('focus', choose);
    area.addEventListener('input', () => { l.story = area.value; opts.onChange?.(); });
    box.querySelector('.hint').textContent = l.why;
    box.querySelector('.modern-check').textContent = l.check ? `확인 필요: ${l.check}` : '';
    box.querySelector('.modern-conflict').textContent = l.conflict ? `원문과 부딪칠 수 있어요: ${l.conflict}` : '';
  })));

  // 직접 입력: 적은 방향을 AI 가 후보 하나로 다듬어 목록에 넣음
  const custom = document.createElement('div');
  custom.className = 'modern-custom';
  custom.innerHTML = '<b>직접 입력</b><small class="hint">원하는 요즘 이야기나 책·저자를 적고 다듬기를 누르면 후보로 만들어 드려요. 다듬은 결과를 확인하고 고를 수 있어요. (약 5원)</small>'
    + '<textarea rows="3"></textarea><div class="modern-custom-row"><button type="button" class="ghost">이 방향으로 다듬기</button><small class="notice error" hidden></small></div>';
  const hint = custom.querySelector('textarea');
  hint.placeholder = HINT_PLACEHOLDER;
  hint.value = state.hint;
  hint.setAttribute('aria-label', '직접 입력할 요즘 이야기 방향');
  hint.addEventListener('input', () => { state.hint = hint.value; opts.onChange?.(); });
  const btn = custom.querySelector('button');
  const err = custom.querySelector('.error');
  btn.addEventListener('click', async () => {
    const text = hint.value.trim();
    err.hidden = true;
    if ([...text].length < 4) { err.textContent = '어떤 이야기로 시작할지 조금 더 적어 주세요.'; err.hidden = false; return; }
    const apiKey = opts.apiKey();
    if (!apiKey) { err.textContent = 'OpenAI API 키를 먼저 입력하세요.'; err.hidden = false; return; }
    btn.disabled = true;
    btn.textContent = '다듬는 중…';
    try {
      const link = { ...normalizeRefined(await ask(apiKey, buildRefineRequest({ source: opts.source(), hint: text, core: state.core })), text), custom: true };
      if (!link.story) throw new Error('다듬은 결과가 비어 있어요. 방향을 조금 더 구체적으로 적어 주세요.');
      state.links = [...state.links.filter((l) => !l.custom), link]; // 직접 입력 후보는 하나만
      state.pick = state.links.length - 1;
      opts.onChange?.();
      renderPicker(host, state, opts);
    } catch (e) {
      err.textContent = e?.message || String(e);
      err.hidden = false;
      btn.disabled = false;
      btn.textContent = '이 방향으로 다듬기';
    }
  });
  parts.push(custom);

  parts.push(item('none', (box) => {
    box.innerHTML = `<b>요즘 이야기 없이 만들기</b>${state.none && !state.links.length ? '<small class="hint">핵심 주장에 맞게 이어지는 요즘 이야기를 찾지 못했어요. 직접 입력으로 적어 볼 수도 있어요.</small>' : ''}`;
  }));
  host.replaceChildren(...parts);
  host.hidden = false;
}

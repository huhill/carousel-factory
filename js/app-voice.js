// 릴스 음성(TTS): 장마다 읽을 대본 → OpenAI Realtime 으로 음성 만들기 → 릴스 영상에 소리로 넣음
//  - 대본 기본값은 카드 글자 그대로 (꾸밈 기호 빼고). 릴스 창에서 장마다 고칠 수 있음
//  - 만든 음성은 메모리에 보관. 대본·목소리·말투가 그대로면 다시 만들지 않음 (비용 절약)
//  - 읽은 문장을 원문과 비교해서 많이 다르면 '확인 필요' 표시

import { VOICE_MODEL, VOICE_STYLE_DEFAULT, VOICES } from './config.js?v=20261202154106';
import { plainText } from './render.js?v=20261202154106';
import { $, slides, state } from './app-state.js?v=20261202154106';
import { addSpend, formatKrw, formatUsd } from './pricing.js?v=20261202154106';
import { notify } from './app-ui.js?v=20261202154106';
import { updateActions } from './app-generate.js?v=20261202154106';
import { sameness, speak } from './providers/openai-voice.js?v=20261202154106';

const MATCH_OK = 0.9; // 이보다 덜 같으면 확인 필요
let changed = () => {}; // 릴스 미리보기·예상 길이 다시 계산

const voice = {
  voiceId: VOICES[0],
  style: VOICE_STYLE_DEFAULT,
  scripts: new Map(), // slotId → 직접 고친 대본
  audio: new Map(),   // slotId → { key, samples, rate, transcript, score, usd }
  busy: false,
};

const oneLine = (s) => plainText(s ?? '').replace(/\s*\n+\s*/g, ' ').trim();

/** 카드 글자로 만든 기본 대본 */
export function defaultScript(slide) {
  if (slide.kind === 'cover') return oneLine(state.title);
  if (slide.kind === 'cta') return oneLine(state.cta);
  if (slide.layout === 'schedule') {
    const rows = (slide.schedule?.rows ?? []).filter((r) => r.label || r.value)
      .map((r) => `${oneLine(r.label)} ${oneLine((r.value ?? '').replace(/\n+/g, ', '))}`.trim());
    return rows.join('. ');
  }
  return oneLine(slide.text);
}

const scriptOf = (slide) => voice.scripts.get(slide.slot.id) ?? defaultScript(slide);
const keyOf = (slide) => `${voice.voiceId}|${voice.style}|${scriptOf(slide)}`;

function statusOf(slide) {
  const text = scriptOf(slide);
  if (!text) return { state: 'empty' };
  const a = voice.audio.get(slide.slot.id);
  if (!a) return { state: 'none' };
  if (a.key !== keyOf(slide)) return { state: 'stale' };
  return { state: a.score < MATCH_OK ? 'check' : 'ready', a };
}

const needsVoice = () => slides().filter((sl) => ['none', 'stale'].includes(statusOf(sl).state));

/** 예상 비용 (글자 수로 읽는 시간 어림) */
function estimateUsd(list) {
  const chars = list.reduce((n, sl) => n + scriptOf(sl).length, 0);
  const sec = chars / VOICE_MODEL.charsPerSec;
  const p = VOICE_MODEL.price;
  return (sec * VOICE_MODEL.tokensPerSec * p.audioOut + chars * 2 * p.textIn + chars * 1.5 * p.textOut) / 1e6;
}

function usdFromUsage(u) {
  if (!u) return null;
  const p = VOICE_MODEL.price;
  const audioOut = u.output_token_details?.audio_tokens ?? u.output_tokens ?? 0;
  const textOut = u.output_token_details?.text_tokens ?? 0;
  const textIn = u.input_tokens ?? 0;
  return (audioOut * p.audioOut + textOut * p.textOut + textIn * p.textIn) / 1e6;
}

// ── 릴스에서 쓰는 부분 ─────────────────────────

export const voiceEnabled = () => $('reelsVoice').checked;

/** 음성이 아직 없거나 대본이 바뀐 장 수 */
export const missingVoices = () => needsVoice().length;

/** 장마다 { samples, rate } 또는 null (대본이 빈 장) */
export function voiceTracks() {
  return slides().map((sl) => {
    const s = statusOf(sl);
    return s.a ? { samples: s.a.samples, rate: s.a.rate } : null;
  });
}

// ── 화면 ───────────────────────────────────────

const LABELS = {
  empty: '읽을 글 없음',
  none: '음성 없음',
  stale: '글이 바뀜 · 다시 만들어야 함',
};

let player = null;
function play(a) {
  try {
    player?.stop();
    const ctx = new AudioContext();
    const buf = ctx.createBuffer(1, a.samples.length, a.rate);
    buf.copyToChannel(a.samples, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.onended = () => ctx.close();
    src.start();
    player = { stop: () => { try { src.stop(); } catch { /* 이미 끝남 */ } } };
  } catch {
    notify('이 브라우저에서 미리 듣기를 할 수 없습니다.', 'error');
  }
}

export function renderVoicePanel() {
  const on = voiceEnabled();
  $('voicePanel').hidden = !on;
  if (!on) return;
  const list = slides();
  const wrap = $('voiceList');
  wrap.replaceChildren(...list.map((sl) => {
    const row = document.createElement('div');
    row.className = 'voice-row';
    const st = statusOf(sl);
    const label = sl.kind === 'cover' ? '#1 썸네일' : sl.kind === 'cta' ? `#${list.length} CTA` : `#${sl.index}`;
    let status = LABELS[st.state] ?? '';
    if (st.a) {
      const sec = (st.a.samples.length / st.a.rate).toFixed(1);
      status = st.state === 'check'
        ? `확인 필요 · 원문과 ${Math.round(st.a.score * 100)}% 일치 · ${sec}초`
        : `✓ ${sec}초`;
    }
    row.innerHTML = `
      <div class="voice-head"><b>${label}</b><span class="voice-status ${st.state}"></span>
        <button type="button" class="ghost icon voice-play" ${st.a ? '' : 'hidden'}>▶ 듣기</button>
        <button type="button" class="ghost icon voice-redo" ${st.a ? '' : 'hidden'}>다시 만들기</button>
        <button type="button" class="ghost icon voice-reset" ${voice.scripts.has(sl.slot.id) ? '' : 'hidden'}>카드 글자로</button>
      </div>
      <textarea rows="2" spellcheck="false" placeholder="비워두면 이 장은 읽지 않음"></textarea>`;
    row.querySelector('.voice-status').textContent = status;
    if (st.state === 'check') row.querySelector('.voice-status').title = `실제로 읽은 문장: ${st.a.transcript}`;
    const ta = row.querySelector('textarea');
    ta.value = scriptOf(sl);
    ta.addEventListener('change', () => {
      const v = ta.value.trim();
      if (v === defaultScript(sl)) voice.scripts.delete(sl.slot.id);
      else voice.scripts.set(sl.slot.id, v);
      renderVoicePanel();
      changed();
    });
    row.querySelector('.voice-play').addEventListener('click', () => st.a && play(st.a));
    row.querySelector('.voice-redo').addEventListener('click', () => makeVoices([sl]));
    row.querySelector('.voice-reset').addEventListener('click', () => { voice.scripts.delete(sl.slot.id); renderVoicePanel(); });
    return row;
  }));
  const need = needsVoice();
  const btn = $('voiceMake');
  btn.disabled = voice.busy || !need.length;
  const usd = estimateUsd(need);
  btn.textContent = voice.busy ? '음성 만드는 중…'
    : need.length ? `음성 만들기 (${need.length}장 · 예상 약 ${formatKrw(usd)})` : '음성 준비 완료';
}

async function makeVoices(list = needsVoice()) {
  if (voice.busy || !list.length) return;
  if (!state.apiKey) return notify('설정에서 OpenAI API 키를 먼저 입력하세요.', 'error');
  voice.busy = true;
  $('voiceError').hidden = true;
  renderVoicePanel();
  let spent = 0;
  try {
    for (const sl of list) {
      const text = scriptOf(sl);
      if (!text) continue;
      const res = await speak({
        apiKey: state.apiKey, model: VOICE_MODEL.id, text, voice: voice.voiceId, style: voice.style,
      });
      if (!res.samples.length) throw new Error('받은 음성이 비어 있습니다.');
      const usd = usdFromUsage(res.usage);
      if (usd != null) { addSpend(usd); spent += usd; }
      voice.audio.set(sl.slot.id, {
        key: keyOf(sl), samples: res.samples, rate: res.rate, transcript: res.transcript,
        score: res.transcript ? sameness(text, res.transcript) : 1, usd,
      });
      renderVoicePanel();
    }
  } catch (e) {
    $('voiceError').textContent = e?.message || String(e);
    $('voiceError').hidden = false;
  } finally {
    voice.busy = false;
    updateActions();
    renderVoicePanel();
    changed();
    if (spent) notify(`음성을 만들었습니다 · 실사용 ${formatUsd(spent)} (${formatKrw(spent)})`);
  }
}

export function initVoice(onChange) {
  changed = onChange;
  $('voiceVoice').innerHTML = VOICES.map((v) => `<option value="${v}">${v}</option>`).join('');
  $('voiceVoice').value = voice.voiceId;
  $('voiceStyle').value = voice.style;
  $('reelsVoice').addEventListener('change', () => { renderVoicePanel(); onChange(); });
  $('voiceVoice').addEventListener('change', () => { voice.voiceId = $('voiceVoice').value; renderVoicePanel(); });
  $('voiceStyle').addEventListener('change', () => {
    voice.style = $('voiceStyle').value.trim() || VOICE_STYLE_DEFAULT;
    renderVoicePanel();
  });
  $('voiceMake').addEventListener('click', () => makeVoices());
}

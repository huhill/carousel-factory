// 음성과 글자 위치 맞추기 (단어별 시간이 없으므로 어림)
//  - 음성에서 말하는 구간(앞뒤 무음 제외)과 숨 쉬는 쉼을 찾고
//  - 대본의 문장부호(. , ? ! …)를 가까운 쉼에 붙여 구간별로 글자 비율 → 시간으로 바꿈

const FRAME = 0.02;     // 20ms 단위로 소리 크기 측정
const MIN_PAUSE = 0.16; // 이만큼 조용하면 쉼으로 봄(초)

/** 말하는 구간과 쉼 목록 */
export function speechTimeline(samples, rate) {
  const step = Math.max(1, Math.round(rate * FRAME));
  const rms = [];
  for (let i = 0; i < samples.length; i += step) {
    let e = 0;
    const end = Math.min(samples.length, i + step);
    for (let j = i; j < end; j++) e += samples[j] * samples[j];
    rms.push(Math.sqrt(e / (end - i)));
  }
  const sorted = [...rms].sort((a, b) => a - b);
  const loud = sorted[Math.floor(sorted.length * 0.95)] || 0;
  const th = Math.max(0.004, loud * 0.08);
  const voiced = rms.map((r) => r > th);
  const first = voiced.indexOf(true);
  const last = voiced.lastIndexOf(true);
  if (first < 0) return { start: 0, end: samples.length / rate, pauses: [] };
  const pauses = [];
  let run = -1;
  for (let i = first; i <= last; i++) {
    if (!voiced[i]) { if (run < 0) run = i; } else if (run >= 0) {
      if ((i - run) * FRAME >= MIN_PAUSE) pauses.push({ from: run * FRAME, to: i * FRAME });
      run = -1;
    }
  }
  return { start: first * FRAME, end: (last + 1) * FRAME, pauses };
}

const PUNCT = /[.,?!…·;:]/;

/** 대본 글자 위치(0~길이) → 음성 속 시간(초) 함수 */
export function charTimer(script, tl) {
  const n = script.length || 1;
  const anchors = [{ c: 0, t: tl.start }];
  const lin = (c) => tl.start + ((tl.end - tl.start) * c) / n;
  const used = new Set();
  for (let c = 0; c < script.length; c++) {
    if (!PUNCT.test(script[c])) continue;
    const expect = lin(c + 1);
    let best = -1;
    let bestD = 0.6; // 예상 시점에서 0.6초 안의 쉼만 짝지음
    tl.pauses.forEach((p, k) => {
      if (used.has(k)) return;
      const d = Math.abs((p.from + p.to) / 2 - expect);
      if (d < bestD && p.to > anchors[anchors.length - 1].t) { best = k; bestD = d; }
    });
    if (best >= 0) {
      used.add(best);
      // 쉼 직전까지가 이 문장부호 앞 글자, 쉼이 끝나면 다음 글자 시작
      anchors.push({ c: c + 1, t: tl.pauses[best].from }, { c: c + 1.0001, t: tl.pauses[best].to });
    }
  }
  anchors.push({ c: n, t: tl.end });
  return (c) => {
    for (let i = 1; i < anchors.length; i++) {
      const a = anchors[i - 1];
      const b = anchors[i];
      if (c <= b.c) return a.t + ((b.t - a.t) * (c - a.c)) / Math.max(1e-6, b.c - a.c);
    }
    return tl.end;
  };
}

/** 형광펜 덩어리 글자들이 대본의 몇 번째 글자에서 시작하는지 (못 찾으면 null) */
export function markOffsets(script, runTexts) {
  // 띄어쓰기를 무시하고 찾되, 위치는 원래 대본 기준으로 돌려줌
  const idx = [];
  let squeezed = '';
  for (let i = 0; i < script.length; i++) {
    if (/\s/.test(script[i])) continue;
    idx.push(i);
    squeezed += script[i];
  }
  let from = 0;
  return runTexts.map((t) => {
    const key = t.replace(/\s+/g, '');
    if (!key) return null;
    const at = squeezed.indexOf(key, from);
    if (at < 0) return null;
    from = at + key.length;
    return idx[at];
  });
}

/**
 * 긴 쉼 줄이기: 말 사이 0.3초 넘는 조용한 구간은 0.2초로, 앞뒤 무음은 0.05초로 줄임.
 * 말소리는 건드리지 않음 (자르는 곳은 무음이라 이음새가 들리지 않음)
 */
export function shortenPauses(samples, rate, { maxPause = 0.2, minPause = 0.3, edge = 0.05 } = {}) {
  const tl = speechTimeline(samples, rate);
  const keep = [];
  const sec = (t) => Math.max(0, Math.min(samples.length, Math.round(t * rate)));
  let cursor = sec(Math.max(0, tl.start - edge));
  for (const p of tl.pauses) {
    if (p.to - p.from < minPause) continue;
    const half = maxPause / 2;
    keep.push([cursor, sec(p.from + half)]);
    cursor = sec(p.to - half);
  }
  keep.push([cursor, sec(Math.min(samples.length / rate, tl.end + edge))]);
  const total = keep.reduce((n, [a, b]) => n + Math.max(0, b - a), 0);
  const out = new Float32Array(total);
  let o = 0;
  for (const [a, b] of keep) {
    if (b <= a) continue;
    out.set(samples.subarray(a, b), o);
    o += b - a;
  }
  return out;
}

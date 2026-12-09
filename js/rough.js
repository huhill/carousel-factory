// 버튼 모양: 일러스트레이터 "거칠게 하기"(크기 0.5mm · 세부 8/인치 · 각지게)를 흉내 냅니다.
// 버튼마다 실제 크기에 맞춰 새로 그리므로, 길이가 달라도 거친 정도가 같습니다. 색은 기존 CSS 를 그대로 따릅니다.

const AMP = 0;      // 안팎으로 흔드는 크기(px). 0 = 끔(원래 버튼 모양). 켜려면 0.3(은은) ~ 0.75(일러스트 0.5mm)
const STEP = 9;     // 꺾이는 간격(px). 8/인치 = 9px
const RADIUS = 18;  // 높이 50px 버튼의 모서리 둥글림
const LINE = 1.2;   // 테두리 두께

const SELECTS = 'select.layout-select, select.title-select, select.imgtext-sel';
// 작은 아이콘·글씨 버튼과 색 견본은 그대로 둠
const TARGETS = 'button:not(.link, .tool, .sheet-close, .sticker-del, .swatch, .add-slide, .seg *, .ghost.icon[aria-label]), '
  + `.button-like, .tone-panel label span, ${SELECTS}`;

/** 버튼 이름으로 정해지는 난수: 새로고침해도 같은 모양 */
function randomOf(name) {
  let a = 2166136261;
  for (const ch of name) a = Math.imul(a ^ ch.codePointAt(0), 16777619);
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 둥근 네모의 둘레를 STEP 간격으로 찍고 안팎으로 흔든 점들. 바깥선과, LINE 만큼 안쪽 선 */
function outline(w, h, name) {
  const random = randomOf(name);
  const bw = w - AMP * 2;
  const bh = h - AMP * 2;
  const r = Math.min((RADIUS * h) / 50, RADIUS, bw / 2, bh / 2);
  const arc = (Math.PI * r) / 2;
  // 변 → 모서리 순서로 시계 방향. [시작 x, y, 방향 각도, 변 길이]
  const sides = [[r, 0, 0, bw - 2 * r], [bw, r, 1, bh - 2 * r], [bw - r, bh, 2, bw - 2 * r], [0, bh - r, 3, bh - 2 * r]];
  const total = sides.reduce((sum, sd) => sum + sd[3] + arc, 0);
  const count = Math.max(12, Math.round(total / STEP));
  const at = (d) => {
    for (const [x, y, turn, len] of sides) {
      const a = (turn * Math.PI) / 2;
      const [dx, dy] = [Math.cos(a), Math.sin(a)];
      if (d <= len) return [x + dx * d, y + dy * d, dy, -dx];
      d -= len;
      if (d <= arc) {
        // 모서리: 변 끝에서 안쪽으로 r 떨어진 점이 중심
        const b = a - Math.PI / 2 + d / r;
        return [x + dx * len - dy * r + Math.cos(b) * r, y + dy * len + dx * r + Math.sin(b) * r, Math.cos(b), Math.sin(b)];
      }
      d -= arc;
    }
    return [r, 0, 0, -1];
  };
  const outer = [];
  const inner = [];
  for (let i = 0; i < count; i++) {
    const [x, y, nx, ny] = at(((i + (random() - 0.5) * 0.5 + 0.5) / count) * total);
    const off = (random() * 2 - 1) * AMP;
    outer.push([AMP + x + nx * off, AMP + y + ny * off]);
    inner.push([AMP + x + nx * (off - LINE), AMP + y + ny * (off - LINE)]);
  }
  return { outer, inner };
}

const join = (points, unit, between) => points.map(([x, y]) => `${x.toFixed(1)}${unit} ${y.toFixed(1)}${unit}`).join(between);

function shape(el) {
  const w = Math.round(el.offsetWidth);
  const h = Math.round(el.offsetHeight);
  const size = `${w}x${h}`;
  if (w < 16 || h < 16 || el.dataset.rough === size) return;
  el.dataset.rough = size;
  const name = el.id || el.dataset.act || el.previousElementSibling?.value || el.className.replace(/\s*\brough\b/, '');
  const { outer, inner } = outline(w, h, name);
  el.style.setProperty('--rough-shape', `polygon(${join(outer, 'px', ',')})`);
  if (el.matches(SELECTS)) {
    // 선택 상자에는 ::after 를 못 붙여서 테두리를 배경 그림으로. 테두리 색은 글자색과 같음
    const path = `M${join(outer, '', 'L')}ZM${join(inner, '', 'L')}Z`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><path fill-rule="evenodd" fill="${getComputedStyle(el).color}" d="${path}"/></svg>`;
    el.style.setProperty('--rough-line', `url("data:image/svg+xml,${encodeURIComponent(svg)}")`);
  } else {
    const ring = [...outer, outer[0], ...inner, inner[0]];
    el.style.setProperty('--rough-line', `polygon(evenodd,${join(ring, 'px', ',')})`);
    el.style.setProperty('--rough-h', `${h}px`);
  }
  el.classList.add('rough');
}

export function initRough() {
  if (!AMP) return;
  const sizes = new ResizeObserver((list) => list.forEach((entry) => shape(entry.target)));
  const watch = (root) => {
    if (root.matches?.(TARGETS)) sizes.observe(root);
    root.querySelectorAll?.(TARGETS).forEach((el) => sizes.observe(el));
  };
  watch(document.body);
  new MutationObserver((list) => list.forEach((m) => m.addedNodes.forEach(watch))).observe(document.body, { childList: true, subtree: true });
}

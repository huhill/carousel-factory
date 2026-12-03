// PNG · ZIP 다운로드

import { slides, state } from './app-state.js?v=20261203150254';
import { plainText } from './render.js?v=20261203150254';
import { notify } from './app-ui.js?v=20261203150254';
import { cards, renderNow } from './app-cards.js?v=20261203150254';
import { captionForCopy } from './app-compose.js?v=20261203150254';

// ── 다운로드 ───────────────────────────────────

export const canvasBlob = (canvas) => new Promise((resolve, reject) => {
  canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG 변환 실패'))), 'image/png');
});

// ── 저장 파일 이름: 날짜_썸네일제목_종류 ─────────────────
const KIND_LABEL = { cover: '썸네일', body: '본문', cta: 'CTA' };

/** 오늘 날짜 YYYYMMDD */
export const dateStamp = () => {
  const d = new Date();
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
};

/** 썸네일 제목에서 파일 이름용 핵심 문구 (꾸밈 기호·괄호·파일에 못 쓰는 글자 빼고, 20자 안쪽, 띄어쓰기는 -) */
export function titleForFile(max = 20) {
  let t = plainText(state.title ?? '')
    .replace(/[《》〈〉『』「」"'“”‘’()[\]{}]/g, '')
    .replace(/[\\/:*?<>|#%&]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if ([...t].length > max) {
    const cut = [...t].slice(0, max).join('');
    const space = cut.lastIndexOf(' ');
    t = space >= max / 2 ? cut.slice(0, space) : cut;
  }
  return t.replace(/ /g, '-') || '제목없음';
}

/** 날짜_썸네일제목 (모든 저장 파일의 앞부분) */
export const fileStem = () => `${dateStamp()}_${titleForFile()}`;

/** 장별 PNG: 날짜_제목_01_썸네일.png */
export const fileName = (i, kind) => `${fileStem()}_${String(i + 1).padStart(2, '0')}_${KIND_LABEL[kind] ?? kind}.png`;

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadZip() {
  if (!window.JSZip) return notify('ZIP 라이브러리를 불러오지 못했습니다. 네트워크를 확인하세요.', 'error');
  renderNow();
  const zip = new window.JSZip();
  const list = slides();
  for (let i = 0; i < list.length; i++) {
    const card = cards.get(list[i].slot.id);
    zip.file(fileName(i, list[i].kind), await canvasBlob(card.canvas));
  }
  const captionText = captionForCopy();
  if (captionText) zip.file('caption.txt', captionText);
  const blob = await zip.generateAsync({ type: 'blob' });
  downloadBlob(blob, `${fileStem()}_카드뉴스.zip`);
}

// PNG · ZIP 다운로드

import { currentSize, slides } from './app-state.js?v=20261202143550';
import { notify } from './app-ui.js?v=20261202143550';
import { cards, renderNow } from './app-cards.js?v=20261202143550';
import { captionForCopy } from './app-compose.js?v=20261202143550';

// ── 다운로드 ───────────────────────────────────

export const canvasBlob = (canvas) => new Promise((resolve, reject) => {
  canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG 변환 실패'))), 'image/png');
});

export const fileName = (i, kind, w, h) => `${String(i + 1).padStart(2, '0')}_${kind}_${w}x${h}.png`;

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

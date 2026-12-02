import { BRAND } from './config.js?v=20261202135739';
import { loadImage } from './render.js?v=20261202135739';
import { loadDraft, state } from './app-state.js?v=20261202135739';
import { initEditor } from './app-settings.js?v=20261202135739';
import { initReels } from './app-reels.js?v=20261202135739';
import { prepareFonts, renderNow } from './app-cards.js?v=20261202135739';

async function main() {
  loadDraft();
  initEditor();
  initReels();
  try { state.logo = await loadImage(BRAND.logo); } catch { state.logo = null; }
  await prepareFonts();
  renderNow();
}

main();

import { BRAND } from './config.js?v=20261202114815';
import { loadImage } from './render.js?v=20261202114815';
import { loadDraft, state } from './app-state.js?v=20261202114815';
import { initEditor } from './app-settings.js?v=20261202114815';
import { initReels } from './app-reels.js?v=20261202114815';
import { prepareFonts, renderNow } from './app-cards.js?v=20261202114815';

async function main() {
  loadDraft();
  initEditor();
  initReels();
  try { state.logo = await loadImage(BRAND.logo); } catch { state.logo = null; }
  await prepareFonts();
  renderNow();
}

main();

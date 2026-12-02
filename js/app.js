import { BRAND } from './config.js?v=20261202103850';
import { loadImage } from './render.js?v=20261202103850';
import { loadDraft, state } from './app-state.js?v=20261202103850';
import { initEditor } from './app-settings.js?v=20261202103850';
import { prepareFonts, renderNow } from './app-cards.js?v=20261202103850';

async function main() {
  loadDraft();
  initEditor();
  try { state.logo = await loadImage(BRAND.logo); } catch { state.logo = null; }
  await prepareFonts();
  renderNow();
}

main();

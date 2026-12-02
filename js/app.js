import { BRAND } from './config.js?v=20261202102337';
import { loadImage } from './render.js?v=20261202102337';
import { loadDraft, state } from './app-state.js?v=20261202102337';
import { initEditor } from './app-settings.js?v=20261202102337';
import { prepareFonts, renderNow } from './app-cards.js?v=20261202102337';

async function main() {
  loadDraft();
  initEditor();
  try { state.logo = await loadImage(BRAND.logo); } catch { state.logo = null; }
  await prepareFonts();
  renderNow();
}

main();

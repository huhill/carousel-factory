import { loadSavedLogo } from './app-logo.js?v=20261202143957';
import { loadDraft } from './app-state.js?v=20261202143957';
import { initEditor } from './app-settings.js?v=20261202143957';
import { initReels } from './app-reels.js?v=20261202143957';
import { prepareFonts, renderNow } from './app-cards.js?v=20261202143957';

async function main() {
  loadDraft();
  initEditor();
  initReels();
  await loadSavedLogo();
  await prepareFonts();
  renderNow();
}

main();

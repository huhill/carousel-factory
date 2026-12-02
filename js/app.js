import { loadSavedLogo } from './app-logo.js?v=20261202144505';
import { initHistory } from './app-history.js?v=20261202144505';
import { loadDraft } from './app-state.js?v=20261202144505';
import { initEditor } from './app-settings.js?v=20261202144505';
import { initReels } from './app-reels.js?v=20261202144505';
import { prepareFonts, renderNow } from './app-cards.js?v=20261202144505';

async function main() {
  loadDraft();
  initEditor();
  initReels();
  await loadSavedLogo();
  initHistory();
  await prepareFonts();
  renderNow();
}

main();

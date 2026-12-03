import { loadSavedLogo } from './app-logo.js?v=20261203091653';
import { initStorage } from './app-storage.js?v=20261203091653';
import { initLibrary } from './app-library.js?v=20261203091653';
import { initHistory } from './app-history.js?v=20261203091653';
import { loadDraft } from './app-state.js?v=20261203091653';
import { initEditor } from './app-settings.js?v=20261203091653';
import { initReels } from './app-reels.js?v=20261203091653';
import { prepareFonts, renderNow } from './app-cards.js?v=20261203091653';

async function main() {
  loadDraft();
  initEditor();
  initReels();
  await loadSavedLogo();
  await initStorage();
  initLibrary();
  initHistory();
  await prepareFonts();
  renderNow();
}

main();

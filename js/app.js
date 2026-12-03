import { loadSavedLogo } from './app-logo.js?v=20261203102137';
import { initStorage } from './app-storage.js?v=20261203102137';
import { initLibrary } from './app-library.js?v=20261203102137';
import { initHistory } from './app-history.js?v=20261203102137';
import { loadDraft } from './app-state.js?v=20261203102137';
import { initEditor } from './app-settings.js?v=20261203102137';
import { initReels } from './app-reels.js?v=20261203102137';
import { prepareFonts, renderNow } from './app-cards.js?v=20261203102137';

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

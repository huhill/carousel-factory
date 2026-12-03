import { loadSavedLogo } from './app-logo.js?v=20261203141207';
import { initStorage } from './app-storage.js?v=20261203141207';
import { initLibrary } from './app-library.js?v=20261203141207';
import { initHistory } from './app-history.js?v=20261203141207';
import { loadDraft } from './app-state.js?v=20261203141207';
import { initEditor } from './app-settings.js?v=20261203141207';
import { initReels } from './app-reels.js?v=20261203141207';
import { prepareFonts, renderNow } from './app-cards.js?v=20261203141207';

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

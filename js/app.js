import { loadSavedLogo } from './app-logo.js?v=20261203113929';
import { initStorage } from './app-storage.js?v=20261203113929';
import { initLibrary } from './app-library.js?v=20261203113929';
import { initHistory } from './app-history.js?v=20261203113929';
import { loadDraft } from './app-state.js?v=20261203113929';
import { initEditor } from './app-settings.js?v=20261203113929';
import { initReels } from './app-reels.js?v=20261203113929';
import { prepareFonts, renderNow } from './app-cards.js?v=20261203113929';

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

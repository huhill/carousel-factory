import { loadSavedLogo } from './app-logo.js?v=20261202161317';
import { initHistory } from './app-history.js?v=20261202161317';
import { loadDraft } from './app-state.js?v=20261202161317';
import { initEditor } from './app-settings.js?v=20261202161317';
import { initReels } from './app-reels.js?v=20261202161317';
import { prepareFonts, renderNow } from './app-cards.js?v=20261202161317';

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

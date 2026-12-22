// 자체 검사 전용: 검사 화면이 앱 안의 상태를 직접 다룰 수 있게 모듈을 꺼내 둠 (앱은 이 파일을 불러오지 않음)
// 앱과 같은 모듈을 쓰도록 이 파일 주소의 버전(?v=...)을 그대로 붙여 불러옴
const v = new URL(import.meta.url).search;
const [lettering, appState, autoJob, storage] = await Promise.all(
  ['lettering', 'app-state', 'auto-job', 'app-storage'].map((name) => import(`../js/${name}.js${v}`)),
);

window.__hook = { lettering, appState, autoJob, storage };

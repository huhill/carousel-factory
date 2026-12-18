// 자체 검사 전용: 검사 화면이 앱 안의 상태를 직접 다룰 수 있게 모듈을 꺼내 둠 (앱은 이 파일을 불러오지 않음)
// 앱과 같은 모듈을 쓰도록 이 파일 주소의 버전(?v=...)을 그대로 붙여 불러옴
const v = new URL(import.meta.url).search;
const [lettering, appState] = await Promise.all([import(`../js/lettering.js${v}`), import(`../js/app-state.js${v}`)]);

window.__hook = { lettering, appState };

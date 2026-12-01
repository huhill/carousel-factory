# 카드뉴스 공장 (Carousel Factory)

타이틀, 본문, CTA를 입력하면 카드뉴스 PNG 세트를 만들어 주는 정적 웹앱입니다.
GitHub Pages에서 바로 동작하고, 이미지는 OpenAI가 본문 내용을 읽고 알아서 생성합니다.

- 구성: `#1 썸네일` → `#2~ 본문(공백 포함 100자 내외 · 3줄)` → `마지막 CTA + 고정 로고`
- 사이즈: 1080×1350, 1080×1080, 700×700, 710×710, 직접 입력(300~4000px)
- 다운로드: 장별 PNG 저장, 전체 ZIP 다운로드
- 이미지를 한 번 생성한 뒤 사이즈를 바꾸면 새로 생성하지 않고 다시 잘라 맞춥니다.

## 사용 방법

1. **API · 이미지 설정**에 OpenAI API 키를 입력합니다. 키는 이 브라우저(localStorage)에만 저장됩니다.
2. 사이즈를 고르고 타이틀, 본문, CTA를 입력합니다. 입력 내용은 자동 저장됩니다.
3. **이미지 생성**을 누릅니다. 예상 비용이 버튼 옆에 표시됩니다.
4. 마음에 들지 않는 장은 카드의 **다시 생성**으로 그 장만 다시 만듭니다.
5. **ZIP 다운로드** 또는 장별 **PNG 저장**으로 내려받습니다.

> 생성된 이미지는 메모리에만 있습니다. 새로고침하면 사라지니 먼저 다운로드하세요.

## OpenAI API 준비

- ChatGPT 구독과 별개로 [platform.openai.com](https://platform.openai.com)에서 크레딧을 선불로 충전해야 합니다.
- Limits에서 월 사용 한도를 걸어두고, 자동 충전(auto recharge)은 꺼두는 것을 권장합니다.
- 이미지 모델 사용 시 403 오류가 나면 Settings에서 조직 인증(Organization verification)을 완료하세요.
- 비용(추정): Medium 1장에 약 $0.04, 썸네일 High 1장에 약 $0.17. 7장 1세트는 약 $0.4입니다.

## 비용 표시

- **예상 비용** (생성 버튼 옆): 같은 모델·품질·사이즈로 생성한 적이 있으면 실제 사용량 평균으로, 없으면 `config.js`의 추정치로 계산합니다. 괄호 안에 `실측 평균` / `추정`이 표시됩니다.
- **장별 실사용** (각 카드 아래): OpenAI 응답의 토큰 사용량 × `config.js`의 `MODEL_PRICES` 단가로 계산한 실제 금액입니다.
- **누적 실사용** (상단 바 아래): 이 브라우저에서 생성한 금액 합계입니다. 초기화할 수 있습니다.
- 계정 잔액은 일반 API 키로 조회할 수 없어 표시하지 않습니다. 최종 청구액은 platform.openai.com의 Usage 화면이 기준입니다.
- OpenAI 가격이 바뀌면 `MODEL_PRICES`의 숫자만 고치면 됩니다.

## 브랜드 커스터마이즈

| 바꿀 것 | 위치 |
|---|---|
| 컬러, 기본 폰트, 기본 CTA 문구, 이미지 스타일 | `js/config.js`의 `BRAND` |
| 폰트 목록 | `js/config.js`의 `FONTS` |
| 로고 | `assets/logo.svg` 교체 (PNG를 쓰려면 `BRAND.logo` 경로 변경) |
| 사이즈 프리셋 | `js/config.js`의 `SIZE_PRESETS` |
| 이미지 프롬프트 규칙 | `js/prompt.js` |
| 슬라이드 디자인 | `js/render.js` |

로고는 CTA 장의 어두운 배경 위에 올라가므로 밝은 색 버전을 권장합니다.

## 폰트

화면의 **폰트** 칸에서 제목·CTA용 폰트와 본문용 폰트를 따로 고를 수 있습니다.
기본 목록 12종은 모두 상업적 사용이 가능한 무료 웹폰트(OFL)입니다.

- 고딕: Pretendard, SUIT, 원티드 산스, 스포카 한 산스 Neo, IBM Plex Sans KR, Gothic A1
- 명조: 본명조(Noto Serif KR), 함렛, 나눔명조, 고운바탕
- 디스플레이(제목 전용): 검은고딕(Black Han Sans), 도현체

### 폰트 추가

**A. 무료 웹폰트 CDN이 있는 경우** (Google Fonts, 눈누 등)
`js/config.js`의 `FONTS`에 한 줄을 추가합니다. `css`에 폰트 CSS 주소를 넣고,
`family`는 그 CSS 안의 `font-family` 이름과 정확히 맞춥니다.

**B. 폰트 파일을 갖고 있는 경우**
1. `.woff2` 파일을 `assets/fonts/`에 넣습니다.
2. `css/fonts.css`에 굵기별 `@font-face`를 적습니다. 파일 안에 예시가 있습니다.
3. `js/config.js`의 `FONTS` 맨 아래 '직접 추가' 예시의 주석을 풀고 이름을 맞춥니다.

GitHub Pages는 공개 사이트라서 B 방식으로 올린 폰트 파일은 누구나 내려받을 수 있습니다.
웹 임베딩이 허용된 라이선스인지 꼭 확인하세요.

## 이미지 생성 서비스 교체

`js/providers/`에 `{ id, label, generate({ prompt, shape, quality, model, apiKey }) }` 형태의 파일을 추가하고,
`providers/index.js`에 등록한 다음 `config.js`의 `IMAGE_DEFAULTS.provider`를 바꾸면 됩니다.
`generate()`는 data URL을 돌려주면 됩니다. 외부 URL은 CORS가 허용돼야 PNG로 저장할 수 있습니다.

## 로컬 실행

ES 모듈을 쓰기 때문에 파일을 더블클릭해서 열면 동작하지 않습니다. 이 폴더에서 아래 명령을 실행하세요.

```powershell
python -m http.server 8000
```

그다음 http://localhost:8000 에 접속합니다.

## GitHub Pages 배포

1. 이 폴더를 GitHub 저장소로 푸시합니다.
2. 저장소의 Settings → Pages에서 Source를 `Deploy from a branch`, 브랜치를 `main` / `(root)`로 지정합니다.
3. 잠시 후 `https://<계정>.github.io/<저장소>/`에서 사용합니다.

API 키는 저장소에 절대 커밋하지 마세요. 페이지는 공개되더라도 키는 각 사용자의 브라우저에만 저장됩니다.

## 본문 장 형식

본문 장마다 번호 옆 드롭다운에서 형식을 고릅니다.

| 형식 | 구성 | 권장 글자 수 |
|---|---|---|
| 기본형 | 위쪽 이미지 + 아래 텍스트 3줄 | 100자 |
| 텍스트 강조형 | 배경 이미지 전체에 가우시안 블러 15px + 검은색 80% 덮개 + 흰 글씨 | 200자 |
| 일정 공지 | 왼쪽 색 띠(항목) + 오른쪽 일정 표 + 아래 * 캡션. AI 이미지 없음 | 항목 10개까지 |

- 텍스트 강조형의 블러 강도와 덮개 색은 `js/config.js`의 `EMPHASIS_STYLE`에서 바꿉니다.
- "본문 장에도 이미지 넣기"를 끄면 텍스트 강조형은 어두운 단색 배경으로 그려집니다.
- 일정 공지: 항목/일정 칸을 나눠 입력합니다. 일정 칸에서 줄을 바꾸면 둘째 줄부터 회색 보조 문구, `**굵게**`로 일부만 굵게 할 수 있습니다. 캡션은 한 줄에 하나씩 쓰면 앞에 `*`가 붙고, 띠 색과 캡션 색을 고를 수 있습니다(기본값은 `SCHEDULE_DEFAULTS`).
- 새 형식은 `SLIDE_LAYOUTS`에 항목을 추가하고 `js/render.js`에 그리기 함수를 붙여 만듭니다.

## 배포 (캐시 버전 갱신)

GitHub Pages는 파일을 10분간 캐시합니다. 배포 직후 새 파일과 옛 파일이 섞이지 않도록,
**커밋 전에 항상** 아래 명령으로 JS/CSS 주소에 버전을 새로 붙이세요.

```powershell
python tools/bump_version.py
```

## 추후 확장 (미구현)

- 이벤트(event) 본문 형식 → 위 "본문 장 형식" 방식으로 추가
- 생성 이미지 보관(IndexedDB), 팀 공용 키용 Cloudflare Worker 프록시

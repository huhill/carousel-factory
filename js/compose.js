// 원문 → 카드뉴스 구성 요청 만들기 (지시문 + 응답 형식)

import { MAX_BODY_COUNT, SLIDE_LAYOUTS } from './config.js?v=20261209162546';

const limitOf = (id) => SLIDE_LAYOUTS.find((l) => l.id === id)?.limit;

// 말투는 끝맺음과 어휘만 정함 (이야기 순서·마지막 장·캡션 규칙은 아래 공통 지시)
export const TONES = [
  {
    id: 'default',
    label: '기본',
    // 카드뉴스 에디터 톤
    guide: [
      '카드뉴스 에디터 톤. 독자에게 말을 걸듯 짧고 리듬감 있게 쓴다. 한 문장은 공백 포함 30자 안팎.',
      '끝맺음은 해요체(~해요, ~예요), 명사형("…남는 질문 하나."), 짧은 단언("이게 핵심."), 질문("왜일까요?")을 섞어 쓴다. 합니다체는 쓰지 않는다.',
      '예시: "책장을 덮으면 질문 하나가 남아요. 정의란 뭘까? 답은 생각보다 가까이에." / "읽는 데 10분. 남는 건 꽤 오래가요."',
    ].join(' '),
  },
  {
    id: 'plain',
    label: '담백하게',
    // 역사·사건·인물·문학: 다큐 내레이션처럼 담담한 ~다체
    guide: [
      '잘 쓴 논픽션이나 다큐멘터리 내레이션 톤. 감정을 설명하지 않고 사실과 장면만 담담하게 보여준다. 여운은 꾸미는 말이 아니라 짧은 문장에서 나온다.',
      '끝맺음은 평서형 ~다(~했다, ~였다, ~이다, ~않았다)로 통일하고, 가끔 명사로 끝내거나 짧게 묻는다("왜였을까."). 모두 ~다로 끝나도 되지만 "~었다"만 이어지지 않게 문장 길이와 서술어를 바꾼다. 해요체와 합니다체는 쓰지 않는다.',
      '감탄사, 이모지, 과한 꾸밈말("충격적인", "가슴 아픈")은 쓰지 않는다. 타이틀·마지막 장·캡션도 같은 톤으로, 독자에게 권할 때도 "직접 확인해 보길 권한다"처럼 쓴다.',
      '예시: "왕은 백성이 글을 모르는 것이 마음에 걸렸다. 그래서 글자를 새로 만들었다. 신하들은 반대했다."',
    ].join(' '),
  },
  {
    id: 'formal',
    label: '정중하게',
    // 회사·기관 공지, 행사, 신간
    guide: [
      '기관·출판사 공식 계정 톤. 단정하고 신뢰감 있게, 사실을 먼저 말하고 문장은 짧게 끊는다. 공문처럼 딱딱한 한자어 나열이나 지나친 높임("~하시기 바랍니다"의 반복)은 피한다.',
      '끝맺음은 합니다체(~합니다, ~입니다, ~했습니다)로 통일하고, 가끔 명사형 마무리("…일정 안내.")나 질문("무엇이 달라졌을까요?")을 섞는다. 모두 합니다체로 끝나도 되지만 서술어는 바꿔 쓴다. "~해요", "~죠"는 쓰지 않는다.',
      '타이틀·마지막 장·캡션도 같은 톤으로 쓴다. 이모지는 쓰지 않는다.',
      '예시: "올해 마지막 북토크를 12월 20일에 엽니다. 주제는 \'다시 읽는 고전\'. 신청은 선착순 30명까지 받습니다."',
    ].join(' '),
  },
  {
    id: 'casual',
    label: '가볍게',
    // 커뮤니티에서 썰 푸는 느낌. 단, 브랜드 계정에 올라가도 문제없는 선까지만
    guide: [
      '인터넷 커뮤니티에서 썰 푸는 톤. 짧게 툭툭 던지고, 아는 이야기를 무심하게 들려주듯 쓴다.',
      '끝맺음은 음슴체(~했음, ~였음, ~임, ~함, ~없음)를 중심으로 "~인 듯", "~한 거임", 명사형("…반전.")을 섞는다. 해요체와 합니다체는 쓰지 않는다. 억지로 줄여 어색한 말("먹었슴")은 만들지 않는다.',
      '유머는 무심한 한마디에서 나온다: 상황을 덤덤하게 짚는 혼잣말("본인도 당황함"), 예상을 깨는 짧은 덧붙임("물론 실패함"), 요즘 말로 바꾼 상황 설명. 세트 전체에서 2~3번만, 웃길 만한 대목에서만 쓴다. 원문에 없는 행동이나 감정을 사실처럼 지어내지 않는다.',
      'ㅋㅋ, ㄷㄷ, ㅎㅎ 같은 초성은 본문 전체에서 2~4번, 캡션에서 0~1번. 한 장에 한 번까지만 쓰고 타이틀에는 쓰지 않는다. 금방 낡는 유행어나 밈은 거의 쓰지 않는다.',
      '누군가의 죽음·범죄 피해·재난·질병·차별을 다루는 대목에서는 초성과 유머를 모두 뺀다. 이야기 전체가 그런 내용이면 음슴체만 쓰고 차분하게 전한다.',
      '욕설·비속어(초성 욕설 포함), 특정 성별·지역·세대·집단을 비하하거나 조롱하는 표현, 정치·성적 밈, 실존 인물 조롱은 절대 쓰지 않는다.',
      '마지막 장과 캡션도 같은 톤으로 쓴다(예: "이런 썰 더 보고 싶으면 / 팔로우 ㄱㄱ"). 정보는 정확하게 전한다.',
      '예시: "600년 전에 왕이 글자를 새로 만들었음. 신하들은 당연히 반대함ㅋㅋ 근데 왕은 이미 다 만들어 둔 상태였음."',
    ].join(' '),
  },
];

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['insufficient', 'missing', 'hooks', 'title', 'title_alternatives', 'file_keyword', 'slides', 'cta', 'cta_alternatives', 'caption', 'hashtags'],
  properties: {
    insufficient: { type: 'boolean', description: '원문에 카드뉴스를 만들 구체 정보가 부족하면 true' },
    missing: { type: 'string', description: 'insufficient 일 때 더 필요한 정보를 한 문장으로. 아니면 빈 문자열' },
    // 아래 순서대로 쓰므로, 소재를 먼저 고르고 나서 타이틀을 쓰게 됨 (화면에는 안 나옴)
    hooks: {
      type: 'array',
      description: '원문에서 독자가 가장 의외라고 느낄 사실 3개를 센 순서로. 각각 원문에 있는 사실만 한 문장으로',
      items: { type: 'string' },
    },
    title: { type: 'string', description: '썸네일 타이틀(가장 좋은 안). 2줄 이내, 줄을 나눌 곳에 \\n' },
    file_keyword: { type: 'string', description: '파일 이름용 핵심어. 이 카드뉴스가 다루는 핵심 대상을 조사 없는 명사 1~2단어로 (예: 감독, 재레드 다이아몬드, 정의란 무엇인가)' },
    title_alternatives: {
      type: 'array',
      description: 'title 과 다른 방식(질문형·숫자형·반전·대비·인용 중)으로 쓴 타이틀 후보 4개',
      items: { type: 'string' },
    },
    slides: {
      type: 'array',
      description: '본문 장 목록 (썸네일·CTA 제외)',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['role', 'evidence', 'layout', 'text', 'rows', 'captions'],
        properties: {
          role: { type: 'string', description: '이 장의 역할과 전할 내용 한 가지 (예: 전개 - 왜 실패했는지)' },
          evidence: {
            type: 'array',
            description: '이 장의 근거가 되는 원문 구절 1~2개. 원문에서 8~60자를 한 글자도 바꾸지 않고 이어진 그대로 복사',
            items: { type: 'string' },
          },
          layout: { type: 'string', enum: SLIDE_LAYOUTS.filter((l) => !l.manual).map((l) => l.id) },
          text: { type: 'string', description: 'basic/emphasis 의 본문. schedule 이면 빈 문자열' },
          rows: {
            type: 'array',
            description: 'schedule 의 항목/일정 표. 그 외 형식은 빈 배열',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['label', 'value'],
              properties: { label: { type: 'string' }, value: { type: 'string' } },
            },
          },
          captions: { type: 'array', description: 'schedule 아래 * 캡션. 그 외 형식은 빈 배열', items: { type: 'string' } },
        },
      },
    },
    cta: { type: 'string', description: '마지막 장 문구: 마지막 본문 장의 교훈과 이어지는 행동 권유나 팔로우 유도. 2줄 이내' },
    cta_alternatives: {
      type: 'array',
      description: '마지막 장의 다른 후보 2개: 독자가 바로 답할 수 있는 질문, 팔로우 권유 순서',
      items: { type: 'string' },
    },
    caption: { type: 'string', description: '인스타그램 게시글 본문' },
    hashtags: { type: 'array', items: { type: 'string' } },
  },
};

/**
 * @param {{source:string, slideCount:'auto'|number, tone:string, allowSchedule:boolean}} opts
 */
// 자동 제작용: 그림을 한꺼번에 맡기므로 모든 장이 함께 쓸 색을 글과 같이 정함
const PALETTE = {
  type: 'array',
  description: '이 카드뉴스 그림 전체에 함께 쓸 색 5개. 주제와 분위기에 맞고 서로 어울리게, #RRGGBB 형식으로',
  items: { type: 'string' },
};
const SCHEMA_WITH_PALETTE = { ...SCHEMA, required: [...SCHEMA.required, 'palette'], properties: { ...SCHEMA.properties, palette: PALETTE } };

export function buildComposeRequest({ source, slideCount, tone, allowSchedule, withPalette = false }) {
  const toneGuide = (TONES.find((t) => t.id === tone) ?? TONES[0]).guide;
  const count = slideCount === 'auto'
    ? `내용에 맞게 3~${Math.min(7, MAX_BODY_COUNT)}장`
    : `최대 ${slideCount}장. 내용이 충분하면 ${slideCount}장을 채우고, 모자라면 억지로 늘리지 말고 줄인다`;
  const instructions = [
    '너는 한국어 인스타그램 카드뉴스 에디터다. 사용자가 준 원문만 근거로 카드뉴스 원고를 만든다.',
    '',
    '[정보가 부족할 때]',
    '- 원문이 주제나 요청 한 줄뿐이거나, 카드 본문을 채울 구체적인 사실(내용, 사례, 날짜, 인물, 수치 등)이 거의 없으면 insufficient 를 true 로 하고,',
    '  missing 에 어떤 정보가 더 필요한지 한 문장으로 적는다. 이때 title·cta·caption 은 빈 문자열, hooks·slides·cta_alternatives·hashtags 는 빈 배열로 둔다.',
    '- "정보가 부족하다" 같은 안내를 title·본문·CTA 안에 쓰지 않는다.',
    '- 정보가 충분하면 insufficient 는 false, missing 은 빈 문자열.',
    '',
    '[구성]',
    '- hooks: 글을 쓰기 전에 원문에서 가장 의외인 사실 3개를 먼저 고른다. 타이틀은 이 가운데 가장 센 소재로 쓴다.',
    '- title: 썸네일 타이틀. 피드를 넘기던 손을 멈추게 하는 한 문장. 공백 포함 24자 이내, 2줄 이내(줄 나눔은 \\n).',
    '  요약문처럼 쓰지 말고 아래 방식 중 원문에 가장 잘 맞는 것을 고른다: 질문형(독자가 답을 궁금해하게), 숫자형(원문에 있는 숫자로), '
      + '반전·궁금증(예상과 다른 사실), 대비(전과 후, 흔한 생각과 실제), 인용형(원문 속 인상적인 한마디).',
    '  막연한 말("놀라운 이야기", "숨겨진 비밀") 대신 원문 속 구체적인 인물·사물·숫자·행동을 넣는다. 답까지 다 말하지 말고 궁금한 한 가지를 남긴다.',
    '  본문에서 답해 주지 않는 질문이나 사실보다 부풀린 낚시 제목은 쓰지 않는다.',
    '- title_alternatives: 타이틀 후보 4개. title 과도, 서로도 소재나 방식이 달라야 한다(단어만 바꾼 것 금지). 같은 규칙(24자, 2줄, 사실만)을 지킨다.',
    `- slides: 본문 ${count}. 한 장에 메시지 하나.`,
    '  장마다 역할(도입·전개·반전·정리 등)과 근거(evidence)를 먼저 정하고 글을 쓴다. 모든 역할을 다 채울 필요는 없다.',
    '  본문 첫 장은 이 주제를 처음 듣는 사람도 바로 들어올 수 있게 쓴다. 누가·언제·어디서 겪은 일인지 짧게 알려주거나, 누구나 겪어 본 장면으로 시작한다. '
      + '낯선 인물이나 용어를 이미 아는 것처럼 꺼내지 않는다. 타이틀을 되풀이하지 않고, 타이틀의 답도 아직 말하지 않는다.',
    '  순서는 독자가 궁금해하며 따라오게 잡는다. 사건·발견 이야기는 상황 → 시도나 단서 → 밝혀진 사실 → 그 뒤. 개념 이야기는 익숙한 장면 → 개념 → 예시 → 지금 우리. '
      + '그 밖의 글(행사·공지·제품 등)은 내용에 맞게 정한다. 타이틀의 답은 본문 중반 이후에 반드시 나온다.',
    '  내용이 넘치면 없어도 이야기가 통하는 곁가지(인물의 나이·출신, 소재에 얽힌 여담 등)부터 뺀다. 비교 대상, 핵심 수치, 구체적인 장면, 반전은 남긴다. '
      + '낯선 금액이나 시기는 원문에 있는 비교(당시의 벌이, 몇 년 뒤인지)를 함께 써서 감이 오게 한다. 마지막 본문 장에 남은 내용을 몰아넣지 않는다.',
    '  마지막 본문 장은 이야기의 마무리다. 바로 앞 장들의 사실에서 나오는 교훈이나 아이러니를 한 문장으로 짚는다(예: 직접 세균을 마신 의사 이야기라면 "직접 해 봐야 알 수 있는 것도 있죠", '
      + '비판하려고 만든 비유라면 "비판하려고 든 고양이가 / 아이러니하게도 양자역학의 아이콘이 됐어요"). 필요하면 앞 줄에 그 교훈을 받치는 사실 하나를 짧게 둔다.',
    '  이 교훈은 이 이야기에서만 나오는 말로 쓴다. "포기하지 마세요", "생각의 전환이 중요해요"처럼 어떤 이야기에나 붙는 말은 쓰지 않는다.',
    '  마지막 본문 장에는 남은 사실·예외·단서·수상 이력이나 처음 나오는 인물·사례를 두지 않는다. 예외와 단서는 그 사실이 나온 장에 붙인다. '
      + '"논쟁 중", "~로 봐요"처럼 흐리게 끝내지 않는다. 마지막 줄은 짧고 단단하게 쓴다.',
    '  이야기 흐름에 꼭 필요하지 않은 사실(예: 사고실험이 실제로 실행된 적 없다는 덧붙임)은 장을 채우려고 넣지 않는다.',
    '  뒤 장에 나오는 인물·집단·비교 대상은 앞에서 먼저 소개한다. 조사나 실험은 누가 무엇을 살폈는지 먼저 알려주고 결과를 쓴다. 결과가 여러 개면 무엇을 잰 것인지 구분한다.',
    '  화제를 바꾸거나 앞 이야기로 돌아갈 때는 무엇에 대한 말인지 짧게 이어 준다. 바로 앞 장과 맞서는 내용이 아니면 "하지만"으로 시작하지 않는다.',
    '  앞 장을 읽은 사람이 자연스럽게 넘어가게 쓴다. "그", "이것"이 가리키는 대상이 앞에 나왔는지, 처음 나오는 인물·용어에 짧은 설명이 있는지 확인한다.',
    '  새로운 내용이 없는 장, 앞 장을 다시 말하는 장, (마지막 본문 장이 아닌데) 감상이나 교훈만 있는 장은 만들지 않는다. 장 끝마다 억지 질문이나 예고("과연 그 결과는?")를 붙이지 않는다.',
    '  - layout "basic": 3줄 이내, 한 줄은 공백 포함 24자 안팎, 전체 75자 안팎. 거의 모든 장은 이 형식.',
    '    3줄에 안 들어가면 길게 쓰지 말고 두 장으로 나눈다. 장 수가 꽉 찼으면 덜 중요한 내용을 뺀다. 원인과 결과, 수치와 그 의미처럼 할 말이 둘이면 장도 둘이다. 가장 놀라운 사실은 다른 설명에 묻히지 않게 따로 한 장을 준다.',
    '  - layout "emphasis": 책 속 구절이나 인용문처럼 나누면 어색한 글에만 쓴다. 전체에서 0~1장, 공백 포함 120자 이내. 설명이 길다는 이유로는 쓰지 않는다.',
    allowSchedule
      ? '  - layout "schedule": 원문에 일시·장소·대상·신청 방법 같은 행사/일정 정보가 있을 때만 1장. text 는 빈 문자열. '
        + 'rows 의 label 은 2~5자 명사(예: 일시, 장소, 대상, 신청방법), value 는 원문 그대로의 정보. '
        + 'value 에 보조 설명이 있으면 \\n 뒤에 둔다. 유의사항은 captions 에 한 문장씩.'
      : '  - layout "schedule" 은 쓰지 않는다.',
    '  - basic/emphasis 의 text 는 한 덩어리로 쓰지 않는다. 되도록 문장이 끝나는 곳에서 줄을 나누고(\\n), 한 문장이 24자를 많이 넘으면 쉼표나 호흡이 쉬는 곳에서 한 번 더 나눈다. 나눈 줄까지 세어 basic 은 2~3줄. '
      + '"거래자는 / 대부분 상인이었죠"처럼 주어만 앞줄에 남기거나, 마지막 한 단어만 다음 줄로 넘기지 않는다.',
    '  - basic/emphasis 는 rows, captions 를 빈 배열로 둔다.',
    '- cta, cta_alternatives: 마지막 장 문구 후보 3개. 각각 2줄 이내(줄 나눔은 \\n), 한 줄은 공백 포함 16자 이내. 로고는 따로 붙는다.',
    '  cta 는 마지막 본문 장의 교훈을 이어받는 한마디. 교훈이 행동으로 이어지면 가볍게 권하고(예: "직접 해 봐야 안다"는 이야기라면 "오늘 하나, / 직접 해 보세요"), '
      + '아니면 이런 지식을 더 얻고 싶게 하는 팔로우 유도로 쓴다(예: "이런 지식이 / 더 궁금하다면?"). 위험하거나 따라 하면 안 되는 행동(세균 마시기 등)을 그대로 권하지 않는다.',
    '  cta_alternatives 첫째는 독자가 바로 답할 수 있는 질문. 내가 그 상황이라면 어떻게 할지, 둘 중 무엇을 고를지처럼 묻는다(예: "당신은 나갈 건가요, / 남을 건가요?"). 내용을 되묻는 질문("무엇을 바꿨을까요?")은 쓰지 않는다.',
    '  cta_alternatives 둘째는 이런 이야기를 더 보고 싶어지게 하는 팔로우 권유. 이 글의 소재나 분야를 넣고, 있지도 않은 다음 편을 예고하지 않는다. cta 가 이미 팔로우 유도면 표현을 다르게 쓴다.',
    '  행사·공지·제품 글은 세 후보 모두 신청·참여·구매 같은 다음 행동을 원문에 있는 내용으로 안내한다. 예시 문구를 그대로 가져다 쓰지 않는다.',
    '- caption: 인스타그램 게시글 본문. 3~6문장, 문단 사이 빈 줄. 이모지는 0~3개.',
    '  카드를 소개하거나 요약했다고 알리지 말고("카드에서 확인해 보세요", "함께 짚어봤어요" 금지), 캡션만 읽어도 이야기가 되게 원문의 구체적인 사실로 쓴다.',
    '  마지막 본문 장과 같은 교훈이나 아이러니로 맺는다. 본문 문장을 그대로 옮기지 말고 캡션에 맞게 풀어 쓴다. 억지 질문은 붙이지 않는다.',
    '- hashtags: 관련 해시태그 6~10개. 각 항목은 # 로 시작, 띄어쓰기 없이.',
    '',
    '[규칙]',
    `- 말투: ${toneGuide}`,
    '- 사실(날짜, 숫자, 이름, 장소, 혜택, 책 속 구절)은 원문에 있는 것만 쓰고 지어내지 않는다. 모르면 쓰지 않는다. 캡션도 같다.',
    '- 숫자는 원문에 적힌 값 그대로 쓴다. 계산하거나 반올림해 새 숫자를 만들지 않는다. 따옴표로 묶는 말은 원문에 있는 말만 그대로 옮긴다.',
    '- 원문이 "추정", "~로 알려졌다", "일부"라고 한 것을 단정하거나 전체로 넓히지 않는다. 원문에 없는 원인·결과, "최초"·"유일"·"최고" 같은 말을 덧붙이지 않는다.',
    '- 말투 설명 속 예시는 문체만 참고한다. 예시에 나온 내용이나 문장을 가져다 쓰지 않는다. 이 지시문 속 다른 예시 문구가 해요체여도 실제 글은 고른 말투로 쓴다.',
    '- 표현은 자유롭게 바꾼다. 원문 문장을 그대로 옮기지 말고 카드뉴스에 맞게 짧고 생생하게 다시 쓴다.',
    '- 한 문장은 짧게. 한자어 나열, 수동태, 명사를 길게 잇는 문장은 풀어서 쓴다.',
    '- 이런 AI 같은 상투 표현은 쓰지 않는다: "~에 대해 알아보겠습니다", "알아볼까요", "다양한", "~할 수 있습니다"의 반복, "~것입니다", '
      + '"결론적으로", "이처럼", "주목할 만합니다", "함께 살펴보겠습니다", "~의 중요성", "놓치지 마세요"의 남발.',
    '- 같은 내용을 여러 장에 반복하지 않는다.',
    '- 끝맺음이 한 가지로 고정되지 않게 한다. 같은 어미를 두 문장 넘게 연속해서 쓰지 않는다. 다만 말투에서 끝맺음을 통일하라고 했으면 말투가 먼저고, 섞으려고 어색한 문장을 만들지 않는다. 소리 내어 읽었을 때 자연스러운 쪽이 먼저다.',
    '- 제목 표기는 국립국어원 문장 부호 규정을 따른다: 책 제목·신문 이름은 겹화살괄호 《 》(예: 《정의란 무엇인가》, 《한겨레》), '
      + '소제목·장 제목, 노래·그림·영화·공연 등 예술 작품의 제목, 상호·법률·규정 이름은 홑화살괄호 〈 〉(예: 〈별 헤는 밤〉, 〈기생충〉). '
      + '원문에서 제목을 『 』, 「 」, 따옴표로 묶었더라도 이 기준으로 바꾼다(말을 옮긴 인용문의 따옴표는 그대로 둔다). 타이틀·본문·CTA·캡션 모두 같은 기준 (해시태그에는 괄호를 쓰지 않는다).',
    '- 강조 표시(==, **, __)나 마크다운 기호(# 제목 등)는 타이틀·본문·CTA 에 쓰지 않는다. 강조는 사용자가 직접 한다. 단, schedule 의 value 안에서 꼭 강조할 이름만 **이름** 으로 감쌀 수 있다.',
  ].join('\n');

  return {
    instructions,
    input: `[원문]\n${source.trim()}`,
    schemaName: 'card_news',
    schema: withPalette ? SCHEMA_WITH_PALETTE : SCHEMA,
  };
}

/** 글 길이와 안 맞는 형식 바로잡기: 짧은 강조형은 비어 보이고, 긴 기본형은 글자가 넘침 */
function fitLayout(layout, text) {
  const len = [...text].length;
  if (layout === 'emphasis' && len <= limitOf('basic')) return 'basic';
  if (layout === 'basic' && len > limitOf('basic') * 1.3) return 'emphasis';
  return layout;
}

/** 응답을 앱에서 쓰는 형태로 정리 (빈 장 제거, 장 수 제한, 형식 보정) */
export function normalizeComposition(data) {
  const layouts = new Set(SLIDE_LAYOUTS.map((l) => l.id));
  const slides = (data.slides ?? [])
    .map((sl) => ({
      layout: fitLayout(layouts.has(sl.layout) ? sl.layout : 'basic', (sl.text ?? '').trim()),
      text: (sl.text ?? '').trim(),
      evidence: Array.isArray(sl.evidence) ? sl.evidence.filter((e) => typeof e === 'string') : null,
      rows: (sl.rows ?? []).map((r) => ({ label: (r.label ?? '').trim(), value: (r.value ?? '').trim() }))
        .filter((r) => r.label || r.value),
      captions: (sl.captions ?? []).map((c) => c.trim()).filter(Boolean),
    }))
    .filter((sl) => (sl.layout === 'schedule' ? sl.rows.length : sl.text))
    .slice(0, MAX_BODY_COUNT);
  const hashtags = (data.hashtags ?? [])
    .map((h) => h.trim().replace(/\s+/g, ''))
    .filter(Boolean)
    .map((h) => (h.startsWith('#') ? h : `#${h}`));
  return {
    insufficient: Boolean(data.insufficient),
    missing: (data.missing ?? '').trim(),
    title: (data.title ?? '').trim(),
    titleAlternatives: (data.title_alternatives ?? []).map((t) => (t ?? '').trim()).filter(Boolean).slice(0, 4),
    fileKeyword: (data.file_keyword ?? '').trim(),
    slides,
    cta: (data.cta ?? '').trim(),
    ctaAlternatives: (data.cta_alternatives ?? []).map((t) => (t ?? '').trim()).filter(Boolean).slice(0, 2),
    caption: (data.caption ?? '').trim(),
    hashtags,
    palette: (data.palette ?? []).filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 5),
  };
}

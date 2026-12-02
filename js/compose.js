// 원문 → 카드뉴스 구성 요청 만들기 (지시문 + 응답 형식)

import { MAX_BODY_COUNT, SLIDE_LAYOUTS } from './config.js?v=20261203085628';

const limitOf = (id) => SLIDE_LAYOUTS.find((l) => l.id === id)?.limit;

export const TONES = [
  { id: 'default', label: '기본', guide: '담백하고 신뢰감 있는 정보 전달 톤' },
  { id: 'friendly', label: '친근하게', guide: '친근하고 부드러운 대화체(~해요)' },
  { id: 'formal', label: '정중하게', guide: '정중하고 격식 있는 안내 톤(~합니다)' },
  {
    id: 'casual',
    label: '가볍게',
    // 인터넷 커뮤니티 글처럼 가볍고 재치 있게. 단, 브랜드 계정에 올라가도 문제없는 선까지만
    guide: [
      '인터넷 커뮤니티 글처럼 가볍고 재치 있는 톤.',
      '음슴체·명사형 종결(~했음, ~임, ~한 거였음, ~인 듯)을 쓰고 문장은 짧고 리듬감 있게.',
      'ㄷㄷ, ㄹㅇ, ㅋㅋ 같은 가벼운 리액션과 널리 알려진 밈·유행어는 장마다 0~2번만 자연스럽게 섞는다.',
      '"미쳤음", "이건 반칙임" 같은 과장 리액션은 괜찮다.',
      '욕설·비속어(초성 욕설 포함), 특정 성별·지역·세대·집단을 비하하거나 조롱하는 표현, 정치·성적 밈, 실존 인물 조롱은 절대 쓰지 않는다.',
      '가볍게 쓰더라도 정보는 정확하게 전달한다. 캡션과 해시태그도 같은 톤으로 쓴다',
    ].join(' '),
  },
];

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['insufficient', 'missing', 'title', 'slides', 'cta', 'caption', 'hashtags'],
  properties: {
    insufficient: { type: 'boolean', description: '원문에 카드뉴스를 만들 구체 정보가 부족하면 true' },
    missing: { type: 'string', description: 'insufficient 일 때 더 필요한 정보를 한 문장으로. 아니면 빈 문자열' },
    title: { type: 'string', description: '썸네일 타이틀. 2줄 이내, 줄을 나눌 곳에 \\n' },
    slides: {
      type: 'array',
      description: '본문 장 목록 (썸네일·CTA 제외)',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['layout', 'text', 'rows', 'captions'],
        properties: {
          layout: { type: 'string', enum: SLIDE_LAYOUTS.map((l) => l.id) },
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
    cta: { type: 'string', description: '마지막 장 행동 유도 문구. 2줄 이내' },
    caption: { type: 'string', description: '인스타그램 게시글 본문' },
    hashtags: { type: 'array', items: { type: 'string' } },
  },
};

/**
 * @param {{source:string, slideCount:'auto'|number, tone:string, allowSchedule:boolean}} opts
 */
export function buildComposeRequest({ source, slideCount, tone, allowSchedule }) {
  const toneGuide = (TONES.find((t) => t.id === tone) ?? TONES[0]).guide;
  const count = slideCount === 'auto'
    ? `내용에 맞게 3~${Math.min(7, MAX_BODY_COUNT)}장`
    : `정확히 ${slideCount}장`;
  const instructions = [
    '너는 한국어 인스타그램 카드뉴스 에디터다. 사용자가 준 원문만 근거로 카드뉴스 원고를 만든다.',
    '',
    '[정보가 부족할 때]',
    '- 원문이 주제나 요청 한 줄뿐이거나, 카드 본문을 채울 구체적인 사실(내용, 사례, 날짜, 인물, 수치 등)이 거의 없으면 insufficient 를 true 로 하고,',
    '  missing 에 어떤 정보가 더 필요한지 한 문장으로 적는다. 이때 title·cta·caption 은 빈 문자열, slides·hashtags 는 빈 배열로 둔다.',
    '- "정보가 부족하다" 같은 안내를 title·본문·CTA 안에 쓰지 않는다.',
    '- 정보가 충분하면 insufficient 는 false, missing 은 빈 문자열.',
    '',
    '[구성]',
    '- title: 썸네일 타이틀. 스크롤을 멈추게 하는 핵심 한 문장. 공백 포함 24자 이내, 2줄 이내(줄 나눔은 \\n).',
    `- slides: 본문 ${count}. 한 장에 메시지 하나. 원문의 흐름(도입→핵심→정리) 순서로.`,
    `  - layout "basic": 공백 포함 ${limitOf('basic')}자 내외, 3줄 분량. 대부분의 장은 이 형식.`,
    `  - layout "emphasis": 설명이 꼭 길어야 하는 장에만. 공백 포함 ${limitOf('emphasis')}자 내외. 전체에서 0~2장.`,
    allowSchedule
      ? '  - layout "schedule": 원문에 일시·장소·대상·신청 방법 같은 행사/일정 정보가 있을 때만 1장. text 는 빈 문자열. '
        + 'rows 의 label 은 2~5자 명사(예: 일시, 장소, 대상, 신청방법), value 는 원문 그대로의 정보. '
        + 'value 에 보조 설명이 있으면 \\n 뒤에 둔다. 유의사항은 captions 에 한 문장씩.'
      : '  - layout "schedule" 은 쓰지 않는다.',
    '  - basic/emphasis 는 rows, captions 를 빈 배열로 둔다.',
    '- cta: 마지막 장 행동 유도 문구. 2줄 이내(줄 나눔은 \\n), 공백 포함 30자 이내. 로고는 따로 붙는다.',
    '- caption: 인스타그램 게시글 본문. 3~6문장, 문단 사이 빈 줄. 이모지는 0~3개.',
    '- hashtags: 관련 해시태그 6~10개. 각 항목은 # 로 시작, 띄어쓰기 없이.',
    '',
    '[규칙]',
    `- 말투: ${toneGuide}.`,
    '- 원문에 없는 사실, 날짜, 숫자, 이름, 혜택을 지어내지 않는다. 모르면 쓰지 않는다.',
    '- 같은 내용을 여러 장에 반복하지 않는다.',
    '- 제목 표기는 국립국어원 문장 부호 규정을 따른다: 책 제목·신문 이름은 겹화살괄호 《 》(예: 《정의란 무엇인가》, 《한겨레》), '
      + '소제목·장 제목, 노래·그림·영화·공연 등 예술 작품의 제목, 상호·법률·규정 이름은 홑화살괄호 〈 〉(예: 〈별 헤는 밤〉, 〈기생충〉). '
      + '원문에서 제목을 『 』, 「 」, 따옴표로 묶었더라도 이 기준으로 바꾼다(말을 옮긴 인용문의 따옴표는 그대로 둔다). 타이틀·본문·CTA·캡션 모두 같은 기준 (해시태그에는 괄호를 쓰지 않는다).',
    '- 강조 표시(==, **, __)나 마크다운 기호(# 제목 등)는 타이틀·본문·CTA 에 쓰지 않는다. 강조는 사용자가 직접 한다. 단, schedule 의 value 안에서 꼭 강조할 이름만 **이름** 으로 감쌀 수 있다.',
  ].join('\n');

  return {
    instructions,
    input: `[원문]\n${source.trim()}`,
    schemaName: 'card_news',
    schema: SCHEMA,
  };
}

/** 응답을 앱에서 쓰는 형태로 정리 (빈 장 제거, 장 수 제한, 형식 보정) */
export function normalizeComposition(data) {
  const layouts = new Set(SLIDE_LAYOUTS.map((l) => l.id));
  const slides = (data.slides ?? [])
    .map((sl) => ({
      layout: layouts.has(sl.layout) ? sl.layout : 'basic',
      text: (sl.text ?? '').trim(),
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
    slides,
    cta: (data.cta ?? '').trim(),
    caption: (data.caption ?? '').trim(),
    hashtags,
  };
}

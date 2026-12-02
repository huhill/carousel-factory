// 본문 내용을 바탕으로 이미지 프롬프트를 자동으로 조립합니다.
// 사용자는 프롬프트를 쓰지 않고, 모델이 타이틀·본문을 읽고 어울리는 장면을 스스로 정합니다.

/** 슬라이드 종류와 출력 비율에 맞는 생성 비율 */
export function imageShapeFor(kind, width, height, layout = 'basic') {
  // 기본형 본문 장은 상단 가로 영역에만 이미지가 들어감
  if (kind === 'body' && layout !== 'emphasis') return 'landscape';
  // 상단 띠·반쪽 색면 썸네일은 사진이 가로로 넓은 영역에만 들어감
  if (kind === 'cover' && (layout === 'band' || layout === 'split')) return 'landscape';
  // 썸네일과 텍스트 강조형은 화면 전체를 채움
  return height / width > 1.1 ? 'portrait' : 'square';
}

// 썸네일 형식별 구도 안내 (제목이 어디에 올라가는지)
const COVER_HINTS = {
  classic: 'Keep the lower third of the frame darker and calm so a headline can be overlaid there.',
  center: 'The whole image will be evenly darkened with a large headline in the middle, so keep the center calm and uncluttered.',
  band: 'Wide landscape composition. The headline sits in a separate color band above the image, so the full image stays visible.',
  box: 'A text box will cover the center of the image, so place the main subject toward the edges and keep the center simple.',
  split: 'Wide landscape composition. The headline sits on a separate color panel below the image, so the full image stays visible.',
};

const COMMON_RULES = [
  'Absolutely no text, letters, words, numbers, captions, logos, signage or watermarks anywhere in the image.',
  'Do not depict real, identifiable people or trademarked characters.',
];

/**
 * palette: 톤 기준 이미지에서 뽑은 대표 색 ['#RRGGBB', ...] (무료)
 * withReference: 톤 기준 이미지를 참고 이미지로 함께 보낼 때 true
 * referenceKind: 'ai'(AI로 만든 썸네일 등) | 'photo'(직접 넣은 사진)
 */
export function buildImagePrompt({
  kind, layout, title, text, bodies, style, palette = [], withReference = false, referenceKind = 'ai',
}) {
  const summary = bodies.map((b) => b.trim()).filter(Boolean).join(' / ').slice(0, 500);
  const styleLine = `Visual style for the whole series: ${style}.`;
  const referenceLine = !withReference ? ''
    : referenceKind === 'photo'
      // 실사 사진이 기준이면 사진을 그대로 베끼지 않고 색·빛·분위기만 따르도록 약하게
      ? 'The attached image is a reference photo from the brand. Follow its color palette, lighting and overall mood, '
        + 'but keep the series visual style described below and create a completely new scene. '
        + 'Do not copy its subjects, composition, people or any text.'
      : 'The attached image is from this series. Match its art style, rendering technique, line quality, '
        + 'texture, lighting and color palette as closely as possible, but create a completely new scene for this slide. '
        + 'Do not copy its composition, subjects or any text.';
  const seriesLines = [
    referenceLine,
    palette.length
      ? `Use the same color palette as the series reference image: ${palette.join(', ')}. Keep the overall tone and saturation consistent with it.`
      : '',
  ].filter(Boolean);

  if (kind === 'cover') {
    return [
      'Create the main cover image for a Korean social media card news series.',
      `Series headline (Korean, for understanding only - never write it in the image): "${title}"`,
      summary ? `What the series covers (Korean, for understanding only): "${summary}"` : '',
      'Read the headline and content, decide the single most fitting visual concept yourself, ' +
        'and depict it as one striking, concrete scene or visual metaphor.',
      COVER_HINTS[layout] ?? COVER_HINTS.classic,
      ...seriesLines,
      styleLine,
      ...COMMON_RULES,
    ].filter(Boolean).join('\n');
  }

  if (layout === 'emphasis') {
    // 텍스트 강조형: 강하게 흐리고 어둡게 덮을 배경이라 형태보다 색감과 분위기가 중요
    return [
      'Create a full-frame atmospheric background image for a text-heavy slide of a Korean social media card news series.',
      `Series topic (Korean, for understanding only): "${title}"`,
      `This slide's message (Korean, for understanding only - never write it in the image): "${text}"`,
      'Capture the mood of the message with broad shapes, light and color rather than small details. ' +
        'The image will be heavily blurred and darkened behind white text, so fill the whole frame evenly with no single small focal point.',
      ...seriesLines,
      styleLine,
      ...COMMON_RULES,
    ].join('\n');
  }

  return [
    'Create a supporting image for one slide of a Korean social media card news series.',
    `Series topic (Korean, for understanding only): "${title}"`,
    `This slide's message (Korean, for understanding only - never write it in the image): "${text}"`,
    "Understand the message and visualize its core idea as a concrete scene, object or metaphor " +
      'that fits the series topic. Stay visually consistent with the rest of the series.',
    'Wide landscape composition with the main subject near the center; keep important details away from the edges because the image will be cropped.',
    ...seriesLines,
    styleLine,
    ...COMMON_RULES,
  ].join('\n');
}

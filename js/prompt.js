// 본문 내용을 바탕으로 이미지 프롬프트를 자동으로 조립합니다.
// 사용자는 프롬프트를 쓰지 않고, 모델이 타이틀·본문을 읽고 어울리는 장면을 스스로 정합니다.

/** 슬라이드 종류와 출력 비율에 맞는 생성 비율 */
export function imageShapeFor(kind, width, height, layout = 'basic') {
  // 기본형 본문 장은 상단 가로 영역에만 이미지가 들어감
  if (kind === 'body' && layout !== 'emphasis') return 'landscape';
  // 썸네일과 텍스트 강조형은 화면 전체를 채움
  return height / width > 1.1 ? 'portrait' : 'square';
}

const COMMON_RULES = [
  'Absolutely no text, letters, words, numbers, captions, logos, signage or watermarks anywhere in the image.',
  'Do not depict real, identifiable people or trademarked characters.',
];

export function buildImagePrompt({ kind, layout, title, text, bodies, style }) {
  const summary = bodies.map((b) => b.trim()).filter(Boolean).join(' / ').slice(0, 500);
  const styleLine = `Visual style for the whole series: ${style}.`;

  if (kind === 'cover') {
    return [
      'Create the main cover image for a Korean social media card news series.',
      `Series headline (Korean, for understanding only - never write it in the image): "${title}"`,
      summary ? `What the series covers (Korean, for understanding only): "${summary}"` : '',
      'Read the headline and content, decide the single most fitting visual concept yourself, ' +
        'and depict it as one striking, concrete scene or visual metaphor.',
      'Keep the lower third of the frame darker and calm so a headline can be overlaid there.',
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
    styleLine,
    ...COMMON_RULES,
  ].join('\n');
}

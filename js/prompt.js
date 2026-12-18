// 본문 내용을 바탕으로 이미지 프롬프트를 자동으로 조립합니다.
// 사용자는 프롬프트를 쓰지 않고, 모델이 타이틀·본문을 읽고 어울리는 장면을 스스로 정합니다.

/** 슬라이드 종류와 출력 비율에 맞는 생성 비율 */
export function imageShapeFor(kind, width, height, layout = 'basic') {
  // 기본형 본문 장은 상단 가로 영역에만 이미지가 들어감
  if (kind === 'body' && layout !== 'emphasis' && layout !== 'image') return 'landscape';
  // 상단 띠·반쪽 색면 썸네일은 사진이 가로로 넓은 영역에만 들어감
  if (kind === 'cover' && (layout === 'band' || layout === 'split')) return 'landscape';
  // 콜라주 썸네일은 제목 조각 아래 남는 자리에 사진이 들어감
  if (kind === 'cover' && (layout === 'collage' || layout === 'typofill')) return height / width > 1.1 ? 'square' : 'landscape';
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
  // 타이포그래피: 위쪽 절반에 AI 가 그린 제목 글자가 올라감
  typo: 'Large hand-lettered title art will be pasted over the top 45 percent of the frame. Keep that area a plain, calm, evenly lit background '
    + 'with nothing important in it (a wall, sky or empty space of one quiet tone). Place the main subject in the lower part, very large and expressive, filling the frame from edge to edge '
    + 'and from the bottom up to just below the middle, with no empty band under the title area.',
  // 타이포그래피 '꽉 채움': 오려낸 주인공이 글자 앞에 섬
  typofill: 'The subject will be cut out and placed in front of huge poster lettering. Show one single iconic main subject from the story, complete and not cropped, '
    + 'with a strong, simple, instantly recognizable silhouette, standing upright and filling most of the frame. '
    + 'The entire background must be one perfectly flat, pure chroma green (#00FF00) with no scenery, floor, shadow, gradient or reflection. '
    + 'Use no bright green on the subject. Keep clear green space on all four sides. Do not draw outlines or frames.',
  // 앱이 초록 배경을 지우고 주인공만 오려 씀 (js/cutout.js)
  collage: 'The subject will be cut out with scissors and pasted into a paper collage. Show one bold main subject, or two or three closely related objects '
    + 'overlapping as one compact group, with a strong, simple, instantly recognizable silhouette that fills most of the frame. '
    + 'The entire background must be one perfectly flat, pure chroma green (#00FF00) with no scenery, floor, shadow, gradient or reflection. '
    + 'Use no bright green on the subject. Keep clear green space at the top, left and right edges; only a hand, arm or body may run off the bottom edge. '
    + 'Do not draw paper, outlines or frames.',
  collagePixel: 'The image will be pasted into a paper collage below large headline pieces, so show one large, clear main subject near the center '
    + 'with a simple background. Keep the top edge calm because headline pieces overlap it.',
};

// 시리즈 주제가 같다고 모든 장이 같은 배경(랜드마크·하늘·해·산)으로 가지 않도록
const SETTING_LINE = "Choose a setting that is specific to this slide's message within the story's world rather than a generic backdrop for the series topic. "
  + 'Avoid defaulting to the same landmark, skyline, sun, moon or mountain range that other slides in the series might use.';

// 본문 그림이 이야기를 모른 채 은유로 빠지지 않도록: 전체 흐름을 알려 주고, 구체적인 장면은 그대로 그리게
const LITERAL_LINE = "Stay inside this story's world: the same era, place and kind of people and objects. "
  + "If this slide's message describes a concrete scene, action, person, place or object from the story, depict that moment literally "
  + 'and accurately (who does what, where, with what). Use a symbolic metaphor only when the message is an abstract idea with nothing concrete to show, '
  + 'and even then build it from objects that appear in the story.';

function storyContext(bodies) {
  const story = bodies.map((b) => b.trim()).filter(Boolean).map((b, i) => `${i + 2}. ${b}`).join(' / ').slice(0, 900);
  return story ? `The whole story, slide by slide (Korean, for understanding only - never write it in the image): "${story}"` : '';
}

// 빈 정물만 반복되지 않도록, 약하게: 차분함은 유지하고 이야기가 느껴지는 순간을 담게
const STORY_LINE = 'Prefer a quiet moment with a sense of story over an empty still life: for example a trace of human presence '
  + '(hands, a figure seen from behind, an object just put down) or a gentle change of light. Keep it natural, not dramatic.';

const COMMON_RULES = [
  'Absolutely no text, letters, words, numbers, captions, logos, signage or watermarks anywhere in the image.',
  'Do not depict real, identifiable people or trademarked characters.',
];

/**
 * palette: 톤 기준 이미지에서 뽑은 대표 색 ['#RRGGBB', ...] (무료)
 * withReference: 톤 기준 AI 이미지를 참고 이미지로 함께 보낼 때 true
 * photo: 직접 넣은 사진이 기준일 때 그 특징 메모 { mood, objects, person } (사진 자체는 보내지 않음)
 */
/** 본문(기본형) 장마다 돌아가며 권하는 구도. 장면이 서로 비슷해지지 않도록 */
export const SHOTS = [
  { ko: '사물 클로즈업', en: 'a close-up of one meaningful object' },
  { ko: '넓은 장면', en: 'a wide establishing scene that shows the whole space or landscape' },
  { ko: '위에서 내려다본 구도', en: 'a top-down flat-lay view looking straight down' },
  { ko: '손·뒷모습', en: 'hands in action or a figure seen from behind (no faces)' },
  { ko: '상징·은유', en: 'one symbolic object or arrangement taken from the story itself (not a surreal dreamscape)' },
  { ko: '디테일·질감', en: 'an extreme macro detail of a surface or texture' },
];

/** 8비트 게임 그림체에서 본문 장마다 돌아가며 권하는 장면 */
export const PIXEL_SHOTS = [
  { ko: '달리기·점프', en: 'a character running or jumping across simple block platforms' },
  { ko: '큰 물건 앞', en: 'a small character standing in front of one huge key object, like meeting a boss' },
  { ko: '나르기·밀기', en: 'a character carrying, pushing or pulling the key object' },
  { ko: '아이템 획득', en: 'a character holding the key object up overhead, like picking up a new item' },
  { ko: '오르기', en: 'a character climbing a ladder or stacked blocks toward the key object' },
  { ko: '올려다보기', en: 'a character looking up at the key object floating above' },
];
const PIXEL_LINE = 'Tell the idea through one clear action a game character could perform, readable at a glance. '
  + 'If the topic is tragic or serious, keep the pose calm and respectful instead of playful.';

/** 사진 특징 메모 → 가벼운 참고 문장. 인물은 닮은 느낌만, 정면 얼굴은 금지 */
function photoLine(note, layout) {
  const lines = ['Loose inspiration taken from a photo. Use it lightly: keep the series visual style and create a completely new scene.'];
  if (note.mood) lines.push(`Mood and light: ${note.mood}.`);
  if (layout === 'emphasis') return lines.join(' '); // 흐리게 깔리는 배경이라 분위기만
  if (note.objects) lines.push(`Objects that may appear where they fit the message: ${note.objects}.`);
  if (note.person) {
    lines.push(`If this slide's message calls for a person, hint at a similar figure: ${note.person}. `
      + 'Show that figure only from behind, in side silhouette, at a distance, or through hands and clothing. '
      + 'Never show a front-facing or recognizable face. If the message does not need a person, leave the figure out.');
  }
  return lines.join(' ');
}

/**
 * strength: 'strong'(최대한 똑같이) | 'medium'(그림체·색감만, 장면은 다르게) | 'weak'(첨부 없이 색감만)
 * shot: SHOTS 중 이 장에 권하는 구도 (기본형 본문 · strong 이 아닐 때만)
 */
export function buildImagePrompt({
  kind, layout, title, text, bodies, style, palette = [], withReference = false, photo = null,
  strength = 'medium', shot = null, textPos = 'bottom', pixel = false, mono = false,
}) {
  const summary = bodies.map((b) => b.trim()).filter(Boolean).join(' / ').slice(0, 500);
  const styleLine = `Visual style for the whole series: ${style}.`;
  const strong = strength === 'strong';
  let referenceLine = '';
  if (photo) {
    referenceLine = photoLine(photo, layout);
  } else if (withReference && strong) {
    referenceLine = 'The attached image is from this series. Match its art style, rendering technique, line quality, '
      + 'texture, lighting and color palette as closely as possible, but create a completely new scene for this slide. '
      + 'Do not copy its composition, subjects or any text.';
  } else if (withReference) {
    referenceLine = 'The attached image is from this series. Match only its art style, medium, rendering technique and overall color mood '
      + 'so the series feels consistent. The subject, composition, camera angle, setting and layout must be clearly different '
      + 'from the attached image. Do not reuse its objects, scene or any text.';
  }
  const storyLine = pixel ? PIXEL_LINE : STORY_LINE;
  const paletteLine = !palette.length || mono ? ''
    : strong
      ? `Use the same color palette as the series reference image: ${palette.join(', ')}. Keep the overall tone and saturation consistent with it.`
      : `Harmonize with this series color palette: ${palette.join(', ')}. Small accent colors may vary to suit the scene.`;
  const seriesLines = [referenceLine, paletteLine].filter(Boolean);
  const shotLine = shot && !strong
    ? `Preferred framing for this slide: ${shot.en}. Use it only if it can still show this slide's moment from the story; otherwise pick another `
      + `distinct ${pixel ? 'action' : 'framing (close-up object, wide scene, top-down view, hands or back view, macro texture)'}. `
      + "Do not repeat the cover's composition."
    : '';

  if (kind === 'cover') {
    return [
      'Create the main cover image for a Korean social media card news series.',
      `Series headline (Korean, for understanding only - never write it in the image): "${title}"`,
      summary ? `What the series covers (Korean, for understanding only): "${summary}"` : '',
      'Read the headline and content, decide the single most fitting visual concept yourself, ' +
        'and depict it as one striking, concrete scene or visual metaphor.',
      (layout === 'collage' && pixel ? COVER_HINTS.collagePixel : COVER_HINTS[layout]) ?? COVER_HINTS.classic,
      (layout === 'collage' && !pixel) || layout === 'typofill' ? '' : storyLine,
      ...seriesLines,
      styleLine,
      ...COMMON_RULES,
    ].filter(Boolean).join('\n');
  }

  if (layout === 'image') {
    // 이미지 강조형: 이미지가 주인공, 글자가 놓일 자리만 단순하게
    const zone = { top: 'upper third', middle: 'central band', bottom: 'lower third' }[textPos] ?? 'lower third';
    return [
      'Create a full-frame hero image for one slide of a Korean social media card news series. The image is the main visual of this slide.',
      `Series topic (Korean, for understanding only): "${title}"`,
      `This slide's message (Korean, for understanding only - never write it in the image): "${text}"`,
      storyContext(bodies),
      'Visualize this slide as one striking, concrete scene that fills the whole frame.',
      LITERAL_LINE,
      `A short line of text will be overlaid in the ${zone} of the frame, so keep that area visually simple and uncluttered, and keep the main subject elsewhere.`,
      strong ? '' : SETTING_LINE,
      storyLine,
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
    storyContext(bodies),
    "Show this slide's moment of the story as a concrete scene. " +
      (strong ? 'Stay visually consistent with the rest of the series.'
        : "Keep the series' art style and vary the framing from the other slides, but stay in the same story world."),
    LITERAL_LINE,
    shotLine,
    strong ? '' : SETTING_LINE,
    storyLine,
    'Wide landscape composition with the main subject near the center; keep important details away from the edges because the image will be cropped.',
    ...seriesLines,
    styleLine,
    ...COMMON_RULES,
  ].filter(Boolean).join('\n');
}

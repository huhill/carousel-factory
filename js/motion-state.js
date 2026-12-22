// 모션그래픽 릴스 작업 상태 (보관함 저장과 릴스 창이 함께 씀)

export const motion = {
  source: '',        // 원문 (선택)
  script: null,      // 장면표 { props, backdrops, scenes }
  origin: null,      // 대본 기록: AI 가 처음 쓴 장면표와 그때의 원문·카드 글 (script 는 고친 최종본)
  basis: '',         // 대본을 만들 때의 카드 글 (바뀌면 알려줌)
  images: {},        // sheet1, sheet2 (소품 시트), A, B (배경)
  audio: new Map(),  // "목소리|말투|빠르기|글" → { samples, rate, score }
};

export const motionData = () => ({ ...motion });

export function restoreMotion(data) {
  motion.source = data.source ?? '';
  motion.script = data.script ?? null;
  motion.basis = data.basis ?? '';
  motion.origin = data.origin?.script ? data.origin : null;
  motion.images = data.images ?? {};
  motion.audio = new Map(data.audio ?? []);
}

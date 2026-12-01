// OpenAI Images API 프로바이더
// 브라우저에서 직접 호출하며, 키는 사용자가 입력한 값을 그대로 사용합니다.
//  - 참고 이미지가 없으면 /images/generations (새로 그리기)
//  - 참고 이미지가 있으면 /images/edits 에 image[] 로 함께 보내 그림체·색감을 맞춤

const GENERATE = 'https://api.openai.com/v1/images/generations';
const EDIT = 'https://api.openai.com/v1/images/edits';

const SIZES = {
  square: '1024x1024',
  portrait: '1024x1536',
  landscape: '1536x1024',
};

// 참고 이미지는 이 크기로 줄여 보냄 (입력 토큰 = 비용 절약)
const REFERENCE_MAX_SIDE = 1024;

export const openaiProvider = {
  id: 'openai',
  label: 'OpenAI',
  supportsReference: true,
  sizeFor: (shape) => SIZES[shape] ?? SIZES.square,

  /**
   * @param {{prompt:string, shape:'square'|'portrait'|'landscape', quality:string, model:string, apiKey:string,
   *          reference?:HTMLImageElement|null, signal?:AbortSignal}} opts
   * @returns {Promise<{src:string, usage:object|null}>} data URL 과 토큰 사용량
   */
  async generate({ prompt, shape, quality, model, apiKey, reference = null, signal }) {
    const size = SIZES[shape] ?? SIZES.square;
    let res;
    try {
      if (reference) {
        // multipart 전송: Content-Type 은 브라우저가 경계값과 함께 자동으로 붙임
        // (gpt-image-2 계열은 input_fidelity 를 보내지 않아야 함)
        const form = new FormData();
        form.append('model', model);
        form.append('prompt', prompt);
        form.append('size', size);
        form.append('quality', quality);
        form.append('n', '1');
        form.append('image[]', await toPngBlob(reference), 'reference.png');
        res = await fetch(EDIT, { method: 'POST', signal, headers: { Authorization: `Bearer ${apiKey}` }, body: form });
      } else {
        res = await fetch(GENERATE, {
          method: 'POST',
          signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({ model, prompt, size, quality, n: 1 }),
        });
      }
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      // OpenAI는 401 등 일부 오류 응답에 CORS 헤더를 붙이지 않아서 브라우저에서는 네트워크 오류로만 보입니다.
      throw new Error('요청이 차단됐습니다. API 키가 올바른지 먼저 확인하고, 맞다면 네트워크 상태를 확인하세요.');
    }

    if (!res.ok) {
      let message = `HTTP ${res.status}`;
      try {
        const json = await res.json();
        if (json?.error?.message) message = json.error.message;
      } catch { /* 본문 없음 */ }
      throw new Error(explain(res.status, message));
    }

    const json = await res.json();
    const b64 = json?.data?.[0]?.b64_json;
    if (!b64) throw new Error('응답에 이미지 데이터가 없습니다.');
    return { src: `data:image/png;base64,${b64}`, usage: json.usage ?? null };
  },
};

/** 화면의 이미지를 참고 이미지용 PNG 파일로 변환 (긴 변 1024px 이하) */
async function toPngBlob(img) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const scale = Math.min(1, REFERENCE_MAX_SIDE / Math.max(iw, ih));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(iw * scale));
  canvas.height = Math.max(1, Math.round(ih * scale));
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('참고 이미지를 만들지 못했습니다.'))), 'image/png');
  });
}

function explain(status, message) {
  if (status === 401) return 'API 키가 올바르지 않습니다.';
  if (status === 429) return `요청 한도 초과 또는 크레딧 부족: ${message}`;
  if (status === 403) return `권한 없음(조직 인증이 필요할 수 있음): ${message}`;
  return message;
}

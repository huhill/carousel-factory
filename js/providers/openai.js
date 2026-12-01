// OpenAI Images API 프로바이더
// 브라우저에서 직접 호출하며, 키는 사용자가 입력한 값을 그대로 사용합니다.

const ENDPOINT = 'https://api.openai.com/v1/images/generations';

const SIZES = {
  square: '1024x1024',
  portrait: '1024x1536',
  landscape: '1536x1024',
};

export const openaiProvider = {
  id: 'openai',
  label: 'OpenAI',
  sizeFor: (shape) => SIZES[shape] ?? SIZES.square,

  /**
   * @param {{prompt:string, shape:'square'|'portrait'|'landscape', quality:string, model:string, apiKey:string, signal?:AbortSignal}} opts
   * @returns {Promise<{src:string, usage:object|null}>} data URL 과 토큰 사용량
   */
  async generate({ prompt, shape, quality, model, apiKey, signal }) {
    let res;
    try {
      res = await fetch(ENDPOINT, {
        method: 'POST',
        signal,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          prompt,
          size: SIZES[shape] ?? SIZES.square,
          quality,
          n: 1,
        }),
      });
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

function explain(status, message) {
  if (status === 401) return 'API 키가 올바르지 않습니다.';
  if (status === 429) return `요청 한도 초과 또는 크레딧 부족: ${message}`;
  if (status === 403) return `권한 없음(조직 인증이 필요할 수 있음): ${message}`;
  return message;
}

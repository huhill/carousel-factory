// OpenAI Responses API 로 '정해진 JSON 형식'의 답을 받습니다 (Structured Outputs).
// 이미지 생성과 같은 API 키를 씁니다.

const ENDPOINT = 'https://api.openai.com/v1/responses';

/**
 * @returns {Promise<{data: object, usage: object|null}>}
 */
export async function requestStructured({ apiKey, model, reasoning, instructions, input, schemaName, schema }) {
  const body = {
    model,
    instructions,
    input,
    text: { format: { type: 'json_schema', name: schemaName, strict: true, schema } },
  };
  if (reasoning) body.reasoning = { effort: reasoning };

  let res = await post(body, apiKey);
  // 모델이 reasoning 옵션을 지원하지 않으면 빼고 한 번 더
  if (res.status === 400 && body.reasoning) {
    const message = await errorMessage(res);
    if (!/reasoning/i.test(message)) throw new Error(message);
    delete body.reasoning;
    res = await post(body, apiKey);
  }
  if (!res.ok) throw new Error(explain(res.status, await errorMessage(res)));

  const json = await res.json();
  const parts = (json.output ?? []).flatMap((item) => item.content ?? []);
  const refusal = parts.find((p) => p.type === 'refusal');
  const text = json.output_text ?? parts.filter((p) => p.type === 'output_text').map((p) => p.text).join('');
  if (!text) {
    if (refusal) throw new Error(`요청이 거절되었습니다: ${refusal.refusal}`);
    throw new Error('응답이 비어 있습니다. 잠시 후 다시 시도해주세요.');
  }
  if (json.status === 'incomplete') throw new Error('응답이 중간에 끊겼습니다. 원문을 조금 줄여서 다시 시도해주세요.');
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('응답 형식을 읽지 못했습니다. 다시 시도해주세요.'); }
  return { data, usage: json.usage ?? null };
}

async function post(body, apiKey) {
  try {
    return await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
    });
  } catch {
    // 401 등 일부 오류 응답에는 CORS 헤더가 없어 브라우저에선 네트워크 오류로만 보임
    throw new Error('요청이 차단됐습니다. API 키가 올바른지 먼저 확인하고, 맞다면 네트워크 상태를 확인하세요.');
  }
}

async function errorMessage(res) {
  try {
    const json = await res.json();
    return json?.error?.message || `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

function explain(status, message) {
  if (status === 401) return 'API 키가 올바르지 않습니다.';
  if (status === 429) return `요청 한도 초과 또는 크레딧 부족: ${message}`;
  if (status === 404) return `모델을 찾을 수 없습니다(config.js 의 TEXT_MODEL 확인): ${message}`;
  return message;
}

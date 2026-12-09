// OpenAI Batch API: 이미지 요청을 묶어 맡기고 24시간 안에 반값으로 받습니다 (자동 제작에서 사용).
// 흐름: 요청 목록 파일(JSONL) 올리기 → 배치 만들기 → 상태 확인(무료) → 결과 파일 받기

const API = 'https://api.openai.com/v1';
const IMAGES = '/v1/images/generations';

async function call(path, apiKey, opts = {}) {
  let res;
  try {
    res = await fetch(`${API}${path}`, { ...opts, headers: { ...opts.headers, Authorization: `Bearer ${apiKey}` } });
  } catch {
    // 401 등 일부 오류 응답에는 CORS 헤더가 없어 브라우저에선 네트워크 오류로만 보임
    throw new Error('요청이 차단됐습니다. API 키와 네트워크 상태를 확인하세요.');
  }
  if (res.ok) return res;
  let message = `HTTP ${res.status}`;
  try { message = (await res.json())?.error?.message || message; } catch { /* 본문 없음 */ }
  if (res.status === 401) message = 'API 키가 올바르지 않습니다.';
  if (res.status === 403) message = `API 키에 파일·배치 권한이 없거나 조직 인증이 필요합니다: ${message}`;
  if (res.status === 404) message = `맡긴 작업을 찾을 수 없습니다. 맡길 때 쓴 API 키인지 확인하세요: ${message}`;
  if (res.status === 429) message = `요청 한도 초과 또는 크레딧 부족: ${message}`;
  throw new Error(message);
}
const json = async (...args) => (await call(...args)).json();

/**
 * 이미지 요청들을 배치 하나로 맡김. tag 는 같은 작업을 두 번 맡기지 않기 위한 이름표
 * @param {{key:string, body:object}[]} requests
 */
export async function createImageBatch({ apiKey, tag, requests }) {
  const lines = requests.map((r) => JSON.stringify({ custom_id: r.key, method: 'POST', url: IMAGES, body: r.body })).join('\n');
  const form = new FormData();
  form.append('purpose', 'batch');
  form.append('file', new Blob([lines], { type: 'application/jsonl' }), 'cardnews.jsonl');
  const file = await json('/files', apiKey, { method: 'POST', body: form });
  return json('/batches', apiKey, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input_file_id: file.id, endpoint: IMAGES, completion_window: '24h', metadata: { cardnews: tag } }),
  });
}

/** 접수 도중 창이 닫혔거나 연결이 끊겼을 때: 이미 맡겨진 배치가 있는지 이름표로 찾음 */
export async function findBatch(apiKey, tag) {
  const list = await json('/batches?limit=100', apiKey);
  return (list.data ?? []).find((b) => b.metadata?.cardnews === tag) ?? null;
}

export const getBatch = (apiKey, id) => json(`/batches/${encodeURIComponent(id)}`, apiKey);
export const cancelBatch = (apiKey, id) => json(`/batches/${encodeURIComponent(id)}/cancel`, apiKey, { method: 'POST' });

async function readLines(apiKey, fileId) {
  if (!fileId) return [];
  const text = await (await call(`/files/${encodeURIComponent(fileId)}/content`, apiKey)).text();
  return text.split('\n').filter((line) => line.trim()).map((line) => JSON.parse(line));
}

/** 끝난 배치의 결과 → { images: Map(key → { src, usage }), error: 첫 번째 실패 이유 } */
export async function batchResults(apiKey, batch) {
  const images = new Map();
  let error = batch.errors?.data?.[0]?.message ?? '';
  for (const line of [...await readLines(apiKey, batch.output_file_id), ...await readLines(apiKey, batch.error_file_id)]) {
    const body = line.response?.body;
    const b64 = body?.data?.[0]?.b64_json;
    if (b64) images.set(line.custom_id, { src: `data:image/png;base64,${b64}`, usage: body.usage ?? null });
    else error ||= body?.error?.message || line.error?.message || '이미지 데이터가 없습니다.';
  }
  return { images, error };
}

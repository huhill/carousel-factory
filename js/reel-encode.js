// 영상 저장 공용: 프레임을 그리는 함수 + 소리 → MP4 (WebCodecs H.264 + AAC, mp4-muxer)

const MUXER_URL = 'https://cdn.jsdelivr.net/npm/mp4-muxer@5.2.2/build/mp4-muxer.min.js';
// 위변조 검사(SRI): 파일 내용이 바뀌면 브라우저가 실행을 거부
const MUXER_SRI = 'sha384-/SrqGyKWdHdA1DvCUrcHH6+JyRYd598F7gKkkifPOwnNV82MrPDwG7RyV3AlJIRh';
export const W = 1080;
export const H = 1920;
export const FPS = 30;
export const AUDIO_RATE = 48000;
// 릴스 화면에서 인스타 UI가 덮는 대략적인 영역 (1080×1920 기준, 미리보기에만 표시)
export const UI_TOP = 220;
export const UI_BOTTOM = 380;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadMuxer() {
  if (window.Mp4Muxer) return window.Mp4Muxer;
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = MUXER_URL;
    s.integrity = MUXER_SRI;
    s.crossOrigin = 'anonymous';
    s.referrerPolicy = 'no-referrer';
    s.onload = resolve;
    s.onerror = () => reject(new Error('영상 도구를 불러오지 못했습니다. 인터넷 연결을 확인하세요.'));
    document.head.appendChild(s);
  });
  return window.Mp4Muxer;
}

async function pickCodec() {
  // 1080×1920 은 H.264 레벨 4.0(…28)까지로 충분. 지원되는 첫 번째 설정을 사용
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.420028']) {
    const config = { codec, width: W, height: H, bitrate: 8_000_000, framerate: FPS };
    try {
      if ((await VideoEncoder.isConfigSupported(config)).supported) return config;
    } catch { /* 다음 후보 */ }
  }
  return null;
}

async function pickAudioCodec() {
  if (!('AudioEncoder' in window) || !('AudioData' in window)) return null;
  const config = { codec: 'mp4a.40.2', sampleRate: AUDIO_RATE, numberOfChannels: 1, bitrate: 128000 };
  try {
    return (await AudioEncoder.isConfigSupported(config)).supported ? config : null;
  } catch {
    return null;
  }
}

/** 소리들을 제자리에 놓은 한 줄짜리 소리 (48kHz, 24kHz 음성은 늘려서 맞춤). parts: [{ samples, rate, start(초) }] */
export function mixTracks(parts, total) {
  const out = new Float32Array(Math.ceil(total * AUDIO_RATE));
  for (const v of parts) {
    const start = Math.round(v.start * AUDIO_RATE);
    const ratio = v.rate / AUDIO_RATE;
    const n = Math.floor(v.samples.length / ratio);
    for (let k = 0; k < n && start + k < out.length; k++) {
      const pos = k * ratio;
      const j = Math.floor(pos);
      const f = pos - j;
      const a = v.samples[j];
      const b = v.samples[Math.min(j + 1, v.samples.length - 1)];
      out[start + k] += a + (b - a) * f;
    }
  }
  return out;
}

async function encodeAudio(muxer, config, samples) {
  let error = null;
  const enc = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (e) => { error = e; },
  });
  enc.configure(config);
  const STEP = 1024;
  for (let i = 0; i < samples.length; i += STEP) {
    const part = samples.subarray(i, Math.min(samples.length, i + STEP));
    const data = new AudioData({
      format: 'f32-planar', sampleRate: AUDIO_RATE, numberOfFrames: part.length, numberOfChannels: 1,
      timestamp: Math.round((i * 1e6) / AUDIO_RATE), data: part,
    });
    enc.encode(data);
    data.close();
    if (enc.encodeQueueSize > 20) await sleep(2);
  }
  await enc.flush();
  enc.close();
  if (error) throw new Error(`음성 인코딩 오류: ${error.message}`);
}

/**
 * 영상 만들기. prepare() 가 { total(초), draw(ctx, t), audio(Float32Array 48kHz | null) } 를 돌려줌
 * @returns {Promise<Blob|null>} 취소하면 null
 */
export async function encodeVideo({ prepare, onProgress = () => {}, isCancelled = () => false }) {
  if (!('VideoEncoder' in window) || !('VideoFrame' in window)) {
    throw new Error('이 브라우저는 영상 만들기를 지원하지 않아요. PC의 최신 Chrome이나 Edge를 써주세요.');
  }
  const { Muxer, ArrayBufferTarget } = await loadMuxer();
  const config = await pickCodec();
  if (!config) throw new Error('이 브라우저에서 H.264 영상 인코딩을 쓸 수 없어요. PC의 최신 Chrome이나 Edge를 써주세요.');

  const { total: seconds, draw, audio } = await prepare();
  const total = Math.round(seconds * FPS);
  const audioConfig = audio ? await pickAudioCodec() : null;
  if (audio && !audioConfig) {
    throw new Error('이 브라우저에서 음성(AAC) 인코딩을 쓸 수 없어요. PC의 최신 Chrome이나 Edge를 써주세요.');
  }
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const muxer = new Muxer({
    target: new ArrayBufferTarget(),
    video: { codec: 'avc', width: W, height: H, frameRate: FPS },
    ...(audioConfig ? { audio: { codec: 'aac', numberOfChannels: 1, sampleRate: AUDIO_RATE } } : {}),
    fastStart: 'in-memory',
  });
  let encodeError = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => { encodeError = e; },
  });
  encoder.configure(config);

  for (let f = 0; f < total; f++) {
    if (isCancelled() || encodeError) break;
    draw(ctx, f / FPS);
    const frame = new VideoFrame(canvas, { timestamp: Math.round((f * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    encoder.encode(frame, { keyFrame: f % (FPS * 2) === 0 });
    frame.close();
    while (encoder.encodeQueueSize > 6) await sleep(4);
    if (f % 10 === 0) {
      onProgress(f / total);
      await sleep(0);
    }
  }
  if (encodeError) throw new Error(`영상 인코딩 오류: ${encodeError.message}`);
  if (isCancelled()) {
    encoder.close();
    return null;
  }
  await encoder.flush();
  encoder.close();
  if (audioConfig) await encodeAudio(muxer, audioConfig, audio);
  muxer.finalize();
  onProgress(1);
  return new Blob([muxer.target.buffer], { type: 'video/mp4' });
}

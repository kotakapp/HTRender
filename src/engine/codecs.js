/**
 * Probe WebCodecs support and pick safe codec strings.
 * Mobile WebViews (especially older Chromium / iOS WKWebView) often lack AV1 or even VP9 encode.
 */

const AVC_CANDIDATES = [
  'avc1.640028', // High@4.0
  'avc1.4D4028', // Main@4.0
  'avc1.42E01E', // Baseline@3.0
];

const VP9_CANDIDATES = [
  'vp09.00.10.08',
  'vp09.00.40.08',
];

const AV1_CANDIDATES = [
  'av01.0.04M.08',
  'av01.0.08M.08',
];

export async function isConfigSupported(type, config) {
  try {
    if (type === 'video' && typeof VideoEncoder !== 'undefined' && VideoEncoder.isConfigSupported) {
      const r = await VideoEncoder.isConfigSupported(config);
      return !!(r && r.supported);
    }
    if (type === 'audio' && typeof AudioEncoder !== 'undefined' && AudioEncoder.isConfigSupported) {
      const r = await AudioEncoder.isConfigSupported(config);
      return !!(r && r.supported);
    }
  } catch {
    /* ignore */
  }
  return false;
}

export async function pickVideoCodec(preferred = 'avc', { width, height, bitrate, framerate }) {
  const order =
    preferred === 'av1' ? ['av1', 'vp9', 'avc'] :
    preferred === 'vp9' ? ['vp9', 'avc', 'av1'] :
    ['avc', 'vp9', 'av1'];

  const map = {
    avc: AVC_CANDIDATES,
    vp9: VP9_CANDIDATES,
    av1: AV1_CANDIDATES,
  };

  for (const family of order) {
    for (const codec of map[family]) {
      const config = {
        codec,
        width,
        height,
        bitrate,
        framerate,
        avc: family === 'avc' ? { format: 'avc' } : undefined,
      };
      // Clean undefined
      if (!config.avc) delete config.avc;
      if (await isConfigSupported('video', config)) {
        return { family, codec, config };
      }
    }
  }
  return null;
}

export async function pickAudioCodec(preferred = 'aac', { sampleRate = 48000, numberOfChannels = 2, bitrate = 128_000 }) {
  const candidates =
    preferred === 'opus'
      ? [
          { codec: 'opus', sampleRate, numberOfChannels, bitrate },
          { codec: 'mp4a.40.2', sampleRate, numberOfChannels, bitrate },
        ]
      : [
          { codec: 'mp4a.40.2', sampleRate, numberOfChannels, bitrate },
          { codec: 'opus', sampleRate, numberOfChannels, bitrate },
        ];

  for (const config of candidates) {
    if (await isConfigSupported('audio', config)) {
      const family = config.codec.startsWith('mp4a') ? 'aac' : 'opus';
      return { family, codec: config.codec, config };
    }
  }
  return null;
}

export function hasWebCodecs() {
  return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';
}

/** Human label for support badge */
export async function probeSupportSummary() {
  if (!hasWebCodecs()) {
    return { level: 'err', text: 'WebCodecs недоступен' };
  }
  const avc = await pickVideoCodec('avc', { width: 1280, height: 720, bitrate: 4e6, framerate: 30 });
  const vp9 = await pickVideoCodec('vp9', { width: 1280, height: 720, bitrate: 4e6, framerate: 30 });
  const parts = [];
  if (avc) parts.push('H.264');
  if (vp9) parts.push('VP9');
  if (!parts.length) return { level: 'err', text: 'Нет поддерживаемых видеокодеков' };
  return { level: 'ok', text: `WebCodecs · ${parts.join(' / ')}` };
}

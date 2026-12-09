/**
 * Decode uploaded audio file to planar Float32 PCM via Web Audio API.
 * Trim/pad to exact video duration for mux alignment.
 */

export async function decodeAudioFile(file, targetDurationSec, targetSampleRate = 48000) {
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) throw new Error('Web Audio API недоступен');

  const ctx = new AudioCtx({ sampleRate: targetSampleRate });
  let decoded;
  try {
    decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    await ctx.close();
  }

  const srcRate = decoded.sampleRate;
  const channels = decoded.numberOfChannels;
  const srcLength = decoded.length;

  // Resample if needed (simple linear — good enough for offline mux)
  const outLength = Math.max(1, Math.round(targetDurationSec * targetSampleRate));
  const planar = [];

  for (let c = 0; c < channels; c++) {
    const src = decoded.getChannelData(c);
    const out = new Float32Array(outLength);
    if (srcRate === targetSampleRate) {
      const copy = Math.min(srcLength, outLength);
      out.set(src.subarray(0, copy));
      // remainder stays 0 (silence pad)
    } else {
      const ratio = srcRate / targetSampleRate;
      for (let i = 0; i < outLength; i++) {
        const srcPos = i * ratio;
        if (srcPos >= srcLength - 1) break;
        const i0 = Math.floor(srcPos);
        const frac = srcPos - i0;
        out[i] = src[i0] * (1 - frac) + src[Math.min(i0 + 1, srcLength - 1)] * frac;
      }
    }
    planar.push(out);
  }

  // Mono → stereo duplicate if only 1 channel (many encoders prefer 2)
  if (planar.length === 1) {
    planar.push(planar[0].slice());
  }

  return {
    channels: planar,
    sampleRate: targetSampleRate,
    duration: outLength / targetSampleRate,
    numberOfChannels: planar.length,
  };
}

export function formatAudioInfo(file, decoded) {
  if (!file) return 'Не загружен — видео без звука';
  const mb = (file.size / (1024 * 1024)).toFixed(2);
  if (!decoded) return `${file.name} (${mb} МБ)`;
  return `${file.name} · ${decoded.numberOfChannels} ch · ${decoded.sampleRate} Hz · ${mb} МБ`;
}

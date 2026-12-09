/**
 * Offline frame-by-frame encoder using WebCodecs + mp4-muxer.
 * Guarantees exact FPS: each frame timestamp = frameIndex / fps (µs).
 *
 * Limitations (handled in UI/code):
 * - 4K on low-RAM Android WebView may OOM → suggest lower res
 * - AV1/VP9 encode often missing on mobile → fallback to H.264
 * - AudioEncoder + AAC may be limited; Opus works more widely in Chromium
 */

import { Muxer, ArrayBufferTarget } from 'https://cdn.jsdelivr.net/npm/mp4-muxer@5.1.3/+esm';
import { pickVideoCodec, pickAudioCodec, hasWebCodecs } from './codecs.js';

function qualityToBitrate(quality, width, height, fps) {
  const pixels = width * height;
  const base = pixels * fps * 0.07; // rough bits/pixel heuristic
  const mult = quality === 'high' ? 1.6 : quality === 'low' ? 0.55 : 1;
  return Math.round(Math.min(80e6, Math.max(500_000, base * mult)));
}

/**
 * @param {object} options
 * @param {HTMLCanvasElement} options.canvas - offscreen or visible canvas to sample
 * @param {(ctx, t, duration) => void} options.drawFrame
 * @param {number} options.width
 * @param {number} options.height
 * @param {number} options.fps
 * @param {number} options.duration
 * @param {string} options.videoCodecPref  'avc'|'vp9'|'av1'
 * @param {string} options.quality  'high'|'medium'|'low'|number(Mbps)
 * @param {Float32Array[]|null} options.audioChannels  planar PCM [-1,1], length = channels
 * @param {number} options.audioSampleRate
 * @param {string} options.audioCodecPref
 * @param {number} options.audioBitrate  bps
 * @param {(p: {frame:number,total:number,phase:string}) => void} options.onProgress
 * @param {() => boolean} options.isCancelled
 */
export async function renderOffline(options) {
  const {
    canvas,
    drawFrame,
    width,
    height,
    fps,
    duration,
    videoCodecPref = 'avc',
    quality = 'medium',
    audioChannels = null,
    audioSampleRate = 48000,
    audioCodecPref = 'aac',
    audioBitrate = 128_000,
    onProgress = () => {},
    isCancelled = () => false,
  } = options;

  if (!hasWebCodecs()) {
    throw new Error('WebCodecs (VideoEncoder / VideoFrame) не поддерживается в этом браузере / WebView.');
  }

  const totalFrames = Math.max(1, Math.round(duration * fps));
  const bitrate =
    typeof quality === 'number'
      ? Math.round(quality * 1e6)
      : qualityToBitrate(quality, width, height, fps);

  const videoPick = await pickVideoCodec(videoCodecPref, {
    width,
    height,
    bitrate,
    framerate: fps,
  });
  if (!videoPick) {
    throw new Error('Ни один видеокодек (H.264 / VP9 / AV1) не поддерживается VideoEncoder на этом устройстве.');
  }

  let audioPick = null;
  const hasAudio = audioChannels && audioChannels.length > 0 && audioChannels[0].length > 0;
  if (hasAudio) {
    audioPick = await pickAudioCodec(audioCodecPref, {
      sampleRate: audioSampleRate,
      numberOfChannels: audioChannels.length,
      bitrate: audioBitrate,
    });
  }

  // Muxer container: MP4 for AVC/AAC; still use mp4-muxer for VP9 (some players ok) —
  // for broadest mobile share we prefer AVC inside MP4.
  const target = new ArrayBufferTarget();
  const muxerOpts = {
    target,
    video: {
      codec: videoPick.family === 'avc' ? 'avc' : videoPick.family === 'vp9' ? 'vp9' : 'av1',
      width,
      height,
    },
    fastStart: 'in-memory',
    firstTimestampBehavior: 'offset',
  };
  if (audioPick) {
    muxerOpts.audio = {
      codec: audioPick.family === 'aac' ? 'aac' : 'opus',
      numberOfChannels: audioChannels.length,
      sampleRate: audioSampleRate,
    };
  }
  const muxer = new Muxer(muxerOpts);

  let videoEncoderError = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta);
    },
    error: (e) => {
      videoEncoderError = e;
    },
  });

  videoEncoder.configure({
    ...videoPick.config,
    bitrate,
    framerate: fps,
    latencyMode: 'quality',
    hardwareAcceleration: 'prefer-hardware',
  });

  let audioEncoder = null;
  let audioEncoderError = null;
  if (audioPick) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => {
        muxer.addAudioChunk(chunk, meta);
      },
      error: (e) => {
        audioEncoderError = e;
      },
    });
    audioEncoder.configure({
      ...audioPick.config,
      bitrate: audioBitrate,
    });
  }

  // Ensure canvas matches export size
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });

  const frameDurationUs = Math.round(1_000_000 / fps);

  // --- Encode video frames (deterministic) ---
  for (let i = 0; i < totalFrames; i++) {
    if (isCancelled()) {
      videoEncoder.close();
      if (audioEncoder) audioEncoder.close();
      throw new Error('CANCELLED');
    }
    if (videoEncoderError) throw videoEncoderError;

    const t = i / fps;
    await drawFrame(ctx, t, duration);

    const frame = new VideoFrame(canvas, {
      timestamp: i * frameDurationUs,
      duration: frameDurationUs,
    });

    // Keep encode queue bounded to avoid OOM on mobile
    while (videoEncoder.encodeQueueSize > 4) {
      await new Promise((r) => setTimeout(r, 4));
      if (isCancelled()) {
        frame.close();
        videoEncoder.close();
        if (audioEncoder) audioEncoder.close();
        throw new Error('CANCELLED');
      }
    }

    const keyFrame = i % Math.max(1, Math.round(fps * 2)) === 0;
    videoEncoder.encode(frame, { keyFrame });
    frame.close();

    if (i % 2 === 0 || i === totalFrames - 1) {
      onProgress({ frame: i + 1, total: totalFrames, phase: 'video' });
      // Yield to UI thread
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  await videoEncoder.flush();
  videoEncoder.close();
  if (videoEncoderError) throw videoEncoderError;

  // --- Encode audio (if any) ---
  if (audioEncoder && hasAudio) {
    onProgress({ frame: totalFrames, total: totalFrames, phase: 'audio' });
    const numChannels = audioChannels.length;
    const totalSamples = audioChannels[0].length;
    // Encode in ~0.1 s chunks
    const chunkSamples = Math.floor(audioSampleRate / 10);
    let offset = 0;
    let ts = 0;

    while (offset < totalSamples) {
      if (isCancelled()) {
        audioEncoder.close();
        throw new Error('CANCELLED');
      }
      if (audioEncoderError) throw audioEncoderError;

      const n = Math.min(chunkSamples, totalSamples - offset);
      const planes = audioChannels.map((ch) => ch.subarray(offset, offset + n));
      // Interleave for AudioData (f32 planar → we pass planar)
      const data = new Float32Array(n * numChannels);
      for (let c = 0; c < numChannels; c++) {
        data.set(planes[c], c * n);
      }

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate: audioSampleRate,
        numberOfFrames: n,
        numberOfChannels: numChannels,
        timestamp: ts,
        data,
      });

      while (audioEncoder.encodeQueueSize > 4) {
        await new Promise((r) => setTimeout(r, 4));
      }
      audioEncoder.encode(audioData);
      audioData.close();

      offset += n;
      ts += Math.round((n / audioSampleRate) * 1_000_000);
      await new Promise((r) => setTimeout(r, 0));
    }

    await audioEncoder.flush();
    audioEncoder.close();
    if (audioEncoderError) throw audioEncoderError;
  }

  onProgress({ frame: totalFrames, total: totalFrames, phase: 'mux' });
  muxer.finalize();

  const { buffer } = target;
  const mime =
    videoPick.family === 'avc'
      ? 'video/mp4'
      : videoPick.family === 'vp9'
        ? 'video/mp4'
        : 'video/mp4';

  return {
    blob: new Blob([buffer], { type: mime }),
    codec: videoPick,
    audioCodec: audioPick,
    frames: totalFrames,
    bitrate,
  };
}

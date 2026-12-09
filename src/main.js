import { initTheme } from './ui/theme.js';
import { createDemoScene } from './engine/scene.js';
import { parseSubtitles, drawSubtitles } from './engine/subtitles.js';
import { renderOffline } from './engine/encoder.js';
import { decodeAudioFile, formatAudioInfo } from './engine/audio.js';
import { probeSupportSummary, pickVideoCodec } from './engine/codecs.js';
import { createHtmlSource } from './engine/htmlSource.js';
import { formatTimecode } from './utils/time.js';

initTheme();

const scene = createDemoScene();
const htmlSource = createHtmlSource();

// --- DOM refs ---
const previewCanvas = document.getElementById('preview-canvas');
const previewPlaceholder = document.getElementById('preview-placeholder');
const previewTimecode = document.getElementById('preview-timecode');
const btnPlayPreview = document.getElementById('btn-play-preview');
const inputDuration = document.getElementById('input-duration');

const inputHtml = document.getElementById('input-html');
const textareaHtml = document.getElementById('textarea-html');
const htmlInfo = document.getElementById('html-info');
const btnHtmlApply = document.getElementById('btn-html-apply');
const btnHtmlClear = document.getElementById('btn-html-clear');

const selectResolution = document.getElementById('select-resolution');
const customRes = document.getElementById('custom-res');
const inputWidth = document.getElementById('input-width');
const inputHeight = document.getElementById('input-height');
const selectFps = document.getElementById('select-fps');
const customFpsWrap = document.getElementById('custom-fps-wrap');
const inputFps = document.getElementById('input-fps');
const selectVcodec = document.getElementById('select-vcodec');
const vcodecSupport = document.getElementById('vcodec-support');
const selectQuality = document.getElementById('select-quality');
const customVbitrateWrap = document.getElementById('custom-vbitrate-wrap');
const inputVbitrate = document.getElementById('input-vbitrate');

const inputAudio = document.getElementById('input-audio');
const audioInfo = document.getElementById('audio-info');
const selectAcodec = document.getElementById('select-acodec');
const selectAbitrate = document.getElementById('select-abitrate');

const chkSubsEnabled = document.getElementById('chk-subs-enabled');
const subsFields = document.getElementById('subs-fields');
const inputSubs = document.getElementById('input-subs');
const textareaSubs = document.getElementById('textarea-subs');
const inputSubSize = document.getElementById('input-sub-size');
const selectSubPos = document.getElementById('select-sub-pos');

const btnRender = document.getElementById('btn-render');
const btnCancel = document.getElementById('btn-cancel');
const progressBlock = document.getElementById('progress-block');
const progressFill = document.getElementById('progress-fill');
const progressLabel = document.getElementById('progress-label');
const progressPct = document.getElementById('progress-pct');
const progressStatus = document.getElementById('progress-status');
const resultBlock = document.getElementById('result-block');
const resultVideo = document.getElementById('result-video');
const resultDownload = document.getElementById('result-download');
const supportBadge = document.getElementById('support-badge');

// --- State ---
let audioFile = null;
let cues = parseSubtitles(textareaSubs.value || '');
let cancelled = false;
let rendering = false;
let previewAnim = null;

if (!textareaSubs.value.trim()) {
  textareaSubs.value =
    '00:00:00,000 --> 00:00:02,200\nПривет, HTRender\n\n00:00:02,200 --> 00:00:04,800\nТочный offline-рендер · кадр за кадром';
  cues = parseSubtitles(textareaSubs.value);
}

function getResolution() {
  const v = selectResolution.value;
  if (v === 'custom') {
    return {
      width: clampEven(+inputWidth.value || 1920),
      height: clampEven(+inputHeight.value || 1080),
    };
  }
  const [w, h] = v.split('x').map(Number);
  return { width: w, height: h };
}

function getFps() {
  if (selectFps.value === 'custom') return Math.max(1, Math.min(120, +inputFps.value || 30));
  return +selectFps.value;
}

function getDuration() {
  return Math.max(0.5, Math.min(120, +inputDuration.value || 5));
}

function getQuality() {
  if (selectQuality.value === 'custom-bitrate') return +inputVbitrate.value || 8;
  return selectQuality.value;
}

function clampEven(n) {
  n = Math.round(n);
  return n % 2 === 0 ? n : n + 1;
}

function subsEnabled() {
  return !!(chkSubsEnabled && chkSubsEnabled.checked);
}

function getSubOpts() {
  return {
    fontSize: Math.max(12, Math.min(96, +inputSubSize.value || 36)),
    position: selectSubPos.value,
  };
}

function updateSubsFieldsVisibility() {
  if (subsFields) subsFields.hidden = !subsEnabled();
}

async function drawComposite(ctx, t, duration) {
  let usedHtml = false;
  if (htmlSource.hasContent()) {
    try {
      usedHtml = await htmlSource.draw(ctx, t);
    } catch (e) {
      console.warn('HTML capture failed, fallback to demo', e);
      usedHtml = false;
    }
  }
  if (!usedHtml) {
    scene.draw(ctx, t, duration);
  }
  if (subsEnabled()) {
    drawSubtitles(ctx, cues, t, {
      ...getSubOpts(),
      fontSize: getSubOpts().fontSize * (ctx.canvas.height / 1080),
    });
  }
}

function paintPreviewFrame(t) {
  const { width, height } = getResolution();
  const maxW = 960;
  const scale = Math.min(1, maxW / width);
  const pw = clampEven(Math.round(width * scale));
  const ph = clampEven(Math.round(height * scale));
  if (previewCanvas.width !== pw || previewCanvas.height !== ph) {
    previewCanvas.width = pw;
    previewCanvas.height = ph;
  }
  const ctx = previewCanvas.getContext('2d', { alpha: false });
  // preview: sync path — fire and forget async for HTML
  drawComposite(ctx, t, getDuration()).then(() => {
    previewTimecode.textContent = formatTimecode(t, { frames: true, fps: getFps() });
    previewPlaceholder.hidden = true;
  });
}

btnPlayPreview.addEventListener('click', () => {
  if (previewAnim) {
    cancelAnimationFrame(previewAnim);
    previewAnim = null;
    btnPlayPreview.textContent = 'Превью сцены';
    return;
  }
  btnPlayPreview.textContent = 'Стоп';
  const duration = getDuration();
  const t0 = performance.now();
  const loop = (now) => {
    const t = ((now - t0) / 1000) % duration;
    paintPreviewFrame(t);
    previewAnim = requestAnimationFrame(loop);
  };
  previewAnim = requestAnimationFrame(loop);
});

paintPreviewFrame(0);
updateSubsFieldsVisibility();

// --- HTML import ---
async function applyHtmlFromUi(sourceLabel) {
  const { width, height } = getResolution();
  const html = textareaHtml.value;
  if (!html.trim()) {
    htmlInfo.textContent = 'Пустой HTML — используется демо-сцена';
    htmlSource.clear();
    paintPreviewFrame(0);
    return;
  }
  htmlInfo.textContent = 'Загрузка HTML…';
  try {
    await htmlSource.load(html, width, height);
    htmlInfo.textContent = sourceLabel || 'HTML применён — рендер из вашего файла';
    paintPreviewFrame(0);
  } catch (e) {
    console.error(e);
    htmlInfo.textContent = 'Ошибка загрузки HTML: ' + (e?.message || e);
  }
}

inputHtml.addEventListener('change', async () => {
  const f = inputHtml.files?.[0];
  if (!f) return;
  const text = await f.text();
  textareaHtml.value = text;
  await applyHtmlFromUi(`Файл: ${f.name}`);
});

btnHtmlApply.addEventListener('click', () => applyHtmlFromUi('HTML из текстового поля'));

btnHtmlClear.addEventListener('click', () => {
  textareaHtml.value = '';
  inputHtml.value = '';
  htmlSource.clear();
  htmlInfo.textContent = 'Не загружен — используется демо-сцена';
  paintPreviewFrame(0);
});

// --- Form wiring ---
selectResolution.addEventListener('change', () => {
  customRes.hidden = selectResolution.value !== 'custom';
  paintPreviewFrame(0);
});
selectFps.addEventListener('change', () => {
  customFpsWrap.hidden = selectFps.value !== 'custom';
});
selectQuality.addEventListener('change', () => {
  customVbitrateWrap.hidden = selectQuality.value !== 'custom-bitrate';
});

chkSubsEnabled.addEventListener('change', () => {
  updateSubsFieldsVisibility();
  paintPreviewFrame(0);
});

textareaSubs.addEventListener('input', () => {
  cues = parseSubtitles(textareaSubs.value);
});

inputSubs.addEventListener('change', async () => {
  const f = inputSubs.files?.[0];
  if (!f) return;
  const text = await f.text();
  textareaSubs.value = text;
  cues = parseSubtitles(text);
});

inputAudio.addEventListener('change', () => {
  audioFile = inputAudio.files?.[0] || null;
  audioInfo.textContent = formatAudioInfo(audioFile, null);
});

selectVcodec.addEventListener('change', updateCodecHint);

async function updateCodecHint() {
  const { width, height } = getResolution();
  const fps = getFps();
  const pick = await pickVideoCodec(selectVcodec.value, {
    width,
    height,
    bitrate: 8e6,
    framerate: fps,
  });
  if (pick) {
    vcodecSupport.textContent = `Поддерживается: ${pick.family.toUpperCase()} (${pick.codec})`;
    vcodecSupport.style.color = '';
  } else {
    vcodecSupport.textContent = 'Выбранный кодек недоступен — будет попытка фолбэка';
    vcodecSupport.style.color = 'var(--danger)';
  }
}

(async () => {
  const s = await probeSupportSummary();
  supportBadge.textContent = s.text;
  supportBadge.className = 'badge badge--' + s.level;
  await updateCodecHint();
})();

// --- Render ---
btnRender.addEventListener('click', startRender);
btnCancel.addEventListener('click', () => {
  cancelled = true;
});

async function startRender() {
  if (rendering) return;
  rendering = true;
  cancelled = false;

  btnRender.hidden = true;
  btnCancel.hidden = false;
  progressBlock.hidden = false;
  resultBlock.hidden = true;
  if (resultVideo.src) {
    URL.revokeObjectURL(resultVideo.src);
    resultVideo.removeAttribute('src');
  }

  const { width, height } = getResolution();
  const fps = getFps();
  const duration = getDuration();
  const totalFrames = Math.round(duration * fps);

  const pixels = width * height;
  if (pixels >= 3840 * 2160 && totalFrames > 150) {
    const ok = confirm(
      '4K и длинный ролик могут исчерпать память WebView на слабых Android-устройствах. Продолжить?'
    );
    if (!ok) {
      finishUi();
      return;
    }
  }

  progressFill.style.width = '0%';
  progressLabel.textContent = `Кадр 0 из ${totalFrames}`;
  progressPct.textContent = '0%';
  progressStatus.textContent = 'Подготовка…';

  const exportCanvas = document.createElement('canvas');
  exportCanvas.width = width;
  exportCanvas.height = height;

  // Prepare HTML at export size
  if (htmlSource.hasContent() || textareaHtml.value.trim()) {
    if (!htmlSource.hasContent() && textareaHtml.value.trim()) {
      progressStatus.textContent = 'Подготовка HTML…';
      await htmlSource.load(textareaHtml.value, width, height);
    } else if (htmlSource.hasContent()) {
      progressStatus.textContent = 'Подготовка HTML…';
      await htmlSource.load(htmlSource.getRaw(), width, height);
    }
  }

  let audioChannels = null;
  let audioSampleRate = 48000;
  if (audioFile) {
    progressStatus.textContent = 'Декодирование аудио…';
    try {
      const decoded = await decodeAudioFile(audioFile, duration, 48000);
      audioChannels = decoded.channels;
      audioSampleRate = decoded.sampleRate;
      audioInfo.textContent = formatAudioInfo(audioFile, decoded);
    } catch (e) {
      console.warn(e);
      progressStatus.textContent = 'Аудио не декодировано — рендер без звука';
    }
  }

  const subOpts = getSubOpts();
  const withSubs = subsEnabled();

  try {
    const result = await renderOffline({
      canvas: exportCanvas,
      drawFrame: async (ctx, t, dur) => {
        let usedHtml = false;
        if (htmlSource.hasContent()) {
          try {
            usedHtml = await htmlSource.draw(ctx, t);
          } catch (e) {
            console.warn(e);
          }
        }
        if (!usedHtml) scene.draw(ctx, t, dur);
        if (withSubs) drawSubtitles(ctx, cues, t, subOpts);
      },
      width,
      height,
      fps,
      duration,
      videoCodecPref: selectVcodec.value,
      quality: getQuality(),
      audioChannels,
      audioSampleRate,
      audioCodecPref: selectAcodec.value,
      audioBitrate: (+selectAbitrate.value || 128) * 1000,
      isCancelled: () => cancelled,
      onProgress: ({ frame, total, phase }) => {
        const pct = Math.round((frame / total) * 100);
        progressFill.style.width = pct + '%';
        progressLabel.textContent =
          phase === 'audio'
            ? 'Кодирование аудио…'
            : phase === 'mux'
              ? 'Мультиплексирование…'
              : `Кадр ${frame} из ${total}`;
        progressPct.textContent = pct + '%';
        progressStatus.textContent =
          phase === 'video'
            ? `Рендер ${width}×${height} @ ${fps} fps`
            : phase === 'audio'
              ? 'Сжатие звуковой дорожки'
              : 'Сборка MP4';
      },
    });

    const url = URL.createObjectURL(result.blob);
    resultVideo.src = url;
    resultDownload.href = url;
    resultDownload.download = `htrender_${width}x${height}_${fps}fps.mp4`;
    resultBlock.hidden = false;
    progressStatus.textContent = `Готово · ${result.frames} кадров · ${(result.blob.size / 1024 / 1024).toFixed(2)} МБ · ${result.codec.family.toUpperCase()}`;
    progressFill.style.width = '100%';
    progressPct.textContent = '100%';
  } catch (e) {
    if (e && e.message === 'CANCELLED') {
      progressStatus.textContent = 'Отменено';
    } else {
      console.error(e);
      progressStatus.textContent = 'Ошибка: ' + (e?.message || String(e));
    }
  } finally {
    finishUi();
  }
}

function finishUi() {
  rendering = false;
  btnRender.hidden = false;
  btnCancel.hidden = true;
}

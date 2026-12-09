# HTRender

Минималистичное веб-приложение для **точного не-реалтайм (offline) рендеринга видео** из HTML/Canvas-сцен с поддержкой звука и субтитров.

Стек: чистый HTML + CSS + ES modules. Готово к публикации на GitHub Pages и упаковке в Android APK через Capacitor.

## Архитектура рендера

### Почему не real-time

`requestAnimationFrame` привязан к частоте экрана и нагрузке устройства. На слабом телефоне кадры пропускаются, таймкоды «плывут», итоговый FPS видео не совпадает с выбранным.

HTRender использует **детерминированный frame-by-frame цикл**:

```
dt = 1 / targetFPS
for frameIndex = 0 .. totalFrames-1:
    t = frameIndex / targetFPS          # точный таймкод
    drawScene(ctx, t)                   # сцена + субтитры как f(t)
    VideoEncoder.encode(VideoFrame)     # timestamp = frameIndex * 1e6/fps
mux → MP4
```

Итоговое видео всегда имеет ровно выбранный FPS, независимо от того, сколько реального времени занял рендер.

### Пайплайн

1. **Сцена** (`src/engine/scene.js`) — чистая функция `draw(ctx, t, duration)`.
2. **Субтитры** (`src/engine/subtitles.js`) — парсинг SRT/VTT, отрисовка на кадре по `t`.
3. **Аудио** (`src/engine/audio.js`) — decode через Web Audio API → planar PCM, обрезка/паддинг под длительность видео.
4. **Кодеки** (`src/engine/codecs.js`) — `VideoEncoder.isConfigSupported` / `AudioEncoder.isConfigSupported`, фолбэк H.264 → VP9 → AV1.
5. **Энкодер** (`src/engine/encoder.js`) — WebCodecs + [mp4-muxer](https://github.com/Vanilagy/mp4-muxer) (ESM CDN). Очередь encode ограничена, UI получает прогресс `Кадр X из Y`.

### Ограничения мобильных WebView

| Проблема | Как обработано |
|----------|----------------|
| Нет WebCodecs (старый WebView) | Явная ошибка + badge в UI |
| Нет AV1 / VP9 encode | Автофолбэк на H.264 (avc1) |
| OOM на 4K | Confirm перед стартом, yield между кадрами, ограничение encodeQueueSize |
| AAC encode нестабилен | Фолбэк на Opus при необходимости |
| Большая длительность | Рекомендуется ≤ 30–60 с на mid-range Android |

## Быстрый старт (браузер)

```bash
# из корня репозитория
npx serve .
# или
python3 -m http.server 8080
```

Откройте `http://localhost:8080`. Нужен современный Chromium (Chrome / Edge / Android System WebView 94+).

## Структура

```
htrender/
├── index.html
├── package.json
├── capacitor.config.json
├── src/
│   ├── main.js
│   ├── engine/
│   │   ├── scene.js
│   │   ├── subtitles.js
│   │   ├── audio.js
│   │   ├── codecs.js
│   │   └── encoder.js
│   ├── ui/
│   │   └── theme.js
│   ├── styles/
│   │   ├── tokens.css
│   │   ├── base.css
│   │   ├── components.css
│   │   └── layout.css
│   └── utils/
│       └── time.js
└── docs/
    └── APK.md
```

## GitHub

```bash
git init
git add .
git commit -m "feat: HTRender offline video renderer"
git branch -M main
git remote add origin https://github.com/<you>/htrender.git
git push -u origin main
```

GitHub Pages: Settings → Pages → Deploy from branch `main` / root.

## Сборка Android APK (Capacitor)

См. [docs/APK.md](docs/APK.md).

Кратко:

```bash
npm install
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init HTRender com.example.htrender --web-dir .
npx cap add android
npx cap sync android
npx cap open android
# в Android Studio: Build → Build Bundle(s) / APK(s)
```

## Лицензия

MIT

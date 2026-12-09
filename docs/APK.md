# Сборка HTRender в Android APK (Capacitor)

## Требования

- Node.js 18+
- JDK 17
- Android Studio (с Android SDK 33+)
- Современный System WebView на устройстве (Chromium 94+ для WebCodecs)

## Шаги

### 1. Зависимости

```bash
cd htrender
npm init -y   # если ещё нет package.json
npm install @capacitor/core @capacitor/cli @capacitor/android
```

### 2. Инициализация Capacitor

```bash
npx cap init "HTRender" "com.example.htrender" --web-dir .
```

Файл `capacitor.config.json` уже может быть в репозитории — проверьте `webDir: "."`.

### 3. Android-проект

```bash
npx cap add android
npx cap sync android
```

### 4. Разрешения (опционально)

Для сохранения файла в галерею на Android 10+ обычно достаточно share / download через blob URL в WebView. При необходимости добавьте в `android/app/src/main/AndroidManifest.xml`:

```xml
<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="28" />
```

### 5. Сборка

```bash
npx cap open android
```

В Android Studio:

1. Дождитесь Gradle sync
2. **Build → Build Bundle(s) / APK(s) → Build APK(s)**
3. APK: `android/app/build/outputs/apk/debug/app-debug.apk`

Release: создайте keystore и **Build → Generate Signed Bundle / APK**.

### 6. Обновление web-кода

После правок HTML/JS/CSS:

```bash
npx cap sync android
```

## Замечания по WebView

- WebCodecs доступны в Android System WebView примерно с версии 94 (Chrome 94).
- На очень старых устройствах badge покажет «WebCodecs недоступен» — обновите WebView из Play Store.
- Для 4K / 60 fps на слабом SoC возможны долгий рендер и риск OOM; UI предупреждает пользователя.
- Аппаратный H.264 encoder (`hardwareAcceleration: 'prefer-hardware'`) предпочтителен и уже включён в коде.

## Альтернатива: Cordova

Аналогично: `cordova create`, скопировать содержимое в `www/`, добавить `cordova-android`, собрать. Capacitor предпочтительнее из‑за актуального tooling.

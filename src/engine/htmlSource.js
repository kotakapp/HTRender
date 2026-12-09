/**
 * Custom HTML source for offline frame-by-frame capture.
 *
 * Approach:
 * - Mount user HTML in a same-origin iframe (srcdoc)
 * - Before each frame inject exact time t via --t / window.__HTR_TIME__
 * - Capture with html2canvas (works in Chromium / Android WebView)
 *
 * Limits (honest):
 * - CSS animations that ignore --t / __HTR_TIME__ won't be deterministic
 * - External cross-origin assets may taint or fail
 * - Heavy DOM + high resolution is slow on mobile
 */

let html2canvasMod = null;

async function getHtml2Canvas() {
  if (html2canvasMod) return html2canvasMod;
  const mod = await import('https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/+esm');
  html2canvasMod = mod.default || mod;
  return html2canvasMod;
}

/**
 * Wrap user HTML so time can be driven from outside.
 */
function wrapHtml(userHtml, width, height) {
  const hasHtmlTag = /<html[\s>]/i.test(userHtml);
  const inject = `
<style>
  html, body {
    margin: 0;
    padding: 0;
    width: ${width}px;
    height: ${height}px;
    overflow: hidden;
    background: #000;
  }
  :root { --t: 0s; --t-num: 0; }
</style>
<script>
  window.__HTR_TIME__ = 0;
  window.__HTR_SET_TIME__ = function(t) {
    window.__HTR_TIME__ = t;
    document.documentElement.style.setProperty('--t', t + 's');
    document.documentElement.style.setProperty('--t-num', String(t));
    document.documentElement.setAttribute('data-t', String(t));
    try {
      window.dispatchEvent(new CustomEvent('htr:time', { detail: { t: t } }));
    } catch (e) {}
    if (typeof window.onHtrTime === 'function') {
      try { window.onHtrTime(t); } catch (e) {}
    }
  };
<\/script>`;

  if (hasHtmlTag) {
    if (/<head[\s>]/i.test(userHtml)) {
      return userHtml.replace(/<head([^>]*)>/i, `<head$1>${inject}`);
    }
    return userHtml.replace(/<html([^>]*)>/i, `<html$1><head>${inject}</head>`);
  }

  return `<!DOCTYPE html><html><head><meta charset="utf-8">${inject}</head><body>${userHtml}</body></html>`;
}

export function createHtmlSource() {
  let iframe = null;
  let rawHtml = '';
  let ready = false;
  let lastW = 0;
  let lastH = 0;

  function ensureIframe(width, height) {
    if (!iframe) {
      iframe = document.createElement('iframe');
      iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin');
      iframe.style.cssText = [
        'position:fixed',
        'left:-10000px',
        'top:0',
        'border:0',
        'opacity:0',
        'pointer-events:none',
        'z-index:-1',
      ].join(';');
      document.body.appendChild(iframe);
    }
    if (iframe.width !== width || iframe.height !== height || lastW !== width || lastH !== height) {
      iframe.width = width;
      iframe.height = height;
      iframe.style.width = width + 'px';
      iframe.style.height = height + 'px';
      lastW = width;
      lastH = height;
    }
    return iframe;
  }

  return {
    hasContent() {
      return !!(rawHtml && rawHtml.trim());
    },

    getRaw() {
      return rawHtml;
    },

    clear() {
      rawHtml = '';
      ready = false;
      if (iframe) {
        iframe.srcdoc = '';
      }
    },

    async load(htmlString, width, height) {
      rawHtml = String(htmlString || '');
      ready = false;
      if (!rawHtml.trim()) return;

      const frame = ensureIframe(width, height);
      const doc = wrapHtml(rawHtml, width, height);

      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => resolve(), 3000);
        frame.onload = () => {
          clearTimeout(timer);
          resolve();
        };
        frame.onerror = () => {
          clearTimeout(timer);
          reject(new Error('Не удалось загрузить HTML'));
        };
        frame.srcdoc = doc;
      });

      // small settle for layout/fonts
      await new Promise((r) => setTimeout(r, 50));
      ready = true;
    },

    async seek(t) {
      if (!iframe || !ready) return;
      try {
        const w = iframe.contentWindow;
        if (w && typeof w.__HTR_SET_TIME__ === 'function') {
          w.__HTR_SET_TIME__(t);
        }
      } catch {
        /* ignore */
      }
    },

    /**
     * Draw HTML snapshot into ctx at size of ctx.canvas.
     */
    async draw(ctx, t) {
      if (!this.hasContent()) return false;
      const width = ctx.canvas.width;
      const height = ctx.canvas.height;

      if (!ready || lastW !== width || lastH !== height) {
        await this.load(rawHtml, width, height);
      }

      await this.seek(t);
      // allow style/layout to apply
      await new Promise((r) => setTimeout(r, 0));

      const html2canvas = await getHtml2Canvas();
      const body = iframe.contentDocument && iframe.contentDocument.body;
      if (!body) return false;

      const snap = await html2canvas(body, {
        width,
        height,
        windowWidth: width,
        windowHeight: height,
        scale: 1,
        backgroundColor: '#000000',
        logging: false,
        useCORS: true,
        allowTaint: true,
      });

      ctx.drawImage(snap, 0, 0, width, height);
      return true;
    },

    destroy() {
      if (iframe && iframe.parentNode) iframe.parentNode.removeChild(iframe);
      iframe = null;
      ready = false;
      rawHtml = '';
    },
  };
}

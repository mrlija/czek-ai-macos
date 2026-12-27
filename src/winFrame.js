'use strict';
// Jednotná horní lišta: obsah sahá až nahoru, hlavička OpenCode je zároveň titulkem okna.
// Windows: skrytá lišta + titleBarOverlay (minimalizovat / maximalizovat / zavřít vpravo).
// macOS: hiddenInset, semafor vlevo v téže hlavičce. Postranní panel zůstává pod hlavičkou
// (nav začíná na y=40), takže Nový chat semafor nepřekrývá a panel se neposouvá do strany.
// Linux má lištu systému. CZEK_FRAME=1 = vrátit klasickou lištu.

const HEIGHT = 40;        // = výška hlavičky OpenCode (h-10)
const STRIP = 34;         // pruh nad obsahem u vlastních oken appky (nastavení, skills, monitor)
const classic = () => process.env.CZEK_FRAME === '1';
const on = () => !classic() && (process.platform === 'win32' || process.platform === 'darwin');

const RGB = /^rgba?\(\s*(\d{1,3})(?:\.\d+)?[\s,]+(\d{1,3})(?:\.\d+)?[\s,]+(\d{1,3})/;
/** „rgb(30, 31, 33)“ → { color: '#1e1f21', symbolColor } ; nic jiného než barva neprojde (hodnota jde ze stránky). */
function overlayOf(css, height = HEIGHT) {
  const m = RGB.exec(String(css || '').slice(0, 80));
  if (!m) return null;
  const c = m.slice(1, 4).map((n) => Math.min(255, Number(n)));
  const light = (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) > 140;
  return { color: '#' + c.map((n) => n.toString(16).padStart(2, '0')).join(''), symbolColor: light ? '#36393e' : '#c6c8ca', height };
}

/** Volby pro new BrowserWindow. */
function frameOptions(css, height = HEIGHT) {
  if (classic()) return {};
  if (process.platform === 'win32') return { titleBarStyle: 'hidden', titleBarOverlay: overlayOf(css, height) };
  if (process.platform === 'darwin') {
    const y = Math.max(6, Math.round((height - 12) / 2));
    return { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 16, y } };
  }
  return {};
}

/** Barva tlačítek podle stránky (jen Windows); okno s klasickou lištou se nemění. */
function setOverlay(win, css, height = HEIGHT) {
  const o = process.platform === 'win32' && on() && win && !win.isDestroyed() ? overlayOf(css, height) : null;
  if (!o || win.__czekOverlay === o.color) return false;
  try { win.setTitleBarOverlay(o); win.__czekOverlay = o.color; return true; } catch { return false; }
}

// --czek-tl = šířka semaforu (macOS), --czek-wc = tlačítka okna vpravo (Windows overlay).
const CHROME_VARS = process.platform === 'darwin'
  ? ':root { --czek-tl: 78px; --czek-wc: 0px; } :root:fullscreen { --czek-tl: 0px; }'
  : ':root { --czek-tl: 0px; --czek-wc: max(144px, calc(100vw - env(titlebar-area-x, 0px) - env(titlebar-area-width, 100vw))); } :root:fullscreen { --czek-wc: 0px; }';
const DRAG = (h) => `html::before { content: ''; position: fixed; inset: 0 0 auto 0; height: ${h}px; z-index: -1; pointer-events: none; -webkit-app-region: drag; }`;

/** Okno s OpenCode: jeho hlavička je zároveň titulek okna. Co je klikací a sahá nahoru, se z tažení vyjme. */
const OC_FRAME_CSS = `
${CHROME_VARS}
${DRAG(HEIGHT)}
header :is(button, a, input, select, [role="button"]), [data-czek-hdr], [data-popper-positioner], [role="dialog"], [role="menu"], [role="listbox"], dialog,
[data-czek-settings] :is(button, a, input, select, textarea), [data-czek-br] :is(button, input, iframe), [data-czek-br] .br-grip, [data-czek-fc] :is(button, iframe), [data-czek-fc] .fc-grip { -webkit-app-region: no-drag; }
[data-czek-settings] { -webkit-app-region: none !important; }
/* rolovací plocha nastavení začíná až pod tlačítky okna */
[data-czek-settings] [data-main] { margin-top: ${HEIGHT}px; }
[data-czek-settings] [data-column] { padding-top: 12px !important; }
/* OpenCode píše padding-left: 0px do style="" na header → bez !important by semafor ležel na Toggle sidebar / New session. */
html:not(.czek-br-open):not(.czek-fc-open) body header { padding-left: var(--czek-tl) !important; padding-right: var(--czek-wc); box-sizing: border-box; }
/* Docked panels span full height to the top edge (no black strip). Reserve chrome so close × sits clear of window buttons. */
[data-czek-br] .br-bar, [data-czek-fc] .fc-bar { height: ${HEIGHT}px !important; flex: 0 0 ${HEIGHT}px !important; box-sizing: border-box; padding-right: calc(var(--czek-wc, 0px) + 10px) !important; -webkit-app-region: drag; }
@media (width < 720px) {
  [data-czek-br] .br-bar, [data-czek-fc] .fc-bar { padding-left: calc(var(--czek-tl, 0px) + 10px) !important; }
}
[data-czek-br] .br-bar :is(button, input), [data-czek-fc] .fc-bar button { -webkit-app-region: no-drag !important; app-region: no-drag !important; }
`;

/** Vlastní okna appky: tenký pruh nad obsahem, za který se okno táhne. */
const APP_FRAME_CSS = `
${DRAG(STRIP)}
body { box-sizing: border-box; padding-top: ${STRIP}px !important; }
`;

module.exports = { HEIGHT, STRIP, on, overlayOf, frameOptions, setOverlay, OC_FRAME_CSS, APP_FRAME_CSS };

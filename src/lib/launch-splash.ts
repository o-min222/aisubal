/**
 * t447u/t449u: the launch splash — 오늘의 한마디 under the app icon while the app opens. Overlay only: the page loads
 * and renders underneath in parallel.
 *
 * Shown once per app session (sessionStorage) on:
 *  - a launch of the installed app (display-mode standalone/fullscreen, iOS home screen), any page but shared deep
 *    links (/card/…, /p/…, /i/…);
 *  - in a browser tab, the first load of /feed (only members get /feed; members opening / are redirected there).
 * Never on in-app navigation: the script only runs when an HTML document is parsed.
 *
 * Two looks:
 *  - 'os' (installed app on Android): a copy of the splash Chrome draws for the WebAPK, so the hand-off is continuous
 *    and the only change is the quote appearing. Chromium's webapp_splash_screen_large layout: background =
 *    manifest background_color (also in dark mode — the manifest has no dark background), the maskable icon as an
 *    Android adaptive icon (central 2/3 of the 128 dp splash bitmap → 85.3 dp, launcher mask), centred 16 dp above
 *    the middle, the manifest name in 24 sp #202124, 48 dp from the bottom. The status bar keeps the manifest
 *    theme_color until the splash goes.
 *  - 'theme' (browser tab, iOS, desktop): same icon and layout on the app's own light/dark background.
 *
 * Timing: on screen from the first paint (no fade-in), at least SPLASH_MIN_MS so the quote can be read, gone once the
 * document has loaded (DOMContentLoaded — the streamed first screen is complete), never longer than SPLASH_MAX_MS,
 * then a SPLASH_FADE_MS fade (none under prefers-reduced-motion). A tap dismisses it.
 */
export const SPLASH_KEY = 'aisubal_launch_splash'
export const SPLASH_MIN_MS = 1200
export const SPLASH_MAX_MS = 2500
export const SPLASH_FADE_MS = 280
/** shared links that open the app on a specific thing: straight to it, no splash */
export const SPLASH_SKIP_RE = /^\/(card|p|i)(\/|$)/

/** must match src/app/manifest.ts */
export const SPLASH_OS = { background: '#f4f4f2', themeColor: '#ffffff', name: 'AI쓰발 — AI 커뮤니티' } as const
/** Chromium webapk res_splash (phone): icon centre offset, title distance from the bottom, ideal splash image, in dp */
export const SPLASH_GEOMETRY = { centerOffset: 16, titleBottom: 48, iconBitmap: 128 } as const
/** an adaptive icon shows 1 / (1 + 2 × 25% inset) of its bitmap */
export const SPLASH_ICON_SIZE = (SPLASH_GEOMETRY.iconBitmap * 2) / 3

/** The AOSP/One UI squircle launcher mask (0..100 path), scaled to `size` px for clip-path: path(). */
export function squirclePath(size: number): string {
  const k = (v: number) => +((v * size) / 100).toFixed(3)
  const [a, b, c, d, e] = [k(50), k(10), k(0), k(90), k(100)]
  return `M${a},${c}C${b},${c} ${c},${b} ${c},${a}C${c},${d} ${b},${e} ${a},${e}C${d},${e} ${e},${d} ${e},${a}C${e},${b} ${d},${c} ${a},${c}Z`
}

/** Critical CSS, inlined in <head> so the splash is complete in the very first paint. */
export function splashCss(): string {
  const s = SPLASH_ICON_SIZE
  const g = SPLASH_GEOMETRY
  const ring = s + 2
  const iconCenter = `calc(50% - ${g.centerOffset}px)`
  return [
    '.launch-splash{display:none}',
    `html[data-splash] .launch-splash{display:block;position:fixed;inset:0;z-index:2147483000;background:${SPLASH_OS.background};opacity:1;transition:opacity ${SPLASH_FADE_MS}ms cubic-bezier(.2,.8,.2,1)}`,
    'html.dark[data-splash-mode="theme"] .launch-splash{background:#0f0f0f}',
    'html[data-splash="out"] .launch-splash{opacity:0;pointer-events:none}',
    'html[data-splash] body{overflow:hidden}',
    `.launch-splash .ls-mark,.launch-splash .ls-ring{position:absolute;left:50%;top:${iconCenter};transform:translate(-50%,-50%)}`,
    `.launch-splash .ls-mark{width:${s.toFixed(3)}px;height:${s.toFixed(3)}px;clip-path:path('${squirclePath(s)}')}`,
    // dark theme only: a hairline so the near-black icon doesn't vanish into the background
    `.launch-splash .ls-ring{display:none;width:${ring.toFixed(3)}px;height:${ring.toFixed(3)}px;background:#2c2c2c;clip-path:path('${squirclePath(ring)}')}`,
    'html.dark[data-splash-mode="theme"] .launch-splash .ls-ring{display:block}',
    `.launch-splash .ls-quote{position:absolute;left:0;right:0;top:calc(50% - ${g.centerOffset}px + ${(s / 2).toFixed(3)}px + 30px);margin:0 auto;padding:0 32px;max-width:26rem;text-align:center}`,
    '.launch-splash .ls-label{font-size:11px;letter-spacing:.04em;color:#9a9a9a;margin-bottom:8px}',
    '.launch-splash .ls-text{margin:0;font-size:14px;line-height:1.65;color:#666;text-wrap:balance;word-break:keep-all}',
    '.launch-splash .ls-by{margin:6px 0 0;font-size:12px;color:#8a8a8a}',
    'html.dark[data-splash-mode="theme"] .launch-splash .ls-label{color:#727272}',
    'html.dark[data-splash-mode="theme"] .launch-splash .ls-text{color:#9e9e9e}',
    'html.dark[data-splash-mode="theme"] .launch-splash .ls-by{color:#848484}',
    `.launch-splash .ls-name{display:none;position:absolute;left:0;right:0;bottom:${g.titleBottom}px;margin:0;padding:0 16px;text-align:center;font-family:sans-serif-condensed,"Roboto Condensed",sans-serif;font-size:24px;line-height:1.17;color:#202124;overflow:hidden;-webkit-line-clamp:2;-webkit-box-orient:vertical}`,
    'html[data-splash-mode="os"] .launch-splash .ls-name{display:-webkit-box}',
    '@media (prefers-reduced-motion:reduce){html[data-splash] .launch-splash{transition:none}}',
  ].join('')
}

/**
 * The <head> script. `devForce`: dev builds only — ?splash=1 (look by platform), ?splash=os, ?splash=theme show it
 * regardless of the rules; add "hold" (e.g. ?splash=os-hold) to keep it up for screenshots. Production ships without.
 */
export function splashBootScript(devForce: boolean): string {
  return (
    '(function(){try{var d=document.documentElement,l=location,p=l.pathname,q=l.search,n=navigator;' +
    (devForce
      ? "var fm=/[?&]splash=([a-z1-]+)/.exec(q),f=!!fm,fv=fm?fm[1]:'',h=fv.indexOf('hold')>=0;"
      : "var f=false,fv='',h=false;") +
    "var m=function(x){return window.matchMedia&&window.matchMedia(x).matches};" +
    "var sa=m('(display-mode: standalone)')||m('(display-mode: fullscreen)')||n.standalone===true;" +
    `var ok=f||(!${SPLASH_SKIP_RE.toString()}.test(p)&&(sa||p==='/feed'));` +
    'if(!ok)return;' +
    `if(!f){try{if(sessionStorage.getItem('${SPLASH_KEY}'))return;sessionStorage.setItem('${SPLASH_KEY}','1')}catch(e){}}` +
    "var os=fv.indexOf('os')===0||(fv.indexOf('theme')!==0&&sa&&/Android/i.test(n.userAgent));" +
    "d.setAttribute('data-splash','');d.setAttribute('data-splash-mode',os?'os':'theme');" +
    // the OS splash's status bar is the manifest theme_color; keep it until we go
    "var tc=document.querySelector('meta[name=\"theme-color\"]:not([media])'),tv=tc&&tc.getAttribute('content');" +
    `if(os&&tc)tc.setAttribute('content','${SPLASH_OS.themeColor}');` +
    'if(h)return;' +
    'var t0=performance.now(),done=false;' +
    "var hide=function(){if(done)return;done=true;d.setAttribute('data-splash','out');" +
    "if(os&&tc){var k=d.classList.contains('dark');tc.setAttribute('content',k?'#0f0f0f':(tv||'#f7f7f7'))}" +
    `setTimeout(function(){d.removeAttribute('data-splash');d.removeAttribute('data-splash-mode')},${SPLASH_FADE_MS + 40})};` +
    `var ready=function(){setTimeout(hide,Math.max(0,${SPLASH_MIN_MS}-(performance.now()-t0)))};` +
    `setTimeout(hide,${SPLASH_MAX_MS});` +
    "if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready);else ready();" +
    "document.addEventListener('pointerdown',function(e){if(e.target&&e.target.closest&&e.target.closest('.launch-splash'))hide()},true)" +
    '}catch(e){}})()'
  )
}

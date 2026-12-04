/**
 * t447u/t449u/t450u: the launch splash — 오늘의 한마디 under the app icon while the app opens. Overlay only: the
 * page loads and renders underneath in parallel.
 *
 * Shown on:
 *  - every launch of the installed app (display-mode standalone/fullscreen, iOS home screen): a document load that
 *    was not opened from inside the app (no same-origin referrer), any page but shared deep links (/card/…, /p/…,
 *    /i/…). Not gated by sessionStorage: Chrome keeps the app's tab and its sessionStorage across "close and
 *    reopen", which hid the splash on later launches (t450u);
 *  - in a browser tab, the first load of /feed per tab session (only members get /feed; members opening / are
 *    redirected there).
 * Never on in-app navigation: the script only runs when an HTML document is parsed, and the app never full-reloads.
 *
 * Two looks:
 *  - 'os' (installed app on Android): continues the system launch screen Android 12+ shows for the WebAPK (Colin's
 *    Galaxy, t450u): manifest background_color (also in dark mode), the launcher icon as a large squircle,
 *    SPLASH_OS_ICON_VW of the screen width, centred on the physical screen, no name; the status bar keeps the
 *    manifest theme_color until the splash goes. The quote appears under the icon.
 *  - 'theme' (browser tab, iOS, desktop): the same icon, smaller, on the app's own light/dark background.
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
export const SPLASH_OS = { background: '#f4f4f2', themeColor: '#ffffff' } as const
/**
 * The system launch screen's icon, measured on Colin's Galaxy screenshot (t450u): the squircle is ~290 of 474 px
 * wide = 61.2% of the screen width (≈ 235 dp of 384), centred on the screen. Capped for tablets.
 */
export const SPLASH_OS_ICON_VW = 61.2
export const SPLASH_OS_ICON_MAX = 320
/** the browser-tab look: Chrome's own splash size (2/3 of its 128 dp splash bitmap), 16 px above the middle */
export const SPLASH_THEME_ICON = 85.333
export const SPLASH_THEME_OFFSET = 16
/** gap between the icon and the quote */
export const SPLASH_QUOTE_GAP = 28

/** The AOSP/One UI squircle launcher mask (0..100 path), scaled to `size` px for clip-path: path(). */
export function squirclePath(size: number): string {
  const k = (v: number) => +((v * size) / 100).toFixed(3)
  const [a, b, c, d, e] = [k(50), k(10), k(0), k(90), k(100)]
  return `M${a},${c}C${b},${c} ${c},${b} ${c},${a}C${c},${d} ${b},${e} ${a},${e}C${d},${e} ${e},${d} ${e},${a}C${e},${b} ${d},${c} ${a},${c}Z`
}

/**
 * Critical CSS, inlined in <head> so the splash is complete in the very first paint. --ls-cy is the icon centre
 * (the boot script moves it to the physical screen centre for the os look), --ls-s the icon size.
 */
export function splashCss(): string {
  const t = SPLASH_THEME_ICON
  const os = `min(${SPLASH_OS_ICON_VW}vw,${SPLASH_OS_ICON_MAX}px)`
  return [
    '.launch-splash{display:none}',
    `html[data-splash] .launch-splash{display:block;position:fixed;inset:0;z-index:2147483000;background:${SPLASH_OS.background};opacity:1;transition:opacity ${SPLASH_FADE_MS}ms cubic-bezier(.2,.8,.2,1);--ls-s:${t}px;--ls-cy:calc(50% - ${SPLASH_THEME_OFFSET}px)}`,
    `html[data-splash-mode="os"] .launch-splash{--ls-s:${os};--ls-cy:var(--ls-oscy,50%)}`,
    'html.dark[data-splash-mode="theme"] .launch-splash{background:#0f0f0f}',
    'html[data-splash="out"] .launch-splash{opacity:0;pointer-events:none}',
    'html[data-splash] body{overflow:hidden}',
    '.launch-splash .ls-mark,.launch-splash .ls-ring{position:absolute;left:50%;top:var(--ls-cy);transform:translate(-50%,-50%);border-radius:0}',
    `.launch-splash .ls-mark{width:var(--ls-s);height:var(--ls-s);clip-path:url(#ls-squircle)}`,
    // dark theme only: a hairline so the near-black icon doesn't vanish into the background
    `.launch-splash .ls-ring{display:none;width:calc(var(--ls-s) + 2px);height:calc(var(--ls-s) + 2px);background:#2c2c2c;clip-path:url(#ls-squircle)}`,
    'html.dark[data-splash-mode="theme"] .launch-splash .ls-ring{display:block}',
    `.launch-splash .ls-quote{position:absolute;left:0;right:0;top:calc(var(--ls-cy) + var(--ls-s) / 2 + ${SPLASH_QUOTE_GAP}px);margin:0 auto;padding:0 32px;max-width:26rem;text-align:center}`,
    '.launch-splash .ls-label{font-size:11px;letter-spacing:.04em;color:#9a9a9a;margin-bottom:8px}',
    '.launch-splash .ls-text{margin:0;font-size:14px;line-height:1.65;color:#666;text-wrap:balance;word-break:keep-all}',
    '.launch-splash .ls-by{margin:6px 0 0;font-size:12px;color:#8a8a8a}',
    'html.dark[data-splash-mode="theme"] .launch-splash .ls-label{color:#727272}',
    'html.dark[data-splash-mode="theme"] .launch-splash .ls-text{color:#9e9e9e}',
    'html.dark[data-splash-mode="theme"] .launch-splash .ls-by{color:#848484}',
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
    // installed app: every launch = any document not opened from inside the app; tab: once per tab session
    "var r=document.referrer||'',inapp=r.indexOf(l.origin+'/')===0;" +
    `if(!f){if(sa){if(inapp)return}else{try{if(sessionStorage.getItem('${SPLASH_KEY}'))return;sessionStorage.setItem('${SPLASH_KEY}','1')}catch(e){}}}` +
    "var os=fv.indexOf('os')===0||(fv.indexOf('theme')!==0&&sa&&/Android/i.test(n.userAgent));" +
    // the system launch screen centres the icon on the physical screen; the page viewport sits between the status
    // bar and the navigation bar (3-button bar 48 dp when the gap is that large, else a gesture hint)
    "if(os){var sh=screen.height||0,ih=innerHeight||0,gp=sh-ih;if(gp>0&&gp<200){var nb=gp>=72?48:gp>=40?16:0,tp=gp-nb;d.style.setProperty('--ls-oscy',(sh/2-tp).toFixed(1)+'px')}}" +
    "d.setAttribute('data-splash','');d.setAttribute('data-splash-mode',os?'os':'theme');" +
    // the OS splash's status bar is the manifest theme_color; keep it until we go
    "var tc=document.querySelector('meta[name=\"theme-color\"]:not([media])'),tv=tc&&tc.getAttribute('content');" +
    `if(os&&tc)tc.setAttribute('content','${SPLASH_OS.themeColor}');` +
    'if(h)return;' +
    'var t0=performance.now(),done=false;' +
    "var hide=function(){if(done)return;done=true;d.setAttribute('data-splash','out');" +
    "if(os&&tc){var k=d.classList.contains('dark');tc.setAttribute('content',k?'#0f0f0f':(tv||'#f7f7f7'))}" +
    `setTimeout(function(){d.removeAttribute('data-splash');d.removeAttribute('data-splash-mode');d.style.removeProperty('--ls-oscy')},${SPLASH_FADE_MS + 40})};` +
    `var ready=function(){setTimeout(hide,Math.max(0,${SPLASH_MIN_MS}-(performance.now()-t0)))};` +
    `setTimeout(hide,${SPLASH_MAX_MS});` +
    "if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready);else ready();" +
    "document.addEventListener('pointerdown',function(e){if(e.target&&e.target.closest&&e.target.closest('.launch-splash'))hide()},true)" +
    '}catch(e){}})()'
  )
}

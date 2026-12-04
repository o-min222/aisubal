/**
 * t447u: the launch splash — our own copy of the installed app's OS splash (manifest background + the app icon),
 * with 오늘의 한마디 under the icon. It is an overlay only: the page loads and renders underneath in parallel.
 *
 * Shown once per app session (sessionStorage) on:
 *  - a launch of the installed app (display-mode standalone/fullscreen, iOS home screen), any page but shared deep
 *    links (/card/…, /p/…, /i/…);
 *  - in a browser tab, the first load of /feed (only members get /feed; members opening / are redirected there).
 * Never on in-app navigation: this script only runs when an HTML document is parsed.
 *
 * Timing: visible at least SPLASH_MIN_MS so the quote can be read, gone once the document has finished loading
 * (DOMContentLoaded — the streamed first screen is complete), and never longer than SPLASH_MAX_MS. A tap dismisses it.
 * prefers-reduced-motion: same timing, no fade (CSS).
 */
export const SPLASH_KEY = 'aisubal_launch_splash'
export const SPLASH_MIN_MS = 1200
export const SPLASH_MAX_MS = 2500
export const SPLASH_FADE_MS = 280
/** shared links that open the app on a specific thing: straight to it, no splash */
export const SPLASH_SKIP_RE = /^\/(card|p|i)(\/|$)/

/**
 * The <head> script. `devForce`: dev builds only — ?splash=1 shows it regardless of the rules, ?splash=hold also
 * keeps it up (for screenshots). Production builds ship without the flag.
 */
export function splashBootScript(devForce: boolean): string {
  return (
    '(function(){try{var d=document.documentElement,l=location,p=l.pathname,q=l.search;' +
    (devForce ? "var f=/[?&]splash=(1|hold)/.test(q),h=/[?&]splash=hold/.test(q);" : 'var f=false,h=false;') +
    "var m=function(x){return window.matchMedia&&window.matchMedia(x).matches};" +
    "var sa=m('(display-mode: standalone)')||m('(display-mode: fullscreen)')||navigator.standalone===true;" +
    `var ok=f||(!${SPLASH_SKIP_RE.toString()}.test(p)&&(sa||p==='/feed'));` +
    'if(!ok)return;' +
    `if(!f){try{if(sessionStorage.getItem('${SPLASH_KEY}'))return;sessionStorage.setItem('${SPLASH_KEY}','1')}catch(e){}}` +
    "d.setAttribute('data-splash','');window.__aisubalSplashAt=performance.now();" +
    'if(h)return;' +
    'var t0=performance.now(),done=false;' +
    `var hide=function(){if(done)return;done=true;d.setAttribute('data-splash','out');setTimeout(function(){d.removeAttribute('data-splash')},${SPLASH_FADE_MS + 40})};` +
    `var ready=function(){setTimeout(hide,Math.max(0,${SPLASH_MIN_MS}-(performance.now()-t0)))};` +
    `setTimeout(hide,${SPLASH_MAX_MS});` +
    "if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready);else ready();" +
    "document.addEventListener('pointerdown',function(e){if(e.target&&e.target.closest&&e.target.closest('.launch-splash'))hide()},true)" +
    '}catch(e){}})()'
  )
}

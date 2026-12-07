// The page's language and theme, applied BEFORE the first paint (no flash of the wrong theme).
// A file, not an inline script, so the page runs under a Content Security Policy without
// 'unsafe-inline' (see the security guide). Loaded as a classic, blocking script from <head>.
//
// The colour scheme follows ONE rule, the same as libs/mateu colorScheme.ts (corpus
// conformance/client/color-scheme.json) — keep the two in step: the user's stored choice
// (localStorage['mateu-theme']) > the app's default (<meta name="mateu-color-scheme">, written by
// the server from @App(defaultColorScheme), and kept by the app shell) > the device's preference.
// A change of the device's preference repaints only while nothing but the device decides.
(function () {
  // the page language: the browser's until the app shell says the server's (AppDto.locale)
  if (!document.documentElement.lang) document.documentElement.lang = navigator.language || 'en';
  function schemeOf(value) {
    return value === 'light' || value === 'dark' ? value : null;
  }
  function stored() {
    try { return schemeOf(localStorage.getItem('mateu-theme')); } catch (e) { return null; /* storage blocked */ }
  }
  function appDefault() {
    var meta = document.querySelector('meta[name="mateu-color-scheme"]');
    return meta ? schemeOf(meta.getAttribute('content')) : null;
  }
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  document.documentElement.setAttribute('theme',
    stored() || appDefault() || (media && media.matches ? 'dark' : 'light'));
  if (media) {
    media.addEventListener('change', function (e) {
      if (!stored() && !appDefault()) {
        document.documentElement.setAttribute('theme', e.matches ? 'dark' : 'light');
      }
    });
  }
})();

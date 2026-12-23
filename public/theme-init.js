/* Applies the stored theme before first paint to avoid a flash of the wrong theme.
   Kept as an external classic script so it works under a strict Content-Security-Policy. */
(function () {
  var theme = 'system'
  var motion = 'system'
  try {
    var raw = window.localStorage.getItem('mailtrace.settings.v1')
    if (raw) {
      var parsed = JSON.parse(raw)
      if (parsed && (parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system')) theme = parsed.theme
      if (parsed && (parsed.motion === 'reduce' || parsed.motion === 'full')) motion = parsed.motion
    }
  } catch {
    /* Storage unavailable or invalid: fall back to the system theme. */
  }
  var dark = theme === 'dark' || (theme === 'system' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
  var root = document.documentElement
  var resolved = dark ? 'dark' : 'light'
  root.setAttribute('data-theme', resolved)
  root.setAttribute('data-theme-preference', theme)
  root.style.colorScheme = resolved
  if (motion !== 'system') root.setAttribute('data-motion', motion)
  var meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', dark ? '#0a1020' : '#0f172a')
})()

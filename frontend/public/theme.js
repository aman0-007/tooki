// Runs before the first paint so the page never flashes the wrong theme. A separate file so the
// content security policy can forbid inline scripts.
try {
  var t = localStorage.getItem('theme')
  document.documentElement.classList.toggle('dark', t ? t === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches)
} catch { /* storage is blocked: stay light */ }

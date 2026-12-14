// O IndexedDB guarda a preferência. Esta cópia evita piscar o tema errado na abertura.
const key = 'alphilla-contador.theme'
let initial = 'dark'
try {
  if (localStorage.getItem(key) === 'light') initial = 'light'
} catch { /* A cópia é opcional. */ }

export function applyTheme(theme) {
  const root = document.documentElement
  if (root.dataset.theme === theme) return
  root.dataset.theme = theme
  document.querySelector('meta[name="color-scheme"]').content = theme
  document.querySelector('meta[name="theme-color"]').content = theme === 'light' ? '#edf1f4' : '#121212'
  for (const button of document.querySelectorAll('[data-theme-choice]')) {
    button.setAttribute('aria-pressed', String(button.dataset.themeChoice === theme))
  }
  if (initial !== theme) {
    try { localStorage.setItem(key, theme) } catch { /* Reserva no IndexedDB. */ }
    initial = theme
  }
}

applyTheme(initial)

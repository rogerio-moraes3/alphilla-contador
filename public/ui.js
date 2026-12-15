const currency = new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'})
export const money = cents => currency.format(cents / 100)
export const brDate = iso => iso.split('-').reverse().join('/')
export function parseMoney(str) {
  let raw = String(str).trim().replace(/^R\$\s*/, '')
  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(raw)) raw = raw.replaceAll('.', '')
  const parts = /^(\d+)(?:[,.](\d{1,2}))?$/.exec(raw)
  if (!parts) return null
  const value = Number(parts[1]) * 100 + Number((parts[2] || '').padEnd(2,'0'))
  return value <= 999999999 ? value : null
}
const entities = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}
export const escapeHTML = str => String(str).replace(/[&<>"']/g, c => entities[c])
export const $ = id => document.getElementById(id)
const shapes = {
  about:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>',
  challenge:'<path d="M5 21V4l14 4-14 5"/>',
  records:'<path d="m12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"/>',
  challenge:'<path d="M5 22V3q4-3 8 0t7 0v11q-4 3-7 0t-8 0"/>',
  shifts:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  account:'<circle cx="12" cy="8" r="4"/><path d="M4 21a8 7 0 0 1 16 0"/>',
  light:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  dark:'<path d="M20.8 14A9 9 0 0 1 10 3.2 9 9 0 1 0 20.8 14Z"/>',
  help:'<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 3q-1 .5-1 2m0 3h.01"/>',
  profile:'<rect x="3" y="7" width="18" height="14" rx="3"/><path d="M8 7V4h8v3M3 12h18m-9 0v3"/>',
  gear:'<path d="M9.8 2.5h4.4l.8 2.4 2.3 1.3 2.5-.4 2.1 3.8-1.7 1.9v2.3l1.3 1.7-2.1 3.5-2.4-.5-2.1 1.2-.8 2.2H9.9l-.8-2.2L7 18.5l-2.4.5-2.1-3.5 1.3-1.7v-2.3L2.1 9.6l2.1-3.8 2.5.4L9 4.9z"/><circle cx="12" cy="12" r="3"/>',
  goals:'<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  history:'<path d="M3 11a9 9 0 1 1 2.5 7.5M3 5.5V11h5.5M12 7v5l3 2"/>',
  editor:'<path d="M4 16 17 3a2 2 0 0 1 3 3L7 19l-4 1zm10-10 4 4M12 21h9"/>',
  platforms:'<path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>',
  backup:'<path d="M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  back:'<path d="M20 12H4m7-7-7 7 7 7"/>',
  next:'<path d="m10 6 6 6-6 6"/>',
  plus:'<path d="M4 12h16M12 4v16"/>',minus:'<path d="M4 12h16"/>'
}
export function icon(name) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${shapes[name]||shapes.help}</svg>`
}

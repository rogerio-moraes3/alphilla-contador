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
  gear:'<path d="M10 2h4l.6 2.5 2 .9 2.3-1.3 2.8 3-1.4 2.3.8 2 2.1.6v3.7l-2.4.6-.9 2 1.2 2.1-2.9 2.7-2.1-1.3-2 .7-.6 2.2h-4l-.6-2.5-2-.9-2.3 1.3-2.8-2.9 1.3-2.2-.8-2L.3 15v-3.8l2.4-.7.9-2L2.4 6.4l2.9-2.7L7.5 5l2-.8Z" transform="translate(2 .5) scale(.85)"/><circle cx="12" cy="12" r="3.6"/>',
  up:'<path d="M4 17l6-6 4 4 7-8m-7 0h7v7"/>',
  down:'<path d="M4 7l6 6 4-4 7 8m-7 0h7v-7"/>',
  wallet:'<path d="M20 8H5a2 2 0 0 1-.5-4L17 2v6M3 6v13a2 2 0 0 0 2 2h15v-5m0-8v4m1 0h-5a2 2 0 0 0 0 4h5Z"/>',
  goals:'<circle cx="12" cy="12" r="9.5"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  history:'<path d="M3 11a9 9 0 1 1 2.5 7.5M3 5.5V11h5.5M12 7v5l3 2"/>',
  editor:'<path d="M4 16 17 3a2 2 0 0 1 3 3L7 19l-4 1zm10-10 4 4M12 21h9"/>',
  platforms:'<path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>',
  backup:'<path d="M12 3v13m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  back:'<path d="M20 12H4m7-7-7 7 7 7"/>',
  next:'<path d="m10 6 6 6-6 6"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>',
  plus:'<path d="M4 12h16M12 4v16"/>',minus:'<path d="M4 12h16"/>'
}
export function icon(name) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${shapes[name]}</svg>`
}

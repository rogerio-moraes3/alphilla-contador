// Esta chave de desenvolvimento só existe no HTML do simulador em loopback.
export const cloud=typeof document!=='undefined' && !!document.querySelector('meta[name="alphilla-preview"]')
export const enabled = cloud || typeof document !== 'undefined' &&
  ['127.0.0.1','localhost','[::1]'].includes(location.hostname) &&
  !!document.querySelector('meta[name="alphilla-dev"][content="local"]')
let gate
export const premium = () => enabled && !!gate?.premium()
export async function initAccess() {
  if (!enabled || gate) return
  gate = await import('./lease.js')
  await gate.start()
}
export const canWrite = () => !enabled || !!gate?.writable()
export const statusLabel = () => enabled ? gate?.label() ?? 'Somente leitura' : ''

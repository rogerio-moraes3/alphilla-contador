// Simulador sob controle dos testes. Nunca abre conexão de rede e nunca recebe credenciais.
import { createHmac, randomUUID, randomBytes, timingSafeEqual } from 'node:crypto'

export function fakeProvider(db) {
  const secret = randomBytes(32)
  const mac = text => createHmac('sha256',secret).update(text).digest()
  db.exec('CREATE TABLE IF NOT EXISTS fixture_orders (id TEXT PRIMARY KEY, original_ref TEXT UNIQUE, body TEXT NOT NULL)')
  const lookup = id => {
    const row = db.prepare('SELECT body FROM fixture_orders WHERE id=?').get(id)
    return row && JSON.parse(row.body)
  }
  // A simulação cria um snapshot canônico e um aviso autenticado contendo apenas identificadores.
  // Os overrides de teste permitem reproduzir divergências sem expor uma rota de alteração de preço.
  function capture(reference, status, time, overrides = {}) {
    const row = db.prepare('SELECT * FROM intents WHERE reference=?').get(reference)
    if (!row) throw Error('Pedido fictício inexistente')
    const old = db.prepare('SELECT id FROM fixture_orders WHERE original_ref=?').get(reference)
    const order_id = old?.id ?? randomUUID()
    const amount = { BASIC_DIRECT:1990, PREMIUM_POPUP:2490, PREMIUM_DIRECT:2990, BASIC_TO_PREMIUM:1000 }[row.route]
    const paid_at = status === 'approved' ? (lookup(order_id)?.paid_at ?? time) : null
    const canonical = { account:row.account, merchant:'fixture-merchant', product:'alphilla-contador',
      currency:'BRL', amount, sku:row.route, reference, status, paid_at, ...overrides, order_id }
    db.prepare(`INSERT INTO fixture_orders VALUES (?,?,?)
      ON CONFLICT(id) DO UPDATE SET body=excluded.body`).run(order_id,reference,JSON.stringify(canonical))
    const raw = JSON.stringify({id:randomUUID(),order_id,reference})
    return {raw,signature:mac(raw).toString('hex')}
  }
  function verify(envelope) {
    if (typeof envelope?.raw !== 'string' || typeof envelope.signature !== 'string'
      || !/^[a-f0-9]{64}$/.test(envelope.signature)) return null
    return timingSafeEqual(mac(envelope.raw),Buffer.from(envelope.signature,'hex')) ? JSON.parse(envelope.raw) : null
  }
  return {lookup, capture, verify}
}

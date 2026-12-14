import { test } from 'node:test'
import assert from 'node:assert/strict'
import { periodBounds, summarize } from '../public/history.js'

test('Dia e intervalo inclusivo, com recusa de datas inválidas e períodos invertidos', () => {
  assert.deepEqual(periodBounds('day', '2026-11-11'), ['2026-11-11', '2026-11-11'])
  assert.deepEqual(periodBounds('custom', '2024-02-29', '2026-12-31'), ['2024-02-29', '2026-12-31'])
  assert.equal(periodBounds('custom', '2026-02-01', '2026-01-01'), null)
  assert.equal(periodBounds('day', '2026-02-29'), null)
  assert.equal(periodBounds('day', ''), null)
})

test('Semana de segunda a domingo, inclusive na mudança de ano e de horário de verão', () => {
  for (const day of ['2024-12-30', '2025-01-01', '2025-01-05']) {
    assert.deepEqual(periodBounds('week', day), ['2024-12-30', '2025-01-05'])
  }
  assert.deepEqual(periodBounds('week', '2018-11-04'), ['2018-10-29', '2018-11-04'])
  assert.deepEqual(periodBounds('week', '2026-12-14'), ['2026-12-14', '2026-12-20'])
})

test('Mês, ano, ano bissexto e consulta de anos anteriores', () => {
  assert.deepEqual(periodBounds('month', '2024-02-28'), ['2024-02-01', '2024-02-29'])
  assert.deepEqual(periodBounds('month', '2025-02-01'), ['2025-02-01', '2025-02-28'])
  assert.deepEqual(periodBounds('month', '2026-12-31'), ['2026-12-01', '2026-12-31'])
  assert.deepEqual(periodBounds('year', '2017-07-01'), ['2017-01-01', '2017-12-31'])
})

const date = '2026-01-01', next = '2026-01-02'
const data = {
  entries: [
    { date, type: 'ride', platform: '99', amount: null },
    { date, type: 'ride', platform: 'Uber', amount: 0 },
    { date, type: 'ride', platform: 'Particular', amount: 1300 },
    { date, type: 'expense', description: 'Combustível', amount: 1050 },
    { date: next, type: 'ride', platform: 'inDrive', amount: 1251 },
    { date: next, type: 'expense', description: 'LAVAGEM', amount: 5200 },
    { date: '2026-01-03', type: 'expense', description: 'Combustível e CAFÉ', amount: 4550 }
  ],
  goals: [
    { date, goalType: 'rides', rides: 3, revenue: 9000 },
    { date: next, goalType: 'revenue', rides: 40, revenue: 1250 }
  ]
}

test('Contagens, ticket, metas históricas e dias trabalhados com corrida', () => {
  const stats = summarize(data)
  assert.deepEqual(stats.all, { rides: 4, revenue: 2551, expenses: 10800 })
  assert.deepEqual(stats.worked, { rides: 4, revenue: 2551, expenses: 6250 })
  assert.equal(stats.complete.size, 2)
  assert.equal(stats.ticket, 850)
  assert.equal(stats.missing, 1)
  assert.equal(stats.reached, 2)
  assert.equal(stats.platforms.Particular.revenue, 1300)
  assert.equal(stats.platforms.inDrive.rides, 1)
})

test('Pesquisa ignora acentos e caixa. Filtros preservam o retrato da meta de cada dia', () => {
  const filtered = summarize(data, { type: 'expense', search: '  COMBUSTIVEL  ' })
  assert.equal(filtered.rows.length, 2)
  assert.equal(filtered.all.expenses, 5600)
  assert.equal(filtered.worked.expenses, 1050)
  assert.equal(filtered.reached, 2)
  assert.equal(filtered.ticket, null)
  assert.equal(summarize(data, { search: 'cafe' }).all.expenses, 4550)
  assert.equal(summarize(data, { platform: 'Particular' }).all.revenue, 1300)
  assert.equal(summarize(data, { type: 'ride' }).rows.length, 4)
  assert.equal(summarize(data, { platform: '99' }).ticket, null)
  assert.equal(summarize(data, { platform: 'Uber' }).ticket, 0)
  assert.equal(summarize({ entries: [], goals: [] }).reached, 0)
})

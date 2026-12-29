import test from 'node:test'
import assert from 'node:assert/strict'
import { isStatusConflict } from '../src/services/statusConflict.js'

const count = pending => pending.filter(isStatusConflict).length
const legacy = 'Статус змінився в іншій вкладці.'

test('Офлайн-зміна потрапляє в чергу без конфлікту', () => {
  assert.equal(count([]), 0)
  assert.equal(count([{ issue: null }, { status: 'done', version: 0 }]), 0)
})

test('Лічильник враховує числовий 409, код має пріоритет над текстом', () => {
  assert.equal(isStatusConflict({ issueStatus: 409 }), true)
  assert.equal(isStatusConflict({ issueStatus: 404, issue: legacy }), false)
  assert.equal(isStatusConflict({ issueStatus: '409' }), false)
})

test('Старий текст і числовий формат попередньої дошки розпізнаються', () => {
  assert.equal(isStatusConflict({ issue: legacy }), true)
  assert.equal(isStatusConflict({ issue: 409 }), true)
  assert.equal(isStatusConflict({ issue: 404 }), false)
  assert.equal(isStatusConflict({ issue: 'Завдання недоступне.' }), false)
})

test('Два послідовні рішення знижують кількість конфліктів до нуля', () => {
  const pending = [
    { taskId: 1, issueStatus: 409 },
    { taskId: 2, issue: legacy },
    { taskId: 3, issueStatus: 404 },
  ]
  assert.equal(count(pending), 2)
  const remaining = pending.filter(edit => edit.taskId !== 1)
  assert.equal(count(remaining), 1)
  const after = remaining.filter(edit => edit.taskId !== 2)
  assert.equal(after.length, 1)
  assert.equal(count(after), 0)
})

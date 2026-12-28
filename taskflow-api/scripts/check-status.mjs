import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'

const base = 'http://127.0.0.1:8787/api'
const suffix = randomBytes(7).toString('hex')
const password = randomBytes(24).toString('hex')
async function request(name, path, expected, token, method = 'GET', body) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  })
  assert.equal(response.status, expected, name)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  console.log(name, response.status)
  return response.json()
}

const register = label => request('Акаунт ' + label, '/auth/register', 201, null, 'POST',
  { email: label + '-' + suffix + '@example.test', password })
const { token: a } = await register('a')
const { token: b } = await register('b')
const { id, status_version } = await request('Нова картка', '/tasks', 201, a, 'POST', { title: 'Перевірити версію' })
assert.equal(status_version, 0)
const path = '/tasks/' + id
const patch = (name, status, version, code, token = a) =>
  request(name, path + '/status', code, token, 'PATCH', { status, version })
async function verify(status, version) {
  const row = await request('Контрольний GET v' + version, path, 200, a)
  assert.equal(row.status, status)
  assert.equal(row.status_version, version)
}
await patch('1. Перша зміна', 'in_progress', 0, 200)
await verify('in_progress', 1)
await patch('2. Повтор успішної дії', 'in_progress', 0, 200)
await verify('in_progress', 1)
await patch('3. Конфлікт', 'done', 0, 409)
await verify('in_progress', 1)
await patch('4. Чужий власник', 'todo', 1, 404, b)
await patch('5. Некоректний статус', 'invalid', 1, 400)
await patch('6. Некоректна версія', 'done', -1, 400)
await patch('7. Немає сесії', 'done', 1, 401, null)
await request('8. Неправильний метод', path + '/status', 405, a)
const data = { title: 'Змінений опис', status: 'in_progress', description: 'Тест' }
await request('9. PUT без зміни статусу', path, 200, a, 'PUT', data)
await verify('in_progress', 1)
await request('10. PUT зі зміною статусу', path, 200, a, 'PUT', { ...data, status: 'done' })
await verify('done', 2)
await request('Видалення тестового запису', path, 200, a, 'DELETE')
await patch('11. Видалена картка', 'todo', 2, 404)
for (const token of [a, b]) await request('Завершення сесії', '/auth/logout', 200, token, 'POST')
console.log('Перевірено 11 сценаріїв зміни статусу.')

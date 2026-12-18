import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'

const base = process.env.TASKFLOW_TEST_API || 'http://localhost:8787/api'
if (!['localhost', '127.0.0.1', '[::1]'].includes(new URL(base).hostname)) {
  throw new Error('Запускайте інтеграційні тести на локальному API.')
}
const suffix = randomBytes(5).toString('hex')
const password = randomBytes(20).toString('hex')
const account = name => ({ email: `test-${name}-${suffix}@example.test`, password })

async function request(label, route, status, method = 'GET', data, token) {
  const response = await fetch(base + route, {
    method,
    headers: {
      ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(data === undefined ? {} : { body: JSON.stringify(data) }),
  })
  assert.equal(response.status, status, label)
  assert.equal(response.headers.get('Cache-Control'), 'no-store')
  console.log(status, label)
  return response.json()
}

const a = await request('1. Реєстрація A', '/auth/register', 201, 'POST', account('a'))
await request('2. Дублікат', '/auth/register', 409, 'POST', account('a'))
await request('3. Невірний пароль', '/auth/login', 401, 'POST', { ...account('a'), password: randomBytes(20).toString('hex') })
const login = await request('4. Вхід A', '/auth/login', 200, 'POST', account('a'))
await request('5. Без токена', '/tasks', 401)
const me = await request('6. Сесія A', '/auth/me', 200, 'GET', undefined, login.token)
assert.equal(me.email, account('a').email)
const b = await request('Реєстрація B', '/auth/register', 201, 'POST', account('b'))
const project = await request('7a. Проєкт A', '/projects', 201, 'POST', { name: 'Проєкт A', owner_id: b.user.id }, login.token)
assert.equal(project.owner_id, a.user.id)
const taskData = { title: 'Завдання A', status: 'todo', priority: 'medium', projectId: project.id, owner_id: b.user.id }
const task = await request('7b. Завдання A', '/tasks', 201, 'POST', taskData, login.token)
assert.equal(task.owner_id, a.user.id)
const taskPath = `/tasks/${task.id}`
assert.deepEqual(await request('8. Список B', '/tasks', 200, 'GET', undefined, b.token), [])
await request('9. Читання чужого', taskPath, 404, 'GET', undefined, b.token)
await request('10. Зміна чужого', taskPath, 404, 'PUT', taskData, b.token)
await request('11. Видалення чужого', taskPath, 404, 'DELETE', undefined, b.token)
await request('12. Чужий проєкт', '/tasks', 404, 'POST', taskData, b.token)
const updated = await request('13. Зміна власного', taskPath, 200, 'PUT', { ...taskData, status: 'done', priority: 'high' }, login.token)
assert.equal(updated.owner_id, a.user.id)
assert.equal(updated.priority, 'high')
await request('14. Непорожній проєкт', `/projects/${project.id}`, 409, 'DELETE', undefined, login.token)
await request('15. Вихід A', '/auth/logout', 200, 'POST', undefined, login.token)
await request('16. Старий токен', '/auth/me', 401, 'GET', undefined, login.token)
await request('17. Вигаданий токен', '/tasks', 401, 'GET', undefined, randomBytes(32).toString('hex'))
await request('Видалення власного завдання', taskPath, 200, 'DELETE', undefined, a.token)
await request('Видалення порожнього проєкту', `/projects/${project.id}`, 200, 'DELETE', undefined, a.token)
await request('Вихід обох акаунтів A', '/auth/logout', 200, 'POST', undefined, a.token)
await request('Вихід B', '/auth/logout', 200, 'POST', undefined, b.token)
console.log('Усі 17 сценаріїв пройдено.')

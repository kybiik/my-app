import { hasD1Access } from './demo-access.js'

const statuses = ['todo', 'in_progress', 'done']
const priorities = ['low', 'medium', 'high']
const origins = new Set([
  'http://localhost:5173', 'http://127.0.0.1:5173', 'http://[::1]:5173',
  'https://taskflow-demo.vadimchubar-bin.workers.dev',
])
const resources = {
  projects: ['name', 'description'],
  tasks: ['title', 'description', 'status', 'priority', 'projectId'],
}

class ApiError extends Error {
  constructor(status, message, headers) {
    super(message)
    this.status = status
    this.headers = headers
  }
}

function text(value, label, max, required = false) {
  if (typeof value !== 'string') throw new ApiError(400, `${label}: очікується текст.`)
  const trimmed = value.trim()
  if ((required && !trimmed) || trimmed.length > max) {
    throw new ApiError(400, `${label}: неприпустима довжина.`)
  }
  return trimmed
}

async function readBody(request) {
  const type = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
  if (type !== 'application/json') throw new ApiError(415, 'Очікується application/json.')
  const input = await request.json().catch(() => { throw new ApiError(400, 'Некоректний JSON.') })
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new ApiError(400, 'Очікується JSON-об’єкт.')
  }
  return input
}

async function validate(db, resource, input) {
  const description = text(input.description ?? '', 'Опис', 2000)
  if (resource === 'projects') return { name: text(input.name, 'Назва', 100, true), description }

  const title = text(input.title, 'Назва', 150, true)
  const status = input.status ?? 'todo'
  const priority = input.priority ?? 'medium'
  if (!statuses.includes(status)) throw new ApiError(400, 'Недопустимий статус.')
  if (!priorities.includes(priority)) throw new ApiError(400, 'Недопустимий пріоритет.')
  const projectId = input.projectId ?? null
  if (projectId !== null) {
    const id = text(projectId, 'Проєкт', 36, true)
    const project = await db.prepare('SELECT id FROM projects WHERE id = ?').bind(id).first()
    if (!project || id !== projectId) throw new ApiError(400, 'Проєкт не знайдено.')
  }
  return { title, description, status, priority, projectId }
}

function integer(params, key, fallback, min, max) {
  const value = params.get(key)
  if (value === null) return fallback
  const number = Number(value)
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(number) || number < min || number > max) {
    throw new ApiError(400, `${key}: очікується ціле число від ${min} до ${max}.`)
  }
  return number
}

async function listTasks(db, params) {
  const where = []
  const values = []
  const status = params.get('status')
  if (status !== null) {
    if (!statuses.includes(status)) throw new ApiError(400, 'Недопустимий статус фільтра.')
    where.push('status = ?')
    values.push(status)
  }
  const q = text(params.get('q') ?? '', 'Пошук', 150)
  if (q) {
    where.push("title LIKE ? ESCAPE '!' ")
    values.push(`%${q.replace(/[!%_]/g, '!$&')}%`)
  }
  const limit = integer(params, 'limit', 100, 1, 100)
  const offset = integer(params, 'offset', 0, 0, 10000)
  const filter = where.length ? ` WHERE ${where.join(' AND ')}` : ''
  const result = await db.prepare(`SELECT * FROM tasks${filter} ORDER BY createdAt DESC, id DESC LIMIT ? OFFSET ?`)
    .bind(...values, limit, offset).all()
  return { data: result.results }
}

async function crud(request, db, resource, id, params, json, headers) {
  const fields = resources[resource]
  const allowed = id ? ['GET', 'PUT', 'DELETE'] : ['GET', 'POST']
  const method = request.method
  if (!allowed.includes(method)) {
    throw new ApiError(405, 'Метод недоступний для цього маршруту.', { Allow: [...allowed, 'OPTIONS'].join(', ') })
  }
  if (method === 'GET') {
    if (!id && resource === 'tasks') return json(await listTasks(db, params))
    if (!id) {
      const { results } = await db.prepare('SELECT * FROM projects ORDER BY createdAt DESC, id DESC').all()
      return json({ data: results })
    }
    const data = await db.prepare(`SELECT * FROM ${resource} WHERE id = ?`).bind(id).first()
    if (!data) throw new ApiError(404, 'Запис не знайдено.')
    return json({ data })
  }
  if (method === 'DELETE') {
    const { meta } = await db.prepare(`DELETE FROM ${resource} WHERE id = ?`).bind(id).run()
    if (!meta.changes) throw new ApiError(404, 'Запис не знайдено.')
    return new Response(null, { status: 204, headers })
  }

  const data = await validate(db, resource, await readBody(request))
  const values = fields.map(field => data[field])
  const now = new Date().toISOString()
  if (method === 'POST') {
    const columns = ['id', ...fields, 'createdAt', 'updatedAt']
    const marks = columns.map(() => '?').join(', ')
    const row = await db.prepare(`INSERT INTO ${resource} (${columns.join(', ')}) VALUES (${marks}) RETURNING *`)
      .bind(crypto.randomUUID(), ...values, now, now).first()
    return json({ data: row }, 201)
  }

  const assignments = fields.map(field => `${field} = ?`).join(', ')
  const row = await db.prepare(`UPDATE ${resource} SET ${assignments}, updatedAt = ? WHERE id = ? RETURNING *`)
    .bind(...values, now, id).first()
  if (!row) throw new ApiError(404, 'Запис не знайдено.')
  return json({ data: row })
}

export async function handleD1(request, env, url) {
  const path = url.pathname.replace(/\/+$/, '')
  const origin = request.headers.get('Origin')
  const headers = new Headers({ 'Cache-Control': 'no-store', Vary: 'Origin' })
  if (origins.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin)
    headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
    headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization')
  }
  const json = (value, status = 200, extra) => {
    const result = new Headers(headers)
    result.set('Content-Type', 'application/json; charset=utf-8')
    for (const [key, val] of Object.entries(extra ?? {})) result.set(key, val)
    return new Response(JSON.stringify(value), { status, headers: result })
  }

  try {
    if (origin && !origins.has(origin)) throw new ApiError(403, 'Джерело запиту не дозволене.')
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })

    if (path === '/api/health' && request.method === 'GET') {
      const schema = await env.DB.prepare("SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name IN ('projects', 'tasks')").first()
      if (schema?.count !== 2) throw new ApiError(503, 'Схему бази даних ще не застосовано.')
      return json({ status: 'ok', database: 'connected', service: 'taskflow-api' })
    }

    const match = /^\/api\/(projects|tasks)(?:\/([^/]+))?$/.exec(path)
    if (path !== '/api/statistics' && !match) throw new ApiError(404, 'Маршрут не знайдено.')
    if (!await hasD1Access(request, env, url.hostname)) {
      throw new ApiError(401, 'Потрібен чинний токен доступу.', { 'WWW-Authenticate': 'Bearer' })
    }
    if (path === '/api/statistics') {
      if (request.method !== 'GET') throw new ApiError(405, 'Доступний лише GET.', { Allow: 'GET, OPTIONS' })
      const { results } = await env.DB.prepare('SELECT status, COUNT(*) AS count FROM tasks GROUP BY status').all()
      const byStatus = Object.fromEntries(statuses.map(status => [status, 0]))
      for (const row of results) byStatus[row.status] = row.count
      return json({ data: { total: results.reduce((sum, row) => sum + row.count, 0), byStatus } })
    }
    return await crud(request, env.DB, match[1], match[2], url.searchParams, json, headers)
  } catch (error) {
    if (error instanceof ApiError) return json({ error: error.message }, error.status, error.headers)
    if (String(error?.message).includes('FOREIGN KEY constraint failed')) {
      return json({ error: 'Проєкт не знайдено.' }, 400)
    }
    console.error('D1 request failed', error)
    return json({ error: 'Помилка бази даних.' }, 500)
  }
}

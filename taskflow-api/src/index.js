const tasks = [
  { id: 1, title: 'Підготувати макет інтерфейсу', description: 'Перевірити компоненти Framework7', status: 'done', priority: 'medium' },
  { id: 2, title: 'Реалізувати Kanban-дошку', description: 'Налаштувати колонки за статусами', status: 'progress', priority: 'high' },
  { id: 3, title: 'Перевірити роботу офлайн', description: 'Протестувати дані в IndexedDB', status: 'todo', priority: 'low' },
]

const statuses = ['todo', 'progress', 'done']
const priorities = ['low', 'medium', 'high']
const allowedOrigins = new Set(['http://localhost:5173', 'http://127.0.0.1:5173'])

function validateTask(payload) {
  const title = typeof payload.title === 'string' ? payload.title.trim() : ''
  const description = typeof payload.description === 'string' ? payload.description.trim() : ''
  const status = payload.status ?? 'todo'
  const priority = payload.priority ?? 'medium'
  const fields = {}

  if (!title || title.length > 120) fields.title = 'Назва повинна містити від 1 до 120 символів.'
  if (payload.description != null && typeof payload.description !== 'string') {
    fields.description = 'Опис має бути рядком.'
  } else if (description.length > 500) {
    fields.description = 'Опис не може перевищувати 500 символів.'
  }
  if (!statuses.includes(status)) fields.status = 'Недопустимий статус завдання.'
  if (!priorities.includes(priority)) fields.priority = 'Недопустимий пріоритет завдання.'

  return { normalized: { title, description, status, priority }, fields }
}

function listTasks(params, json) {
  const status = params.get('status')
  const priority = params.get('priority')
  const search = (params.get('q') ?? '').trim().toLowerCase()
  const fields = {}
  if (status && !statuses.includes(status)) fields.status = 'Невідомий статус фільтра.'
  if (priority && !priorities.includes(priority)) fields.priority = 'Невідомий пріоритет фільтра.'

  const page = { offset: 0, limit: tasks.length }
  for (const name of ['offset', 'limit']) {
    const value = params.get(name)
    if (value === null) continue
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value))) {
      fields[name] = 'Очікується ціле невід’ємне число.'
    } else {
      page[name] = Number(value)
    }
  }
  if (Object.keys(fields).length) return json({ error: 'Validation Error', fields }, 422)

  const matches = tasks.filter((task) =>
    (!status || task.status === status) && (!priority || task.priority === priority) &&
    (!search || `${task.title} ${task.description}`.toLowerCase().includes(search)),
  )
  return json({ data: matches.slice(page.offset, page.offset + page.limit), total: matches.length })
}

export default {
  async fetch(request) {
    const { pathname, searchParams } = new URL(request.url)
    const path = pathname.replace(/\/+$/, '') || '/'
    const origin = request.headers.get('Origin')
    const cors = {
      Vary: 'Origin',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Access-Control-Max-Age': '600',
    }
    if (allowedOrigins.has(origin)) cors['Access-Control-Allow-Origin'] = origin

    const json = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), {
      status,
      headers: {
        ...cors,
        ...extra,
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    })

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: origin && !allowedOrigins.has(origin) ? 403 : 204, headers: cors })
    }

    const taskRoute = path.match(/^\/api\/tasks\/(\d+)$/)
    const allowedMethod = path === '/api/tasks/validate' ? 'POST' : 'GET'
    const knownPath = ['/api/health', '/api/tasks', '/api/stats', '/api/tasks/validate'].includes(path) || taskRoute
    if (!knownPath) return json({ error: 'Not Found', message: 'Маршрут не знайдено.' }, 404)
    if (request.method !== allowedMethod) {
      return json({ error: 'Method Not Allowed', message: 'HTTP-метод не підтримується.' }, 405, {
        Allow: `${allowedMethod}, OPTIONS`,
      })
    }

    if (path === '/api/health') return json({ status: 'ok', service: 'taskflow-api' })
    if (path === '/api/tasks') return listTasks(searchParams, json)
    if (path === '/api/stats') {
      const byStatus = Object.fromEntries(statuses.map((status) => [
        status, tasks.filter((task) => task.status === status).length,
      ]))
      return json({ total: tasks.length, byStatus })
    }
    if (taskRoute) {
      const task = tasks.find(({ id }) => id === Number(taskRoute[1]))
      return task ? json({ data: task }) : json({ error: 'Not Found', message: 'Завдання не знайдено.' }, 404)
    }

    let payload
    try {
      payload = await request.json()
    } catch {
      return json({ error: 'Bad Request', message: 'Некоректний JSON.' }, 400)
    }
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return json({ error: 'Bad Request', message: 'Очікується JSON-об’єкт.' }, 400)
    }
    const { fields, normalized } = validateTask(payload)
    if (Object.keys(fields).length) return json({ error: 'Validation Error', fields }, 422)
    return json({ valid: true, normalized, message: 'Дані перевірено без збереження.' })
  },
}

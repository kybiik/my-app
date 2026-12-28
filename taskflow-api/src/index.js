import { HttpError, json } from './http.js'
import { authRoute, currentUser } from './auth.js'
import { changeStatus } from './status.js'
import { resourceRoute } from './resources.js'

const origins = new Set([
  'https://taskflow-demo.vadimchubar-bin.workers.dev',
  'http://localhost:5173', 'http://127.0.0.1:5173', 'http://[::1]:5173',
  'http://localhost:5174', 'http://127.0.0.1:5174', 'http://[::1]:5174',
])

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin')
    const cors = {
      Vary: 'Origin',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Access-Control-Max-Age': '600',
    }
    if (origin && origin !== new URL(request.url).origin && !origins.has(origin)) return json({ error: 'Недозволене джерело запиту.' }, 403)
    if (origin) cors['Access-Control-Allow-Origin'] = origin
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    let response
    try {
      const url = new URL(request.url)
      const path = url.pathname.replace(/\/+$/, '')
      if (path === '/api/health' && request.method === 'GET') {
        await env.DB.batch([
          env.DB.prepare('SELECT owner_id FROM projects LIMIT 1'),
          env.DB.prepare('SELECT owner_id, status_version FROM tasks LIMIT 1'),
          env.DB.prepare('SELECT id FROM users LIMIT 1'),
          env.DB.prepare('SELECT user_id FROM sessions LIMIT 1'),
          env.DB.prepare('SELECT key FROM auth_attempts LIMIT 1'),
        ])
        response = json({ ok: true, status: 'ok', database: 'connected', service: 'taskflow-api', revision: '2.15' })
      } else if (path.startsWith('/api/auth/')) {
        response = await authRoute(request, env.DB, path)
      } else if (/^\/api\/(tasks|projects|statistics)(?:\/|$)/.test(path)) {
        const user = await currentUser(request, env.DB)
        const match = /^\/api\/tasks\/([^/]+)\/status$/.exec(path)
        response = match
          ? await changeStatus(request, env.DB, match[1], user.id)
          : await resourceRoute(request, env.DB, url, user.id)
      } else {
        response = json({ error: 'Маршрут не знайдено.' }, 404)
      }
    } catch (error) {
      if (error instanceof HttpError) response = json({ error: error.message }, error.status, error.headers)
      else if (error.message.includes('Project is not empty')) response = json({ error: 'Спочатку видаліть або перемістіть завдання проєкту.' }, 409)
      else if (error.message.includes('Project not found') || error.message.includes('FOREIGN KEY constraint failed')) response = json({ error: 'Проєкт не знайдено.' }, 404)
      else {
        console.error('Request failed', error.name)
        response = json({ error: 'Внутрішня помилка сервера.' }, 500)
      }
    }
    const headers = new Headers(response.headers)
    for (const [name, value] of Object.entries(cors)) headers.set(name, value)
    return new Response(response.body, { status: response.status, headers })
  },
}

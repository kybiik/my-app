import { body, HttpError, isUUID, json, text } from './http.js'

const statuses = ['todo', 'in_progress', 'done']
const priorities = ['low', 'medium', 'high']
const fields = {
  projects: ['name', 'description'],
  tasks: ['title', 'description', 'status', 'priority', 'projectId'],
}

function choice(value, allowed) {
  if (!allowed.includes(value)) throw new HttpError(400, 'Недопустиме значення.')
  return value
}

async function values(db, table, input, owner) {
  const description = text(input.description ?? '', 2000, false)
  if (table === 'projects') return [text(input.name, 100), description]
  const projectId = input.projectId ?? input.project_id ?? null
  if (projectId !== null) {
    if (!isUUID(projectId)) throw new HttpError(400, 'Некоректний ID проєкту.')
    const project = await db.prepare('SELECT id FROM projects WHERE id = ? AND owner_id = ?').bind(projectId, owner).first()
    if (!project) throw new HttpError(404, 'Проєкт не знайдено.')
  }
  return [text(input.title, 150), description, choice(input.status ?? 'todo', statuses), choice(input.priority ?? 'medium', priorities), projectId]
}

async function list(db, table, owner, url) {
  const clauses = ['owner_id = ?']
  const args = [owner]
  if (table === 'tasks') {
    const status = url.searchParams.get('status')
    if (status !== null) { clauses.push('status = ?'); args.push(choice(status, statuses)) }
    const search = text(url.searchParams.get('q') ?? '', 150, false)
    if (search) { clauses.push("title LIKE ? ESCAPE '!'"); args.push(`%${search.replace(/[!%_]/g, '!$&')}%`) }
  }
  const { results } = await db.prepare(`SELECT * FROM ${table} WHERE ${clauses.join(' AND ')} ORDER BY createdAt DESC, id DESC`)
    .bind(...args).all()
  return json(results)
}

export async function resourceRoute(request, db, url, owner) {
  const path = url.pathname.replace(/\/+$/, '')
  if (path === '/api/statistics') {
    if (request.method !== 'GET') throw new HttpError(405, 'Непідтримуваний метод.')
    const { results } = await db.prepare('SELECT status, COUNT(*) AS count FROM tasks WHERE owner_id = ? GROUP BY status').bind(owner).all()
    const byStatus = Object.fromEntries(statuses.map(status => [status, 0]))
    for (const row of results) byStatus[row.status] = row.count
    return json({ data: { total: results.reduce((sum, row) => sum + row.count, 0), byStatus } })
  }
  const match = /^\/api\/(projects|tasks)(?:\/([^/]+))?$/.exec(path)
  if (!match) throw new HttpError(404, 'Маршрут не знайдено.')
  const [, table, id] = match
  if (id && !isUUID(id)) throw new HttpError(404, 'Запис не знайдено.')
  const method = request.method
  const allowed = id ? ['GET', 'PUT', 'DELETE'] : ['GET', 'POST']
  if (!allowed.includes(method)) throw new HttpError(405, 'Непідтримуваний метод.', { Allow: allowed.join(', ') })
  if (method === 'GET') {
    if (!id) return list(db, table, owner, url)
    const found = await db.prepare(`SELECT * FROM ${table} WHERE id = ? AND owner_id = ?`).bind(id, owner).first()
    if (!found) throw new HttpError(404, 'Запис не знайдено.')
    return json(found)
  }
  if (method === 'DELETE') {
    const result = await db.prepare(`DELETE FROM ${table} WHERE id = ? AND owner_id = ?`).bind(id, owner).run()
    if (!result.meta.changes) throw new HttpError(404, 'Запис не знайдено.')
    return json({ ok: true })
  }

  // Reject foreign IDs before validation to avoid revealing anything about them.
  if (method === 'PUT' && !await db.prepare(`SELECT id FROM ${table} WHERE id = ? AND owner_id = ?`).bind(id, owner).first()) {
    throw new HttpError(404, 'Запис не знайдено.')
  }
  const v = await values(db, table, await body(request), owner)
  const now = new Date().toISOString()
  const columns = fields[table]
  if (method === 'POST') {
    const names = ['id', ...columns, 'createdAt', 'updatedAt', 'owner_id']
    const row = await db.prepare(`INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')}) RETURNING *`)
      .bind(crypto.randomUUID(), ...v, now, now, owner).first()
    return json(row, 201)
  }
  const assignments = columns.map(field => `${field} = ?`).join(', ')
  const row = await db.prepare(`UPDATE ${table} SET ${assignments}, updatedAt = ? WHERE id = ? AND owner_id = ? RETURNING *`)
    .bind(...v, now, id, owner).first()
  if (!row) throw new HttpError(404, 'Запис не знайдено.')
  // RETURNING in SQLite runs before the AFTER UPDATE trigger.
  if (table === 'tasks') {
    const fresh = await db.prepare('SELECT * FROM tasks WHERE id = ? AND owner_id = ?').bind(id, owner).first()
    if (!fresh) throw new HttpError(404, 'Запис не знайдено.')
    return json(fresh)
  }
  return json(row)
}

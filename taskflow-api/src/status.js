import { body, HttpError, isUUID, json } from './http.js'

export async function changeStatus(request, db, id, owner) {
  if (request.method !== 'PATCH') throw new HttpError(405, 'Потрібен PATCH.', { Allow: 'PATCH' })
  if (!isUUID(id)) throw new HttpError(404, 'Завдання не знайдено.')
  const { status, version } = await body(request)
  if (!['todo', 'in_progress', 'done'].includes(status) || !Number.isSafeInteger(version) || version < 0) {
    throw new HttpError(400, 'Некоректний статус або версія.')
  }

  // The precondition and the write must run in the same statement.
  const result = await db.prepare(
    'UPDATE tasks SET status = ? WHERE id = ? AND owner_id = ? AND status_version = ?'
  ).bind(status, id, owner, version).run()
  if (result.meta.changes) return json({ ok: true })

  const task = await db.prepare('SELECT status FROM tasks WHERE id = ? AND owner_id = ?')
    .bind(id, owner).first()
  if (!task) throw new HttpError(404, 'Завдання недоступне.')
  if (task.status === status) return json({ ok: true })
  throw new HttpError(409, 'Статус змінився на сервері.')
}

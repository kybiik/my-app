import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { changeStatus } from '../taskflow-api/src/status.js'

function fixture(t) {
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  for (const file of ['0001_initial.sql', '0002_auth.sql']) {
    sql.exec(readFileSync(new URL('../taskflow-api/migrations/' + file, import.meta.url), 'utf8'))
  }
  const id = crypto.randomUUID()
  sql.exec("INSERT INTO users(id,email,password_hash,salt) VALUES('u','u@example.test','','')")
  sql.prepare("INSERT INTO tasks(id,title,owner_id,createdAt,updatedAt) VALUES(?,'UI','u','0','0')").run(id)
  sql.exec(readFileSync(new URL('../taskflow-api/migrations/0003_status_revision.sql', import.meta.url), 'utf8'))
  const db = {
    prepare(query) {
      const statement = sql.prepare(query)
      return {
        bind: (...args) => ({
          run: () => ({ meta: statement.run(...args) }),
          first: () => statement.get(...args),
        }),
      }
    },
  }
  function patch(status, version, owner = 'u') {
    return changeStatus(new Request('https://example.test/api/tasks/' + id + '/status', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status, version }),
    }), db, id, owner)
  }
  const current = () => sql.prepare('SELECT status_version FROM tasks WHERE id = ?').get(id)?.status_version
  return { sql, patch, current }
}

test('migration preserves an existing card and only actual status changes increment the version', t => {
  const { sql, current } = fixture(t)
  assert.equal(current(), 0)
  sql.exec("UPDATE tasks SET description = 'v2', status = 'todo'")
  assert.equal(current(), 0)
  sql.exec("UPDATE tasks SET status = 'done'")
  assert.equal(current(), 1)
})

test('PATCH retry is idempotent and a conflicting edit keeps the server status', async t => {
  const { patch, current } = fixture(t)
  assert.equal((await patch('in_progress', 0)).status, 200)
  assert.equal((await patch('in_progress', 0)).status, 200)
  await assert.rejects(patch('done', 0), { status: 409 })
  assert.equal(current(), 1)
  assert.equal((await patch('done', 1)).status, 200)
  assert.equal(current(), 2)
})

test('foreign, invalid and missing requests cannot update the task', async t => {
  const { sql, patch, current } = fixture(t)
  await assert.rejects(patch('done', 0, 'other'), { status: 404 })
  await assert.rejects(patch('todo', 0, 'other'), { status: 404 })
  await assert.rejects(patch('done', '0'), { status: 400 })
  await assert.rejects(patch('invalid', 0), { status: 400 })
  assert.equal(current(), 0)
  sql.exec('DELETE FROM tasks')
  await assert.rejects(patch('done', 0), { status: 404 })
})

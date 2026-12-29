import { openDB } from 'idb'

let connection
function database() {
  return connection ??= openDB('taskflow-board-v12', 1, {
    upgrade(db) {
      db.createObjectStore('snapshots', { keyPath: 'owner' })
      db.createObjectStore('outbox', { keyPath: ['owner', 'taskId'] })
        .createIndex('owner', 'owner')
    },
  })
}

export async function readBoard(owner) {
  const db = await database()
  const tx = db.transaction(['snapshots', 'outbox'])
  const [snapshot, pending] = await Promise.all([
    tx.objectStore('snapshots').get(owner),
    tx.objectStore('outbox').index('owner').getAll(owner),
    tx.done,
  ])
  return { cards: snapshot?.cards ?? [], pending, confirmedAt: snapshot?.confirmedAt ?? 0 }
}

export async function enqueue(owner, card, status) {
  const db = await database()
  await db.add('outbox', {
    owner, taskId: card.id, title: card.title, version: card.status_version,
    status, operationId: crypto.randomUUID(), issue: null,
  })
}

// A late response for a previous operation must never remove a newer intent.
async function decide(store, owner, edit, issueStatus) {
  const key = [owner, edit.taskId]
  const current = await store.get(key)
  if (current?.operationId !== edit.operationId) return
  if (issueStatus === 404 || issueStatus === 409) {
    const issue = issueStatus === 409
      ? 'Статус змінився на сервері. Перевірте поточну колонку картки.'
      : 'Завдання недоступне.'
    await store.put({ ...current, issueStatus, issue })
  } else {
    await store.delete(key)
  }
}

export async function settle(owner, decisions, cards) {
  const db = await database()
  const tx = db.transaction(['snapshots', 'outbox'], 'readwrite')
  const store = tx.objectStore('outbox')
  await Promise.all([
    tx.objectStore('snapshots').put({ owner, cards, confirmedAt: Date.now() }),
    ...decisions.map(({ edit, issueStatus }) => decide(store, owner, edit, issueStatus)),
    tx.done,
  ])
}

export async function dismiss(owner, edit) {
  if (edit.owner !== owner || !edit.issue) return
  const db = await database()
  const tx = db.transaction('outbox', 'readwrite')
  await decide(tx.store, owner, edit, null)
  await tx.done
}

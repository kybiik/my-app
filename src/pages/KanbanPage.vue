<script setup>
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { session } from '../services/secureApi.js'
import { readBoard, enqueue, dismiss } from '../services/boardDb.js'
import { isStatusConflict } from '../services/statusConflict.js'
import { syncBoard } from '../services/syncBoard.js'
import { useAuthStore } from '../store/auth.js'
import '../css/board.css'

const { owner } = defineProps({ owner: { type: String, required: true } })
const auth = useAuthStore()
const columns = { todo: 'Нові', in_progress: 'У роботі', done: 'Виконано' }
const online = ref(navigator.onLine)
const busy = ref(false)
const error = ref('')
const ready = ref(false)
const board = ref({ cards: [], pending: [], confirmedAt: 0 })
const conflictCount = computed(() => board.value.pending.filter(isStatusConflict).length)
const problems = computed(() => board.value.pending.filter(item => item.issue))
const cards = computed(() => board.value.cards.map(card => {
  const edit = board.value.pending.find(item => item.taskId === card.id)
  return { ...card, edit, status: edit && !edit.issue ? edit.status : card.status }
}))
const channel = new BroadcastChannel('taskflow-board-v12')
let active = true
async function refresh() {
  const data = await readBoard(owner)
  if (active) {
    board.value = data
    ready.value = true
  }
}
async function run(change) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try {
    if (change) {
      await change()
      channel.postMessage(owner)
    }
    await refresh()
    if (online.value && active && auth.user?.id === owner && session.get()) {
      await syncBoard(owner, session.get())
      if (active) channel.postMessage(owner)
      await refresh()
    }
  } catch (e) {
    if (e.name === 'ConstraintError') error.value = 'Цю картку вже змінено в іншій вкладці.'
    else if (e.status !== 401) error.value = e.status ? e.message : 'Не вдалося оновити дошку. Перевірте з’єднання і повторіть синхронізацію.'
    await refresh().catch(() => { error.value = 'Немає доступу до IndexedDB.' })
  } finally {
    busy.value = false
    if (active && retryAfterWrite && online.value) {
      retryAfterWrite = false
      void run()
    }
  }
}
function move(card, event) {
  const status = event.target.value
  event.target.value = card.status
  if (card.edit || card.status === status) return
  void run(() => enqueue(owner, card, status))
}
function reconnect() {
  online.value = true
  if (busy.value) retryAfterWrite = true
  else void run()
}
let retryAfterWrite = false
function disconnect() { online.value = false }
channel.onmessage = ({ data }) => { if (data === owner) void refresh() }
onMounted(() => {
  window.addEventListener('online', reconnect)
  window.addEventListener('offline', disconnect)
  void run()
})
onUnmounted(() => {
  active = false
  channel.close()
  window.removeEventListener('online', reconnect)
  window.removeEventListener('offline', disconnect)
})
</script>

<template>
  <section class="board">
    <div class="workspace-title">
      <div>
        <h1>Kanban-дошка</h1>
        <p class="muted">{{ auth.user.email }}</p>
      </div>
      <div class="sync-tools" aria-live="polite">
        <span class="connection" :class="{ disconnected: !online }">{{ online ? 'Онлайн' : 'Офлайн' }}</span>
        <span class="queue-size">У черзі: {{ board.pending.length }}</span>
        <span class="conflict-count" :class="{ unresolved: conflictCount > 0 }">Конфліктів: {{ conflictCount }}</span>
        <button class="primary-button" :disabled="busy || !online" @click="run()">{{ busy ? 'Оновлення...' : 'Синхронізувати' }}</button>
      </div>
    </div>
    <p v-if="error" role="alert" class="form-error">{{ error }}</p>
    <div v-for="item in problems" :key="item.operationId" class="notice issue" role="alert">
      <div>
        <strong>{{ isStatusConflict(item) ? 'Конфлікт 409' : 'Завдання недоступне (404)' }} · {{ item.title }}</strong>
        <div>Ваш вибір: {{ columns[item.status] }}. Початкова версія: {{ item.version }}.</div>
        <div v-if="isStatusConflict(item)">Статус змінився на сервері. Перевірте поточну колонку картки.</div>
      </div>
      <button class="secondary-button" :disabled="busy" @click="run(() => dismiss(owner, item))">
        {{ isStatusConflict(item) ? 'Прийняти стан сервера' : 'Прибрати намір' }}
      </button>
    </div>
    <p v-if="!ready" class="muted">Відкриваю дошку...</p>
    <div v-else-if="!board.confirmedAt" class="secure-panel">Підключіться до мережі, щоб завантажити перший знімок.</div>
    <template v-else>
      <div class="lanes">
        <section v-for="(label, key) in columns" :key="key" :data-lane="key" class="secure-panel lane">
          <div class="lane-title">
            <h2>{{ label }}</h2>
            <span class="count-pill">{{ cards.filter(c => c.status === key).length }}</span>
          </div>
          <article v-for="card in cards.filter(c => c.status === key)" :key="card.id" class="board-card">
            <h3>{{ card.title }}</h3>
            <div class="version">
              <span>Версія {{ card.status_version }}</span>
              <span v-if="card.edit?.issue" class="status-pill in_progress">{{ isStatusConflict(card.edit) ? 'Конфлікт' : 'Недоступно' }}</span>
              <span v-else-if="card.edit" class="status-pill in_progress">Очікує</span>
              <span v-else class="status-pill done">Підтверджено</span>
            </div>
            <label>Статус
              <select :value="card.status" :disabled="busy || !!card.edit" @change="move(card, $event)">
                <option v-for="(title, value) in columns" :key="value" :value="value">{{ title }}</option>
              </select>
            </label>
          </article>
          <p v-if="!cards.some(c => c.status === key)" class="lane-empty">Немає завдань</p>
        </section>
      </div>
      <p class="muted board-foot">Останнє підтвердження D1: {{ new Date(board.confirmedAt).toLocaleString('uk-UA') }}</p>
    </template>
  </section>
</template>

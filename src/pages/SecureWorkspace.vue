<script setup>
import { computed, onMounted, ref } from 'vue'
import { api } from '../services/secureApi.js'
import { useAuthStore } from '../store/auth.js'

const auth = useAuthStore()
const kind = ref('tasks')
const tasks = ref([])
const projects = ref([])
const rows = computed(() => kind.value === 'tasks' ? tasks.value : projects.value)
const editing = ref(null)
const name = ref('')
const description = ref('')
const status = ref('todo')
const priority = ref('medium')
const projectId = ref(null)
const error = ref('')
const busy = ref(false)
const loaded = ref(false)
const statusLabels = { todo: 'Нове', in_progress: 'У процесі', done: 'Виконано' }
const priorityLabels = { low: 'Низький', medium: 'Середній', high: 'Високий' }
const completed = computed(() => tasks.value.filter(row => row.status === 'done').length)

function reset() {
  editing.value = null; name.value = ''; description.value = ''
  status.value = 'todo'; priority.value = 'medium'; projectId.value = null
}
function choose(next) {
  kind.value = next
  reset()
  error.value = ''
}
async function load() {
  const [newProjects, newTasks] = await Promise.all([api('/projects'), api('/tasks')])
  projects.value = newProjects
  tasks.value = newTasks
  loaded.value = true
}
async function run(action) {
  if (busy.value) return
  busy.value = true
  error.value = ''
  try { await action() }
  catch (e) { error.value = e.message }
  finally { busy.value = false }
}
function edit(row) {
  editing.value = row.id
  name.value = row.title ?? row.name
  description.value = row.description
  status.value = row.status ?? 'todo'
  priority.value = row.priority ?? 'medium'
  projectId.value = row.projectId ?? null
}
function save() {
  return run(async () => {
    const data = kind.value === 'projects' ? { name: name.value, description: description.value } :
      { title: name.value, description: description.value, status: status.value, priority: priority.value, projectId: projectId.value }
    const base = `/${kind.value}`
    await api(editing.value ? `${base}/${editing.value}` : base, editing.value ? 'PUT' : 'POST', data)
    reset()
    await load()
  })
}
function remove(row) {
  if (!window.confirm(`Видалити «${row.title ?? row.name}»?`)) return
  return run(async () => {
    await api(`/${kind.value}/${row.id}`, 'DELETE')
    reset()
    await load()
  })
}
onMounted(() => run(load))
</script>

<template>
  <div class="workspace-title">
    <div><h1>Мій робочий простір</h1><p class="muted">Керуйте власними завданнями та проєктами</p></div>
    <div class="account"><span class="account-dot"></span><span>{{ auth.user.email }}</span><button class="secondary-button" :disabled="busy" @click="run(() => auth.logout())">Вийти</button></div>
  </div>
  <div class="workspace-stats">
    <div class="secure-panel stat"><span>Мої завдання</span><strong>{{ loaded ? tasks.length : '...' }}</strong></div>
    <div class="secure-panel stat"><span>Мої проєкти</span><strong>{{ loaded ? projects.length : '...' }}</strong></div>
    <div class="secure-panel stat"><span>Виконано</span><strong>{{ loaded ? completed : '...' }}</strong></div>
  </div>
  <div class="secure-tabs workspace-tabs">
    <button :class="{ selected: kind === 'tasks' }" :disabled="busy" @click="choose('tasks')">Завдання</button>
    <button :class="{ selected: kind === 'projects' }" :disabled="busy" @click="choose('projects')">Проєкти</button>
    <button :disabled="busy" @click="run(load)">Оновити</button>
  </div>
  <p v-if="error" class="form-error" role="alert">{{ error }}</p>
  <div class="workspace-grid">
    <section class="secure-panel editor-panel">
      <h2>{{ editing ? 'Редагування' : kind === 'tasks' ? 'Нове завдання' : 'Новий проєкт' }}</h2>
      <form class="secure-form" @submit.prevent="save">
        <fieldset :disabled="busy">
          <label>Назва<input v-model="name" required :maxlength="kind === 'tasks' ? 150 : 100" placeholder="Введіть назву"></label>
          <label>Опис<textarea v-model="description" maxlength="2000" placeholder="Додайте деталі" rows="3"></textarea></label>
          <template v-if="kind === 'tasks'">
            <div class="form-columns">
              <label>Статус<select v-model="status"><option v-for="(label, value) in statusLabels" :key="value" :value="value">{{ label }}</option></select></label>
              <label>Пріоритет<select v-model="priority"><option v-for="(label, value) in priorityLabels" :key="value" :value="value">{{ label }}</option></select></label>
            </div>
            <label>Проєкт<select v-model="projectId"><option :value="null">Без проєкту</option><option v-for="project in projects" :key="project.id" :value="project.id">{{ project.name }}</option></select></label>
          </template>
          <div class="form-actions"><button class="primary-button" type="submit">{{ editing ? 'Зберегти' : 'Створити' }}</button><button class="secondary-button" type="button" @click="reset">Скасувати</button></div>
        </fieldset>
      </form>
    </section>
    <section class="secure-panel records-panel">
      <div class="records-title"><h2>{{ kind === 'tasks' ? 'Мої завдання' : 'Мої проєкти' }}</h2><span v-if="loaded" class="count-pill">{{ rows.length }}</span></div>
      <div v-if="!loaded" class="empty-records">Завантаження...</div>
      <div v-else-if="!rows.length" class="empty-records"><span class="empty-icon">▤</span><strong>Немає записів</strong><p>Створіть перший запис у своєму акаунті.</p></div>
      <article v-for="row in rows" :key="row.id" class="secure-record">
        <div class="record-heading"><h3>{{ row.title ?? row.name }}</h3><span v-if="row.status" class="status-pill" :class="row.status">{{ statusLabels[row.status] }}</span></div>
        <p v-if="row.description" class="muted record-description">{{ row.description }}</p>
        <p v-if="row.priority" class="record-meta">Пріоритет: {{ priorityLabels[row.priority] }}<span v-if="row.projectId"> · {{ projects.find(project => project.id === row.projectId)?.name }}</span></p>
        <div class="record-actions"><button class="secondary-button" :disabled="busy" @click="edit(row)">Редагувати</button><button class="danger-button" :disabled="busy" @click="remove(row)">Видалити</button></div>
      </article>
    </section>
  </div>
</template>

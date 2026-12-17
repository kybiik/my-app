<script setup>
import { onMounted, ref } from 'vue';
import { createD1Client, requiresServerToken } from '../services/d1-client.js';

const statuses = { todo: 'До виконання', in_progress: 'У роботі', done: 'Виконано' };
const priorities = { low: 'Низький', medium: 'Середній', high: 'Високий' };
const projects = ref([]);
const tasks = ref([]);
const busy = ref(false);
const loaded = ref(false);
const error = ref('');
const message = ref('');
const draftToken = ref('');
const token = ref('');
const editingProject = ref(null);
const editingTask = ref(null);
const newProject = () => ({ name: '', description: '' });
const newTask = () => ({ title: '', description: '', status: 'todo', priority: 'medium', projectId: null });
const project = ref(newProject());
const task = ref(newTask());
const filter = ref('');
const search = ref('');
const offset = ref(0);
const hasNext = ref(false);
const pageSize = 20;

async function execute(action) {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  message.value = '';
  try {
    await action(createD1Client(token.value));
  } catch (failure) {
    error.value = failure.message;
  } finally {
    busy.value = false;
  }
}

async function refresh(api, start = offset.value) {
  const params = new URLSearchParams({ limit: String(pageSize + 1), offset: String(start) });
  if (filter.value) params.set('status', filter.value);
  if (search.value.trim()) params.set('q', search.value.trim());
  const [p, t] = await Promise.all([api.projects.list(), api.tasks.list(`?${params}`)]);
  if (t.length === 0 && start > 0) return refresh(api, start - pageSize);
  projects.value = p;
  tasks.value = t.slice(0, pageSize);
  offset.value = start;
  hasNext.value = t.length > pageSize;
  loaded.value = true;
  if (task.value.projectId && !p.some(item => item.id === task.value.projectId)) task.value.projectId = null;
}

const load = () => execute(api => refresh(api));
const applyFilters = () => execute(api => refresh(api, 0));
const movePage = direction => execute(api => refresh(api, offset.value + direction * pageSize));
onMounted(() => { if (!requiresServerToken) void load(); });

function connect() {
  token.value = draftToken.value.trim();
  draftToken.value = '';
  void load();
}

function resetProject() {
  editingProject.value = null;
  project.value = newProject();
}

function resetTask() {
  editingTask.value = null;
  task.value = newTask();
}

function disconnect() {
  token.value = '';
  projects.value = [];
  tasks.value = [];
  loaded.value = false;
  error.value = '';
  message.value = '';
  offset.value = 0;
  hasNext.value = false;
  resetProject();
  resetTask();
}

function editProject(item) {
  editingProject.value = item.id;
  project.value = { name: item.name, description: item.description };
}

function editTask(item) {
  editingTask.value = item.id;
  task.value = { title: item.title, description: item.description, status: item.status,
    priority: item.priority, projectId: item.projectId };
}

const saveProject = () => execute(async api => {
  if (editingProject.value) await api.projects.update(editingProject.value, project.value);
  else await api.projects.create(project.value);
  resetProject();
  await refresh(api);
  message.value = 'Проєкт збережено.';
});

const saveTask = () => execute(async api => {
  if (editingTask.value) await api.tasks.update(editingTask.value, task.value);
  else await api.tasks.create(task.value);
  resetTask();
  await refresh(api, 0);
  message.value = 'Завдання збережено.';
});

function removeProject(item) {
  if (!window.confirm(`Видалити проєкт «${item.name}»? Його завдання залишаться без проєкту.`)) return;
  void execute(async api => {
    await api.projects.remove(item.id);
    if (editingProject.value === item.id) resetProject();
    await refresh(api);
    message.value = 'Проєкт видалено.';
  });
}

function removeTask(item) {
  if (!window.confirm(`Видалити завдання «${item.title}»?`)) return;
  void execute(async api => {
    await api.tasks.remove(item.id);
    if (editingTask.value === item.id) resetTask();
    await refresh(api);
    message.value = 'Завдання видалено.';
  });
}

const projectName = id => projects.value.find(item => item.id === id)?.name ?? 'Без проєкту';
</script>

<template>
  <f7-page name="server-data" class="tf3-page">
    <f7-navbar title="Серверні дані" back-link="Назад" />
    <main class="tf3-container server-data">
      <section class="tf3-hero server-heading">
        <div>
          <h1>Серверні дані</h1>
          <p>Проєкти й завдання, збережені у Cloudflare D1.</p>
        </div>
        <div v-if="!requiresServerToken || loaded" class="actions">
          <button type="button" :disabled="busy" @click="load">Оновити дані</button>
          <button v-if="requiresServerToken" type="button" :disabled="busy" @click="disconnect">Вийти</button>
        </div>
      </section>

      <p v-if="error" class="feedback error" role="alert">{{ error }}</p>
      <p v-else-if="busy" class="feedback" role="status">Завантаження…</p>
      <p v-else-if="message" class="feedback" role="status">{{ message }}</p>

      <form v-if="requiresServerToken && !loaded" class="server-panel connect" @submit.prevent="connect">
        <label>Токен доступу <input v-model="draftToken" type="password" required autocomplete="off" /></label>
        <button class="primary" :disabled="busy">Підключитися</button>
      </form>

      <div v-if="loaded" class="server-columns">
        <section class="server-panel" aria-labelledby="server-projects-title">
          <h2 id="server-projects-title">Проєкти</h2>
          <form class="editor" @submit.prevent="saveProject">
            <label>Назва проєкту <input v-model="project.name" required maxlength="100" /></label>
            <label>Опис проєкту <textarea v-model="project.description" maxlength="2000" rows="2" /></label>
            <div class="actions">
              <button class="primary" :disabled="busy">{{ editingProject ? 'Зберегти проєкт' : 'Додати проєкт' }}</button>
              <button v-if="editingProject" type="button" :disabled="busy" @click="resetProject">Скасувати</button>
            </div>
          </form>
          <p v-if="!projects.length" class="muted">Проєктів поки немає.</p>
          <article v-for="item in projects" :key="item.id" class="record">
            <h3>{{ item.name }}</h3>
            <p v-if="item.description">{{ item.description }}</p>
            <div class="actions">
              <button type="button" :disabled="busy" @click="editProject(item)">Редагувати</button>
              <button type="button" class="danger" :disabled="busy" @click="removeProject(item)">Видалити</button>
            </div>
          </article>
        </section>

        <section class="server-panel" aria-labelledby="server-tasks-title">
          <h2 id="server-tasks-title">Завдання</h2>
          <form class="editor" @submit.prevent="saveTask">
            <label>Назва завдання <input v-model="task.title" required maxlength="150" /></label>
            <label>Опис завдання <textarea v-model="task.description" maxlength="2000" rows="2" /></label>
            <div class="task-fields">
              <label>Статус <select v-model="task.status" aria-label="Статус"><option v-for="(label, value) in statuses" :key="value" :value="value">{{ label }}</option></select></label>
              <label>Пріоритет <select v-model="task.priority" aria-label="Пріоритет"><option v-for="(label, value) in priorities" :key="value" :value="value">{{ label }}</option></select></label>
              <label>Проєкт <select v-model="task.projectId" aria-label="Проєкт"><option :value="null">Без проєкту</option><option v-for="item in projects" :key="item.id" :value="item.id">{{ item.name }}</option></select></label>
            </div>
            <div class="actions">
              <button class="primary" :disabled="busy">{{ editingTask ? 'Зберегти завдання' : 'Додати завдання' }}</button>
              <button v-if="editingTask" type="button" :disabled="busy" @click="resetTask">Скасувати</button>
            </div>
          </form>
          <form class="filters" @submit.prevent="applyFilters">
            <label>Пошук за назвою <input v-model="search" type="search" maxlength="150" /></label>
            <label>Фільтр статусу <select v-model="filter" aria-label="Фільтр статусу"><option value="">Усі статуси</option><option v-for="(label, value) in statuses" :key="value" :value="value">{{ label }}</option></select></label>
            <button :disabled="busy">Застосувати</button>
          </form>
          <p v-if="!tasks.length" class="muted">Завдань не знайдено.</p>
          <article v-for="item in tasks" :key="item.id" class="record">
            <h3>{{ item.title }}</h3>
            <p v-if="item.description">{{ item.description }}</p>
            <p class="muted">{{ statuses[item.status] }} · {{ priorities[item.priority] }} · {{ projectName(item.projectId) }}</p>
            <div class="actions">
              <button type="button" :disabled="busy" @click="editTask(item)">Редагувати</button>
              <button type="button" class="danger" :disabled="busy" @click="removeTask(item)">Видалити</button>
            </div>
          </article>
          <div v-if="offset || hasNext" class="actions pagination">
            <button type="button" :disabled="busy || !offset" @click="movePage(-1)">Попередня</button>
            <span>Сторінка {{ offset / pageSize + 1 }}</span>
            <button type="button" :disabled="busy || !hasNext" @click="movePage(1)">Наступна</button>
          </div>
        </section>
      </div>
    </main>
  </f7-page>
</template>

<style scoped>
.server-heading { display:flex; align-items:center; justify-content:space-between; gap:16px; flex-wrap:wrap; }
.server-heading p { margin-bottom:0; }
.server-columns { display:grid; grid-template-columns:minmax(0, 2fr) minmax(0, 3fr); gap:16px; align-items:start; margin-top:16px; }
.server-panel, .feedback { background:#111f34; border:1px solid #2a415c; border-radius:16px; padding:16px; }
.server-panel h2 { margin:0 0 14px; font-size:1.22rem; }
.editor, .connect, label { display:grid; gap:7px; }
.editor { gap:12px; }
.connect { max-width:480px; margin-top:16px; }
.server-data input, .server-data textarea, .server-data select { box-sizing:border-box; width:100%; min-width:0; min-height:42px; padding:9px 10px; border:1px solid #395473; border-radius:8px; color:#f2f7ff; background:#0b1728; font:inherit; }
.server-data textarea { resize:vertical; }
.server-data label { font-size:.9rem; color:#dbe9fb; }
.actions { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
button { color:#edf6ff; background:#223b58; border:1px solid #4d6c8f; border-radius:8px; padding:9px 13px; min-height:40px; cursor:pointer; font:inherit; font-weight:600; }
button.primary { background:#087ea4; border-color:#34a9c9; }
button.danger { color:#ffd2d7; }
button:disabled { opacity:.55; cursor:default; }
.task-fields, .filters { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:8px; align-items:end; }
.filters, .record, .pagination { margin-top:16px; }
.record { border-top:1px solid #304762; padding-top:12px; overflow-wrap:anywhere; }
.record h3 { margin:0 0 6px; }
.record p { margin:0 0 9px; }
.muted { color:#b4c6dc; }
.error { color:#ffd5d8; border-color:#a95160; }
@media (max-width: 730px) { .server-columns { grid-template-columns:1fr; } }
@media (max-width: 395px) { .task-fields, .filters { grid-template-columns:1fr; } }
</style>

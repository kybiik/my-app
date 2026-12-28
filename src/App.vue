<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { useAuthStore } from './store/auth.js'
import AuthPage from './pages/AuthPage.vue'
import KanbanPage from './pages/KanbanPage.vue'
import SecureWorkspace from './pages/SecureWorkspace.vue'
import './css/secure.css'

const auth = useAuthStore()
const error = ref('')
const board = ref(true)
const logoutError = ref('')
async function logout() {
  try { await auth.logout() }
  catch { logoutError.value = 'Для завершення сесії потрібна мережа.' }
}
let timer
const unauthorized = () => auth.reset('Сесію завершено. Увійдіть повторно.')
async function restore() {
  error.value = ''
  try { await auth.restore() }
  catch (e) { error.value = 'Для перевірки сесії потрібна мережа. Перевірте з’єднання.' }
}
watch(() => auth.user?.id, () => { board.value = true; logoutError.value = '' })
watch(() => auth.expiresAt, expiresAt => {
  clearTimeout(timer)
  if (expiresAt) timer = setTimeout(unauthorized, Math.max(0, expiresAt * 1000 - Date.now()))
})
onMounted(() => {
  window.addEventListener('taskflow:unauthorized', unauthorized)
  void restore()
})
onUnmounted(() => {
  clearTimeout(timer)
  window.removeEventListener('taskflow:unauthorized', unauthorized)
})
</script>

<template>
  <f7-app name="TaskFlow" theme="md" dark>
    <f7-view main>
      <f7-page class="secure-page">
        <header class="secure-topbar">
          <div class="secure-brand"><span class="brand-mark">✓</span> TaskFlow</div>
          <span class="secure-subtitle">Приватний робочий простір</span>
        </header>
        <main class="secure-container">
          <div v-if="!auth.ready" class="secure-panel">Перевірка сесії...</div>
          <div v-else-if="error" class="secure-panel">
            <p role="alert">{{ error }}</p>
            <button class="primary-button" @click="restore">Повторити</button>
          </div>
          <template v-else-if="auth.authenticated">
            <nav class="secure-tabs workspace-tabs board-nav" aria-label="Розділи TaskFlow">
              <button :class="{selected: board}" @click="board = true">Дошка</button>
              <button :class="{selected: !board}" @click="board = false">Завдання і проєкти</button>
              <button v-if="board" class="signout" @click="logout">Вийти</button>
            </nav>
            <p v-if="logoutError" class="form-error" role="alert">{{ logoutError }}</p>
            <KanbanPage v-if="board" :key="auth.user.id" :owner="auth.user.id" />
            <SecureWorkspace v-else :key="auth.user.id" />
          </template>
          <AuthPage v-else />
        </main>
      </f7-page>
    </f7-view>
  </f7-app>
</template>

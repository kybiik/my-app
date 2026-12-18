<script setup>
import { ref } from 'vue'
import { useAuthStore } from '../store/auth.js'

const auth = useAuthStore()
const mode = ref('login')
const email = ref('')
const password = ref('')
const error = ref('')
const busy = ref(false)

function switchMode(next) {
  mode.value = next
  error.value = ''
  password.value = ''
}
async function submit() {
  if (busy.value) return
  error.value = ''
  busy.value = true
  try { await auth.authenticate(mode.value, email.value, password.value) }
  catch (e) { error.value = e.message }
  finally { busy.value = false; password.value = '' }
}
</script>

<template>
  <div class="auth-layout">
    <div class="auth-intro">
      <div class="brand-mark large">✓</div>
      <h1>Ваші завдання.<br>Ваш робочий простір.</h1>
      <p>Організовуйте проєкти та завдання в особистому акаунті TaskFlow.</p>
      <div class="secure-feature"><span>✓</span> Персональні проєкти й завдання</div>
      <div class="secure-feature"><span>✓</span> Захищена сесія користувача</div>
    </div>
    <section class="secure-panel auth-panel">
      <div class="secure-tabs" aria-label="Вхід і реєстрація">
        <button :class="{ selected: mode === 'login' }" :disabled="busy" @click="switchMode('login')">Вхід</button>
        <button :class="{ selected: mode === 'register' }" :disabled="busy" @click="switchMode('register')">Реєстрація</button>
      </div>
      <h2>{{ mode === 'login' ? 'Вхід до TaskFlow' : 'Створення акаунта' }}</h2>
      <p class="muted">{{ mode === 'login' ? 'Увійдіть, щоб відкрити свої завдання.' : 'Зареєструйтеся, щоб створити свій простір.' }}</p>
      <p v-if="auth.notice" class="notice" role="status">{{ auth.notice }}</p>
      <form class="secure-form" @submit.prevent="submit">
        <label>Email<input v-model="email" type="email" autocomplete="email" placeholder="name@example.com" maxlength="254" required :disabled="busy"></label>
        <label>Пароль<input v-model="password" type="password" :autocomplete="mode === 'login' ? 'current-password' : 'new-password'" placeholder="Від 12 символів" minlength="12" maxlength="128" required :disabled="busy"></label>
        <p v-if="error" class="form-error" role="alert">{{ error }}</p>
        <button class="primary-button" type="submit" :disabled="busy">{{ busy ? 'Зачекайте...' : mode === 'login' ? 'Увійти' : 'Створити акаунт' }}</button>
      </form>
      <p class="muted auth-foot">Сесія діє протягом 8 годин.</p>
    </section>
  </div>
</template>

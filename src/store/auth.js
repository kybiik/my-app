import { defineStore } from 'pinia'
import { api, session } from '../services/secureApi.js'

export const useAuthStore = defineStore('auth', {
  state: () => ({ user: null, ready: false, expiresAt: 0, notice: '' }),
  getters: { authenticated: state => Boolean(state.user) },
  actions: {
    reset(notice = '') {
      session.clear()
      this.user = null
      this.expiresAt = 0
      this.notice = notice
    },
    async restore() {
      this.ready = false
      try {
        if (session.get()) {
          const { id, email, expiresAt } = await api('/auth/me')
          this.user = { id, email }
          this.expiresAt = expiresAt
        }
      } catch (error) {
        if (error.status === 401) this.reset('Сесію завершено. Увійдіть повторно.')
        else throw error
      } finally {
        this.ready = true
      }
    },
    async authenticate(mode, email, password) {
      const result = await api(`/auth/${mode}`, 'POST', { email, password })
      session.set(result.token)
      this.user = result.user
      this.expiresAt = result.expiresAt
      this.notice = ''
    },
    async logout() {
      try { await api('/auth/logout', 'POST') }
      catch (error) { if (error.status !== 401) throw error }
      this.reset()
    },
  },
})

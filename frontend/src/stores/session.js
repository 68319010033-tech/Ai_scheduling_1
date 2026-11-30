import { defineStore } from 'pinia'
import { ref } from 'vue'
import { api } from '../lib/api.js'
import { ApiError } from '../lib/errors.js'

export const useSessionStore = defineStore('session', () => {
  const user = ref(null)
  const checked = ref(false)

  async function fetchMe() {
    try {
      user.value = (await api.get('/auth/me')).user
    } catch {
      user.value = null
    }
    checked.value = true
    return !!user.value
  }

  async function login(email, password) {
    await api.post('/auth/login', { email, password })
    if (!(await fetchMe())) throw new ApiError('UNAUTHENTICATED', 401)
  }

  async function logout() {
    try { await api.post('/auth/logout') } finally { user.value = null }
  }

  return { user, checked, fetchMe, login, logout }
})
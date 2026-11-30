import { createRouter, createWebHistory } from 'vue-router'
import { useSessionStore } from '../stores/session.js'

const ALLOWED_NEXT = ['/', '/upload', '/validate', '/generate', '/timetable', '/export']
export const safeNext = (n) => (ALLOWED_NEXT.includes(String(n || '').split('?')[0]) ? String(n) : '/')

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/login', name: 'login', component: () => import('../views/LoginView.vue'), meta: { public: true } },
    { path: '/', name: 'dashboard', component: () => import('../views/DashboardView.vue') },
    { path: '/upload', name: 'upload', component: () => import('../views/UploadView.vue') },
    { path: '/validate', name: 'validate', component: () => import('../views/ValidateView.vue') },
    { path: '/timetable', name: 'timetable', component: () => import('../views/TimetableView.vue') },
    { path: '/generate', name: 'generate', component: () => import('../views/GenerateView.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

router.beforeEach(async (to) => {
  const session = useSessionStore()
  if (!session.checked) await session.fetchMe()
  if (to.meta.public) return session.user ? { path: '/' } : true
  if (!session.user) return { name: 'login', query: { next: to.fullPath } }
})

export default router

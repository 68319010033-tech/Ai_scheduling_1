import { createRouter, createWebHistory } from 'vue-router'
import { useSessionStore } from '../stores/session.js'
import { useStepAccess } from '../lib/stepAccess.js'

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
    { path: '/export', name: 'export', component: () => import('../views/ExportView.vue') },
    { path: '/print', name: 'print', component: () => import('../views/PrintView.vue') },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

router.beforeEach(async (to) => {
  const session = useSessionStore()
  if (!session.checked) await session.fetchMe()
  if (to.meta.public) return session.user ? { path: '/' } : true
  if (!session.user) return { name: 'login', query: { next: to.fullPath } }
  const { blocked, scheduleId } = useStepAccess()
  const lock = blocked(to.path, to.query)
  if (lock) return { path: lock.to }
  if (to.path === '/timetable' && !to.query.schedule && scheduleId())
    return { path: '/timetable', query: { schedule: scheduleId() } }
})

export default router

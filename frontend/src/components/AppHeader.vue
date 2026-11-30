<script setup>
import { useRouter } from 'vue-router'
import { CalendarDays, LogOut } from 'lucide-vue-next'
import { useSessionStore } from '../stores/session.js'

const router = useRouter()
const session = useSessionStore()

const steps = [
  { to: '/upload', label: 'อัปโหลด' },
  { to: '/validate', label: 'ตรวจสอบ' },
  { to: '/generate', label: 'จัดตาราง' },
  { to: '/timetable', label: 'ดูตาราง' },
  { to: '/export', label: 'ส่งออก' },
]

async function logout() {
  await session.logout()
  router.replace({ name: 'login' })
}
</script>

<template>
  <header class="sticky top-0 z-10 border-b border-slate-200 bg-white/95 backdrop-blur">
    <div class="mx-auto flex max-w-5xl items-center gap-4 px-6 py-3 md:px-10">
      <RouterLink to="/" class="flex shrink-0 items-center gap-2 font-bold text-primary-700">
        <CalendarDays :size="20" :stroke-width="2" aria-hidden="true" />
        <span>จัดตารางสอน</span>
      </RouterLink>

      <nav aria-label="ขั้นตอน" class="-mx-1 flex min-w-0 flex-1 gap-1 overflow-x-auto px-1">
        <RouterLink
          v-for="(s, i) in steps" :key="s.to" :to="s.to"
          class="flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm text-slate-600 transition-colors duration-150 hover:bg-slate-100"
          active-class="!bg-primary-50 !text-primary-700 font-semibold">
          <span class="text-xs tabular-nums text-slate-400">{{ i + 1 }}</span>{{ s.label }}
        </RouterLink>
      </nav>

      <div class="flex shrink-0 items-center gap-3">
        <span class="hidden text-sm text-slate-500 sm:inline">{{ session.user?.name }}</span>
        <button type="button" class="btn-secondary !px-3 !py-2" aria-label="ออกจากระบบ" @click="logout">
          <LogOut :size="16" aria-hidden="true" /><span class="hidden sm:inline">ออกจากระบบ</span>
        </button>
      </div>
    </div>
  </header>
</template>
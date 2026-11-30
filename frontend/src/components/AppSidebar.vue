<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import { useRouter, useRoute, RouterLink } from 'vue-router'
import { LogOut, Check, Menu, X, House } from 'lucide-vue-next'
import { useSessionStore } from '../stores/session.js'
import { useStepAccess } from '../lib/stepAccess.js'

const router = useRouter()
const route = useRoute()
const session = useSessionStore()

const steps = [
  { to: '/upload', label: 'อัปโหลดข้อมูล', hint: 'ไฟล์ 7 ประเภท' },
  { to: '/validate', label: 'ตรวจสอบข้อมูล', hint: 'แก้จุดที่ผิดก่อนจัด' },
  { to: '/generate', label: 'จัดตาราง', hint: 'เลือกเงื่อนไขแล้วเริ่ม' },
  { to: '/timetable', label: 'ดูตารางสอน', hint: 'ตามกลุ่ม ครู ห้อง' },
  { to: '/export', label: 'ส่งออกผลลัพธ์', hint: 'CSV, Excel, PDF' },
]
// ขั้นปัจจุบันจาก URL · ขั้นก่อนหน้า = ผ่านมาแล้ว (บอกตำแหน่ง ไม่ใช่ผลตรวจ)
const current = computed(() => steps.findIndex((s) => route.path.startsWith(s.to)))
const { blocked } = useStepAccess()
// ข้อความเหตุผลของขั้นที่ล็อก (ค่าว่าง = เปิดได้)
const locks = computed(() => steps.map((s, i) => {
  if (i === current.value) return ''
  if (s.to === '/export' && !router.hasRoute('export')) return 'หน้านี้ยังไม่เปิดใช้'
  return blocked(s.to)?.reason || ''
}))
const initial = computed(() => (session.user?.name || session.user?.email || '?').trim().charAt(0).toUpperCase())

const open = ref(false)
const closeBtn = ref(null)
const menuBtn = ref(null)
watch(() => route.fullPath, () => { open.value = false })
watch(open, async (v) => {
  await nextTick()
  if (v) closeBtn.value?.focus()
  else menuBtn.value?.focus()
})

async function logout() {
  await session.logout()
  router.replace({ name: 'login' })
}
</script>

<template>
  <!-- แถบบน: เฉพาะมือถือ/แท็บเล็ต -->
  <div class="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4 lg:hidden">
    <button ref="menuBtn" type="button" class="btn-secondary !min-h-10 !px-2.5" aria-label="เปิดเมนู" :aria-expanded="open" aria-controls="sidebar" @click="open = true">
      <Menu :size="18" aria-hidden="true" />
    </button>
    <span class="font-bold text-primary-700">จัดตารางสอน</span>
    <span v-if="current >= 0" class="ml-auto text-sm text-slate-600">ขั้น {{ current + 1 }}/5 · {{ steps[current].label }}</span>
  </div>

  <div v-if="open" class="fixed inset-0 z-40 bg-slate-900/50 lg:hidden" aria-hidden="true" @click="open = false" />

  <aside id="sidebar" aria-label="เมนูหลัก" @keydown.esc="open = false"
    class="fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-primary-900 text-primary-100 transition-[transform,visibility] duration-200 lg:visible lg:translate-x-0"
    :class="open ? 'visible translate-x-0' : 'invisible -translate-x-full'">

    <div class="flex h-16 shrink-0 items-center justify-between px-5">
      <RouterLink to="/" class="flex items-center gap-2.5 font-bold text-white" aria-label="หน้าหลัก จัดตารางสอน">
        <span class="mark-grid rounded-md bg-white p-1.5 text-primary-900" aria-hidden="true">
          <i class="on" /><i /><i class="on" /><i /><i class="on" /><i /><i class="on" /><i /><i />
        </span>
        จัดตารางสอน
      </RouterLink>
      <button ref="closeBtn" type="button" class="grid size-10 place-items-center rounded-lg text-primary-100 hover:bg-white/10 lg:hidden" aria-label="ปิดเมนู" @click="open = false">
        <X :size="18" aria-hidden="true" />
      </button>
    </div>

    <nav aria-label="ขั้นตอน" class="flex-1 overflow-y-auto px-3 pt-4">
      <RouterLink to="/" exact-active-class="!bg-white !text-primary-900 font-semibold"
        class="flex min-h-10 items-center gap-3 rounded-lg px-3 text-sm transition-colors duration-150 hover:bg-white/10">
        <House :size="18" aria-hidden="true" />หน้าหลัก
      </RouterLink>

      <p class="mb-1 mt-7 px-3 text-xs text-primary-200">ขั้นตอนการทำงาน</p>
      <ol>
        <li v-for="(s, i) in steps" :key="s.to" class="relative">
          <!-- เส้นเชื่อม: ขั้นตอนเป็นลำดับจริง -->
          <span v-if="i < steps.length - 1" class="absolute left-[1.625rem] top-[2.375rem] h-[calc(100%-1.75rem)] w-px"
            :class="i < current ? 'bg-primary-500' : 'bg-white/15'" aria-hidden="true" />
          <component :is="locks[i] ? 'span' : RouterLink" :to="locks[i] ? undefined : s.to"
            :aria-current="i === current ? 'step' : undefined"
            :aria-disabled="locks[i] ? 'true' : undefined" :title="locks[i] || undefined"
            class="relative flex min-h-11 items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors duration-150"
            :class="i === current ? 'bg-white text-primary-900' : locks[i] ? 'cursor-not-allowed opacity-40' : 'hover:bg-white/10'">
            <span class="grid size-6 shrink-0 place-items-center rounded-full text-xs font-semibold tabular-nums"
              :class="i === current ? 'bg-primary-700 text-white' : i < current ? 'bg-primary-500 text-white' : 'border border-white/30 text-primary-200'">
              <Check v-if="i < current" :size="13" :stroke-width="3" aria-label="ผ่านมาแล้ว" />
              <template v-else>{{ i + 1 }}</template>
            </span>
            <span class="min-w-0 leading-tight">
              <span class="block" :class="i === current ? 'font-semibold' : ''">{{ s.label }}</span>
              <span v-if="i === current" class="mt-0.5 block text-xs text-slate-600">{{ s.hint }}</span>
            </span>
          </component>
        </li>
      </ol>
    </nav>

    <div class="flex shrink-0 items-center gap-3 border-t border-white/10 px-4 py-3">
      <span class="grid size-9 shrink-0 place-items-center rounded-full bg-white/10 font-semibold text-white" aria-hidden="true">{{ initial }}</span>
      <div class="min-w-0 flex-1 leading-tight">
        <p class="truncate text-sm font-medium text-white">{{ session.user?.name || 'ผู้ใช้' }}</p>
        <p class="truncate text-xs text-primary-200">{{ session.user?.email }}</p>
      </div>
      <button type="button" class="grid size-9 shrink-0 place-items-center rounded-lg text-primary-100 transition-colors duration-150 hover:bg-white/10 hover:text-white"
        aria-label="ออกจากระบบ" title="ออกจากระบบ" @click="logout">
        <LogOut :size="18" aria-hidden="true" />
      </button>
    </div>
  </aside>
</template>
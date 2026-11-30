
<script setup>
import { ref, computed, watch, nextTick } from 'vue'
import { useRouter, useRoute, RouterLink } from 'vue-router'
import {
  LayoutDashboard,
  UploadCloud,
  ClipboardCheck,
  Sparkles,
  CalendarDays,
  FileDown,
  Menu,
  X,
  GraduationCap,
  ChevronRight,
  LockKeyhole,
  CircleDot,
  Circle,
  LogOut,
} from 'lucide-vue-next'

import { useSessionStore } from '../stores/session.js'
import { useStepAccess } from '../lib/stepAccess.js'

const router = useRouter()
const route = useRoute()
const session = useSessionStore()
const userEmail = computed(() => {
  const value = session.user?.email

  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      if (parsed && typeof parsed.email === 'string') {
        return parsed.email
      }
    } catch {
      return value
    }

    return value
  }

  if (value && typeof value === 'object') {
    return value.email || ''
  }

  return ''
})
const steps = [
  {
    name: 'upload',
    to: '/upload',
    label: 'นำเข้าข้อมูล',
    description: 'นำเข้าไฟล์ข้อมูล 7 ประเภท',
    icon: UploadCloud,
  },
  {
    name: 'validate',
    to: '/validate',
    label: 'ตรวจสอบข้อมูล',
    description: 'ตรวจสอบและแก้ไขข้อมูล',
    icon: ClipboardCheck,
  },
  {
    name: 'generate',
    to: '/generate',
    label: 'สร้างตารางสอน',
    description: 'กำหนดเงื่อนไขและจัดตาราง',
    icon: Sparkles,
  },
  {
    name: 'timetable',
    to: '/timetable',
    label: 'ดูตารางสอน',
    description: 'ดูตารางตามกลุ่ม ครู และห้อง',
    icon: CalendarDays,
  },
  {
    name: 'export',
    to: '/export',
    label: 'ส่งออกผลลัพธ์',
    description: 'ส่งออก CSV, Excel และ PDF',
    icon: FileDown,
  },
]

const current = computed(() =>
  steps.findIndex((step) => route.path.startsWith(step.to))
)

const { blocked } = useStepAccess()

// ใช้เงื่อนไขล็อกจากระบบเดิม ไม่สร้างเงื่อนไขใหม่
const locks = computed(() =>
  steps.map((step, index) => {
    if (index === current.value) return ''

    if (step.to === '/export' && !router.hasRoute('export')) {
      return 'หน้านี้ยังไม่เปิดใช้งาน'
    }

    return blocked(step.to)?.reason || ''
  })
)

const initial = computed(() =>
  (session.user?.name || session.user?.email || '?')
    .trim()
    .charAt(0)
    .toUpperCase()
)

const mobileOpen = ref(false)
const closeBtn = ref(null)
const menuBtn = ref(null)

watch(
  () => route.fullPath,
  () => {
    mobileOpen.value = false
  }
)

watch(mobileOpen, async (isOpen) => {
  await nextTick()

  if (isOpen) closeBtn.value?.focus()
  else menuBtn.value?.focus()
})

async function logout() {
  await session.logout()
  router.replace({ name: 'login' })
}

function isActive(path) {
  if (path === '/') return route.path === '/'
  return route.path.startsWith(path)
}
</script>

<template>
  <!-- Mobile header -->
  <header
    class="fixed inset-x-0 top-0 z-40 flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 lg:hidden"
  >
    <RouterLink to="/" class="flex items-center gap-3">
      <div class="flex size-9 items-center justify-center rounded-xl bg-emerald-700 text-white">
        <GraduationCap :size="21" />
      </div>

      <div>
        <p class="text-sm font-bold text-slate-800">AI Scheduling</p>
        <p class="text-xs text-slate-500">ระบบจัดตารางสอน</p>
      </div>
    </RouterLink>

    <button
      ref="menuBtn"
      type="button"
      @click="mobileOpen = true"
      class="grid size-10 place-items-center rounded-xl text-slate-600 transition hover:bg-slate-100"
      aria-label="เปิดเมนู"
      :aria-expanded="mobileOpen"
      aria-controls="mobile-sidebar"
    >
      <Menu :size="22" />
    </button>
  </header>

  <!-- Mobile overlay -->
  <Transition name="fade">
    <div
      v-if="mobileOpen"
      class="fixed inset-0 z-40 bg-slate-950/40 lg:hidden"
      aria-hidden="true"
      @click="mobileOpen = false"
    />
  </Transition>

  <!-- Mobile sidebar -->
  <Transition name="slide">
    <aside
      v-if="mobileOpen"
      id="mobile-sidebar"
      class="fixed inset-y-0 left-0 z-50 flex w-80 max-w-[85vw] flex-col border-r border-slate-200 bg-white p-4 shadow-xl lg:hidden"
      aria-label="เมนูหลัก"
      @keydown.esc="mobileOpen = false"
    >
      <!-- Mobile brand -->
      <div class="mb-7 flex items-center justify-between">
        <RouterLink to="/" class="flex items-center gap-3">
          <div class="flex size-11 items-center justify-center rounded-xl bg-emerald-700 text-white">
            <GraduationCap :size="25" />
          </div>

          <div>
            <p class="font-bold text-slate-800">AI Scheduling</p>
            <p class="text-xs text-slate-500">ระบบจัดตารางสอน</p>
          </div>
        </RouterLink>

        <button
          ref="closeBtn"
          type="button"
          @click="mobileOpen = false"
          class="grid size-10 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
          aria-label="ปิดเมนู"
        >
          <X :size="20" />
        </button>
      </div>

      <nav class="flex-1 overflow-y-auto">
        <p class="mb-2 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
          เมนูหลัก
        </p>

        <!-- Dashboard -->
        <RouterLink
          to="/"
          class="mb-5 flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium transition"
          :class="isActive('/')
            ? 'bg-emerald-50 text-emerald-700'
            : 'text-slate-600 hover:bg-slate-50'"
        >
          <LayoutDashboard :size="20" />
          <span>ภาพรวมระบบ</span>
        </RouterLink>

        <p class="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
          ขั้นตอนการทำงาน
        </p>

        <ol class="space-y-2">
          <li v-for="(step, index) in steps" :key="step.name">
            <!-- Available step -->
            <RouterLink
              v-if="!locks[index]"
              :to="step.to"
              :aria-current="index === current ? 'step' : undefined"
              class="flex min-h-14 items-center gap-3 rounded-xl px-3 py-2 transition"
              :class="index === current
                ? 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-100'
                : 'text-slate-600 hover:bg-slate-50 hover:text-emerald-700'"
            >
              <span
                class="grid size-9 shrink-0 place-items-center rounded-lg"
                :class="index === current
                  ? 'bg-emerald-700 text-white'
                  : 'bg-slate-100 text-slate-500'"
              >
                <CircleDot v-if="index === current" :size="19" />
                <component v-else :is="step.icon" :size="19" />
              </span>

              <span class="min-w-0 flex-1">
                <span class="block text-sm font-semibold">
                  {{ index + 1 }}. {{ step.label }}
                </span>
                <span class="mt-0.5 block text-xs text-slate-400">
                  {{ step.description }}
                </span>
              </span>

              <ChevronRight
                v-if="index === current"
                :size="17"
                class="shrink-0 text-emerald-700"
              />
            </RouterLink>

            <!-- Locked step -->
            <div
              v-else
              class="flex min-h-14 cursor-not-allowed items-center gap-3 rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-2"
              :title="locks[index]"
              aria-disabled="true"
            >
              <span class="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-200 text-slate-500">
                <LockKeyhole :size="18" />
              </span>

              <span class="min-w-0 flex-1">
                <span class="block text-sm font-semibold text-slate-400">
                  {{ index + 1 }}. {{ step.label }}
                </span>
                <span class="mt-1 block text-xs leading-relaxed text-slate-500">
                  {{ locks[index] }}
                </span>
              </span>

              <LockKeyhole :size="15" class="shrink-0 text-slate-400" />
            </div>
          </li>
        </ol>
      </nav>

      <!-- Mobile user profile -->
      <div class="mt-4 border-t border-slate-100 pt-4">
        <div class="flex items-center gap-3">
          <span class="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-100 font-semibold text-emerald-800">
            {{ initial }}
          </span>

          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-semibold text-slate-700">
              {{ session.user?.name || 'ผู้ใช้' }}
            </p>
            <p class="truncate text-xs text-slate-400">
             {{ userEmail }}
            </p>
          </div>

          <button
            type="button"
            @click="logout"
            class="grid size-9 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-red-50 hover:text-red-600"
            aria-label="ออกจากระบบ"
            title="ออกจากระบบ"
          >
            <LogOut :size="19" />
          </button>
        </div>
      </div>
    </aside>
  </Transition>

  <!-- Desktop sidebar -->
  <aside
    class="group fixed inset-y-0 left-0 z-40 hidden w-[76px] flex-col border-r border-slate-200 bg-white px-3 py-5 shadow-sm transition-[width] duration-300 ease-in-out hover:w-64 lg:flex"
    aria-label="เมนูหลัก"
  >
    <!-- Brand -->
    <RouterLink
      to="/"
      class="mb-8 flex h-12 shrink-0 items-center gap-3 overflow-hidden rounded-xl px-1"
    >
      <div class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-emerald-700 text-white shadow-sm">
        <GraduationCap :size="25" />
      </div>

      <div class="min-w-0 whitespace-nowrap opacity-0 transition-opacity duration-200 group-hover:opacity-100">
        <p class="text-sm font-bold text-slate-800">AI Scheduling</p>
        <p class="text-xs text-slate-500">ระบบจัดตารางสอน</p>
      </div>
    </RouterLink>

    <!-- Desktop navigation -->
    <nav class="flex-1 space-y-2 overflow-y-auto overflow-x-hidden">
      <div class="mb-3 h-5 overflow-hidden px-3">
        <span class="whitespace-nowrap text-xs font-semibold uppercase tracking-wider text-slate-400 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          เมนูหลัก
        </span>
      </div>

      <!-- Dashboard -->
      <RouterLink
        to="/"
        title="ภาพรวมระบบ"
        class="flex h-12 items-center gap-3 overflow-hidden rounded-xl px-3 transition"
        :class="isActive('/')
          ? 'bg-emerald-50 text-emerald-700'
          : 'text-slate-500 hover:bg-slate-50 hover:text-emerald-700'"
      >
        <LayoutDashboard :size="21" class="shrink-0" />
        <span class="whitespace-nowrap text-sm font-medium opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          ภาพรวมระบบ
        </span>
      </RouterLink>

      <div class="mb-2 mt-7 h-5 overflow-hidden px-3">
        <span class="whitespace-nowrap text-xs font-semibold uppercase tracking-wider text-slate-400 opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          ขั้นตอนการทำงาน
        </span>
      </div>

      <ol class="space-y-2">
        <li v-for="(step, index) in steps" :key="step.name">
          <!-- Available step -->
          <RouterLink
            v-if="!locks[index]"
            :to="step.to"
            :title="step.label"
            :aria-current="index === current ? 'step' : undefined"
            class="flex h-12 items-center gap-3 overflow-hidden rounded-xl px-3 transition"
            :class="index === current
              ? 'bg-emerald-50 text-emerald-700'
              : 'text-slate-500 hover:bg-slate-50 hover:text-emerald-700'"
          >
            <component :is="step.icon" :size="21" class="shrink-0" />

            <span class="whitespace-nowrap text-sm font-medium opacity-0 transition-opacity duration-200 group-hover:opacity-100">
              {{ step.label }}
            </span>

            <ChevronRight
              v-if="index === current"
              :size="16"
              class="ml-auto shrink-0 opacity-0 transition-opacity duration-200 group-hover:opacity-100"
            />
          </RouterLink>

          <!-- Locked step -->
          <div
            v-else
            class="group/locked relative flex h-12 cursor-not-allowed items-center gap-3 overflow-hidden rounded-xl bg-slate-50 px-3 text-slate-400"
            :title="`${step.label}: ${locks[index]}`"
            aria-disabled="true"
          >
            <LockKeyhole :size="20" class="shrink-0 text-slate-400" />

            <span class="whitespace-nowrap text-sm font-medium opacity-0 transition-opacity duration-200 group-hover:opacity-100">
              {{ step.label }}
              <span class="ml-1 text-xs text-slate-400">ล็อก</span>
            </span>

            <span class="pointer-events-none absolute left-[68px] top-1/2 z-50 hidden w-52 -translate-y-1/2 rounded-lg border border-slate-200 bg-white p-3 text-xs leading-relaxed text-slate-600 shadow-lg group-hover/locked:block group-hover:hidden">
              <span class="mb-1 block font-semibold text-slate-800">
                {{ step.label }}
              </span>
              {{ locks[index] }}
            </span>
          </div>
        </li>
      </ol>
    </nav>

    <!-- Desktop user profile -->
    <div class="mt-4 shrink-0 overflow-hidden border-t border-slate-100 pt-4">
      <div class="flex items-center gap-3 px-1">
        <span class="grid size-10 shrink-0 place-items-center rounded-full bg-emerald-100 font-semibold text-emerald-800">
          {{ initial }}
        </span>

        <div class="min-w-0 flex-1 whitespace-nowrap opacity-0 transition-opacity duration-200 group-hover:opacity-100">
          <p class="truncate text-xs font-semibold text-slate-700">
            {{ session.user?.name || 'ผู้ใช้' }}
          </p>
          <p class="truncate text-[11px] text-slate-400">
            {{ userEmail }}
          </p>
        </div>

        <button
          type="button"
          @click="logout"
          class="grid size-9 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-red-50 hover:text-red-600"
          aria-label="ออกจากระบบ"
          title="ออกจากระบบ"
        >
          <LogOut :size="18" />
        </button>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.fade-enter-active,
.fade-leave-active {
  transition: opacity 0.2s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}

.slide-enter-active,
.slide-leave-active {
  transition: transform 0.25s ease;
}

.slide-enter-from,
.slide-leave-to {
  transform: translateX(-100%);
}
</style>

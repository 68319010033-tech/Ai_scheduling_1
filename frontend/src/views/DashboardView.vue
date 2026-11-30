
<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '../lib/api.js'
import { useJobStore } from '../stores/job.js'
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Circle,
  FileSpreadsheet,
  ShieldCheck,
  CalendarDays,
  UploadCloud,
  ClipboardCheck,
  Sparkles,
  LockKeyhole
} from 'lucide-vue-next'

import { useSessionStore } from '../stores/session.js'
import { useDatasetStore } from '../stores/dataset.js'

const session = useSessionStore()
const ds = useDatasetStore()
const router = useRouter()
const job = useJobStore()
const saved = ref([])
const openError = ref('')
const opening = ref(false)
onMounted(async () => {
  try { saved.value = await api.get('/datasets') } catch (e) { openError.value = e.message }
})
async function openDataset(id) {
  opening.value = true
  openError.value = ''
  try {
    await ds.reopen(id)
    job.reset()
    await router.push(ds.state === 'passed' ? '/generate' : '/validate')
  } catch (e) { openError.value = e.message } finally { opening.value = false }
}

const next = computed(() => {
  if (ds.state === 'passed') {
    return {
      to: '/generate',
      title: 'ข้อมูลของคุณพร้อมแล้ว',
      sub: 'ตรวจสอบข้อมูลผ่านเรียบร้อย สามารถเริ่มจัดตารางสอนได้เลย',
      cta: 'เริ่มจัดตาราง',
      icon: Sparkles,
      badge: 'พร้อมดำเนินการ'
    }
  }

  if (ds.items.length) {
    return {
      to: '/validate',
      title: 'ตรวจสอบข้อมูลก่อนเริ่มจัดตาราง',
      sub: `คุณนำเข้าข้อมูลแล้ว ${ds.loaded} จาก 7 ไฟล์ ตรวจสอบความถูกต้องก่อนดำเนินการ`,
      cta: 'ตรวจสอบข้อมูล',
      icon: ClipboardCheck,
      badge: 'รอตรวจสอบ'
    }
  }

  return {
    to: '/upload',
    title: 'เริ่มต้นสร้างตารางสอนของคุณ',
    sub: 'อัปโหลดข้อมูลทั้ง 7 ประเภท เพื่อเตรียมพร้อมสำหรับการจัดตารางสอนอัตโนมัติ',
    cta: 'อัปโหลดข้อมูล',
    icon: UploadCloud,
    badge: 'เริ่มต้นใช้งาน'
  }
})

const progress = computed(() => Math.min(100, Math.round((ds.loaded / 7) * 100)))

const statusText = computed(() => ({
  passed: 'ผ่านการตรวจสอบ',
  error: 'พบข้อผิดพลาด',
  pending: 'รอตรวจสอบใหม่',
  checking: 'กำลังตรวจสอบ',
  empty: 'ยังไม่ได้ตรวจสอบ'
}[ds.state] || 'ยังไม่ได้ตรวจสอบ'))

const checklist = computed(() => [
  {
    to: '/upload',
    label: 'เตรียมข้อมูล',
    hint: 'อัปโหลดไฟล์ข้อมูลทั้ง 7 ประเภท',
    done: ds.loaded === 7,
    icon: FileSpreadsheet
  },
  {
    to: '/validate',
    label: 'ตรวจสอบข้อมูล',
    hint: 'ตรวจสอบและแก้ไขข้อผิดพลาด',
    done: ds.state === 'passed',
    icon: ShieldCheck
  },
  {
    to: '/generate',
    label: 'จัดตารางสอน',
    hint: 'กำหนดเงื่อนไขและเริ่มประมวลผล',
    done: false,
    icon: Sparkles
  },
  {
    to: '/timetable',
    label: 'ตรวจสอบตารางสอน',
    hint: 'ตรวจสอบตารางของครู กลุ่มเรียน และห้อง',
    done: false,
    icon: CalendarDays
  }
])

const firstName = computed(() => {
  return session.user?.name?.trim() || 'ผู้ใช้งาน'
})
</script>

<template>
  <main class="min-h-screen bg-slate-50/70 px-4 py-6 sm:px-6 lg:px-8">
    <div class="mx-auto max-w-7xl space-y-6">

      <!-- Header -->
      <header class="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p class="mb-2 text-sm font-semibold tracking-wide text-emerald-700">
            SCHEDULING WORKSPACE
          </p>

          <h1 class="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
            พื้นที่ทำงานจัดตาราง
          </h1>

          <p class="mt-2 text-sm text-slate-500 sm:text-base">
            สวัสดี {{ firstName }} ยินดีต้อนรับกลับมา
          </p>
        </div>

        <div class="flex items-center gap-2 self-start rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 sm:self-auto">
          <span class="size-2 rounded-full bg-emerald-500"></span>
          ระบบจัดตารางสอน
        </div>
      </header>

      <!-- Continue card -->
      <section
        class="relative isolate overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-800 via-emerald-700 to-teal-700 p-6 text-white shadow-lg shadow-emerald-900/10 sm:p-8"
        aria-labelledby="continue-title"
      >
        <div class="pointer-events-none absolute -right-16 -top-24 -z-10 size-72 rounded-full border-[36px] border-white/5"></div>
        <div class="pointer-events-none absolute -bottom-28 right-36 -z-10 size-64 rounded-full bg-white/5 blur-2xl"></div>

        <div class="relative flex flex-col justify-between gap-7 lg:flex-row lg:items-center">
          <div class="max-w-2xl">
            <div class="mb-5 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-emerald-50">
              <component :is="next.icon" :size="14" />
              {{ next.badge }}
            </div>

            <h2 id="continue-title" class="text-xl font-bold leading-snug sm:text-2xl">
              {{ next.title }}
            </h2>

            <p class="mt-3 max-w-xl text-sm leading-6 text-emerald-50/85 sm:text-base">
              {{ next.sub }}
            </p>

            <RouterLink
              :to="next.to"
              class="mt-6 inline-flex min-h-11 items-center gap-3 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-emerald-800 shadow-sm transition hover:-translate-y-0.5 hover:bg-emerald-50 focus:outline-none focus:ring-2 focus:ring-white focus:ring-offset-2 focus:ring-offset-emerald-700"
            >
              {{ next.cta }}
              <ArrowRight :size="17" />
            </RouterLink>
          </div>

          <div class="hidden shrink-0 items-center justify-center lg:flex">
            <div class="grid size-36 place-items-center rounded-[2rem] border border-white/15 bg-white/10 shadow-inner backdrop-blur-sm">
              <component :is="next.icon" :size="64" :stroke-width="1.3" class="text-white/90" />
            </div>
          </div>
        </div>
      </section>

      <!-- Statistics -->
      <section class="product-card" v-if="saved.length || openError">
        <h2 class="section-title">ชุดข้อมูลที่บันทึกไว้</h2>
        <p v-if="openError" role="alert">{{ openError }}</p>
        <ul class="mt-3 divide-y divide-slate-100">
          <li v-for="item in saved" :key="item.datasetId" class="flex items-center justify-between gap-4 py-2">
            <span>{{ item.name }}</span>
            <button class="btn-secondary" :disabled="opening" @click="openDataset(item.datasetId)">เปิดชุดข้อมูล</button>
          </li>
        </ul>
      </section>
      <section class="grid gap-4 sm:grid-cols-2" aria-label="ภาพรวมข้อมูล">
        <!-- File progress -->
        <article class="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
          <div class="flex items-start justify-between">
            <div>
              <p class="text-sm font-medium text-slate-500">ความพร้อมของข้อมูล</p>
              <p class="mt-2 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                {{ ds.loaded }}<span class="ml-1 text-lg font-medium text-slate-400">/ 7</span>
              </p>
            </div>

            <div class="grid size-11 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
              <FileSpreadsheet :size="21" />
            </div>
          </div>

          <div class="mt-5">
            <div class="mb-2 flex items-center justify-between text-xs">
              <span class="font-medium text-slate-500">ไฟล์ข้อมูลที่นำเข้าแล้ว</span>
              <span class="font-semibold text-emerald-700">{{ progress }}%</span>
            </div>

            <div
              class="h-2 overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              :aria-valuenow="progress"
              aria-valuemin="0"
              aria-valuemax="100"
              :aria-label="`นำเข้าข้อมูลแล้ว ${progress}%`"
            >
              <div
                class="h-full rounded-full bg-emerald-600 transition-all duration-500"
                :style="{ width: `${progress}%` }"
              ></div>
            </div>

            <p class="mt-3 text-xs text-slate-500">
              {{ ds.loaded === 7 ? 'นำเข้าข้อมูลครบทุกประเภทแล้ว' : `ยังต้องนำเข้าอีก ${7 - ds.loaded} ไฟล์` }}
            </p>
          </div>
        </article>

        <!-- Validation status -->
        <article class="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm sm:p-6">
          <div class="flex items-start justify-between">
            <div>
              <p class="text-sm font-medium text-slate-500">ผลการตรวจสอบข้อมูล</p>
              <p
                class="mt-2 text-xl font-bold tracking-tight"
                :class="{
                  'text-emerald-700': ds.state === 'passed',
                  'text-red-600': ds.state === 'error',
                  'text-amber-600': ds.state === 'checking',
                  'text-slate-800': !['passed', 'error', 'checking'].includes(ds.state)
                }"
              >
                {{ statusText }}
              </p>
            </div>

            <div
              class="grid size-11 place-items-center rounded-xl"
              :class="{
                'bg-emerald-50 text-emerald-700': ds.state === 'passed',
                'bg-red-50 text-red-600': ds.state === 'error',
                'bg-amber-50 text-amber-600': ds.state === 'checking',
                'bg-slate-100 text-slate-500': !['passed', 'error', 'checking'].includes(ds.state)
              }"
            >
              <ShieldCheck :size="21" />
            </div>
          </div>

          <p class="mt-5 text-xs leading-5 text-slate-500">
            {{ ds.state === 'passed'
              ? 'ข้อมูลผ่านการตรวจสอบแล้ว สามารถดำเนินการจัดตารางได้'
              : ds.state === 'error'
                ? 'กรุณากลับไปตรวจสอบและแก้ไขข้อมูลที่พบข้อผิดพลาด'
                : ds.state === 'checking'
                  ? 'ระบบกำลังตรวจสอบความถูกต้องของข้อมูล'
                  : 'นำเข้าข้อมูลให้ครบ แล้วตรวจสอบก่อนเริ่มจัดตาราง'
            }}
          </p>
        </article>
      </section>

      <!-- Workflow -->
      <section class="overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm">
        <div class="flex flex-col gap-2 border-b border-slate-100 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div>
            <h2 class="text-lg font-bold text-slate-900">ขั้นตอนการทำงาน</h2>
            <p class="mt-1 text-sm text-slate-500">
              ดำเนินการตามลำดับเพื่อสร้างตารางสอน
            </p>
          </div>

          <span class="text-xs font-medium text-slate-400">
            WORKFLOW
          </span>
        </div>

        <ol class="divide-y divide-slate-100">
          <li v-for="(s, index) in checklist" :key="s.to">
            <RouterLink
              :to="s.to"
              class="group flex items-center gap-4 px-5 py-4 transition-colors hover:bg-slate-50 sm:px-6"
            >
              <div
                class="grid size-11 shrink-0 place-items-center rounded-xl transition-colors"
                :class="s.done
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-slate-100 text-slate-500 group-hover:bg-emerald-50 group-hover:text-emerald-700'"
              >
                <component :is="s.icon" :size="21" />
              </div>

              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="text-xs font-semibold text-slate-400">
                    STEP 0{{ index + 1 }}
                  </span>

                  <span class="text-sm font-semibold text-slate-900">
                    {{ s.label }}
                  </span>

                  <span
                    v-if="s.done"
                    class="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700"
                  >
                    <Check :size="12" :stroke-width="3" />
                    เสร็จแล้ว
                  </span>
                </div>

                <p class="mt-1 text-xs leading-5 text-slate-500 sm:text-sm">
                  {{ s.hint }}
                </p>
              </div>

              <div class="shrink-0 text-slate-300 transition group-hover:translate-x-1 group-hover:text-emerald-600">
                <ArrowUpRight :size="19" />
              </div>
            </RouterLink>
          </li>
        </ol>
      </section>

      <!-- Footer note -->
      <div class="flex items-start gap-3 rounded-xl border border-slate-200/70 bg-white/70 px-4 py-4">
        <LockKeyhole :size="17" class="mt-0.5 shrink-0 text-slate-400" />
        <p class="text-xs leading-5 text-slate-500">
          ระบบจะให้ดำเนินการตามลำดับขั้นตอน เพื่อช่วยลดข้อผิดพลาดในการจัดตารางสอน
        </p>
      </div>

    </div>
  </main>
</template>

<script setup>
import { computed } from 'vue'
import { Check, Circle, ArrowRight } from 'lucide-vue-next'
import { useSessionStore } from '../stores/session.js'
import { useDatasetStore } from '../stores/dataset.js'

const session = useSessionStore()
const ds = useDatasetStore()

// ปุ่ม "ทำต่อ" ตามสถานะข้อมูล (ตาม A.2) · ขั้นจัดแล้ว→ดูตาราง เติมเมื่อ job store พร้อม
const next = computed(() => {
  if (ds.state === 'passed') return { to: '/generate', title: 'ข้อมูลผ่านการตรวจแล้ว', sub: 'ตั้งเงื่อนไขแล้วเริ่มจัดตารางได้เลย', cta: 'ไปจัดตาราง' }
  if (ds.items.length) return { to: '/validate', title: 'มีไฟล์รอตรวจสอบ', sub: `โหลดแล้ว ${ds.loaded} จาก 7 ไฟล์`, cta: 'ไปตรวจสอบข้อมูล' }
  return { to: '/upload', title: 'เริ่มจากอัปโหลดไฟล์ข้อมูล', sub: 'ต้องมี 7 ไฟล์: ครู กลุ่มเรียน ห้อง วิชา การสอน การลงทะเบียน และช่วงเวลา', cta: 'อัปโหลดไฟล์' }
})

const checklist = computed(() => [
  { to: '/upload', label: 'เตรียมข้อมูล', hint: 'อัปโหลดไฟล์ข้อมูลให้ครบ', done: ds.loaded === 7 },
  { to: '/validate', label: 'ตรวจและแก้ไข', hint: 'แก้ข้อผิดพลาดก่อนจัดตาราง', done: ds.state === 'passed' },
  { to: '/generate', label: 'จัดตาราง', hint: 'เลือกเงื่อนไขแล้วเริ่มจัด', done: false },
  { to: '/timetable', label: 'ตรวจดูและส่งออก', hint: 'ดูตาราง ดาวน์โหลดไฟล์คำตอบ', done: false },
])
</script>

<template>
  <main class="page">
    <h1 class="page-title">พื้นที่ทำงานจัดตารางของคุณ</h1>
    <p class="page-lead">สวัสดี {{ session.user?.name }} · ทำตามขั้นตอนด้านล่างทีละข้อ</p>

    <section class="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary-200 bg-primary-50 p-5 sm:p-6" aria-labelledby="continue">
      <div class="min-w-0">
        <p id="continue" class="font-semibold text-primary-900">{{ next.title }}</p>
        <p class="mt-0.5 text-sm text-slate-700">{{ next.sub }}</p>
      </div>
      <RouterLink :to="next.to" class="product-button">{{ next.cta }}<ArrowRight :size="16" aria-hidden="true" /></RouterLink>
    </section>

    <section class="mt-6 grid gap-3 sm:grid-cols-2" aria-label="สถานะข้อมูล">
      <div class="stat">
        <p class="stat-label">ไฟล์ที่โหลด</p>
        <p class="stat-value">{{ ds.loaded }} / 7</p>
        <p class="stat-note">{{ ds.loaded === 7 ? 'ครบทุกไฟล์แล้ว' : `ยังขาด ${7 - ds.loaded} ไฟล์` }}</p>
      </div>
      <div class="stat">
        <p class="stat-label">ผลตรวจข้อมูล</p>
        <p class="stat-value text-[1.25rem]" :class="ds.state === 'passed' ? '!text-ok' : ds.state === 'error' ? '!text-err' : ''">
          {{ { passed: 'ผ่านแล้ว', error: 'พบข้อผิดพลาด', pending: 'รอตรวจใหม่', checking: 'กำลังตรวจ', empty: 'ยังไม่ได้ตรวจ' }[ds.state] || 'ยังไม่ได้ตรวจ' }}
        </p>
      </div>
    </section>

    <section class="product-card mt-6">
      <h2 class="section-title">ขั้นตอน</h2>
      <ol class="mt-3 divide-y divide-slate-100">
        <li v-for="s in checklist" :key="s.to">
          <RouterLink :to="s.to" class="flex min-h-14 items-center gap-3 rounded-lg px-1 py-2.5 transition-colors duration-150 hover:bg-slate-50">
            <span class="grid size-6 shrink-0 place-items-center rounded-full"
              :class="s.done ? 'bg-primary-700 text-white' : 'border border-slate-300 text-slate-400'">
              <Check v-if="s.done" :size="14" :stroke-width="3" aria-label="เสร็จแล้ว" />
              <Circle v-else :size="8" aria-label="ยังไม่เสร็จ" />
            </span>
            <span class="min-w-0">
              <span class="block font-medium text-slate-900">{{ s.label }}</span>
              <span class="block text-sm text-slate-600">{{ s.hint }}</span>
            </span>
            <ArrowRight :size="16" class="ml-auto shrink-0 text-slate-400" aria-hidden="true" />
          </RouterLink>
        </li>
      </ol>
    </section>
  </main>
</template>
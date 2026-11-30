<script setup>
import { ref, computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Printer, ArrowLeft } from 'lucide-vue-next'
import { api } from '../lib/api.js'
import { useDatasetStore } from '../stores/dataset.js'
import { rowsToObjects, buildGrid, buildBlocks, subjectHues } from '../lib/timetable.js'
import TimetableGrid from '../components/TimetableGrid.vue'

const route = useRoute()
const ds = useDatasetStore()
const scheduleId = computed(() => String(route.query.schedule || ''))
const schedule = ref(null)
const loading = ref(false)
const error = ref('')
const mode = ref('group')

const MODES = [
  { id: 'group', label: 'กลุ่มเรียน', type: 'student_group', key: 'group_id', name: 'group_name' },
  { id: 'teacher', label: 'ครู', type: 'teacher', key: 'teacher_id', name: 'teacher_name' },
  { id: 'room', label: 'ห้อง', type: 'room', key: 'room_id', name: 'room_name' },
]
const table = (t) => rowsToObjects(ds.items.find((i) => i.type === t))
const nameMap = (type, key, name) => new Map(table(type).map((r) => [r[key], r[name] || r[key]]))
const names = computed(() => ({
  ...Object.fromEntries(MODES.map((m) => [m.id, nameMap(m.type, m.key, m.name)])),
  subject: nameMap('subject', 'subject_id', 'subject_name'),
}))
const events = computed(() => schedule.value?.events || [])
const timeslots = computed(() => table('timeslot'))
const grid = computed(() => buildGrid(timeslots.value, events.value, schedule.value?.breakPeriods ?? null))
const hues = computed(() => subjectHues(events.value.map((e) => e.subject_id)))

// หนึ่งหน้าต่อหนึ่งรายการ เฉพาะที่มีคาบในตาราง
const sheets = computed(() => {
  const ids = events.value.flatMap((e) =>
    mode.value === 'group' ? e.group_ids || [e.group_id] : mode.value === 'teacher' ? [e.teacher_id] : [e.room_id])
  return [...new Set(ids.filter((id) => id != null).map(String))].sort().map((id) => ({
    id,
    name: names.value[mode.value].get(id) || id,
    blocks: buildBlocks(events.value, mode.value, id, grid.value),
  }))
})
const label = computed(() => MODES.find((m) => m.id === mode.value).label)

async function load() {
  schedule.value = null; error.value = ''
  if (!scheduleId.value) return
  loading.value = true
  try {
    schedule.value = await api.get(`/schedules/${scheduleId.value}`)
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}
watch(scheduleId, load, { immediate: true })
const print = () => window.print()
</script>

<template>
  <main class="page">
    <div class="no-print">
      <h1 class="page-title">พิมพ์ตารางสอน</h1>
      <p class="page-lead">หนึ่งรายการต่อหนึ่งหน้า กระดาษ A4 แนวนอน</p>
      <div class="mt-4 flex flex-wrap items-center gap-3">
        <select v-model="mode" class="field !mt-0 !w-auto" aria-label="เลือกมุมมอง">
          <option v-for="m in MODES" :key="m.id" :value="m.id">ตาม{{ m.label }}</option>
        </select>
        <button type="button" class="product-button" :disabled="!sheets.length || !timeslots.length" @click="print">
          <Printer :size="16" aria-hidden="true" />พิมพ์ / บันทึก PDF ({{ sheets.length }} หน้า)
        </button>
        <RouterLink :to="{ path: '/export', query: { schedule: scheduleId } }" class="link inline-flex items-center gap-1">
          <ArrowLeft :size="16" aria-hidden="true" />กลับ
        </RouterLink>
      </div>
      <p v-if="loading" class="mt-4 text-slate-600">กำลังโหลดตาราง…</p>
      <p v-if="error" role="alert" class="alert tone-err mt-4">{{ error }}
        <button type="button" class="link ml-auto" @click="load">ลองใหม่</button>
      </p>
      <p v-if="schedule && !timeslots.length" role="alert" class="alert tone-warn mt-4">ไม่พบข้อมูลช่วงเวลา กลับไปอัปโหลดข้อมูลก่อน</p>
    </div>

    <template v-if="schedule && timeslots.length">
      <section v-for="s in sheets" :key="s.id" class="print-sheet mt-6 rounded-xl border border-slate-200 bg-white p-4">
        <h2 class="section-title mb-2">ตารางสอน · {{ label }}: {{ s.name }}</h2>
        <TimetableGrid :grid="grid" :blocks="s.blocks" :mode="mode" :hues="hues" :names="names" />
      </section>
    </template>
  </main>
</template>

<style>
@media print {
  @page { size: A4 landscape; margin: 8mm; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .no-print, aside#sidebar, div:has(~ aside#sidebar) { display: none !important; }
  [class*="pl-64"] { padding-left: 0 !important; }
  body { background: #fff !important; }
  main.page { max-width: none !important; margin: 0 !important; padding: 0 !important; }
  .print-sheet { margin: 0 !important; border: 0 !important; padding: 0 !important; break-inside: avoid; zoom: 0.75; }
  .print-sheet + .print-sheet { break-before: page; }
  .print-sheet * { overflow: visible !important; }
  .print-sheet table { width: 100% !important; min-width: 0 !important; }
}
</style>

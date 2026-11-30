<script setup>
import { ref, computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Printer, ArrowLeft } from 'lucide-vue-next'
import { api } from '../lib/api.js'
import { useDatasetStore } from '../stores/dataset.js'
import { rowsToObjects } from '../lib/timetable.js'

const route = useRoute()
const ds = useDatasetStore()
const scheduleId = computed(() => String(route.query.schedule || ''))
const schedule = ref(null)
const loading = ref(false)
const error = ref('')
const mode = ref('group')

const MODES = [
  { id: 'group', label: 'กลุ่มเรียน', type: 'student_group', key: 'group_id', name: 'group_name', cols: ['ครู', 'ห้อง'] },
  { id: 'teacher', label: 'ครู', type: 'teacher', key: 'teacher_id', name: 'teacher_name', cols: ['กลุ่มเรียน', 'ห้อง'] },
  { id: 'room', label: 'ห้อง', type: 'room', key: 'room_id', name: 'room_name', cols: ['ครู', 'กลุ่มเรียน'] },
]
const table = (t) => rowsToObjects(ds.items.find((i) => i.type === t))
const nameMap = (type, key, name) => new Map(table(type).map((r) => [String(r[key]), r[name] || r[key]]))
const names = computed(() => ({
  ...Object.fromEntries(MODES.map((m) => [m.id, nameMap(m.type, m.key, m.name)])),
  subject: nameMap('subject', 'subject_id', 'subject_name'),
}))
const events = computed(() => schedule.value?.events || [])
const timeslots = computed(() => table('timeslot'))
const modeInfo = computed(() => MODES.find((m) => m.id === mode.value))
const label = computed(() => modeInfo.value.label)

// ชื่อวันแสดงตามที่อยู่ในไฟล์ timeslot (แปลงเฉพาะรหัสอังกฤษที่พบบ่อยให้เป็นไทย เพื่อการแสดงผลเท่านั้น)
const DAY_CODES = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']
const DAY_TH = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์']
const dayText = (d) => {
  const s = String(d ?? '').trim()
  const i = DAY_CODES.indexOf(s.slice(0, 3).toUpperCase())
  return i >= 0 && /^[A-Za-z]/.test(s) ? DAY_TH[i] : s
}
const dayRank = (d) => {
  const s = String(d ?? '').trim()
  const i = DAY_CODES.indexOf(s.slice(0, 3).toUpperCase())
  if (i >= 0 && /^[A-Za-z]/.test(s)) return i
  const j = DAY_TH.findIndex((x) => s.startsWith(x))
  return j >= 0 ? j : 100
}
const days = computed(() => {
  const seen = []
  for (const t of timeslots.value) if (!seen.includes(t.day)) seen.push(t.day)
  return seen.map((d, i) => ({ d, i })).sort((a, b) => dayRank(a.d) - dayRank(b.d) || a.i - b.i).map((x) => x.d)
})
const slotById = computed(() => new Map(timeslots.value.map((t) => [String(t.timeslot_id), t])))
const hhmm = (v) => String(v ?? '').trim().replace(/^(\d{1,2}:\d{2}):\d{2}$/, '$1')
const groupsOf = (e) => (e.group_ids || (e.group_id != null ? [e.group_id] : [])).map(String)
const eventHas = (e, id) =>
  mode.value === 'group' ? groupsOf(e).includes(id) : mode.value === 'teacher' ? String(e.teacher_id) === id : String(e.room_id) === id

function buildDays(id) {
  const mine = events.value
    .filter((e) => eventHas(e, id))
    .map((e) => ({ e, slot: slotById.value.get(String(e.timeslot_id)) }))
    .filter((x) => x.slot)
    .sort((a, b) => Number(a.slot.period) - Number(b.slot.period))
  return days.value.map((day) => {
    const items = []
    for (const { e, slot } of mine.filter((x) => x.slot.day === day)) {
      const p = Number(slot.period)
      const key = [e.subject_id, e.teacher_id, e.room_id, e.kind, groupsOf(e).slice().sort().join(',')].join('|')
      const last = items[items.length - 1]
      if (last && last.key === key && last.to + 1 === p) {
        last.to = p
        last.end = hhmm(slot.end)
        continue
      }
      const gs = groupsOf(e).map((g) => names.value.group.get(g) || g)
      const teacher = e.teacher_id != null ? names.value.teacher.get(String(e.teacher_id)) || e.teacher_id : '—'
      const room = e.room_id != null ? names.value.room.get(String(e.room_id)) || e.room_id : '—'
      const extra = mode.value === 'group' ? [teacher, room] : mode.value === 'teacher' ? [gs.join(', ') || '—', room] : [teacher, gs.join(', ') || '—']
      items.push({
        key, from: p, to: p, start: hhmm(slot.start), end: hhmm(slot.end),
        subject: names.value.subject.get(String(e.subject_id)) || e.subject_id || '—',
        extra,
      })
    }
    return { day, label: dayText(day), items }
  })
}

// หนึ่งหน้าต่อหนึ่งรายการ เฉพาะที่มีคาบในตาราง
const sheets = computed(() => {
  const ids = events.value.flatMap((e) =>
    mode.value === 'group' ? groupsOf(e) : mode.value === 'teacher' ? [e.teacher_id] : [e.room_id])
  return [...new Set(ids.filter((id) => id != null).map(String))].sort().map((id) => ({
    id,
    name: names.value[mode.value].get(id) || id,
    days: buildDays(id),
  }))
})

async function load() {
  schedule.value = null; error.value = ''
  if (!scheduleId.value) return
  loading.value = true
  try {
    schedule.value = await api.get('/schedules/' + scheduleId.value)
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}
watch(scheduleId, load, { immediate: true })
const print = () => window.print()
const periodText = (it) => (it.from === it.to ? 'คาบ ' + it.from : 'คาบ ' + it.from + '–' + it.to)
</script>

<template>
  <main class="page">
    <div class="no-print">
      <h1 class="page-title">พิมพ์ตารางสอน</h1>
      <p class="page-lead">หนึ่งรายการต่อหนึ่งหน้า กระดาษ A4 แนวตั้ง แสดงเป็นรายการแยกตามวัน</p>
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
      <section v-for="s in sheets" :key="s.id" class="print-sheet mt-6 rounded-xl border border-slate-200 bg-white p-5">
        <h2 class="section-title mb-3">ตารางสอน · {{ label }}: {{ s.name }}</h2>
        <div v-for="d in s.days" :key="d.day" class="pl-day">
          <h3 class="pl-day-title">{{ d.label }}</h3>
          <p v-if="!d.items.length" class="pl-empty">ไม่มีคาบเรียน</p>
          <div v-for="it in d.items" :key="it.key + it.from" class="pl-row">
            <span class="pl-period">{{ periodText(it) }}</span>
            <span class="pl-time">{{ it.start }}–{{ it.end }}</span>
            <span class="pl-subject">{{ it.subject }}</span>
            <span class="pl-extra"><small>{{ modeInfo.cols[0] }}</small> {{ it.extra[0] }}</span>
            <span class="pl-extra"><small>{{ modeInfo.cols[1] }}</small> {{ it.extra[1] }}</span>
          </div>
        </div>
      </section>
    </template>
  </main>
</template>

<style>
.pl-day { margin-top: 0.6rem; break-inside: avoid; }
.pl-day-title { font-weight: 700; color: #064e3b; background: #ecfdf5; border-left: 4px solid #047857; padding: 0.15rem 0.6rem; border-radius: 4px; }
.pl-empty { padding: 0.2rem 0.6rem; color: #64748b; font-size: 0.85rem; }
.pl-row { display: grid; grid-template-columns: 4.2rem 6.2rem 1fr 1fr 1fr; gap: 0 0.6rem; padding: 0.2rem 0.6rem; border-bottom: 1px solid #e2e8f0; font-size: 0.9rem; line-height: 1.5; }
.pl-period { font-weight: 600; color: #047857; }
.pl-time { color: #475569; font-variant-numeric: tabular-nums; }
.pl-subject { font-weight: 600; }
.pl-extra small { color: #64748b; margin-right: 0.25rem; }

@media print {
  @page { size: A4 portrait; margin: 10mm; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .no-print, aside#sidebar, div:has(~ aside#sidebar) { display: none !important; }
  [class*="pl-64"] { padding-left: 0 !important; }
  body { background: #fff !important; }
  main.page { max-width: none !important; margin: 0 !important; padding: 0 !important; }
  .print-sheet { margin: 0 !important; border: 0 !important; padding: 0 !important; }
  .print-sheet + .print-sheet { break-before: page; }
  .print-sheet .section-title { font-size: 1.05rem; margin-bottom: 0.3rem; }
  .pl-day { margin-top: 0.35rem; }
  .pl-row { font-size: 0.8rem; line-height: 1.35; padding: 0.1rem 0.5rem; }
  .pl-day-title { font-size: 0.85rem; line-height: 1.3; }
  .pl-empty { font-size: 0.75rem; padding: 0.05rem 0.5rem; }
}
</style>

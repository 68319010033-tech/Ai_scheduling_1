<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { Printer, X } from 'lucide-vue-next'
import { useDatasetStore } from '../stores/dataset.js'
import { rowsToObjects } from '../lib/timetable.js'

const props = defineProps({ modelValue: Boolean, schedule: { type: Object, default: null } })
const emit = defineEmits(['update:modelValue'])
const close = () => emit('update:modelValue', false)

const ds = useDatasetStore()
const mode = ref('group')
const closeBtn = ref(null)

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
const events = computed(() => props.schedule?.events || [])
const timeslots = computed(() => table('timeslot'))
const modeInfo = computed(() => MODES.find((m) => m.id === mode.value))

// ชื่อวันแสดงตามไฟล์ timeslot (แปลงเฉพาะรหัสอังกฤษให้เป็นไทย เพื่อการแสดงผลเท่านั้น)
const DAY_CODES = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']
const DAY_TH = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์']
const codeIdx = (d) => {
  const s = String(d ?? '').trim()
  return /^[A-Za-z]/.test(s) ? DAY_CODES.indexOf(s.slice(0, 3).toUpperCase()) : -1
}
const dayText = (d) => (codeIdx(d) >= 0 ? DAY_TH[codeIdx(d)] : String(d ?? ''))
const dayRank = (d) => {
  if (codeIdx(d) >= 0) return codeIdx(d)
  const j = DAY_TH.findIndex((x) => String(d ?? '').startsWith(x))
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
  if (!props.modelValue) return []
  const ids = events.value.flatMap((e) =>
    mode.value === 'group' ? groupsOf(e) : mode.value === 'teacher' ? [e.teacher_id] : [e.room_id])
  return [...new Set(ids.filter((id) => id != null).map(String))].sort().map((id) => ({
    id,
    name: names.value[mode.value].get(id) || id,
    days: buildDays(id),
  }))
})
const periodText = (it) => (it.from === it.to ? 'คาบ ' + it.from : 'คาบ ' + it.from + '–' + it.to)
const print = () => window.print()

const onKey = (e) => { if (e.key === 'Escape' && props.modelValue) close() }
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
watch(() => props.modelValue, async (open) => {
  if (open) { await nextTick(); closeBtn.value?.focus() }
})
</script>

<template>
  <Teleport to="body">
    <div v-if="modelValue" class="pm-root" @click.self="close">
      <div class="pm-panel" role="dialog" aria-modal="true" aria-labelledby="pm-title">
        <header class="pm-head">
          <h2 id="pm-title" class="section-title">ตารางสอน (รายการแยกตามวัน)</h2>
          <button ref="closeBtn" type="button" class="btn-secondary !min-h-9 !px-2" aria-label="ปิด" @click="close">
            <X :size="18" aria-hidden="true" />
          </button>
        </header>
        <div class="pm-bar">
          <select v-model="mode" class="field !mt-0 !w-auto" aria-label="เลือกมุมมอง">
            <option v-for="m in MODES" :key="m.id" :value="m.id">ตาม{{ m.label }}</option>
          </select>
          <button type="button" class="product-button" :disabled="!sheets.length" @click="print">
            <Printer :size="16" aria-hidden="true" />พิมพ์ / บันทึก PDF ({{ sheets.length }} หน้า)
          </button>
          <span class="text-sm text-slate-600">กระดาษ A4 แนวตั้ง หนึ่งรายการต่อหนึ่งหน้า</span>
        </div>
        <p v-if="!timeslots.length" role="alert" class="alert tone-warn mx-4 mb-3">ไม่พบข้อมูลช่วงเวลา กลับไปอัปโหลดข้อมูลก่อน</p>
        <div class="pm-body">
          <section v-for="s in sheets" :key="s.id" class="print-sheet">
            <h3 class="pl-sheet-title">ตารางสอน · {{ modeInfo.label }}: {{ s.name }}</h3>
            <div v-for="d in s.days" :key="d.day" class="pl-day">
              <h4 class="pl-day-title">{{ d.label }}</h4>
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
          <p v-if="!sheets.length && timeslots.length" class="pl-empty">ไม่มีคาบในตารางให้แสดง</p>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style>
.pm-root { position: fixed; inset: 0; z-index: 50; display: flex; align-items: center; justify-content: center; padding: 1rem; background: rgba(15, 23, 42, 0.5); }
.pm-panel { display: flex; flex-direction: column; width: 100%; max-width: 56rem; max-height: 90vh; background: #fff; border-radius: 1rem; box-shadow: 0 20px 50px rgba(0, 0, 0, 0.25); overflow: hidden; }
.pm-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; padding: 0.9rem 1.1rem; border-bottom: 1px solid #e2e8f0; }
.pm-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; padding: 0.75rem 1.1rem; }
.pm-body { overflow-y: auto; padding: 0 1.1rem 1.1rem; }
.print-sheet { margin-top: 1rem; padding: 1rem; border: 1px solid #e2e8f0; border-radius: 0.75rem; }
.pl-sheet-title { font-weight: 700; font-size: 1.05rem; color: #064e3b; }
.pl-day { margin-top: 0.6rem; break-inside: avoid; }
.pl-day-title { font-weight: 700; color: #064e3b; background: #ecfdf5; border-left: 4px solid #047857; padding: 0.15rem 0.6rem; border-radius: 4px; }
.pl-empty { padding: 0.2rem 0.6rem; color: #64748b; font-size: 0.85rem; }
.pl-row { display: grid; grid-template-columns: 4.2rem 6.2rem 1fr 1fr 1fr; gap: 0 0.6rem; padding: 0.2rem 0.6rem; border-bottom: 1px solid #e2e8f0; font-size: 0.9rem; line-height: 1.5; }
.pl-period { font-weight: 600; color: #047857; }
.pl-time { color: #475569; font-variant-numeric: tabular-nums; }
.pl-subject { font-weight: 600; }
.pl-extra small { color: #64748b; margin-right: 0.25rem; }
@media (max-width: 40rem) {
  .pl-row { grid-template-columns: 1fr 1fr; }
  .pl-subject { grid-column: 1 / -1; }
}

@media print {
  @page { size: A4 portrait; margin: 10mm; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body > *:not(.pm-root) { display: none !important; }
  body { background: #fff !important; }
  .pm-root { position: static !important; display: block !important; padding: 0 !important; background: none !important; }
  .pm-panel { max-width: none !important; max-height: none !important; overflow: visible !important; box-shadow: none !important; border-radius: 0 !important; }
  .pm-head, .pm-bar { display: none !important; }
  .pm-body { overflow: visible !important; padding: 0 !important; }
  .print-sheet { margin: 0 !important; padding: 0 !important; border: 0 !important; }
  .print-sheet + .print-sheet { break-before: page; }
  .pl-sheet-title { font-size: 1.05rem; margin-bottom: 0.3rem; }
  .pl-day { margin-top: 0.35rem; }
  .pl-row { grid-template-columns: 4.2rem 6.2rem 1fr 1fr 1fr !important; font-size: 0.8rem; line-height: 1.35; padding: 0.1rem 0.5rem; }
  .pl-subject { grid-column: auto !important; }
  .pl-day-title { font-size: 0.85rem; line-height: 1.3; }
  .pl-empty { font-size: 0.75rem; padding: 0.05rem 0.5rem; }
}
</style>

<script setup>
import { ref, computed, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { Printer, X } from 'lucide-vue-next'
import { useDatasetStore } from '../stores/dataset.js'
import { rowsToObjects } from '../lib/timetable.js'

const props = defineProps({ modelValue: Boolean, schedule: { type: Object, default: null } })
const emit = defineEmits(['update:modelValue'])
const close = () => emit('update:modelValue', false)

const ds = useDatasetStore()
const picked = ref(new Set())
const perPage = ref(1)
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
function buildDays(mode, id) {
  const mine = events.value
    .filter(e => mode === 'group' ? groupsOf(e).includes(id) : String(mode === 'teacher' ? e.teacher_id : e.room_id) === id)
    .map((e) => ({ e, slot: slotById.value.get(String(e.timeslot_id)) }))
    .filter((x) => x.slot)
    .sort((a, b) => Number(a.slot.period) - Number(b.slot.period))
  return days.value.map((day) => {
    const items = []
    for (const { e, slot } of mine.filter((x) => x.slot.day === day)) {
      const p = Number(slot.period)
      const key = [e.subject_id, e.teacher_id, e.room_id, groupsOf(e).slice().sort().join(',')].join('|')
      const last = items[items.length - 1]
      if (last && last.key === key && last.to + 1 === p) {
        last.to = p
        last.end = hhmm(slot.end)
        continue
      }
      const gs = groupsOf(e).map((g) => names.value.group.get(g) || g)
      const teacher = e.teacher_id != null ? names.value.teacher.get(String(e.teacher_id)) || e.teacher_id : '—'
      const room = e.room_id != null ? names.value.room.get(String(e.room_id)) || e.room_id : '—'
      const extra = mode === 'group' ? [teacher, room] : mode === 'teacher' ? [gs.join(', ') || '—', room] : [teacher, gs.join(', ') || '—']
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
const categories = computed(() => MODES.map(mode => {
  const counts = new Map()
  for (const e of events.value) {
    const ids = mode.id === 'group' ? groupsOf(e) : [mode.id === 'teacher' ? e.teacher_id : e.room_id]
    for (const id of ids.filter(id => id != null).map(String)) counts.set(id, (counts.get(id) || 0) + 1)
  }
  const options = [...counts].map(([id, count]) => ({
    id, key: mode.id + ':' + id, name: names.value[mode.id].get(id) || id, count, mode,
  })).sort((a,b) => a.name.localeCompare(b.name,'th',{numeric:true}))
  return { ...mode, options }
}))
function selectCategory(category, on) {
  for (const item of category.options) {
    if (on) picked.value.add(item.key)
    else picked.value.delete(item.key)
  }
}
const sheets = computed(() => categories.value.flatMap(c => c.options)
  .filter(item => picked.value.has(item.key))
  .map(item => ({ ...item, days: buildDays(item.mode.id, item.id) })))
const pages = computed(() => {
  const result = []
  for (let i = 0; i < sheets.value.length; i += perPage.value) result.push(sheets.value.slice(i, i + perPage.value))
  return result
})
const periodText = (it) => (it.from === it.to ? 'คาบ ' + it.from : 'คาบ ' + it.from + '–' + it.to)
const print = () => window.print()

const onKey = (e) => { if (e.key === 'Escape' && props.modelValue) close() }
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
watch(() => props.modelValue, async (open) => {
  if (open) { picked.value.clear(); categories.value.forEach(c => selectCategory(c,true)); await nextTick(); closeBtn.value?.focus() }
})
</script>

<template>
  <Teleport to="body">
    <div v-if="modelValue" class="pm-root" @click.self="close">
      <div class="pm-panel" role="dialog" aria-modal="true" aria-labelledby="pm-title">
        <header class="pm-head">
          <h2 id="pm-title" class="section-title">พิมพ์ / บันทึกเป็น PDF</h2>
          <button ref="closeBtn" type="button" class="btn-secondary !min-h-9 !px-2" aria-label="ปิด" @click="close">
            <X :size="18" aria-hidden="true" />
          </button>
        </header>
        <div class="pm-controls overflow-y-auto p-5 space-y-5">
          <section v-for="c in categories" :key="c.id">
            <div class="flex flex-wrap items-center gap-3 text-sm">
              <strong>ราย{{ c.label }}</strong>
              <span>เลือก {{ c.options.filter(i => picked.has(i.key)).length }}/{{ c.options.length }}</span>
              <button class="link" @click="selectCategory(c,true)">เลือกทั้งหมด</button>
              <button class="link" @click="selectCategory(c,false)">ล้าง</button>
            </div>
            <div class="mt-2 flex flex-wrap gap-2">
              <button v-for="i in c.options" :key="i.key" type="button" :aria-pressed="picked.has(i.key)"
                class="rounded-full border px-3 py-1 text-sm" :class="picked.has(i.key) ? 'bg-emerald-700 text-white border-emerald-700' : 'border-slate-300'"
                @click="picked.has(i.key) ? picked.delete(i.key) : picked.add(i.key)">{{ i.name }} <small>{{ i.count }} คาบ</small></button>
            </div>
          </section>
          <fieldset><legend class="mb-2 font-semibold">การจัดหน้า</legend>
            <div class="flex flex-wrap gap-3"><label v-for="n in [1,2]" :key="n" class="rounded-xl border p-3 grow" :class="perPage === n && 'border-emerald-600 bg-emerald-50'">
              <input type="radio" v-model="perPage" :value="n"> {{ n }} ตารางต่อหน้า · A4 {{ n === 1 ? 'แนวนอน' : 'แนวตั้ง' }}
            </label></div>
          </fieldset>
        </div>
        <footer class="pm-bar border-t"><span class="mr-auto" aria-live="polite">เลือก {{ sheets.length }} ตาราง · ประมาณ {{ pages.length }} หน้า</span>
          <button class="btn-secondary" @click="close">ยกเลิก</button>
          <button class="product-button" :disabled="!sheets.length || !timeslots.length" @click="print"><Printer :size="16"/> พิมพ์ / บันทึกเป็น PDF</button>
        </footer>
        <div class="pm-body" :class="perPage === 1 ? 'pm-landscape' : 'pm-portrait'">
          <article v-for="(page, index) in pages" :key="index" class="pm-page">
          <section v-for="s in page" :key="s.key" class="print-sheet">
            <h3 class="pl-sheet-title">ตารางสอน · {{ s.mode.label }}: {{ s.name }}</h3>
            <div v-for="d in s.days" :key="d.day" class="pl-day">
              <h4 class="pl-day-title">{{ d.label }}</h4>
              <p v-if="!d.items.length" class="pl-empty">ไม่มีคาบเรียน</p>
              <div v-for="it in d.items" :key="it.key + it.from" class="pl-row">
                <span class="pl-period">{{ periodText(it) }}</span>
                <span class="pl-time">{{ it.start }}–{{ it.end }}</span>
                <span class="pl-subject">{{ it.subject }}</span>
                <span class="pl-extra"><small>{{ s.mode.cols[0] }}</small> {{ it.extra[0] }}</span>
                <span class="pl-extra"><small>{{ s.mode.cols[1] }}</small> {{ it.extra[1] }}</span>
              </div>
            </div>
          </section>
          </article>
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

@media screen { .pm-body { display: none; } }
@media print {
  @page pm-wide { size: A4 landscape; margin: 7mm; }
  @page pm-tall { size: A4 portrait; margin: 7mm; }
  .pm-landscape { page: pm-wide; }
  .pm-portrait { page: pm-tall; }
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body > *:not(.pm-root) { display: none !important; }
  body { background: #fff !important; }
  .pm-root { position: static !important; display: block !important; padding: 0 !important; background: none !important; }
  .pm-panel { display: block !important; max-width: none !important; max-height: none !important; overflow: visible !important; box-shadow: none !important; border-radius: 0 !important; }
  .pm-head, .pm-bar, .pm-controls { display: none !important; }
  .pm-body { overflow: visible !important; padding: 0 !important; }
  .print-sheet { margin: 0 !important; padding: 0 !important; border: 0 !important; }
  .pm-page + .pm-page { break-before: page; }
  .pm-portrait .print-sheet + .print-sheet { margin-top: 3mm !important; }
  .pl-sheet-title { font-size: 1.05rem; margin-bottom: 0.3rem; }
  .pl-day { margin-top: 0.35rem; }
  .pl-row { grid-template-columns: 4.2rem 6.2rem 1fr 1fr 1fr !important; font-size: 8pt; line-height: 1.16; padding: 0.1mm 1mm; }
  .pl-subject { grid-column: auto !important; }
  .pl-day-title { font-size: 0.85rem; line-height: 1.3; }
  .pl-empty { font-size: 0.75rem; padding: 0.05rem 0.5rem; }
}
</style>

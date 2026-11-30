<script setup>
import { ref, computed, nextTick, watch } from 'vue'
import { Plus, Undo2, Trash2, ChevronLeft, ChevronRight } from 'lucide-vue-next'
import { useDatasetStore } from '../stores/dataset.js'
import { normalizeHeader } from '../lib/detectFileType.js'
import ConfirmDialog from './ConfirmDialog.vue'

const props = defineProps({
  item: { type: Object, required: true },
  issues: { type: Array, default: () => [] },
})
const ds = useDatasetStore()
const PAGE = 100
const search = ref('')
const onlyBad = ref(false)
const page = ref(0)
const pendingDelete = ref(null)

// ช่องอ้างอิง → ดึงตัวเลือกจากไฟล์ต้นทาง · ช่องที่มีค่าจำกัด → ดึงจากค่าที่มีอยู่จริง (ห้ามฝัง)
const REF = {
  teach: { teacher_id: ['teacher', 'teacher_id'], subject_id: ['subject', 'subject_id'] },
  register: { group_id: ['student_group', 'group_id'], subject_id: ['subject', 'subject_id'] },
}
const SELF = ['room_type', 'day', 'role']

const colIndex = (name) => props.item.headers.findIndex((h) => h === name || normalizeHeader(h) === name)

// row ของ issue = แถวข้อมูลลำดับที่ (เริ่ม 1 ไม่นับหัว) [ต้องยืนยันกับ backend]
const bad = computed(() => {
  const m = new Map()
  for (const i of props.issues) {
    const r = Number(i.row) - 1
    if (!(r >= 0)) continue
    const key = `${r}:${i.column ? colIndex(i.column) : -1}`
    if (m.get(key) !== 'block') m.set(key, i.severity)
  }
  return m
})
const badRows = computed(() => new Set([...bad.value.keys()].map((k) => Number(k.split(':')[0]))))

const visible = computed(() => {
  const q = search.value.trim().toLowerCase()
  const out = []
  props.item.rows.forEach((row, r) => {
    if (onlyBad.value && !badRows.value.has(r)) return
    if (q && !row.some((v) => String(v).toLowerCase().includes(q))) return
    out.push(r)
  })
  return out
})
const pages = computed(() => Math.max(1, Math.ceil(visible.value.length / PAGE)))
const shown = computed(() => visible.value.slice(page.value * PAGE, (page.value + 1) * PAGE))
watch([search, onlyBad], () => { page.value = 0 })
watch(pages, (p) => { if (page.value > p - 1) page.value = p - 1 })

const options = computed(() =>
  props.item.headers.map((h, i) => {
    const col = normalizeHeader(h)
    const ref = REF[props.item.type]?.[col]
    let vals = []
    if (ref) {
      const src = ds.items.find((x) => x.type === ref[0])
      const ci = src ? src.headers.findIndex((x) => normalizeHeader(x) === ref[1]) : -1
      if (ci >= 0) vals = src.rows.map((r) => r[ci])
    } else if (SELF.includes(col)) {
      vals = props.item.rows.map((r) => r[i])
    }
    return [...new Set(vals.map((v) => String(v).trim()).filter(Boolean))].slice(0, 500)
  }),
)

const cellId = (r, c) => `cell-${props.item.id}-${r}-${c}`
const cellCls = (r, c) => {
  const s = bad.value.get(`${r}:${c}`)
  return s === 'block' ? 'border-err bg-red-50' : s === 'warn' ? 'border-warn bg-amber-50' : 'border-transparent hover:border-slate-300'
}

async function goTo(row, column) {
  const r = Number(row) - 1
  search.value = ''
  onlyBad.value = false
  await nextTick()
  const pos = visible.value.indexOf(r)
  if (pos < 0) return
  page.value = Math.floor(pos / PAGE)
  await nextTick()
  const el = document.getElementById(cellId(r, Math.max(0, colIndex(column))))
  el?.scrollIntoView({ block: 'center' })
  el?.focus()
}

async function add() {
  ds.addRow(props.item)
  search.value = ''
  onlyBad.value = false
  await nextTick()
  page.value = pages.value - 1
  await nextTick()
  document.getElementById(cellId(props.item.rows.length - 1, 0))?.focus()
}

function confirmDelete() {
  ds.removeRow(props.item, pendingDelete.value)
  pendingDelete.value = null
}

defineExpose({ goTo })
</script>

<template>
  <div>
    <div class="flex flex-wrap items-center gap-3">
      <input v-model="search" type="search" placeholder="ค้นหาแถว" aria-label="ค้นหาแถว" class="field !mt-0 !w-56" />
      <label class="flex min-h-11 items-center gap-2 text-sm">
        <input v-model="onlyBad" type="checkbox" class="size-4 accent-primary-700" />เฉพาะแถวที่ผิด
      </label>
      <div class="ml-auto flex gap-2">
        <button type="button" class="btn-secondary" :disabled="!ds.canUndo(item)" @click="ds.undo(item)">
          <Undo2 :size="16" aria-hidden="true" />ย้อนกลับ
        </button>
        <button type="button" class="btn-secondary" @click="add"><Plus :size="16" aria-hidden="true" />เพิ่มแถว</button>
      </div>
    </div>

    <div class="mt-3 max-h-[28rem] overflow-auto rounded-lg border border-slate-200">
      <table class="min-w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th class="sticky top-0 z-[1] bg-slate-100 px-2 py-2 text-left font-medium text-slate-500">#</th>
            <th v-for="h in item.headers" :key="h" class="sticky top-0 z-[1] bg-slate-100 px-2 py-2 text-left font-medium">{{ h }}</th>
            <th class="sticky top-0 z-[1] bg-slate-100"><span class="sr-only">ลบแถว</span></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="r in shown" :key="r" :class="badRows.has(r) ? 'bg-red-50/50' : ''">
            <td class="px-2 py-1 tabular-nums text-slate-400">{{ r + 1 }}</td>
            <td v-for="(h, c) in item.headers" :key="c" class="px-1 py-1">
              <input :id="cellId(r, c)" :value="item.rows[r][c]" :list="`dl-${item.id}-${c}`"
                class="w-full min-w-28 rounded border px-2 py-1.5 focus:border-primary-600 focus:outline-none focus:ring-2 focus:ring-primary-600/20"
                :class="cellCls(r, c)" :aria-label="`${h} แถว ${r + 1}`"
                @change="ds.setCell(item, r, c, $event.target.value)" />
            </td>
            <td class="px-1">
              <button type="button" class="rounded p-2 text-slate-400 hover:text-err" :aria-label="`ลบแถว ${r + 1}`" @click="pendingDelete = r">
                <Trash2 :size="16" aria-hidden="true" />
              </button>
            </td>
          </tr>
          <tr v-if="!shown.length">
            <td :colspan="item.headers.length + 2" class="px-3 py-8 text-center text-slate-500">ไม่พบแถวที่ตรงเงื่อนไข</td>
          </tr>
        </tbody>
      </table>
    </div>

    <datalist v-for="(o, c) in options" :id="`dl-${item.id}-${c}`" :key="c">
      <option v-for="v in o" :key="v" :value="v" />
    </datalist>

    <div class="mt-3 flex items-center justify-between text-sm text-slate-500">
      <span class="tabular-nums">{{ visible.length }} แถว</span>
      <div class="flex items-center gap-2">
        <button type="button" class="btn-secondary !px-2" :disabled="page === 0" aria-label="หน้าก่อนหน้า" @click="page--"><ChevronLeft :size="16" /></button>
        <span class="tabular-nums">หน้า {{ page + 1 }} / {{ pages }}</span>
        <button type="button" class="btn-secondary !px-2" :disabled="page >= pages - 1" aria-label="หน้าถัดไป" @click="page++"><ChevronRight :size="16" /></button>
      </div>
    </div>

    <ConfirmDialog :open="pendingDelete !== null" title="ลบแถวนี้?" confirm-text="ลบแถว"
      :message="`ลบแถวที่ ${(pendingDelete ?? 0) + 1} ออกจาก ${item.sourceName} หากแถวนี้ถูกไฟล์อื่นอ้างถึง ระบบจะแจ้งตอนตรวจสอบ`"
      @confirm="confirmDelete" @cancel="pendingDelete = null" />
  </div>
</template>
<script setup>
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Download, ArrowLeft, ArrowRight, LoaderCircle, CircleCheck, CircleAlert } from 'lucide-vue-next'
import { api } from '../lib/api.js'
import { useDatasetStore } from '../stores/dataset.js'
import { rowsToObjects, buildGrid, matchesEntity, buildBlocks, subjectHues } from '../lib/timetable.js'
import TimetableGrid from '../components/TimetableGrid.vue'
import SessionDialog from '../components/SessionDialog.vue'

const route = useRoute()
const router = useRouter()
const ds = useDatasetStore()

const scheduleId = computed(() => String(route.query.schedule || ''))
const loading = ref(false)
const error = ref('')
const schedule = ref(null)
const check = ref(null)            // ผลตรวจจาก backend (ตัวตัดสิน)
const mode = ref('group')
const selected = ref('')
const picked = ref(null)
const sheet = ref(null)
const saving = ref(false)

const MODES = [
  { id: 'group', label: 'ตามกลุ่มเรียน' },
  { id: 'teacher', label: 'ตามครู' },
  { id: 'room', label: 'ตามห้อง' },
]

// ตารางข้อมูลจากชุดที่อัปโหลด (ชื่อ + timeslot) · ไม่มี = ใช้รหัสแทนชื่อ
const table = (t) => rowsToObjects(ds.items.find((i) => i.type === t))
const timeslots = computed(() => table('timeslot'))
const entities = computed(() => ({
  group: table('student_group').map((r) => ({ id: r.group_id, name: r.group_name || r.group_id })),
  teacher: table('teacher').map((r) => ({ id: r.teacher_id, name: r.teacher_name || r.teacher_id })),
  room: table('room').map((r) => ({ id: r.room_id, name: r.room_name || r.room_id })),
}))
const names = computed(() => ({
  group: new Map(entities.value.group.map((e) => [e.id, e.name])),
  teacher: new Map(entities.value.teacher.map((e) => [e.id, e.name])),
  room: new Map(entities.value.room.map((e) => [e.id, e.name])),
  subject: new Map(table('subject').map((r) => [r.subject_id, r.subject_name || r.subject_id])),
}))

const events = computed(() => schedule.value?.events || [])
const grid = computed(() => buildGrid(timeslots.value, events.value, schedule.value?.breakPeriods ?? null,
  events.value.filter(e => matchesEntity(e, mode.value, selected.value))))
const hues = computed(() => subjectHues(events.value.map((e) => e.subject_id)))

// รายการใน dropdown: เฉพาะที่มีเหตุการณ์ในตาราง (ครู/ห้องที่ไม่มีงานไม่ต้องโชว์) · ไม่มีข้อมูลชื่อ = ใช้รหัสจากเหตุการณ์
const options = computed(() => {
  const used = new Set()
  for (const e of events.value) {
    if (mode.value === 'group') (e.group_ids || [e.group_id]).forEach((g) => used.add(String(g)))
    else if (mode.value === 'teacher') used.add(String(e.teacher_id))
    else if (e.room_id != null) used.add(String(e.room_id))
  }
  const known = entities.value[mode.value].filter((x) => used.has(String(x.id)))
  const knownIds = new Set(known.map((x) => String(x.id)))
  return [...known, ...[...used].filter((id) => !knownIds.has(id)).map((id) => ({ id, name: id }))]
})
watch([options, mode], () => { if (!options.value.some((o) => o.id === selected.value)) selected.value = options.value[0]?.id || '' }, { immediate: true })

const blocks = computed(() => (selected.value ? buildBlocks(events.value, mode.value, selected.value, grid.value) : []))
const periodsPerWeek = computed(() => blocks.value.reduce((s, b) => s + b.span, 0))
const selectedName = computed(() => options.value.find((o) => o.id === selected.value)?.name || '')

const failed = computed(() => (check.value?.rules || []).filter((r) => !r.pass))
const valid = computed(() => check.value?.valid === true)

async function load() {
  if (!scheduleId.value) return
  loading.value = true
  error.value = ''
  try {
    schedule.value = await api.get(`/schedules/${scheduleId.value}`)
    check.value = await api.post(`/schedules/${scheduleId.value}/validate`, {})
  } catch (e) {
    error.value = e.message
  } finally {
    loading.value = false
  }
}
onMounted(load)
watch(scheduleId, load)

async function downloadPng() {
  if (!sheet.value || saving.value) return
  saving.value = true
  try {
    const { toPng } = await import('html-to-image')
    const url = await toPng(sheet.value, { pixelRatio: 2, backgroundColor: '#ffffff' })
    const a = document.createElement('a')
    a.href = url
    a.download = `timetable-colorful-${mode.value}-${selected.value}.png`.replace(/[^\w.\-ก-๙]/g, '_')
    a.click()
  } catch {
    error.value = 'สร้างรูปไม่สำเร็จ ลองใหม่อีกครั้ง'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <main class="page w-full max-w-none">
    <h1 class="page-title">ดูตารางสอน</h1>
    <p class="page-lead">เลือกมุมมองและรายการที่ต้องการดู</p>

    <section v-if="!scheduleId" class="empty mt-6">
      <p class="font-semibold text-slate-900">ยังไม่มีตารางให้แสดง</p>
      <p class="text-sm">จัดตารางก่อน แล้วเปิดดูผลจากหน้าจัดตาราง</p>
      <RouterLink to="/generate" class="product-button mt-2">ไปจัดตาราง</RouterLink>
    </section>

    <template v-else>
      <p v-if="loading" class="mt-6 flex items-center gap-2 text-slate-600" aria-live="polite">
        <LoaderCircle :size="18" class="animate-spin" aria-hidden="true" />กำลังโหลดตาราง…
      </p>
      <p v-if="error" role="alert" class="alert tone-err mt-6">
        <CircleAlert :size="16" class="mt-0.5 shrink-0" aria-hidden="true" />{{ error }}
        <button type="button" class="link ml-auto" @click="load">ลองใหม่</button>
      </p>

      <template v-if="schedule">
        <!-- ผลตรวจ: backend เป็นตัวตัดสิน -->
        <section class="mt-6 rounded-xl border p-4" :class="valid ? 'tone-ok' : 'tone-err'" aria-live="polite">
          <p class="flex items-center gap-2 font-semibold">
            <CircleCheck v-if="valid" :size="18" aria-hidden="true" /><CircleAlert v-else :size="18" aria-hidden="true" />
            {{ valid ? 'ตารางผ่านทุกเงื่อนไขที่เปิดใช้' : `ไม่ผ่าน ${failed.length} เงื่อนไข` }}
          </p>
          <ul v-if="failed.length" class="mt-2 space-y-1 text-sm">
            <li v-for="r in failed" :key="r.id">{{ r.name }} <span class="tabular-nums">({{ r.violations }} จุด)</span></li>
          </ul>
        </section>

        <div class="mt-6 flex flex-wrap items-end gap-3">
          <div role="tablist" aria-label="มุมมอง" class="flex rounded-lg border border-slate-300 bg-white p-0.5">
            <button v-for="m in MODES" :key="m.id" role="tab" :aria-selected="mode === m.id" type="button"
              class="min-h-10 rounded-md px-3 text-sm transition-colors duration-150"
              :class="mode === m.id ? 'bg-primary-700 font-semibold text-white' : 'text-slate-700 hover:bg-slate-100'" @click="mode = m.id">{{ m.label }}</button>
          </div>
          <label class="min-w-56 flex-1 sm:max-w-sm">
            <span class="sr-only">เลือกรายการ</span>
            <select v-model="selected" class="field !mt-0">
              <option v-for="o in options" :key="o.id" :value="o.id">{{ o.name }}<template v-if="o.name !== o.id"> ({{ o.id }})</template></option>
            </select>
          </label>
          <button type="button" class="btn-secondary sm:ml-auto" :disabled="saving || !blocks.length" @click="downloadPng">
            <Download :size="16" aria-hidden="true" />{{ saving ? 'กำลังสร้างรูป…' : 'ดาวน์โหลดรูป' }}
          </button>
        </div>

        <p class="mt-4 text-sm text-slate-600 tabular-nums">{{ blocks.length }} รายการ · {{ periodsPerWeek }} คาบ/สัปดาห์</p>

        <div v-if="!timeslots.length" role="alert" class="alert tone-warn mt-3">
          ไม่พบข้อมูลช่วงเวลา (timeslot) ในชุดข้อมูลที่โหลดอยู่ กลับไปอัปโหลดและตรวจสอบข้อมูลก่อน จึงจะวาดตารางได้
        </div>
        <div v-else ref="sheet" class="mt-3 rounded-xl border border-slate-200 bg-white p-4">
          <div class="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 class="section-title">ตารางเรียน</h2>
            <span class="badge bg-primary-50 text-primary-700">{{ MODES.find((m) => m.id === mode).label.replace('ตาม', '') }}: {{ selectedName }}</span>
          </div>
          <TimetableGrid :grid="grid" :blocks="blocks" :mode="mode" :hues="hues" :names="names" @pick="picked = $event" />
          <p v-if="grid.breaksInferred && grid.breaks.size" class="mt-2 text-xs text-slate-600">คาบพักเดาจากคาบที่ไม่มีรายการสอนเลยทั้งตาราง</p>
        </div>
      </template>
    </template>

    <SessionDialog :block="picked" :grid="grid" :names="names" @close="picked = null" />

    <div class="mt-8 flex items-center justify-between">
      <RouterLink to="/generate" class="inline-flex min-h-11 items-center gap-1 font-medium text-primary-700 hover:underline">
        <ArrowLeft :size="16" aria-hidden="true" />กลับ
      </RouterLink>
      <button class="product-button" :disabled="!valid" @click="router.push({ path: '/export', query: { schedule: scheduleId } })">
        ถัดไป: ส่งออกผลลัพธ์<ArrowRight :size="16" aria-hidden="true" />
      </button>
    </div>
  </main>
</template>

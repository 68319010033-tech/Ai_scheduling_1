<script setup>
import { ref, computed, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Download, ArrowLeft, LoaderCircle, CircleAlert } from 'lucide-vue-next'
import { api } from '../lib/api.js'
import { rowsToObjects, dayLabel } from '../lib/timetable.js'
import { useStepAccess } from '../lib/stepAccess.js'
import { useDatasetStore } from '../stores/dataset.js'
import { useJobStore } from '../stores/job.js'
import { TYPES } from '../lib/detectFileType.js'
import RuleResults from '../components/RuleResults.vue'
import PrintModal from '../components/PrintModal.vue'

const CSV_HEADER = 'group_id,timeslot_id,subject_id,teacher_id,room_id'

const route = useRoute()
const ds = useDatasetStore()
const job = useJobStore()
const access = useStepAccess()

const scheduleId = computed(() => String(route.query.schedule || access.scheduleId() || ''))
const schedule = ref(null)
const check = ref(null)
const loading = ref(false)
const error = ref('')
const checkError = ref('')
const busy = ref('')
const done = ref('')
const fileError = ref('')
const printOpen = ref(false)

const datasetId = computed(() => schedule.value?.datasetId || '')
const datasetName = computed(() => (ds.datasetId === datasetId.value && ds.savedName) || datasetId.value)
const failed = computed(() => (check.value?.rules || []).filter((r) => !r.pass))
const events = computed(() => schedule.value?.events || [])
const rowCount = computed(() => events.value.reduce((n, e) => n + (e.group_ids?.length || 0), 0))
// สถิติการคำนวณแสดงเฉพาะเมื่องานล่าสุดเป็นของตารางนี้
const solver = computed(() => (job.job?.scheduleId === scheduleId.value ? job.job.solver : null))
const seconds = computed(() => {
  const s = solver.value
  return s?.searchSeconds === undefined ? null : ((s.buildSeconds || 0) + s.searchSeconds).toFixed(2)
})
const stats = computed(() => [
  { label: 'เวลาคำนวณ (วินาที)', value: seconds.value ?? '-' },
  { label: 'สถานะ CP-SAT', value: solver.value?.status || '-' },
  { label: 'คาบสอนรวม', value: events.value.length },
  { label: 'แถวในไฟล์คำตอบ', value: rowCount.value },
])

const cards = computed(() => [
  { key: 'csv', title: 'output.csv', desc: 'ไฟล์คำตอบที่ส่งตรวจ', path: `/schedules/${scheduleId.value}/export?format=csv`, name: 'output.csv', main: true },
  { key: 'report', title: 'report.md', desc: 'รายงานสำหรับผู้ใช้งาน', path: `/schedules/${scheduleId.value}/export?format=report`, name: 'report.md' },
  { key: 'log', title: 'ประวัติการล้างข้อมูล', desc: 'บันทึกสิ่งที่แก้ในข้อมูลดิบ', path: `/datasets/${datasetId.value}/cleaning-log`, name: 'cleaning_log.csv' },
])

async function load() {
  schedule.value = null; check.value = null
  error.value = ''; checkError.value = ''; done.value = ''; fileError.value = ''
  if (!scheduleId.value) return
  loading.value = true
  try {
    schedule.value = await api.get(`/schedules/${scheduleId.value}`)
  } catch (e) {
    error.value = e.message
  }
  if (schedule.value) await validate()
  loading.value = false
}
async function validate() {
  checkError.value = ''
  try {
    check.value = await api.post(`/schedules/${scheduleId.value}/validate`, {})
  } catch (e) {
    checkError.value = e.message
  }
}
watch(scheduleId, load, { immediate: true })

async function download({ key, path, name }) {
  if (busy.value) return
  busy.value = key; done.value = ''; fileError.value = ''
  try {
    const { blob, filename } = await api.download(path)
    const saveAs = filename || name
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = saveAs
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    done.value = `เตรียมไฟล์ให้ดาวน์โหลดแล้ว · ${saveAs}`
    // blob.text() ตัด BOM ให้เอง
    if (key === 'csv' && (await blob.text()).split(/\r?\n/)[0] !== CSV_HEADER) {
      fileError.value = `หัวคอลัมน์ของไฟล์คำตอบไม่ตรง ต้องเป็น ${CSV_HEADER}`
    }
  } catch (e) {
    fileError.value = `ดาวน์โหลดไม่สำเร็จ: ${e.message}`
  } finally {
    busy.value = ''
  }
}

async function exportExcel() {
  busy.value = 'excel'; fileError.value = ''; done.value = ''
  try {
    const XLSX = await import('xlsx')
    const workbook = XLSX.utils.book_new()
    function lookup(type, key) {
      return new Map(rowsToObjects(ds.items.find(i => i.type === type)).map(row => [row[key], row]))
    }
    const groups = lookup('student_group', 'group_id')
    const teachers = lookup('teacher', 'teacher_id')
    const rooms = lookup('room', 'room_id')
    const subjects = lookup('subject', 'subject_id')
    const slots = lookup('timeslot', 'timeslot_id')
    const rows = events.value.flatMap(e => e.group_ids.map(id => {
      const slot = slots.get(e.timeslot_id)
      return [id, groups.get(id)?.group_name || id, e.teacher_id, teachers.get(e.teacher_id)?.teacher_name || e.teacher_id,
        e.room_id || '', rooms.get(e.room_id)?.room_name || e.room_id || 'ไม่ใช้ห้อง', e.subject_id,
        subjects.get(e.subject_id)?.subject_name || e.subject_id, slot ? dayLabel(slot.day) : '', Number(slot?.period) || '',
        slot?.start || '', slot?.end || '', e.timeslot_id]
    }))
    const headers = ['รหัสกลุ่ม','กลุ่มเรียน','รหัสครู','ครู','รหัสห้อง','ห้อง','รหัสวิชา','วิชา','วัน','คาบ','เริ่ม','สิ้นสุด','รหัสช่วงเวลา']
    const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows])
    worksheet['!autofilter'] = { ref: worksheet['!ref'] }
    worksheet['!cols'] = [14,25,14,26,14,20,18,42,14,9,12,12,18].map(wch => ({ wch }))
    XLSX.utils.book_append_sheet(workbook, worksheet, 'ตารางสอน')
    XLSX.writeFile(workbook, 'ตารางสอน.xlsx')
    done.value = 'ดาวน์โหลดตารางสอน.xlsx แล้ว'
  } catch (e) { fileError.value = 'สร้างไฟล์ Excel ไม่สำเร็จ: ' + e.message }
  finally { busy.value = '' }
}
</script>

<template>
  <main class="page">
    <h1 class="page-title">ส่งออกผลลัพธ์</h1>
    <p class="page-lead">ตรวจความถูกต้องของตาราง แล้วดาวน์โหลดไฟล์ที่ต้องส่ง</p>

    <section v-if="!scheduleId" class="empty mt-6">
      <p class="font-semibold text-slate-900">ยังไม่มีผลลัพธ์ให้ส่งออก</p>
      <RouterLink to="/upload" class="product-button mt-2">เริ่มจากอัปโหลด</RouterLink>
    </section>

    <template v-else>
      <p v-if="loading" class="mt-6 flex items-center gap-2 text-slate-600" aria-live="polite">
        <LoaderCircle :size="18" class="animate-spin" aria-hidden="true" />กำลังโหลดผลลัพธ์…
      </p>
      <p v-if="error" role="alert" class="alert tone-err mt-6">
        <CircleAlert :size="16" class="mt-0.5 shrink-0" aria-hidden="true" />{{ error }}
        <button type="button" class="link ml-auto" @click="load">ลองใหม่</button>
      </p>

      <template v-if="schedule">
        <p class="mt-6 text-sm text-slate-600">ชุดข้อมูล · <strong class="text-primary-700">{{ datasetName }}</strong></p>

        <div v-if="failed.length || check?.valid === false" role="alert" class="alert tone-err mt-3">
          <CircleAlert :size="16" class="mt-0.5 shrink-0" aria-hidden="true" />
          <span>ตารางนี้ยังไม่ผ่านเงื่อนไข{{ failed.length ? ': ' + failed.map((r) => r.name).join(', ') : '' }} ดาวน์โหลดได้ แต่ควรแก้ก่อนส่ง</span>
        </div>
        <p v-if="checkError" role="alert" class="alert tone-warn mt-3">
          ยังตรวจตารางไม่ได้: {{ checkError }}
          <button type="button" class="link ml-auto" @click="validate">ลองใหม่</button>
        </p>

        <div class="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <button v-for="c in cards" :key="c.key" type="button" :disabled="!!busy" @click="download(c)"
            class="rounded-2xl border p-5 text-left transition-colors duration-150 disabled:opacity-60"
            :class="c.main ? 'border-primary-700 bg-primary-700 text-white hover:bg-primary-600' : 'border-slate-200 bg-white hover:bg-slate-50'">
            <Download :size="20" aria-hidden="true" />
            <span class="mt-3 block font-semibold">{{ c.title }}</span>
            <span class="mt-1 block text-sm">{{ busy === c.key ? 'กำลังเตรียมไฟล์…' : c.desc }}</span>
          </button>
          <button type="button" class="rounded-2xl border border-slate-200 bg-white p-5 text-left hover:bg-slate-50" :disabled="!!busy" @click="exportExcel">
            <Download :size="20"/><span class="mt-3 block font-semibold">ส่งออก Excel (.xlsx)</span>
            <span class="mt-1 block text-sm">{{ busy === 'excel' ? 'กำลังสร้างไฟล์…' : 'ตารางรายคาบ พร้อมตัวกรองกลุ่ม ครู และห้อง' }}</span>
          </button>
        </div>
        <p v-if="done" role="status" class="alert tone-ok mt-3">{{ done }}</p>
        <p v-if="fileError" role="alert" class="alert tone-err mt-3">{{ fileError }}</p>

        <RuleResults v-if="check" :results="check" class="mt-6" />

        <section class="product-card mt-6">
          <h2 class="section-title">คุณภาพตาราง</h2>
          <dl class="mt-3 grid grid-cols-2 gap-4 md:grid-cols-4">
            <div v-for="s in stats" :key="s.label">
              <dt class="text-sm text-slate-600">{{ s.label }}</dt>
              <dd class="mt-1 text-2xl font-bold tabular-nums">{{ s.value }}</dd>
            </div>
          </dl>
        </section>

        <section class="product-card mt-6">
          <h2 class="section-title">ตารางสอน (PDF)</h2>
          <p class="mt-1 text-sm text-slate-600">เลือกตารางตามกลุ่มเรียน ครู หรือห้อง และกำหนดจำนวนตารางต่อหน้า</p>
          <button type="button" class="product-button mt-3" @click="printOpen = true">เลือกตาราง / บันทึก PDF</button>
          <PrintModal v-model="printOpen" :schedule="schedule" />
        </section>

        <section class="product-card mt-6">
          <h2 class="section-title">ไฟล์ข้อมูลที่ทำความสะอาดแล้ว</h2>
          <div class="mt-3 flex flex-wrap gap-2">
            <button v-for="t in TYPES" :key="t" type="button" class="btn-secondary" :disabled="!!busy"
              @click="download({ key: t, path: `/datasets/${datasetId}/cleaned/${t}`, name: `${t}.csv` })">
              <Download :size="16" aria-hidden="true" />{{ t }}
            </button>
          </div>
        </section>
      </template>
    </template>

    <div class="mt-8">
      <RouterLink :to="{ path: '/timetable', query: scheduleId ? { schedule: scheduleId } : {} }"
        class="inline-flex min-h-11 items-center gap-1 font-medium text-primary-700 hover:underline">
        <ArrowLeft :size="16" aria-hidden="true" />กลับไปดูตาราง
      </RouterLink>
    </div>
  </main>
</template>

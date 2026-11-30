<script setup>
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import { ClipboardCheck, LoaderCircle, Clock, CircleCheck, CircleAlert, ArrowLeft, ArrowRight, RefreshCw } from 'lucide-vue-next'
import { useDatasetStore } from '../stores/dataset.js'
import { TYPES, TYPE_TH, normalizeHeader } from '../lib/detectFileType.js'
import DataEditor from '../components/DataEditor.vue'

const router = useRouter()
const ds = useDatasetStore()
const editor = ref(null)
const activeType = ref('')
const level = ref('all')
const fileFilter = ref('all')
const q = ref('')
const saving = ref(false)
const saveError = ref('')
const name = ref(`ชุดข้อมูล ${new Date().toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })}`)

onMounted(() => {
  if (!ds.items.length) return router.replace('/upload')
  if (!ds.validated && ds.ready) ds.check()
})

const tabs = computed(() => TYPES.map((t) => ds.items.find((i) => i.type === t)).filter(Boolean))
watch(tabs, (t) => { if (!t.some((x) => x.type === activeType.value)) activeType.value = t[0]?.type || '' }, { immediate: true })
const activeItem = computed(() => tabs.value.find((t) => t.type === activeType.value))
const issuesOf = (t) => ds.issues.filter((i) => i.file === t)
const errorsOf = (t) => issuesOf(t).filter((i) => i.severity === 'block').length

const card = computed(() => {
  const missing = ds.missing.length ? `ยังไม่ได้อัปโหลด ${ds.missing.map((t) => TYPE_TH[t]).join(', ')}` : ''
  switch (ds.state) {
    case 'checking': return { cls: 'border-slate-200 bg-slate-50', icon: LoaderCircle, spin: true, title: 'กำลังตรวจสอบข้อมูล…', sub: '' }
    case 'pending': return { cls: 'border-amber-200 bg-amber-50', icon: Clock, title: 'มีข้อมูลที่แก้ไขแล้วรอตรวจสอบ', sub: '' }
    case 'passed': return { cls: 'border-green-200 bg-green-50', icon: CircleCheck, title: 'ข้อมูลผ่านการตรวจสอบแล้ว', sub: ds.warnCount ? `มีคำเตือน ${ds.warnCount} รายการ` : '' }
    case 'error': return { cls: 'border-red-200 bg-red-50', icon: CircleAlert, title: 'พบข้อผิดพลาดที่ต้องแก้ไข', sub: `ข้อผิดพลาด ${ds.errorCount} รายการ` }
    default: return { cls: 'border-slate-200 bg-slate-50', icon: ClipboardCheck, title: 'เริ่มตรวจสอบข้อมูลของคุณ', sub: missing }
  }
})

const periods = computed(() => {
  const reg = ds.items.find((i) => i.type === 'register')
  const sub = ds.items.find((i) => i.type === 'subject')
  if (!reg || !sub) return null
  const idx = (it, n) => it.headers.findIndex((h) => normalizeHeader(h) === n)
  const [rs, ss, th, pr] = [idx(reg, 'subject_id'), idx(sub, 'subject_id'), idx(sub, 'theory'), idx(sub, 'practice')]
  if ([rs, ss, th, pr].some((x) => x < 0)) return null
  const m = new Map(sub.rows.map((r) => [String(r[ss]).trim(), (Number(r[th]) || 0) + (Number(r[pr]) || 0)]))
  return reg.rows.reduce((s, r) => s + (m.get(String(r[rs]).trim()) || 0), 0)
})

const LEVEL = { block: 'ข้อผิดพลาด', warn: 'คำเตือน', info: 'ข้อมูลเพิ่มเติม' }
const filtered = computed(() => {
  const s = q.value.trim().toLowerCase()
  return ds.issues.filter((i) =>
    (level.value === 'all' || i.severity === level.value) &&
    (fileFilter.value === 'all' || i.file === fileFilter.value) &&
    (!s || `${i.message} ${i.code} ${i.column}`.toLowerCase().includes(s)))
})

async function goToIssue(i) {
  if (!ds.items.some((x) => x.type === i.file)) return
  activeType.value = i.file
  await nextTick()
  editor.value?.goTo(i.row, i.column)
}

async function saveAndGo() {
  if (!name.value.trim() || saving.value) return
  saving.value = true
  saveError.value = ''
  try {
    await ds.save(name.value.trim())
    router.push('/generate')
  } catch (e) {
    saveError.value = e.message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <main class="mx-auto max-w-5xl p-6 md:p-10">
    <h1 class="text-2xl font-bold text-primary-700">② ตรวจสอบและแก้ไขข้อมูล</h1>
    <p class="mt-1 text-slate-500">ตรวจสอบไฟล์ที่อัปโหลด แก้ไขจุดที่มีปัญหา แล้วบันทึกเป็นชุดข้อมูลเพื่อใช้จัดตาราง</p>

    <!-- สถานะ -->
    <section class="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5" :class="card.cls" aria-live="polite">
      <div class="flex items-center gap-3">
        <component :is="card.icon" :size="28" :class="{ 'animate-spin': card.spin }" aria-hidden="true" />
        <div>
          <p class="font-semibold">{{ card.title }}</p>
          <p v-if="card.sub" class="text-sm text-slate-600">{{ card.sub }}</p>
        </div>
      </div>
      <button class="product-button" :disabled="ds.busy || !ds.ready" @click="ds.check()">
        <RefreshCw :size="16" aria-hidden="true" />{{ ds.validated ? 'ตรวจสอบอีกครั้ง' : 'บันทึกและตรวจสอบ' }}
      </button>
    </section>

    <p v-if="ds.sysError" role="alert" class="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-err">{{ ds.sysError }}</p>

    <!-- ตัวเลขสรุป -->
    <section class="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
      <div class="product-card">
        <p class="text-sm text-slate-500">ไฟล์พร้อมใช้งาน</p>
        <p class="text-2xl font-bold tabular-nums">{{ ds.loaded }} / 7</p>
        <p class="text-xs text-slate-500">{{ ds.missing.length ? `ยังขาด ${ds.missing.length} ไฟล์` : 'ครบทุกไฟล์แล้ว' }}</p>
      </div>
      <div class="product-card">
        <p class="text-sm text-slate-500">รายการลงทะเบียน</p>
        <p class="text-2xl font-bold tabular-nums">{{ ds.items.find((i) => i.type === 'register')?.rows.length ?? 0 }}</p>
        <p class="text-xs text-slate-500">{{ periods === null ? '—' : `รวม ${periods} คาบต่อสัปดาห์` }}</p>
      </div>
      <div class="product-card" :class="ds.errorCount ? '!border-red-200 !bg-red-50' : ''">
        <p class="text-sm text-slate-500">ข้อผิดพลาด</p>
        <p class="text-2xl font-bold tabular-nums" :class="ds.errorCount ? 'text-err' : ''">{{ ds.errorCount }}</p>
      </div>
      <div class="product-card" :class="ds.warnCount ? '!border-amber-200 !bg-amber-50' : ''">
        <p class="text-sm text-slate-500">คำเตือน</p>
        <p class="text-2xl font-bold tabular-nums" :class="ds.warnCount ? 'text-warn' : ''">{{ ds.warnCount }}</p>
      </div>
    </section>

    <!-- ตั้งชื่อชุดข้อมูล -->
    <section v-if="ds.state === 'passed'" class="product-card mt-6">
      <h2 class="font-semibold">ตั้งชื่อชุดข้อมูลเพื่อไปต่อ</h2>
      <div class="mt-3 flex flex-wrap items-start gap-3">
        <div class="min-w-64 flex-1">
          <input v-model="name" maxlength="80" class="field !mt-0" aria-label="ชื่อชุดข้อมูล" @keydown.enter.prevent="saveAndGo" />
          <p v-if="!name.trim()" class="mt-1 text-sm text-warn">กรุณาตั้งชื่อชุดข้อมูล</p>
        </div>
        <button class="product-button" :disabled="!name.trim() || saving" @click="saveAndGo">
          {{ saving ? 'กำลังบันทึก…' : 'บันทึกและไปจัดตาราง' }}<ArrowRight :size="16" aria-hidden="true" />
        </button>
      </div>
      <p v-if="saveError" role="alert" class="mt-2 text-sm text-err">{{ saveError }}</p>
    </section>

    <!-- ผลตรวจสอบ -->
    <section class="product-card mt-6">
      <h2 class="font-semibold">ผลตรวจสอบล่าสุด <span class="tabular-nums text-slate-500">({{ ds.issues.length }})</span></h2>
      <p v-if="ds.state === 'pending'" class="mt-2 text-sm text-warn">แสดงผลจากการตรวจครั้งล่าสุด กรุณาตรวจใหม่หลังแก้ไข</p>
      <div v-if="ds.issues.length" class="mt-3 flex flex-wrap gap-3">
        <select v-model="level" class="field !mt-0 !w-auto" aria-label="ระดับ">
          <option value="all">ทั้งหมด</option>
          <option v-for="(t, k) in LEVEL" :key="k" :value="k">{{ t }}</option>
        </select>
        <select v-model="fileFilter" class="field !mt-0 !w-auto" aria-label="ไฟล์">
          <option value="all">ทุกไฟล์</option>
          <option v-for="t in TYPES" :key="t" :value="t">{{ TYPE_TH[t] }}</option>
        </select>
        <input v-model="q" type="search" placeholder="ค้นหาปัญหา" aria-label="ค้นหาปัญหา" class="field !mt-0 !w-56" />
      </div>
      <div v-if="filtered.length" class="mt-3 max-h-96 overflow-auto rounded-lg border border-slate-200">
        <table class="min-w-full text-sm">
          <thead class="sticky top-0 bg-slate-100 text-left">
            <tr><th class="px-3 py-2">ไฟล์ / แถว</th><th class="px-3 py-2">คอลัมน์</th><th class="px-3 py-2">ปัญหา</th><th class="px-3 py-2">จัดการ</th></tr>
          </thead>
          <tbody>
            <tr v-for="(i, n) in filtered" :key="n" class="border-t border-slate-100" :class="i.severity === 'block' ? 'bg-red-50/60' : ''">
              <td class="px-3 py-2 whitespace-nowrap">{{ TYPE_TH[i.file] || i.file }} · แถว {{ i.row }}</td>
              <td class="px-3 py-2">{{ i.column }}</td>
              <td class="px-3 py-2">{{ i.message }}</td>
              <td class="px-3 py-2 whitespace-nowrap">
                <button v-if="ds.items.some((x) => x.type === i.file)" class="text-primary-700 underline" @click="goToIssue(i)">ไปที่ช่อง</button>
                <RouterLink v-else to="/upload" class="text-primary-700 underline">อัปโหลดไฟล์</RouterLink>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="mt-3 text-sm text-slate-500">{{ ds.issues.length ? 'ไม่พบรายการที่ตรงตัวกรอง' : 'ยังไม่มีผลตรวจสอบ' }}</p>
    </section>

    <!-- ตัวแก้ข้อมูล -->
    <section v-if="activeItem" class="product-card mt-6">
      <div role="tablist" class="flex gap-1 overflow-x-auto pb-2">
        <button v-for="t in tabs" :key="t.id" role="tab" :aria-selected="t.type === activeType"
          class="flex min-h-11 shrink-0 items-center gap-2 rounded-lg px-3 text-sm transition-colors duration-150"
          :class="t.type === activeType ? 'bg-primary-50 font-semibold text-primary-700' : 'text-slate-600 hover:bg-slate-100'"
          @click="activeType = t.type">
          {{ TYPE_TH[t.type] }}
          <span v-if="errorsOf(t.type)" class="badge bg-red-50 text-err">{{ errorsOf(t.type) }}</span>
        </button>
      </div>
      <DataEditor :key="activeItem.id" ref="editor" :item="activeItem" :issues="issuesOf(activeType)" />
      <p v-if="ds.draftMsg" class="mt-2 text-xs text-slate-500" aria-live="polite">{{ ds.draftMsg }}</p>
    </section>

    <!-- รายงานล้างข้อมูล -->
    <details class="product-card mt-6">
      <summary class="cursor-pointer font-semibold">รายงานการล้างข้อมูล <span class="tabular-nums text-slate-500">({{ ds.cleansing.length }})</span></summary>
      <div v-if="ds.cleansing.length" class="mt-3 max-h-64 overflow-auto rounded-lg border border-slate-200">
        <table class="min-w-full text-sm">
          <thead class="sticky top-0 bg-slate-100 text-left">
            <tr><th class="px-3 py-2">ไฟล์ : แถว / คอลัมน์</th><th class="px-3 py-2">การทำ</th><th class="px-3 py-2">ที่มา</th></tr>
          </thead>
          <tbody>
            <tr v-for="(c, n) in ds.cleansing" :key="n" class="border-t border-slate-100">
              <td class="px-3 py-2">{{ TYPE_TH[c.file] || c.file }}:{{ c.row }} / {{ c.column }}</td>
              <td class="px-3 py-2">{{ c.action }}</td>
              <td class="px-3 py-2">{{ c.source === 'user' ? 'ผู้ใช้' : 'ระบบ' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="mt-3 text-sm text-slate-500">ยังไม่มีรายการล้างข้อมูล</p>
    </details>

    <div class="mt-8">
      <RouterLink to="/upload" class="inline-flex min-h-11 items-center gap-1 text-primary-700 hover:underline">
        <ArrowLeft :size="16" aria-hidden="true" />กลับไปอัปโหลด
      </RouterLink>
    </div>
  </main>
</template>
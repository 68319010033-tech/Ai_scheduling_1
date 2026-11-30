<script setup>
import { ref } from 'vue'
import { useRouter } from 'vue-router'
import { UploadCloud, FileSpreadsheet, Check, TriangleAlert, Circle, Trash2, ArrowLeft, ArrowRight } from 'lucide-vue-next'
import { useDatasetStore } from '../stores/dataset.js'
import { TYPES, TYPE_TH, columnDiff } from '../lib/detectFileType.js'

const router = useRouter()
const ds = useDatasetStore()
const dragging = ref(false)
const busy = ref(false)

const STATUS = {
  exact: { text: 'ตรงเป๊ะ', cls: 'bg-green-50 text-ok' },
  uncertain: { text: 'ไม่แน่ใจ โปรดยืนยันประเภท', cls: 'bg-amber-50 text-warn' },
  unknown: { text: 'ไม่รู้จัก โปรดเลือกประเภท', cls: 'bg-red-50 text-err' },
}

async function onFiles(list) {
  busy.value = true
  ds.clearErrors()
  try { await ds.addFiles([...list]) } finally { busy.value = false }
}
const onDrop = (e) => { dragging.value = false; onFiles(e.dataTransfer.files) }
const onPick = (e) => { onFiles(e.target.files); e.target.value = '' }
</script>

<template>
  <main class="page">
    <h1 class="page-title">อัปโหลดไฟล์ข้อมูล</h1>
    <p class="page-lead">โยนไฟล์ทั้งหมดพร้อมกันได้ ระบบอ่านจากเนื้อหาไฟล์ ไม่ต้องตั้งชื่อไฟล์ให้ตรง</p>

    <label
      class="mt-6 flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-6 py-14 text-center transition-colors duration-150 focus-within:outline-2 focus-within:outline-offset-4 focus-within:outline-primary-700"
      :class="dragging ? 'border-primary-500 bg-primary-50' : 'border-primary-700/30 bg-white hover:border-primary-600 hover:bg-primary-50'"
      @dragover.prevent="dragging = true" @dragleave="dragging = false" @drop.prevent="onDrop">
      <span class="grid size-14 place-items-center rounded-2xl bg-primary-700 text-white"><UploadCloud :size="28" :stroke-width="1.75" aria-hidden="true" /></span>
      <span class="mt-2 text-lg font-semibold text-primary-900">{{ busy ? 'กำลังอ่านไฟล์…' : 'ลากไฟล์มาวาง หรือกดเพื่อเลือกไฟล์' }}</span>
      <span class="text-sm text-slate-500">รองรับ .csv และ .xlsx (ไฟล์ละไม่เกิน 20 MB)</span>
      <input type="file" multiple accept=".csv,.xlsx,.xls" class="sr-only" @change="onPick" />
    </label>

    <div v-if="ds.errors.length" role="alert" class="alert tone-err mt-4 flex-col">
      <p v-for="(e, i) in ds.errors" :key="i">{{ e }}</p>
    </div>

    <section class="product-card mt-6" aria-live="polite">
      <h2 class="section-title">ไฟล์ที่ต้องมี <span class="tabular-nums text-slate-500">({{ ds.loaded }} / 7)</span></h2>
      <ul class="mt-3 grid gap-2 sm:grid-cols-2 md:grid-cols-4">
        <li v-for="t in TYPES" :key="t" class="flex items-center gap-2 rounded-xl border px-3 py-3 text-sm"
          :class="ds.counts[t] === 1 ? 'tone-ok' : ds.counts[t] > 1 ? 'tone-warn' : 'border-dashed border-slate-300 text-slate-600'">
          <Check v-if="ds.counts[t] === 1" :size="16" :stroke-width="2.5" aria-label="ครบแล้ว" />
          <TriangleAlert v-else-if="ds.counts[t] > 1" :size="16" aria-label="มีซ้ำ" />
          <Circle v-else :size="16" aria-label="ยังไม่มี" />
          <span>{{ TYPE_TH[t] }} <span class="text-xs opacity-70">({{ t }})</span></span>
        </li>
      </ul>
      <p v-if="ds.duplicates.length" class="mt-3 text-sm text-warn">
        มีหลายไฟล์ถูกจัดเป็นประเภทเดียวกัน: {{ ds.duplicates.map((t) => TYPE_TH[t]).join(', ') }} กรุณาเลือกให้เหลือประเภทละ 1 ไฟล์
      </p>
    </section>

    <section v-if="ds.items.length" class="mt-6 space-y-3">
      <article v-for="it in ds.items" :key="it.id" class="product-card">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="flex min-w-0 gap-3">
            <FileSpreadsheet :size="24" :stroke-width="1.75" class="mt-0.5 shrink-0 text-primary-600" aria-hidden="true" />
            <div class="min-w-0">
              <p class="truncate font-semibold">{{ it.sourceName }}<span v-if="it.sheet" class="font-normal text-slate-500"> · ชีต {{ it.sheet }}</span></p>
              <p class="text-sm text-slate-500">{{ it.rows.length }} แถว · {{ it.headers.length }} คอลัมน์</p>
              <span class="badge mt-1.5" :class="STATUS[it.guess.status].cls">{{ STATUS[it.guess.status].text }}</span>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <select :value="it.type" class="field !mt-0 !w-auto" :aria-label="`ประเภทของ ${it.sourceName}`"
              @change="ds.setType(it.id, $event.target.value)">
              <option value="">— เลือกประเภท —</option>
              <option v-for="t in TYPES" :key="t" :value="t">{{ TYPE_TH[t] }} ({{ t }})</option>
            </select>
            <button type="button" class="btn-secondary !px-3" :aria-label="`ลบ ${it.sourceName}`" @click="ds.remove(it.id)">
              <Trash2 :size="16" aria-hidden="true" />
            </button>
          </div>
        </div>
        <template v-if="it.type">
          <p v-if="columnDiff(it.type, it.headers).missing.length" class="mt-3 text-sm text-err">
            ขาดคอลัมน์: {{ columnDiff(it.type, it.headers).missing.join(', ') }}
          </p>
          <p v-if="columnDiff(it.type, it.headers).extra.length" class="mt-1 text-sm text-warn">
            คอลัมน์เกิน: {{ columnDiff(it.type, it.headers).extra.join(', ') }}
          </p>
        </template>
      </article>
    </section>

    <div class="mt-8 flex items-center justify-between">
      <RouterLink to="/" class="link inline-flex min-h-11 items-center gap-1">
        <ArrowLeft :size="16" aria-hidden="true" />กลับ
      </RouterLink>
      <button class="product-button" :disabled="!ds.ready || busy" @click="router.push('/validate')">
        ถัดไป: ตรวจสอบข้อมูล<ArrowRight :size="16" aria-hidden="true" />
      </button>
    </div>
  </main>
</template>
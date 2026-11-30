<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import {
    UploadCloud,
    FileSpreadsheet,
    CheckCircle2,
    AlertTriangle,
    CircleDashed,
    Trash2,
    ArrowLeft,
    ArrowRight,
    ShieldCheck,
    X,
} from 'lucide-vue-next'

import { useDatasetStore } from '../stores/dataset.js'
import { TYPES, TYPE_TH, columnDiff } from '../lib/detectFileType.js'

const router = useRouter()
const ds = useDatasetStore()

const dragging = ref(false)
const busy = ref(false)

const STATUS = {
    exact: {
        text: 'ตรวจพบประเภทแล้ว',
        cls: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
    },
    uncertain: {
        text: 'โปรดยืนยันประเภทไฟล์',
        cls: 'bg-amber-50 text-amber-700 ring-amber-600/20',
    },
    unknown: {
        text: 'ไม่รู้จักประเภทไฟล์',
        cls: 'bg-rose-50 text-rose-700 ring-rose-600/20',
    },
}

function getDiff(item) {
    return columnDiff(item.type, item.headers)
}

const incompleteItems = computed(() =>
    ds.items.filter((item) => !item.type || getDiff(item).missing.length > 0)
)

const canContinue = computed(() =>
    ds.ready &&
    incompleteItems.value.length === 0 &&
    ds.errors.length === 0 &&
    !busy.value
)

async function onFiles(fileList) {
    if (busy.value || !fileList?.length) return

    const files = Array.from(fileList)
    busy.value = true
    ds.clearErrors()

    try {
        await ds.addFiles(files)
    } catch (error) {
        ds.errors.push(error?.message || 'เกิดข้อผิดพลาดระหว่างนำเข้าไฟล์')
    } finally {
        busy.value = false
    }
}

function onDrop(event) {
    dragging.value = false
    if (busy.value) return
    onFiles(event.dataTransfer?.files)
}

function onPick(event) {
    const files = event.target.files
    onFiles(files)
    event.target.value = ''
}

function goNext() {
    if (!canContinue.value) return
    router.push('/validate')
}
</script>

<template>
    <main class="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-9">
        <!-- Page heading -->
        <header class="mb-7">
            <div class="mb-3 flex items-center gap-2 text-sm font-medium text-emerald-700">
                <span class="grid size-7 place-items-center rounded-lg bg-emerald-50">
                    <FileSpreadsheet :size="16" aria-hidden="true" />
                </span>
                จัดเตรียมข้อมูล
            </div>

            <h1 class="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                อัปโหลดไฟล์ข้อมูล
            </h1>

            <p class="mt-2 max-w-2xl text-sm leading-6 text-slate-500 sm:text-base">
                เพิ่มไฟล์ข้อมูลสำหรับจัดตารางสอน ระบบจะช่วยตรวจจับประเภทไฟล์จากหัวคอลัมน์
                และให้คุณตรวจสอบก่อนดำเนินการขั้นต่อไป
            </p>
        </header>

        <!-- Upload area -->
        <section aria-label="พื้นที่อัปโหลดไฟล์">
            <label
                class="group relative flex min-h-64 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed px-5 py-10 text-center transition-all duration-200 sm:min-h-72"
                :class="[
                    dragging
                        ? 'border-emerald-500 bg-emerald-50 ring-4 ring-emerald-500/10'
                        : 'border-slate-300 bg-white hover:border-emerald-400 hover:bg-emerald-50/40',
                    busy ? 'pointer-events-none opacity-70' : '',
                ]" :aria-disabled="busy" @dragenter.prevent="dragging = true" @dragover.prevent="dragging = true"
                @dragleave.prevent="dragging = false" @drop.prevent.stop="onDrop">
                <input type="file" multiple accept=".csv,.xlsx,.xls" class="sr-only" :disabled="busy"
                    @change="onPick" />

                <span class="grid size-16 place-items-center rounded-2xl transition-colors"
                    :class="dragging ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-700 group-hover:bg-emerald-100'">
                    <UploadCloud :size="30" :stroke-width="1.8" aria-hidden="true" />
                </span>

                <span class="mt-5 text-lg font-semibold text-slate-900">
                    {{ busy ? 'กำลังอ่านข้อมูลจากไฟล์…' : 'ลากไฟล์มาวางที่นี่' }}
                </span>

                <span class="mt-1 text-sm text-slate-500">
                    หรือ <span class="font-semibold text-emerald-700">เลือกไฟล์จากอุปกรณ์</span>
                </span>

                <span class="mt-4 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600">
                    รองรับ CSV, XLSX, XLS · สูงสุด 20 MB ต่อไฟล์
                </span>
            </label>

            <div class="mt-3 flex flex-wrap items-start gap-2 text-xs leading-5 text-slate-500">
                <ShieldCheck :size="15" class="mt-0.5 shrink-0 text-emerald-600" aria-hidden="true" />
                <p>
                    ระบบอ่านข้อมูลจากเนื้อหาไฟล์ ไม่จำเป็นต้องตั้งชื่อไฟล์ตามประเภทข้อมูล
                    และไฟล์ Excel ที่มีหลายชีตจะแยกตรวจสอบเป็นรายการ
                </p>
            </div>
        </section>

        <!-- Parsing errors -->
        <section v-if="ds.errors.length" class="mt-5 rounded-xl border border-rose-200 bg-rose-50 p-4" role="alert"
            aria-live="assertive">
            <div class="flex items-start justify-between gap-3">
                <div class="flex items-center gap-2 font-semibold text-rose-800">
                    <AlertTriangle :size="18" aria-hidden="true" />
                    พบปัญหาในการอ่านไฟล์
                </div>

                <button type="button" class="rounded-lg p-1 text-rose-700 transition hover:bg-rose-100"
                    aria-label="ปิดข้อความแจ้งเตือน" @click="ds.clearErrors()">
                    <X :size="18" aria-hidden="true" />
                </button>
            </div>

            <ul class="mt-3 space-y-1.5 text-sm text-rose-700">
                <li v-for="(error, index) in ds.errors" :key="index">
                    {{ error }}
                </li>
            </ul>
        </section>

        <!-- Required file summary -->
        <section class="mt-7 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
            <div class="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <h2 class="font-bold text-slate-900">
                        ไฟล์ข้อมูลที่จำเป็น
                    </h2>
                    <p class="mt-1 text-sm text-slate-500">
                        ต้องมีข้อมูลครบทั้ง 7 ประเภท และแต่ละประเภทต้องมีเพียง 1 ไฟล์
                    </p>
                </div>

                <div class="rounded-xl bg-slate-100 px-3 py-2 text-sm font-semibold tabular-nums text-slate-700">
                    {{ ds.loaded }} / {{ TYPES.length }} ประเภท
                </div>
            </div>

            <div class="mt-5 h-2 overflow-hidden rounded-full bg-slate-100">
                <div class="h-full rounded-full bg-emerald-500 transition-all duration-300"
                    :style="{ width: `${(ds.loaded / TYPES.length) * 100}%` }" />
            </div>

            <ul class="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                <li v-for="type in TYPES" :key="type"
                    class="flex min-w-0 items-center gap-3 rounded-xl border px-3 py-3" :class="ds.counts[type] === 1
                        ? 'border-emerald-200 bg-emerald-50/60'
                        : ds.counts[type] > 1
                            ? 'border-amber-200 bg-amber-50'
                            : 'border-slate-200 bg-slate-50'">
                    <CheckCircle2 v-if="ds.counts[type] === 1" :size="19" class="shrink-0 text-emerald-600"
                        aria-label="มีไฟล์แล้ว" />
                    <AlertTriangle v-else-if="ds.counts[type] > 1" :size="19" class="shrink-0 text-amber-600"
                        aria-label="มีไฟล์ซ้ำ" />
                    <CircleDashed v-else :size="19" class="shrink-0 text-slate-400" aria-label="ยังไม่มีไฟล์" />

                    <span class="min-w-0 flex-1">
                        <span class="block truncate text-sm font-semibold text-slate-800">
                            {{ TYPE_TH[type] }}
                        </span>
                        <span class="block text-xs text-slate-500">
                            {{ type }}
                        </span>
                    </span>

                    <span class="shrink-0 text-xs font-semibold tabular-nums" :class="ds.counts[type] === 1
                        ? 'text-emerald-700'
                        : ds.counts[type] > 1
                            ? 'text-amber-700'
                            : 'text-slate-400'">
                        {{ ds.counts[type] }} ไฟล์
                    </span>
                </li>
            </ul>

            <div v-if="ds.duplicates.length"
                class="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
                role="status">
                <p class="font-semibold">พบประเภทไฟล์ที่ซ้ำกัน</p>
                <p class="mt-1">
                    {{ds.duplicates.map((type) => TYPE_TH[type]).join(', ')}}
                    — กรุณาลบไฟล์ที่ซ้ำให้เหลือประเภทละ 1 ไฟล์
                </p>
            </div>
        </section>

        <!-- Uploaded files -->
        <section v-if="ds.items.length" class="mt-7">
            <div class="mb-3 flex flex-wrap items-end justify-between gap-2">
                <div>
                    <h2 class="font-bold text-slate-900">รายการไฟล์ที่นำเข้า</h2>
                    <p class="mt-1 text-sm text-slate-500">
                        ตรวจสอบประเภทและหัวคอลัมน์ของแต่ละไฟล์ก่อนดำเนินการต่อ
                    </p>
                </div>

                <span class="text-sm font-medium text-slate-500">
                    {{ ds.items.length }} รายการ
                </span>
            </div>

            <div class="space-y-3">
                <article v-for="item in ds.items" :key="item.id"
                    class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-shadow hover:shadow-md sm:p-5">
                    <div class="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                        <div class="flex min-w-0 gap-3">
                            <span
                                class="grid size-11 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
                                <FileSpreadsheet :size="22" aria-hidden="true" />
                            </span>

                            <div class="min-w-0 flex-1">
                                <p class="break-words font-semibold text-slate-900">
                                    {{ item.sourceName }}
                                </p>

                                <p v-if="item.sheet" class="mt-0.5 text-xs text-slate-500">
                                    ชีต: {{ item.sheet }}
                                </p>

                                <p class="mt-1 text-sm text-slate-500">
                                    {{ item.rows.length.toLocaleString() }} แถว
                                    <span class="mx-1 text-slate-300">·</span>
                                    {{ item.headers.length }} คอลัมน์
                                </p>

                                <span
                                    class="mt-2 inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset"
                                    :class="STATUS[item.guess?.status]?.cls || STATUS.unknown.cls">
                                    {{ STATUS[item.guess?.status]?.text || STATUS.unknown.text }}
                                </span>
                            </div>
                        </div>

                        <div class="flex w-full items-center gap-2 lg:w-auto">
                            <label class="sr-only" :for="`type-${item.id}`">
                                เลือกประเภทของ {{ item.sourceName }}
                            </label>

                            <select :id="`type-${item.id}`" :value="item.type"
                                class="min-h-11 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-800 outline-none transition focus:border-emerald-500 focus:ring-4 focus:ring-emerald-500/10 lg:w-64 lg:flex-none"
                                @change="ds.setType(item.id, $event.target.value)">
                                <option value="">— เลือกประเภทข้อมูล —</option>
                                <option v-for="type in TYPES" :key="type" :value="type">
                                    {{ TYPE_TH[type] }} ({{ type }})
                                </option>
                            </select>

                            <button type="button"
                                class="grid size-11 shrink-0 place-items-center rounded-xl border border-slate-200 text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 focus:outline-none focus:ring-4 focus:ring-rose-500/10"
                                :aria-label="`ลบไฟล์ ${item.sourceName}`" title="ลบไฟล์นี้" @click="ds.remove(item.id)">
                                <Trash2 :size="18" aria-hidden="true" />
                            </button>
                        </div>
                    </div>

                    <!-- Column validation -->
                    <div v-if="item.type" class="mt-4 border-t border-slate-100 pt-3">
                        <div v-if="getDiff(item).missing.length" class="flex items-start gap-2 text-sm text-rose-700">
                            <AlertTriangle :size="16" class="mt-0.5 shrink-0" aria-hidden="true" />
                            <p>
                                <span class="font-semibold">คอลัมน์ที่ยังขาด:</span>
                                {{ getDiff(item).missing.join(', ') }}
                            </p>
                        </div>

                        <div v-if="getDiff(item).extra.length"
                            class="mt-2 flex items-start gap-2 text-sm text-amber-700">
                            <AlertTriangle :size="16" class="mt-0.5 shrink-0" aria-hidden="true" />
                            <p>
                                <span class="font-semibold">คอลัมน์เพิ่มเติม:</span>
                                {{ getDiff(item).extra.join(', ') }}
                            </p>
                        </div>

                        <div v-if="!getDiff(item).missing.length && !getDiff(item).extra.length"
                            class="flex items-center gap-2 text-sm font-medium text-emerald-700">
                            <CheckCircle2 :size="16" aria-hidden="true" />
                            หัวคอลัมน์ตรงกับประเภทข้อมูลนี้
                        </div>
                    </div>

                    <p v-else class="mt-3 border-t border-slate-100 pt-3 text-sm text-amber-700">
                        กรุณาเลือกประเภทข้อมูลให้ไฟล์นี้ก่อนดำเนินการต่อ
                    </p>
                </article>
            </div>
        </section>

        <!-- Empty state -->
        <section v-else class="mt-7 rounded-2xl border border-slate-200 bg-slate-50 px-5 py-8 text-center">
            <FileSpreadsheet :size="30" class="mx-auto text-slate-400" aria-hidden="true" />
            <p class="mt-3 font-semibold text-slate-700">ยังไม่มีไฟล์ข้อมูล</p>
            <p class="mt-1 text-sm text-slate-500">
                เริ่มต้นด้วยการลากไฟล์มาวาง หรือเลือกไฟล์จากอุปกรณ์ของคุณ
            </p>
        </section>

        <!-- Draft status -->
        <p v-if="ds.draftMsg" class="mt-4 text-right text-xs text-slate-400" aria-live="polite">
            {{ ds.draftMsg }}
        </p>

        <!-- Footer actions -->
        <footer
            class="mt-8 flex flex-col-reverse gap-3 border-t border-slate-200 pt-5 sm:flex-row sm:items-center sm:justify-between">
            <RouterLink to="/"
                class="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900">
                <ArrowLeft :size="17" aria-hidden="true" />
                กลับ
            </RouterLink>

            <div class="flex flex-col items-stretch gap-2 sm:items-end">
                <button type="button"
                    class="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-800 focus:outline-none focus:ring-4 focus:ring-emerald-600/20 disabled:cursor-not-allowed disabled:bg-slate-300 disabled:text-slate-500 disabled:shadow-none"
                    :disabled="!canContinue" @click="goNext">
                    ถัดไป: ตรวจสอบข้อมูล
                    <ArrowRight :size="17" aria-hidden="true" />
                </button>

                <p v-if="!canContinue" class="text-right text-xs text-slate-500">
                    <template v-if="busy">กำลังอ่านไฟล์ กรุณารอสักครู่</template>
                    <template v-else-if="ds.errors.length">กรุณาตรวจสอบข้อผิดพลาดในการอ่านไฟล์ก่อน</template>
                    <template v-else-if="ds.duplicates.length">กรุณาจัดการไฟล์ที่ซ้ำก่อน</template>
                    <template v-else-if="ds.missing.length">ยังขาดข้อมูล {{ ds.missing.length }} ประเภท</template>
                    <template v-else>กรุณาตรวจสอบประเภทและหัวคอลัมน์ที่ยังไม่ครบ</template>
                </p>
            </div>
        </footer>
    </main>
</template>

<script setup>
import SavedDatasetPicker from '../components/SavedDatasetPicker.vue'
import { ref, computed, watch, onMounted, nextTick } from 'vue'
import { useRouter } from 'vue-router'
import {
    ClipboardCheck,
    LoaderCircle,
    Clock,
    CircleCheck,
    CircleAlert,
    ArrowLeft,
    ArrowRight,
    ArrowDown,
    RefreshCw,
    Search,
    FileSpreadsheet,
    AlertTriangle,
    Info,
    ShieldCheck,
    ChevronDown,
    Check,
    PencilLine,
    Database
} from 'lucide-vue-next'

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

const name = ref(
    `ชุดข้อมูล ${new Date().toLocaleString('th-TH', {
        dateStyle: 'short',
        timeStyle: 'short'
    })}`
)

onMounted(() => {
    if (!ds.items.length) return router.replace('/upload')
    if (!ds.validated && ds.ready) ds.check()
})

const tabs = computed(() =>
    TYPES.map((t) => ds.items.find((i) => i.type === t)).filter(Boolean)
)

watch(
    tabs,
    (t) => {
        if (!t.some((x) => x.type === activeType.value)) {
            activeType.value = t[0]?.type || ''
        }
    },
    { immediate: true }
)

const activeItem = computed(() =>
    tabs.value.find((t) => t.type === activeType.value)
)

const issuesOf = (t) => ds.issues.filter((i) => i.file === t)
const errorsOf = (t) =>
    issuesOf(t).filter((i) => i.severity === 'block').length

const card = computed(() => {
    const missing = ds.missing.length
        ? `ยังไม่ได้อัปโหลด ${ds.missing.map((t) => TYPE_TH[t]).join(', ')}`
        : ''

    switch (ds.state) {
        case 'checking':
            return {
                cls: 'border-blue-200 bg-blue-50 text-blue-900',
                icon: LoaderCircle,
                spin: true,
                title: 'กำลังตรวจสอบข้อมูล',
                sub: 'ระบบกำลังตรวจสอบความถูกต้องของไฟล์ กรุณารอสักครู่'
            }

        case 'pending':
            return {
                cls: 'border-amber-200 bg-amber-50 text-amber-900',
                icon: Clock,
                title: 'มีข้อมูลที่แก้ไขแล้วรอตรวจสอบ',
                sub: 'กรุณาตรวจสอบข้อมูลอีกครั้งหลังจากแก้ไขเรียบร้อย'
            }

        case 'passed':
            return {
                cls: 'border-emerald-200 bg-emerald-50 text-emerald-900',
                icon: CircleCheck,
                title: 'ข้อมูลผ่านการตรวจสอบแล้ว',
                sub: ds.warnCount
                    ? `พบคำเตือน ${ds.warnCount} รายการ แต่ไม่มีข้อผิดพลาดที่ขัดขวางการจัดตาราง`
                    : 'ข้อมูลพร้อมสำหรับขั้นตอนการจัดตารางสอน'
            }

        case 'error':
            return {
                cls: 'border-red-200 bg-red-50 text-red-900',
                icon: CircleAlert,
                title: 'พบข้อผิดพลาดที่ต้องแก้ไข',
                sub: `มีข้อผิดพลาด ${ds.errorCount} รายการ กรุณาตรวจสอบก่อนดำเนินการ`
            }

        default:
            return {
                cls: 'border-slate-200 bg-slate-50 text-slate-800',
                icon: ClipboardCheck,
                title: 'พร้อมเริ่มตรวจสอบข้อมูล',
                sub: missing || 'กดปุ่มตรวจสอบเพื่อเริ่มตรวจสอบข้อมูลของคุณ'
            }
    }
})

const periods = computed(() => {
    const reg = ds.items.find((i) => i.type === 'register')
    const sub = ds.items.find((i) => i.type === 'subject')

    if (!reg || !sub) return null

    const idx = (it, n) =>
        it.headers.findIndex((h) => normalizeHeader(h) === n)

    const [rs, ss, th, pr] = [
        idx(reg, 'subject_id'),
        idx(sub, 'subject_id'),
        idx(sub, 'theory'),
        idx(sub, 'practice')
    ]

    if ([rs, ss, th, pr].some((x) => x < 0)) return null

    const m = new Map(
        sub.rows.map((r) => [
            String(r[ss]).trim(),
            (Number(r[th]) || 0) + (Number(r[pr]) || 0)
        ])
    )

    return reg.rows.reduce(
        (s, r) => s + (m.get(String(r[rs]).trim()) || 0),
        0
    )
})

const LEVEL = {
    block: 'ข้อผิดพลาด',
    warn: 'คำเตือน',
    info: 'ข้อมูลเพิ่มเติม'
}

const filtered = computed(() => {
    const s = q.value.trim().toLowerCase()

    return ds.issues.filter((i) =>
        (level.value === 'all' || i.severity === level.value) &&
        (fileFilter.value === 'all' || i.file === fileFilter.value) &&
        (!s ||
            `${i.message} ${i.code} ${i.column}`
                .toLowerCase()
                .includes(s))
    )
})

const issueSummary = computed(() => ({
    block: ds.issues.filter((i) => i.severity === 'block').length,
    warn: ds.issues.filter((i) => i.severity === 'warn').length,
    info: ds.issues.filter((i) => i.severity === 'info').length
}))

const progress = computed(() =>
    Math.round((ds.loaded / 7) * 100)
)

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
        saveError.value = e?.message || 'ไม่สามารถบันทึกชุดข้อมูลได้ กรุณาลองอีกครั้ง'
    } finally {
        saving.value = false
    }
}

function resetFilters() {
    level.value = 'all'
    fileFilter.value = 'all'
    q.value = ''
}
</script>


<template>
    <main class="min-h-screen bg-[#F1F5F3] -m-4 p-4 sm:-m-6 sm:p-6 lg:p-8">
        <div class="mx-auto max-w-7xl space-y-6">

            <!-- Header -->
            <header class="space-y-1">
                <div class="flex items-center gap-2 text-sm font-medium text-emerald-700">
                    <ClipboardCheck :size="18" />
                    ขั้นตอนที่ 2 · ตรวจสอบข้อมูล
                </div>
                <h1 class="text-2xl font-bold tracking-tight text-slate-800 sm:text-3xl">
                    ตรวจสอบและแก้ไขข้อมูล
                </h1>
                <p class="text-sm text-slate-500 sm:text-base">
                    ตรวจสอบความถูกต้องของไฟล์ แก้ไขข้อมูลที่มีปัญหา ก่อนนำไปสร้างตารางสอน
                </p>
            </header>

            <!-- Overall status -->
            <section class="overflow-hidden rounded-2xl border bg-white shadow-sm" aria-live="polite">
                <div class="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
                    <div class="flex items-start gap-3">
                        <div class="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl" :class="{
                            'bg-emerald-50 text-emerald-600': ds.state === 'passed',
                            'bg-red-50 text-red-600': ds.state === 'error',
                            'bg-amber-50 text-amber-600': ds.state === 'pending',
                            'bg-blue-50 text-blue-600': ds.state === 'checking',
                            'bg-slate-100 text-slate-500': !['passed', 'error', 'pending', 'checking'].includes(ds.state)
                        }">
                            <component :is="card.icon" :size="25" :class="{ 'animate-spin': card.spin }" />
                        </div>

                        <div class="min-w-0">
                            <h2 class="font-bold text-slate-800">
                                {{ card.title }}
                            </h2>
                            <p class="mt-1 text-sm text-slate-500">
                                {{ card.sub || 'ตรวจสอบข้อมูลทั้งหมดก่อนดำเนินการขั้นตอนถัดไป' }}
                            </p>
                        </div>
                    </div>

                    <button
                        class="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                        :disabled="ds.busy || !ds.ready" @click="ds.check()">
                        <RefreshCw :size="17" :class="{ 'animate-spin': ds.busy }" />
                        {{ ds.validated ? 'ตรวจสอบอีกครั้ง' : 'เริ่มตรวจสอบข้อมูล' }}
                    </button>
                </div>

                <!-- Progress -->
                <div class="border-t border-slate-100 bg-slate-50/80 px-5 py-4 sm:px-6">
                    <div class="mb-2 flex items-center justify-between gap-3 text-sm">
                        <span class="font-medium text-slate-600">ความพร้อมของข้อมูล</span>
                        <span class="font-bold tabular-nums text-emerald-700">
                            {{ ds.loaded }} / 7 ประเภท
                        </span>
                    </div>

                    <div class="h-2.5 overflow-hidden rounded-full bg-slate-200">
                        <div class="h-full rounded-full bg-emerald-500 transition-all duration-500"
                            :style="{ width: `${Math.min(100, (ds.loaded / 7) * 100)}%` }" />
                    </div>

                    <p class="mt-2 text-xs text-slate-500">
                        {{ds.missing.length
                            ? `ยังขาดข้อมูล ${ds.missing.map(t => TYPE_TH[t]).join(', ')}`
                            : 'อัปโหลดข้อมูลครบทุกประเภทแล้ว'
                        }}
                    </p>
                </div>
                <!-- Next step indicator -->
                <div v-if="ds.state === 'passed'" class="flex flex-col items-center py-3">
                    <div class="h-7 w-px bg-emerald-300"></div>

                    <ArrowDown :size="26" class="text-emerald-600 animate-bounce" />

                    <span class="mt-1 text-xs font-semibold text-emerald-700">
                        ขั้นตอนถัดไป
                    </span>
                </div>
            </section>

            <!-- System error -->
            <div v-if="ds.sysError" role="alert"
                class="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
                <CircleAlert :size="20" class="mt-0.5 shrink-0" />
                <div>{{ ds.sysError }}</div>
            </div>

            <!-- Summary cards -->
            <section class="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div class="text-sm text-slate-500">ประเภทข้อมูล</div>
                    <div class="mt-2 text-2xl font-bold tabular-nums text-slate-800">
                        {{ ds.loaded }}<span class="text-base font-medium text-slate-400"> / 7</span>
                    </div>
                    <div class="mt-1 text-xs text-slate-400">ไฟล์ที่นำเข้าแล้ว</div>
                </div>

                <div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                    <div class="text-sm text-slate-500">รายการลงทะเบียน</div>
                    <div class="mt-2 text-2xl font-bold tabular-nums text-slate-800">
                        {{ds.items.find(i => i.type === 'register')?.rows.length ?? 0}}
                    </div>
                    <div class="mt-1 text-xs text-slate-400">
                        {{ periods === null ? 'ยังคำนวณคาบเรียนไม่ได้' : `รวม ${periods} คาบต่อสัปดาห์` }}
                    </div>
                </div>

                <div class="rounded-2xl border p-4 shadow-sm" :class="ds.errorCount
                    ? 'border-red-200 bg-red-50'
                    : 'border-slate-200 bg-white'">
                    <div class="flex items-center gap-2 text-sm text-slate-500">
                        <CircleAlert :size="16" class="text-red-500" />
                        ข้อผิดพลาด
                    </div>
                    <div class="mt-2 text-2xl font-bold tabular-nums"
                        :class="ds.errorCount ? 'text-red-600' : 'text-slate-800'">
                        {{ ds.errorCount }}
                    </div>
                    <div class="mt-1 text-xs text-slate-400">รายการที่ต้องแก้ไข</div>
                </div>

                <div class="rounded-2xl border p-4 shadow-sm" :class="ds.warnCount
                    ? 'border-amber-200 bg-amber-50'
                    : 'border-slate-200 bg-white'">
                    <div class="flex items-center gap-2 text-sm text-slate-500">
                        <Clock :size="16" class="text-amber-500" />
                        คำเตือน
                    </div>
                    <div class="mt-2 text-2xl font-bold tabular-nums"
                        :class="ds.warnCount ? 'text-amber-600' : 'text-slate-800'">
                        {{ ds.warnCount }}
                    </div>
                    <div class="mt-1 text-xs text-slate-400">รายการที่ควรตรวจสอบ</div>
                </div>
            </section>

            <!-- File categories -->
            <section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
                <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
                    <div>
                        <h2 class="text-lg font-bold text-slate-800">ประเภทข้อมูล</h2>
                        <p class="mt-1 text-sm text-slate-500">
                            เลือกประเภทข้อมูลเพื่อดูและแก้ไขรายละเอียด
                        </p>
                    </div>
                    <span class="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-500">
                        {{ tabs.length }} ไฟล์ที่นำเข้า
                    </span>
                </div>

                <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    <button v-for="t in TYPES" :key="t" type="button"
                        class="group rounded-xl border p-4 text-left transition hover:-translate-y-0.5 hover:shadow-sm"
                        :class="[
                            activeType === t
                                ? 'border-emerald-400 bg-emerald-50/70 ring-2 ring-emerald-100'
                                : 'border-slate-200 bg-white hover:border-emerald-200',
                            !ds.items.some(x => x.type === t) ? 'opacity-70' : ''
                        ]" @click="ds.items.some(x => x.type === t) && (activeType = t)">
                        <div class="flex items-start justify-between gap-3">
                            <div class="min-w-0">
                                <div class="font-semibold text-slate-800">
                                    {{ TYPE_TH[t] }}
                                </div>
                                <div class="mt-1 text-xs text-slate-500">
                                    <template v-if="ds.items.find(x => x.type === t)">
                                        {{ds.items.find(x => x.type === t).rows.length}} รายการข้อมูล
                                    </template>
                                    <template v-else>
                                        ยังไม่ได้อัปโหลด
                                    </template>
                                </div>
                            </div>

                            <span v-if="!ds.items.some(x => x.type === t)"
                                class="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-500">
                                ไม่มีไฟล์
                            </span>

                            <span v-else-if="errorsOf(t)"
                                class="rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-700">
                                {{ errorsOf(t) }} ปัญหา
                            </span>

                            <span v-else-if="issuesOf(t).some(i => i.severity === 'warn')"
                                class="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-700">
                                คำเตือน
                            </span>

                            <span v-else-if="ds.validated && !ds.dirty"
                                class="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-semibold text-emerald-700">
                                ผ่าน
                            </span>

                            <span v-else class="rounded-full bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700">
                                รอตรวจสอบ
                            </span>
                        </div>

                        <div class="mt-4 flex items-center justify-between">
                            <span class="text-xs font-medium text-slate-400">
                                {{ activeType === t ? 'กำลังเลือกอยู่' : 'เลือกเพื่อแก้ไขข้อมูล' }}
                            </span>
                            <ArrowRight :size="16"
                                class="text-slate-300 transition group-hover:translate-x-1 group-hover:text-emerald-600" />
                        </div>
                    </button>
                </div>
            </section>

            <!-- Issues -->
            <section class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div class="border-b border-slate-100 p-5 sm:p-6">
                    <div class="flex flex-wrap items-center justify-between gap-3">
                        <div>
                            <h2 class="text-lg font-bold text-slate-800">
                                รายการที่ต้องตรวจสอบ
                            </h2>
                            <p class="mt-1 text-sm text-slate-500">
                                เลือกปัญหาเพื่อไปยังช่องข้อมูลที่เกี่ยวข้อง
                            </p>
                        </div>
                        <span
                            class="rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-semibold tabular-nums text-slate-600">
                            {{ filtered.length }} / {{ ds.issues.length }} รายการ
                        </span>
                    </div>

                    <div v-if="ds.issues.length" class="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <select v-model="level"
                            class="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                            aria-label="กรองตามระดับปัญหา">
                            <option value="all">ทุกระดับ</option>
                            <option v-for="(t, k) in LEVEL" :key="k" :value="k">
                                {{ t }}
                            </option>
                        </select>

                        <select v-model="fileFilter"
                            class="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-700 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                            aria-label="กรองตามประเภทข้อมูล">
                            <option value="all">ทุกประเภทข้อมูล</option>
                            <option v-for="t in TYPES" :key="t" :value="t">
                                {{ TYPE_TH[t] }}
                            </option>
                        </select>

                        <input v-model="q" type="search" placeholder="ค้นหาปัญหา..." aria-label="ค้นหาปัญหา"
                            class="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" />
                    </div>
                </div>

                <div v-if="filtered.length" class="divide-y divide-slate-100">
                    <!-- Mobile issue cards -->
                    <div class="space-y-3 p-4 md:hidden">
                        <article v-for="(i, n) in filtered" :key="n" class="rounded-xl border p-4" :class="i.severity === 'block'
                            ? 'border-red-100 bg-red-50/60'
                            : i.severity === 'warn'
                                ? 'border-amber-100 bg-amber-50/50'
                                : 'border-slate-200 bg-slate-50'">
                            <div class="flex items-start justify-between gap-2">
                                <div class="font-semibold text-slate-800">
                                    {{ TYPE_TH[i.file] || i.file }}
                                </div>
                                <span class="shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold" :class="i.severity === 'block'
                                    ? 'bg-red-100 text-red-700'
                                    : i.severity === 'warn'
                                        ? 'bg-amber-100 text-amber-700'
                                        : 'bg-slate-200 text-slate-600'">
                                    {{ LEVEL[i.severity] || 'ข้อมูลเพิ่มเติม' }}
                                </span>
                            </div>

                            <p class="mt-2 text-sm leading-6 text-slate-700">
                                {{ i.message }}
                            </p>

                            <div class="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                                <span>แถว {{ i.row ?? '—' }}</span>
                                <span>คอลัมน์ {{ i.column || '—' }}</span>
                            </div>

                            <button v-if="ds.items.some(x => x.type === i.file)"
                                class="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-emerald-200 bg-white px-3 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-50"
                                @click="goToIssue(i)">
                                ไปยังช่องที่มีปัญหา
                                <ArrowRight :size="16" />
                            </button>

                            <RouterLink v-else to="/upload"
                                class="mt-3 inline-flex min-h-10 w-full items-center justify-center rounded-lg border border-emerald-200 bg-white px-3 text-sm font-semibold text-emerald-700">
                                ไปอัปโหลดไฟล์
                            </RouterLink>
                        </article>
                    </div>

                    <!-- Desktop issue table -->
                    <div class="hidden overflow-x-auto md:block">
                        <table class="w-full text-left text-sm">
                            <thead class="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                                <tr>
                                    <th class="px-5 py-3">ระดับ</th>
                                    <th class="px-5 py-3">ประเภทข้อมูล</th>
                                    <th class="px-5 py-3">ตำแหน่ง</th>
                                    <th class="px-5 py-3">รายละเอียด</th>
                                    <th class="px-5 py-3 text-right">จัดการ</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100">
                                <tr v-for="(i, n) in filtered" :key="n" class="transition hover:bg-slate-50">
                                    <td class="whitespace-nowrap px-5 py-4">
                                        <span class="rounded-full px-2.5 py-1 text-xs font-semibold" :class="i.severity === 'block'
                                            ? 'bg-red-100 text-red-700'
                                            : i.severity === 'warn'
                                                ? 'bg-amber-100 text-amber-700'
                                                : 'bg-slate-100 text-slate-600'">
                                            {{ LEVEL[i.severity] || 'ข้อมูลเพิ่มเติม' }}
                                        </span>
                                    </td>
                                    <td class="whitespace-nowrap px-5 py-4 font-medium text-slate-700">
                                        {{ TYPE_TH[i.file] || i.file }}
                                    </td>
                                    <td class="whitespace-nowrap px-5 py-4 text-slate-500">
                                        แถว {{ i.row ?? '—' }} · {{ i.column || '—' }}
                                    </td>
                                    <td class="min-w-64 px-5 py-4 text-slate-700">
                                        {{ i.message }}
                                    </td>
                                    <td class="whitespace-nowrap px-5 py-4 text-right">
                                        <button v-if="ds.items.some(x => x.type === i.file)"
                                            class="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:text-emerald-800"
                                            @click="goToIssue(i)">
                                            ไปที่ช่อง
                                            <ArrowRight :size="15" />
                                        </button>
                                        <RouterLink v-else to="/upload"
                                            class="font-semibold text-emerald-700 hover:text-emerald-800">
                                            อัปโหลดไฟล์
                                        </RouterLink>
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>

                <div v-else class="p-8 text-center">
                    <div
                        class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                        <CircleCheck :size="25" />
                    </div>
                    <p class="mt-3 font-semibold text-slate-700">
                        {{ ds.issues.length ? 'ไม่พบรายการที่ตรงกับตัวกรอง' : 'ยังไม่มีผลการตรวจสอบ' }}
                    </p>
                    <p class="mt-1 text-sm text-slate-500">
                        {{ ds.issues.length
                            ? 'ลองเปลี่ยนตัวกรองหรือคำค้นหา'
                            : 'เมื่อเริ่มตรวจสอบ ระบบจะแสดงผลลัพธ์ที่นี่'
                        }}
                    </p>
                </div>

                <div v-if="ds.state === 'pending'"
                    class="border-t border-amber-100 bg-amber-50 px-5 py-3 text-sm text-amber-800">
                    มีการแก้ไขข้อมูลแล้ว ผลตรวจสอบนี้เป็นผลจากครั้งก่อน กรุณาตรวจสอบอีกครั้ง
                </div>
            </section>

            <!-- Data editor -->
            <section v-if="activeItem" class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <div class="border-b border-slate-100 bg-slate-50/80 p-5 sm:p-6">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 class="text-lg font-bold text-slate-800">แก้ไขข้อมูล</h2>
                            <p class="mt-1 text-sm text-slate-500">
                                เลือกประเภทข้อมูลด้านล่างเพื่อแก้ไขรายการ
                            </p>
                        </div>
                        <span
                            class="rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-slate-500 ring-1 ring-slate-200">
                            {{ activeItem.rows.length }} รายการ
                        </span>
                    </div>

                    <div role="tablist" aria-label="เลือกประเภทข้อมูล" class="mt-4 flex gap-2 overflow-x-auto pb-1">
                        <button v-for="t in tabs" :key="t.id" type="button" role="tab"
                            :aria-selected="t.type === activeType"
                            class="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-medium transition"
                            :class="t.type === activeType
                                ? 'border-emerald-600 bg-emerald-600 text-white shadow-sm'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300 hover:bg-emerald-50'"
                            @click="activeType = t.type">
                            {{ TYPE_TH[t.type] }}
                            <span v-if="errorsOf(t.type)" class="rounded-full px-1.5 py-0.5 text-xs" :class="t.type === activeType
                                ? 'bg-white/20 text-white'
                                : 'bg-red-100 text-red-700'">
                                {{ errorsOf(t.type) }}
                            </span>
                        </button>
                    </div>
                </div>

                <div class="p-4 sm:p-6">
                    <DataEditor :key="activeItem.id" ref="editor" :item="activeItem" :issues="issuesOf(activeType)" />

                    <p v-if="ds.draftMsg" class="mt-3 flex items-center gap-2 text-xs text-slate-500"
                        aria-live="polite">
                        <CircleCheck :size="14" />
                        {{ ds.draftMsg }}
                    </p>
                </div>
            </section>

            <!-- Cleansing report -->
            <details class="group overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                <summary class="flex cursor-pointer list-none items-center justify-between gap-3 p-5 sm:p-6">
                    <div>
                        <h2 class="font-bold text-slate-800">รายงานการล้างข้อมูล</h2>
                        <p class="mt-1 text-sm text-slate-500">
                            รายละเอียดการปรับข้อมูลโดยระบบและผู้ใช้
                        </p>
                    </div>
                    <span class="rounded-lg bg-slate-100 px-3 py-1.5 text-sm font-semibold tabular-nums text-slate-600">
                        {{ ds.cleansing.length }} รายการ
                    </span>
                </summary>

                <div class="border-t border-slate-100 p-5 sm:p-6">
                    <div v-if="ds.cleansing.length" class="overflow-x-auto">
                        <table class="w-full min-w-[600px] text-left text-sm">
                            <thead class="bg-slate-50 text-xs font-semibold text-slate-500">
                                <tr>
                                    <th class="px-4 py-3">ไฟล์ / ตำแหน่ง</th>
                                    <th class="px-4 py-3">การดำเนินการ</th>
                                    <th class="px-4 py-3">แหล่งที่มา</th>
                                </tr>
                            </thead>
                            <tbody class="divide-y divide-slate-100">
                                <tr v-for="(c, n) in ds.cleansing" :key="n">
                                    <td class="px-4 py-3 text-slate-700">
                                        {{ TYPE_TH[c.file] || c.file }} · แถว {{ c.row }} · {{ c.column }}
                                    </td>
                                    <td class="px-4 py-3 text-slate-600">{{ c.action }}</td>
                                    <td class="px-4 py-3 text-slate-600">
                                        {{ c.source === 'user' ? 'ผู้ใช้' : 'ระบบ' }}
                                    </td>
                                </tr>
                            </tbody>
                        </table>
                    </div>

                    <p v-else class="py-4 text-center text-sm text-slate-500">
                        ยังไม่มีรายการล้างข้อมูล
                    </p>
                </div>
            </details>

            <!-- Save and continue -->
            <section v-if="ds.state === 'passed'"
                class="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 shadow-sm sm:p-6">
                <div class="flex items-start gap-3">
                    <div
                        class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-emerald-600">
                        <CircleCheck :size="22" />
                    </div>
                    <div>
                        <h2 class="font-bold text-emerald-900">ข้อมูลพร้อมสำหรับการจัดตาราง</h2>
                        <p class="mt-1 text-sm text-emerald-800">
                            ตรวจสอบผ่านแล้ว ตั้งชื่อชุดข้อมูลเพื่อบันทึกและไปยังขั้นตอนสร้างตารางสอน
                        </p>
                    </div>
                </div>



                <SavedDatasetPicker allow-current :disabled="saving" class="mt-5">
                <div class="mt-5 flex flex-col gap-3 sm:flex-row">
                    <div class="min-w-0 flex-1">
                        <label for="dataset-name" class="mb-1.5 block text-sm font-medium text-slate-700">
                            ชื่อชุดข้อมูล
                        </label>
                        <input id="dataset-name" v-model="name" maxlength="80"
                            class="min-h-11 w-full rounded-xl border border-emerald-200 bg-white px-3 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                            @keydown.enter.prevent="saveAndGo" />
                        <p v-if="!name.trim()" class="mt-1 text-xs text-red-600">
                            กรุณาตั้งชื่อชุดข้อมูล
                        </p>
                    </div>

                    <div class="flex items-end">
                        <button
                            class="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
                            :disabled="!name.trim() || saving" @click="saveAndGo">
                            {{ saving ? 'กำลังบันทึก...' : 'บันทึกและไปจัดตาราง' }}
                            <ArrowRight v-if="!saving" :size="17" />
                            <LoaderCircle v-else :size="17" class="animate-spin" />
                        </button>
                    </div>
                </div>

                <p v-if="saveError" role="alert" class="mt-3 text-sm text-red-600">
                    {{ saveError }}
                </p>
                </SavedDatasetPicker>
            </section>



            <!-- Blocked next step -->
            <section v-else-if="ds.state === 'error' || ds.missing.length"
                class="rounded-2xl border border-amber-200 bg-amber-50 p-5">
                <div class="flex items-start gap-3">
                    <CircleAlert :size="21" class="mt-0.5 shrink-0 text-amber-600" />
                    <div>
                        <h2 class="font-semibold text-amber-900">ยังไม่สามารถไปขั้นตอนถัดไปได้</h2>
                        <p class="mt-1 text-sm text-amber-800">
                            {{ds.missing.length
                                ? `กรุณาอัปโหลดข้อมูลที่ขาด: ${ds.missing.map(t => TYPE_TH[t]).join(', ')}`
                                : 'กรุณาแก้ไขข้อผิดพลาด แล้วกดตรวจสอบข้อมูลอีกครั้ง'
                            }}
                        </p>
                    </div>
                </div>
            </section>

            <!-- Footer navigation -->
            <footer class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
                <RouterLink to="/upload"
                    class="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium text-slate-600 transition hover:bg-white hover:text-slate-900">
                    <ArrowLeft :size="17" />
                    กลับไปอัปโหลด
                </RouterLink>

                <span class="text-xs text-slate-400">
                    กรุณาตรวจสอบข้อมูลให้ครบก่อนสร้างตารางสอน
                </span>
            </footer>
        </div>
    </main>
</template>

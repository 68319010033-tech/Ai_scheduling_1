
<script setup>
import { computed } from 'vue'
import {
  LoaderCircle,
  CircleCheck,
  CircleAlert,
  Ban,
  RefreshCw,
  FileSpreadsheet,
  Cpu,
  Clock,
  Activity,
  Square
} from 'lucide-vue-next'

const props = defineProps({
  job: { type: Object, default: null },
  error: { type: String, default: '' },
  stale: Boolean
})

const emit = defineEmits(['cancel', 'retry'])

const progress = computed(() => props.job?.progress || null)

const percent = computed(() => {
  const value = progress.value?.percent
  return typeof value === 'number'
    ? Math.max(0, Math.min(100, value))
    : null
})

const isWaiting = computed(() =>
  ['queued', 'running'].includes(props.job?.status)
)

const view = computed(() => {
  if (props.error) {
    return {
      kind: 'error',
      title: 'ไม่สามารถดำเนินการได้',
      detail: props.error
    }
  }

  const j = props.job
  if (!j) return null

  switch (j.status) {
    case 'queued':
      return {
        kind: 'wait',
        title: 'งานอยู่ในคิว',
        detail: 'ระบบกำลังรอเริ่มประมวลผล'
      }

    case 'running':
      return {
        kind: 'wait',
        title: 'กำลังจัดตารางสอน',
        detail: progress.value?.message ||
          'ระบบกำลังประมวลผลข้อมูลเพื่อค้นหาตารางสอน'
      }

    case 'succeeded':
      return {
        kind: 'ok',
        title: 'จัดตารางสอนสำเร็จ',
        detail: 'ระบบประมวลผลเสร็จเรียบร้อยแล้ว'
      }

    case 'cancelled':
      return {
        kind: 'cancel',
        title: 'ยกเลิกการจัดตารางแล้ว',
        detail: 'ระบบหยุดการประมวลผลตามคำขอ'
      }

    default: {
      const solverStatus = j.solver?.status

      if (solverStatus === 'INFEASIBLE') {
        return {
          kind: 'error',
          title: 'ไม่พบตารางที่ผ่านทุกเงื่อนไข',
          detail: 'ลองปรับเงื่อนไขบางข้อหรือแก้ไขข้อมูล แล้วจัดตารางอีกครั้ง'
        }
      }

      if (solverStatus === 'MODEL_INVALID') {
        return {
          kind: 'error',
          title: 'โมเดลหรือข้อมูลไม่ถูกต้อง',
          detail: j.error || 'กรุณาตรวจสอบข้อมูลและเงื่อนไข'
        }
      }

      if (solverStatus === 'UNKNOWN') {
        return {
          kind: 'error',
          title: 'ยังไม่สามารถหาคำตอบได้',
          detail: 'หมดเวลาค้นหาก่อนพบตารางที่ผ่านทุกกฎ ลองจัดอีกครั้งโดยใช้เงื่อนไขเดิมได้'
        }
      }

      return {
        kind: 'error',
        title: 'จัดตารางไม่สำเร็จ',
        detail: j.error || 'เกิดข้อผิดพลาดระหว่างประมวลผล'
      }
    }
  }
})

const styleMap = {
  wait: {
    card: 'border-blue-200 bg-white',
    icon: 'bg-blue-50 text-blue-600',
    title: 'text-blue-900',
    badge: 'bg-blue-50 text-blue-700',
    label: 'กำลังทำงาน'
  },
  ok: {
    card: 'border-emerald-200 bg-white',
    icon: 'bg-emerald-50 text-emerald-600',
    title: 'text-emerald-900',
    badge: 'bg-emerald-50 text-emerald-700',
    label: 'สำเร็จ'
  },
  error: {
    card: 'border-red-200 bg-white',
    icon: 'bg-red-50 text-red-600',
    title: 'text-red-900',
    badge: 'bg-red-50 text-red-700',
    label: 'ผิดพลาด'
  },
  cancel: {
    card: 'border-slate-200 bg-white',
    icon: 'bg-slate-100 text-slate-500',
    title: 'text-slate-800',
    badge: 'bg-slate-100 text-slate-600',
    label: 'ยกเลิกแล้ว'
  }
}

const currentStyle = computed(() =>
  view.value ? styleMap[view.value.kind] : null
)

const sec = (n) =>
  typeof n === 'number' ? `${n.toFixed(1)} วินาที` : '—'

const hasSteps = computed(() =>
  typeof progress.value?.completedSteps === 'number' &&
  typeof progress.value?.totalSteps === 'number'
)
</script>

<template>
  <section
    v-if="view"
    class="overflow-hidden rounded-2xl border shadow-sm"
    :class="currentStyle.card"
    aria-live="polite"
  >
    <!-- Status header -->
    <div class="p-5 sm:p-6">
      <div class="flex flex-wrap items-start justify-between gap-4">
        <div class="flex min-w-0 items-start gap-3">
          <div
            class="flex size-12 shrink-0 items-center justify-center rounded-xl"
            :class="currentStyle.icon"
          >
            <LoaderCircle
              v-if="view.kind === 'wait'"
              :size="26"
              class="animate-spin"
            />
            <CircleCheck v-else-if="view.kind === 'ok'" :size="26" />
            <CircleAlert v-else-if="view.kind === 'error'" :size="26" />
            <Ban v-else :size="26" />
          </div>

          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <h3 class="font-bold" :class="currentStyle.title">
                {{ view.title }}
              </h3>

              <span
                class="rounded-full px-2.5 py-1 text-xs font-semibold"
                :class="currentStyle.badge"
              >
                {{ currentStyle.label }}
              </span>
            </div>

            <p class="mt-1 text-sm leading-6 text-slate-500">
              {{ view.detail }}
            </p>

            <p
              v-if="job && view.kind === 'wait'"
              class="mt-2 flex items-center gap-1.5 text-xs text-slate-500"
            >
              <Clock :size="14" />
              เวลาที่ใช้ {{ job.elapsedSeconds ?? 0 }} วินาที
            </p>
          </div>
        </div>

        <button
          v-if="view.kind === 'wait'"
          type="button"
          class="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-red-200 bg-white px-4 text-sm font-semibold text-red-600 transition hover:bg-red-50"
          @click="emit('cancel')"
        >
          <Square :size="14" />
          ยกเลิกการจัดตาราง
        </button>

        <button
          v-if="view.kind === 'error' || view.kind === 'cancel'"
          type="button"
          class="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
          @click="emit('retry')"
        >
          <RefreshCw :size="15" />
          ลองอีกครั้ง
        </button>
      </div>

      <!-- Progress -->
      <div v-if="view.kind === 'wait'" class="mt-6 space-y-2">
        <div class="flex items-center justify-between gap-3 text-xs">
          <span class="font-semibold text-slate-600">
            ความคืบหน้าการประมวลผล
          </span>

          <span v-if="percent !== null" class="font-bold tabular-nums text-emerald-700">
            {{ percent }}%
          </span>

          <span v-else class="text-slate-400">
            รอข้อมูลความคืบหน้า
          </span>
        </div>

        <div class="h-2.5 overflow-hidden rounded-full bg-slate-100">
          <div
            v-if="percent !== null"
            class="h-full rounded-full bg-emerald-500 transition-all duration-500"
            :style="{ width: `${percent}%` }"
          />
          <div
            v-else
            class="h-full w-1/3 rounded-full bg-emerald-500/70 animate-pulse"
          />
        </div>

        <p v-if="hasSteps" class="text-right text-xs text-slate-500">
          ขั้นตอน {{ progress.completedSteps }} / {{ progress.totalSteps }}
        </p>
      </div>
    </div>

    <!-- Activity details -->
    <div
      v-if="view.kind === 'wait'"
      class="border-t border-slate-100 bg-slate-50/70 p-5 sm:p-6"
    >
      <div class="mb-4 flex items-center gap-2">
        <Activity :size="18" class="text-emerald-600" />
        <h4 class="text-sm font-bold text-slate-800">
          รายละเอียดการทำงาน
        </h4>
      </div>

      <div class="space-y-3">
        <!-- Current stage -->
        <div class="flex items-start gap-3 rounded-xl border border-slate-200 bg-white p-3">
          <div class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <Cpu :size="18" />
          </div>

          <div class="min-w-0 flex-1">
            <p class="text-xs text-slate-400">ขั้นตอนปัจจุบัน</p>
            <p class="mt-1 text-sm font-semibold text-slate-800">
              {{ progress?.message || 'กำลังรอรายละเอียดจากระบบประมวลผล' }}
            </p>
            <p v-if="progress?.stage" class="mt-1 text-xs text-slate-400">
              {{ progress.stage }}
            </p>
          </div>

          <LoaderCircle
            :size="17"
            class="shrink-0 animate-spin text-emerald-600"
          />
        </div>

        <!-- Current file -->
        <div class="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
          <div class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
            <FileSpreadsheet :size="18" />
          </div>

          <div class="min-w-0 flex-1">
            <p class="text-xs text-slate-400">ไฟล์ที่กำลังประมวลผล</p>
            <p class="mt-1 truncate text-sm font-semibold text-slate-800">
              {{ progress?.currentFile || 'ยังไม่มีข้อมูลไฟล์จากระบบ' }}
            </p>
          </div>
        </div>
      </div>

      <p class="mt-4 text-xs leading-5 text-slate-400">
        รายละเอียดขั้นตอนและไฟล์จะแสดงตามข้อมูลที่ระบบประมวลผลส่งกลับมา
      </p>
    </div>

    <!-- Solver information -->
    <div
      v-if="job?.solver && view.kind === 'ok'"
      class="border-t border-slate-100 bg-slate-50/70 p-5 sm:p-6"
    >
      <h4 class="mb-3 text-sm font-bold text-slate-800">
        สรุปการประมวลผล
      </h4>

      <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div class="rounded-xl bg-white p-3">
          <p class="text-xs text-slate-400">สถานะตัวแก้</p>
          <p class="mt-1 text-sm font-bold text-emerald-700">
            {{ job.solver.status }}
          </p>
        </div>

        <div class="rounded-xl bg-white p-3">
          <p class="text-xs text-slate-400">สร้างโมเดล</p>
          <p class="mt-1 text-sm font-bold text-slate-800">
            {{ sec(job.solver.buildSeconds) }}
          </p>
        </div>

        <div class="rounded-xl bg-white p-3">
          <p class="text-xs text-slate-400">ค้นหาคำตอบ</p>
          <p class="mt-1 text-sm font-bold text-slate-800">
            {{ sec(job.solver.searchSeconds) }}
          </p>
        </div>
      </div>
    </div>

    <!-- Diagnosis -->
    <ul
      v-if="job?.diagnosis?.length"
      class="space-y-2 border-t border-slate-100 p-5 text-sm text-slate-700"
    >
      <li v-for="(d, i) in job.diagnosis" :key="i">
        {{ d.message }}
        <span v-if="d.groups?.length" class="text-slate-500">
          (กลุ่ม {{ d.groups.join(', ') }})
        </span>
      </li>
    </ul>

    <!-- Stale warning -->
    <div
      v-if="stale && view.kind === 'ok'"
      class="border-t border-amber-100 bg-amber-50 px-5 py-3 text-sm text-amber-800"
    >
      <AlertCircle :size="16" class="mr-1 inline" />
      ผลการจัดตารางนี้ใช้เงื่อนไขชุดเดิม ไม่ตรงกับการตั้งค่าปัจจุบัน
    </div>
  </section>
</template>

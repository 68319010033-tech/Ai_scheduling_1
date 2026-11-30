<script setup>
import { computed } from 'vue'
import { LoaderCircle, CircleCheck, CircleAlert, Ban, RefreshCw } from 'lucide-vue-next'

const props = defineProps({ job: Object, error: String, stale: Boolean })
const emit = defineEmits(['cancel', 'retry'])

const view = computed(() => {
  const j = props.job
  if (props.error) return { kind: 'error', title: 'ทำรายการไม่สำเร็จ', detail: props.error }
  if (!j) return null
  const s = j.solver?.status
  switch (j.status) {
    case 'queued': return { kind: 'wait', title: 'อยู่ในคิว รอเริ่มจัดตาราง' }
    case 'running': return { kind: 'wait', title: 'กำลังจัดตาราง' }
    case 'succeeded': return { kind: 'ok', title: 'จัดตารางสำเร็จ' }
    case 'cancelled': return { kind: 'cancel', title: 'ยกเลิกการจัดตารางแล้ว' }
    default:
      if (s === 'INFEASIBLE') return { kind: 'error', title: 'ไม่มีตารางที่ผ่านทุกเงื่อนไข', detail: 'ลองปิดบางเงื่อนไข หรือแก้ข้อมูลตามเหตุผลด้านล่าง' }
      if (s === 'MODEL_INVALID') return { kind: 'error', title: 'ข้อมูลหรือเงื่อนไขที่ส่งไปไม่ถูกต้อง', detail: j.error }
      if (s === 'UNKNOWN') return { kind: 'error', title: 'หมดเวลา ยังหาคำตอบไม่ได้', detail: 'กด "ลองอีกครั้ง" เพื่อจัดใหม่' }
      return { kind: 'error', title: 'จัดตารางไม่สำเร็จ', detail: j.error }
  }
})

const CLS = {
  wait: 'border-slate-200 bg-slate-50',
  ok: 'border-green-200 bg-green-50',
  error: 'border-red-200 bg-red-50',
  cancel: 'border-slate-200 bg-slate-50',
}
const ICON = { wait: LoaderCircle, ok: CircleCheck, error: CircleAlert, cancel: Ban }
const sec = (n) => (typeof n === 'number' ? n.toFixed(1) : '—')
</script>

<template>
  <section v-if="view" class="rounded-2xl border p-5" :class="CLS[view.kind]" aria-live="polite">
    <div class="flex flex-wrap items-start justify-between gap-4">
      <div class="flex items-start gap-3">
        <component :is="ICON[view.kind]" :size="28" :class="{ 'animate-spin': view.kind === 'wait' }" aria-hidden="true" />
        <div>
          <p class="font-semibold">{{ view.title }}</p>
          <p v-if="view.detail" class="text-sm text-slate-600">{{ view.detail }}</p>
          <p v-if="job && view.kind === 'wait'" class="text-sm tabular-nums text-slate-500">ผ่านไป {{ job.elapsedSeconds ?? 0 }} วินาที</p>
          <p v-if="job?.solver && view.kind === 'ok'" class="text-sm text-slate-600">
            สถานะตัวแก้: {{ job.solver.status }} · สร้างโมเดล {{ sec(job.solver.buildSeconds) }} วินาที · ค้นหา {{ sec(job.solver.searchSeconds) }} วินาที
          </p>
          <p v-if="stale && view.kind === 'ok'" class="mt-1 text-sm text-warn">ผลนี้เก่ากว่าการตั้งค่าปัจจุบัน</p>
        </div>
      </div>
      <div class="flex gap-2">
        <button v-if="view.kind === 'wait'" class="btn-secondary" @click="emit('cancel')">ยกเลิก</button>
        <button v-if="view.kind === 'error' || view.kind === 'cancel'" class="btn-secondary" @click="emit('retry')">
          <RefreshCw :size="16" aria-hidden="true" />ลองอีกครั้ง
        </button>
      </div>
    </div>

    <ul v-if="job?.diagnosis?.length" class="mt-4 space-y-2 border-t border-red-200 pt-4 text-sm">
      <li v-for="(d, i) in job.diagnosis" :key="i">
        {{ d.message }}
        <span v-if="d.groups?.length" class="text-slate-500">(กลุ่ม {{ d.groups.join(', ') }})</span>
      </li>
    </ul>
  </section>
</template>
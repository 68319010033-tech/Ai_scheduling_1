<script setup>
import { ref, watch, nextTick } from 'vue'
import { X } from 'lucide-vue-next'
import { dayLabel, blockTime } from '../lib/timetable.js'

const props = defineProps({
  block: { type: Object, default: null },
  grid: { type: Object, required: true },
  names: { type: Object, required: true },
})
const emit = defineEmits(['close'])
const dlg = ref(null)
const closeBtn = ref(null)

watch(() => props.block, async (b) => {
  if (b && !dlg.value.open) { dlg.value.showModal(); await nextTick(); closeBtn.value?.focus() }
  if (!b && dlg.value.open) dlg.value.close()
})

const name = (m, id) => m.get(String(id)) || String(id ?? '')
const KIND = { theory: 'ทฤษฎี', practice: 'ปฏิบัติ', homeroom: 'พบครูที่ปรึกษา', activity: 'กิจกรรม' }
function onClick(e) { if (e.target === dlg.value) emit('close') }   // คลิกนอกกรอบ
</script>

<template>
  <dialog ref="dlg" class="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-xl border border-slate-200 p-0 backdrop:bg-slate-900/40" aria-labelledby="sd-title" @close="emit('close')" @click="onClick">
    <div v-if="block" class="p-5">
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <h2 id="sd-title" class="text-lg font-bold leading-snug text-slate-900">{{ name(names.subject, block.subject_id) }}</h2>
          <p class="text-sm text-slate-600">{{ block.subject_id }} <span v-if="KIND[block.kind]">· {{ KIND[block.kind] }}</span></p>
        </div>
        <button ref="closeBtn" type="button" class="grid size-10 shrink-0 place-items-center rounded-lg text-slate-600 hover:bg-slate-100" aria-label="ปิด" @click="emit('close')">
          <X :size="18" aria-hidden="true" />
        </button>
      </div>
      <dl class="mt-4 grid grid-cols-[6rem_1fr] gap-x-3 gap-y-2.5 text-sm">
        <dt class="text-slate-600">กลุ่มเรียน</dt>
        <dd>{{ block.group_ids.map((g) => name(names.group, g)).join(', ') }}<span v-if="block.group_ids.length > 1 && block.events.every(e => e.group_ids?.length === block.group_ids.length)" class="badge ml-2 bg-primary-50 text-primary-700">เรียนร่วม {{ block.group_ids.length }} กลุ่ม</span></dd>
        <dt class="text-slate-600">ครูผู้สอน</dt><dd>{{ name(names.teacher, block.teacher_id) }}</dd>
        <dt class="text-slate-600">ห้อง</dt><dd>{{ block.room_id ? name(names.room, block.room_id) : 'ไม่ใช้ห้อง' }}</dd>
        <dt class="text-slate-600">วัน</dt><dd>{{ dayLabel(grid.days[block.dayIdx]) }}</dd>
        <dt class="text-slate-600">เวลา</dt>
        <dd class="tabular-nums">{{ blockTime(block, grid).start }}–{{ blockTime(block, grid).end }} ({{ block.span }} คาบ)</dd>
      </dl>
    </div>
  </dialog>
</template>
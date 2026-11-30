<script setup>
import { computed } from 'vue'
import { TriangleAlert } from 'lucide-vue-next'
import { dayLabel, fmtTime, layoutDay, blockStyle, blockTime } from '../lib/timetable.js'

const props = defineProps({
  grid: { type: Object, required: true },
  blocks: { type: Array, required: true },
  mode: { type: String, required: true },          // group | teacher | room
  hues: { type: Object, required: true },          // Map subject_id → hue
  names: { type: Object, required: true },         // { subject, teacher, room, group } : Map id → ชื่อ
})
defineEmits(['pick'])

const rows = computed(() => props.grid.days.map((d, i) => ({ day: d, cells: layoutDay(props.blocks, props.grid, i) })))
const n = (map, id) => map.get(String(id)) || String(id ?? '')

// บรรทัดรองตามมุมมอง: กลุ่ม→(ครู, ห้อง) · ครู→(กลุ่ม, ห้อง) · ห้อง→(กลุ่ม, ครู)
function lines(b) {
  const groups = b.group_ids.map((g) => n(props.names.group, g)).join(', ')
  const teacher = n(props.names.teacher, b.teacher_id)
  const room = b.room_id ? n(props.names.room, b.room_id) : 'ไม่ใช้ห้อง'
  if (props.mode === 'group') return [teacher, room]
  if (props.mode === 'teacher') return [groups, room]
  return [groups, teacher]
}
</script>

<template>
  <div class="@container">
    <table class="hidden @min-[48rem]:table w-full table-fixed border-separate border-spacing-1 text-center [overflow-wrap:anywhere]" aria-label="ตารางสอน">
      <thead>
        <tr>
          <th scope="col" class="w-16 rounded-md bg-primary-600 px-2 py-1.5 text-sm font-semibold text-white">วัน / เวลา</th>
          <th v-for="p in grid.periods" :key="p" scope="col" class="rounded-md bg-primary-100 px-1 py-1.5 text-xs font-medium text-primary-900"
            :class="grid.breaks.has(p) ? '!bg-slate-100 !text-slate-600' : ''">
            <span class="block text-sm font-semibold">คาบ {{ p }}</span>
            <span class="block tabular-nums">{{ fmtTime(grid.times.get(p)?.start) }}–{{ fmtTime(grid.times.get(p)?.end) }}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(r, ri) in rows" :key="r.day" class="h-20">
          <th scope="row" class="rounded-md bg-primary-600 px-2 text-sm font-semibold text-white">{{ dayLabel(r.day) }}</th>
          <template v-for="(c, ci) in r.cells" :key="ci">
            <td v-if="c.type === 'break' && c.first" :rowspan="rows.length" class="w-10 rounded-md bg-slate-100 text-sm text-slate-600">
              <span class="[writing-mode:vertical-rl] mx-auto">พักรับประทานอาหาร</span>
            </td>
            <td v-else-if="c.type === 'empty'" class="rounded-md border border-slate-200 bg-white" />
            <td v-else-if="c.type === 'block'" :colspan="c.span" class="p-0">
              <button type="button" class="relative flex h-full min-h-[4.75rem] w-full flex-col items-center justify-center gap-0.5 rounded-md border-2 px-1.5 py-1.5 text-center transition-shadow duration-150 hover:shadow-md"
                :style="blockStyle(hues.get(String(c.block.subject_id)))" @click="$emit('pick', c.block)">
                <span class="line-clamp-2 text-sm font-bold leading-snug">{{ n(names.subject, c.block.subject_id) }}</span>
                <span v-for="(l, li) in lines(c.block)" :key="li" class="line-clamp-1 text-xs leading-snug opacity-90">{{ l }}</span>
                <span v-if="c.overlap" class="absolute right-1 top-1 text-err" title="มีหลายรายการซ้อนกันในช่องนี้" role="img" aria-label="มีหลายรายการซ้อนกัน">
                  <TriangleAlert :size="14" aria-hidden="true" />
                </span>
              </button>
            </td>
          </template>
        </tr>
      </tbody>
    </table>
    <div class="grid gap-4 @min-[48rem]:hidden">
      <section v-for="r in rows" :key="r.day">
        <h3 class="mb-1 font-semibold text-primary-900">{{ dayLabel(r.day) }}</h3>
        <div class="grid gap-1">
          <template v-for="(c, ci) in r.cells" :key="ci">
            <button v-if="c.type === 'block'" type="button" class="rounded-md border px-3 py-2 text-left [overflow-wrap:anywhere]"
              :style="blockStyle(hues.get(String(c.block.subject_id)))" @click="$emit('pick', c.block)">
              <span class="block text-xs">คาบ {{ grid.periods[c.block.startIdx] }}<template v-if="c.span > 1">–{{ grid.periods[c.block.startIdx + c.span - 1] }}</template> · {{ blockTime(c.block, grid).start }}–{{ blockTime(c.block, grid).end }}</span>
              <strong>{{ n(names.subject, c.block.subject_id) }}</strong>
              <span class="block text-xs">{{ lines(c.block).join(' · ') }}</span>
            </button>
            <p v-else class="rounded-md bg-slate-50 px-3 py-1 text-xs text-slate-600">คาบ {{ c.period }} · {{ c.type === 'break' ? 'พักรับประทานอาหาร' : 'ว่าง' }}</p>
          </template>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { dayLabel, fmtTime, layoutDay } from '../lib/timetable.js'

const props = defineProps(['grid', 'blocks', 'names', 'mode'])
defineEmits(['pick'])
const rows = computed(() => props.grid.days.map((day, i) => ({ day, cells: layoutDay(props.blocks, props.grid, i) })))
</script>

<template>
  <table class="formal" aria-label="ตารางสอนทางการ">
    <thead><tr><th rowspan="2" scope="col">วัน / เวลา</th><th v-for="p in grid.periods" :key="p" scope="col">คาบ {{ p }}</th></tr>
      <tr><th v-for="p in grid.periods" :key="p">{{ fmtTime(grid.times.get(p)?.start) }}–{{ fmtTime(grid.times.get(p)?.end) }}</th></tr></thead>
    <tbody><tr v-for="row in rows" :key="row.day">
      <th scope="row">{{ dayLabel(row.day) }}</th>
      <template v-for="(cell, i) in row.cells" :key="i">
        <td v-if="cell.type === 'block'" :colspan="cell.span">
          <button type="button" @click="$emit('pick', cell.block)">
            <strong>{{ cell.block.subject_id }}</strong>
            <span>{{ names.teacher.get(cell.block.teacher_id) || cell.block.teacher_id }}</span>
            <span v-if="mode !== 'group'">{{ cell.block.group_ids.map(g => names.group.get(g) || g).join(', ') }}</span>
            <span>{{ cell.block.room_id ? '[' + (names.room.get(cell.block.room_id) || cell.block.room_id) + ']' : 'ไม่ใช้ห้อง' }}</span>
          </button>
        </td>
        <td v-else-if="cell.type === 'break'">พัก</td>
        <td v-else></td>
      </template>
    </tr></tbody>
  </table>
</template>

<style scoped>
.formal { border-collapse: collapse; width: 100%; table-layout: fixed; background: white; color: #111; text-align: center; font-family: "Sarabun", Tahoma, sans-serif; font-size: clamp(.65rem, 1vw, .95rem); overflow-wrap: anywhere; }
.formal th,.formal td { border: 1px solid #333; padding: .25rem; }
.formal tbody tr { height: 4.75rem; }
.formal button { width: 100%; display: grid; gap: .15rem; }
.formal thead th { background: #f5f5f5; }
</style>

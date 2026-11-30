<script setup>
import { computed } from 'vue'

const props = defineProps({
  rules: { type: Array, default: () => [] },
  modelValue: { type: Object, default: () => ({}) },
  disabled: Boolean,
})
const emit = defineEmits(['update:modelValue'])

const GROUPS = [
  ['time', 'เวลา'],
  ['room', 'ห้อง'],
  ['teacher', 'ครูและที่ปรึกษา'],
  ['class', 'กลุ่มเรียน'],
]
const grouped = computed(() =>
  GROUPS.map(([key, label]) => ({ key, label, items: props.rules.filter((r) => r.group === key) }))
    .filter((g) => g.items.length))

const isOn = (r) => r.status !== 'unsupported' && !!props.modelValue[r.id]
const toggle = (r) => emit('update:modelValue', { ...props.modelValue, [r.id]: !props.modelValue[r.id] })
</script>

<template>
  <div class="space-y-5">
    <section v-for="g in grouped" :key="g.key">
      <h3 class="text-sm font-semibold text-primary-900">{{ g.label }}</h3>
      <ul class="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
        <li v-for="r in g.items" :key="r.id" class="flex items-center justify-between gap-3 px-4 py-3.5 transition-colors duration-150" :class="isOn(r) ? 'bg-primary-50/60' : ''">
          <div class="min-w-0">
            <p :class="r.status === 'unsupported' ? 'text-slate-400' : ''">{{ r.name }}</p>
            <span v-if="r.status === 'needsDecision'" class="badge bg-amber-50 text-warn">ต้องตัดสินใจก่อน</span>
            <span v-else-if="r.status === 'unsupported'" class="badge bg-slate-100 text-slate-500">ยังไม่รองรับ</span>
          </div>
          <button type="button" role="switch" :aria-checked="isOn(r)" :aria-label="r.name"
            :disabled="disabled || r.status === 'unsupported'"
            class="relative h-7 w-12 shrink-0 rounded-full transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40"
            :class="isOn(r) ? 'bg-primary-600' : 'bg-slate-300'" @click="toggle(r)">
            <span class="absolute left-0.5 top-0.5 size-6 rounded-full bg-white transition-transform duration-150"
              :class="isOn(r) ? 'translate-x-5' : ''" />
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>
<script setup>
import { computed } from 'vue'
import { Check, X } from 'lucide-vue-next'

const props = defineProps({ results: Object })
const rules = computed(() => props.results?.rules || [])
const passed = computed(() => rules.value.filter((r) => r.pass).length)
const allOk = computed(() => passed.value === rules.value.length)
</script>

<template>
  <section v-if="results" class="product-card">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <h2 class="font-semibold">ผลตรวจเงื่อนไขบังคับ</h2>
      <span class="badge" :class="allOk ? 'bg-green-50 text-ok' : 'bg-red-50 text-err'">
        {{ allOk ? `ผ่านครบ ${rules.length}/${rules.length}` : `ผ่าน ${passed}/${rules.length}` }}
      </span>
    </div>
    <ul class="mt-3 divide-y divide-slate-100">
      <li v-for="(r, i) in rules" :key="r.id" class="flex items-center gap-3 py-2 text-sm">
        <span class="w-6 tabular-nums text-slate-400">{{ String(i + 1).padStart(2, '0') }}</span>
        <span class="flex-1">{{ r.name }}</span>
        <span v-if="r.pass" class="flex items-center gap-1 text-ok"><Check :size="16" :stroke-width="2.5" aria-hidden="true" />ผ่าน</span>
        <span v-else class="flex items-center gap-1 text-err"><X :size="16" :stroke-width="2.5" aria-hidden="true" />ไม่ผ่าน ({{ r.violations }} จุด)</span>
      </li>
    </ul>
  </section>
</template>
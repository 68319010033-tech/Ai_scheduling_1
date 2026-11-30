<script setup>
import { ref, watch } from 'vue'

const props = defineProps({
  open: Boolean,
  title: { type: String, default: 'ยืนยัน' },
  message: { type: String, default: '' },
  confirmText: { type: String, default: 'ยืนยัน' },
})
const emit = defineEmits(['confirm', 'cancel'])
const el = ref(null)

watch(() => props.open, (v) => {
  if (v) el.value?.showModal()
  else if (el.value?.open) el.value.close()
})
</script>

<template>
  <dialog ref="el" class="m-auto w-full max-w-sm rounded-2xl border border-slate-200 p-0 backdrop:bg-slate-900/40"
    @cancel.prevent="emit('cancel')" @click.self="emit('cancel')">
    <div class="space-y-3 p-5">
      <h2 class="text-lg font-bold">{{ title }}</h2>
      <p class="text-sm text-slate-600">{{ message }}</p>
      <div class="flex justify-end gap-2 pt-2">
        <button type="button" class="btn-secondary" autofocus @click="emit('cancel')">ยกเลิก</button>
        <button type="button" class="product-button" @click="emit('confirm')">{{ confirmText }}</button>
      </div>
    </div>
  </dialog>
</template>
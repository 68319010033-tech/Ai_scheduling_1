<script setup>
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { api } from '../lib/api.js'
import { useDatasetStore } from '../stores/dataset.js'
import { useJobStore } from '../stores/job.js'
import ConfirmDialog from './ConfirmDialog.vue'

const props = defineProps({ allowCurrent: Boolean, disabled: Boolean })
const router = useRouter()
const ds = useDatasetStore()
const job = useJobStore()
const saved = ref([])
const selected = ref('')
const busy = ref(false)
const error = ref('')
const pending = ref(null)
const loaded = ref(false)

async function load() {
  busy.value = true
  error.value = ''
  try {
    saved.value = await api.get('/datasets')
    loaded.value = true
  } catch (e) { error.value = e.message }
  finally { busy.value = false }
}
onMounted(load)

async function open() {
  busy.value = true
  error.value = ''
  try {
    await ds.reopen(selected.value)
    job.reset()
    await router.push(ds.state === 'passed' ? '/generate' : '/validate')
  } catch (e) { error.value = e.message }
  finally { busy.value = false }
}

async function remove() {
  const item = pending.value
  pending.value = null
  if (!item || busy.value) return
  busy.value = true
  error.value = ''
  try {
    await api.delete(`/datasets/${item.datasetId}`)
    saved.value = saved.value.filter(d => d.datasetId !== item.datasetId)
    if (ds.datasetId === item.datasetId) ds.savedName = ''
    selected.value = ''
  } catch (e) { error.value = e.message }
  finally { busy.value = false }
}
</script>

<template>
  <div>
    <slot v-if="!selected" />
    <fieldset v-if="!allowCurrent || saved.length" class="flex flex-wrap items-end gap-3" :class="{ 'mt-4': allowCurrent && !selected }" :disabled="busy || props.disabled">
      <label class="min-w-0 grow text-sm font-medium">
        {{ allowCurrent ? 'เลือกชุดข้อมูลสำหรับจัดตาราง' : 'ชุดข้อมูลที่บันทึกไว้' }}
        <select v-model="selected" class="field w-full" :disabled="!saved.length">
          <option value="">{{ allowCurrent ? 'ใช้ชุดข้อมูลที่เพิ่งตรวจสอบ' : saved.length ? 'เลือกชุดข้อมูล' : loaded ? 'ยังไม่มีชุดข้อมูลที่บันทึกไว้' : 'กำลังโหลดชุดข้อมูล…' }}</option>
          <option v-for="d in saved" :key="d.datasetId" :value="d.datasetId">{{ d.name }}</option>
        </select>
      </label>
      <template v-if="selected">
        <button type="button" class="product-button" @click="open">เปิดชุดข้อมูล</button>
        <button v-if="!allowCurrent" type="button" class="btn-secondary text-red-700" @click="pending = saved.find(d => d.datasetId === selected)">ลบชุดข้อมูล</button>
      </template>
    </fieldset>
    <p v-if="error" role="alert" class="mt-2 text-sm text-red-700">{{ error }} <button v-if="!loaded" class="link" @click="load">ลองอีกครั้ง</button></p>
    <ConfirmDialog :open="!!pending" title="ลบชุดข้อมูลจากรายการที่บันทึกไว้?" :message="pending?.name" confirm-text="ลบชุดข้อมูล" @cancel="pending = null" @confirm="remove" />
  </div>
</template>

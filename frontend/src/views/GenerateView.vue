    <script setup>
import { onMounted, onUnmounted, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Play, ArrowLeft, ArrowRight } from 'lucide-vue-next'
import { useDatasetStore } from '../stores/dataset.js'
import { useJobStore } from '../stores/job.js'
import ConditionSwitchList from '../components/ConditionSwitchList.vue'
import JobStatusPanel from '../components/JobStatusPanel.vue'
import RuleResults from '../components/RuleResults.vue'

const route = useRoute()
const router = useRouter()
const ds = useDatasetStore()
const job = useJobStore()

onMounted(async () => {
  await job.loadRules()
  if (route.query.job) job.resume(String(route.query.job))
})
onUnmounted(() => job.stopPolling())

const hasDataset = computed(() => !!ds.datasetId)
const canRun = computed(() => hasDataset.value && !job.starting && !job.active && !job.rulesLoading)

async function run() {
  const id = await job.start({ datasetId: ds.datasetId, version: ds.version })
  if (id) router.replace({ query: { job: id } })
}
</script>

<template>
  <main class="mx-auto max-w-5xl p-6 md:p-10">
    <h1 class="text-2xl font-bold text-primary-700">③ จัดตารางสอน</h1>
    <p class="mt-1 text-slate-500">เลือกเงื่อนไขที่ต้องการ แล้วกดจัดตาราง ระบบจะหยุดที่ตารางแรกที่ผ่านทุกเงื่อนไขที่เปิดไว้</p>

    <section v-if="!hasDataset && !route.query.job" class="product-card mt-6 text-center">
      <p class="font-semibold">ยังไม่มีชุดข้อมูลที่ตรวจสอบแล้ว</p>
      <RouterLink to="/validate" class="product-button mt-4">ไปตรวจสอบข้อมูล</RouterLink>
    </section>

    <template v-else>
      <section v-if="hasDataset" class="product-card mt-6">
        <p class="text-sm text-slate-500">ชุดข้อมูล</p>
        <p class="font-bold text-primary-700">{{ ds.savedName || 'ชุดข้อมูลที่เพิ่งตรวจ' }}</p>
      </section>

      <section class="product-card mt-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="font-semibold">กำหนดเงื่อนไข</h2>
          <span class="badge bg-primary-50 text-primary-700">เปิดอยู่ {{ job.enabledCount }} ข้อ</span>
        </div>
        <p class="mt-1 text-sm text-slate-500">เงื่อนไขพื้นฐาน (ครูไม่ชนเวลา ห้องไม่ซ้อน กลุ่มเรียนไม่ชน ฯลฯ) เปิดเสมอ</p>

        <p v-if="job.rulesLoading" class="mt-4 text-sm text-slate-500">กำลังโหลดเงื่อนไข…</p>
        <div v-else-if="job.rulesError" role="alert" class="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-err">
          {{ job.rulesError }} <button class="underline" @click="job.loadRules()">ลองใหม่</button>
        </div>
        <div v-else class="mt-4">
          <ConditionSwitchList v-model="job.enabled" :rules="job.catalog" :disabled="job.active" />
        </div>
      </section>

      <div class="mt-4 flex justify-end">
        <button class="product-button" :disabled="!canRun" @click="run">
          <Play :size="16" aria-hidden="true" />{{ job.starting ? 'กำลังส่งงาน…' : 'จัดตาราง' }}
        </button>
      </div>

      <div class="mt-4 space-y-4">
        <JobStatusPanel :job="job.job" :error="job.error" :stale="job.stale" @cancel="job.cancel()" @retry="run" />
        <p v-if="job.resultsError" role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-err">ตรวจผลตารางไม่สำเร็จ: {{ job.resultsError }}</p>
        <RuleResults :results="job.results" />
        <div v-if="job.job?.status === 'succeeded'" class="flex justify-end">
          <RouterLink :to="`/timetable?schedule=${job.job.scheduleId}`" class="product-button">
            ดูตารางสอน<ArrowRight :size="16" aria-hidden="true" />
          </RouterLink>
        </div>
      </div>
    </template>

    <div class="mt-8">
      <RouterLink to="/validate" class="inline-flex min-h-11 items-center gap-1 text-primary-700 hover:underline">
        <ArrowLeft :size="16" aria-hidden="true" />กลับไปตรวจสอบข้อมูล
      </RouterLink>
    </div>
  </main>
</template>

<script setup>
import { onMounted, onUnmounted, computed, ref } from 'vue'
import { api } from '../lib/api.js'
import { rowsToObjects } from '../lib/timetable.js'
import { useRoute, useRouter, RouterLink } from 'vue-router'
import {
  Play, ArrowLeft, ArrowRight, CalendarDays,
  ShieldCheck, LoaderCircle, CircleCheck,
  AlertCircle, RefreshCw, Sparkles
} from 'lucide-vue-next'

import { useDatasetStore } from '../stores/dataset.js'
import { useJobStore } from '../stores/job.js'
import ConditionSwitchList from '../components/ConditionSwitchList.vue'
import JobStatusPanel from '../components/JobStatusPanel.vue'
import RuleResults from '../components/RuleResults.vue'

const route = useRoute()
const router = useRouter()
const ds = useDatasetStore()
const job = useJobStore()
const teachers = ref([])
const groups = ref([])
const advisors = ref({})
const advisorError = ref('')
const saving = ref(false)
const homeroom = computed(() => job.enabled['class.homeroom'])
async function loadAdvisors() {
  advisorError.value = ''
  try {
    const [teacherTable, groupTable] = await Promise.all(['teacher', 'student_group'].map(
      type => api.get(`/datasets/${ds.datasetId}/cleaned/${type}`)
    ))
    const records = table => rowsToObjects({ headers: table.columns, rows: table.rows ?? [] })
    teachers.value = records(teacherTable)
    groups.value = records(groupTable)
    advisors.value = Object.fromEntries(groups.value.map(group => {
      const saved = ds.decisions.advisorMap?.[group.group_id]
      const matches = teachers.value.filter(t => t.teacher_name === group.advisor)
      return [group.group_id, saved ?? (matches.length === 1 ? matches[0].teacher_id : '')]
    }))
  } catch (e) { advisorError.value = e.message }
}

onMounted(async () => {
  await job.loadRules()
  await loadAdvisors()
  if (route.query.job) job.resume(String(route.query.job))
})

onUnmounted(() => job.stopPolling())

const hasDataset = computed(() => !!ds.datasetId)

const canRun = computed(() =>
  hasDataset.value &&
  !saving.value &&
  (!homeroom.value || (groups.value.length && groups.value.every(g => advisors.value[g.group_id]?.length))) &&
  !job.starting &&
  !job.active &&
  !job.rulesLoading &&
  !job.rulesError
)

const isWorking = computed(() =>
  job.starting || job.active
)

async function run() {
  if (!canRun.value) return
  if (homeroom.value) {
    saving.value = true
    try {
      const result = await api.put(`/datasets/${ds.datasetId}/decisions`, {
        ...ds.decisions, datasetVersion: ds.version, advisorMap: advisors.value,
      })
      ds.decisions = result.decisions
      advisorError.value = ''
    } catch (e) { advisorError.value = e.message; return }
    finally { saving.value = false }
  }
  const id = await job.start({
    datasetId: ds.datasetId,
    version: ds.version
  })

  if (id) {
    router.replace({ query: { job: id } })
  }
}
</script>

<template>
  <main class="min-h-screen -m-4 bg-[#F1F5F3] p-4 sm:-m-6 sm:p-6 lg:p-8">
    <div class="mx-auto max-w-7xl space-y-6">

      <!-- Header -->
      <header class="space-y-2">
        <div class="flex items-center gap-2 text-sm font-semibold text-emerald-700">
          <CalendarDays :size="18" />
          ขั้นตอนที่ 3 · สร้างตารางสอน
        </div>

        <h1 class="text-2xl font-bold tracking-tight text-slate-800 sm:text-3xl">
          จัดตารางสอนอัตโนมัติ
        </h1>

        <p class="max-w-2xl text-sm leading-6 text-slate-500 sm:text-base">
          กำหนดเงื่อนไขที่ต้องการ แล้วให้ระบบค้นหาตารางสอนที่สอดคล้องกับข้อมูลของคุณ
        </p>
      </header>

      <!-- No dataset -->
      <section
        v-if="!hasDataset && !route.query.job"
        class="rounded-2xl border border-amber-200 bg-white p-8 text-center shadow-sm"
      >
        <div class="mx-auto flex size-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
          <AlertCircle :size="28" />
        </div>

        <h2 class="mt-4 font-bold text-slate-800">
          ยังไม่มีชุดข้อมูลที่ตรวจสอบแล้ว
        </h2>

        <p class="mt-1 text-sm text-slate-500">
          กรุณาตรวจสอบและบันทึกชุดข้อมูลก่อนเริ่มจัดตารางสอน
        </p>

        <RouterLink
          to="/validate"
          class="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-5 font-semibold text-white transition hover:bg-emerald-700"
        >
          ไปตรวจสอบข้อมูล
          <ArrowRight :size="17" />
        </RouterLink>
      </section>

      <template v-else>

        <!-- Dataset information -->
        <section class="overflow-hidden rounded-2xl border border-emerald-100 bg-white shadow-sm">
          <div class="flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
            <div class="flex items-center gap-3">
              <div class="flex size-12 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
                <CalendarDays :size="24" />
              </div>

              <div>
                <p class="text-xs font-medium text-slate-500">
                  ชุดข้อมูลที่กำลังใช้งาน
                </p>
                <h2 class="mt-1 font-bold text-slate-800">
                  {{ ds.savedName || 'ชุดข้อมูลที่เพิ่งตรวจสอบ' }}
                </h2>
                <p class="mt-1 text-xs text-slate-400">
                  Dataset ID: {{ ds.datasetId || route.query.job || '—' }}
                </p>
              </div>
            </div>

            <span class="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700">
              <CircleCheck :size="15" />
              พร้อมจัดตาราง
            </span>
          </div>
        </section>

        <!-- Rules -->
        <section class="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div class="border-b border-slate-100 p-5 sm:p-6">
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div class="flex items-center gap-2">
                  <ShieldCheck :size="21" class="text-emerald-600" />
                  <h2 class="text-lg font-bold text-slate-800">
                    กำหนดเงื่อนไขการจัดตาราง
                  </h2>
                </div>

                <p class="mt-1 text-sm text-slate-500">
                  เลือกเงื่อนไขเพิ่มเติมที่ต้องการให้ระบบนำไปใช้
                </p>
              </div>

              <span class="rounded-lg bg-emerald-50 px-3 py-1.5 text-sm font-semibold text-emerald-700">
                เปิดอยู่ {{ job.enabledCount }} ข้อ
              </span>
            </div>

            <div class="mt-4 rounded-xl bg-slate-50 p-3 text-sm leading-6 text-slate-600">
              <ShieldCheck :size="16" class="mr-1 inline text-emerald-600" />
              เงื่อนไขพื้นฐาน เช่น ครูไม่ชนเวลา ห้องไม่ซ้อน และกลุ่มเรียนไม่ชน
              จะถูกบังคับใช้เสมอ
            </div>
          </div>

          <div class="p-5 sm:p-6">
            <div
              v-if="job.rulesLoading"
              class="flex items-center gap-3 rounded-xl bg-slate-50 p-5 text-sm text-slate-500"
            >
              <LoaderCircle class="animate-spin text-emerald-600" :size="20" />
              กำลังโหลดเงื่อนไข...
            </div>

            <div
              v-else-if="job.rulesError"
              role="alert"
              class="rounded-xl border border-red-200 bg-red-50 p-4"
            >
              <p class="text-sm text-red-700">
                {{ job.rulesError }}
              </p>
              <button
                class="mt-2 inline-flex items-center gap-2 text-sm font-semibold text-red-700 hover:underline"
                @click="job.loadRules()"
              >
                <RefreshCw :size="15" />
                โหลดเงื่อนไขอีกครั้ง
              </button>
            </div>

            <ConditionSwitchList
              v-else
              v-model="job.enabled"
              :rules="job.catalog"
              :disabled="!!job.active || job.starting"
            />
            <fieldset v-if="homeroom" class="mt-5 grid gap-3 sm:grid-cols-2" :disabled="isWorking || saving">
              <legend class="font-semibold">เลือกครูที่ปรึกษา Homeroom ให้ครบทุกกลุ่ม</legend>
              <label v-for="g in groups" :key="g.group_id" class="text-sm">
                {{ g.group_name }} ({{ g.group_id }})
                <select v-model="advisors[g.group_id]" required class="field mt-1 w-full border-2"
                  :aria-invalid="!advisors[g.group_id]?.length"
                  :class="advisors[g.group_id]?.length
                    ? 'border-emerald-600 hover:border-emerald-600 focus:border-emerald-600 focus:ring-emerald-200'
                    : 'border-red-600 hover:border-red-600 focus:border-red-600 focus:ring-red-200'">
                  <option value="">เลือกครูที่ปรึกษา</option>
                  <option v-if="Array.isArray(ds.decisions.advisorMap?.[g.group_id])" :value="ds.decisions.advisorMap[g.group_id]">ใช้ครูที่บันทึกไว้ ({{ ds.decisions.advisorMap[g.group_id].join(', ') }})</option>
                  <option v-for="t in teachers" :key="t.teacher_id" :value="t.teacher_id">{{ t.teacher_name }} ({{ t.teacher_id }})</option>
                </select>
              </label>
              <div v-if="advisorError" role="alert">{{ advisorError }} <button type="button" @click="loadAdvisors">โหลดอีกครั้ง</button></div>
            </fieldset>
          </div>
        </section>

        <!-- Start action -->
        <section class="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 sm:p-6">
          <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div class="flex items-center gap-2 text-emerald-800">
                <Sparkles :size="21" />
                <h2 class="font-bold">พร้อมเริ่มจัดตารางสอน</h2>
              </div>
              <p class="mt-1 text-sm leading-6 text-emerald-800/80">
                ระบบจะนำข้อมูลและเงื่อนไขที่เลือกไปค้นหาตารางสอน
              </p>
            </div>

            <button
              type="button"
              class="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-7 text-base font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              :disabled="!canRun"
              @click="run"
            >
              <LoaderCircle v-if="job.starting" :size="19" class="animate-spin" />
              <Play v-else :size="18" />
              {{ job.starting ? 'กำลังส่งงาน...' : 'เริ่มจัดตารางสอน' }}
            </button>
          </div>
        </section>

        <!-- Job monitor -->
        <section class="space-y-4">
          <div class="flex items-center gap-2">
            <div class="flex size-9 items-center justify-center rounded-lg bg-slate-800 text-white">
              <Sparkles :size="18" />
            </div>
            <div>
              <h2 class="font-bold text-slate-800">ติดตามการทำงานของระบบ</h2>
              <p class="text-xs text-slate-500">
                รายละเอียดการประมวลผลและสถานะงาน
              </p>
            </div>
          </div>

          <JobStatusPanel
            :job="job.job"
            :error="job.error"
            :stale="job.stale"
            @cancel="job.cancel()"
            @retry="run"
          />

          <div
            v-if="job.resultsError"
            role="alert"
            class="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700"
          >
            ตรวจผลตารางไม่สำเร็จ: {{ job.resultsError }}
          </div>

          <RuleResults :results="job.results" />

          <!-- Success -->
          <section
            v-if="job.job?.status === 'succeeded'"
            class="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm sm:p-6"
          >
            <div class="flex items-start gap-3">
              <div class="flex size-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <CircleCheck :size="24" />
              </div>

              <div class="flex-1">
                <h3 class="font-bold text-slate-800">
                  ระบบจัดตารางสอนสำเร็จแล้ว
                </h3>
                <p class="mt-1 text-sm text-slate-500">
                  สามารถเปิดดูตารางสอนที่ระบบสร้างขึ้นได้
                </p>
              </div>
            </div>

            <RouterLink
              v-if="job.job.scheduleId"
              :to="`/timetable?schedule=${job.job.scheduleId}`"
              class="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 font-semibold text-white transition hover:bg-emerald-700 sm:w-auto"
            >
              ดูตารางสอน
              <ArrowRight :size="17" />
            </RouterLink>
          </section>
        </section>
      </template>

      <!-- Footer -->
      <footer class="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-5">
        <RouterLink
          to="/validate"
          class="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm font-medium text-slate-600 transition hover:bg-white hover:text-slate-900"
        >
          <ArrowLeft :size="17" />
          กลับไปตรวจสอบข้อมูล
        </RouterLink>

        <span class="text-xs text-slate-400">
          ระบบจัดตารางสอนอัตโนมัติ
        </span>
      </footer>
    </div>
  </main>
</template>

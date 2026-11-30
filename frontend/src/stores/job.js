import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { api } from '../lib/api.js'

const TERMINAL = ['succeeded', 'failed', 'cancelled']

export const useJobStore = defineStore('job', () => {
  const catalog = ref([])
  const enabled = ref({})
  const rulesLoading = ref(false)
  const rulesError = ref('')

  const jobId = ref(null)
  const job = ref(null)
  const starting = ref(false)
  const error = ref('')
  const usedRules = ref(null)
  const results = ref(null)
  const resultsError = ref('')

  let timer = null
  let fails = 0

  async function loadRules() {
    rulesLoading.value = true
    rulesError.value = ''
    try {
      catalog.value = await api.get('/rules')
      for (const r of catalog.value) {
        if (!(r.id in enabled.value)) enabled.value[r.id] = r.status !== 'unsupported'
      }
    } catch (e) {
      rulesError.value = e.message
    } finally {
      rulesLoading.value = false
    }
  }

  const rulesPayload = () =>
    Object.fromEntries(catalog.value.map((r) => [r.id, r.status === 'unsupported' ? false : !!enabled.value[r.id]]))

  const enabledCount = computed(() => Object.values(rulesPayload()).filter(Boolean).length)
  const active = computed(() => job.value && ['queued', 'running'].includes(job.value.status))
  const stale = computed(() => !!usedRules.value && JSON.stringify(rulesPayload()) !== usedRules.value)

  function stopPolling() {
    clearTimeout(timer)
    timer = null
  }

  async function tick() {
    try {
      const j = await api.get(`/solve-jobs/${jobId.value}`)
      fails = 0
      job.value = j
      if (TERMINAL.includes(j.status)) {
        stopPolling()
        if (j.status === 'succeeded') await loadResults(j.scheduleId)
        return
      }
    } catch (e) {
      fails++
      if (fails >= 3 || e.status === 404 || e.status === 401) {
        stopPolling()
        error.value = e.message
        return
      }
    }
    timer = setTimeout(tick, 1500)
  }

  async function loadResults(scheduleId) {
    resultsError.value = ''
    try {
      results.value = await api.post(`/schedules/${scheduleId}/validate`, {})
    } catch (e) {
      resultsError.value = e.message
    }
  }

  function reset() {
    stopPolling()
    job.value = null; error.value = ''; results.value = null; resultsError.value = ''
  }

  async function start({ datasetId, version }) {
    if (starting.value || active.value) return null
    reset()
    starting.value = true
    try {
      const payload = rulesPayload()
      const res = await api.post(
        '/solve-jobs',
        { datasetId, datasetVersion: version, rules: payload },
        { 'Idempotency-Key': crypto.randomUUID() },
      )
      usedRules.value = JSON.stringify(payload)
      jobId.value = res.jobId
      job.value = { status: res.status || 'queued', elapsedSeconds: 0 }
      fails = 0
      tick()
      return res.jobId
    } catch (e) {
      error.value = e.message
      return null
    } finally {
      starting.value = false
    }
  }

  function resume(id) {
    reset()
    jobId.value = id
    job.value = { status: 'queued', elapsedSeconds: 0 }
    fails = 0
    tick()
  }

  async function cancel() {
    try {
      await api.post(`/solve-jobs/${jobId.value}/cancel`, {})
      stopPolling()
      tick()
    } catch (e) {
      error.value = e.message
    }
  }

  return {
    catalog, enabled, rulesLoading, rulesError, jobId, job, starting, error, results, resultsError,
    enabledCount, active, stale, loadRules, start, resume, cancel, reset, stopPolling,
  }
})
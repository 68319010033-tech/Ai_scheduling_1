import { defineStore } from 'pinia'
import { ref, reactive, computed, watch } from 'vue'
import { api } from '../lib/api.js'
import { parseFile } from '../lib/parseFile.js'
import { TYPES, guessType } from '../lib/detectFileType.js'

const DRAFT_KEY = 'timetable-draft-v1'
function loadDraft() {
    try {
        const d = JSON.parse(localStorage.getItem(DRAFT_KEY))
        return Array.isArray(d?.items) ? d.items : []
    } catch { return [] }
}

export const useDatasetStore = defineStore('dataset', () => {
    const items = ref(loadDraft())
    const errors = ref([])
    const datasetId = ref(null)
    const version = ref(null)
    const savedName = ref('')
    const cleansing = ref([])
    const issues = ref([])
    const validated = ref(false)
    const dirty = ref(false)
    const busy = ref(false)
    const sysError = ref('')
    const draftMsg = ref('')
    const history = reactive({})
    const decisions = ref({})

    // ---------- ฉบับร่างในเครื่อง ----------
    let timer
    function saveDraft() {
        try {
            localStorage.setItem(DRAFT_KEY, JSON.stringify({ items: items.value }))
            draftMsg.value = 'บันทึกฉบับร่างในเครื่องแล้ว'
        } catch {
            draftMsg.value = 'พื้นที่เก็บฉบับร่างเต็ม ข้อมูลที่แก้ยังอยู่ในหน้านี้ แต่จะหายเมื่อรีเฟรช'
        }
    }
    watch(items, () => { clearTimeout(timer); timer = setTimeout(saveDraft, 800) }, { deep: true })

    // ---------- อัปโหลด ----------
    function resetCheck() {
        decisions.value = {}
        datasetId.value = null; savedName.value = ''; validated.value = false; dirty.value = false
        issues.value = []; cleansing.value = []; sysError.value = ''
    }

    async function addFiles(files) {
        for (const file of files) {
            const res = await parseFile(file)
            errors.value.push(...res.errors)
            for (const it of res.items) {
                const guess = guessType(it.headers)
                items.value.push({ id: crypto.randomUUID(), ...it, guess, type: guess.status === 'unknown' ? '' : guess.type, changed: false })
            }
        }
        resetCheck()
    }
    const setType = (id, type) => { items.value.find((i) => i.id === id).type = type; resetCheck() }
    const remove = (id) => { items.value = items.value.filter((i) => i.id !== id); resetCheck() }
    const clearErrors = () => { errors.value = [] }

    // ---------- แก้ข้อมูล ----------
    function snapshot(it) {
        const h = (history[it.id] ||= [])
        h.push(JSON.stringify(it.rows))
        if (h.length > 20) h.shift()
    }
    function touch(it) { it.changed = true; dirty.value = true }
    function setCell(it, r, c, v) {
        if (it.rows[r][c] === v) return
        snapshot(it); it.rows[r][c] = v; touch(it)
    }
    function addRow(it) { snapshot(it); it.rows.push(it.headers.map(() => '')); touch(it) }
    function removeRow(it, r) { snapshot(it); it.rows.splice(r, 1); touch(it) }
    const canUndo = (it) => (history[it.id]?.length || 0) > 0
    function undo(it) {
        const snap = history[it.id]?.pop()
        if (snap) { it.rows = JSON.parse(snap); touch(it) }
    }

    // ---------- ตรวจกับ backend ----------
    const payload = () => ({
        files: items.value.map(({ type, sourceName, sheet, headers, rows }) => ({ type, sourceName, sheet, headers, rows })),
    })

    async function check() {
        if (busy.value) return
        busy.value = true
        sysError.value = ''
        try {
            let res
            if (!datasetId.value) {
                res = await api.post('/datasets/import', payload())
                datasetId.value = res.datasetId
            } else {
                for (const it of items.value.filter((i) => i.changed)) {
                    const r = await api.put(`/datasets/${datasetId.value}/tables/${it.type}`, { columns: it.headers, rows: it.rows })
                    version.value = r.version
                }
                res = await api.post(`/datasets/${datasetId.value}/validate`, {})
            }
            items.value.forEach((i) => { i.changed = false })
            version.value = res.version ?? version.value
            if (res.cleansing) cleansing.value = res.cleansing
            issues.value = res.issues || []
            validated.value = true
            dirty.value = false
        } catch (e) {
            sysError.value = e.message
        } finally {
            busy.value = false
        }
    }

    async function save(name) {
        const r = await api.post(`/datasets/${datasetId.value}/save`, { name })
        savedName.value = name
        return r
    }

    async function reopen(id) {
        const data = await api.get(`/datasets/${id}`)
        const restored = data.files.map(file => ({
            ...file, rows: file.rows ?? [], id: crypto.randomUUID(), guess: guessType(file.headers), changed: false,
        }))
        resetCheck()
        items.value = restored
        datasetId.value = data.datasetId
        version.value = data.version
        savedName.value = data.name
        issues.value = data.issues
        cleansing.value = data.cleansing
        decisions.value = data.decisions
        validated.value = true
    }

    // ---------- ค่าที่คำนวณ ----------
    const counts = computed(() => Object.fromEntries(TYPES.map((t) => [t, items.value.filter((i) => i.type === t).length])))
    const missing = computed(() => TYPES.filter((t) => counts.value[t] === 0))
    const duplicates = computed(() => TYPES.filter((t) => counts.value[t] > 1))
    const loaded = computed(() => TYPES.length - missing.value.length)
    const ready = computed(() => missing.value.length === 0 && duplicates.value.length === 0 && items.value.every((i) => i.type))
    const errorCount = computed(() => issues.value.filter((i) => i.severity === 'block').length)
    const warnCount = computed(() => issues.value.filter((i) => i.severity === 'warn').length)
    const state = computed(() =>
        busy.value ? 'checking' : !validated.value ? 'empty' : dirty.value ? 'pending' : errorCount.value ? 'error' : 'passed')

    return {
        items, errors, datasetId, savedName, version, cleansing, issues, validated, dirty, busy, sysError, draftMsg,
        addFiles, setType, remove, clearErrors, setCell, addRow, removeRow, undo, canUndo, check, save, reopen, decisions,
        counts, missing, duplicates, loaded, ready, errorCount, warnCount, state,
    }
})

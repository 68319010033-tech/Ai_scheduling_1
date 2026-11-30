    import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { parseFile } from '../lib/parseFile.js'
import { TYPES, guessType } from '../lib/detectFileType.js'

export const useDatasetStore = defineStore('dataset', () => {
  const items = ref([])
  const errors = ref([])

  async function addFiles(files) {
    for (const file of files) {
      const res = await parseFile(file)
      errors.value.push(...res.errors)
      for (const it of res.items) {
        const guess = guessType(it.headers)
        items.value.push({
          id: crypto.randomUUID(),
          ...it,
          guess,
          type: guess.status === 'unknown' ? '' : guess.type,
        })
      }
    }
  }

  const setType = (id, type) => { items.value.find((i) => i.id === id).type = type }
  const remove = (id) => { items.value = items.value.filter((i) => i.id !== id) }
  const clearErrors = () => { errors.value = [] }

  const counts = computed(() =>
    Object.fromEntries(TYPES.map((t) => [t, items.value.filter((i) => i.type === t).length])))
  const missing = computed(() => TYPES.filter((t) => counts.value[t] === 0))
  const duplicates = computed(() => TYPES.filter((t) => counts.value[t] > 1))
  const loaded = computed(() => TYPES.length - missing.value.length)
  const ready = computed(() =>
    missing.value.length === 0 && duplicates.value.length === 0 && items.value.every((i) => i.type))

  return { items, errors, addFiles, setType, remove, clearErrors, counts, missing, duplicates, loaded, ready }
})
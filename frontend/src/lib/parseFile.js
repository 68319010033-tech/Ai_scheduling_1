import Papa from 'papaparse'

export const MAX_FILE_BYTES = 20 * 1024 * 1024

async function decodeText(file) {
  const buf = await file.arrayBuffer()
  let text = new TextDecoder('utf-8').decode(buf)
  if (text.includes('\uFFFD')) text = new TextDecoder('windows-874').decode(buf)
  return text.replace(/^\uFEFF/, '')
}

function toItem(sourceName, sheet, aoa) {
  const rows = aoa.filter((r) => r.some((c) => String(c ?? '').trim() !== ''))
  if (!rows.length) return { error: `${sourceName}${sheet ? ` (ชีต ${sheet})` : ''}: ไฟล์ว่าง` }
  const headers = rows[0].map((c) => String(c ?? ''))
  if (!headers.some((h) => h.trim())) {
    return { error: `${sourceName}${sheet ? ` (ชีต ${sheet})` : ''}: ไม่พบแถวหัวคอลัมน์` }
  }
  return {
    item: {
      sourceName, sheet,
      headers,
      rows: rows.slice(1).map((r) => headers.map((_, i) => String(r[i] ?? ''))),
    },
  }
}

// คืน { items:[...], errors:[...] } · Excel หลายชีต = หลายรายการ
export async function parseFile(file) {
  const out = { items: [], errors: [] }
  const name = file.name
  const ext = name.split('.').pop().toLowerCase()

  if (file.size > MAX_FILE_BYTES) {
    out.errors.push(`${name}: ไฟล์ใหญ่เกิน 20 MB`)
    return out
  }
  try {
    if (ext === 'csv') {
      const text = await decodeText(file)
      const { data } = Papa.parse(text, { skipEmptyLines: 'greedy' })
      const r = toItem(name, null, data)
      r.error ? out.errors.push(r.error) : out.items.push(r.item)
    } else if (ext === 'xlsx' || ext === 'xls') {
      const XLSX = await import('xlsx')
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' })
      for (const sheet of wb.SheetNames) {
        const aoa = XLSX.utils.sheet_to_json(wb.Sheets[sheet], { header: 1, raw: false, defval: '' })
        const r = toItem(name, sheet, aoa)
        r.error ? out.errors.push(r.error) : out.items.push(r.item)
      }
    } else {
      out.errors.push(`${name}: รองรับเฉพาะไฟล์ .csv และ .xlsx`)
    }
  } catch {
    out.errors.push(`${name}: อ่านไฟล์ไม่สำเร็จ`)
  }
  return out
}
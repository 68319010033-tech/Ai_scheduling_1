
import Papa from 'papaparse'

export const MAX_FILE_BYTES = 20 * 1024 * 1024

function fileLabel(sourceName, sheet) {
  return `${sourceName}${sheet ? ` (ชีต ${sheet})` : ''}`
}

async function decodeText(file) {
  const buffer = await file.arrayBuffer()
  let text = new TextDecoder('utf-8').decode(buffer)

  // หากพบอักขระทดแทน ให้ลองอ่านด้วย Windows-874
  if (text.includes('\uFFFD')) {
    try {
      text = new TextDecoder('windows-874').decode(buffer)
    } catch {
      throw new Error('ไม่สามารถอ่านรหัสภาษาไทยของไฟล์ CSV ได้')
    }
  }

  return text.replace(/^\uFEFF/, '')
}

function normalizeHeader(header) {
  return String(header ?? '')
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_')
}

function toItem(sourceName, sheet, aoa) {
  const label = fileLabel(sourceName, sheet)

  const rows = aoa.filter((row) =>
    Array.isArray(row) &&
    row.some((cell) => String(cell ?? '').trim() !== '')
  )

  if (!rows.length) {
    return { error: `${label}: ไม่พบข้อมูลในไฟล์` }
  }

  const headers = rows[0].map((cell) => String(cell ?? '').trim())

  if (!headers.some(Boolean)) {
    return { error: `${label}: ไม่พบแถวหัวคอลัมน์` }
  }

  const blankColumns = headers
    .map((header, index) => !header ? index + 1 : null)
    .filter((index) => index !== null)

  if (blankColumns.length) {
    return {
      error: `${label}: พบหัวคอลัมน์ว่างในตำแหน่ง ${blankColumns.join(', ')}`,
    }
  }

  const normalized = headers.map(normalizeHeader)
  const seen = new Set()
  const duplicates = new Set()

  for (const header of normalized) {
    if (seen.has(header)) duplicates.add(header)
    seen.add(header)
  }

  if (duplicates.size) {
    return {
      error: `${label}: พบชื่อหัวคอลัมน์ซ้ำ (${[...duplicates].join(', ')})`,
    }
  }

  return {
    item: {
      sourceName,
      sheet: sheet || null,
      headers,
      rows: rows.slice(1).map((row) =>
        headers.map((_, index) => String(row[index] ?? ''))
      ),
    },
  }
}

// คืนค่า { items: [...], errors: [...] }
// Excel หลายชีตจะถูกแยกเป็นหลายรายการ
export async function parseFile(file) {
  const out = { items: [], errors: [] }
  const name = file?.name || 'ไฟล์ไม่มีชื่อ'
  const ext = name.includes('.') ? name.split('.').pop().toLowerCase() : ''

  if (!file || !['csv', 'xlsx', 'xls'].includes(ext)) {
    out.errors.push(`${name}: รองรับเฉพาะไฟล์ .csv, .xlsx และ .xls`)
    return out
  }

  if (file.size === 0) {
    out.errors.push(`${name}: ไฟล์ไม่มีข้อมูล`)
    return out
  }

  if (file.size > MAX_FILE_BYTES) {
    out.errors.push(`${name}: ไฟล์ใหญ่เกิน 20 MB`)
    return out
  }

  try {
    if (ext === 'csv') {
      const text = await decodeText(file)
      const result = Papa.parse(text, {
        skipEmptyLines: 'greedy',
        dynamicTyping: false,
      })

      if (result.errors?.length) {
        const firstError = result.errors[0]
        out.errors.push(
          `${name}: พบปัญหาในการอ่าน CSV แถวที่ ${(firstError.row ?? 0) + 1} (${firstError.message})`
        )
      }

      const parsed = toItem(name, null, result.data)
      if (parsed.error) out.errors.push(parsed.error)
      else out.items.push(parsed.item)

      return out
    }

    const XLSX = await import('xlsx')
    const workbook = XLSX.read(await file.arrayBuffer(), {
      type: 'array',
      cellDates: false,
    })

    if (!workbook.SheetNames?.length) {
      out.errors.push(`${name}: ไม่พบชีตในไฟล์ Excel`)
      return out
    }

    for (const sheetName of workbook.SheetNames) {
      try {
        const sheet = workbook.Sheets[sheetName]

        if (!sheet) {
          out.errors.push(`${fileLabel(name, sheetName)}: ไม่สามารถอ่านชีตได้`)
          continue
        }

        const aoa = XLSX.utils.sheet_to_json(sheet, {
          header: 1,
          raw: false,
          defval: '',
          blankrows: false,
        })

        const parsed = toItem(name, sheetName, aoa)

        if (parsed.error) out.errors.push(parsed.error)
        else out.items.push(parsed.item)
      } catch {
        out.errors.push(`${fileLabel(name, sheetName)}: อ่านชีตไม่สำเร็จ`)
      }
    }
  } catch (error) {
    out.errors.push(
      `${name}: อ่านไฟล์ไม่สำเร็จ${error?.message ? ` (${error.message})` : ''}`
    )
  }

  return out
}

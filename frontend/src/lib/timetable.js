// ตรรกะตารางสอน (ไม่พึ่ง Vue) · วัน/คาบ/เวลา อ่านจาก timeslot เท่านั้น ห้ามฝังตายตัว
import { normalizeHeader } from './detectFileType.js'

// ชื่อวันสำหรับ "แสดงผล" เท่านั้น · ไม่รู้จัก = แสดงค่าจากไฟล์ตามเดิม
const DAY_TH = {
  MON: 'จันทร์', TUE: 'อังคาร', WED: 'พุธ', THU: 'พฤหัสบดี', FRI: 'ศุกร์', SAT: 'เสาร์', SUN: 'อาทิตย์',
}
export const dayLabel = (d) => DAY_TH[String(d).trim().toUpperCase()] || String(d)

export function fmtTime(s) {
  const m = String(s ?? '').match(/^(\d{1,2})[:.](\d{2})/)
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : String(s ?? '')
}

/** แถวของตาราง (headers + rows แบบอาร์เรย์) → อาร์เรย์ของ object ที่คีย์เป็นหัวคอลัมน์มาตรฐาน */
export function rowsToObjects(item) {
  if (!item) return []
  const keys = item.headers.map(normalizeHeader)
  return item.rows.map((r) => Object.fromEntries(keys.map((k, i) => [k, String(r[i] ?? '').trim()])))
}

/** สร้างกริดจาก timeslot · breakPeriods ระบุเองได้ (เช่นจาก backend) ไม่ระบุ = เดาจากคาบที่ไม่มีงานเลย */
export function buildGrid(timeslots, events = [], breakPeriods = null, visibleEvents = events) {
  const allNum = timeslots.every((t) => Number.isFinite(Number(t.timeslot_id)))
  const rows = allNum ? [...timeslots].sort((a, b) => Number(a.timeslot_id) - Number(b.timeslot_id)) : timeslots
  const days = []
  for (const t of rows) if (!days.includes(t.day)) days.push(t.day)
  const occupiedSlots = new Set(visibleEvents.map(e => String(e.timeslot_id)))
  const occupiedPeriods = new Set(rows.filter(t => occupiedSlots.has(String(t.timeslot_id))).map(t => Number(t.period)))
  const periods = [...new Set(rows.map((t) => Number(t.period)))].filter(p => ![11, 12].includes(p) || occupiedPeriods.has(p)).filter(Number.isFinite).sort((a, b) => a - b)

  const slot = new Map()    // timeslot_id → { dayIdx, periodIdx, period }
  const times = new Map()   // period → { start, end }
  for (const t of rows) {
    const periodIdx = periods.indexOf(Number(t.period))
    if (periodIdx < 0) continue
    slot.set(t.timeslot_id, { dayIdx: days.indexOf(t.day), periodIdx, period: Number(t.period) })
    if (!times.has(Number(t.period))) times.set(Number(t.period), { start: t.start, end: t.end })
  }

  let breaks, inferred = false
  if (Array.isArray(breakPeriods)) breaks = new Set(breakPeriods.map(Number))
  else {
    // เดา: คาบที่ไม่มีเหตุการณ์เลยทั้งตาราง (ใช้ได้เมื่อมีเหตุการณ์แล้วเท่านั้น)
    const used = new Set(events.map((e) => slot.get(e.timeslot_id)?.period).filter((p) => p !== undefined))
    breaks = new Set(events.length ? periods.filter((p) => !used.has(p)) : [])
    inferred = true
  }
  return { days, periods, slot, times, breaks, breaksInferred: inferred }
}

/** ผู้เกี่ยวข้องของเหตุการณ์ · เรียนร่วม = event เดียวหลาย group_ids */
const groupsOf = (e) => (Array.isArray(e.group_ids) && e.group_ids.length ? e.group_ids : e.group_id ? [e.group_id] : []).map(String)

export function matchesEntity(e, mode, id) {
  if (mode === 'group') return groupsOf(e).includes(String(id))
  if (mode === 'teacher') return String(e.teacher_id) === String(id)
  return e.room_id != null && String(e.room_id) === String(id)
}

/** เลือกเหตุการณ์ตามมุมมอง แล้วรวมคาบติดกันของเหตุการณ์เดียวกันเป็นบล็อก */
export function buildBlocks(events, mode, id, grid) {
  const mine = events.filter(e => grid.slot.has(e.timeslot_id) && matchesEntity(e, mode, id))
  const pos = (e) => grid.slot.get(e.timeslot_id)
  mine.sort((a, b) => pos(a).dayIdx - pos(b).dayIdx || pos(a).periodIdx - pos(b).periodIdx)

  const sig = (e) => JSON.stringify([e.subject_id, e.teacher_id, e.room_id ?? null])
  const blocks = []
  for (const e of mine) {
    const p = pos(e)
    const last = blocks[blocks.length - 1]
    if (last && last.dayIdx === p.dayIdx && last.sig === sig(e) && last.startIdx + last.span === p.periodIdx && grid.periods[p.periodIdx - 1] + 1 === p.period) {
      last.span += 1
      last.events.push(e)
      last.group_ids = [...new Set([...last.group_ids, ...groupsOf(e)])]
    } else {
      blocks.push({
        key: e.eventId ?? `${e.timeslot_id}-${e.subject_id}`, sig: sig(e), dayIdx: p.dayIdx, startIdx: p.periodIdx, span: 1,
        subject_id: e.subject_id, kind: e.kind, teacher_id: e.teacher_id, room_id: e.room_id ?? null, group_ids: groupsOf(e), events: [e],
      })
    }
  }
  return blocks
}

/** จัดแถวของหนึ่งวันเป็นรายการช่อง (block / empty / break) สำหรับวาดด้วย colspan·rowspan */
export function layoutDay(blocks, grid, dayIdx) {
  const cells = []
  const byStart = new Map()
  for (const b of blocks) if (b.dayIdx === dayIdx) {
    if (!byStart.has(b.startIdx)) byStart.set(b.startIdx, [])
    byStart.get(b.startIdx).push(b)
  }
  let i = 0
  while (i < grid.periods.length) {
    const period = grid.periods[i]
    if (grid.breaks.has(period)) { cells.push({ type: 'break', period, first: dayIdx === 0 }); i++; continue }
    const here = byStart.get(i)
    if (here) {
      // มีมากกว่า 1 บล็อกเริ่มช่องเดียวกัน = ชน (ไม่ใช่เรียนร่วม เพราะเรียนร่วมเป็น event เดียว)
      const main = here[0]
      cells.push({ type: 'block', block: main, span: main.span, overlap: here.length > 1 })
      i += main.span
    } else { cells.push({ type: 'empty', period }); i++ }
  }
  return cells
}

/** สีวิชา: hue = round(i × 137.508 mod 360) โดย i = ลำดับรหัสวิชาที่เรียงแล้ว */
export function subjectHues(subjectIds) {
  const sorted = [...new Set(subjectIds.map(String))].sort()
  return new Map(sorted.map((s, i) => [s, Math.round((i * 137.508) % 360)]))
}
export const blockStyle = (hue) => hue === undefined ? {} : ({
  color: `hsl(${hue} 55% 20%)`, background: `hsl(${hue} 76% 90%)`, borderColor: `hsl(${hue} 52% 64%)`,
})

/** ช่วงเวลาของบล็อก: เริ่มคาบแรก–จบคาบสุดท้าย */
export function blockTime(block, grid) {
  const a = grid.times.get(grid.periods[block.startIdx])
  const b = grid.times.get(grid.periods[block.startIdx + block.span - 1])
  return { start: fmtTime(a?.start), end: fmtTime(b?.end) }
}

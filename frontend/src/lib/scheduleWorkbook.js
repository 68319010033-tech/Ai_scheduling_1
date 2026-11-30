import ExcelJS from 'exceljs'
import { rowsToObjects, buildGrid, buildBlocks, dayLabel, fmtTime } from './timetable.js'

export function scheduleWorkbook(items, schedule, decisions = {}) {
  const table = type => rowsToObjects(items.find(i => i.type === type))
  const lookup = (type, key) => new Map(table(type).map(row => [row[key], row]))
  const groups = lookup('student_group', 'group_id')
  const teachers = lookup('teacher', 'teacher_id')
  const rooms = lookup('room', 'room_id')
  const subjects = lookup('subject', 'subject_id')
  const slots = table('timeslot')
  if (!slots.length) throw new Error('ไม่พบข้อมูลวันและเวลาของชุดข้อมูลนี้')
  const events = schedule.events
  const workbook = new ExcelJS.Workbook()
  const groupIds = new Set(events.flatMap(e => e.group_ids || []))
  for (const id of groupIds) {
    const group = groups.get(id)
    const mine = events.filter(e => e.group_ids.includes(id))
    const grid = buildGrid(slots, events, schedule.breakPeriods, mine)
    const blocks = buildBlocks(events, 'group', id, grid)
    const label = group?.group_name || id
    const sheet = workbook.addWorksheet(`กลุ่ม ${workbook.worksheets.length + 1} ${id}`.replace(/[\\/*?:\[\]']/g, '-').slice(0,31), {
      pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 1 },
    })
    const width = Math.max(9, grid.periods.length + 1)
    for (let c = 1; c <= width; c++) sheet.getColumn(c).width = c === 1 ? 16 : 15
    function cell(row, start, end, value, heading = false) {
      if (end > start) sheet.mergeCells(row, start, row, end)
      const target = sheet.getCell(row, start)
      target.value = value
      target.font = { name: 'Tahoma', size: 10, bold: heading }
      target.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true }
      const edge = { style: 'thin', color: { argb: 'FF555555' } }
      target.border = { top: edge, left: edge, right: edge, bottom: edge }
      if (heading) target.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE9EFEC' } }
    }
    const meta = ['ตารางเรียน', label, 'รหัสกลุ่ม ' + id]
    const advisor = decisions.advisorMap?.[id]
    const advisorName = advisor ? [advisor].flat().map(t => teachers.get(t)?.teacher_name || t).join(', ') : group?.advisor
    if (advisorName) meta.push('ครูที่ปรึกษา ' + advisorName)
    if (group?.student_count) meta.push('จำนวนนักเรียน ' + group.student_count + ' คน')
    meta.forEach((v,i) => cell(i+1, 1, 3, v, i === 0))
    const header = (r, code, name, th, pr, cr, hrs, bold) => {
      cell(r,4,4,code,bold); cell(r,5,width-4,name,bold)
      ;[th,pr,cr,hrs].forEach((v,i) => cell(r,width-3+i,width-3+i,v,bold))
    }
    header(1,'รหัสวิชา','ชื่อวิชา','ทฤษฎี','ปฏิบัติ','หน่วยกิต','คาบ/สัปดาห์',true)
    const counts = new Map()
    for (const e of mine) counts.set(e.subject_id,(counts.get(e.subject_id) || 0)+1)
    const totals = [0,0,0,0]
    let row = 2
    for (const [code,count] of [...counts].sort(([a],[b]) => a.localeCompare(b))) {
      const s = subjects.get(code)
      const values = [s?.theory,s?.practice,s?.credit].map(v => v == null || v === '' ? '' : Number(v))
      values.push(count)
      values.forEach((v,i) => { totals[i] += Number(v) })
      header(row++,code,s?.subject_name || code,...values,false)
    }
    header(row,'','รวม',...totals,true)
    for (let r=1;r<=Math.max(row,meta.length);r++) sheet.getRow(r).height = 30
    row = Math.max(row,meta.length)+2
    cell(row,1,1,'วัน / คาบ',true); cell(row+1,1,1,'เวลา',true)
    grid.periods.forEach((period,i) => {
      const time = grid.times.get(period)
      cell(row,i+2,i+2,period,true)
      cell(row+1,i+2,i+2,fmtTime(time.start)+'–'+fmtTime(time.end),true)
    })
    row += 2
    grid.days.forEach((day,dayIdx) => {
      sheet.getRow(row).height = 68
      cell(row,1,1,dayLabel(day),true)
      const byStart = new Map(blocks.filter(b => b.dayIdx === dayIdx).map(b => [b.startIdx,b]))
      for (let i=0;i<grid.periods.length;) {
        const b = byStart.get(i)
        const span = b?.span || 1
        const room = b && (rooms.get(b.room_id)?.room_name || b.room_id)
        const value = b ? [b.subject_id,teachers.get(b.teacher_id)?.teacher_name || b.teacher_id,room ? '['+room+']' : 'ไม่ใช้ห้อง'].join('\n')
          : grid.breaks.has(grid.periods[i]) ? 'พัก' : ''
        cell(row,i+2,i+1+span,value)
        i += span
      }
      row++
    })
  }
  if (!workbook.worksheets.length) throw new Error('ไม่มีตารางกลุ่มเรียนสำหรับส่งออก')
  return workbook
}

import express from 'express';
import { validateExportFormat } from '../middleware/params.js';
import { assertOwner } from '../lib/ownership.js';
import { validateRows } from '../lib/validator/index.js';
import { toOutputCsv } from '../lib/export/index.js';
import { AppError } from '../errors.js';
import { RULES_CONFIG } from '../rules.config.js';

// 1 event = 1 คาบ (เรียนร่วม = หลาย group_ids) → 1 แถวต่อกลุ่ม ตามสัญญา output.csv
export const eventsToRows = (events) =>
  events
    .flatMap((e) => e.group_ids.map((g) => ({ kind: e.kind, group_id: g, timeslot_id: e.timeslot_id, subject_id: e.subject_id, teacher_id: e.teacher_id, room_id: e.room_id ?? '' })))
    .sort((a, b) => a.group_id.localeCompare(b.group_id) || Number(a.timeslot_id) - Number(b.timeslot_id));

export function scheduleRoutes({ adapter }) {
  const r = express.Router();

  const load = async (req) => {
    const s = assertOwner(req, await adapter.get(`schedules/${req.params.id}`), 'ตารางสอน');
    return { ...s, events: s.events ?? [] }; // RTDB: อาร์เรย์ว่างไม่ถูกเก็บ
  };

  // GET /schedules — รายการตารางที่บันทึกไว้ (saved=true)
  r.get('/', async (req, res) => {
    const all = (await adapter.get('schedules')) ?? {};
    const result = [];
    for (const [id, s] of Object.entries(all)) {
      if (!s || s.ownerId !== req.user.id || !s.saved) continue;
      result.push({
        scheduleId: id,
        name: s.name ?? null,
        datasetId: s.datasetId,
        createdAt: s.createdAt,
        eventCount: (s.events ?? []).length,
      });
    }
    result.sort((a, b) => b.createdAt - a.createdAt);
    res.json(result);
  });

  // GET /schedules/:id
  r.get('/:id', async (req, res) => {
    const s = await load(req);
    res.json({ scheduleId: req.params.id, datasetId: s.datasetId, events: s.events });
  });

  // POST /schedules/:id/validate
  r.post('/:id/validate', async (req, res) => {
    const s = await load(req);
    const ds = await adapter.get(`datasets/${s.datasetId}`);
    if (!ds) throw new AppError('NOT_FOUND', 'ไม่พบชุดข้อมูลของตารางนี้');
    const rules = s.rules ?? Object.fromEntries((s.enabledRuleIds ?? []).map(id => [id, true]));
    res.json(validateRows(eventsToRows(s.events), ds.tables, RULES_CONFIG, rules, ds.decisions ?? {}, s.roomPolicy));
  });

  // POST /schedules/:id/save — บันทึก + ตั้งชื่อตาราง
  r.post('/:id/save', async (req, res) => {
    const s = await load(req);
    const { name } = req.body ?? {};
    if (typeof name !== 'string' || !name.trim()) {
      throw new AppError('SCHEMA_INVALID', 'ต้องระบุชื่อตาราง', [{ field: 'name', message: 'ชื่อต้องไม่ว่าง' }]);
    }
    const trimmed = name.trim().slice(0, 80);
    await adapter.update(`schedules/${req.params.id}`, { saved: true, name: trimmed });
    res.json({ scheduleId: req.params.id, name: trimmed });
  });

  // GET /schedules/:id/export?format=csv|report
  r.get('/:id/export', validateExportFormat, async (req, res) => {
    const s = await load(req);
    const rows = eventsToRows(s.events);

    if (req.query.format === 'report') {
      // สร้าง report.md เบื้องต้น
      const ds = await adapter.get(`datasets/${s.datasetId}`);
      const report = buildReport(s, rows, ds);
      res.type('text/markdown; charset=utf-8').attachment('report.md').send(report);
      return;
    }
    // format=csv (default)
    res.type('text/csv; charset=utf-8').attachment('output.csv').send(toOutputCsv(rows));
  });

  return r;
}

// สร้าง report.md จากผล solver
function buildReport(schedule, rows, ds) {
  const lines = [];
  lines.push(`# รายงานตารางสอน`);
  lines.push(`\n**ชุดข้อมูล:** ${ds?.name ?? schedule.datasetId}`);
  lines.push(`**สร้างเมื่อ:** ${new Date(schedule.createdAt).toLocaleString('th-TH')}`);
  lines.push(`**จำนวนคาบทั้งหมด:** ${rows.length} คาบ`);

  // สรุปตามกลุ่ม
  const byGroup = {};
  for (const r of rows) {
    byGroup[r.group_id] = (byGroup[r.group_id] ?? 0) + 1;
  }
  lines.push(`\n## ภาระต่อกลุ่ม\n`);
  lines.push('| กลุ่ม | คาบ/สัปดาห์ |');
  lines.push('|---|---|');
  for (const [g, n] of Object.entries(byGroup).sort()) {
    lines.push(`| ${g} | ${n} |`);
  }

  // decisions ที่บันทึกไว้
  const shared = ds?.decisions?.shared ?? {};
  const sharedSubjects = Object.entries(shared).filter(([, sets]) => Array.isArray(sets) && sets.length > 0);
  if (sharedSubjects.length) {
    lines.push(`\n## วิชาที่กำหนดให้เรียนร่วม\n`);
    for (const [sid, sets] of sharedSubjects) {
      lines.push(`- **${sid}**: ${sets.map((s) => s.join('+') ).join(', ')}`);
    }
  }

  // สรุปการล้างข้อมูล
  const cleansing = ds?.cleansing ?? [];
  if (cleansing.length) {
    lines.push(`\n## สรุปการล้างข้อมูล (${cleansing.length} รายการ)\n`);
    lines.push('| ไฟล์ | แถว | คอลัมน์ | การดำเนินการ | ที่มา |');
    lines.push('|---|---|---|---|---|');
    for (const c of cleansing.slice(0, 50)) {
      lines.push(`| ${c.file} | ${c.row} | ${c.column ?? '-'} | ${c.action} | ${c.source} |`);
    }
    if (cleansing.length > 50) lines.push(`\n_(แสดง 50 จาก ${cleansing.length} รายการ)_`);
  }

  return lines.join('\n') + '\n';
}

import express from 'express';
import { validateExportFormat } from '../middleware/params.js';
import { notImplemented as ni } from './stub.js';
import { assertOwner } from '../lib/ownership.js';
import { validateRows } from '../lib/validator/index.js';
import { toOutputCsv } from '../lib/export/index.js';
import { AppError } from '../errors.js';
import { RULES_CONFIG } from '../rules.config.js';

// 1 event = 1 คาบ (เรียนร่วม = หลาย group_ids) → 1 แถวต่อกลุ่ม ตามสัญญา output.csv
export const eventsToRows = (events) =>
  events
    .flatMap((e) => e.group_ids.map((g) => ({ group_id: g, timeslot_id: e.timeslot_id, subject_id: e.subject_id, teacher_id: e.teacher_id, room_id: e.room_id ?? '' })))
    .sort((a, b) => a.group_id.localeCompare(b.group_id) || Number(a.timeslot_id) - Number(b.timeslot_id));

export function scheduleRoutes({ adapter }) {
  const r = express.Router();
  const load = async (req) => {
    const s = assertOwner(req, await adapter.get(`schedules/${req.params.id}`), 'ตารางสอน');
    return { ...s, events: s.events ?? [] }; // RTDB: อาร์เรย์ว่างไม่ถูกเก็บ
  };

  r.get('/', ni('schedules/list'));
  r.get('/:id', async (req, res) => {
    const s = await load(req);
    res.json({ scheduleId: req.params.id, datasetId: s.datasetId, events: s.events });
  });
  r.post('/:id/validate', async (req, res) => {
    const s = await load(req);
    const ds = await adapter.get(`datasets/${s.datasetId}`);
    if (!ds) throw new AppError('NOT_FOUND', 'ไม่พบชุดข้อมูลของตารางนี้');
    res.json(validateRows(eventsToRows(s.events), ds.tables, RULES_CONFIG.base));
  });
  r.post('/:id/save', ni('schedules/save'));
  r.get('/:id/export', validateExportFormat, async (req, res) => {
    if (req.query.format === 'report') throw new AppError('NOT_IMPLEMENTED', 'ฟีเจอร์ "report" ยังไม่พร้อมใช้งาน');
    const s = await load(req);
    res.type('text/csv; charset=utf-8').attachment('output.csv').send(toOutputCsv(eventsToRows(s.events)));
  });
  return r;
}
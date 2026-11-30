import express from 'express';
import { requireIdempotencyKey } from '../middleware/idempotency.js';
import { AppError } from '../errors.js';

export function solveJobRoutes({ jobStore }) {
  const r = express.Router();

  r.post('/', requireIdempotencyKey(), async (req, res) => {
    const { datasetId, datasetVersion, rules = {}, seed } = req.body ?? {};
    const details = [];
    if (typeof datasetId !== 'string' || !datasetId) details.push({ field: 'datasetId', message: 'ต้องระบุชุดข้อมูล' });
    if (!Number.isInteger(datasetVersion)) details.push({ field: 'datasetVersion', message: 'ต้องระบุเวอร์ชันของชุดข้อมูล (จำนวนเต็ม)' });
    if (rules === null || typeof rules !== 'object' || Array.isArray(rules) || Object.values(rules).some((v) => typeof v !== 'boolean')) {
      details.push({ field: 'rules', message: 'rules ต้องเป็นออบเจ็กต์ {รหัสเงื่อนไข: true|false}' });
    }
    if (seed !== undefined && !Number.isInteger(seed)) details.push({ field: 'seed', message: 'seed ต้องเป็นจำนวนเต็ม' });
    if (details.length) throw new AppError('SCHEMA_INVALID', 'คำขอจัดตารางไม่ถูกต้อง', details);
    const job = await jobStore.submit({ userId: req.user.id, key: req.idempotencyKey, datasetId, datasetVersion, rules, seed });
    res.status(202).json({ jobId: job.id, status: job.status });
  });

  r.get('/:id', async (req, res) => {
    res.json(jobStore.view(await jobStore.getOwned(req, req.params.id)));
  });

  r.post('/:id/cancel', async (req, res) => {
    res.json(await jobStore.cancel(req, req.params.id));
  });
  return r;
}
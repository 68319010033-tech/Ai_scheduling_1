import express from 'express';
import { assertOwner } from '../lib/ownership.js';
import { validateTableType } from '../middleware/params.js';
import { AppError } from '../errors.js';
import {
  importDataset,
  listDatasets,
  getDatasetDetail,
  saveDataset,
  validateDataset,
  updateTable,
  saveDecisions,
  getCleanedTable,
  getCleaningLog,
} from '../lib/datasets.js';

export function datasetRoutes({ adapter }) {
  const r = express.Router();

  r.delete('/:id', async (req, res) => {
    const path = `datasets/${req.params.id}`;
    assertOwner(req, await adapter.get(path), 'ชุดข้อมูล');
    // Existing schedules still use the dataset to validate and export.
    await adapter.update(path, { saved: false, updatedAt: Date.now() });
    res.sendStatus(204);
  });

  r.get('/:id', async (req, res) => {
    const ds = assertOwner(req, await adapter.get(`datasets/${req.params.id}`), 'ชุดข้อมูล');
    res.json({ datasetId: req.params.id, version: ds.version, name: ds.name, files: ds.raw,
      issues: ds.issues ?? [], cleansing: ds.cleansing ?? [], decisions: ds.decisions ?? {} });
  });

  // POST /datasets/import
  r.post('/import', async (req, res) => {
    const out = await importDataset({ adapter, userId: req.user.id, body: req.body });
    res.status(201).json(out);
  });

  // GET /datasets — รายการที่บันทึกไว้
  r.get('/', async (req, res) => {
    res.json(await listDatasets({ adapter, userId: req.user.id }));
  });

  // GET /datasets/:id — รายละเอียด + homeroomOptions + sharedCandidates
  r.get('/:id', async (req, res) => {
    res.json(await getDatasetDetail({ adapter, req, datasetId: req.params.id }));
  });

  // POST /datasets/:id/validate — ตรวจซ้ำหลังแก้
  r.post('/:id/validate', async (req, res) => {
    res.json(await validateDataset({ adapter, req, datasetId: req.params.id }));
  });

  // PUT /datasets/:id/tables/:type — แก้/เพิ่ม/ลบแถว
  r.put('/:id/tables/:type', validateTableType, async (req, res) => {
    res.json(await updateTable({ adapter, req, datasetId: req.params.id, type: req.params.type, body: req.body }));
  });

  // POST /datasets/:id/save — บันทึก + ตั้งชื่อ
  r.post('/:id/save', async (req, res) => {
    const { name } = req.body ?? {};
    res.json(await saveDataset({ adapter, req, datasetId: req.params.id, name }));
  });

  // GET /datasets/:id/cleaned/:type — ดาวน์โหลดตารางที่ล้างแล้ว (JSON)
  r.get('/:id/cleaned/:type', validateTableType, async (req, res) => {
    const table = await getCleanedTable({ adapter, req, datasetId: req.params.id, type: req.params.type });
    res.json(table);
  });

  // GET /datasets/:id/cleaning-log
  r.get('/:id/cleaning-log', async (req, res) => {
    res.json(await getCleaningLog({ adapter, req, datasetId: req.params.id }));
  });

  // PUT /datasets/:id/decisions — เรียนร่วม + จับคู่ advisor
  r.put('/:id/decisions', async (req, res) => {
    res.json(await saveDecisions({ adapter, req, datasetId: req.params.id, body: req.body }));
  });

  return r;
}

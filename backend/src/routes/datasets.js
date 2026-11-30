import express from 'express';
import { validateTableType } from '../middleware/params.js';
import { notImplemented as ni } from './stub.js';
import { importDataset } from '../lib/datasets.js';

export function datasetRoutes({ adapter }) {
  const r = express.Router();
  r.post('/import', async (req, res) => {
    const out = await importDataset({ adapter, userId: req.user.id, body: req.body });
    res.status(201).json(out);
  });
  r.get('/', ni('datasets/list'));
  r.post('/:id/validate', ni('datasets/validate'));
  r.put('/:id/tables/:type', validateTableType, ni('datasets/tables'));
  r.post('/:id/save', ni('datasets/save'));
  r.get('/:id/cleaned/:type', validateTableType, ni('datasets/cleaned'));
  r.get('/:id/cleaning-log', ni('datasets/cleaning-log'));
  r.put('/:id/decisions', ni('datasets/decisions'));
  return r;
}
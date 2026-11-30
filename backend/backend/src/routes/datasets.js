import express from 'express';
import { validateTableType } from '../middleware/params.js';
import { notImplemented as ni } from './stub.js';

export function datasetRoutes() {
  const r = express.Router();
  r.post('/import', ni('datasets/import'));
  r.get('/', ni('datasets/list'));
  r.post('/:id/validate', ni('datasets/validate'));
  r.put('/:id/tables/:type', validateTableType, ni('datasets/tables'));
  r.post('/:id/save', ni('datasets/save'));
  r.get('/:id/cleaned/:type', validateTableType, ni('datasets/cleaned'));
  r.get('/:id/cleaning-log', ni('datasets/cleaning-log'));
  r.put('/:id/decisions', ni('datasets/decisions'));
  return r;
}

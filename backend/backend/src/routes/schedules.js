import express from 'express';
import { validateExportFormat } from '../middleware/params.js';
import { notImplemented as ni } from './stub.js';

export function scheduleRoutes() {
  const r = express.Router();
  r.get('/', ni('schedules/list'));
  r.get('/:id', ni('schedules/get'));
  r.post('/:id/validate', ni('schedules/validate'));
  r.post('/:id/save', ni('schedules/save'));
  r.get('/:id/export', validateExportFormat, ni('schedules/export'));
  return r;
}

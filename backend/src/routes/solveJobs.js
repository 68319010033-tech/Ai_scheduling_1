import express from 'express';
import { requireIdempotencyKey } from '../middleware/idempotency.js';
import { notImplemented as ni } from './stub.js';

export function solveJobRoutes() {
  const r = express.Router();
  r.post('/', requireIdempotencyKey(), ni('solve-jobs/create'));
  r.get('/:id', ni('solve-jobs/get'));
  r.post('/:id/cancel', ni('solve-jobs/cancel'));
  return r;
}

import express from 'express';
import { originCheck } from '../middleware/originCheck.js';
import { requireAuth } from '../middleware/auth.js';
import { apiNotFound } from '../middleware/notFound.js';
import { authRoutes } from './auth.js';
import { datasetRoutes } from './datasets.js';
import { ruleRoutes } from './rules.js';
import { solveJobRoutes } from './solveJobs.js';
import { scheduleRoutes } from './schedules.js';
import { createJobStore } from '../lib/jobStore.js';

// ลำดับสำคัญ: health → originCheck → (auth) → อ่าน JSON body
// ต้อง auth ก่อน parse body ใหญ่ เพื่อไม่ให้คนที่ยังไม่ล็อกอินส่งไฟล์หนักมาให้เซิร์ฟเวอร์อ่าน
export function createApiRouter({ config, adapter, logger = console }) {
  const jobStore = createJobStore({ adapter, config, logger });
  const api = express.Router();
  const auth = requireAuth({ config, adapter });
  const json = express.json({ limit: config.jsonLimit });

  api.get('/health', (req, res) => res.json({ ok: true })); // เร็ว ไม่แตะ DB

  api.use(originCheck(config));
  api.use('/auth', authRoutes({ auth, config, adapter }));
  api.use('/datasets', auth, json, datasetRoutes({ adapter }));
  api.use('/rules', auth, ruleRoutes());
  api.use('/solve-jobs', auth, json, solveJobRoutes({ jobStore }));
  api.use('/schedules', auth, json, scheduleRoutes({ adapter }));

  api.use(apiNotFound());
  return api;
}

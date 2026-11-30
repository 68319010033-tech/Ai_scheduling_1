import { randomUUID } from 'node:crypto';
import { checkImportBody, cleanseDataset } from './cleanse/index.js';

// POST /datasets/import: ตรวจ body → ล้าง → เก็บ (เจ้าของ = userId) → คืนรายงาน
// เก็บไฟล์ต้นฉบับ (raw) ไว้เทียบ · หมายเหตุ RTDB: อาร์เรย์ว่าง/ค่า null จะไม่ถูกเก็บ → ตอนอ่านกลับต้อง `?? []`
export async function importDataset({ adapter, userId, body }) {
  const files = checkImportBody(body);
  const { tables, counts, cleansing, issues } = cleanseDataset(files);
  const datasetId = randomUUID();
  const now = Date.now();
  await adapter.set(`datasets/${datasetId}`, {
    ownerId: userId,
    version: 1,
    saved: false,
    createdAt: now,
    updatedAt: now,
    raw: files.map((f) => ({
      type: f.type,
      sourceName: f.sourceName ?? null,
      sheet: f.sheet ?? null,
      headers: f.headers,
      rows: f.rows,
    })),
    tables,
    counts,
    cleansing,
    issues,
  });
  return { datasetId, version: 1, counts, cleansing, issues };
}
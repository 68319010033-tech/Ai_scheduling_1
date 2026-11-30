import { AppError } from '../errors.js';

// บังคับมี header Idempotency-Key (กันกดซ้ำ) · การจำ key/คืน jobId เดิมทำใน jobStore ทีหลัง
export function requireIdempotencyKey() {
  return (req, res, next) => {
    const key = req.get('Idempotency-Key');
    if (!key || key.length < 8 || key.length > 128) {
      throw new AppError('SCHEMA_INVALID', 'ต้องส่งหัวข้อ Idempotency-Key (8–128 ตัวอักษร)');
    }
    req.idempotencyKey = key;
    next();
  };
}

import { AppError } from '../errors.js';

// ทุก error → { error: { code, message, details } } · ไม่ส่ง stack ให้ผู้ใช้ (log ฝั่งเซิร์ฟเวอร์เท่านั้น)
export function errorHandler({ logger = console } = {}) {
  return (err, req, res, next) => {
    if (res.headersSent) return next(err);

    let e = err;
    if (!(err instanceof AppError)) {
      if (err?.type === 'entity.too.large') {
        e = new AppError('SCHEMA_INVALID', 'ข้อมูลที่ส่งมามีขนาดใหญ่เกินกำหนด', [], 413);
      } else if (err?.type === 'entity.parse.failed') {
        e = new AppError('SCHEMA_INVALID', 'รูปแบบข้อมูล JSON ไม่ถูกต้อง');
      } else {
        logger.error(`[${req.id}]`, err);
        e = new AppError('INTERNAL_ERROR', 'ระบบขัดข้อง กรุณาลองใหม่อีกครั้ง');
      }
    }
    res.status(e.status).json({ error: { code: e.code, message: e.message, details: e.details } });
  };
}

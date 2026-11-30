import { AppError } from '../errors.js';

const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

// request ที่แก้ข้อมูลต้องมี Origin ตรง APP_ORIGIN (กัน CSRF ควบคู่ SameSite=Lax) · ไม่มี Origin = ปฏิเสธ
export function originCheck(config) {
  return (req, res, next) => {
    if (!UNSAFE.has(req.method)) return next();
    if (req.get('Origin') !== config.appOrigin) {
      throw new AppError('FORBIDDEN', 'คำขอนี้ไม่ได้มาจากเว็บของระบบ');
    }
    next();
  };
}

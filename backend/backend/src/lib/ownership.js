import { AppError } from '../errors.js';

// ข้อมูล/ตาราง/job เป็นของผู้ใช้คนนั้น — เรียกทุก route ที่โหลด resource ด้วย id (ฟิลด์ ownerId)
export function assertOwner(req, record, what = 'ข้อมูล') {
  if (!record) throw new AppError('NOT_FOUND', `ไม่พบ${what}ที่ระบุ`);
  if (record.ownerId !== req.user.id) throw new AppError('FORBIDDEN', `คุณไม่มีสิทธิ์เข้าถึง${what}นี้`);
  return record;
}

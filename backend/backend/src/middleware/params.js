import { AppError } from '../errors.js';
import { FILE_TYPES, EXPORT_FORMATS } from '../constants.js';

export function validateTableType(req, res, next) {
  if (!FILE_TYPES.includes(req.params.type)) {
    throw new AppError('SCHEMA_INVALID', `ชนิดไฟล์ไม่ถูกต้อง ต้องเป็นหนึ่งใน: ${FILE_TYPES.join(', ')}`);
  }
  next();
}

export function validateExportFormat(req, res, next) {
  if (!EXPORT_FORMATS.includes(req.query.format)) {
    throw new AppError('SCHEMA_INVALID', `format ต้องเป็นหนึ่งใน: ${EXPORT_FORMATS.join(', ')}`);
  }
  next();
}

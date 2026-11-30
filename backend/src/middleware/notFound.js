import { AppError } from '../errors.js';

export function apiNotFound() {
  return (req, res, next) => {
    throw new AppError('NOT_FOUND', 'ไม่พบบริการที่เรียก');
  };
}

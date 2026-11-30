import { AppError } from '../errors.js';

// handler ชั่วคราว: route อยู่ในสัญญาแล้วแต่ logic ยังไม่ทำ
export const notImplemented = (name) => () => {
  throw new AppError('NOT_IMPLEMENTED', `ฟีเจอร์ "${name}" ยังไม่พร้อมใช้งาน`);
};

export class ApiError extends Error {
  constructor(code, status = 0, extra = {}) {
    super(ERROR_TH[code] || ERROR_TH.UNKNOWN)
    this.code = code
    this.status = status
    Object.assign(this, extra)
  }
}

export const ERROR_TH = {
  UNAUTHORIZED: 'กรุณาเข้าสู่ระบบอีกครั้ง',
  QUEUE_FULL: 'คิวเต็ม กรุณารอสักครู่แล้วลองใหม่',
  VERSION_CONFLICT: 'ข้อมูลมีการเปลี่ยนแปลง กรุณาโหลดใหม่',
  NETWORK: 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง',
  SERVER_WAKING: 'กำลังปลุกเซิร์ฟเวอร์ กรุณารอสักครู่',
  NOT_FOUND: 'ไม่พบข้อมูลที่ต้องการ',
  UNKNOWN: 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง',
}
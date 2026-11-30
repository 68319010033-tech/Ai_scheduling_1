export class ApiError extends Error {
  constructor(code, status = 0, extra = {}) {
    super(extra.message || ERROR_TH[code] || ERROR_TH.UNKNOWN)
    this.code = code
    this.status = status
    this.details = extra.details || []
  }
}

export const ERROR_TH = {
  UNAUTHENTICATED: 'กรุณาเข้าสู่ระบบอีกครั้ง',
  FORBIDDEN: 'ไม่มีสิทธิ์ทำรายการนี้',
  SCHEMA_INVALID: 'ข้อมูลที่ส่งไม่ถูกต้อง',
  UNKNOWN_REFERENCE: 'ข้อมูลอ้างอิงรหัสที่ไม่มีอยู่',
  VERSION_CONFLICT: 'ข้อมูลมีการเปลี่ยนแปลง กรุณาโหลดใหม่',
  POLICY_UNRESOLVED: 'ยังมีเรื่องที่ต้องตัดสินใจก่อนจัดตาราง',
  QUEUE_FULL: 'คิวเต็ม กรุณารอสักครู่แล้วลองใหม่',
  SOLVER_FAILED: 'ตัวจัดตารางทำงานผิดพลาด',
  WORKER_UNAVAILABLE: 'ตัวจัดตารางยังไม่พร้อม ลองใหม่อีกครั้ง',
  PAYLOAD_TOO_LARGE: 'ไฟล์ใหญ่เกินไป',
  NOT_IMPLEMENTED: 'ฟังก์ชันนี้ฝั่งเซิร์ฟเวอร์ยังไม่พร้อม',
  NOT_FOUND: 'ไม่พบข้อมูลที่ต้องการ',
  NETWORK: 'เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ ลองใหม่อีกครั้ง',
  SERVER_WAKING: 'กำลังปลุกเซิร์ฟเวอร์ กรุณารอสักครู่',
  UNKNOWN: 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง',
}
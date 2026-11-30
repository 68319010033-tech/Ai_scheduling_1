// รูปแบบ error ตามสัญญา API (CLAUDE.md หมวด 7): { error: { code, message(ไทย), details: [] } }
export const ERROR_STATUS = {
  SCHEMA_INVALID: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VERSION_CONFLICT: 409,
  POLICY_UNRESOLVED: 409,
  UNKNOWN_REFERENCE: 422,
  QUEUE_FULL: 429,
  SOLVER_FAILED: 500,
  WORKER_UNAVAILABLE: 503,
  // สองตัวนี้ "ไม่อยู่ในสัญญาเดิม" — เพิ่มชั่วคราวให้โครงทำงาน (รอเพื่อนยืนยัน ดู HANDOFF.md)
  NOT_IMPLEMENTED: 501,
  INTERNAL_ERROR: 500,
};

export class AppError extends Error {
  constructor(code, message, details = [], status) {
    super(message);
    this.code = code;
    this.details = details;
    this.status = status ?? ERROR_STATUS[code] ?? 500;
  }
}

import { createMemoryAdapter } from './memory.js';

// เลือก adapter ตาม config.dbAdapter · ไม่มี fallback เงียบๆ
export function createAdapter(config) {
  if (config.dbAdapter === 'memory') return createMemoryAdapter();
  if (config.dbAdapter === 'firebase') {
    // TODO: Firebase RTDB adapter (interface เดียวกับ memory) — ต้องมี FIREBASE_* ไม่งั้น fail ตอนเริ่ม
    throw new Error('Firebase adapter ยังไม่ได้ทำ — ตั้ง DB_ADAPTER=memory ชั่วคราวเพื่อ deploy หน้าเปล่า');
  }
  throw new Error(`DB_ADAPTER ไม่รู้จัก: ${config.dbAdapter}`);
}

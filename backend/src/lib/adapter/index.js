import { createMemoryAdapter } from './memory.js';
import { createFirebaseAdapter } from './firebase.js';

// เลือก adapter ตาม config.dbAdapter · ไม่มี fallback เงียบๆ
export function createAdapter(config) {
  if (config.dbAdapter === 'memory') return createMemoryAdapter();
  if (config.dbAdapter === 'firebase') return createFirebaseAdapter(config);
  throw new Error(`DB_ADAPTER ไม่รู้จัก: ${config.dbAdapter}`);
}
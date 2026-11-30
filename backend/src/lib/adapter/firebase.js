import { initializeApp, getApps, getApp, cert, deleteApp } from 'firebase-admin/app';
import { getDatabase } from 'firebase-admin/database';

// รับได้ทั้ง JSON ตรงๆ หรือ base64 ของ JSON (สะดวกตอนวางใน env บน Render)
export function parseServiceAccount(raw) {
  let text = String(raw ?? '').trim();
  if (!text.startsWith('{')) {
    try {
      text = Buffer.from(text, 'base64').toString('utf8');
    } catch {
      /* ตกไปที่ error ด้านล่าง */
    }
  }
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    // ไม่แสดงเนื้อหา เพราะเป็นความลับ
    throw new Error('FIREBASE_SERVICE_ACCOUNT อ่านไม่ได้ ต้องเป็น JSON ของ service account หรือ base64 ของ JSON');
  }
  if (!obj.project_id || !obj.client_email || !obj.private_key) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT ไม่ครบ (ต้องมี project_id, client_email, private_key)');
  }
  return obj;
}

// RTDB ไม่รับ undefined · ตัดทิ้งก่อนเขียน
const clean = (v) => {
  if (v === undefined) throw new Error('ห้ามเขียนค่า undefined');
  return JSON.parse(JSON.stringify(v));
};

export function createFirebaseAdapter(config) {
  const { databaseURL, serviceAccount } = config.firebase;
  const app = getApps().length
    ? getApp()
    : initializeApp({
        credential: cert(parseServiceAccount(serviceAccount)),
        databaseURL,
      });
  const db = getDatabase(app);

  const parts = (p) => p.split('/').filter(Boolean);
  const ref = (p) => {
    const k = parts(p);
    if (!k.length) throw new Error('path ว่าง');
    return db.ref(k.join('/'));
  };

  // interface เดียวกับ memory adapter
  return {
    kind: 'firebase',
    async get(path) {
      const s = await ref(path).get();
      return s.exists() ? s.val() : null;
    },
    async set(path, value) {
      await ref(path).set(clean(value));
    },
    async setIfAbsent(path, value) {
      const result = await ref(path).transaction(current => current === null ? value : undefined);
      return result.committed;
    },
    async update(path, partial) {
      const r = ref(path);
      if (!(await r.get()).exists()) throw new Error(`ไม่พบ ${path} ให้ update`);
      await r.update(clean(partial));
    },
    async remove(path) {
      await ref(path).remove();
    },
    async close() {
     await deleteApp(app);
    },
  };
}
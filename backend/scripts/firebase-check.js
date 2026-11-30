// ทดสอบว่า Firebase ต่อได้จริง: เขียน/อ่าน/แก้/ลบ ที่ _healthcheck/ แล้วลบทิ้ง
import assert from 'node:assert/strict';
import { loadConfig } from '../src/config.js';
import { createAdapter } from '../src/lib/adapter/index.js';

const config = loadConfig();
if (config.dbAdapter !== 'firebase') {
  console.error('ต้องตั้ง DB_ADAPTER=firebase');
  process.exit(1);
}
const db = createAdapter(config);
const p = `_healthcheck/${Date.now()}`;
try {
  await db.set(p, { a: 1, text: 'ไทย', nested: { b: true }, list: [1, 2, 3], skip: undefined });
  const got = await db.get(p);
  assert.equal(got.a, 1);
  assert.equal(got.text, 'ไทย');
  assert.deepEqual(got.list, [1, 2, 3]);
  assert.ok(!('skip' in got));
  await db.update(p, { a: 2 });
  assert.equal((await db.get(p)).a, 2);
  await assert.rejects(db.update(`${p}/nope`, { a: 1 }));
  await db.remove(p);
  assert.equal(await db.get(p), null);
  console.log('✅ Firebase ใช้งานได้ (set/get/update/remove ผ่านหมด)');
} finally {
  await db.remove(p).catch(() => {});
  await db.close();
}
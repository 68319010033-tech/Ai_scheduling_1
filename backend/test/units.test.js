import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { loadConfig } from '../src/config.js';
import { createMemoryAdapter } from '../src/lib/adapter/memory.js';
import { parseServiceAccount } from '../src/lib/adapter/firebase.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { assertOwner } from '../src/lib/ownership.js';
import { cookieOptions } from '../src/lib/cookies.js';
import { AppError } from '../src/errors.js';

test('config: production ขาด APP_ORIGIN/JWT_SECRET/FIREBASE_* → ล้มทันที', () => {
  assert.throws(() => loadConfig({ NODE_ENV: 'production' }), /APP_ORIGIN, JWT_SECRET, FIREBASE_DATABASE_URL, FIREBASE_SERVICE_ACCOUNT/);
  const base = { NODE_ENV: 'production', APP_ORIGIN: 'https://a', DB_ADAPTER: 'memory' };
  assert.throws(() => loadConfig({ ...base, JWT_SECRET: 'short' }), /32/);
  const c = loadConfig({ NODE_ENV: 'production', APP_ORIGIN: 'https://a', JWT_SECRET: 'z'.repeat(32), FIREBASE_DATABASE_URL: 'https://x.firebasedatabase.app', FIREBASE_SERVICE_ACCOUNT: '{}' });
  assert.equal(c.dbAdapter, 'firebase'); // production ไม่ fallback เป็น memory เอง
  assert.equal(c.firebase.databaseURL, 'https://x.firebasedatabase.app');
  assert.throws(() => loadConfig({ ...base, DB_ADAPTER: 'firebase', JWT_SECRET: 'z'.repeat(32) }), /FIREBASE_DATABASE_URL/);
});

test('parseServiceAccount: JSON ตรงๆ / base64 ได้ · พังไม่โชว์เนื้อหา', () => {
  const key = { project_id: 'p', client_email: 'a@p.iam.gserviceaccount.com', private_key: 'SECRET-KEY' };
  assert.equal(parseServiceAccount(JSON.stringify(key)).project_id, 'p');
  assert.equal(parseServiceAccount(Buffer.from(JSON.stringify(key)).toString('base64')).client_email, key.client_email);
  assert.throws(() => parseServiceAccount('not json SECRET-KEY'), (e) => /อ่านไม่ได้/.test(e.message) && !e.message.includes('SECRET'));
  assert.throws(() => parseServiceAccount('{"project_id":"p"}'), /ไม่ครบ/);
});

test('config: dev ใช้ค่าเริ่มต้นได้ + memory', () => {
  const c = loadConfig({});
  assert.equal(c.appOrigin, 'http://localhost:5173');
  assert.equal(c.dbAdapter, 'memory');
});

test('cookie: HttpOnly + SameSite=Lax + Secure เฉพาะ production', () => {
  const dev = cookieOptions({ isProduction: false }, { maxAgeSec: 60 });
  const prod = cookieOptions({ isProduction: true }, { maxAgeSec: 60 });
  assert.deepEqual([dev.httpOnly, dev.sameSite, dev.secure], [true, 'lax', false]);
  assert.equal(prod.secure, true);
});

test('memory adapter: get/set/update/remove + ไม่แชร์ reference', async () => {
  const db = createMemoryAdapter();
  assert.equal(await db.get('datasets/a'), null);
  const obj = { name: 'x', rows: [1] };
  await db.set('datasets/a', obj);
  obj.rows.push(2);
  assert.deepEqual(await db.get('datasets/a'), { name: 'x', rows: [1] });
  await db.update('datasets/a', { name: 'y' });
  assert.equal((await db.get('datasets/a')).name, 'y');
  assert.deepEqual(Object.keys(await db.get('datasets')), ['a']);
  await db.remove('datasets/a');
  assert.equal(await db.get('datasets/a'), null);
  await assert.rejects(db.update('datasets/none', { a: 1 }));
});

test('errorHandler: error ไม่คาดคิด → 500 INTERNAL_ERROR ไม่โชว์ stack, log ฝั่งเซิร์ฟเวอร์', async () => {
  const logged = [];
  const app = express();
  app.get('/boom', () => { throw new Error('secret db password leak'); });
  app.get('/known', () => { throw new AppError('VERSION_CONFLICT', 'เวอร์ชันข้อมูลเก่าไป', [{ v: 2 }]); });
  app.use(errorHandler({ logger: { error: (...a) => logged.push(a) } }));
  const s = await new Promise((r) => { const x = app.listen(0, () => r(x)); });
  const base = `http://127.0.0.1:${s.address().port}`;

  const r1 = await fetch(base + '/boom');
  const b1 = await r1.json();
  assert.equal(r1.status, 500);
  assert.equal(b1.error.code, 'INTERNAL_ERROR');
  assert.ok(!JSON.stringify(b1).includes('secret'));
  assert.equal(logged.length, 1);

  const r2 = await fetch(base + '/known');
  assert.equal(r2.status, 409);
  assert.deepEqual((await r2.json()).error, { code: 'VERSION_CONFLICT', message: 'เวอร์ชันข้อมูลเก่าไป', details: [{ v: 2 }] });
  await new Promise((r) => s.close(r));
});

test('assertOwner: ไม่มี → NOT_FOUND · ของคนอื่น → FORBIDDEN · ของตัวเอง → ผ่าน', () => {
  const req = { user: { id: 'u1' } };
  assert.throws(() => assertOwner(req, null), { code: 'NOT_FOUND' });
  assert.throws(() => assertOwner(req, { ownerId: 'u2' }), { code: 'FORBIDDEN' });
  assert.deepEqual(assertOwner(req, { ownerId: 'u1' }), { ownerId: 'u1' });
});

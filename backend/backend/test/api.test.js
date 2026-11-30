import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, ORIGIN, json } from './helpers.js';
import { revokeSession } from '../src/lib/sessions.js';

let t;
before(async () => { t = await startApp({ JSON_LIMIT: '1kb' }); });
after(async () => { await t.close(); });

const post = (path, { cookie, origin = ORIGIN, headers = {}, body } = {}) =>
  fetch(t.base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(origin ? { Origin: origin } : {}), ...(cookie ? { Cookie: cookie } : {}), ...headers },
    body: body ?? '{}',
  });

const expectErr = async (res, status, code) => {
  assert.equal(res.status, status);
  const b = await res.json();
  assert.equal(b.error.code, code);
  assert.equal(typeof b.error.message, 'string');
  assert.ok(Array.isArray(b.error.details));
  assert.ok(!/\n\s+at |node_modules|\.js:\d+/.test(JSON.stringify(b)), 'ห้ามมี stack trace');
  return b;
};

test('GET /health ตอบ {ok:true} โดยไม่ต้องล็อกอิน', async () => {
  const res = await fetch(t.base + '/health');
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.ok(res.headers.get('x-request-id'));
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('path ที่ไม่มี → 404 NOT_FOUND รูปแบบสัญญา', async () => {
  await expectErr(await fetch(t.base + '/nope'), 404, 'NOT_FOUND');
});

test('POST ไม่มี Origin หรือ Origin ผิด → 403 FORBIDDEN', async () => {
  await expectErr(await post('/datasets/import', { origin: null }), 403, 'FORBIDDEN');
  await expectErr(await post('/datasets/import', { origin: 'http://evil.test' }), 403, 'FORBIDDEN');
});

test('Origin ถูกแต่ไม่ล็อกอิน → 401 UNAUTHENTICATED', async () => {
  await expectErr(await post('/datasets/import'), 401, 'UNAUTHENTICATED');
});

test('GET ที่ต้อง auth ไม่ส่ง cookie → 401', async () => {
  await expectErr(await fetch(t.base + '/rules'), 401, 'UNAUTHENTICATED');
  await expectErr(await fetch(t.base + '/schedules'), 401, 'UNAUTHENTICATED');
});

test('ล็อกอินแล้วถึง handler → 501 NOT_IMPLEMENTED (โครงยังไม่มี logic)', async () => {
  const { cookie } = await t.login();
  await expectErr(await post('/datasets/import', { cookie }), 501, 'NOT_IMPLEMENTED');
  await expectErr(await fetch(t.base + '/rules', { headers: { Cookie: cookie } }), 501, 'NOT_IMPLEMENTED');
});

test('token ปลอม / หมดอายุ / ลงนามผิดคีย์ → 401', async () => {
  await expectErr(await post('/datasets/import', { cookie: 'access_token=abc.def.ghi' }), 401, 'UNAUTHENTICATED');
  const other = await startApp({ JWT_SECRET: 'y'.repeat(40) });
  const forged = await other.login();
  await other.close();
  await expectErr(await post('/datasets/import', { cookie: forged.cookie }), 401, 'UNAUTHENTICATED');
});

test('session ถูกเพิกถอน (logout) → 401 ทันที', async () => {
  const { cookie, sid } = await t.login('u2');
  await expectErr(await post('/datasets/import', { cookie }), 501, 'NOT_IMPLEMENTED');
  await revokeSession(t.adapter, sid);
  await expectErr(await post('/datasets/import', { cookie }), 401, 'UNAUTHENTICATED');
});

test('session หมดอายุ หรือผู้ใช้ถูกลบ → 401', async () => {
  const a = await t.login('u3');
  await t.adapter.update(`sessions/${a.sid}`, { expiresAt: Date.now() - 1 });
  await expectErr(await post('/datasets/import', { cookie: a.cookie }), 401, 'UNAUTHENTICATED');
  const b = await t.login('u4');
  await t.adapter.remove('users/u4');
  await expectErr(await post('/datasets/import', { cookie: b.cookie }), 401, 'UNAUTHENTICATED');
});

test('JSON พัง → 400 SCHEMA_INVALID · ใหญ่เกินเพดาน → 413', async () => {
  const { cookie } = await t.login();
  await expectErr(await post('/datasets/import', { cookie, body: '{bad' }), 400, 'SCHEMA_INVALID');
  await expectErr(await post('/datasets/import', { cookie, body: json({ pad: 'x'.repeat(5000) }) }), 413, 'SCHEMA_INVALID');
});

test('คนไม่ล็อกอินส่ง body ใหญ่ → 401 (ไม่ถูก parse ก่อน auth)', async () => {
  await expectErr(await post('/datasets/import', { body: json({ pad: 'x'.repeat(5000) }) }), 401, 'UNAUTHENTICATED');
});

test(':type ต้องเป็นหนึ่งใน 7 ชนิด', async () => {
  const { cookie } = await t.login();
  const put = (type) => fetch(`${t.base}/datasets/d1/tables/${type}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', Origin: ORIGIN, Cookie: cookie }, body: '{}',
  });
  await expectErr(await put('offerings'), 400, 'SCHEMA_INVALID');
  await expectErr(await put('timeslot'), 501, 'NOT_IMPLEMENTED');
  await expectErr(await fetch(`${t.base}/datasets/d1/cleaned/nope`, { headers: { Cookie: cookie } }), 400, 'SCHEMA_INVALID');
});

test('POST /solve-jobs ต้องมี Idempotency-Key', async () => {
  const { cookie } = await t.login();
  await expectErr(await post('/solve-jobs', { cookie }), 400, 'SCHEMA_INVALID');
  await expectErr(await post('/solve-jobs', { cookie, headers: { 'Idempotency-Key': 'abcdefgh-1' } }), 501, 'NOT_IMPLEMENTED');
});

test('export ต้องระบุ format=csv|report', async () => {
  const { cookie } = await t.login();
  const get = (q) => fetch(`${t.base}/schedules/s1/export${q}`, { headers: { Cookie: cookie } });
  await expectErr(await get(''), 400, 'SCHEMA_INVALID');
  await expectErr(await get('?format=pdf'), 400, 'SCHEMA_INVALID');
  await expectErr(await get('?format=csv'), 501, 'NOT_IMPLEMENTED');
});

test('/auth/me และ /auth/logout ต้องล็อกอิน · /auth/login ไม่ต้อง', async () => {
  await expectErr(await fetch(t.base + '/auth/me'), 401, 'UNAUTHENTICATED');
  await expectErr(await post('/auth/logout'), 401, 'UNAUTHENTICATED');
  await expectErr(await post('/auth/login'), 501, 'NOT_IMPLEMENTED');
});

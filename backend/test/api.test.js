import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, ORIGIN, json } from './helpers.js';
import { revokeSession } from '../src/lib/sessions.js';
import { createUser } from '../src/lib/users.js';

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

test('ล็อกอินแล้วถึง handler — /solve-jobs body ว่าง → 400 · /rules ตอบ catalog', async () => {
  const { cookie } = await t.login();
  // solve-jobs ต้องมี datasetId+datasetVersion ที่ถูกต้อง → ส่งเปล่าได้ 400 SCHEMA_INVALID
  await expectErr(await post('/solve-jobs', { cookie, headers: { 'Idempotency-Key': 'abcdefgh-1' } }), 400, 'SCHEMA_INVALID');
  // /rules ต้อง return catalog array
  const r = await fetch(t.base + '/rules', { headers: { Cookie: cookie } });
  const b = await r.json();
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(b));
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
  // ส่ง solve-jobs body ว่าง → 400 SCHEMA_INVALID (endpoint ทำงานจริงแล้ว)
  await expectErr(await post('/solve-jobs', { cookie, headers: { 'Idempotency-Key': 'abcdefgh-2' } }), 400, 'SCHEMA_INVALID');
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
  // type ผิด → 400 SCHEMA_INVALID จาก validateTableType middleware
  await expectErr(await put('offerings'), 400, 'SCHEMA_INVALID');
  // type ถูก แต่ dataset 'd1' ไม่มี → 404 NOT_FOUND
  await expectErr(await put('timeslot'), 404, 'NOT_FOUND');
  // cleaned/:type ผิด → 400
  await expectErr(await fetch(`${t.base}/datasets/d1/cleaned/nope`, { headers: { Cookie: cookie } }), 400, 'SCHEMA_INVALID');
});

test('POST /solve-jobs ต้องมี Idempotency-Key', async () => {
  const { cookie } = await t.login();
  await expectErr(await post('/solve-jobs', { cookie }), 400, 'SCHEMA_INVALID');
 
});

test('export ต้องระบุ format=csv|report', async () => {
  const { cookie } = await t.login();
  const get = (q) => fetch(`${t.base}/schedules/s1/export${q}`, { headers: { Cookie: cookie } });
  // ไม่มี format → 400 SCHEMA_INVALID จาก validateExportFormat middleware
  await expectErr(await get(''), 400, 'SCHEMA_INVALID');
  await expectErr(await get('?format=pdf'), 400, 'SCHEMA_INVALID');
  // format=csv แต่ schedule 's1' ไม่มี → 404 NOT_FOUND
  await expectErr(await get('?format=csv'), 404, 'NOT_FOUND');
});

test('/auth/me และ /auth/logout ต้องล็อกอิน · /auth/login ไม่ต้อง', async () => {
  await expectErr(await fetch(t.base + '/auth/me'), 401, 'UNAUTHENTICATED');
  await expectErr(await post('/auth/logout'), 401, 'UNAUTHENTICATED');
  await expectErr(await post('/auth/register'), 400, 'SCHEMA_INVALID');
});

test('registration accepts one account per email and permits password login', async () => {
  const body = json({ name: 'QA', email: 'new@test.com', password: 'password123', role: 'admin' });
  const responses = await Promise.all([post('/auth/register', { body }), post('/auth/register', { body })]);
  assert.deepEqual(responses.map(r => r.status).sort(), [201, 400]);
  const login = await post('/auth/login', { body });
  assert.equal(login.status, 200);
  assert.equal((await login.json()).user.role, 'user');
});

const cookiesFrom = (res) => res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const meWith = (cookie) => fetch(t.base + '/auth/me', { headers: { Cookie: cookie } });

test('login สำเร็จ → cookie HttpOnly, /auth/me ได้, ไม่รั่ว passwordHash, logout แล้วใช้ต่อไม่ได้', async () => {
  await createUser(t.adapter, { email: 'a@test.com', password: 'password123', name: 'เอ', verified: true });
  const res = await post('/auth/login', { body: json({ email: ' A@Test.com ', password: 'password123' }) });
  assert.equal(res.status, 200);
  assert.ok(res.headers.getSetCookie().every((c) => /HttpOnly/i.test(c) && /SameSite=Lax/i.test(c)));
  const body = await res.json();
  assert.equal(body.user.email, 'a@test.com');
  assert.equal(body.user.role, 'user');
  assert.ok(!('passwordHash' in body.user));
  const cookie = cookiesFrom(res);
  assert.equal((await meWith(cookie)).status, 200);
  assert.equal((await post('/auth/logout', { cookie })).status, 200);
  await expectErr(await meWith(cookie), 401, 'UNAUTHENTICATED');
});

test('login ผิด (รหัสผิด / ไม่มีอีเมล / ยังไม่ยืนยัน) ตอบข้อความเดียวกัน', async () => {
  await createUser(t.adapter, { email: 'b@test.com', password: 'password123', verified: true });
  await createUser(t.adapter, { email: 'c@test.com', password: 'password123', verified: false });
  const msgs = [];
  for (const [email, password] of [['b@test.com', 'wrongpass1'], ['nobody@test.com', 'password123'], ['c@test.com', 'password123']]) {
    const b = await expectErr(await post('/auth/login', { body: json({ email, password }) }), 401, 'UNAUTHENTICATED');
    msgs.push(b.error.message);
  }
  assert.equal(new Set(msgs).size, 1);
  await expectErr(await post('/auth/login', { body: '{}' }), 400, 'SCHEMA_INVALID');
});

test('ลองผิด 5 ครั้งต่ออีเมล → ครั้งถัดไปถูกล็อก (429) แม้รหัสถูก', async () => {
  await createUser(t.adapter, { email: 'rl@test.com', password: 'password123', verified: true });
  for (let i = 0; i < 5; i++) {
    await expectErr(await post('/auth/login', { body: json({ email: 'rl@test.com', password: 'bad-pass-' + i }) }), 401, 'UNAUTHENTICATED');
  }
  const b = await expectErr(await post('/auth/login', { body: json({ email: 'rl@test.com', password: 'password123' }) }), 429, 'FORBIDDEN');
  assert.ok(b.error.details[0].retryAfterSec > 0);
});

test('refresh หมุน token · ใช้ refresh เก่าซ้ำ → ปิด session ทั้งหมด', async () => {
  await createUser(t.adapter, { email: 'r@test.com', password: 'password123', verified: true });
  const c1 = cookiesFrom(await post('/auth/login', { body: json({ email: 'r@test.com', password: 'password123' }) }));
  const rf = await post('/auth/refresh', { cookie: c1 });
  assert.equal(rf.status, 200);
  const c2 = cookiesFrom(rf);
  assert.notEqual(c1, c2);
  assert.equal((await meWith(c2)).status, 200);
  await expectErr(await post('/auth/refresh', { cookie: c1 }), 401, 'UNAUTHENTICATED');
  await expectErr(await meWith(c2), 401, 'UNAUTHENTICATED');
  await expectErr(await post('/auth/refresh'), 401, 'UNAUTHENTICATED');
});

test('GET /auth/config บอกว่าเปิดอะไรบ้าง', async () => {
  const b = await (await fetch(t.base + '/auth/config')).json();
  assert.deepEqual(b, { passwordLogin: true, selfRegister: true, otp: false, google: false });
});
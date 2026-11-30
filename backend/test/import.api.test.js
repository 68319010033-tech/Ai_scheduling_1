import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, ORIGIN, json } from './helpers.js';
import { loadSample } from './sampleData.js';

// เทสต์ผ่าน HTTP จริง (auth + origin + body parser + route) · ใช้ memory adapter
async function post(app, body, { cookie, origin = ORIGIN } = {}) {
  const headers = { 'content-type': 'application/json' };
  if (origin) headers.origin = origin;
  if (cookie) headers.cookie = cookie;
  const res = await fetch(`${app.base}/datasets/import`, { method: 'POST', headers, body: json(body) });
  return { status: res.status, body: await res.json() };
}

test('import: ไม่ล็อกอิน → 401 · ไม่มี Origin → 403', async () => {
  const app = await startApp();
  try {
    const { cookie } = await app.login('u1');
    assert.equal((await post(app, { files: loadSample() })).status, 401);
    const r = await post(app, { files: loadSample() }, { cookie, origin: null });
    assert.equal(r.status, 403);
  } finally { await app.close(); }
});

test('import: body ผิดรูปแบบ → 400 SCHEMA_INVALID', async () => {
  const app = await startApp();
  try {
    const { cookie } = await app.login('u1');
    const r = await post(app, { files: [{ type: 'nope', headers: [], rows: [] }] }, { cookie });
    assert.equal(r.status, 400);
    assert.equal(r.body.error.code, 'SCHEMA_INVALID');
    assert.ok(r.body.error.details.length > 0);
  } finally { await app.close(); }
});

test('import: 7 ไฟล์จริง → 201, จำนวนตรง, ไม่มี issue, เก็บเป็นของ u1', async () => {
  const app = await startApp();
  try {
    const { cookie } = await app.login('u1');
    const r = await post(app, { files: loadSample() }, { cookie });
    assert.equal(r.status, 201);
    assert.equal(r.body.version, 1);
    assert.deepEqual(r.body.counts, { teacher: 18, student_group: 8, room: 23, subject: 43, teach: 50, register: 70, timeslot: 60 });
    assert.deepEqual(r.body.issues, []);
    const saved = await app.adapter.get(`datasets/${r.body.datasetId}`);
    assert.equal(saved.ownerId, 'u1');
  } finally { await app.close(); }
});

test('import: ข้อมูลมี block issue → ยัง 201 และรายงาน UNKNOWN_REFERENCE', async () => {
  const app = await startApp();
  try {
    const { cookie } = await app.login('u1');
    const files = loadSample();
    files.find((f) => f.type === 'register').rows.push(['G1', 'NO-SUCH-SUBJECT']);
    const r = await post(app, { files }, { cookie });
    assert.equal(r.status, 201);
    const u = r.body.issues.filter((i) => i.code === 'UNKNOWN_REFERENCE');
    assert.equal(u.length, 1);
    assert.deepEqual([u[0].severity, u[0].file, u[0].column, u[0].value], ['block', 'register', 'subject_id', 'NO-SUCH-SUBJECT']);
  } finally { await app.close(); }
});
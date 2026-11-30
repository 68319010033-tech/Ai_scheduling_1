import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { startApp, ORIGIN, json } from './helpers.js';
import { loadSample } from './sampleData.js';
import { parseOutputCsv } from '../src/lib/export/index.js';

// ต้องมี python3 + ortools (pip install ortools) ไม่งั้นข้าม
const PY = process.env.PYTHON_BIN || 'python3';
const hasSolver = spawnSync(PY, ['-c', 'import ortools']).status === 0;
const opts = { skip: !hasSolver && 'ไม่พบ python3 + ortools' };

const H = (cookie, extra = {}) => ({ 'content-type': 'application/json', origin: ORIGIN, cookie, ...extra });
async function importSample(app, cookie) {
  const r = await fetch(`${app.base}/datasets/import`, { method: 'POST', headers: H(cookie), body: json({ files: loadSample() }) });
  return r.json();
}
const submit = (app, cookie, body, key) =>
  fetch(`${app.base}/solve-jobs`, { method: 'POST', headers: H(cookie, { 'Idempotency-Key': key }), body: json(body) });
async function waitDone(app, cookie, jobId, ms = 60000) {
  const t0 = Date.now();
  for (;;) {
    const j = await (await fetch(`${app.base}/solve-jobs/${jobId}`, { headers: { cookie } })).json();
    if (!['queued', 'running'].includes(j.status)) return j;
    if (Date.now() - t0 > ms) throw new Error('job ไม่จบในเวลา');
    await new Promise((r) => setTimeout(r, 100));
  }
}

test('จัดตารางครบวง: import → solve-jobs → poll → ตาราง → validate → output.csv', opts, async () => {
  const app = await startApp();
  try {
    const { cookie } = await app.login('u1');
    const ds = await importSample(app, cookie);
    const body = { datasetId: ds.datasetId, datasetVersion: ds.version, rules: {}, seed: 1 };
    const res = await submit(app, cookie, body, 'key-aaaa-0001');
    assert.equal(res.status, 202);
    const { jobId, status } = await res.json();
    assert.ok(['queued', 'running'].includes(status));
    // Idempotency: key เดิม+คำขอเดิม → job เดิม
    assert.equal((await (await submit(app, cookie, body, 'key-aaaa-0001')).json()).jobId, jobId);
    // key เดิมแต่คำขอต่าง → 409
    assert.equal((await submit(app, cookie, { ...body, seed: 2 }, 'key-aaaa-0001')).status, 409);

    const job = await waitDone(app, cookie, jobId);
    assert.equal(job.status, 'succeeded', JSON.stringify(job));
    assert.ok(['OPTIMAL', 'FEASIBLE'].includes(job.solver.status));
    assert.ok(job.scheduleId && job.solver.searchSeconds >= 0 && job.solver.seed === 1);

    const sch = await (await fetch(`${app.base}/schedules/${job.scheduleId}`, { headers: { cookie } })).json();
    assert.equal(sch.events.reduce((n, e) => n + e.group_ids.length, 0), 262);
    const v = await (await fetch(`${app.base}/schedules/${job.scheduleId}/validate`, { method: 'POST', headers: H(cookie), body: '{}' })).json();
    assert.equal(v.valid, true, JSON.stringify(v.rules.filter((r) => !r.pass)));

    const csv = await fetch(`${app.base}/schedules/${job.scheduleId}/export?format=csv`, { headers: { cookie } });
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-disposition'), /output\.csv/);
    assert.equal(parseOutputCsv(await csv.text()).length, 262);
  } finally { await app.close(); }
});

test('ตรวจก่อนเข้าคิว: เวอร์ชันผิด 409 · เงื่อนไขที่ยังไม่รองรับ 400 · ชุดของคนอื่น 403 · ไม่พบ 404 · ข้อมูลมีปัญหา 409', opts, async () => {
  const app = await startApp();
  try {
    const a = await app.login('u1'); const b = await app.login('u2');
    const ds = await importSample(app, a.cookie);
    const ok = { datasetId: ds.datasetId, datasetVersion: ds.version, rules: {} };
    assert.equal((await submit(app, a.cookie, { ...ok, datasetVersion: 99 }, 'key-bbbb-0001')).status, 409);
    const un = await submit(app, a.cookie, { ...ok, rules: { 'time.leader_meeting': true } }, 'key-bbbb-0002');
    assert.equal(un.status, 400);
    assert.equal((await un.json()).error.details[0].status, 'unsupported');
    assert.equal((await submit(app, b.cookie, ok, 'key-bbbb-0003')).status, 403);
    assert.equal((await submit(app, a.cookie, { ...ok, datasetId: 'nope' }, 'key-bbbb-0004')).status, 404);
    assert.equal((await submit(app, a.cookie, { ...ok, datasetVersion: 'x' }, 'key-bbbb-0005')).status, 400);
    // ชุดข้อมูลขาดไฟล์ → block ต้องไม่เข้าคิว
    const bad = await (await fetch(`${app.base}/datasets/import`, { method: 'POST', headers: H(a.cookie), body: json({ files: loadSample().filter((f) => f.type !== 'teach') }) })).json();
    const r = await submit(app, a.cookie, { datasetId: bad.datasetId, datasetVersion: bad.version, rules: {} }, 'key-bbbb-0006');
    assert.equal(r.status, 409);
    assert.equal((await r.json()).error.code, 'POLICY_UNRESOLVED');
  } finally { await app.close(); }
});

test('job/ตารางเป็นของเจ้าของเท่านั้น · ยกเลิกงานได้ · คิวเต็ม → 429 QUEUE_FULL', opts, async () => {
  const app = await startApp({ MAX_RUNNING_JOBS: '1', MAX_QUEUED_JOBS: '0' });
  try {
    const a = await app.login('u1'); const b = await app.login('u2');
    const ds = await importSample(app, a.cookie);
    const body = { datasetId: ds.datasetId, datasetVersion: ds.version, rules: {} };
    const { jobId } = await (await submit(app, a.cookie, body, 'key-cccc-0001')).json();
    const full = await submit(app, a.cookie, body, 'key-cccc-0002'); // ตัวแรกยังรันอยู่ ไม่มีที่ในคิว
    assert.equal(full.status, 429);
    assert.equal((await full.json()).error.code, 'QUEUE_FULL');
    assert.equal((await fetch(`${app.base}/solve-jobs/${jobId}`, { headers: { cookie: b.cookie } })).status, 403);
    assert.equal((await fetch(`${app.base}/solve-jobs/none`, { headers: { cookie: a.cookie } })).status, 404);
    const c = await fetch(`${app.base}/solve-jobs/${jobId}/cancel`, { method: 'POST', headers: H(a.cookie), body: '{}' });
    assert.equal(c.status, 200);
    const done = await waitDone(app, a.cookie, jobId);
    assert.ok(['cancelled', 'succeeded'].includes(done.status)); // solver เสร็จก่อนยกเลิกก็ถือว่าสำเร็จ ไม่ใช่บั๊ก
    if (done.scheduleId) assert.equal((await fetch(`${app.base}/schedules/${done.scheduleId}`, { headers: { cookie: b.cookie } })).status, 403);
  } finally { await app.close(); }
});

test('worker เริ่มไม่ได้ (PYTHON_BIN ผิด) → failed WORKER_UNAVAILABLE ไม่ค้าง', async () => {
  const app = await startApp({ PYTHON_BIN: '/no/such/python' });
  try {
    const { cookie } = await app.login('u1');
    const ds = await importSample(app, cookie);
    const { jobId } = await (await submit(app, cookie, { datasetId: ds.datasetId, datasetVersion: ds.version, rules: {} }, 'key-dddd-0001')).json();
    const j = await waitDone(app, cookie, jobId, 10000);
    assert.equal(j.status, 'failed');
    assert.equal(j.error.code, 'WORKER_UNAVAILABLE');
  } finally { await app.close(); }
});
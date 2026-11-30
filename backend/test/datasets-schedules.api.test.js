import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, ORIGIN, json } from './helpers.js';
import { loadSample } from './sampleData.js';

let app;
before(async () => { app = await startApp(); });
after(async () => { await app.close(); });

const reqJson = async (method, path, { cookie, origin = ORIGIN, body } = {}) => {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (origin) headers.origin = origin;
  if (cookie) headers.cookie = cookie;
  const res = await fetch(`${app.base}${path}`, {
    method,
    headers,
    body: body !== undefined ? json(body) : undefined,
  });
  const text = await res.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { parsed = text; }
  return { status: res.status, body: parsed, headers: res.headers };
};

test('datasets CRUD: import → list → save → updateTable → validate → cleaned → cleaning-log → decisions', async () => {
  const u1 = await app.login('ds-u1');
  const u2 = await app.login('ds-u2');

  // 1. import 7 ไฟล์จริง
  const imp = await reqJson('POST', '/datasets/import', { cookie: u1.cookie, body: { files: loadSample() } });
  assert.equal(imp.status, 201);
  const { datasetId } = imp.body;

  // 2. list ก่อน save ต้องว่าง
  const list0 = await reqJson('GET', '/datasets', { cookie: u1.cookie });
  assert.equal(list0.status, 200);
  assert.equal(list0.body.some((d) => d.datasetId === datasetId), false);

  // 3. save ชื่อว่าง → 400 · คนอื่น → 403 · เจ้าของ → 200
  const badSave = await reqJson('POST', `/datasets/${datasetId}/save`, { cookie: u1.cookie, body: { name: '   ' } });
  assert.equal(badSave.status, 400);
  assert.equal(badSave.body.error.code, 'SCHEMA_INVALID');

  const otherSave = await reqJson('POST', `/datasets/${datasetId}/save`, { cookie: u2.cookie, body: { name: 'ขโมย' } });
  assert.equal(otherSave.status, 403);
  assert.equal(otherSave.body.error.code, 'FORBIDDEN');

  const okSave = await reqJson('POST', `/datasets/${datasetId}/save`, { cookie: u1.cookie, body: { name: 'ชุดซ้อม 1' } });
  assert.equal(okSave.status, 200);
  assert.equal(okSave.body.name, 'ชุดซ้อม 1');

  // list หลัง save ต้องเจอเฉพาะของ u1
  const listU1 = await reqJson('GET', '/datasets', { cookie: u1.cookie });
  assert.equal(listU1.body.some((d) => d.datasetId === datasetId && d.name === 'ชุดซ้อม 1'), true);
  const listU2 = await reqJson('GET', '/datasets', { cookie: u2.cookie });
  assert.equal(listU2.body.some((d) => d.datasetId === datasetId), false);

  // 4. updateTable → version เพิ่ม
  const cleanedTeacher = await reqJson('GET', `/datasets/${datasetId}/cleaned/teacher`, { cookie: u1.cookie });
  assert.equal(cleanedTeacher.status, 200);
  assert.equal(cleanedTeacher.body.rows.length, 18);

  const upd = await reqJson('PUT', `/datasets/${datasetId}/tables/teacher`, {
    cookie: u1.cookie,
    body: {
      columns: cleanedTeacher.body.columns,
      rows: [...cleanedTeacher.body.rows, ['T99', 'ครูทดสอบ', 'Teacher']],
    },
  });
  assert.equal(upd.status, 200);
  assert.equal(upd.body.version, 2);
  assert.equal(upd.body.counts.teacher, 19);

  // 5. validate ซ้ำ → version เพิ่มเป็น 3
  const val = await reqJson('POST', `/datasets/${datasetId}/validate`, { cookie: u1.cookie, body: {} });
  assert.equal(val.status, 200);
  assert.equal(val.body.version, 3);

  // 6. cleaning-log
  const log = await reqJson('GET', `/datasets/${datasetId}/cleaning-log`, { cookie: u1.cookie });
  assert.equal(log.status, 200);
  assert.ok(Array.isArray(log.body.cleansing));

  // 7. decisions: version เก่า → 409 VERSION_CONFLICT · version ปัจจุบัน → 200
  const staleDec = await reqJson('PUT', `/datasets/${datasetId}/decisions`, {
    cookie: u1.cookie,
    body: { datasetVersion: 1, shared: { '20001-1003': [['G6', 'G7']] }, advisorMap: { G7: 'T18' } },
  });
  assert.equal(staleDec.status, 409);
  assert.equal(staleDec.body.error.code, 'VERSION_CONFLICT');

  const okDec = await reqJson('PUT', `/datasets/${datasetId}/decisions`, {
    cookie: u1.cookie,
    body: { datasetVersion: 3, shared: { '20001-1003': [['G6', 'G7']] }, advisorMap: { G7: 'T18' } },
  });
  assert.equal(okDec.status, 200);
  assert.deepEqual(okDec.body.decisions.shared, { '20001-1003': [['G6', 'G7']] });

  // 8. GET /datasets/:id คืน homeroomOptions (ครู + กลุ่ม + suggested + selected) และ sharedCandidates
  const detail = await reqJson('GET', `/datasets/${datasetId}`, { cookie: u1.cookie });
  assert.equal(detail.status, 200);
  assert.equal(detail.body.homeroomOptions.groups.length, 8);
  assert.equal(detail.body.homeroomOptions.teachers.length, 19);
  const g7 = detail.body.homeroomOptions.groups.find((g) => g.group_id === 'G7');
  assert.deepEqual(g7.selectedTeacherIds, ['T18']);
  assert.ok(detail.body.sharedCandidates.length > 0);

  // 9. advisorMap ที่ระบุ teacher_id ไม่มีอยู่จริง → 422 UNKNOWN_REFERENCE
  const badAdv = await reqJson('PUT', `/datasets/${datasetId}/decisions`, {
    cookie: u1.cookie,
    body: { datasetVersion: 3, shared: {}, advisorMap: { G7: 'NO_SUCH_TEACHER' } },
  });
  assert.equal(badAdv.status, 422);
  assert.equal(badAdv.body.error.code, 'UNKNOWN_REFERENCE');
});

test('schedules list, save และ export?format=report', async () => {
  const u1 = await app.login('sch-u1');
  const u2 = await app.login('sch-u2');

  const imp = await reqJson('POST', '/datasets/import', { cookie: u1.cookie, body: { files: loadSample() } });
  const { datasetId } = imp.body;
  await reqJson('POST', `/datasets/${datasetId}/save`, { cookie: u1.cookie, body: { name: 'ชุดตาราง' } });
  await reqJson('PUT', `/datasets/${datasetId}/decisions`, {
    cookie: u1.cookie,
    body: { datasetVersion: 1, shared: { '20001-1003': [['G6', 'G7']] }, advisorMap: {} },
  });

  // ใส่ schedule จำลองใน adapter เพื่อทดสอบ routes
  const scheduleId = 'sch-test-1';
  await app.adapter.set(`schedules/${scheduleId}`, {
    ownerId: 'sch-u1',
    datasetId,
    datasetVersion: 1,
    createdAt: Date.now(),
    events: [
      { eventId: '20001-1003:G6+G7#1', subject_id: '20001-1003', kind: 'theory', teacher_id: 'T01', room_id: 'R01', timeslot_id: '1', group_ids: ['G6', 'G7'] },
    ],
  });

  // list ก่อน save ต้องไม่เจอ
  const list0 = await reqJson('GET', '/schedules', { cookie: u1.cookie });
  assert.equal(list0.body.some((s) => s.scheduleId === scheduleId), false);

  // save ชื่อว่าง → 400 · คนอื่น → 403 · เจ้าของ → 200
  const badSave = await reqJson('POST', `/schedules/${scheduleId}/save`, { cookie: u1.cookie, body: { name: '' } });
  assert.equal(badSave.status, 400);
  const otherSave = await reqJson('POST', `/schedules/${scheduleId}/save`, { cookie: u2.cookie, body: { name: 'ขโมย' } });
  assert.equal(otherSave.status, 403);
  const okSave = await reqJson('POST', `/schedules/${scheduleId}/save`, { cookie: u1.cookie, body: { name: 'ตารางภาคเรียน 1' } });
  assert.equal(okSave.status, 200);

  // list หลัง save
  const list1 = await reqJson('GET', '/schedules', { cookie: u1.cookie });
  assert.equal(list1.body.some((s) => s.scheduleId === scheduleId && s.name === 'ตารางภาคเรียน 1'), true);

  // export?format=report
  const rep = await reqJson('GET', `/schedules/${scheduleId}/export?format=report`, { cookie: u1.cookie });
  assert.equal(rep.status, 200);
  assert.match(rep.headers.get('content-type'), /text\/markdown/);
  assert.match(rep.body, /รายงานตารางสอน/);
  assert.match(rep.body, /20001-1003/);
  assert.match(rep.body, /G6\+G7/);
});

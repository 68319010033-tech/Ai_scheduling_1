import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { startApp, ORIGIN, json } from './helpers.js';
import { loadSample } from './sampleData.js';
import { parseOutputCsv } from '../src/lib/export/index.js';
import { validateRows } from '../src/lib/validator/index.js';
import { RULES_CONFIG } from '../src/rules.config.js';
import { cleanseDataset } from '../src/lib/cleanse/index.js';

const PY = process.env.PYTHON_BIN || (spawnSync('python3', ['--version']).status === 0 ? 'python3' : 'python');
const hasSolver = spawnSync(PY, ['-c', 'import ortools']).status === 0;
const opts = { skip: !hasSolver && 'ไม่พบ python + ortools' };

const H = (cookie, extra = {}) => ({ 'content-type': 'application/json', origin: ORIGIN, cookie, ...extra });

// advisorMap ที่ครบสำหรับ sample_data (อ้างอิง CLAUDE b.md ภาคผนวก C)
const SAMPLE_ADVISOR_MAP = {
  G1: ['T07', 'T01'],
  G2: 'T08',
  G3: 'T13',
  G4: 'T04',
  G5: 'T01',
  G6: ['T04', 'T01'],
  G7: 'T18',
  G8: 'T04',
};

const SAMPLE_SHARED = {
  '31901-2014': [['G1', 'G3']],
  '31901-2015': [['G2', 'G4']],
};

async function waitDone(app, cookie, jobId, ms = 60000) {
  const t0 = Date.now();
  for (;;) {
    const j = await (await fetch(`${app.base}/solve-jobs/${jobId}`, { headers: { cookie } })).json();
    if (!['queued', 'running'].includes(j.status)) return j;
    if (Date.now() - t0 > ms) throw new Error('job ไม่จบในเวลา');
    await new Promise((r) => setTimeout(r, 100));
  }
}

test('เปิดครบทั้ง 5 เงื่อนไขบนชุดซ้อม 7 ไฟล์จริง → จัดสำเร็จ + validate ผ่านครบ 13 ข้อ + output.csv ถูกต้อง', opts, async () => {
  const app = await startApp({ PYTHON_BIN: PY });
  try {
    const { cookie } = await app.login('r1');
    const imp = await (await fetch(`${app.base}/datasets/import`, {
      method: 'POST', headers: H(cookie), body: json({ files: loadSample() }),
    })).json();

    // บันทึก decisions (advisorMap + shared)
    const decRes = await fetch(`${app.base}/datasets/${imp.datasetId}/decisions`, {
      method: 'PUT',
      headers: H(cookie),
      body: json({ datasetVersion: imp.version, shared: SAMPLE_SHARED, advisorMap: SAMPLE_ADVISOR_MAP }),
    });
    assert.equal(decRes.status, 200);

    const allRules = {
      'room.type_match': true,
      'teacher.leader_meeting': true,
      'class.homeroom': true,
      'time.activity_lock': true,
      'class.shared_groups': true,
    };

    const sub = await fetch(`${app.base}/solve-jobs`, {
      method: 'POST',
      headers: H(cookie, { 'Idempotency-Key': 'rules-all-5-0001' }),
      body: json({ datasetId: imp.datasetId, datasetVersion: imp.version, rules: allRules, seed: 1 }),
    });
    assert.equal(sub.status, 202);
    const { jobId } = await sub.json();

    const job = await waitDone(app, cookie, jobId);
    assert.equal(job.status, 'succeeded', JSON.stringify(job));
    assert.ok(['OPTIMAL', 'FEASIBLE'].includes(job.solver.status));
    for (const path of [`jobs/${jobId}`, `schedules/${job.scheduleId}`]) {
      const stored = await app.adapter.get(path);
      assert.deepEqual(stored.enabledRuleIds, Object.keys(allRules));
      assert.equal(stored.rules, undefined); // Firebase rejects dotted rule IDs as object keys.
    }

    const v = await (await fetch(`${app.base}/schedules/${job.scheduleId}/validate`, {
      method: 'POST', headers: H(cookie), body: '{}',
    })).json();
    assert.equal(v.rules.length, 13);
    assert.equal(v.valid, true, JSON.stringify(v.rules.filter((r) => !r.pass)));

    // output.csv ต้องมี 262 + 8 (homeroom 8 กลุ่ม) = 270 แถว
    const csvRes = await fetch(`${app.base}/schedules/${job.scheduleId}/export?format=csv`, { headers: { cookie } });
    assert.equal(csvRes.status, 200);
    const rows = parseOutputCsv(await csvRes.text());
    assert.equal(rows.length, 270);
  } finally {
    await app.close();
  }
});

test('เปิด class.homeroom โดยยังไม่จับคู่ advisorMap → 409 POLICY_UNRESOLVED', async () => {
  const app = await startApp({ PYTHON_BIN: PY });
  try {
    const { cookie } = await app.login('r2');
    const imp = await (await fetch(`${app.base}/datasets/import`, {
      method: 'POST', headers: H(cookie), body: json({ files: loadSample() }),
    })).json();
    const sub = await fetch(`${app.base}/solve-jobs`, {
      method: 'POST',
      headers: H(cookie, { 'Idempotency-Key': 'rules-hr-unres-1' }),
      body: json({ datasetId: imp.datasetId, datasetVersion: imp.version, rules: { 'class.homeroom': true } }),
    });
    assert.equal(sub.status, 409);
    assert.equal((await sub.json()).error.code, 'POLICY_UNRESOLVED');
  } finally {
    await app.close();
  }
});

test('validator จับผิดเงื่อนไขสวิตช์ทั้ง 5 ข้อได้แม่นยำ', () => {
  const { tables } = cleanseDataset(loadSample());
  const allOn = {
    'room.type_match': true,
    'teacher.leader_meeting': true,
    'class.homeroom': true,
    'time.activity_lock': true,
    'class.shared_groups': true,
  };
  // สร้าง rows จำลองที่จงใจทำผิดทั้ง 5 ข้อ:
  // - 20001-1003 (theory 2, practice 0) ให้ G6 กับ G7 เรียนคนละเวลา และใช้ห้อง R5306 (Computer Lab)
  // - T01 (Leader) สอน slot Tue คาบ 8 (หาจาก tables.timeslot)
  // - 20000-2007 (activity) ลงวัน Mon คาบ 1
  // - ไม่มี HOMEROOM เลย
  const tue8 = tables.timeslot.rows.find((r) => r[1] === 'Tue' && r[2] === '8')[0];
  const mon1 = tables.timeslot.rows.find((r) => r[1] === 'Mon' && r[2] === '1')[0];
  const badRows = [
    { group_id: 'G6', timeslot_id: tue8, subject_id: '20001-1003', teacher_id: 'T01', room_id: 'R5306' },
    { group_id: 'G7', timeslot_id: mon1, subject_id: '20001-1003', teacher_id: 'T01', room_id: 'R5306' },
    { group_id: 'G7', timeslot_id: mon1, subject_id: '20000-2007', teacher_id: 'T02', room_id: '' },
  ];
  const res = validateRows(badRows, tables, RULES_CONFIG, allOn, { shared: { '20001-1003': [['G6', 'G7']] } });
  const byId = Object.fromEntries(res.rules.map((r) => [r.id, r]));
  assert.equal(byId['room.type_match'].pass, false);
  assert.equal(byId['teacher.leader_meeting'].pass, false);
  assert.equal(byId['class.homeroom'].pass, false);
  assert.equal(byId['time.activity_lock'].pass, false);
  assert.equal(byId['class.shared_groups'].pass, false);
});

test('INFEASIBLE → diagnose() คืนเหตุผลว่าเงื่อนไข room.type_match ขัดแย้ง', opts, async () => {
  const app = await startApp({ PYTHON_BIN: PY });
  try {
    const { cookie } = await app.login('diag-1');
    const files = loadSample().map((f) =>
      f.type === 'room' ? { ...f, rows: f.rows.map((r) => [r[0], r[1], 'Computer Lab']) } : f
    );
    const imp = await (await fetch(`${app.base}/datasets/import`, {
      method: 'POST', headers: H(cookie), body: json({ files }),
    })).json();
    const sub = await fetch(`${app.base}/solve-jobs`, {
      method: 'POST',
      headers: H(cookie, { 'Idempotency-Key': 'diag-room-1' }),
      body: json({ datasetId: imp.datasetId, datasetVersion: imp.version, rules: { 'room.type_match': true } }),
    });
    assert.equal(sub.status, 202);
    const { jobId } = await sub.json();
    const job = await waitDone(app, cookie, jobId);
    assert.equal(job.status, 'failed');
    assert.equal(job.solver.status, 'INFEASIBLE');
    assert.ok(Array.isArray(job.diagnosis) && job.diagnosis.length > 0, JSON.stringify(job));
    assert.ok(job.diagnosis.some((d) => d.rules.includes('room.type_match')), JSON.stringify(job.diagnosis));
  } finally {
    await app.close();
  }
});

test('INFEASIBLE → diagnose() จับครู Leader งานเกินเพราะติดประชุมได้', opts, async () => {
  const app = await startApp({ PYTHON_BIN: PY });
  try {
    const { cookie } = await app.login('diag-2');
    const files = [
      { type: 'teacher', headers: ['teacher_id', 'teacher_name', 'role'], rows: [['T01', 'ครูก', 'Leader']] },
      { type: 'student_group', headers: ['group_id', 'group_name', 'student_count', 'advisor'], rows: [['G1', 'กลุ่ม1', '20', 'ครูก']] },
      { type: 'room', headers: ['room_id', 'room_name', 'room_type'], rows: [['R1', 'ห้อง1', 'Theory']] },
      { type: 'subject', headers: ['subject_id', 'subject_name', 'theory', 'practice', 'credit'], rows: [['S1', 'วิชา1', '2', '0', '2']] },
      { type: 'teach', headers: ['teacher_id', 'subject_id'], rows: [['T01', 'S1']] },
      { type: 'register', headers: ['group_id', 'subject_id'], rows: [['G1', 'S1']] },
      { type: 'timeslot', headers: ['timeslot_id', 'day', 'period', 'start', 'end'], rows: [['1', 'Tue', '7', '14:00', '15:00'], ['2', 'Tue', '8', '15:00', '16:00']] },
    ];
    const imp = await (await fetch(`${app.base}/datasets/import`, {
      method: 'POST', headers: H(cookie), body: json({ files }),
    })).json();
    const sub = await fetch(`${app.base}/solve-jobs`, {
      method: 'POST',
      headers: H(cookie, { 'Idempotency-Key': 'diag-lm-1' }),
      body: json({ datasetId: imp.datasetId, datasetVersion: imp.version, rules: { 'teacher.leader_meeting': true } }),
    });
    assert.equal(sub.status, 202);
    const { jobId } = await sub.json();
    const job = await waitDone(app, cookie, jobId);
    assert.equal(job.status, 'failed');
    assert.equal(job.solver.status, 'INFEASIBLE');
    assert.ok(job.diagnosis.some((d) => d.rules.includes('teacher.leader_meeting')), JSON.stringify(job.diagnosis));
  } finally {
    await app.close();
  }
});

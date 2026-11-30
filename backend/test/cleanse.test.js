import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSample } from './sampleData.js';
import { cleanseDataset, checkImportBody } from '../src/lib/cleanse/index.js';
import { importDataset } from '../src/lib/datasets.js';

// ชุดเล็กสำหรับเทสต์ข้อมูลสกปรก
const small = () => [
  { type: 'teacher', headers: ['teacher_id', 'teacher_name', 'role'], rows: [['T01', 'A', 'Leader'], ['T02', 'B', 'Teacher']] },
  { type: 'student_group', headers: ['group_id', 'group_name', 'student_count', 'advisor'], rows: [['G1', 'g1', '14', 'x']] },
  { type: 'room', headers: ['room_id', 'room_name', 'room_type'], rows: [['R1', '1', 'Theory']] },
  { type: 'subject', headers: ['subject_id', 'subject_name', 'theory', 'practice', 'credit'], rows: [['S1', 's', '2', '1', '3']] },
  { type: 'teach', headers: ['teacher_id', 'subject_id'], rows: [['T01', 'S1']] },
  { type: 'register', headers: ['group_id', 'subject_id'], rows: [['G1', 'S1']] },
  { type: 'timeslot', headers: ['timeslot_id', 'day', 'period', 'start', 'end'], rows: [['1', 'Mon', '1', '08:00', '09:00']] },
];
const withFile = (type, fn) => small().map((f) => (f.type === type ? fn(f) : f));
const codes = (r, sev) => r.issues.filter((i) => !sev || i.severity === sev).map((i) => i.code);

test('ชุดจริง 7 ไฟล์: จำนวนตรง และไม่มี issue ที่บล็อก', () => {
  const r = cleanseDataset(loadSample());
  assert.deepEqual(r.counts, { teacher: 18, student_group: 8, room: 23, subject: 43, teach: 50, register: 70, timeslot: 60 });
  assert.deepEqual(r.issues, []);
  // ชุดสะอาด: ล้างอย่างเดียวคือ BOM ที่หัวไฟล์ละ 1 ครั้ง
  assert.deepEqual(r.cleansing.map((c) => c.action), Array(7).fill('bom_removed'));
  assert.equal(r.tables.teach.rows[0].join(','), 'T01,30000-2002');
  assert.equal(r.tables.timeslot.rows[0][0], '1'); // รหัสยังเป็น string
});

test('ตัดช่องว่าง + 14.0→14 + ไม่แตะรหัส', () => {
  const r = cleanseDataset(withFile('student_group', (f) => ({ ...f, rows: [[' G1 ', 'g1', '14.0', 'x']] })));
  assert.equal(r.tables.student_group.rows[0][0], 'G1');
  assert.equal(r.tables.student_group.rows[0][2], '14');
  const acts = r.cleansing.map((c) => c.action);
  assert.ok(acts.includes('trim') && acts.includes('number_normalized'));
  assert.deepEqual(codes(r), []);
  // รหัสเป็น "1.0" ต้องไม่ถูกแปลง (timeslot_id ไม่ใช่คอลัมน์ตัวเลข)
  const r2 = cleanseDataset(withFile('timeslot', (f) => ({ ...f, rows: [['1.0', 'Mon', '1.0', '08:00', '09:00']] })));
  assert.equal(r2.tables.timeslot.rows[0][0], '1.0');
  assert.equal(r2.tables.timeslot.rows[0][2], '1');
});

test('BOM ที่หัวคอลัมน์แรกถูกตัดและบันทึก', () => {
  const r = cleanseDataset(withFile('teacher', (f) => ({ ...f, headers: ['\uFEFFteacher_id', 'teacher_name', 'role'] })));
  assert.deepEqual(codes(r), []);
  const c = r.cleansing.find((x) => x.action === 'bom_removed');
  assert.equal(c.file, 'teacher');
  assert.equal(c.column, 'teacher_id');
});

test('แถวซ้ำทั้งแถว → ลบและบันทึก · ซ้ำคีย์แต่ข้อมูลต่าง → รายงาน ไม่ลบ', () => {
  const r = cleanseDataset(withFile('teach', (f) => ({ ...f, rows: [['T01', 'S1'], ['T01', 'S1'], [' T01', 'S1 ']] })));
  assert.equal(r.counts.teach, 1);
  const dropped = r.cleansing.filter((c) => c.action === 'duplicate_row_dropped');
  assert.deepEqual(dropped.map((d) => d.row), [3, 4]);
  assert.deepEqual(codes(r), []);

  const r2 = cleanseDataset(withFile('teacher', (f) => ({ ...f, rows: [['T01', 'A', 'Leader'], ['T01', 'Z', 'Teacher']] })));
  assert.equal(r2.counts.teacher, 2); // ไม่ลบ
  const k = r2.issues.find((i) => i.code === 'DUPLICATE_KEY');
  assert.equal(k.severity, 'block');
  assert.equal(k.row, 3);
});

test('อ้างอิงไม่เจอ → UNKNOWN_REFERENCE พร้อมไฟล์/แถว/คอลัมน์/ค่า', () => {
  const r = cleanseDataset(withFile('register', (f) => ({ ...f, rows: [['G1', 'S1'], ['G9', 'S1'], ['G1', 'S404']] })));
  const u = r.issues.filter((i) => i.code === 'UNKNOWN_REFERENCE');
  assert.deepEqual(u.map((i) => [i.file, i.row, i.column, i.value]), [
    ['register', 3, 'group_id', 'G9'],
    ['register', 4, 'subject_id', 'S404'],
  ]);
});

test('คอลัมน์ขาด/เกิน/ซ้ำ', () => {
  const miss = cleanseDataset(withFile('room', (f) => ({ ...f, headers: ['room_id', 'room_name'], rows: [['R1', '1']] })));
  assert.ok(codes(miss, 'block').includes('MISSING_COLUMN'));
  assert.equal(miss.counts.room, 0);
  const extra = cleanseDataset(withFile('room', (f) => ({ ...f, headers: [...f.headers, 'capacity'], rows: [['R1', '1', 'Theory', '40']] })));
  assert.deepEqual(codes(extra), ['EXTRA_COLUMN']);
  assert.equal(extra.issues[0].severity, 'warn');
  assert.deepEqual(extra.tables.room.rows[0], ['R1', '1', 'Theory']);
  const dup = cleanseDataset(withFile('room', (f) => ({ ...f, headers: [...f.headers, 'room_id'], rows: [['R1', '1', 'Theory', 'R2']] })));
  assert.ok(codes(dup, 'block').includes('DUPLICATE_COLUMN'));
});

test('สลับลำดับคอลัมน์ได้ (จับตามชื่อ)', () => {
  const r = cleanseDataset(withFile('teach', (f) => ({ ...f, headers: ['subject_id', 'teacher_id'], rows: [['S1', 'T01']] })));
  assert.deepEqual(r.tables.teach.rows[0], ['T01', 'S1']);
  assert.deepEqual(codes(r), []);
});

test('ตัวเลขผิด / ว่างในช่องบังคับ / ความยาวแถว / รูปแบบเวลา / ไฟล์ขาด', () => {
  const bad = cleanseDataset(withFile('subject', (f) => ({ ...f, rows: [['S1', 's', '2.5', '', '3']] })));
  assert.deepEqual(codes(bad).sort(), ['BAD_NUMBER', 'EMPTY_REQUIRED']);
  const len = cleanseDataset(withFile('teach', (f) => ({ ...f, rows: [['T01', 'S1'], ['T01']] })));
  assert.deepEqual(codes(len), ['ROW_LENGTH_MISMATCH']);
  assert.equal(len.counts.teach, 1);
  const t = cleanseDataset(withFile('timeslot', (f) => ({ ...f, rows: [['1', 'Mon', '1', '8am', '09:00']] })));
  assert.deepEqual(codes(t), ['BAD_VALUE']);
  const miss = cleanseDataset(small().filter((f) => f.type !== 'timeslot'));
  assert.deepEqual(miss.issues.map((i) => [i.code, i.file]), [['MISSING_FILE', 'timeslot']]);
});

test('checkImportBody ปฏิเสธรูปแบบผิด', () => {
  const bad = (body) => assert.throws(() => checkImportBody(body), (e) => e.code === 'SCHEMA_INVALID' && e.status === 400);
  bad(undefined);
  bad({});
  bad({ files: [] });
  bad({ files: [{ type: 'nope', headers: [], rows: [] }] });
  bad({ files: [{ type: 'room', headers: ['a'], rows: [[1]] }] }); // ตัวเลขไม่ใช่ string
  bad({ files: [{ type: 'room', headers: ['a'], rows: [] }, { type: 'room', headers: ['a'], rows: [] }] }); // type ซ้ำ
  assert.equal(checkImportBody({ files: small() }).length, 7);
});

test('importDataset เก็บลง adapter พร้อม ownerId + raw และไม่มีค่า undefined', async () => {
  const store = new Map();
  const adapter = { set: async (p, v) => void store.set(p, v) };
  const out = await importDataset({ adapter, userId: 'u1', body: { files: loadSample() } });
  assert.equal(out.version, 1);
  assert.deepEqual(out.issues, []);
  const saved = store.get(`datasets/${out.datasetId}`);
  assert.equal(saved.ownerId, 'u1');
  assert.equal(saved.raw.length, 7);
  assert.ok(saved.raw[0].headers[0].startsWith('\uFEFF')); // ต้นฉบับยังมี BOM ไว้เทียบ
  assert.equal(saved.tables.teacher.rows.length, 18);
  const noUndef = (v) => v !== undefined && (v === null || typeof v !== 'object' || Object.values(v).every(noUndef));
  assert.ok(noUndef(saved));
});
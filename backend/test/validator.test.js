import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRows, BASE_RULES } from '../src/lib/validator/index.js';
import { toOutputCsv, parseOutputCsv, OUTPUT_HEADER } from '../src/lib/export/index.js';

// ข้อมูลจิ๋ว: 2 กลุ่ม · ช่อง 1–6 วันจันทร์ (คาบ 5 = พักเที่ยง) + 1–2 วันอังคาร
const T = (columns, rows) => ({ columns, rows });
const tables = {
  teacher: T(['teacher_id', 'teacher_name', 'role'], [['T1', 'a', 'Teacher'], ['T2', 'b', 'Teacher']]),
  student_group: T(['group_id', 'group_name', 'student_count', 'advisor'], [['G1', 'g1', '10', ''], ['G2', 'g2', '10', '']]),
  room: T(['room_id', 'room_name', 'room_type'], [['R1', 'r1', 'Theory'], ['R2', 'r2', 'Theory']]),
  subject: T(['subject_id', 'subject_name', 'theory', 'practice', 'credit'], [['S1', 's1', '1', '1', '2'], ['S2', 's2', '1', '0', '1']]),
  teach: T(['teacher_id', 'subject_id'], [['T1', 'S1'], ['T2', 'S2'], ['T1', 'S2']]),
  register: T(['group_id', 'subject_id'], [['G1', 'S1'], ['G1', 'S2'], ['G2', 'S1']]),
  timeslot: T(['timeslot_id', 'day', 'period', 'start', 'end'], [
    ['1', 'Mon', '1', '8:00', '9:00'], ['2', 'Mon', '2', '9:00', '10:00'], ['3', 'Mon', '3', '10:00', '11:00'],
    ['4', 'Mon', '4', '11:00', '12:00'], ['5', 'Mon', '5', '12:00', '13:00'], ['6', 'Mon', '6', '13:00', '14:00'],
    ['7', 'Tue', '1', '8:00', '9:00'], ['8', 'Tue', '2', '9:00', '10:00']]),
};
const base = { lunchPeriod: 5, maxPeriodsPerDay: 10 };
const R = (g, t, s, te, r) => ({ group_id: g, timeslot_id: t, subject_id: s, teacher_id: te, room_id: r });
const good = () => [
  R('G1', '1', 'S1', 'T1', 'R1'), R('G1', '2', 'S1', 'T1', 'R1'), R('G1', '3', 'S2', 'T2', 'R1'),
  R('G2', '3', 'S1', 'T1', 'R2'), R('G2', '4', 'S1', 'T1', 'R2'),
];
const failing = (res) => res.rules.filter((r) => !r.pass).map((r) => r.id);

test('ตารางถูกต้อง → valid และทุกเงื่อนไขฐานผ่าน', () => {
  const r = validateRows(good(), tables, base);
  assert.equal(r.valid, true, JSON.stringify(failing(r)));
  assert.equal(r.rules.length, BASE_RULES.length);
});

test('ทุกเงื่อนไขมีคู่ ผ่าน/ไม่ผ่าน (แก้ตารางที่ถูกทีละจุด → ต้องจับข้อนั้นได้)', () => {
  const cases = [
    ['base.references', (rows) => { rows[0].room_id = 'RX'; }],
    ['base.registered_periods', (rows) => rows.pop()], // G2 วิชา S1 เหลือ 1 คาบ ต้อง 2
    ['base.no_lunch', (rows) => { rows[4].timeslot_id = '5'; }],
    ['base.group_clash', (rows) => { rows[1].timeslot_id = '1'; rows[1].room_id = 'R2'; }],
    ['base.teacher_clash', (rows) => { rows[2].teacher_id = 'T1'; }], // T1 สอน S2(R1) กับ S1(R2) พร้อมกันช่อง 3
    ['base.room_clash', (rows) => { rows[3].room_id = 'R1'; }],
    ['base.teacher_subject', (rows) => { rows[0].teacher_id = 'T2'; rows[1].teacher_id = 'T2'; }], // T2 ไม่ได้สอน S1
    ['base.consecutive_block', (rows) => { rows[1].timeslot_id = '4'; }], // G1 S1 คาบ 1 กับ 4 ไม่ติดกัน
  ];
  for (const [id, mutate] of cases) {
    const rows = good();
    mutate(rows);
    const res = validateRows(rows, tables, base);
    assert.ok(failing(res).includes(id), `${id}: ไม่ถูกจับ (ที่ไม่ผ่าน: ${failing(res)})`);
    assert.equal(res.valid, false);
  }
});

test('เกิน N คาบ/วัน/กลุ่ม → base.max_per_day', () => {
  const res = validateRows(good(), tables, { lunchPeriod: 5, maxPeriodsPerDay: 2 });
  assert.ok(failing(res).includes('base.max_per_day'));
  assert.equal(validateRows(good(), tables, { lunchPeriod: 5, maxPeriodsPerDay: 3 }).rules.find((r) => r.id === 'base.max_per_day').pass, true);
});

test('เรียนร่วม (ครู/ห้อง/วิชา/เวลาเดียวกัน หลายกลุ่ม) ไม่ถูกนับว่าชน · ห้องต่างกัน = ครูชน', () => {
  const t = { ...tables, register: T(['group_id', 'subject_id'], [['G1', 'S1'], ['G2', 'S1']]) };
  const shared = [R('G1', '1', 'S1', 'T1', 'R1'), R('G1', '2', 'S1', 'T1', 'R1'), R('G2', '1', 'S1', 'T1', 'R1'), R('G2', '2', 'S1', 'T1', 'R1')];
  const ok = validateRows(shared, t, base);
  assert.equal(ok.valid, true, JSON.stringify(failing(ok)));
  shared[2].room_id = 'R2'; // ครูเดียวสอน 2 ห้องพร้อมกัน
  assert.ok(failing(validateRows(shared, t, base)).includes('base.teacher_clash'));
});

test('ตัวอย่างความผิดไม่เกิน 5 และบอกกลุ่ม/ครู/ห้อง/เวลา', () => {
  const rows = good();
  for (let i = 0; i < 8; i++) rows.push(R('G1', '1', 'S2', 'T2', 'R1'));
  const res = validateRows(rows, tables, base).rules.find((r) => r.id === 'base.registered_periods');
  assert.ok(res.examples.length <= 5);
  assert.ok(res.violations >= 1 && res.examples[0].group_id);
});

test('base ไม่ครบ → throw (ไม่เดาค่า)', () => {
  assert.throws(() => validateRows(good(), tables, {}), /lunchPeriod/);
});

test('output.csv round trip: หัวเป๊ะ · ไม่มี BOM · อ่านกลับได้ · หัวผิดโดน throw', () => {
  const rows = good();
  const text = toOutputCsv(rows);
  assert.equal(text.split('\n')[0], 'group_id,timeslot_id,subject_id,teacher_id,room_id');
  assert.ok(!text.startsWith('\uFEFF'));
  assert.deepEqual(parseOutputCsv(text), rows);
  assert.deepEqual(parseOutputCsv('\uFEFF' + text.replace(/\n/g, '\r\n')), rows);
  assert.throws(() => parseOutputCsv('a,b\n1,2\n'), /หัวไฟล์/);
  assert.throws(() => parseOutputCsv(OUTPUT_HEADER.join(',') + '\nG1,1\n'), /ช่อง/);
  const tricky = [R('G1', '1', 'S,1', 'T"1', 'R1')];
  assert.deepEqual(parseOutputCsv(toOutputCsv(tricky)), tricky);
});
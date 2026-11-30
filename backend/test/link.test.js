import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadSample } from './sampleData.js';
import { cleanseDataset } from '../src/lib/cleanse/index.js';
import { buildEvents, findSharedCandidates } from '../src/lib/link/index.js';

const real = () => structuredClone(cleanseDataset(loadSample()).tables);
const codes = (r) => r.problems.map((p) => p.code);

test('ชุดจริง (ไม่เรียนร่วม): 70 event · 262 คาบ (ทฤษฎี 73 + ปฏิบัติ 189) · ไม่มีปัญหา', () => {
  const r = buildEvents(real());
  assert.deepEqual(r.problems, []);
  assert.equal(r.summary.events, 70); // = จำนวนแถว register
  assert.equal(r.summary.eventPeriods, 262);
  assert.equal(r.summary.groupPeriods, 262);
  assert.equal(r.summary.theoryGroupPeriods, 73);
  assert.equal(r.summary.practiceGroupPeriods, 189);
  assert.deepEqual(r.summary.groupLoad, { G1: 47, G2: 42, G3: 35, G4: 35, G5: 35, G6: 17, G7: 27, G8: 24 });
  assert.ok(r.events.every((e) => !e.shared && e.group_ids.length === 1 && e.teacher_ids.length > 0));
});

test('วิชากิจกรรมจาก rules.config ถูกติดธง · วิชาอื่นไม่ติด', () => {
  const r = buildEvents(real());
  const act = r.events.filter((e) => e.isActivity).map((e) => e.eventId).sort();
  assert.deepEqual(act, ['20000-2007:G7', '30000-2002:G3', '30000-2002:G4', '30000-2002:G5', '30000-2004:G1', '30000-2004:G2']);
  assert.ok(!r.events.find((e) => e.subject_id === '20901-8503').isActivity);
});

test('เรียนร่วม 2 กลุ่ม → รวมเป็น event เดียว · คาบของ solver ลด แต่คาบรวมทุกกลุ่มเท่าเดิม', () => {
  const r = buildEvents(real(), { shared: { '31901-2007': [['G3', 'G4']] } });
  assert.deepEqual(r.problems, []);
  assert.equal(r.summary.events, 69);
  assert.equal(r.summary.eventPeriods, 262 - 5);
  assert.equal(r.summary.groupPeriods, 262);
  const e = r.events.find((x) => x.subject_id === '31901-2007');
  assert.deepEqual([e.eventId, e.group_ids, e.shared], ['31901-2007:G3+G4', ['G3', 'G4'], true]);
  assert.deepEqual(r.summary.groupLoad.G3, 35);
});

test('วิชา 3 กลุ่ม เลือก 2 กลุ่มเรียนร่วม ที่เหลือแยก', () => {
  const r = buildEvents(real(), { shared: { '31901-2012': [['G5', 'G3']] } });
  const ev = r.events.filter((x) => x.subject_id === '31901-2012').map((x) => x.eventId);
  assert.deepEqual(ev, ['31901-2012:G3+G5', '31901-2012:G4']);
});

test('ตัวเลือกเรียนร่วมผิด → SHARED_DECISION_INVALID (block) และไม่ใช้ชุดนั้น', () => {
  const r = buildEvents(real(), {
    shared: {
      '31901-2007': [['G3']], // น้อยกว่า 2 กลุ่ม
      '31901-2002': [['G1', 'G9']], // G9 ไม่ได้ลงทะเบียน
      '31901-2012': [['G3', 'G4'], ['G4', 'G5']], // G4 ซ้ำสองชุด
      'NOPE-0000': [['G1', 'G2']], // ไม่มีวิชานี้
    },
  });
  assert.deepEqual(codes(r), ['SHARED_DECISION_INVALID', 'SHARED_DECISION_INVALID', 'SHARED_DECISION_INVALID', 'SHARED_DECISION_INVALID']);
  assert.ok(r.problems.every((p) => p.severity === 'block'));
  assert.equal(r.events.find((x) => x.subject_id === '31901-2007' && x.group_ids.length > 1), undefined);
  // ชุดแรก (G3,G4) ของ 31901-2012 ใช้ได้ ชุดที่สองที่ซ้ำไม่ถูกใช้
  assert.deepEqual(r.events.filter((x) => x.subject_id === '31901-2012').map((x) => x.eventId), ['31901-2012:G3+G4', '31901-2012:G5']);
});

test('วิชามีกลุ่มแต่ไม่มีครู → SUBJECT_NO_TEACHER (block) ยังสร้าง event ด้วย teacher_ids ว่าง', () => {
  const t = real();
  t.teach.rows = t.teach.rows.filter((row) => row[1] !== '31901-2007');
  const r = buildEvents(t);
  assert.deepEqual(codes(r), ['SUBJECT_NO_TEACHER']);
  assert.equal(r.problems[0].severity, 'block');
  assert.deepEqual(r.events.filter((e) => e.subject_id === '31901-2007').map((e) => e.teacher_ids), [[], []]);
});

test('วิชา 0 คาบ → ZERO_PERIODS (warn) ไม่สร้าง event · วิชาไม่มีผู้ลงทะเบียน → ไม่มี event เฉยๆ', () => {
  const t = real();
  const s = t.subject.rows.find((row) => row[0] === '30000-1202');
  s[2] = '0'; s[3] = '0';
  t.register.rows = t.register.rows.filter((row) => row[1] !== '20000-1208');
  const r = buildEvents(t);
  assert.deepEqual(codes(r), ['ZERO_PERIODS']);
  assert.equal(r.problems[0].severity, 'warn');
  assert.ok(!r.events.some((e) => e.subject_id === '30000-1202' || e.subject_id === '20000-1208'));
});

test('วิชากิจกรรมที่จำนวนคาบไม่ตรงช่องที่ล็อก / ไม่มีในข้อมูล → warn', () => {
  const config = { activity: { day: 'Wed', periods: [8, 9, 10], subjects: ['20000-2007', 'NOPE-0000'] } };
  const r = buildEvents(real(), { config });
  assert.deepEqual(codes(r).sort(), ['ACTIVITY_PERIODS_MISMATCH', 'ACTIVITY_SUBJECT_UNKNOWN']);
  assert.ok(r.problems.every((p) => p.severity === 'warn'));
});

test('findSharedCandidates: 21 วิชา · วิชาที่ครูน้อยกว่ากลุ่มอยู่บนสุด', () => {
  const c = findSharedCandidates(real());
  assert.equal(c.length, 21);
  assert.equal(c.filter((x) => x.teacherShortage).length, 17);
  const firstOk = c.findIndex((x) => !x.teacherShortage);
  assert.ok(c.slice(0, firstOk).every((x) => x.teacherShortage) && c.slice(firstOk).every((x) => !x.teacherShortage));
  assert.deepEqual(c.find((x) => x.subject_id === '30000-2002').teacher_ids, ['T01', 'T04', 'T13']);
});

test('ผลซ้ำได้ และไม่แก้ตารางที่ส่งเข้า', () => {
  const t = real();
  const before = JSON.stringify(t);
  const a = buildEvents(t, { shared: { '31901-2007': [['G3', 'G4']] } });
  const b = buildEvents(t, { shared: { '31901-2007': [['G3', 'G4']] } });
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(t), before);
});
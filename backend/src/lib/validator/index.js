import { RULES_CONFIG } from '../../rules.config.js';

// ตัวตรวจตาราง — แยกจาก solver (ไม่ import อะไรจาก solver/link) · ตรวจจากแถว output เท่านั้น
// rows = [{group_id,timeslot_id,subject_id,teacher_id,room_id}] 1 แถว = 1 กลุ่ม × 1 คาบ
// เรียนร่วม = หลายกลุ่มใช้ (ครู,ห้อง,วิชา,เวลา) เดียวกัน → ไม่นับว่าชน
export const BASE_RULES = [
  { id: 'base.references', name: 'รหัสทุกตัวต้องมีอยู่ในข้อมูลต้นทาง' },
  { id: 'base.registered_periods', name: 'วิชาและจำนวนคาบของแต่ละกลุ่มตรงกับ register' },
  { id: 'base.no_lunch', name: 'ไม่จัดคาบพักเที่ยง' },
  { id: 'base.max_per_day', name: 'ไม่เกินจำนวนคาบต่อวันต่อกลุ่ม' },
  { id: 'base.group_clash', name: 'กลุ่มเรียนไม่ชนเวลา' },
  { id: 'base.teacher_clash', name: 'ครูไม่ชนเวลา' },
  { id: 'base.room_clash', name: 'ห้องไม่ซ้อนกัน' },
  { id: 'base.teacher_subject', name: 'ครูสอนเฉพาะวิชาที่อยู่ใน teach' },
];

const MAX_EXAMPLES = 5;
const SEP = '\u0000';
const toObjects = (t) => t.rows.map((r) => Object.fromEntries(t.columns.map((c, i) => [c, r[i]])));

export function validateRows(rows, tables, base = RULES_CONFIG.base) {
  if (!base || !Number.isInteger(base.lunchPeriod) || !Number.isInteger(base.maxPeriodsPerDay)) {
    throw new Error('rules.config base ต้องมี lunchPeriod และ maxPeriodsPerDay (จำนวนเต็ม)');
  }
  const slots = new Map(toObjects(tables.timeslot).map((s) => [s.timeslot_id, s]));
  const groups = new Set(toObjects(tables.student_group).map((g) => g.group_id));
  const rooms = new Set(toObjects(tables.room).map((r) => r.room_id));
  const teachers = new Set(toObjects(tables.teacher).map((t) => t.teacher_id));
  const subjects = new Map(toObjects(tables.subject).map((s) => [s.subject_id, s]));
  const teach = new Set(toObjects(tables.teach).map((t) => t.teacher_id + SEP + t.subject_id));
  const registered = new Set(toObjects(tables.register).map((r) => r.group_id + SEP + r.subject_id));

  const found = Object.fromEntries(BASE_RULES.map((r) => [r.id, []]));
  const add = (id, message, extra = {}) => found[id].push({ message, ...extra });
  const where = (r) => ({ group_id: r.group_id, teacher_id: r.teacher_id, room_id: r.room_id, timeslot_id: r.timeslot_id, subject_id: r.subject_id });

  for (const r of rows) {
    if (!groups.has(r.group_id)) add('base.references', `ไม่พบกลุ่ม ${r.group_id}`, where(r));
    if (!slots.has(r.timeslot_id)) add('base.references', `ไม่พบช่องเวลา ${r.timeslot_id}`, where(r));
    if (!subjects.has(r.subject_id)) add('base.references', `ไม่พบวิชา ${r.subject_id}`, where(r));
    if (!teachers.has(r.teacher_id)) add('base.references', `ไม่พบครู ${r.teacher_id}`, where(r));
    if (!rooms.has(r.room_id)) add('base.references', `ไม่พบห้อง "${r.room_id}"`, where(r));
    if (!teach.has(r.teacher_id + SEP + r.subject_id)) add('base.teacher_subject', `ครู ${r.teacher_id} ไม่ได้สอนวิชา ${r.subject_id} (ไม่อยู่ใน teach)`, where(r));
    const s = slots.get(r.timeslot_id);
    if (s && Number(s.period) === base.lunchPeriod) add('base.no_lunch', `กลุ่ม ${r.group_id} มีเรียนคาบพักเที่ยง (${s.day} คาบ ${s.period})`, where(r));
  }

  // จำนวนคาบต่อ (กลุ่ม,วิชา) ต้องเท่า theory+practice และต้องเป็นวิชาที่ลงทะเบียน
  const count = new Map();
  for (const r of rows) {
    const k = r.group_id + SEP + r.subject_id;
    count.set(k, (count.get(k) ?? 0) + 1);
  }
  for (const [k, n] of count) {
    const [g, sid] = k.split(SEP);
    if (!registered.has(k)) { add('base.registered_periods', `กลุ่ม ${g} ไม่ได้ลงทะเบียนวิชา ${sid} แต่มีในตาราง`, { group_id: g, subject_id: sid }); continue; }
    const s = subjects.get(sid);
    const want = s ? Number(s.theory) + Number(s.practice) : null;
    if (want !== null && n !== want) add('base.registered_periods', `กลุ่ม ${g} วิชา ${sid} มี ${n} คาบ ต้องมี ${want}`, { group_id: g, subject_id: sid });
  }
  for (const k of registered) {
    if (count.has(k)) continue;
    const [g, sid] = k.split(SEP);
    const s = subjects.get(sid);
    if (s && Number(s.theory) + Number(s.practice) > 0) add('base.registered_periods', `กลุ่ม ${g} วิชา ${sid} ไม่มีในตารางเลย`, { group_id: g, subject_id: sid });
  }

  // ไม่เกิน N คาบ/วัน/กลุ่ม
  const perDay = new Map();
  for (const r of rows) {
    const s = slots.get(r.timeslot_id);
    if (!s) continue;
    const k = r.group_id + SEP + s.day;
    perDay.set(k, (perDay.get(k) ?? 0) + 1);
  }
  for (const [k, n] of perDay) {
    if (n > base.maxPeriodsPerDay) {
      const [g, day] = k.split(SEP);
      add('base.max_per_day', `กลุ่ม ${g} วัน ${day} มี ${n} คาบ เกิน ${base.maxPeriodsPerDay}`, { group_id: g });
    }
  }

  // กลุ่มชน: กลุ่มเดียวมี >1 แถวในช่องเวลาเดียว
  const gSlot = new Map();
  for (const r of rows) {
    const k = r.group_id + SEP + r.timeslot_id;
    gSlot.set(k, (gSlot.get(k) ?? 0) + 1);
  }
  for (const [k, n] of gSlot) {
    if (n > 1) { const [g, t] = k.split(SEP); add('base.group_clash', `กลุ่ม ${g} มี ${n} วิชาในช่องเวลา ${t}`, { group_id: g, timeslot_id: t }); }
  }

  // ครูชน/ห้องซ้อน: ช่องเวลาเดียวกันต้องเป็น "เหตุการณ์เดียว" (วิชา+อีกฝั่งเหมือนกัน) = เรียนร่วม จึงไม่ชน
  const clash = (ruleId, keyOf, sigOf, label) => {
    const m = new Map();
    for (const r of rows) {
      const key = keyOf(r);
      if (key === null) continue;
      if (!m.has(key)) m.set(key, { sigs: new Set(), sample: r });
      m.get(key).sigs.add(sigOf(r));
    }
    for (const [key, v] of m) {
      if (v.sigs.size > 1) add(ruleId, `${label} ${key.split(SEP)[0]} ถูกใช้ ${v.sigs.size} เหตุการณ์ในช่องเวลา ${key.split(SEP)[1]}`, where(v.sample));
    }
  };
  clash('base.teacher_clash', (r) => r.teacher_id + SEP + r.timeslot_id, (r) => r.subject_id + SEP + r.room_id, 'ครู');
  clash('base.room_clash', (r) => (r.room_id === '' ? null : r.room_id + SEP + r.timeslot_id), (r) => r.subject_id + SEP + r.teacher_id, 'ห้อง');

  const out = BASE_RULES.map((rule) => {
    const v = found[rule.id];
    return { id: rule.id, name: rule.name, severity: 'block', pass: v.length === 0, violations: v.length, examples: v.slice(0, MAX_EXAMPLES) };
  });
  return { valid: out.every((r) => r.pass), rules: out };
}
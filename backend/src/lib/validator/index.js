import { RULES_CONFIG } from '../../rules.config.js';
import { RULE_CATALOG } from '../../routes/rules.js';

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
  { id: 'base.consecutive_block', name: 'วิชาเดียวกันเรียนต่อเนื่องติดกันอย่างน้อยวันละ 2 คาบ' },
];

const MAX_EXAMPLES = 5;
const SEP = '\u0000';
const toObjects = (t) => t.rows.map((r) => Object.fromEntries(t.columns.map((c, i) => [c, r[i]])));

export function validateRows(rows, tables, cfgOrBase = RULES_CONFIG, enabledRules = {}, decisions = {}, roomPolicy) {
  const fullCfg = cfgOrBase && 'base' in cfgOrBase ? cfgOrBase : { ...RULES_CONFIG, base: cfgOrBase };
  const base = fullCfg.base;
  if (!base || !Number.isInteger(base.lunchPeriod) || !Number.isInteger(base.maxPeriodsPerDay)) {
    throw new Error('rules.config base ต้องมี lunchPeriod และ maxPeriodsPerDay (จำนวนเต็ม)');
  }
  const slots = new Map(toObjects(tables.timeslot).map((s) => [s.timeslot_id, s]));
  const groupObjs = toObjects(tables.student_group);
  const groups = new Set(groupObjs.map((g) => g.group_id));
  const roomObjs = toObjects(tables.room);
  const rooms = new Map(roomObjs.map((r) => [r.room_id, r]));
  const teacherObjs = toObjects(tables.teacher);
  const teachers = new Map(teacherObjs.map((t) => [t.teacher_id, t]));
  const subjects = new Map(toObjects(tables.subject).map((s) => [s.subject_id, s]));
  const teach = new Set(toObjects(tables.teach).map((t) => t.teacher_id + SEP + t.subject_id));
  const registered = new Set(toObjects(tables.register).map((r) => r.group_id + SEP + r.subject_id));

  const useHomeroom = enabledRules['class.homeroom'] === true;
  const homeroomId = fullCfg.homeroom?.subjectId ?? 'HOMEROOM';
  const activitySet = new Set(fullCfg.activity?.subjects ?? []);

  const activeExtraRules = RULE_CATALOG.filter((r) => enabledRules[r.id] === true);
  const allRules = [...BASE_RULES, ...activeExtraRules];
  const found = Object.fromEntries(allRules.map((r) => [r.id, []]));
  const add = (id, message, extra = {}) => { if (found[id]) found[id].push({ message, ...extra }); };
  const where = (r) => ({ group_id: r.group_id, teacher_id: r.teacher_id, room_id: r.room_id, timeslot_id: r.timeslot_id, subject_id: r.subject_id });

  for (const r of rows) {
    const isHomeroomRow = useHomeroom && r.subject_id === homeroomId;
    const isActivityRow = activitySet.has(r.subject_id);
    if (!groups.has(r.group_id)) add('base.references', `ไม่พบกลุ่ม ${r.group_id}`, where(r));
    if (!slots.has(r.timeslot_id)) add('base.references', `ไม่พบช่องเวลา ${r.timeslot_id}`, where(r));
    if (!isHomeroomRow && !subjects.has(r.subject_id)) add('base.references', `ไม่พบวิชา ${r.subject_id}`, where(r));
    if (!teachers.has(r.teacher_id)) add('base.references', `ไม่พบครู ${r.teacher_id}`, where(r));
    if (r.room_id === '' && (isHomeroomRow || isActivityRow)) {
      // homeroom และกิจกรรมอนุญาตให้ไม่มีห้องได้
    } else if (!rooms.has(r.room_id)) {
      add('base.references', `ไม่พบห้อง "${r.room_id}"`, where(r));
    }
    if (!isHomeroomRow && !teach.has(r.teacher_id + SEP + r.subject_id)) {
      add('base.teacher_subject', `ครู ${r.teacher_id} ไม่ได้สอนวิชา ${r.subject_id} (ไม่อยู่ใน teach)`, where(r));
    }
    const s = slots.get(r.timeslot_id);
    if (s && Number(s.period) === base.lunchPeriod) add('base.no_lunch', `กลุ่ม ${r.group_id} มีเรียนคาบพักเที่ยง (${s.day} คาบ ${s.period})`, where(r));
  }

  // จำนวนคาบต่อ (กลุ่ม,วิชา) ต้องเท่า theory+practice และต้องเป็นวิชาที่ลงทะเบียน
  const count = new Map();
  for (const r of rows) {
    if (useHomeroom && r.subject_id === homeroomId) continue;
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

  // ความต่อเนื่อง: วิชาที่มี >= minBlockPerDay คาบ ต้องลงต่อเนื่องกันอย่างน้อยวันละ 2 คาบ (เกิน 3 คาบได้ ไม่ข้ามพักเที่ยง/ไม่เหลือเศษ 1 คาบ)
  const minBlock = base.minBlockPerDay ?? 2;
  const byGroupSubjectDay = new Map(); // group+SEP+subject+SEP+day -> [{ period, row }]
  for (const r of rows) {
    if (useHomeroom && r.subject_id === homeroomId) continue;
    const sub = subjects.get(r.subject_id);
    const totalP = sub ? Number(sub.theory) + Number(sub.practice) : 0;
    if (totalP < minBlock) continue;
    const s = slots.get(r.timeslot_id);
    if (!s) continue;
    const k = r.group_id + SEP + r.subject_id + SEP + s.day;
    if (!byGroupSubjectDay.has(k)) byGroupSubjectDay.set(k, []);
    byGroupSubjectDay.get(k).push({ period: Number(s.period), row: r });
  }
  for (const [k, list] of byGroupSubjectDay) {
    const [g, sid, day] = k.split(SEP);
    list.sort((a, b) => a.period - b.period);
    const n = list.length;
    if (n < minBlock) {
      add('base.consecutive_block', `กลุ่ม ${g} วิชา ${sid} วัน ${day} มี ${n} คาบ (ต้องเรียนต่อเนื่องอย่างน้อยวันละ ${minBlock} คาบ)`, where(list[0].row));
      continue;
    }
    for (let i = 1; i < list.length; i++) {
      if (list[i].period !== list[i - 1].period + 1) {
        add('base.consecutive_block', `กลุ่ม ${g} วิชา ${sid} วัน ${day} คาบ ${list[i - 1].period} และ ${list[i].period} ไม่ติดกัน`, where(list[i].row));
        break;
      }
    }
  }

  // ---- เงื่อนไขสวิตช์ 5 ข้อ (ตรวจเฉพาะข้อที่เปิด) ----
  const lessonAt = new Map();
  const lessonKey = (r, day, period) => JSON.stringify([r.teacher_id, r.subject_id, day, period]);
  if (roomPolicy === 'first-period') {
    for (const r of rows) {
      const slot = slots.get(r.timeslot_id);
      if (slot && r.room_id) lessonAt.set(lessonKey(r, slot.day, Number(slot.period)), r);
    }
    for (const r of lessonAt.values()) {
      const slot = slots.get(r.timeslot_id);
      const prev = lessonAt.get(lessonKey(r, slot.day, Number(slot.period) - 1));
      if (prev && prev.room_id !== r.room_id) {
        add('base.consecutive_block', 'คาบต่อเนื่องของวิชาและครูเดียวกันต้องใช้ห้องคาบแรก', where(r));
      }
    }
  }
  if (enabledRules['room.type_match']) {
    const theoryType = fullCfg.roomType?.theoryType ?? 'Theory';
    const roomCounts = new Map(); // group_id+SEP+subject_id -> { th, pr }
    for (const r of rows) {
      if ((useHomeroom && r.subject_id === homeroomId) || activitySet.has(r.subject_id)) continue;
      const rm = rooms.get(r.room_id);
      if (!rm) continue;
      const k = r.group_id + SEP + r.subject_id;
      if (!roomCounts.has(k)) roomCounts.set(k, { th: 0, pr: 0, sample: r });
      const rec = roomCounts.get(k);
      const isTheoryRoom = String(rm.room_type).trim() === theoryType;
      const slot = slots.get(r.timeslot_id);
      if (roomPolicy === 'first-period' && slot &&
          !lessonAt.has(lessonKey(r, slot.day, Number(slot.period) - 1)) &&
          isTheoryRoom !== (r.kind === 'theory')) {
        add('room.type_match', 'ประเภทห้องไม่ตรงกับคาบแรกของช่วงเรียน', where(r));
      }
      if (roomPolicy === 'first-period' ? r.kind === 'theory' : isTheoryRoom) rec.th++;
      else rec.pr++;
    }
    for (const [k, rec] of roomCounts) {
      const [g, sid] = k.split(SEP);
      const s = subjects.get(sid);
      if (!s) continue;
      if (rec.th !== Number(s.theory) || rec.pr !== Number(s.practice)) {
        add('room.type_match', `กลุ่ม ${g} วิชา ${sid} ใช้ห้องทฤษฎี ${rec.th}/${s.theory} คาบ, ห้องปฏิบัติ ${rec.pr}/${s.practice} คาบ`, where(rec.sample));
      }
    }
  }

  if (enabledRules['teacher.leader_meeting']) {
    const lmDay = fullCfg.leaderMeeting?.day ?? 'Tue';
    const lmPeriod = Number(fullCfg.leaderMeeting?.period ?? 8);
    const lmRoles = new Set((fullCfg.leaderMeeting?.roles ?? ['Leader']).map((x) => String(x).trim().toLowerCase()));
    for (const r of rows) {
      const t = teachers.get(r.teacher_id);
      const s = slots.get(r.timeslot_id);
      if (t && s && lmRoles.has(String(t.role).trim().toLowerCase()) && s.day === lmDay && Number(s.period) === lmPeriod) {
        add('teacher.leader_meeting', `ครู ${r.teacher_id} (${t.role}) มีสอนช่วงประชุม ${lmDay} คาบ ${lmPeriod}`, where(r));
      }
    }
  }

  if (useHomeroom) {
    const wantPeriods = fullCfg.homeroom?.periods ?? 1;
    const hrRowsByGroup = new Map();
    for (const r of rows) {
      if (r.subject_id === homeroomId) {
        if (!hrRowsByGroup.has(r.group_id)) hrRowsByGroup.set(r.group_id, []);
        hrRowsByGroup.get(r.group_id).push(r);
      }
    }
    for (const g of groupObjs) {
      const list = hrRowsByGroup.get(g.group_id) ?? [];
      if (list.length < wantPeriods) {
        add('class.homeroom', `กลุ่ม ${g.group_id} มี Homeroom ${list.length} คาบ (ต้องมีอย่างน้อย ${wantPeriods} คาบ)`, { group_id: g.group_id });
      }
    }
  }

  if (enabledRules['time.activity_lock']) {
    const actDay = fullCfg.activity?.day ?? 'Wed';
    const actPeriods = new Set((fullCfg.activity?.periods ?? [8, 9]).map(Number));
    for (const r of rows) {
      if (!activitySet.has(r.subject_id)) continue;
      const s = slots.get(r.timeslot_id);
      if (s && (s.day !== actDay || !actPeriods.has(Number(s.period)))) {
        add('time.activity_lock', `วิชากิจกรรม ${r.subject_id} กลุ่ม ${r.group_id} ถูกจัดใน ${s.day} คาบ ${s.period} (ต้องเป็น ${actDay} คาบ ${[...actPeriods].join(',')})`, where(r));
      }
    }
  }

  if (enabledRules['class.shared_groups']) {
    const shared = decisions?.shared ?? {};
    for (const [sid, sets] of Object.entries(shared)) {
      if (!Array.isArray(sets)) continue;
      for (const set of sets) {
        if (!Array.isArray(set) || set.length < 2) continue;
        const sigByGroup = set.map((g) => {
          const sigs = rows
            .filter((r) => r.subject_id === sid && r.group_id === g)
            .map((r) => `${r.timeslot_id}|${r.teacher_id}|${r.room_id}`)
            .sort();
          return { g, sig: sigs.join(',') };
        });
        const unique = new Set(sigByGroup.map((x) => x.sig));
        if (unique.size > 1) {
          add('class.shared_groups', `วิชา ${sid} กลุ่ม [${set.join(',')}] ต้องเรียนร่วมกันแต่เวลา/ครู/ห้องไม่ตรงกัน`, { subject_id: sid, group_id: set[0] });
        }
      }
    }
  }

  const out = allRules.map((rule) => {
    const v = found[rule.id];
    return { id: rule.id, name: rule.name, severity: 'block', pass: v.length === 0, violations: v.length, examples: v.slice(0, MAX_EXAMPLES) };
  });
  return { valid: out.every((r) => r.pass), rules: out };
}

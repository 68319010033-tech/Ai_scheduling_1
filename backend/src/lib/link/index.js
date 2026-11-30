import { RULES_CONFIG } from '../../rules.config.js';

// link: register → subject → teach → teacher แล้วสร้าง "teaching events" (CLAUDE_b.md หมวด 6)
// ฟังก์ชันล้วน ไม่แตะ DB · ใช้ตารางที่ผ่าน cleanse แล้ว ({columns, rows})
//
// 1 event = วิชา 1 วิชา × ชุดกลุ่มที่เรียนพร้อมกัน (ค่าเริ่มต้น = กลุ่มละ 1 event "แยก")
// เรียนร่วม = รวมหลายกลุ่มเป็น event เดียว ก็ต่อเมื่อผู้ใช้เลือก (shared) — ไม่ใช้รหัสวิชาเดา
// คาบ: theory + practice แยกเก็บ เพราะกฎห้องดูต่อ "คาบ" ไม่ใช่ต่อวิชา (ทฤษฎี→ห้อง Theory, ปฏิบัติ→ห้องอื่น)
// ครูที่เลือกได้ = ครูของวิชานั้นใน teach (teacher_ids) — ยังไม่เลือกให้ นั่นเป็นหน้าที่ solver

const toObjects = (t) => t.rows.map((r) => Object.fromEntries(t.columns.map((c, i) => [c, r[i]])));

function index(tables) {
  const subjects = new Map(toObjects(tables.subject).map((s) => [s.subject_id, s]));
  const groupOrder = new Map(toObjects(tables.student_group).map((g, i) => [g.group_id, i]));
  const groupsOf = new Map();
  for (const r of toObjects(tables.register)) {
    if (!groupsOf.has(r.subject_id)) groupsOf.set(r.subject_id, []);
    const list = groupsOf.get(r.subject_id);
    if (!list.includes(r.group_id)) list.push(r.group_id);
  }
  for (const list of groupsOf.values()) list.sort((a, b) => (groupOrder.get(a) ?? 1e9) - (groupOrder.get(b) ?? 1e9));
  const teachersOf = new Map();
  for (const r of toObjects(tables.teach)) {
    if (!teachersOf.has(r.subject_id)) teachersOf.set(r.subject_id, []);
    const list = teachersOf.get(r.subject_id);
    if (!list.includes(r.teacher_id)) list.push(r.teacher_id);
  }
  return { subjects, groupOrder, groupsOf, teachersOf };
}

// วิชาที่หลายกลุ่มลงทะเบียน — ใช้ให้ผู้ใช้เลือกเรียนร่วม · เรียงวิชาที่ครูน้อยกว่าจำนวนกลุ่มไว้บนสุด
export function findSharedCandidates(tables) {
  const { subjects, groupsOf, teachersOf } = index(tables);
  const out = [];
  for (const [subject_id, group_ids] of groupsOf) {
    if (group_ids.length < 2) continue;
    const s = subjects.get(subject_id);
    const teacher_ids = teachersOf.get(subject_id) ?? [];
    out.push({
      subject_id,
      subject_name: s?.subject_name ?? '',
      group_ids,
      teacher_ids,
      periods: s ? Number(s.theory) + Number(s.practice) : 0,
      teacherShortage: teacher_ids.length < group_ids.length,
    });
  }
  out.sort((a, b) => Number(b.teacherShortage) - Number(a.teacherShortage) || a.subject_id.localeCompare(b.subject_id));
  return out;
}

// shared: { [subject_id]: string[][] } — แต่ละชุดย่อย = กลุ่มที่เรียนร่วมกัน (วิชา 3 กลุ่ม เลือก 2 กลุ่ม ที่เหลือแยกเอง)
export function buildEvents(tables, { shared = {}, config = RULES_CONFIG } = {}) {
  const { subjects, groupsOf, teachersOf } = index(tables);
  const problems = [];
  const problem = (severity, code, subject_id, group_ids, message) =>
    problems.push({ severity, code, subject_id, group_ids, message });
  const activity = new Set(config.activity.subjects);

  for (const id of activity) {
    if (!subjects.has(id)) problem('warn', 'ACTIVITY_SUBJECT_UNKNOWN', id, [], `วิชากิจกรรม ${id} ใน rules.config ไม่มีใน subject`);
  }
  for (const id of Object.keys(shared)) {
    if (!subjects.has(id)) problem('block', 'SHARED_DECISION_INVALID', id, [], `เลือกเรียนร่วมวิชา ${id} แต่ไม่มีวิชานี้ในข้อมูล`);
  }

  const events = [];
  for (const [subject_id, s] of subjects) {
    const registered = groupsOf.get(subject_id);
    if (!registered) continue; // ไม่มีผู้ลงทะเบียน → ไม่มี event (ไม่ใช่ปัญหา)
    const theory = Number(s.theory);
    const practice = Number(s.practice);
    const periods = theory + practice;
    if (periods === 0) {
      problem('warn', 'ZERO_PERIODS', subject_id, registered, `วิชา ${subject_id} มี theory+practice = 0 จึงไม่สร้าง event`);
      continue;
    }
    const teacher_ids = teachersOf.get(subject_id) ?? [];
    if (teacher_ids.length === 0) {
      problem('block', 'SUBJECT_NO_TEACHER', subject_id, registered, `วิชา ${subject_id} มีกลุ่มลงทะเบียนแต่ไม่มีครูใน teach`);
    }
    const isActivity = activity.has(subject_id);
    if (isActivity && periods !== config.activity.periods.length) {
      problem('warn', 'ACTIVITY_PERIODS_MISMATCH', subject_id, registered,
        `วิชากิจกรรม ${subject_id} มี ${periods} คาบ แต่ช่องที่ล็อกมี ${config.activity.periods.length} ช่อง`);
    }

    // ชุดเรียนร่วมที่ผู้ใช้เลือก: ตรวจก่อนใช้ — ผิดแล้วรายงาน (block) และไม่ใช้ชุดนั้น
    const used = new Set();
    const sets = [];
    for (const raw of shared[subject_id] ?? []) {
      const set = Array.isArray(raw) ? [...new Set(raw)] : [];
      const bad =
        set.length < 2 ? 'ต้องมีอย่างน้อย 2 กลุ่ม'
        : set.find((g) => !registered.includes(g)) ? `กลุ่ม ${set.find((g) => !registered.includes(g))} ไม่ได้ลงทะเบียนวิชานี้`
        : set.find((g) => used.has(g)) ? `กลุ่ม ${set.find((g) => used.has(g))} อยู่ในชุดเรียนร่วมมากกว่าหนึ่งชุด`
        : null;
      if (bad) {
        problem('block', 'SHARED_DECISION_INVALID', subject_id, set, `เรียนร่วมวิชา ${subject_id}: ${bad} (ไม่ใช้ชุดนี้)`);
        continue;
      }
      set.forEach((g) => used.add(g));
      sets.push(registered.filter((g) => set.includes(g)));
    }
    const groups = [...sets, ...registered.filter((g) => !used.has(g)).map((g) => [g])];
    groups.sort((a, b) => registered.indexOf(a[0]) - registered.indexOf(b[0]));
    for (const group_ids of groups) {
      events.push({
        eventId: `${subject_id}:${group_ids.join('+')}`,
        subject_id,
        group_ids,
        theory,
        practice,
        periods,
        teacher_ids: [...teacher_ids],
        isActivity,
        shared: group_ids.length > 1,
      });
    }
  }

  const groupLoad = {};
  let theoryGP = 0, practiceGP = 0, eventPeriods = 0;
  for (const e of events) {
    eventPeriods += e.periods;
    theoryGP += e.theory * e.group_ids.length;
    practiceGP += e.practice * e.group_ids.length;
    for (const g of e.group_ids) groupLoad[g] = (groupLoad[g] ?? 0) + e.periods;
  }
  return {
    events,
    problems,
    summary: {
      events: events.length,
      eventPeriods, // จำนวนคาบที่ solver ต้องวาง (เรียนร่วมนับครั้งเดียว)
      groupPeriods: theoryGP + practiceGP, // จำนวนคาบรวมทุกกลุ่ม (ไม่ขึ้นกับเรียนร่วม)
      theoryGroupPeriods: theoryGP,
      practiceGroupPeriods: practiceGP,
      groupLoad,
    },
  };
}
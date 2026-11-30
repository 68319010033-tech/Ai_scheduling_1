import express from 'express';

// รายการเงื่อนไขสวิตช์ตาม CLAUDE b.md หมวด 3 และ 7
// เงื่อนไขฐาน (base) บังคับเสมอ ไม่ต้องเปิด/ปิด · เงื่อนไขสวิตช์ที่ยังไม่สร้างใน solver ให้ status: 'unsupported'
export const RULE_CATALOG = [
  { id: 'room.type_match', name: 'เลือกประเภทห้องตามคาบแรก แล้วใช้ห้องเดิมตลอดช่วงเรียน', group: 'room', severity: 'block', status: 'ready' },
  { id: 'teacher.leader_meeting', name: 'Leader ประชุมวันอังคาร คาบ 8', group: 'teacher', severity: 'block', status: 'ready' },
  { id: 'class.homeroom', name: 'Homeroom พบครูที่ปรึกษาอย่างน้อย 1 ชม./สัปดาห์', group: 'class', severity: 'block', status: 'ready' },
  { id: 'time.activity_lock', name: 'วิชากิจกรรมวันพุธ คาบ 8–9', group: 'time', severity: 'block', status: 'ready' },
  { id: 'class.shared_groups', name: 'เรียนร่วมหลายกลุ่ม (วิชาเดียว/ครูเดียว/เวลาเดียว/ห้องเดียว)', group: 'class', severity: 'block', status: 'ready' },
];

export function ruleRoutes() {
  const r = express.Router();
  r.get('/', (req, res) => {
    res.json(RULE_CATALOG);
  });
  return r;
}

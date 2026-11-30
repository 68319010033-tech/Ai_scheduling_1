// ค่าของเงื่อนไข (CLAUDE_b.md หมวด 3) — ค่ามากับโจทย์ ไม่ใช่ฟอร์มบนหน้าเว็บ · หน้าเว็บมีแค่สวิตช์
// ใส่เฉพาะค่าที่ใช้แล้ว: เพิ่มค่าของเงื่อนไขอื่น (ประชุม Leader, homeroom ฯลฯ) ตอนสร้างเงื่อนไขนั้น
// ทุกค่าที่นี่ต้องมีบันทึกในภาคผนวก B ด้วย

export const RULES_CONFIG = {
  base: { lunchPeriod: 5, maxPeriodsPerDay: 10, maxPreferredPeriod: 10, minBlockPerDay: 2 },
  // เงื่อนไข 1: ห้องตรงประเภทคาบ (คาบทฤษฎี → theoryType, คาบปฏิบัติ → ประเภทอื่นที่ไม่ใช่ theoryType)
  roomType: {
    theoryType: 'Theory',
  },
  // เงื่อนไข 2: Leader ประชุม อังคาร คาบ 8 (15:00–16:00)
  leaderMeeting: {
    day: 'Tue',
    period: 8,
    roles: ['Leader'],
  },
  // เงื่อนไข 3: homeroom พบครูที่ปรึกษา ≥1 ชม./สัปดาห์
  homeroom: {
    subjectId: 'HOMEROOM',
    periods: 1,
  },
  // เงื่อนไข 4: วิชากิจกรรม พุธ คาบ 8–9 · รายการวิชา [ข้อเสนอ → เพื่อนยืนยันแล้ว] ข้อมูลไม่มีธงบอกว่าวิชาไหนเป็นกิจกรรม
  // (วัน/คาบเป็นค่าที่ตรงกับ timeslot.csv ไม่ใช่ตัวเลขตายตัวในโค้ดตัวอ่านข้อมูล)
  activity: {
    day: 'Wed',
    periods: [8, 9],
    subjects: ['20000-2007', '30000-2002', '30000-2004'],
  },
};
export const TYPES = ['teacher', 'student_group', 'room', 'subject', 'teach', 'register', 'timeslot']

export const TYPE_TH = {
  teacher: 'ครู',
  student_group: 'กลุ่มเรียน',
  room: 'ห้อง',
  subject: 'วิชา',
  teach: 'ครูผู้สอนวิชา',
  register: 'การลงทะเบียน',
  timeslot: 'ช่วงเวลา',
}

export const SIGNATURES = {
  teacher: ['teacher_id', 'teacher_name', 'role'],
  student_group: ['group_id', 'group_name', 'student_count', 'advisor'],
  room: ['room_id', 'room_name', 'room_type'],
  subject: ['subject_id', 'subject_name', 'theory', 'practice', 'credit'],
  teach: ['teacher_id', 'subject_id'],
  register: ['group_id', 'subject_id'],
  timeslot: ['timeslot_id', 'day', 'period', 'start', 'end'],
}

// เติมเมื่อเจอชื่อหัวคอลัมน์จริงที่สะกดต่าง (ยังไม่ทราบ จึงปล่อยว่าง ห้ามเดา)
const ALIASES = {}

export function normalizeHeader(h) {
  const s = String(h ?? '').replace(/^\uFEFF/, '').trim().toLowerCase().replace(/[\s-]+/g, '_')
  return ALIASES[s] || s
}

function jaccard(a, b) {
  const A = new Set(a), B = new Set(b)
  const inter = [...A].filter((x) => B.has(x)).length
  const union = new Set([...A, ...B]).size
  return union ? inter / union : 0
}

// ตรงเป๊ะ: score>=0.99 และห่างอันดับสอง >=0.2 · ไม่แน่ใจ: score>=0.5 · นอกนั้น: ไม่รู้จัก
export function guessType(headers) {
  const norm = headers.map(normalizeHeader).filter(Boolean)
  const ranking = TYPES.map((type) => ({ type, score: jaccard(norm, SIGNATURES[type]) }))
    .sort((a, b) => b.score - a.score)
  const [best, second] = ranking
  let status = 'unknown'
  if (best.score >= 0.99 && best.score - second.score >= 0.2) status = 'exact'
  else if (best.score >= 0.5) status = 'uncertain'
  return { type: best.type, score: best.score, status, ranking }
}

export function columnDiff(type, headers) {
  if (!type) return { missing: [], extra: [] }
  const norm = new Set(headers.map(normalizeHeader))
  const sig = SIGNATURES[type]
  return {
    missing: sig.filter((c) => !norm.has(c)),
    extra: [...norm].filter((c) => c && !sig.includes(c)),
  }
}
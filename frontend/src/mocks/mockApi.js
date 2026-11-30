import { ApiError } from '../lib/errors.js'

const delay = (ms = 300) => new Promise((r) => setTimeout(r, ms))
let loggedIn = false
let account = { email: 'demo@example.com', name: 'ผู้ใช้ทดสอบ' }
let imported = []
const jobs = {}

const RULES = [
    { id: 'room_type', name: 'ห้องตรงประเภทคาบ', group: 'room', severity: 'block', status: 'ready' },
    { id: 'leader_meeting', name: 'ประชุมหัวหน้า อังคาร คาบ 8', group: 'time', severity: 'block', status: 'ready' },
    { id: 'homeroom', name: 'พบครูที่ปรึกษา', group: 'class', severity: 'block', status: 'needsDecision' },
    { id: 'activity', name: 'วิชากิจกรรม พุธ คาบ 8–9', group: 'time', severity: 'block', status: 'ready' },
    { id: 'joint_class', name: 'เรียนร่วม 2 กลุ่ม', group: 'class', severity: 'block', status: 'ready' },
]

const SCHEDULE = {
    scheduleId: 's1', datasetId: 'd1',
    events: [
        { eventId: 'e1', subject_id: '30000-1201', kind: 'theory', teacher_id: 'T01', room_id: 'R1', timeslot_id: 'TS01', group_ids: ['G3', 'G4'] }, // เรียนร่วม
        { eventId: 'e2', subject_id: '30000-1201', kind: 'theory', teacher_id: 'T01', room_id: 'R1', timeslot_id: 'TS02', group_ids: ['G3', 'G4'] }, // คาบติดกัน
        { eventId: 'e3', subject_id: 'HOMEROOM', kind: 'homeroom', teacher_id: 'T04', room_id: null, timeslot_id: 'TS13', group_ids: ['G1'] }, // ไม่มีห้อง
    ],
}

const csv = (rows) => '\uFEFF' + rows.map((r) => r.map((v) => {
    const s = String(v ?? '')
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s
}).join(',')).join('\r\n') + '\r\n'

/** ไฟล์ดาวน์โหลดจำลอง */
export async function download(path) {
    await delay()
    if (!loggedIn) throw new ApiError('UNAUTHENTICATED', 401)
    const file = (text, filename) => ({ blob: new Blob([text], { type: 'text/plain;charset=utf-8' }), filename })
    if (path === '/schedules/s1/export?format=csv') {
        const rows = SCHEDULE.events.flatMap((e) => e.group_ids.map((g) => [g, e.timeslot_id, e.subject_id, e.teacher_id, e.room_id]))
        return file(csv([['group_id', 'timeslot_id', 'subject_id', 'teacher_id', 'room_id'], ...rows]), 'output.csv')
    }
    if (path === '/schedules/s1/export?format=report') return file('# รายงาน (ข้อมูลจำลอง)\n', 'report.md')
    if (path === '/datasets/d1/cleaning-log') {
        return file(csv([['file', 'row', 'column', 'action', 'source'], ['room', 5, 'room_type', 'trim', 'auto']]), 'cleaning_log.csv')
    }
    const m = path.match(/^\/datasets\/d1\/cleaned\/(\w+)$/)
    if (m) {
        const f = imported.find((x) => x.type === m[1])
        return file(csv(f ? [f.headers, ...f.rows] : [['ข้อมูลจำลอง: ยังไม่ได้ส่งไฟล์เข้า mock']]), m[1] + '.csv')
    }
    throw new ApiError('NOT_FOUND', 404)
}

export async function handle(method, path, body) {
    await delay()
    const route = `${method} ${path.split('?')[0]}`
    const need = () => { if (!loggedIn) throw new ApiError('UNAUTHENTICATED', 401) }

    if (route === 'GET /health') return { ok: true }
    if (route === 'GET /auth/config') return { passwordLogin: true, selfRegister: true, otp: false, google: false }
    if (route === 'POST /auth/register') { account = { email: body.email, name: body.name }; return { ok: true } }
    if (route === 'POST /auth/login') {
        loggedIn = true
        if (body?.email !== account.email) account = { email: body?.email, name: 'ผู้ใช้ทดสอบ' }
        return { user: account }
    }
    if (route === 'POST /auth/logout') { loggedIn = false; return null }
    if (route === 'POST /auth/refresh') { need(); return null }
    if (route === 'GET /auth/me') { need(); return { user: account } }

    need()
    if (route === 'GET /rules') return RULES

    if (route === 'POST /datasets/import') {
        imported = body?.files || []
        return {
            datasetId: 'd1', version: 1,
            counts: { teacher: 18, student_group: 8, room: 21, subject: 41, teach: 60, register: 65, timeslot: 60 },
            cleansing: [{ file: 'room', row: 5, column: 'room_type', action: 'trim', source: 'auto' }],
            issues: [
                { severity: 'block', code: 'UNKNOWN_REFERENCE', file: 'teach', row: 12, column: 'subject_id', message: 'ไม่พบรหัสวิชานี้ในไฟล์วิชา' },
                { severity: 'warn', code: 'DUPLICATE_TEACH', file: 'teach', row: 30, column: 'teacher_id', message: 'พบแถวซ้ำ' },
            ],
        }
    }
    if (route === 'POST /datasets/d1/validate') {
        return {
            version: 3, issues: [
                { severity: 'warn', code: 'DUPLICATE_TEACH', file: 'teach', row: 30, column: 'teacher_id', message: 'พบแถวซ้ำ' },
            ]
        }
    }
    if (method === 'PUT' && /^\/datasets\/d1\/tables\/\w+$/.test(path)) return { version: 2 }
    if (route === 'POST /datasets/d1/save') return { datasetId: 'd1', name: body?.name }

    if (route === 'POST /solve-jobs') {
        if (jobs.__full) throw new ApiError('QUEUE_FULL', 429)
        const jobId = 'j' + Date.now()
        jobs[jobId] = { t0: Date.now(), infeasible: body?.rules?.joint_class === false }
        return { jobId, status: 'queued' }
    }
    if (/^POST \/solve-jobs\/\w+\/cancel$/.test(route)) {
        const j = jobs[path.split('/')[2]]
        if (j) j.cancelled = true
        return null
    }
    const job = path.match(/^\/solve-jobs\/(\w+)$/)
    if (method === 'GET' && job) {
        const j = jobs[job[1]]
        if (!j) throw new ApiError('NOT_FOUND', 404)
        if (j.cancelled) return { elapsedSeconds: 0, solver: { status: 'UNKNOWN' }, status: 'cancelled' }
        const s = (Date.now() - j.t0) / 1000
        const base = { elapsedSeconds: Math.round(s), solver: { status: 'UNKNOWN' } }
        if (s < 1) return { ...base, status: 'queued' }
        if (s < 2.5) return { ...base, status: 'running' }
        if (j.infeasible) return {
            ...base, status: 'failed', solver: { status: 'INFEASIBLE' },
            diagnosis: [{ rules: ['leader_meeting'], groups: ['G1'], message: 'ครู T07 งานเกินช่องเวลาที่มี' }]
        }
        return { ...base, status: 'succeeded', solver: { status: 'OPTIMAL', buildSeconds: 0.4, searchSeconds: 1.2, seed: 1 }, scheduleId: 's1' }
    }

    if (route === 'GET /schedules/s1') return SCHEDULE
    if (route === 'POST /schedules/s1/validate') {
        return { valid: false, rules: RULES.map((r, i) => ({ id: r.id, name: r.name, severity: r.severity, pass: i !== 1, violations: i === 1 ? 2 : 0, examples: [] })) }
    }
    throw new ApiError('NOT_FOUND', 404)
}
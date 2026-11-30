import { randomUUID, createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { AppError } from '../errors.js';
import { assertOwner } from './ownership.js';
import { buildEvents } from './link/index.js';
import { RULES_CONFIG } from '../rules.config.js';
import { RULE_CATALOG } from '../routes/rules.js';

const SUPPORTED_RULES = new Set(RULE_CATALOG.filter((r) => r.status === 'ready').map((r) => r.id));

// jobStore: คิว + รัน solver (Python child process) + เก็บสถานะ job/ตาราง ลง adapter
// สถานะ job (queued|running|succeeded|failed|cancelled) แยกจากสถานะ CP-SAT (job.solver.status) เสมอ
const WORKER = fileURLToPath(new URL('../../worker/solve.py', import.meta.url));
const MAX_OUT = 20 * 1024 * 1024;
const GRACE_SEC = 15; // เผื่อเวลา start python/โหลด OR-Tools นอกเหนือ timeLimit ของ solver

const toObjects = (t) => t.rows.map((r) => Object.fromEntries(t.columns.map((c, i) => [c, r[i]])));
const sha = (s) => createHash('sha256').update(s).digest('hex');

export function createJobStore({ adapter, config, logger = console, spawnFn = spawn }) {
  const queue = []; // { jobId, payload }
  const running = new Map(); // jobId → { child, timer, cancelled }
  const inflight = new Map(); // idempotency path → Promise (กันยิงซ้ำพร้อมกัน)

  const jobPath = (id) => `jobs/${id}`;
  const patch = (id, partial) => adapter.update(jobPath(id), { ...partial, updatedAt: Date.now() });

  async function loadDataset(userId, datasetId) {
    const ds = await adapter.get(`datasets/${datasetId}`);
    if (!ds) throw new AppError('NOT_FOUND', 'ไม่พบชุดข้อมูลที่ระบุ');
    if (ds.ownerId !== userId) throw new AppError('FORBIDDEN', 'คุณไม่มีสิทธิ์เข้าถึงชุดข้อมูลนี้');
    return ds;
  }

  // ตรวจและสร้าง payload ให้ worker — ผิด = error ก่อนเข้าคิว (ไม่สร้าง job)
  function buildPayload(ds, { seed, rules = {} }) {
    const blocking = (ds.issues ?? []).filter((i) => i.severity === 'block');
    if (blocking.length) {
      throw new AppError('POLICY_UNRESOLVED', 'ข้อมูลยังมีข้อผิดพลาดที่ต้องแก้ก่อนจัดตาราง',
        blocking.slice(0, 10).map((i) => ({ code: i.code, file: i.file, row: i.row, message: i.message })));
    }
    const tables = ds.tables;
    const useShared = rules['class.shared_groups'] === true;
    const { events, problems } = buildEvents(tables, { shared: useShared ? (ds.decisions?.shared ?? {}) : {} });
    const probs = problems.filter((p) => p.severity === 'block');
    if (probs.length) {
      throw new AppError('POLICY_UNRESOLVED', 'ยังมีเรื่องที่ต้องตัดสินใจหรือแก้ข้อมูลก่อนจัดตาราง',
        probs.slice(0, 10).map((p) => ({ code: p.code, subject_id: p.subject_id, group_ids: p.group_ids, message: p.message })));
    }

    // ถ้าเปิด class.homeroom → สร้าง event homeroom ให้ทุกกลุ่มจาก advisorMap (หรือตรง teacher_name เป๊ะ)
    if (rules['class.homeroom'] === true) {
      const teachers = toObjects(tables.teacher);
      const teacherIds = new Set(teachers.map((t) => t.teacher_id));
      const byExactName = new Map(teachers.map((t) => [t.teacher_name, t.teacher_id]));
      const advisorMap = ds.decisions?.advisorMap ?? {};
      const unresolved = [];

      for (const g of toObjects(tables.student_group)) {
        const mapped = advisorMap[g.group_id];
        let candIds = [];
        if (Array.isArray(mapped)) candIds = mapped.filter((id) => teacherIds.has(id));
        else if (typeof mapped === 'string' && teacherIds.has(mapped)) candIds = [mapped];
        else if (g.advisor && byExactName.has(g.advisor.trim())) candIds = [byExactName.get(g.advisor.trim())];

        if (!candIds.length) {
          unresolved.push({ code: 'ADVISOR_UNRESOLVED', group_id: g.group_id, advisor: g.advisor ?? '', message: `กลุ่ม ${g.group_id} ยังไม่ได้จับคู่ครูที่ปรึกษาสำหรับ Homeroom` });
        } else {
          events.push({
            eventId: `${RULES_CONFIG.homeroom.subjectId}:${g.group_id}`,
            subject_id: RULES_CONFIG.homeroom.subjectId,
            group_ids: [g.group_id],
            theory: 0,
            practice: 0,
            periods: RULES_CONFIG.homeroom.periods,
            teacher_ids: candIds,
            isActivity: false,
            isHomeroom: true,
            shared: false,
          });
        }
      }
      if (unresolved.length) {
        throw new AppError('POLICY_UNRESOLVED', 'ยังไม่ได้จับคู่ครูที่ปรึกษาสำหรับ Homeroom', unresolved.slice(0, 10));
      }
    }

    return {
      events,
      timeslots: toObjects(tables.timeslot),
      rooms: toObjects(tables.room),
      teachers: toObjects(tables.teacher),
      config: RULES_CONFIG.base,
      rules,
      ruleConfig: {
        roomType: RULES_CONFIG.roomType,
        leaderMeeting: RULES_CONFIG.leaderMeeting,
        homeroom: RULES_CONFIG.homeroom,
        activity: RULES_CONFIG.activity,
      },
      params: { timeLimit: config.solveTimeLimitSec, seed, workers: config.solveWorkers },
    };
  }

  async function submit({ userId, key, datasetId, datasetVersion, rules = {}, seed }) {
    const enabled = Object.entries(rules).filter(([, on]) => on === true).map(([id]) => id);
    const unsupported = enabled.filter((id) => !SUPPORTED_RULES.has(id));
    if (unsupported.length) {
      // ห้ามซ่อนเงียบๆ: ปฏิเสธเงื่อนไขที่ยังไม่รองรับชัดเจน
      throw new AppError('SCHEMA_INVALID', 'เงื่อนไขที่เลือกยังไม่รองรับในเวอร์ชันนี้',
        unsupported.map((id) => ({ rule: id, status: 'unsupported' })));
    }
    const normalizedRules = Object.fromEntries(enabled.map((id) => [id, true]));
    const fingerprint = sha(JSON.stringify({ datasetId, datasetVersion, rules: normalizedRules, seed }));
    const idemPath = `idempotency/${userId}_${sha(key)}`;
    if (inflight.has(idemPath)) return inflight.get(idemPath);
    const p = (async () => {
      const prev = await adapter.get(idemPath);
      if (prev) {
        if (prev.fingerprint !== fingerprint) throw new AppError('VERSION_CONFLICT', 'Idempotency-Key นี้ถูกใช้กับคำขออื่นแล้ว');
        return { id: prev.jobId, status: (await adapter.get(jobPath(prev.jobId)))?.status ?? 'queued', reused: true };
      }
      const ds = await loadDataset(userId, datasetId);
      if (ds.version !== datasetVersion) throw new AppError('VERSION_CONFLICT', 'ชุดข้อมูลถูกแก้ไขแล้ว กรุณาโหลดเวอร์ชันล่าสุด');
      const usedSeed = Number.isInteger(seed) ? seed : 1;
      const payload = buildPayload(ds, { seed: usedSeed, rules: normalizedRules });
      // เช็กคิวแบบ synchronous หลัง await ทั้งหมด — กันแซงกัน
      if (running.size >= config.maxRunningJobs && queue.length >= config.maxQueuedJobs) {
        throw new AppError('QUEUE_FULL', 'ขณะนี้มีงานจัดตารางเต็มคิว กรุณารอสักครู่แล้วลองใหม่');
      }
      const id = randomUUID();
      const now = Date.now();
      await adapter.set(jobPath(id), {
        ownerId: userId, datasetId, datasetVersion, seed: usedSeed, enabledRuleIds: enabled, status: 'queued',
        createdAt: now, updatedAt: now, startedAt: null, finishedAt: null,
        solver: null, scheduleId: null, diagnosis: [], error: null,
      });
      await adapter.set(idemPath, { jobId: id, fingerprint, createdAt: now });
      queue.push({ jobId: id, payload });
      setImmediate(pump);
      return { id, status: 'queued' };
    })();
    inflight.set(idemPath, p);
    try { return await p; } finally { inflight.delete(idemPath); }
  }

  function pump() {
    while (running.size < config.maxRunningJobs && queue.length) {
      const next = queue.shift();
      running.set(next.jobId, { child: null, timer: null, cancelled: false, timedOut: false }); // จองที่ทันที ก่อน await
      start(next).catch((e) => logger.error?.('job start failed', e));
    }
  }

  async function finish(jobId, partial) {
    const r = running.get(jobId);
    if (r) { clearTimeout(r.timer); running.delete(jobId); }
    await patch(jobId, { finishedAt: Date.now(), ...partial });
    pump();
  }

  async function start({ jobId, payload }) {
   const state = running.get(jobId); // จองไว้แล้วใน pump()
    const job = await adapter.get(jobPath(jobId));
    if (!job || job.status !== 'queued' || state.cancelled) {
  running.delete(jobId);
  if (job && state.cancelled) await patch(jobId, { status: 'cancelled', finishedAt: Date.now() });
  pump();
  return;
}
await patch(jobId, { status: 'running', startedAt: Date.now() });
if (state.cancelled) return finish(jobId, { status: 'cancelled' });
    let out = '', err = '', overflow = false;
    let child;
    try {
      child = spawnFn(config.pythonBin, [WORKER], { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' } });
    } catch (e) {
      return finish(jobId, { status: 'failed', error: { code: 'WORKER_UNAVAILABLE', message: 'เริ่มตัวจัดตารางไม่สำเร็จ' } });
    }
    state.child = child;
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    state.timer = setTimeout(() => { state.timedOut = true; child.kill('SIGKILL'); }, (config.solveTimeLimitSec + GRACE_SEC) * 1000);
    child.stdout.on('data', (d) => { out += d; if (out.length > MAX_OUT) { overflow = true; child.kill('SIGKILL'); } });
    child.stderr.on('data', (d) => { if (err.length < 8192) err += d; });
    child.on('error', (e) => {
      const code = e.code === 'ENOENT' ? 'WORKER_UNAVAILABLE' : 'SOLVER_FAILED';
      logger.error?.('worker error', e.message);
      finish(jobId, { status: 'failed', error: { code, message: code === 'WORKER_UNAVAILABLE' ? 'ตัวจัดตารางยังไม่พร้อมใช้งาน' : 'ตัวจัดตารางผิดพลาด' } });
    });
    child.on('close', async (exitCode) => {
      if (!running.has(jobId)) return; // 'error' จัดการไปแล้ว
      try {
        if (state.cancelled) return await finish(jobId, { status: 'cancelled' });
        if (state.timedOut) return await finish(jobId, { status: 'failed', error: { code: 'SOLVER_FAILED', message: 'หมดเวลาจัดตาราง ลองอีกครั้ง' } });
        let res = null;
        if (!overflow && exitCode === 0) { try { res = JSON.parse(out); } catch { res = null; } }
        if (!res) {
          logger.error?.('solver exit', exitCode, err.slice(0, 500));
          return await finish(jobId, { status: 'failed', error: { code: 'SOLVER_FAILED', message: 'ตัวจัดตารางผิดพลาด ลองอีกครั้ง' } });
        }
        const { events, reason, diagnosis, ...solver } = res;
        if (events) {
          const scheduleId = randomUUID();
          await adapter.set(`schedules/${scheduleId}`, {
            ownerId: job.ownerId, datasetId: job.datasetId, datasetVersion: job.datasetVersion,
            roomPolicy: 'first-period', enabledRuleIds: job.enabledRuleIds ?? [], jobId, createdAt: Date.now(), events,
          });
          return await finish(jobId, { status: 'succeeded', solver, scheduleId });
        }
        const infeasible = solver.status === 'INFEASIBLE';
        return await finish(jobId, {
          status: 'failed', solver, diagnosis: Array.isArray(diagnosis) ? diagnosis : [],
          error: { code: 'SOLVER_FAILED', message: infeasible ? 'ไม่พบตารางที่ผ่านทุกเงื่อนไข' : solver.status === 'MODEL_INVALID' ? (reason ?? 'ข้อมูลไม่ครบสำหรับจัดตาราง') : 'ไม่พบคำตอบภายในเวลาที่กำหนด ลองอีกครั้ง' },
        });
      } catch (e) {
        logger.error?.('job finish failed', e);
      }
    });
    child.stdin.on('error', () => {}); // child ตายก่อนอ่านครบ → ดูที่ 'close'
    child.stdin.end(JSON.stringify(payload));
  }

  async function getOwned(req, jobId) {
    const job = await adapter.get(jobPath(jobId));
    assertOwner(req, job, 'งานจัดตาราง');
    if ((job.status === 'queued' || job.status === 'running') && !running.has(jobId) && !queue.some((q) => q.jobId === jobId)) {
      // server รีสตาร์ตระหว่างทำงาน → job ค้าง: ปิดเป็น failed ไม่ปล่อยค้างตลอดไป
      const error = { code: 'SOLVER_FAILED', message: 'เซิร์ฟเวอร์รีสตาร์ตระหว่างจัดตาราง กรุณาจัดใหม่' };
      await patch(jobId, { status: 'failed', finishedAt: Date.now(), error });
      return { ...job, status: 'failed', error };
    }
    return job;
  }

  const view = (job) => ({
    status: job.status,
    elapsedSeconds: Math.round((((job.finishedAt ?? Date.now()) - (job.startedAt ?? job.createdAt)) / 1000) * 10) / 10,
    solver: job.solver ? { status: job.solver.status, buildSeconds: job.solver.buildSeconds, searchSeconds: job.solver.searchSeconds, seed: job.solver.seed } : null,
    scheduleId: job.scheduleId ?? null,
    diagnosis: job.diagnosis ?? [],
    error: job.error ?? null,
  });

  async function cancel(req, jobId) {
    const job = await getOwned(req, jobId);
    if (job.status === 'queued' && !running.has(jobId)) {
      const i = queue.findIndex((q) => q.jobId === jobId);
      if (i >= 0) queue.splice(i, 1);
      await patch(jobId, { status: 'cancelled', finishedAt: Date.now() });
    } else if (running.has(jobId)) {
      const r = running.get(jobId);
      r.cancelled = true;
      r.child?.kill('SIGKILL');
      // สถานะจริงตั้งตอน child ปิด ('close') — รอสั้นๆ ให้คืนค่าล่าสุด
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return view(await adapter.get(jobPath(jobId)));
  }

  return { submit, getOwned, view, cancel, _state: () => ({ running: running.size, queued: queue.length }) };
}

import { randomUUID } from 'node:crypto';
import { checkImportBody, cleanseDataset, TABLE_SPECS } from './cleanse/index.js';
import { findSharedCandidates } from './link/index.js';
import { AppError } from '../errors.js';
import { FILE_TYPES } from '../constants.js';
import { assertOwner } from './ownership.js';

// POST /datasets/import: ตรวจ body → ล้าง → เก็บ (เจ้าของ = userId) → คืนรายงาน
// เก็บไฟล์ต้นฉบับ (raw) ไว้เทียบ · หมายเหตุ RTDB: อาร์เรย์ว่าง/ค่า null จะไม่ถูกเก็บ → ตอนอ่านกลับต้อง `?? []`
export async function importDataset({ adapter, userId, body }) {
  const files = checkImportBody(body);
  const { tables, counts, cleansing, issues } = cleanseDataset(files);
  const datasetId = randomUUID();
  const now = Date.now();
  await adapter.set(`datasets/${datasetId}`, {
    ownerId: userId,
    version: 1,
    saved: false,
    createdAt: now,
    updatedAt: now,
    raw: files.map((f) => ({
      type: f.type,
      sourceName: f.sourceName ?? null,
      sheet: f.sheet ?? null,
      headers: f.headers,
      rows: f.rows,
    })),
    tables,
    counts,
    cleansing,
    issues,
  });
  return { datasetId, version: 1, counts, cleansing, issues };
}

// GET /datasets — รายการที่บันทึกไว้ (saved=true) ของผู้ใช้คนนี้
export async function listDatasets({ adapter, userId }) {
  const all = (await adapter.get('datasets')) ?? {};
  const result = [];
  for (const [id, ds] of Object.entries(all)) {
    if (!ds || ds.ownerId !== userId || !ds.saved) continue;
    result.push({
      datasetId: id,
      name: ds.name ?? null,
      version: ds.version ?? 1,
      createdAt: ds.createdAt,
      updatedAt: ds.updatedAt,
      counts: ds.counts ?? {},
      hasBlockingIssues: (ds.issues ?? []).some((i) => i.severity === 'block'),
    });
  }
  result.sort((a, b) => b.updatedAt - a.updatedAt);
  return result;
}

// POST /datasets/:id/save — บันทึก + ตั้งชื่อ dataset
export async function saveDataset({ adapter, req, datasetId, name }) {
  const ds = assertOwner(req, await adapter.get(`datasets/${datasetId}`), 'ชุดข้อมูล');
  if (typeof name !== 'string' || !name.trim()) {
    throw new AppError('SCHEMA_INVALID', 'ต้องระบุชื่อชุดข้อมูล', [{ field: 'name', message: 'ชื่อต้องไม่ว่าง' }]);
  }
  const trimmed = name.trim().slice(0, 80);
  await adapter.update(`datasets/${datasetId}`, { saved: true, name: trimmed, updatedAt: Date.now() });
  return { datasetId, version: ds.version, name: trimmed };
}

// POST /datasets/:id/validate — ตรวจซ้ำหลังแก้ไข (re-cleanse จาก raw ที่เก็บไว้ แล้วตรวจข้ามไฟล์)
export async function validateDataset({ adapter, req, datasetId }) {
  const ds = assertOwner(req, await adapter.get(`datasets/${datasetId}`), 'ชุดข้อมูล');
  const raw = ds.raw ?? [];
  if (!raw.length) throw new AppError('POLICY_UNRESOLVED', 'ยังไม่มีข้อมูลที่นำเข้า');
  const files = raw.map((f) => ({ type: f.type, sourceName: f.sourceName, sheet: f.sheet, headers: f.headers, rows: f.rows }));
  const { tables, counts, cleansing, issues } = cleanseDataset(files);
  const newVersion = (ds.version ?? 1) + 1;
  await adapter.update(`datasets/${datasetId}`, { tables, counts, cleansing, issues, version: newVersion, updatedAt: Date.now() });
  return { datasetId, version: newVersion, counts, cleansing, issues };
}

// PUT /datasets/:id/tables/:type — แก้ทั้งตาราง → ตรวจสอบ → เวอร์ชันใหม่
// body: { columns: string[], rows: any[][] }
export async function updateTable({ adapter, req, datasetId, type, body }) {
  const ds = assertOwner(req, await adapter.get(`datasets/${datasetId}`), 'ชุดข้อมูล');
  if (!FILE_TYPES.includes(type)) throw new AppError('SCHEMA_INVALID', `ประเภทไฟล์ "${type}" ไม่รองรับ`);
  const { columns, rows } = body ?? {};
  if (!Array.isArray(columns) || !Array.isArray(rows)) {
    throw new AppError('SCHEMA_INVALID', 'ต้องส่ง columns (string[]) และ rows (any[][])', []);
  }
  const spec = TABLE_SPECS[type];
  // ตรวจว่าคอลัมน์ที่จำเป็นครบ
  const missing = spec.required.filter((c) => !columns.includes(c));
  if (missing.length) throw new AppError('SCHEMA_INVALID', `คอลัมน์ขาด: ${missing.join(', ')}`);

  // สร้าง file object แล้วส่งให้ cleanseDataset (re-use logic เดิม)
  const otherTables = { ...ds.tables };
  // สร้าง raw ใหม่ที่รวม table ที่แก้แล้ว
  const updatedRaw = (ds.raw ?? []).map((f) =>
    f.type === type ? { ...f, headers: columns, rows } : f
  );
  // ถ้าไม่มี type นี้ใน raw ให้เพิ่ม
  if (!updatedRaw.some((f) => f.type === type)) {
    updatedRaw.push({ type, sourceName: null, sheet: null, headers: columns, rows });
  }
  const { tables, counts, cleansing, issues } = cleanseDataset(
    updatedRaw.map((f) => ({ type: f.type, sourceName: f.sourceName, sheet: f.sheet, headers: f.headers, rows: f.rows }))
  );
  const newVersion = (ds.version ?? 1) + 1;
  await adapter.update(`datasets/${datasetId}`, { raw: updatedRaw, tables, counts, cleansing, issues, version: newVersion, updatedAt: Date.now() });
  return { datasetId, version: newVersion, type, counts, issues: issues.filter((i) => i.file === type) };
}

// ช่วยแนะนำครูที่ปรึกษาเบื้องต้น (ไม่บันทึกอัตโนมัติ — ให้หน้าเว็บแสดงเป็นตัวเลือกให้ผู้ใช้ยืนยัน)
const toObjects = (t) => (t?.rows ?? []).map((r) => Object.fromEntries(t.columns.map((c, i) => [c, r[i]])));
const stripTitle = (s) => String(s ?? '').replace(/^(นางสาว|นาง|นาย|ครู)\s*/g, '').trim();

function buildHomeroomOptions(ds) {
  const teachers = toObjects(ds.tables?.teacher);
  const groups = toObjects(ds.tables?.student_group);
  const advisorMap = ds.decisions?.advisorMap ?? {};

  return {
    groups: groups.map((g) => {
      const raw = String(g.advisor ?? '').trim();
      const saved = advisorMap[g.group_id];
      const selectedTeacherIds = Array.isArray(saved) ? saved : (typeof saved === 'string' && saved ? [saved] : []);
      const parts = raw.split(/[/,]/).map((p) => stripTitle(p).split(/\s+/)[0]).filter(Boolean);
      const suggestedTeacherIds = teachers
        .filter((t) => {
          const tFirst = stripTitle(t.teacher_name).split(/\s+/)[0];
          return parts.some((p) => p && (p === tFirst || raw.includes(stripTitle(t.teacher_name))));
        })
        .map((t) => t.teacher_id);
      return {
        group_id: g.group_id,
        group_name: g.group_name,
        advisorRaw: raw,
        selectedTeacherIds,
        suggestedTeacherIds,
      };
    }),
    teachers: teachers.map((t) => ({ teacher_id: t.teacher_id, teacher_name: t.teacher_name, role: t.role })),
  };
}

// GET /datasets/:id — ข้อมูลชุดข้อมูล + ตัวเลือกเรียนร่วม + ตัวเลือกครูที่ปรึกษา Homeroom
export async function getDatasetDetail({ adapter, req, datasetId }) {
  const ds = assertOwner(req, await adapter.get(`datasets/${datasetId}`), 'ชุดข้อมูล');
  const hasAllTables = FILE_TYPES.every((t) => ds.tables?.[t]);
  return {
    datasetId,
    name: ds.name ?? null,
    version: ds.version ?? 1,
    saved: Boolean(ds.saved),
    files: ds.raw ?? [],
    cleansing: ds.cleansing ?? [],
    counts: ds.counts ?? {},
    issues: ds.issues ?? [],
    decisions: {
      shared: ds.decisions?.shared ?? {},
      advisorMap: ds.decisions?.advisorMap ?? {},
    },
    sharedCandidates: hasAllTables ? findSharedCandidates(ds.tables) : [],
    homeroomOptions: buildHomeroomOptions(ds),
  };
}

// PUT /datasets/:id/decisions — บันทึก shared/advisor decisions
// body: { datasetVersion, shared: { [subject_id]: string[][] }, advisorMap: { [group_id]: string | string[] } }
export async function saveDecisions({ adapter, req, datasetId, body }) {
  const ds = assertOwner(req, await adapter.get(`datasets/${datasetId}`), 'ชุดข้อมูล');
  const { datasetVersion, shared, advisorMap } = body ?? {};
  if (!Number.isInteger(datasetVersion) || datasetVersion !== ds.version) {
    throw new AppError('VERSION_CONFLICT', `เวอร์ชันข้อมูลไม่ตรง (ส่ง ${datasetVersion} แต่ปัจจุบัน ${ds.version})`);
  }

  // ตรวจความถูกต้องของ advisorMap (group_id และ teacher_id ต้องมีอยู่จริงในชุดข้อมูล)
  if (advisorMap !== undefined) {
    if (advisorMap === null || typeof advisorMap !== 'object' || Array.isArray(advisorMap)) {
      throw new AppError('SCHEMA_INVALID', 'advisorMap ต้องเป็นออบเจ็กต์ { group_id: teacher_id | teacher_id[] }');
    }
    const knownGroups = new Set(toObjects(ds.tables?.student_group).map((g) => g.group_id));
    const knownTeachers = new Set(toObjects(ds.tables?.teacher).map((t) => t.teacher_id));
    for (const [gid, val] of Object.entries(advisorMap)) {
      if (!knownGroups.has(gid)) {
        throw new AppError('UNKNOWN_REFERENCE', `ไม่พบกลุ่ม ${gid} ในข้อมูล`, [{ group_id: gid }]);
      }
      const tids = Array.isArray(val) ? val : (typeof val === 'string' && val ? [val] : []);
      for (const tid of tids) {
        if (!knownTeachers.has(tid)) {
          throw new AppError('UNKNOWN_REFERENCE', `ไม่พบครู ${tid} ในข้อมูล`, [{ group_id: gid, teacher_id: tid }]);
        }
      }
    }
  }

  const decisions = { shared: shared ?? {}, advisorMap: advisorMap ?? {} };
  await adapter.update(`datasets/${datasetId}`, { decisions, updatedAt: Date.now() });
  return { datasetId, version: ds.version, decisions };
}

// GET /datasets/:id/cleaned/:type — ดาวน์โหลดตารางที่ล้างแล้ว
export async function getCleanedTable({ adapter, req, datasetId, type }) {
  const ds = assertOwner(req, await adapter.get(`datasets/${datasetId}`), 'ชุดข้อมูล');
  if (!FILE_TYPES.includes(type)) throw new AppError('SCHEMA_INVALID', `ประเภทไฟล์ "${type}" ไม่รองรับ`);
  const table = ds.tables?.[type];
  if (!table) throw new AppError('NOT_FOUND', `ยังไม่มีตาราง ${type} ในชุดข้อมูลนี้`);
  return table; // { columns, rows }
}

// GET /datasets/:id/cleaning-log — บันทึกการล้างข้อมูล
export async function getCleaningLog({ adapter, req, datasetId }) {
  const ds = assertOwner(req, await adapter.get(`datasets/${datasetId}`), 'ชุดข้อมูล');
  return { datasetId, version: ds.version, cleansing: ds.cleansing ?? [] };
}

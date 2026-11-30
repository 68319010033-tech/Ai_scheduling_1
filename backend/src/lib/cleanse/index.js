import { FILE_TYPES } from '../../constants.js';
import { AppError } from '../../errors.js';

// ตัวล้างข้อมูล 7 ไฟล์ — ฟังก์ชันล้วน (ไม่แตะ DB) · ล้างได้เฉพาะ: BOM, ตัดช่องว่าง, 14.0→14, ลบแถวซ้ำทุกคอลัมน์
// ทุกอย่างอื่น (ว่าง, ซ้ำคีย์, อ้างอิงไม่เจอ, ตัวเลขผิด) = รายงานเป็น issue ไม่แก้ · ไม่แตะรหัสนอกจากตัดช่องว่าง (CLAUDE_b.md หมวด 2)
// เลขแถว (row) = เลขบรรทัดในไฟล์ต้นฉบับ โดยหัวตารางคือบรรทัด 1 → แถวข้อมูลแรก = 2

const INT = /^\d+$/;
const INT_DOT0 = /^(\d+)\.0+$/;
const TIME = /^\d{1,2}:\d{2}$/;

export const TABLE_SPECS = {
  teacher: {
    columns: ['teacher_id', 'teacher_name', 'role'],
    required: ['teacher_id', 'teacher_name', 'role'],
    key: ['teacher_id'],
  },
  student_group: {
    columns: ['group_id', 'group_name', 'student_count', 'advisor'],
    required: ['group_id', 'group_name', 'student_count'],
    key: ['group_id'],
    numeric: ['student_count'],
  },
  room: {
    columns: ['room_id', 'room_name', 'room_type'],
    required: ['room_id', 'room_name', 'room_type'],
    key: ['room_id'],
  },
  subject: {
    columns: ['subject_id', 'subject_name', 'theory', 'practice', 'credit'],
    required: ['subject_id', 'subject_name', 'theory', 'practice', 'credit'],
    key: ['subject_id'],
    numeric: ['theory', 'practice', 'credit'],
  },
  teach: {
    columns: ['teacher_id', 'subject_id'],
    required: ['teacher_id', 'subject_id'],
    key: ['teacher_id', 'subject_id'],
    refs: [
      { column: 'teacher_id', to: 'teacher', toColumn: 'teacher_id' },
      { column: 'subject_id', to: 'subject', toColumn: 'subject_id' },
    ],
  },
  register: {
    columns: ['group_id', 'subject_id'],
    required: ['group_id', 'subject_id'],
    key: ['group_id', 'subject_id'],
    refs: [
      { column: 'group_id', to: 'student_group', toColumn: 'group_id' },
      { column: 'subject_id', to: 'subject', toColumn: 'subject_id' },
    ],
  },
  // วัน/คาบ/เวลา อ่านจากไฟล์เสมอ ไม่ฝังตายตัว (หมวด 2) → ตรวจแค่รูปแบบ ไม่ตรวจว่าเป็น Mon..Fri
  timeslot: {
    columns: ['timeslot_id', 'day', 'period', 'start', 'end'],
    required: ['timeslot_id', 'day', 'period', 'start', 'end'],
    key: ['timeslot_id'],
    numeric: ['period'],
    patterns: { start: TIME, end: TIME },
  },
};

const MAX_DETAILS = 20;

// ตรวจรูปแบบ body ก่อนล้าง — ผิด = SCHEMA_INVALID (400) · ข้อมูลในตารางผิด ไม่ใช่เรื่องของฟังก์ชันนี้
export function checkImportBody(body) {
  const files = body?.files;
  if (!Array.isArray(files) || files.length === 0) {
    throw new AppError('SCHEMA_INVALID', 'ต้องส่ง files เป็นอาร์เรย์อย่างน้อย 1 ไฟล์', [
      { path: 'files', message: 'ต้องเป็นอาร์เรย์ที่ไม่ว่าง' },
    ]);
  }
  const details = [];
  const seen = new Set();
  files.forEach((f, i) => {
    const p = `files[${i}]`;
    if (!f || typeof f !== 'object' || Array.isArray(f)) {
      details.push({ path: p, message: 'ต้องเป็นอ็อบเจกต์' });
      return;
    }
    if (!FILE_TYPES.includes(f.type)) {
      details.push({ path: `${p}.type`, message: `type ต้องเป็นหนึ่งใน: ${FILE_TYPES.join(', ')}` });
    } else if (seen.has(f.type)) {
      details.push({ path: `${p}.type`, message: `ส่งไฟล์ชนิด ${f.type} ซ้ำ` });
    } else {
      seen.add(f.type);
    }
    for (const k of ['sourceName', 'sheet']) {
      if (f[k] !== undefined && f[k] !== null && typeof f[k] !== 'string') {
        details.push({ path: `${p}.${k}`, message: `${k} ต้องเป็นข้อความ` });
      }
    }
    if (!Array.isArray(f.headers) || !f.headers.every((h) => typeof h === 'string')) {
      details.push({ path: `${p}.headers`, message: 'headers ต้องเป็นอาร์เรย์ของข้อความ' });
    }
    if (!Array.isArray(f.rows)) {
      details.push({ path: `${p}.rows`, message: 'rows ต้องเป็นอาร์เรย์ของอาร์เรย์ของข้อความ' });
    } else {
      const bad = f.rows.findIndex((r) => !Array.isArray(r) || !r.every((c) => typeof c === 'string'));
      if (bad !== -1) {
        details.push({ path: `${p}.rows[${bad}]`, message: 'ทุกแถวต้องเป็นอาร์เรย์ของข้อความ (แปลงตัวเลข/ว่างเป็น string ก่อนส่ง)' });
      }
    }
  });
  if (details.length) {
    throw new AppError('SCHEMA_INVALID', 'รูปแบบข้อมูลที่ส่งมาไม่ถูกต้อง', details.slice(0, MAX_DETAILS));
  }
  return files;
}

export function cleanseDataset(files) {
  const cleansing = [];
  const issues = [];
  const tables = {};
  const counts = {};
  const lines = {}; // เลขบรรทัดต้นฉบับของแต่ละแถวที่เก็บไว้ (ขนานกับ tables[type].rows)
  const usable = new Set(); // ชนิดที่มีไฟล์และคอลัมน์ครบ → ตรวจอ้างอิงได้
  const byType = new Map(files.map((f) => [f.type, f]));

  const log = (file, row, column, action, before = null, after = null) =>
    cleansing.push({ file, row, column, action, source: 'auto', before, after });
  const issue = (severity, code, file, row, column, message, value = null) =>
    issues.push({ severity, code, file, row, column, message, value });

  for (const type of FILE_TYPES) {
    const f = byType.get(type);
    if (!f) {
      issue('block', 'MISSING_FILE', type, null, null, `ไม่พบไฟล์ ${type}`);
      tables[type] = { columns: TABLE_SPECS[type].columns, rows: [] };
      counts[type] = 0;
      lines[type] = [];
      continue;
    }
    const spec = TABLE_SPECS[type];

    // ---- หัวตาราง: BOM → ตัดช่องว่าง → ตรวจคอลัมน์ซ้ำ/ขาด/เกิน
    const headers = f.headers.map((raw, i) => {
      let h = raw;
      if (i === 0 && h.startsWith('\uFEFF')) {
        h = h.slice(1);
        log(type, 1, h.trim(), 'bom_removed', raw, h);
      }
      const t = h.trim();
      if (t !== h) log(type, 1, t, 'trim', h, t);
      return t;
    });
    const colIndex = new Map();
    const dupReported = new Set();
    headers.forEach((h, i) => {
      if (!colIndex.has(h)) colIndex.set(h, i);
      else if (!dupReported.has(h)) {
        dupReported.add(h);
        issue('block', 'DUPLICATE_COLUMN', type, 1, h, `คอลัมน์ "${h}" ซ้ำในไฟล์ ${type}`, h);
      }
    });
    const missing = spec.columns.filter((c) => !colIndex.has(c));
    for (const c of missing) issue('block', 'MISSING_COLUMN', type, 1, c, `ไฟล์ ${type} ขาดคอลัมน์ "${c}"`, c);
    for (const h of colIndex.keys()) {
      if (!spec.columns.includes(h)) {
        issue('warn', 'EXTRA_COLUMN', type, 1, h, `คอลัมน์ "${h}" ในไฟล์ ${type} ไม่ได้ใช้ จึงถูกข้าม`, h);
      }
    }
    if (missing.length) {
      tables[type] = { columns: spec.columns, rows: [] };
      counts[type] = 0;
      lines[type] = [];
      continue;
    }
    usable.add(type);

    // ---- แถว
    const numeric = new Set(spec.numeric ?? []);
    const required = new Set(spec.required);
    const outRows = [];
    const outLines = [];
    const seenRows = new Set();
    f.rows.forEach((rawRow, idx) => {
      const line = idx + 2;
      if (rawRow.length !== headers.length) {
        issue('block', 'ROW_LENGTH_MISMATCH', type, line, null,
          `แถว ${line} ของ ${type} มี ${rawRow.length} ช่อง แต่หัวตารางมี ${headers.length} ช่อง (ไม่นำแถวนี้เข้าตาราง)`);
        return;
      }
      const row = spec.columns.map((c) => {
        const orig = rawRow[colIndex.get(c)];
        let v = orig.trim();
        if (v !== orig) log(type, line, c, 'trim', orig, v);
        if (numeric.has(c) && v !== '') {
          const m = INT_DOT0.exec(v);
          if (m) {
            log(type, line, c, 'number_normalized', v, m[1]);
            v = m[1];
          }
          if (!INT.test(v)) {
            issue('block', 'BAD_NUMBER', type, line, c, `${type}.${c} แถว ${line}: "${v}" ไม่ใช่จำนวนเต็มไม่ติดลบ`, v);
          }
        }
        if (v === '' && required.has(c)) {
          issue('block', 'EMPTY_REQUIRED', type, line, c, `${type}.${c} แถว ${line} ว่าง แต่เป็นคอลัมน์บังคับ`);
        }
        const re = spec.patterns?.[c];
        if (re && v !== '' && !re.test(v)) {
          issue('block', 'BAD_VALUE', type, line, c, `${type}.${c} แถว ${line}: "${v}" รูปแบบไม่ถูกต้อง`, v);
        }
        return v;
      });
      const sig = JSON.stringify(row);
      if (seenRows.has(sig)) {
        log(type, line, null, 'duplicate_row_dropped', row.join(' | '), null);
        return;
      }
      seenRows.add(sig);
      outRows.push(row);
      outLines.push(line);
    });

    // ---- คีย์ซ้ำ (หลังลบแถวซ้ำทั้งแถวแล้ว) → รายงาน ไม่ลบ
    const keyIdx = spec.key.map((c) => spec.columns.indexOf(c));
    const seenKeys = new Map();
    outRows.forEach((row, i) => {
      const vals = keyIdx.map((k) => row[k]);
      if (vals.every((v) => v === '')) return; // ว่าง = EMPTY_REQUIRED อยู่แล้ว
      const ks = JSON.stringify(vals);
      if (seenKeys.has(ks)) {
        issue('block', 'DUPLICATE_KEY', type, outLines[i], spec.key.join(','),
          `${type} แถว ${outLines[i]}: ${spec.key.join(',')} = "${vals.join(',')}" ซ้ำกับแถว ${seenKeys.get(ks)} (ข้อมูลต่างกัน ระบบไม่ลบให้)`, vals.join(','));
      } else seenKeys.set(ks, outLines[i]);
    });

    tables[type] = { columns: spec.columns, rows: outRows };
    counts[type] = outRows.length;
    lines[type] = outLines;
  }

  // ---- อ้างอิงข้ามไฟล์ (เฉพาะไฟล์ที่ใช้ได้ทั้งสองฝั่ง)
  for (const type of FILE_TYPES) {
    if (!usable.has(type)) continue;
    const spec = TABLE_SPECS[type];
    for (const ref of spec.refs ?? []) {
      if (!usable.has(ref.to)) continue;
      const tIdx = TABLE_SPECS[ref.to].columns.indexOf(ref.toColumn);
      const known = new Set(tables[ref.to].rows.map((r) => r[tIdx]));
      const cIdx = spec.columns.indexOf(ref.column);
      tables[type].rows.forEach((row, i) => {
        const v = row[cIdx];
        if (v !== '' && !known.has(v)) {
          issue('block', 'UNKNOWN_REFERENCE', type, lines[type][i], ref.column,
            `${type}.${ref.column} แถว ${lines[type][i]}: "${v}" ไม่มีใน ${ref.to}.${ref.toColumn}`, v);
        }
      });
    }
  }

  return { tables, counts, cleansing, issues };
}
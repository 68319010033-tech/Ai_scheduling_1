// output.csv (CLAUDE_b.md หมวด 4): หัวไฟล์เป๊ะ · 1 แถว = 1 กลุ่ม × 1 คาบ · ไม่มี BOM (กันหัวไฟล์ไม่ตรง)
export const OUTPUT_HEADER = ['group_id', 'timeslot_id', 'subject_id', 'teacher_id', 'room_id'];

const esc = (v) => {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toOutputCsv(rows) {
  const lines = rows.map((r) => OUTPUT_HEADER.map((c) => esc(r[c])).join(','));
  return [OUTPUT_HEADER.join(','), ...lines].join('\n') + '\n';
}

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0] === ''));
}

// อ่าน output.csv กลับ (ใช้ทดสอบ round trip) · หัวไฟล์ไม่ตรง/จำนวนช่องผิด = throw
export function parseOutputCsv(text) {
  const all = parseCsv(String(text).replace(/^\uFEFF/, ''));
  const [header, ...body] = all;
  if (!header || header.join(',') !== OUTPUT_HEADER.join(',')) {
    throw new Error(`หัวไฟล์ output.csv ไม่ตรง (ต้องเป็น ${OUTPUT_HEADER.join(',')})`);
  }
  return body.map((r, i) => {
    if (r.length !== OUTPUT_HEADER.length) throw new Error(`output.csv แถว ${i + 2} มี ${r.length} ช่อง ต้องมี ${OUTPUT_HEADER.length}`);
    return Object.fromEntries(OUTPUT_HEADER.map((c, k) => [c, r[k]]));
  });
}
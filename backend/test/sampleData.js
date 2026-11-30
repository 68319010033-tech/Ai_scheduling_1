import { readFileSync } from 'node:fs';
import { FILE_TYPES } from '../src/constants.js';

// ---- ตัวอ่าน CSV เล็กๆ สำหรับเทสต์ (ไม่ตัด BOM ไม่ trim — ให้ตัวล้างทำเอง)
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
  return rows;
}
export function loadSample() {
  return FILE_TYPES.map((type) => {
    const text = readFileSync(new URL(`../../sample_data/${type}.csv`, import.meta.url), 'utf8');
    const [headers, ...rows] = parseCsv(text);
    return { type, sourceName: `${type}.csv`, headers, rows };
  });
}
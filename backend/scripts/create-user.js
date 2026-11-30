// สร้างบัญชี (เช่น กรรมการ) ยืนยันอีเมลแล้วทันที ไม่ผ่าน OTP · รันจากเชลล์เท่านั้น ไม่ใช่ endpoint สาธารณะ
// ใช้: node scripts/create-user.js <email> <password> [ชื่อ]
import { loadConfig } from '../src/config.js';
import { createAdapter } from '../src/lib/adapter/index.js';
import { createUser } from '../src/lib/users.js';

const [email, password, ...nameParts] = process.argv.slice(2);
if (!email || !password) {
  console.error('ใช้: node scripts/create-user.js <email> <password> [ชื่อ]');
  process.exit(1);
}
const adapter = createAdapter(loadConfig());
if (adapter.kind === 'memory') {
  console.error('ใช้ไม่ได้กับ DB แบบ memory (สคริปต์เป็นคนละ process กับเซิร์ฟเวอร์) — ต้องใช้ Firebase');
  process.exit(1);
}
const id = await createUser(adapter, { email, password, name: nameParts.join(' ') || email, verified: true });
console.log('สร้างบัญชีแล้ว:', id);
process.exit(0);
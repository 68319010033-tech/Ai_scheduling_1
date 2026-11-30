import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { AppError } from '../errors.js';

export const normalizeEmail = (e) => String(e ?? '').trim().toLowerCase();
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isValidEmail = (e) => e.length <= 254 && EMAIL_RE.test(e);
// คีย์ RTDB ห้ามมี "." → เข้ารหัสอีเมลเป็น base64url
export const emailKey = (email) => Buffer.from(email).toString('base64url');
// ใช้เทียบรหัสเมื่อไม่พบอีเมล เพื่อให้เวลาตอบใกล้เคียงกัน (กันเดาว่ามีบัญชีหรือไม่)
export const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 10);

export async function findUserByEmail(adapter, email) {
  const id = await adapter.get(`emailIndex/${emailKey(email)}`);
  if (!id) return null;
  const user = await adapter.get(`users/${id}`);
  return user ? { id, ...user } : null;
}

// role เป็น 'user' เสมอ — ผู้ใช้เลือก admin เองไม่ได้
export async function createUser(adapter, { email, password, name, verified = false, selfRegistered = false }) {
  email = normalizeEmail(email);
  if (!isValidEmail(email)) throw new AppError('SCHEMA_INVALID', 'รูปแบบอีเมลไม่ถูกต้อง');
  if (typeof password !== 'string' || password.length < 8 || Buffer.byteLength(password) > 72) {
    throw new AppError('SCHEMA_INVALID', 'รหัสผ่านต้องยาวอย่างน้อย 8 ตัวอักษร และไม่เกิน 72 ไบต์');
  }
  if (await adapter.get(`emailIndex/${emailKey(email)}`)) {
    throw new AppError('SCHEMA_INVALID', 'อีเมลนี้มีบัญชีอยู่แล้ว', [{ code: 'EMAIL_TAKEN' }]);
  }
  const id = randomUUID();
  await adapter.set(`users/${id}`, {
    email,
    name: String(name ?? '').trim().slice(0, 80),
    role: 'user',
    verified,
    selfRegistered,
    passwordHash: await bcrypt.hash(password, 10),
    createdAt: Date.now(),
  });
  if (!(await adapter.setIfAbsent(`emailIndex/${emailKey(email)}`, id))) {
    await adapter.remove(`users/${id}`);
    throw new AppError('SCHEMA_INVALID', 'อีเมลนี้มีบัญชีอยู่แล้ว', [{ code: 'EMAIL_TAKEN' }]);
  }
  return id;
}

export const publicUser = (id, u) => ({ id, email: u.email, name: u.name, role: u.role });

import express from 'express';
import { notImplemented as ni } from './stub.js';

// ขั้นแรก: login/register/logout/me · ขั้นหลัง: otp/google/password reset (หมวด 6 Auth)
export function authRoutes({ auth, config }) {
  const r = express.Router();
  r.use(express.json({ limit: config.authJsonLimit }));
  r.get('/config', ni('auth/config'));
  r.post('/register', ni('auth/register'));
  r.post('/login', ni('auth/login'));
  r.post('/refresh', ni('auth/refresh'));
  r.get('/me', auth, ni('auth/me'));
  r.post('/logout', auth, ni('auth/logout'));
  r.post('/otp/request', ni('auth/otp/request'));
  r.post('/otp/verify', ni('auth/otp/verify'));
  r.post('/password/reset', ni('auth/password/reset'));
  r.post('/google', ni('auth/google'));
  return r;
}

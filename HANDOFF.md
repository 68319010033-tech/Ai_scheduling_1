# HANDOFF — backend โครง + API router + middleware (เพื่อน → Song)

**สถานะ:** โครง backend ใช้งานได้ · ทุก endpoint ในสัญญา (หมวด 7) มี route แล้ว แต่ **ยังเป็น stub** (ตอบ `501 NOT_IMPLEMENTED`) ยกเว้น `GET /api/health` · ผ่านเทสต์ 21/21 (`npm test`) · **ยังไม่ได้ทดสอบ:** บน Render จริง, Firebase, ความเร็ว/RAM

## รัน
```
cd backend && npm install
cp .env.example .env      # dev ไม่ใส่ JWT_SECRET ก็ได้ (ใช้ค่า dev)
npm run dev               # http://localhost:3000   · npm test = เทสต์ทั้งหมด
```
(เสนอเติมหมวด 10 ข้อ 6: run=`npm run dev` · test=`npm test` ใน `backend/`)

## Song ต้องรู้ (ฝั่ง frontend/deploy)
- Base `/api` · JSON · รหัสเป็น string · **error ทุกกรณี** `{ "error": { "code", "message"(ไทย), "details": [] } }`
- Auth = cookie HttpOnly (`access_token`, `refresh_token`) — frontend **ไม่ต้องแตะ token** แค่ `fetch(..., { credentials: 'same-origin' })` ผ่าน wrapper เดียว
- **ทุก request แบบ POST/PUT/PATCH/DELETE ต้องมีหัว `Origin` ตรง `APP_ORIGIN`** ไม่งั้นได้ 403 · เบราว์เซอร์ใส่ให้เอง · dev ค่าเริ่มต้น `http://localhost:5173` (Vite) — ถ้าใช้พอร์ตอื่นให้ตั้ง `APP_ORIGIN` · Vite proxy `/api` → `localhost:3000` ได้เลย
- ทุก route ต้องล็อกอิน **ยกเว้น** `GET /health` และ `/auth/*` (ยกเว้น `/auth/me`, `/auth/logout` ต้องล็อกอิน) → ไม่ล็อกอิน = 401 `UNAUTHENTICATED` → ส่งไปหน้า login
- `POST /solve-jobs` **ต้องมีหัว `Idempotency-Key`** (8–128 ตัวอักษร ใช้ UUID) ไม่งั้น 400
- `:type` ต้องเป็น teacher|student_group|room|subject|teach|register|timeslot · `export?format=` ต้องเป็น csv|report → ผิด = 400 `SCHEMA_INVALID`
- body ใหญ่เกิน (ค่าเริ่มต้น 25 MB) = 413 · `/auth/*` จำกัด 100 KB
- ตารางสถานะ HTTP: SCHEMA_INVALID 400 · UNAUTHENTICATED 401 · FORBIDDEN 403 · NOT_FOUND 404 · VERSION_CONFLICT/POLICY_UNRESOLVED 409 · UNKNOWN_REFERENCE 422 · QUEUE_FULL 429 · SOLVER_FAILED 500 · WORKER_UNAVAILABLE 503
- **Deploy หน้าเปล่า:** ตอนนี้ Express ยังไม่เสิร์ฟ `frontend/dist` และยังไม่มี `render.yaml` (รอยืนยัน same-origin) · production ต้องตั้ง env: `APP_ORIGIN`, `JWT_SECRET` (≥32 ตัว), และ `DB_ADAPTER=memory` ชั่วคราว (Firebase adapter ยังไม่ทำ — ถ้าไม่ตั้ง server จะไม่ขึ้น โดยตั้งใจ ไม่ fallback เงียบๆ)

## โครง (`backend/`)
`src/app.js` ประกอบแอป · `server.js` เริ่มเซิร์ฟเวอร์ · `config.js` env · `errors.js` AppError + รหัส · `routes/*` ตามสัญญา · `middleware/` requestId, originCheck, auth(requireAuth/requireRole), idempotency, params, notFound, errorHandler · `lib/` adapter(memory), tokens, cookies, sessions, ownership, และที่ว่างไว้: cleanse/ validator/ export/ jobStore.js
ลำดับใน router: `health → originCheck → auth → อ่าน JSON body` (ต้อง auth ก่อน parse เพื่อไม่ให้คนไม่ล็อกอินส่งไฟล์หนัก)

## เพิ่มนอกสัญญา — ⚠️ รอยืนยัน (ยังไม่ได้แก้หมวด 7)
1. รหัส error `NOT_IMPLEMENTED` (501) และ `INTERNAL_ERROR` (500) — ชั่วคราวให้โครงทำงาน NOT_IMPLEMENTED ลบทิ้งเมื่อ handler ครบ
2. ค่า HTTP status ของรหัส error (ตารางข้างบน) — สัญญาเดิมไม่ได้กำหนด
3. path `sessions/{sid}` ใน DB (ต้องมีเพื่อเพิกถอน session) · ฟิลด์ `ownerId` บน resource · `users/{id}` ต้องมี `role`
4. ชื่อ cookie · refresh cookie จำกัด path `/api/auth`

## ยังไม่ทำ / ขั้นต่อไป (ตามหมวด 9 ขั้น 0)
- handler จริงทั้งหมด (ตอนนี้ stub) — ลำดับแนะนำ: adapter Firebase → auth (register/login/me/logout/refresh + `create-user` script สำหรับกรรมการ) → datasets/import + cleanse → link/events → worker CP-SAT
- rate limit ล็อกอิน/OTP · ที่เก็บ Idempotency-Key จริง · `worker/` (Python) ยังไม่ได้สร้าง
- ⚠️ ก่อน Song ต่อ API จริง: ถ้าจะเปลี่ยนรูป request/response ให้แก้หมวด 7 ก่อน แล้วแจ้งกัน

## Auth (พร้อมใช้แล้ว)
- POST /auth/login {email,password} → 200 {user:{id,email,name,role}} + ตั้ง cookie เอง · ผิด → 401 "อีเมลหรือรหัสผ่านไม่ถูกต้อง" · ผิด 5 ครั้ง/อีเมล = HTTP 429 code FORBIDDEN details[0].retryAfterSec
- GET /auth/me → {user} (ใช้ยืนยันหลังล็อกอินก่อนเข้าแอป) · POST /auth/logout → {ok:true}
- POST /auth/refresh → {ok:true} หมุน cookie · ⚠️ เรียกทีละครั้งเท่านั้น (single-flight): ถ้ายิง 2 ครั้งพร้อมกัน ครั้งที่ 2 จะถูกมองว่าใช้ token ซ้ำ แล้ว session ถูกปิด
- GET /auth/config → {passwordLogin,selfRegister,otp,google} ใช้ซ่อน/แสดงปุ่ม (ตอนนี้ selfRegister/otp/google = false)
- register/otp/google/reset ยังเป็น 501
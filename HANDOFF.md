# HANDOFF — Backend + AI พร้อมเชื่อม Frontend (เพื่อน → Song)

**สถานะ:** Backend และ AI (OR-Tools CP-SAT + `diagnose()`) พร้อมใช้งานครบทุก endpoint หลักแล้ว
- **เทสต์ทั้งหมด (`PYTHON_BIN=python npm test`)**: ผ่าน **73/73** (0 ตก · 0 ข้าม)
- **เมทริกซ์ทดสอบ 12 กรณี (`npm run benchmark`)**: ผ่าน **12/12 (`OPTIMAL`)** · เวลา **1.42–2.57 วินาที** · Peak RAM **98.9–135.5 MB** · Reproducibility (`seed=1`) **100%**
- **ยังไม่ได้ทำ / ขั้นหลัง:**
  - `POST /auth/register`, `otp`, `google`, `password/reset` (ยังเป็น `501` — ใช้ `npm run create-user` สร้างบัญชีให้กรรมการ)
  - `baseline.py` (ตัดออกตามที่ตกลง)

## Deploy (Same-origin บน Render)
- มี [Dockerfile](file:///c:/Scheduling_Ai_1/Ai_scheduling_1/Dockerfile), [.dockerignore](file:///c:/Scheduling_Ai_1/Ai_scheduling_1/.dockerignore), [render.yaml](file:///c:/Scheduling_Ai_1/Ai_scheduling_1/render.yaml), และ [requirements.txt](file:///c:/Scheduling_Ai_1/Ai_scheduling_1/backend/worker/requirements.txt) พร้อมแล้ว
- Express ([app.js](file:///c:/Scheduling_Ai_1/Ai_scheduling_1/backend/src/app.js)) รองรับเสิร์ฟ `frontend/dist` + SPA fallback อัตโนมัติ (ถ้าวางโฟลเดอร์ `frontend/` ไว้ระดับเดียวกับ `backend/` ตอน `docker build` จะ build ให้อัตโนมัติ)
- Env ที่ต้องตั้งบน Render Dashboard: `APP_ORIGIN` (URL ของ Render), `FIREBASE_DATABASE_URL`, `FIREBASE_SERVICE_ACCOUNT` (JSON หรือ base64) · (`JWT_SECRET` สร้างอัตโนมัติใน `render.yaml`, `PYTHON_BIN=python3`, `DB_ADAPTER=firebase`)

---

## วิธีรัน (ใน `backend/`)
```bash
cd backend
npm install
cp .env.example .env      # dev ใช้ค่าเริ่มต้นได้ (DB_ADAPTER=memory) · ถ้าใช้ Windows ให้ตั้ง PYTHON_BIN=python
npm run dev               # http://localhost:3000
```
- รันเทสต์ทั้งหมด: `PYTHON_BIN=python npm test`
- รันเมทริกซ์ 12 กรณี: `PYTHON_BIN=python npm run benchmark`
- สร้างบัญชี (กรรมการ/ทดสอบ): `npm run create-user`

---

## กฎกลางที่ Frontend ต้องรู้
1. **Base `/api`** · JSON · รหัสทุกชนิดเป็น `string` · **error ทุกรูปแบบ:**
   `{ "error": { "code", "message" (ไทย), "details": [] } }`
2. **Auth ใช้ HttpOnly Cookie** (`access_token`, `refresh_token`) — Frontend ไม่ต้องเก็บ token เอง แค่ส่ง `credentials: 'same-origin'` (หรือ `'include'` ถ้าคนละพอร์ต) ผ่าน API wrapper เดียว
3. **ทุกคำขอ `POST / PUT / PATCH / DELETE` ต้องมี header `Origin` ตรง `APP_ORIGIN`** (ค่า dev เริ่มต้น `http://localhost:5173`) — แนะนำตั้ง Vite proxy `/api` → `http://localhost:3000`
4. **ทุก route ต้องล็อกอิน** ยกเว้น `GET /api/health` และ `/api/auth/*` (`login`, `refresh`, `config`) · ถ้าได้ `401 UNAUTHENTICATED` ให้พาไปหน้า Login
5. **`POST /api/solve-jobs` ต้องส่ง header `Idempotency-Key`** (8–128 ตัวอักษร เช่น `crypto.randomUUID()`) ไม่งั้นได้ `400 SCHEMA_INVALID`

---

## API ที่พร้อมให้ Frontend เรียกใช้งาน

### 1. Auth
- `GET /api/auth/config` → `{ passwordLogin: true, selfRegister: false, otp: false, google: false }`
- `POST /api/auth/login` `{ email, password }` → `200 { user: { id, email, name, role } }` + ตั้ง cookie อัตโนมัติ (ผิด 5 ครั้ง/อีเมล → `429 FORBIDDEN` พร้อม `details[0].retryAfterSec`)
- `GET /api/auth/me` → `{ user }`
- `POST /api/auth/logout` → `{ ok: true }`
- `POST /api/auth/refresh` → `{ ok: true }` *(ต้องเรียกแบบ single-flight ทีละครั้งเท่านั้น)*

### 2. Datasets (① อัปโหลด · ② ตรวจและแก้ข้อมูล)
- `POST /api/datasets/import`
  - Body: `{ files: [{ type, sourceName?, sheet?, headers: string[], rows: any[][] }] }`
  - `type` ∈ `teacher | student_group | room | subject | teach | register | timeslot`
  - Response `201`: `{ datasetId, version, counts, cleansing, issues }`
- `GET /api/datasets` → รายการชุดข้อมูลที่บันทึกไว้ (`saved: true`) ของผู้ใช้
  - Response: `[{ datasetId, name, version, createdAt, updatedAt, counts, hasBlockingIssues }]`
- `GET /api/datasets/:id` → ข้อมูลชุดข้อมูล + ตัวเลือกสำหรับหน้าเลือกเรียนร่วมและครู Homeroom
  - Response: `{ datasetId, name, version, saved, counts, issues, decisions, sharedCandidates, homeroomOptions: { groups: [{ group_id, group_name, advisorRaw, selectedTeacherIds, suggestedTeacherIds }], teachers: [{ teacher_id, teacher_name, role }] } }`
  - *(ใช้ `homeroomOptions.teachers` เป็น dropdown ให้ผู้ใช้เลือกครูที่ปรึกษาสำหรับ Homeroom บนหน้าเว็บ แล้วส่งบันทึกผ่าน `PUT /api/datasets/:id/decisions`)*
- `POST /api/datasets/:id/save` `{ name }` → `200 { datasetId, version, name }`
- `PUT /api/datasets/:id/tables/:type` `{ columns, rows }` → `200 { datasetId, version, type, counts, issues }` *(เพิ่ม `version` อัตโนมัติ)*
- `POST /api/datasets/:id/validate` → `200 { datasetId, version, counts, cleansing, issues }` *(เพิ่ม `version` อัตโนมัติ)*
- `GET /api/datasets/:id/cleaned/:type` → `200 { columns, rows }`
- `GET /api/datasets/:id/cleaning-log` → `200 { datasetId, version, cleansing }`
- `PUT /api/datasets/:id/decisions`
  - Body: `{ datasetVersion, shared: { [subject_id]: string[][] }, advisorMap: { [group_id]: string | string[] } }`
  - ⚠️ ต้องส่ง `datasetVersion` ให้ตรงกับเวอร์ชันปัจจุบัน ไม่งั้นได้ `409 VERSION_CONFLICT`
  - Response `200`: `{ datasetId, version, decisions }`

### 3. Rules (③ หน้าจัดตาราง)
- `GET /api/rules` → คืนรายการสวิตช์เงื่อนไข 5 ข้อ (ทั้งหมด `status: "ready"`):
  1. `room.type_match` (`group: "room"`) — ห้องเรียนตรงประเภทคาบ (ทฤษฎี/ปฏิบัติ)
  2. `teacher.leader_meeting` (`group: "teacher"`) — Leader ประชุมวันอังคาร คาบ 8
  3. `class.homeroom` (`group: "class"`) — Homeroom พบครูที่ปรึกษาอย่างน้อย 1 ชม./สัปดาห์
  4. `time.activity_lock` (`group: "time"`) — วิชากิจกรรมวันพุธ คาบ 8–9
  5. `class.shared_groups` (`group: "class"`) — เรียนร่วมหลายกลุ่ม

### 4. Solve Jobs (③ สั่งจัดตาราง + แผงงาน)
- `POST /api/solve-jobs` (header `Idempotency-Key`)
  - Body: `{ datasetId, datasetVersion, rules: { "<rule_id>": true|false }, seed? }`
  - Response `202`: `{ jobId, status: "queued" }`
  - ⚠️ ถ้าเปิด `class.homeroom` แต่กลุ่มยังจับคู่ `advisorMap` ไม่ครบ (และชื่อ `advisor` ไม่ตรง `teacher_name` เป๊ะ) → ได้ `409 POLICY_UNRESOLVED` พร้อมรายการกลุ่มที่ขาด
  - ⚠️ ถ้ามี `issues` ระดับ `block` ค้างอยู่ → ได้ `409 POLICY_UNRESOLVED`
- `GET /api/solve-jobs/:id`
  - Response `200`:
    ```json
    {
      "status": "queued | running | succeeded | failed | cancelled",
      "elapsedSeconds": 2.3,
      "solver": { "status": "OPTIMAL | FEASIBLE | INFEASIBLE | UNKNOWN | MODEL_INVALID", "buildSeconds": 0.2, "searchSeconds": 1.0, "seed": 1 },
      "scheduleId": "uuid-or-null",
      "diagnosis": [{ "rules": ["room.type_match"], "groups": ["G1"], "message": "..." }],
      "error": null
    }
    ```
  - เมื่อ `INFEASIBLE`: `diagnosis` จะมีเหตุผลภาษาไทยและเงื่อนไขต้นเหตุให้แสดงบนหน้าเว็บทันที
- `POST /api/solve-jobs/:id/cancel` → ยกเลิกงานและคืนสถานะล่าสุด

### 5. Schedules (④ ดูตารางสอน · ⑤ ส่งออกผลลัพธ์)
- `GET /api/schedules` → รายการตารางที่บันทึกไว้ (`[{ scheduleId, name, datasetId, createdAt, eventCount }]`)
- `GET /api/schedules/:id` → `{ scheduleId, datasetId, events: [{ eventId, subject_id, kind, teacher_id, room_id, timeslot_id, group_ids }] }`
  - ⚠️ **ข้อสำคัญสำหรับ Frontend:** `room_id` ของคาบ `homeroom` และ `activity` จะเป็น `null` — หน้าตาราง/ส่งออกต้องรองรับ `room_id == null` (ไม่แสดง error)
  - ⚠️ คาบเรียนร่วมจะเป็น 1 event ที่มี `group_ids` หลายตัว (ห้ามตัวตรวจหน้าเว็บนับว่าชน)
- `POST /api/schedules/:id/validate` → `200 { valid, rules: [{ id, name, severity, pass, violations, examples }] }` *(คืนครบ 9 ข้อฐาน — รวม `base.consecutive_block` วิชาเดียวกันเรียนต่อเนื่องอย่างน้อยวันละ 2 คาบ เกิน 3 คาบได้ — + เงื่อนไขสวิตช์ที่เปิดใช้)*
- `POST /api/schedules/:id/save` `{ name }` → `200 { scheduleId, name }`
- `GET /api/schedules/:id/export?format=csv` → ดาวน์โหลด `output.csv` (5 คอลัมน์เป๊ะ: `group_id,timeslot_id,subject_id,teacher_id,room_id`)
- `GET /api/schedules/:id/export?format=report` → ดาวน์โหลด `report.md`

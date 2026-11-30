
<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import {
  Eye, EyeOff, CircleAlert, CalendarDays,
  GraduationCap, Sparkles, ShieldCheck, Clock3,
  BookOpen, Users, CheckCircle2, ArrowRight
} from 'lucide-vue-next'

import { api } from '../lib/api.js'
import { useSessionStore } from '../stores/session.js'


const router = useRouter()
const route = useRoute()
const session = useSessionStore()

const MIN_PASSWORD = 8

const mode = ref('login')
const name = ref('')
const email = ref('')
const password = ref('')
const confirm = ref('')

const showPassword = ref(false)
const showConfirm = ref(false)
const loading = ref(false)
const error = ref('')
const selfRegister = ref(false)

const isRegister = computed(() => mode.value === 'register')

const hint = computed(() => {
  if (isRegister.value && password.value.length < MIN_PASSWORD) {
    return `รหัสผ่านต้องมีอย่างน้อย ${MIN_PASSWORD} ตัวอักษร`
  }
  if (isRegister.value && confirm.value && password.value !== confirm.value) {
    return 'รหัสผ่านทั้งสองช่องไม่ตรงกัน'
  }
  return ''
})

const canSubmit = computed(() => {
  if (loading.value || !email.value.trim() || !password.value) return false

  if (isRegister.value) {
    return (
      selfRegister.value &&
      name.value.trim().length > 0 &&
      password.value.length >= MIN_PASSWORD &&
      password.value === confirm.value
    )
  }

  return true
})

const typewriterTexts = [
  'จัดตารางสอนอย่างเป็นระบบ',
  'ลดความซ้ำซ้อนของตารางเรียน',
  'ช่วยให้การจัดการง่ายขึ้น'
]

const typedText = ref('')
let typingTimer = null
let textIndex = 0
let charIndex = 0
let deleting = false

function runTypewriter() {
  const current = typewriterTexts[textIndex]

  if (!deleting) {
    charIndex++
    typedText.value = current.slice(0, charIndex)

    if (charIndex >= current.length) {
      deleting = true
      typingTimer = setTimeout(runTypewriter, 1800)
      return
    }
  } else {
    charIndex--
    typedText.value = current.slice(0, charIndex)

    if (charIndex <= 0) {
      deleting = false
      textIndex = (textIndex + 1) % typewriterTexts.length
    }
  }

  typingTimer = setTimeout(runTypewriter, deleting ? 35 : 65)
}

onMounted(async () => {
  runTypewriter()

  try {
    const res = await api.get('/auth/config')
    selfRegister.value = Boolean(res?.selfRegister)
  } catch (e) {
    selfRegister.value = false
  }
})

onUnmounted(() => {
  if (typingTimer) clearTimeout(typingTimer)
})

function setMode(nextMode) {
  if (nextMode === 'register' && !selfRegister.value) return

  mode.value = nextMode
  error.value = ''
  password.value = ''
  confirm.value = ''
  showPassword.value = false
  showConfirm.value = false
}

async function submit() {
  if (!canSubmit.value) return

  error.value = ''
  loading.value = true

  try {
    if (isRegister.value) {
      await session.register(
        name.value.trim(),
        email.value.trim(),
        password.value
      )
    } else {
      await session.login(
        email.value.trim(),
        password.value
      )
    }

    await router.replace(safeNext(route.query.next))
  } catch (e) {
    error.value = e?.message || 'ไม่สามารถดำเนินการได้ กรุณาลองอีกครั้ง'
  } finally {
    loading.value = false
  }


function safeNext(value) {
  const path = Array.isArray(value) ? value[0] : value

  if (
    typeof path !== 'string' ||
    !path.startsWith('/') ||
    path.startsWith('//') ||
    path.includes('\\')
  ) {
    return '/'
  }

  return path
}

}

</script>

<template>
  <main class="auth-page">
    <section class="auth-shell">

      <!-- ฝั่งซ้าย: Visual -->
      <aside class="auth-visual">
        <div class="visual-pattern"></div>

        <div class="visual-content">
          <div class="brand">
            <div class="brand-icon">
              <GraduationCap :size="25" />
            </div>
            <span>AI SCHEDULING</span>
          </div>

          <div class="visual-main">
            <div class="eyebrow">
              <Sparkles :size="15" />
              SMART SCHOOL MANAGEMENT
            </div>

            <h1>
              วางแผนตารางสอน<br />
              <span>ให้เป็นเรื่องง่าย</span>
            </h1>

            <p class="visual-description">
              ระบบช่วยจัดตารางเรียนและตารางสอน
              ให้การบริหารจัดการภายในสถานศึกษาเป็นเรื่องง่ายขึ้น
            </p>

            <div class="typing-line">
              <span>{{ typedText }}</span>
              <span class="typing-cursor">|</span>
            </div>

            <!-- ตัวอย่างตารางเรียน -->
            <div class="schedule-card">
              <div class="schedule-head">
                <div>
                  <span class="schedule-caption">WEEKLY OVERVIEW</span>
                  <h3>ตารางเรียนตัวอย่าง</h3>
                </div>
                <div class="schedule-icon">
                  <CalendarDays :size="20" />
                </div>
              </div>

              <div class="schedule-grid">
                <div class="day-label"></div>
                <div v-for="day in ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.']" :key="day" class="day-label">
                  {{ day }}
                </div>

                <template v-for="(period, index) in ['08:30', '09:30', '10:30', '13:00']" :key="period">
                  <div class="time-label">{{ period }}</div>
                  <div
                    v-for="day in 5"
                    :key="`${index}-${day}`"
                    class="schedule-cell"
                    :class="`lesson-${(index + day) % 5}`"
                  >
                    <span v-if="(index + day) % 3 !== 0">
                      {{ ['คณิต', 'วิทย์', 'ภาษา', 'อังกฤษ', 'สังคม'][(index + day) % 5] }}
                    </span>
                  </div>
                </template>
              </div>

              <div class="schedule-footer">
                <span><CheckCircle2 :size="14" /> จัดการตารางได้ในที่เดียว</span>
                <span>AI ASSISTED</span>
              </div>
            </div>
          </div>

          <div class="visual-bottom">
            <div class="visual-feature">
              <ShieldCheck :size="17" />
              <span>จัดการข้อมูลอย่างเป็นระบบ</span>
            </div>
            <span class="visual-version">SMART SCHEDULING SYSTEM</span>
          </div>
        </div>
      </aside>

      <!-- ฝั่งขวา: Form -->
      <section class="auth-form-side">
        <div class="mobile-brand">
          <div class="brand-icon">
            <GraduationCap :size="23" />
          </div>
          <span>AI SCHEDULING</span>
        </div>

        <div class="form-container">
          <div class="form-top">
            <div class="form-symbol">
              <BookOpen :size="23" />
            </div>

            <p class="form-kicker">WELCOME TO AI SCHEDULING</p>

            <h2>
              {{ isRegister ? 'สร้างบัญชีใหม่' : 'ยินดีต้อนรับกลับ' }}
            </h2>

            <p class="form-subtitle">
              {{
                isRegister
                  ? 'กรอกข้อมูลเพื่อเริ่มต้นใช้งานระบบ'
                  : 'เข้าสู่ระบบเพื่อจัดการตารางเรียนของคุณ'
              }}
            </p>
          </div>

          <div class="mode-switch">
            <button
              type="button"
              :class="{ active: mode === 'login' }"
              @click="setMode('login')"
            >
              เข้าสู่ระบบ
            </button>

            <button
              v-if="selfRegister"
              type="button"
              :class="{ active: mode === 'register' }"
              @click="setMode('register')"
            >
              สมัครสมาชิก
            </button>
          </div>

          <form class="auth-form" @submit.prevent="submit">
            <div v-if="isRegister" class="field-group">
              <label for="auth-name">ชื่อ-นามสกุล</label>
              <div class="input-wrap">
                <Users :size="18" />
                <input
                  id="auth-name"
                  v-model="name"
                  type="text"
                  placeholder="กรอกชื่อ-นามสกุล"
                  autocomplete="name"
                  required
                />
              </div>
            </div>

            <div class="field-group">
              <label for="auth-email">อีเมล</label>
              <div class="input-wrap">
                <span class="input-at">@</span>
                <input
                  id="auth-email"
                  v-model="email"
                  type="email"
                  placeholder="name@example.com"
                  autocomplete="email"
                  required
                />
              </div>
            </div>

            <div class="field-group">
              <div class="label-row">
                <label for="auth-password">รหัสผ่าน</label>
                <span v-if="isRegister" class="field-note">อย่างน้อย 8 ตัวอักษร</span>
              </div>

              <div class="input-wrap">
                <input
                  id="auth-password"
                  v-model="password"
                  :type="showPassword ? 'text' : 'password'"
                  placeholder="กรอกรหัสผ่าน"
                  :autocomplete="isRegister ? 'new-password' : 'current-password'"
                  required
                />

                <button
                  type="button"
                  class="password-toggle"
                  :aria-label="showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'"
                  @click="showPassword = !showPassword"
                >
                  <EyeOff v-if="showPassword" :size="18" />
                  <Eye v-else :size="18" />
                </button>
              </div>
            </div>

            <div v-if="isRegister" class="field-group">
              <label for="auth-confirm">ยืนยันรหัสผ่าน</label>
              <div class="input-wrap">
                <input
                  id="auth-confirm"
                  v-model="confirm"
                  :type="showConfirm ? 'text' : 'password'"
                  placeholder="กรอกรหัสผ่านอีกครั้ง"
                  autocomplete="new-password"
                  required
                />

                <button
                  type="button"
                  class="password-toggle"
                  :aria-label="showConfirm ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'"
                  @click="showConfirm = !showConfirm"
                >
                  <EyeOff v-if="showConfirm" :size="18" />
                  <Eye v-else :size="18" />
                </button>
              </div>
            </div>

            <p v-if="hint" class="field-hint">{{ hint }}</p>

            <div v-if="error" class="error-message" role="alert">
              <CircleAlert :size="18" />
              <span>{{ error }}</span>
            </div>

            <button
              type="submit"
              class="submit-button"
              :disabled="!canSubmit"
            >
              <span>
                {{
                  loading
                    ? 'กำลังดำเนินการ...'
                    : isRegister
                      ? 'สร้างบัญชี'
                      : 'เข้าสู่ระบบ'
                }}
              </span>
              <ArrowRight v-if="!loading" :size="19" />
              <span v-else class="loading-spinner"></span>
            </button>
          </form>

          <div class="form-bottom">
            <div class="secure-note">
              <ShieldCheck :size="15" />
              <span>ระบบจัดการข้อมูลอย่างปลอดภัย</span>
            </div>

            <p>AI Scheduling System</p>
          </div>
        </div>
      </section>
    </section>
  </main>
</template>

<style scoped>
.auth-page {
  width: 100%;
  min-height: 100vh;
  padding: 0;
  display: grid;
  place-items: stretch;
  background: #eef3f0;
  font-family: 'Noto Sans Thai', 'Sarabun', sans-serif;
  color: #172c25;
}

.auth-shell {
  width: 100%;
  min-height: 100vh;
  display: grid;
  grid-template-columns: 1fr 0.92fr;
  overflow: hidden;
  background: white;
  border: 0;
  border-radius: 0;
  box-shadow: none;
}

/* Visual */
.auth-visual {
  position: relative;
  overflow: hidden;
  color: white;
  background:
    radial-gradient(ellipse at 15% 10%, rgba(79, 190, 135, .24), transparent 38%),
    linear-gradient(145deg, #123e30 0%, #0c3026 55%, #09251f 100%);
}

.visual-pattern {
  position: absolute;
  inset: 0;
  opacity: .13;
  background-image:
    linear-gradient(rgba(255,255,255,.13) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255,255,255,.13) 1px, transparent 1px);
  background-size: 34px 34px;
  mask-image: linear-gradient(to bottom, black, transparent 85%);
}

.visual-content {
  position: relative;
  z-index: 1;
  min-height: 100vh;
  height: 100%;
  display: flex;
  flex-direction: column;
  padding: clamp(28px, 4vw, 64px);
}

.brand,
.mobile-brand {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 13px;
  font-weight: 800;
  letter-spacing: 1.6px;
}

.brand-icon {
  width: 43px;
  height: 43px;
  display: grid;
  place-items: center;
  color: #d5f9e5;
  background: rgba(255,255,255,.13);
  border: 1px solid rgba(255,255,255,.16);
  border-radius: 13px;
}

.visual-main {
  width: 100%;
  max-width: 510px;
  margin: auto;
  padding: 45px 0;
}

.eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 12px;
  color: #c7f4dc;
  background: rgba(91, 190, 136, .13);
  border: 1px solid rgba(160, 230, 190, .18);
  border-radius: 30px;
  font-size: 10px;
  font-weight: 800;
  letter-spacing: 1.1px;
}

.visual-main h1 {
  margin: 23px 0 12px;
  font-size: clamp(30px, 3.5vw, 43px);
  line-height: 1.45;
  font-weight: 800;
  letter-spacing: -.8px;
}

.visual-main h1 span {
  color: #8de0b3;
}

.visual-description {
  max-width: 420px;
  color: #c3d9ce;
  font-size: 14px;
  line-height: 1.9;
}

.typing-line {
  min-height: 32px;
  margin-top: 17px;
  color: #9de8bc;
  font-size: 14px;
  font-weight: 700;
}

.typing-cursor {
  margin-left: 3px;
  animation: blink .8s infinite;
}

@keyframes blink {
  50% { opacity: 0; }
}

/* Schedule mockup */
.schedule-card {
  margin-top: 25px;
  padding: 19px;
  color: #e9f5ed;
  background: rgba(255,255,255,.075);
  border: 1px solid rgba(255,255,255,.13);
  border-radius: 17px;
  backdrop-filter: blur(10px);
}

.schedule-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 18px;
}

.schedule-caption {
  color: #9ed8b7;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 1.2px;
}

.schedule-head h3 {
  margin-top: 3px;
  font-size: 15px;
  font-weight: 700;
}

.schedule-icon {
  display: grid;
  place-items: center;
  width: 37px;
  height: 37px;
  color: #b5edcb;
  background: rgba(255,255,255,.1);
  border-radius: 11px;
}

.schedule-grid {
  display: grid;
  grid-template-columns: 48px repeat(5, minmax(0, 1fr));
  gap: 5px;
}

.day-label,
.time-label {
  display: grid;
  place-items: center;
  min-height: 27px;
  color: #c2d9cc;
  font-size: 10px;
  font-weight: 700;
}

.time-label {
  color: #9db9aa;
  font-size: 9px;
}

.schedule-cell {
  min-height: 34px;
  display: grid;
  place-items: center;
  overflow: hidden;
  border-radius: 5px;
  font-size: 8px;
  font-weight: 700;
}

.lesson-0 { background: rgba(101, 207, 153, .28); color: #c8f5dc; }
.lesson-1 { background: rgba(108, 169, 225, .25); color: #c8e5ff; }
.lesson-2 { background: rgba(231, 195, 112, .22); color: #ffe9b8; }
.lesson-3 { background: rgba(196, 157, 225, .24); color: #eedaff; }
.lesson-4 { background: rgba(255,255,255,.08); color: #d7e7dd; }

.schedule-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  margin-top: 16px;
  color: #b7d5c3;
  font-size: 10px;
}

.schedule-footer span:first-child {
  display: flex;
  align-items: center;
  gap: 6px;
}

.schedule-footer span:last-child {
  font-size: 8px;
  letter-spacing: 1px;
}

.visual-bottom {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  color: #b6d1c1;
  font-size: 11px;
}

.visual-feature {
  display: flex;
  align-items: center;
  gap: 8px;
}

.visual-version {
  font-size: 8px;
  letter-spacing: 1px;
}

/* Form */
.auth-form-side {
  display: grid;
  place-items: center;
  padding: 40px;
  min-height: 100vh;
  background: #fff;
}

.form-container {
  width: 100%;
  max-width: 390px;
}

.form-top {
  margin-bottom: 27px;
  text-align: center;
}

.form-symbol {
  width: 52px;
  height: 52px;
  display: grid;
  place-items: center;
  margin: 0 auto 17px;
  color: #08784b;
  background: #eaf7ef;
  border-radius: 16px;
}

.form-kicker {
  color: #18845a;
  font-size: 9px;
  font-weight: 800;
  letter-spacing: 1.6px;
}

.form-top h2 {
  margin-top: 9px;
  color: #19392b;
  font-size: 27px;
  font-weight: 800;
}

.form-subtitle {
  margin-top: 7px;
  color: #87958d;
  font-size: 13px;
}

.mode-switch {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 5px;
  padding: 5px;
  margin-bottom: 25px;
  background: #f1f5f2;
  border-radius: 12px;
}

.mode-switch button {
  min-height: 41px;
  color: #7c8b82;
  border-radius: 9px;
  font-size: 13px;
  font-weight: 700;
  transition: .2s;
}

.mode-switch button.active {
  color: #08794c;
  background: white;
  box-shadow: 0 2px 7px rgba(20, 60, 38, .08);
}

.auth-form {
  display: grid;
  gap: 18px;
}

.field-group {
  display: grid;
  gap: 8px;
}

.field-group label {
  color: #344b3e;
  font-size: 12px;
  font-weight: 700;
}

.label-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.field-note {
  color: #91a097;
  font-size: 10px;
}

.input-wrap {
  position: relative;
  display: flex;
  align-items: center;
  min-height: 49px;
  padding: 0 14px;
  color: #9aa89f;
  background: #fbfcfb;
  border: 1px solid #dfe8e1;
  border-radius: 11px;
  transition: .2s;
}

.input-wrap:focus-within {
  border-color: #26976a;
  box-shadow: 0 0 0 3px rgba(38, 151, 106, .10);
  background: white;
}

.input-wrap input {
  width: 100%;
  min-width: 0;
  height: 47px;
  padding: 0 8px;
  color: #203b2d;
  outline: none;
  background: transparent;
  border: 0;
  font-size: 13px;
}

.input-wrap input::placeholder {
  color: #b2bdb6;
}

.input-at {
  font-size: 17px;
  font-weight: 700;
}

.password-toggle {
  display: grid;
  place-items: center;
  flex-shrink: 0;
  width: 30px;
  height: 34px;
  color: #84958a;
}

.field-hint {
  margin-top: -8px;
  color: #b7791f;
  font-size: 11px;
}

.error-message {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  padding: 12px;
  color: #b42318;
  background: #fff1f0;
  border: 1px solid #ffd6d2;
  border-radius: 10px;
  font-size: 12px;
  line-height: 1.6;
}

.error-message svg {
  flex-shrink: 0;
  margin-top: 1px;
}

.submit-button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 50px;
  margin-top: 4px;
  color: white;
  background: #08794c;
  border-radius: 11px;
  font-size: 13px;
  font-weight: 800;
  box-shadow: 0 5px 13px rgba(8, 121, 76, .16);
  transition: .2s;
}

.submit-button:hover:not(:disabled) {
  background: #06643e;
  transform: translateY(-1px);
}

.submit-button:disabled {
  cursor: not-allowed;
  opacity: .55;
}

.loading-spinner {
  width: 17px;
  height: 17px;
  border: 2px solid rgba(255,255,255,.35);
  border-top-color: white;
  border-radius: 50%;
  animation: spin .7s linear infinite;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.form-bottom {
  margin-top: 31px;
  text-align: center;
}

.secure-note {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 7px;
  color: #829188;
  font-size: 11px;
}

.secure-note svg {
  color: #239567;
}

.form-bottom p {
  margin-top: 14px;
  color: #b1bbb5;
  font-size: 10px;
  letter-spacing: .5px;
}

.mobile-brand {
  display: none;
}

@media (max-width: 850px) {
  .auth-page {
    padding: 0;
  }

  .auth-shell {
    min-height: 100vh;
    grid-template-columns: 1fr;
  }

  .auth-visual {
    display: none;
  }

  .auth-form-side {
    min-height: 100vh;
    padding: 28px 24px;
  }

  .mobile-brand {
    display: flex;
    justify-content: center;
    margin-bottom: 35px;
    color: #164532;
  }

  .mobile-brand .brand-icon {
    color: #08794c;
    background: #eaf7ef;
    border-color: #dcefe3;
  }
}

@media (max-width: 420px) {
  .auth-form-side {
    padding: 22px 20px;
  }

  .form-top h2 {
    font-size: 24px;
  }
}
</style>

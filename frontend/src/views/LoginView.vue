<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { Eye, EyeOff, CircleAlert } from 'lucide-vue-next'
import { api } from '../lib/api.js'
import { useSessionStore } from '../stores/session.js'
import { safeNext } from '../router/index.js'

const MIN_PASSWORD = 8
const router = useRouter()
const route = useRoute()
const session = useSessionStore()

const mode = ref('login')
const selfRegister = ref(false)
const name = ref('')
const email = ref('')
const password = ref('')
const confirm = ref('')
const showPassword = ref(false)
const loading = ref(false)
const error = ref('')
const isRegister = computed(() => mode.value === 'register')

// แสดงแท็บสมัครเฉพาะเมื่อเซิร์ฟเวอร์เปิดให้สมัครเอง
onMounted(async () => {
  try { selfRegister.value = !!(await api.get('/auth/config')).selfRegister } catch { /* ถามไม่ได้ = ซ่อนปุ่มสมัคร */ }
})

const hint = computed(() => {
  if (!isRegister.value) return ''
  if (password.value && password.value.length < MIN_PASSWORD) return `รหัสผ่านต้องยาวอย่างน้อย ${MIN_PASSWORD} ตัวอักษร`
  if (confirm.value && confirm.value !== password.value) return 'รหัสผ่านสองช่องยังไม่ตรงกัน'
  return ''
})
const canSubmit = computed(() => {
  if (loading.value || !email.value.trim() || !password.value) return false
  if (!isRegister.value) return true
  return !!name.value.trim() && password.value.length >= MIN_PASSWORD && confirm.value === password.value
})

function setMode(m) {
  mode.value = m
  password.value = ''; confirm.value = ''; error.value = ''; showPassword.value = false
}

async function submit() {
  if (!canSubmit.value) return
  error.value = ''
  loading.value = true
  try {
    if (isRegister.value) await session.register(name.value.trim(), email.value.trim(), password.value)
    else await session.login(email.value.trim(), password.value)
    router.replace(safeNext(route.query.next))
  } catch (e) {
    error.value = e.message || 'ทำรายการไม่สำเร็จ ลองใหม่อีกครั้ง'
  } finally {
    loading.value = false
  }
}

// ภาพตารางประกอบ (ตกแต่งเท่านั้น): [วัน, คาบเริ่ม, จำนวนคาบ, สี]
const days = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัส', 'ศุกร์']
const blocks = [
  [1, 1, 3, 150], [1, 6, 2, 42], [2, 2, 2, 205], [2, 6, 3, 150], [3, 1, 2, 42], [3, 3, 2, 330],
  [3, 8, 1, 205], [4, 1, 4, 262], [4, 7, 2, 330], [5, 2, 3, 42], [5, 6, 2, 205],
]
const place = ([d, p, span, hue], i) => ({
  gridRow: d + 1, gridColumn: `${p + 1} / span ${span}`, animationDelay: `${150 + i * 70}ms`,
  background: `hsl(${hue} 76% 86%)`, borderColor: `hsl(${hue} 55% 62%)`,
})
</script>

<template>
  <main class="grid min-h-dvh bg-white lg:grid-cols-[1.15fr_1fr]">
    <section class="board relative hidden flex-col justify-center gap-10 overflow-hidden bg-primary-900 px-10 py-12 text-white lg:flex xl:px-16">
      <div>
        <h2 class="max-w-xl text-4xl font-bold xl:text-5xl" style="line-height: 1.4">วางทุกคาบให้ลงตัว<br />โดยไม่มีใครชนกัน</h2>
        <p class="mt-4 max-w-md text-primary-100">อัปโหลดข้อมูล 7 ไฟล์ ตรวจให้เรียบร้อย แล้วจัดตารางตามเงื่อนไขที่เลือก</p>
      </div>
      <div class="week max-w-2xl rounded-2xl bg-white p-4 text-slate-600 shadow-2xl shadow-black/30" aria-hidden="true">
        <span v-for="p in 8" :key="'p' + p" class="text-center text-xs tabular-nums" :style="{ gridRow: 1, gridColumn: p + 1 }">{{ p }}</span>
        <template v-for="(d, i) in days" :key="d">
          <span class="self-center text-xs font-semibold" :style="{ gridRow: i + 2, gridColumn: 1 }">{{ d }}</span>
          <span v-for="p in 8" :key="p" class="rounded-md bg-slate-100" :style="{ gridRow: i + 2, gridColumn: p + 1 }" />
        </template>
        <span class="grid place-items-center rounded-md bg-primary-50 text-xs text-primary-700" style="grid-row: 2 / span 5; grid-column: 6">พัก</span>
        <span v-for="(b, i) in blocks" :key="i" class="lesson z-[1] rounded-md border-2" :style="place(b, i)" />
      </div>
    </section>

    <section class="flex items-center justify-center px-5 py-10 sm:px-8">
      <div class="w-full max-w-sm">
        <p class="flex items-center gap-2.5 text-lg font-bold text-primary-900">
          <span class="mark-grid rounded-lg bg-primary-700 p-2 text-white" aria-hidden="true">
            <i class="on" /><i /><i class="on" /><i /><i class="on" /><i /><i class="on" /><i /><i />
          </span>
          จัดตารางสอน
        </p>

        <h1 class="mt-8 text-3xl font-bold text-primary-900">{{ isRegister ? 'สร้างบัญชี' : 'เข้าสู่ระบบ' }}</h1>

        <div v-if="selfRegister" role="group" aria-label="เลือกรูปแบบ" class="mt-5 grid grid-cols-2 gap-1 rounded-xl bg-primary-50 p-1">
          <button v-for="m in [['login', 'เข้าสู่ระบบ'], ['register', 'สร้างบัญชี']]" :key="m[0]" type="button"
            class="min-h-10 rounded-lg text-sm font-semibold transition-colors duration-150" :aria-pressed="mode === m[0]"
            :class="mode === m[0] ? 'bg-primary-700 text-white' : 'text-primary-900 hover:bg-primary-100'" @click="setMode(m[0])">{{ m[1] }}</button>
        </div>

        <form class="mt-6 space-y-4" @submit.prevent="submit">
          <label v-if="isRegister" class="block">
            <span class="text-sm font-medium">ชื่อ</span>
            <input v-model="name" required maxlength="80" autocomplete="name" class="field" />
          </label>
          <label class="block">
            <span class="text-sm font-medium">อีเมล</span>
            <input v-model="email" type="email" required autocomplete="username" inputmode="email" class="field" />
          </label>
          <div>
            <label for="pw" class="text-sm font-medium">รหัสผ่าน</label>
            <div class="relative">
              <input id="pw" v-model="password" :type="showPassword ? 'text' : 'password'" required
                :autocomplete="isRegister ? 'new-password' : 'current-password'" class="field !pr-12" />
              <button type="button" class="absolute inset-y-0 right-0 grid w-11 place-items-center text-slate-500 hover:text-slate-800"
                :aria-label="showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'" :aria-pressed="showPassword" @click="showPassword = !showPassword">
                <EyeOff v-if="showPassword" :size="18" aria-hidden="true" />
                <Eye v-else :size="18" aria-hidden="true" />
              </button>
            </div>
          </div>
          <label v-if="isRegister" class="block">
            <span class="text-sm font-medium">ยืนยันรหัสผ่าน</span>
            <input v-model="confirm" :type="showPassword ? 'text' : 'password'" required autocomplete="new-password" class="field" />
          </label>

          <p v-if="hint" class="text-sm text-warn" aria-live="polite">{{ hint }}</p>
          <p v-if="error" role="alert" class="alert tone-err">
            <CircleAlert :size="16" class="mt-0.5 shrink-0" aria-hidden="true" />{{ error }}
          </p>

          <button class="product-button !min-h-12 w-full" :disabled="!canSubmit">
            {{ loading ? 'กำลังดำเนินการ…' : isRegister ? 'สร้างบัญชี' : 'เข้าสู่ระบบ' }}
          </button>
        </form>
      </div>
    </section>
  </main>
</template>

<style scoped>
.board {
  background-image: linear-gradient(rgb(255 255 255 / 0.06) 1px, transparent 1px), linear-gradient(90deg, rgb(255 255 255 / 0.06) 1px, transparent 1px);
  background-size: 48px 48px;
}
.week { display: grid; grid-template-columns: 3.5rem repeat(8, minmax(0, 1fr)); grid-template-rows: 1.5rem repeat(5, 2.75rem); gap: 0.375rem; }
.lesson { animation: place 0.45s cubic-bezier(0.2, 0.8, 0.3, 1) backwards; }
@keyframes place { from { opacity: 0; transform: translateY(-10px) scale(0.94); } }
</style>

<script setup>
import { ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { Eye, EyeOff, CircleAlert } from 'lucide-vue-next'
import { useSessionStore } from '../stores/session.js'
import { safeNext } from '../router/index.js'

const router = useRouter()
const route = useRoute()
const session = useSessionStore()

const email = ref('')
const password = ref('')
const showPassword = ref(false)
const loading = ref(false)
const error = ref('')

// ตารางจำลองด้านซ้าย: แถว = จ–ศ, คอลัมน์ = 6 คาบ · ค่าคือ hue ของวิชา (0 = ว่าง)
const days = ['จ', 'อ', 'พ', 'พฤ', 'ศ']
const demo = [
  [152, 152, 0, 200, 0, 38],
  [0, 200, 200, 0, 152, 0],
  [38, 0, 152, 152, 0, 200],
  [0, 152, 0, 0, 38, 38],
  [200, 0, 38, 152, 152, 0],
]
const cell = (h) => (h ? { background: `hsl(${h} 70% 90%)`, borderColor: `hsl(${h} 50% 62%)` } : null)

async function submit() {
  if (loading.value) return
  error.value = ''
  loading.value = true
  try {
    await session.login(email.value.trim(), password.value)
    router.replace(safeNext(route.query.next))
  } catch (e) {
    error.value = e.message || 'เข้าสู่ระบบไม่สำเร็จ ลองใหม่อีกครั้ง'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <main class="grid min-h-dvh bg-white lg:grid-cols-[1.05fr_1fr]">
    <section class="relative hidden flex-col justify-between overflow-hidden bg-primary-900 p-12 text-white lg:flex">
      <p class="flex items-center gap-2.5 font-bold">
        <span class="mark-grid rounded-md bg-white p-1.5 text-primary-900" aria-hidden="true">
          <i class="on" /><i /><i class="on" /><i /><i class="on" /><i /><i class="on" /><i /><i />
        </span>
        จัดตารางสอน
      </p>

      <div>
        <h2 class="max-w-md text-4xl font-bold leading-snug">ข้อมูล 7 ไฟล์ กลายเป็นตารางสอนที่ตรวจแล้ว</h2>
        <p class="mt-4 max-w-md text-primary-100">ตรวจข้อมูล จัดตารางตามเงื่อนไขที่เลือก แล้วส่งออกเป็น Excel หรือ PDF</p>

        <div class="mt-10 max-w-md rounded-xl bg-white/95 p-3 shadow-xl shadow-black/20" aria-hidden="true">
          <div class="grid grid-cols-[1.75rem_repeat(6,1fr)] gap-1 text-center text-[11px] text-slate-500">
            <span />
            <span v-for="n in 6" :key="n" class="tabular-nums">{{ n }}</span>
            <template v-for="(row, r) in demo" :key="r">
              <span class="grid place-items-center font-semibold text-slate-600">{{ days[r] }}</span>
              <span v-for="(h, c) in row" :key="c" class="h-8 rounded border border-slate-200 bg-slate-50" :class="h ? 'border-2' : ''" :style="cell(h)" />
            </template>
          </div>
        </div>
      </div>

      <p class="text-sm text-primary-100">ใช้เงื่อนไขและข้อมูลจากไฟล์ที่คุณอัปโหลดเท่านั้น</p>
    </section>

    <section class="flex items-center justify-center px-5 py-10 sm:px-6">
      <form class="w-full max-w-sm space-y-5" @submit.prevent="submit">
        <p class="flex items-center gap-2.5 font-bold text-primary-700 lg:hidden">
          <span class="mark-grid rounded-md bg-primary-700 p-1.5 text-white" aria-hidden="true">
            <i class="on" /><i /><i class="on" /><i /><i class="on" /><i /><i class="on" /><i /><i />
          </span>
          จัดตารางสอน
        </p>

        <div>
          <h1 class="text-2xl font-bold tracking-tight text-slate-900">เข้าสู่ระบบ</h1>
          <p class="mt-1.5 text-slate-600">เข้าใช้พื้นที่ทำงานจัดตารางสอนอัตโนมัติ</p>
        </div>

        <label class="block">
          <span class="text-sm font-medium text-slate-800">อีเมล</span>
          <input v-model="email" type="email" required autocomplete="username" inputmode="email" class="field" />
        </label>

        <div>
          <label for="pw" class="text-sm font-medium text-slate-800">รหัสผ่าน</label>
          <div class="relative">
            <input id="pw" v-model="password" :type="showPassword ? 'text' : 'password'" required
              autocomplete="current-password" class="field !pr-12" />
            <button type="button" class="absolute inset-y-0 right-0 grid w-11 place-items-center text-slate-500 hover:text-slate-800"
              :aria-label="showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'" :aria-pressed="showPassword" @click="showPassword = !showPassword">
              <EyeOff v-if="showPassword" :size="18" aria-hidden="true" />
              <Eye v-else :size="18" aria-hidden="true" />
            </button>
          </div>
        </div>

        <p v-if="error" role="alert" class="alert tone-err">
          <CircleAlert :size="16" class="mt-0.5 shrink-0" aria-hidden="true" />{{ error }}
        </p>

        <button class="product-button w-full" :disabled="loading || !email || !password">
          {{ loading ? 'กำลังเข้าสู่ระบบ…' : 'เข้าสู่ระบบ' }}
        </button>
      </form>
    </section>
  </main>
</template>
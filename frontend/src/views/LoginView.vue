<script setup>
import { ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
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
  <main class="grid min-h-screen lg:grid-cols-2">
    <section class="hidden flex-col justify-between bg-primary-700 p-12 text-white lg:flex">
      <p class="font-bold">จัดตารางสอน</p>
      <div>
        <h2 class="max-w-md text-4xl font-bold leading-tight">อัปโหลดข้อมูล 7 ไฟล์ ได้ตารางสอนที่ตรวจแล้ว</h2>
        <p class="mt-4 max-w-md text-primary-100">ตรวจข้อมูล จัดตารางตามเงื่อนไข แล้วส่งออกเป็น Excel หรือ PDF</p>
        <div class="mt-10 grid max-w-md grid-cols-6 gap-1.5" aria-hidden="true">
          <div v-for="n in 30" :key="n" class="h-9 rounded-md"
            :class="[3, 4, 9, 14, 15, 22, 27].includes(n) ? 'bg-white/90' : [6, 11, 18, 23].includes(n) ? 'bg-primary-500' : 'bg-white/10'" />
        </div>
      </div>
      <p class="text-sm text-primary-100">ใช้เงื่อนไขและข้อมูลจากไฟล์ที่คุณอัปโหลดเท่านั้น</p>
    </section>

    <section class="flex items-center justify-center p-6">
      <form class="w-full max-w-sm space-y-5" @submit.prevent="submit">
        <div>
          <h1 class="text-2xl font-bold text-primary-700">เข้าสู่ระบบ</h1>
          <p class="mt-1 text-slate-500">พื้นที่ทำงานจัดตารางสอนอัตโนมัติ</p>
        </div>

        <label class="block">
          <span class="text-sm font-medium">อีเมล</span>
          <input v-model="email" type="email" required autocomplete="username" class="field" />
        </label>

        <label class="block">
          <span class="flex items-center justify-between text-sm font-medium">
            รหัสผ่าน
            <button type="button" class="font-normal text-primary-700 underline" @click="showPassword = !showPassword">
              {{ showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน' }}
            </button>
          </span>
          <input v-model="password" :type="showPassword ? 'text' : 'password'" required
            autocomplete="current-password" class="field" />
        </label>

        <p v-if="error" role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-err">{{ error }}</p>

        <button class="product-button w-full" :disabled="loading || !email || !password">
          {{ loading ? 'กำลังเข้าสู่ระบบ…' : 'เข้าสู่ระบบ' }}
        </button>
      </form>
    </section>
  </main>
</template>
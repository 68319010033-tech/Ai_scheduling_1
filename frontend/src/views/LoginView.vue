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
  <main class="mx-auto flex min-h-screen max-w-md items-center p-6">
    <form class="product-card w-full space-y-4" @submit.prevent="submit">
      <div>
        <h1 class="text-2xl font-bold text-primary-700">เข้าสู่ระบบ</h1>
        <p class="mt-1 text-slate-500">พื้นที่ทำงานจัดตารางสอนอัตโนมัติ</p>
      </div>

      <label class="block">
        <span class="text-sm font-medium">อีเมล</span>
        <input v-model="email" type="email" required autocomplete="username"
          class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
      </label>

      <label class="block">
        <span class="text-sm font-medium">รหัสผ่าน</span>
        <input v-model="password" :type="showPassword ? 'text' : 'password'" required
          autocomplete="current-password"
          class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
      </label>

      <button type="button" class="text-sm text-primary-700 underline" @click="showPassword = !showPassword">
        {{ showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน' }}
      </button>

      <p v-if="error" role="alert" class="rounded-lg bg-red-50 px-3 py-2 text-sm text-err">{{ error }}</p>

      <button class="product-button w-full" :disabled="loading || !email || !password">
        {{ loading ? 'กำลังเข้าสู่ระบบ…' : 'เข้าสู่ระบบ' }}
      </button>
    </form>
  </main>
</template>
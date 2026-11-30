<script setup>
import { useRouter } from 'vue-router'
import { useSessionStore } from '../stores/session.js'

const router = useRouter()
const session = useSessionStore()

async function logout() {
  await session.logout()
  router.replace({ name: 'login' })
}
</script>

<template>
  <main class="mx-auto max-w-5xl p-6 md:p-10">
    <h1 class="text-2xl font-bold text-primary-700">พื้นที่ทำงานจัดตารางของคุณ</h1>
    <p class="mt-1 text-slate-500">สวัสดี {{ session.user?.name }}</p>
    <button class="product-button mt-4" @click="logout">ออกจากระบบ</button>
  </main>
</template>
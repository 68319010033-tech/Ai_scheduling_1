
<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AppSidebar from './components/AppSidebar.vue'

const route = useRoute()
const showShell = computed(() => route.name !== 'login')
</script>


<template>
  <AppSidebar v-if="showShell" />

  <main
    :class="showShell
      ? 'min-h-screen pt-14 lg:pt-0 lg:pl-[76px]'
      : 'min-h-screen'"
  >
    <RouterView />
  </main>
</template>


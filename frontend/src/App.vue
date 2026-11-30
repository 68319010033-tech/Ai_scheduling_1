<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import AppSidebar from './components/AppSidebar.vue'

const route = useRoute()
const showShell = computed(() => route.name !== 'login')
</script>

<template>
  <AppSidebar v-if="showShell" />
  <div :class="showShell ? 'lg:pl-64' : ''">
    <RouterView />
  </div>
</template>
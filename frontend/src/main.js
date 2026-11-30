import { createApp } from 'vue'
import { createPinia } from 'pinia'
import './style.css'
import App from './App.vue'
import router from './router/index.js'
import { setUnauthorizedHandler } from './lib/api.js'
import { useSessionStore } from './stores/session.js'

const app = createApp(App)
app.use(createPinia())
app.use(router)

const session = useSessionStore()
setUnauthorizedHandler(() => {
  session.user = null
  const cur = router.currentRoute.value
  if (session.checked && cur.name !== 'login') {
    router.push({ name: 'login', query: { next: cur.fullPath } })
  }
})

app.mount('#app')
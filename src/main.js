import { createApp } from 'vue'
import { createPinia } from 'pinia'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'
import './style.css'
import 'leaflet/dist/leaflet.css'

const simpleRouter = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/:id?', name: 'home' }
  ]
})

const app = createApp(App)

app.use(createPinia())
app.use(simpleRouter)

app.mount('#app')

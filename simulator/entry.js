import { settle } from './boot'
import { createApp } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { FrappeUI, vFocus } from 'frappe-ui'
import { __ } from '@/lib/translate'
import '@/style.css'
import Shell from './Shell.vue'
import { routes } from 'simulated/page'
import { notify } from './channel'
import { inspect } from './inspector'

const router = createRouter({ history: createMemoryHistory(), routes })
const app = createApp(Shell)

app.use(router)
app.use(FrappeUI)
app.directive('focus', vFocus)
app.config.globalProperties.__ = __
app.config.globalProperties.$socket = { connected: false, on: () => {}, off: () => {}, emit: () => {} }
app.config.errorHandler = (error) => notify('error', error.message)
router.isReady().then(() => {
  router.beforeEach(() => {
    notify('notice', 'Navigation is disabled in this preview.')
    return false
  })
  app.mount('#app')
  inspect()
  notify('ready')
  settle()
})

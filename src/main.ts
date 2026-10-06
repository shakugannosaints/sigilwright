import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import './ui/styles/base.css'
import './ui/styles/shell.css'
import './ui/styles/studio.css'
import './ui/styles/blueprint.css'
import './ui/styles/views.css'
import './ui/styles/mobile.css'
import { App } from './ui/App'
import { installDeviceWatch, useDevice } from './ui/kit/device'
import { useUI } from './ui/store'
import { installLongPress } from './ui/kit/touch'
import { initializeSaves } from './ui/runtime'
import { t } from './i18n'
// Resolve the layout before the first paint so a phone never flashes the desktop shell.
useDevice.getState().setPref(useUI.getState().settings.layout)
installDeviceWatch()
installLongPress()

const host = document.getElementById('ui')!
host.textContent=t('save.status.loading')
void initializeSaves().then(()=>createRoot(host).render(createElement(App)))

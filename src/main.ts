import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import './ui/styles/base.css'
import './ui/styles/shell.css'
import './ui/styles/studio.css'
import './ui/styles/blueprint.css'
import './ui/styles/views.css'
import { App } from './ui/App'

const host = document.getElementById('ui')!
createRoot(host).render(createElement(App))

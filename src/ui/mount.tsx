import { Component, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import '@xyflow/react/dist/base.css'
import './styles/base.css'
import './styles/cursors.css'
import './styles/shell.css'
import './styles/studio.css'
import './styles/blueprint.css'
import './styles/views.css'
import './styles/mobile.css'
import './styles/skins.css'
import { App } from './App'
import { installDeviceWatch, useDevice } from './kit/device'
import { useUI } from './store'
import { installLongPress } from './kit/touch'
import { activeSaveSlot, cancelSaveLoading, markSavesLoading, rawSaveBackup, stopLoop, stopForSiteDataClear, canCreateActiveSave, desktopPowerChanged, flushSaves, saveNow, saveStatus } from './runtime'
import type { StartupGuard } from './startupGuard'
import { desktop } from './desktop'
import { checkpointSteamCloud } from './steamCloud'
import { setLocale } from '../i18n'

export class StartupBoundary extends Component<{guard:StartupGuard;children:ReactNode},{failed:boolean}> {
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  componentDidCatch(error:Error){this.props.guard.fail(error)}
  componentDidMount(){this.props.guard.ready()}
  render(){return this.state.failed?null:this.props.children}
}
export function mountGame(guard:StartupGuard):void {
  // eslint-disable-next-line prefer-const -- attach() can synchronously stop before the React root is created.
  let root:ReturnType<typeof createRoot>|undefined
  guard.attach({stop(){
    cancelSaveLoading();stopLoop()
    // A global async failure also needs to release display workers/subscriptions.
    // Wait until React has finished its current commit before unmounting.
    const failedRoot=root
    if(failedRoot)queueMicrotask(()=>{try{failedRoot.unmount()}finally{stopLoop()}})
  },backup:()=>rawSaveBackup(activeSaveSlot()),beforeClear:stopForSiteDataClear})
  if(guard.failed)return
  const locale=useUI.getState().settings.locale
  setLocale(locale)
  desktop?.setLocale?.(locale)
  useDevice.getState().setPref(useUI.getState().settings.layout)
  installDeviceWatch();installLongPress()
  markSavesLoading()
  desktop?.onPower(desktopPowerChanged)
  desktop?.onQuitRequest(async stopping => {
    if (!canCreateActiveSave()) {
      if (!saveNow()) throw new Error('Save not ready')
      await flushSaves()
      if (saveStatus().phase !== 'saved') throw new Error('Save was not confirmed')
    }
    await checkpointSteamCloud()
    if (stopping) stopLoop()
  })
  const host=document.getElementById('ui')
  if(!host)throw new Error('Missing game interface host')
  root=createRoot(host,{onUncaughtError:error=>guard.fail(error)})
  guard.phase('render-requested')
  root.render(<StartupBoundary guard={guard}><App/></StartupBoundary>)
  // App starts initializeSaves in its effect, after the title controls are mounted.
}

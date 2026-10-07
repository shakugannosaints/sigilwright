import { exportDesignPackage, type DesignPackage } from '../../core/save/designPackage'

const host = self as unknown as { onmessage: (e: MessageEvent<DesignPackage>) => void; postMessage: (message: { code?: string; error?: string }) => void }
host.onmessage = ({ data }) => {
  try { host.postMessage({ code: exportDesignPackage(data) }) }
  catch (error) { host.postMessage({ error: String(error) }) }
}

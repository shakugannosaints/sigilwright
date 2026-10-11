// In-memory full-progress UI fixture; use an isolated browser context, never a player's profile.
import './font-size'
import { useUI } from '../../src/ui/store'
import { openWiki } from '../../src/ui/codex/wikiReference'
import { useSheets } from '../../src/ui/kit/MobileSheet'
import { useTipStore } from '../../src/ui/kit/Tip'

Object.assign(window, { __wheelAudit: { ui: useUI, openWiki, sheets: useSheets, tips: useTipStore } })

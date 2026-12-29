const messages = {
  'zh-CN': {
    title: '法阵工学', connecting: '正在连接 Steam',
    rendererExit: '游戏界面意外关闭',
    rendererDetail: '重新载入后，可以从最近一次成功保存的进度继续游戏。未保存的改动可能已丢失。',
    rendererButtons: ['重新载入', '退出游戏'],
    saveUnconfirmed: '尚未确认存档是否保存成功', closeButtons: ['返回游戏', '仍然退出'],
    reconnected: '已连接到 Steam。要切换到这个账号的存档并进入每周试炼吗？',
    reconnectDetail: '本机离线存档将单独保留。', reconnectButtons: ['切换存档', '留在离线模式'],
    disconnected: '无法识别当前 Steam 账号',
    offlineDetail: '离线模式使用单独的本机存档。每周试炼、排行榜、Steam 成就同步和云同步暂不可用。点击“每周试炼”可重新连接。',
    offlineButtons: ['进入离线模式', '重试连接'],
  },
  'en-US': {
    title: 'Sigilwright', connecting: 'Connecting to Steam',
    rendererExit: 'The game interface closed unexpectedly',
    rendererDetail: 'Reload to continue from your last successful save. Unsaved changes may have been lost.',
    rendererButtons: ['Reload', 'Exit game'],
    saveUnconfirmed: 'Could not confirm that the save was written', closeButtons: ['Return to game', 'Exit anyway'],
    reconnected: 'Connected to Steam. Switch to this account’s saves and open the Weekly Trial?',
    reconnectDetail: 'Your local offline saves will be kept separately.', reconnectButtons: ['Switch saves', 'Stay offline'],
    disconnected: 'Could not identify the current Steam account',
    offlineDetail: 'Offline mode uses separate local saves. Weekly Trials, leaderboards, Steam achievement sync and cloud sync are unavailable. Select Weekly Trial to reconnect.',
    offlineButtons: ['Play offline', 'Retry connection'],
  },
  'ja-JP': {
    title: 'Sigilwright', connecting: 'Steamに接続しています',
    rendererExit: 'ゲーム画面が予期せず終了しました',
    rendererDetail: '再読み込みすると、最後に保存した状態から再開できます。未保存の変更は失われた可能性があります。',
    rendererButtons: ['再読み込み', 'ゲームを終了'],
    saveUnconfirmed: 'セーブデータが保存されたことを確認できませんでした', closeButtons: ['ゲームに戻る', 'そのまま終了'],
    reconnected: 'Steamに接続しました。このアカウントのセーブデータに切り替えて「毎週の試練」を開きますか？',
    reconnectDetail: 'オフラインのセーブデータはこの端末に別途保存されます。', reconnectButtons: ['セーブデータを切り替える', 'オフラインを続ける'],
    disconnected: '現在のSteamアカウントを確認できませんでした',
    offlineDetail: 'オフラインモードでは、この端末に別のセーブデータを保存します。「毎週の試練」、ランキング、Steam実績の同期、クラウド同期は利用できません。再接続するには「毎週の試練」を選択してください。',
    offlineButtons: ['オフラインでプレイ', '接続を再試行'],
  },
  'ru-RU': {
    title: 'Sigilwright', connecting: 'Подключение к Steam',
    rendererExit: 'Игровой интерфейс неожиданно закрылся',
    rendererDetail: 'Перезагрузите игру, чтобы продолжить с последнего сохранения. Несохранённые изменения могли быть потеряны.',
    rendererButtons: ['Перезагрузить', 'Выйти из игры'],
    saveUnconfirmed: 'Не удалось подтвердить запись сохранения', closeButtons: ['Вернуться в игру', 'Всё равно выйти'],
    reconnected: 'Подключение к Steam установлено. Переключиться на сохранения этого аккаунта и открыть «Еженедельное испытание»?',
    reconnectDetail: 'Локальные офлайн-сохранения будут храниться отдельно.', reconnectButtons: ['Переключить сохранения', 'Остаться офлайн'],
    disconnected: 'Не удалось определить текущий аккаунт Steam',
    offlineDetail: 'В офлайн-режиме используются отдельные локальные сохранения. Еженедельные испытания, таблицы лидеров, синхронизация достижений Steam и облачных сохранений недоступны. Для повторного подключения выберите «Еженедельное испытание».',
    offlineButtons: ['Играть офлайн', 'Подключиться снова'],
  },
}

const isLocale = value => typeof value === 'string' && Object.hasOwn(messages, value)
const systemLocale = value => ({ zh: 'zh-CN', ja: 'ja-JP', ru: 'ru-RU' })[value.split('-')[0]] ?? 'en-US'

function steamLocale({ gameLanguage, uiLanguage }) {
  const language = gameLanguage || uiLanguage
  if (!language) return undefined
  switch (language) {
    case 'schinese':
    case 'tchinese': return 'zh-CN'
    case 'japanese': return 'ja-JP'
    case 'russian': return 'ru-RU'
    default: return 'en-US'
  }
}

module.exports = { messages, isLocale, systemLocale, steamLocale }

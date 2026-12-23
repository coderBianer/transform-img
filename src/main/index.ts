import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  shell,
  Tray
} from 'electron'
import path from 'path'
import type {
  AppConfig,
  CommitRenamePayload,
  IncomingImage,
  WatcherStatus
} from '@shared/types'
import { analyzeImageWithAi, testAiConnection, translateChineseToNames } from './ai'
import { commitRenameFile } from './fileOps'
import { loadConfig, saveConfig } from './store'
import { buildIncomingImage, DirectoryWatcher } from './watcher'

let config: AppConfig
let tray: Tray | null = null
let settingsWindow: BrowserWindow | null = null
let popupWindow: BrowserWindow | null = null
let watcher: DirectoryWatcher | null = null
let isQuitting = false
const pendingQueue: IncomingImage[] = []

// Minimal 16x16 indigo/white PNG icon as fallback so tray always renders cleanly
const FALLBACK_TRAY_ICON_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAWUlEQVR4nGNgGAWjgP6ASV8z/T9yGBkYmP4z/P9PiB0MDP///2f4T4odDP///yfVjv9UtwNZO6h2Az524AwEkg0gxgC6u4HucUCsAXT3A8V3AzH4Px6DAcUDAACm8B5xS6+S5QAAAABJRU5ErkJggg=='

function getTrayIcon(): Electron.NativeImage {
  const iconPath = path.join(__dirname, '../../build/icon.png')
  const img = nativeImage.createFromPath(iconPath)
  if (!img.isEmpty()) {
    return img.resize({ width: 16, height: 16 })
  }
  return nativeImage.createFromDataURL(FALLBACK_TRAY_ICON_DATA_URL)
}

function getWindowUrl(hash: string): string {
  if (process.env.ELECTRON_RENDERER_URL) {
    return `${process.env.ELECTRON_RENDERER_URL}/#${hash}`
  }
  return `file://${path.join(__dirname, '../renderer/index.html')}#${hash}`
}

function createSettingsWindow(): BrowserWindow {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.show()
    settingsWindow.focus()
    return settingsWindow
  }

  settingsWindow = new BrowserWindow({
    width: 720,
    height: 620,
    minWidth: 620,
    minHeight: 520,
    title: 'TransformImg · 设置',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  })

  settingsWindow.loadURL(getWindowUrl('/settings'))

  settingsWindow.once('ready-to-show', () => {
    settingsWindow?.show()
  })

  settingsWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      settingsWindow?.hide()
    }
  })

  return settingsWindow
}

function positionPopupBottomRight(win: BrowserWindow): void {
  const display = screen.getPrimaryDisplay()
  const { x, y, width, height } = display.workArea
  const [winW, winH] = win.getSize()
  const margin = 16
  win.setPosition(x + width - winW - margin, y + height - winH - margin)
}

function createPopupWindow(): BrowserWindow {
  if (popupWindow && !popupWindow.isDestroyed()) {
    return popupWindow
  }

  popupWindow = new BrowserWindow({
    width: 520,
    height: 360,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    show: false,
    transparent: false,
    backgroundColor: '#18181b',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  })

  popupWindow.loadURL(getWindowUrl('/popup'))

  popupWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault()
      popupWindow?.hide()
    }
  })

  return popupWindow
}

function pushImageToPopup(image: IncomingImage): void {
  pendingQueue.push(image)
  const win = createPopupWindow()

  const dispatch = (): void => {
    positionPopupBottomRight(win)
    win.webContents.send('popup:queue-update', [...pendingQueue])
    if (!win.isVisible()) {
      win.show()
    }
    win.focus()
  }

  if (win.webContents.isLoading()) {
    win.webContents.once('did-finish-load', dispatch)
  } else {
    dispatch()
  }
}

function removeFromQueue(imageId: string): void {
  const idx = pendingQueue.findIndex((item) => item.id === imageId)
  if (idx !== -1) {
    pendingQueue.splice(idx, 1)
  }
  if (popupWindow && !popupWindow.isDestroyed()) {
    popupWindow.webContents.send('popup:queue-update', [...pendingQueue])
    if (pendingQueue.length === 0) {
      popupWindow.hide()
    }
  }
}

function updateTrayMenu(): void {
  if (!tray) return
  const status = watcher?.getStatus() ?? { running: false, watchDir: '' }

  const menu = Menu.buildFromTemplate([
    {
      label: status.running ? '监听中：已开启' : '监听已暂停',
      enabled: false
    },
    {
      label: status.running ? '暂停监听' : '恢复监听',
      click: async () => {
        if (status.running) {
          await watcher?.stop()
        } else {
          await watcher?.start(config)
        }
        updateTrayMenu()
      }
    },
    { type: 'separator' },
    {
      label: '手动选择图片测试弹窗...',
      click: () => {
        void pickImageAndTestPopup()
      }
    },
    {
      label: '打开设置',
      click: () => {
        createSettingsWindow()
      }
    },
    { type: 'separator' },
    {
      label: '退出 TransformImg',
      click: () => {
        isQuitting = true
        app.quit()
      }
    }
  ])

  tray.setToolTip(
    status.running
      ? `TransformImg · 监听中: ${status.watchDir}`
      : 'TransformImg · 未开启监听'
  )
  tray.setContextMenu(menu)
}

async function pickImageAndTestPopup(): Promise<boolean> {
  const result = await dialog.showOpenDialog({
    title: '选择一张图片测试命名弹窗',
    properties: ['openFile'],
    filters: [{ name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'svg', 'gif'] }]
  })
  if (result.canceled || result.filePaths.length === 0) {
    return false
  }
  const incoming = buildIncomingImage(result.filePaths[0])
  if (!incoming) {
    return false
  }
  pushImageToPopup(incoming)
  return true
}

function broadcastWatcherStatus(status: WatcherStatus): void {
  updateTrayMenu()
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.webContents.send('watcher:status', status)
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle('config:get', () => config)

  ipcMain.handle('config:save', async (_event, nextConfig: AppConfig) => {
    const prevWatchDir = config.watchDir
    const prevFilterMode = config.filterMode
    config = saveConfig(nextConfig)

    if (process.platform === 'win32' || process.platform === 'darwin') {
      app.setLoginItemSettings({ openAtLogin: Boolean(config.launchAtStartup) })
    }

    if (prevWatchDir !== config.watchDir || prevFilterMode !== config.filterMode) {
      await watcher?.start(config)
    }

    if (popupWindow && !popupWindow.isDestroyed()) {
      popupWindow.webContents.send('config:updated', config)
    }
    return config
  })

  ipcMain.handle('dialog:select-directory', async (_event, title?: string) => {
    const res = await dialog.showOpenDialog({
      title: title || '选择目录',
      properties: ['openDirectory', 'createDirectory']
    })
    if (res.canceled || res.filePaths.length === 0) {
      return null
    }
    return res.filePaths[0]
  })

  ipcMain.handle('watcher:status', () => watcher?.getStatus() ?? { running: false, watchDir: '' })

  ipcMain.handle('watcher:toggle', async () => {
    const current = watcher?.getStatus()
    if (current?.running) {
      await watcher?.stop()
    } else {
      await watcher?.start(config)
    }
    return watcher?.getStatus()
  })

  ipcMain.handle('ai:analyze-image', async (_event, filePath: string) => {
    return analyzeImageWithAi(config, filePath)
  })

  ipcMain.handle('ai:translate-chinese', async (_event, chineseText: string) => {
    return translateChineseToNames(config, chineseText)
  })

  ipcMain.handle('ai:test-connection', async (_event, tempConfig?: AppConfig) => {
    return testAiConnection(tempConfig ?? config)
  })

  ipcMain.handle('popup:get-queue', () => [...pendingQueue])

  ipcMain.handle('popup:commit', (_event, payload: CommitRenamePayload) => {
    const result = commitRenameFile(payload)
    if (result.ok) {
      removeFromQueue(payload.imageId)
    }
    return result
  })

  ipcMain.handle('popup:dismiss', (_event, imageId: string) => {
    removeFromQueue(imageId)
    return true
  })

  ipcMain.handle('popup:open-settings', () => {
    createSettingsWindow()
    return true
  })

  ipcMain.handle('app:test-popup', async () => {
    return pickImageAndTestPopup()
  })

  ipcMain.handle('shell:open-path', async (_event, targetPath: string) => {
    if (targetPath) {
      await shell.openPath(targetPath)
    }
  })
}

const gotSingleInstanceLock = app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    createSettingsWindow()
  })

  app.whenReady().then(async () => {
    config = loadConfig()
    registerIpcHandlers()

    tray = new Tray(getTrayIcon())
    tray.on('double-click', () => {
      createSettingsWindow()
    })

    watcher = new DirectoryWatcher(
      (image) => {
        pushImageToPopup(image)
      },
      (status) => {
        broadcastWatcherStatus(status)
      }
    )

    await watcher.start(config)
    updateTrayMenu()

    // Open settings on first launch (or when API key isn't configured yet)
    if (!config.api.apiKey.trim()) {
      createSettingsWindow()
    }
  })

  app.on('window-all-closed', () => {
    // Keep app alive in system tray
  })

  app.on('before-quit', async () => {
    isQuitting = true
    await watcher?.stop()
  })
}

import { contextBridge, ipcRenderer } from 'electron'
import type {
  AiSuggestResult,
  AppConfig,
  CommitRenamePayload,
  CommitRenameResult,
  IncomingImage,
  WatcherStatus
} from '@shared/types'

const api = {
  getConfig: (): Promise<AppConfig> => ipcRenderer.invoke('config:get'),
  saveConfig: (config: AppConfig): Promise<AppConfig> => ipcRenderer.invoke('config:save', config),
  selectDirectory: (title?: string): Promise<string | null> =>
    ipcRenderer.invoke('dialog:select-directory', title),

  getWatcherStatus: (): Promise<WatcherStatus> => ipcRenderer.invoke('watcher:status'),
  toggleWatcher: (): Promise<WatcherStatus> => ipcRenderer.invoke('watcher:toggle'),

  analyzeImage: (filePath: string): Promise<AiSuggestResult> =>
    ipcRenderer.invoke('ai:analyze-image', filePath),
  translateChinese: (chineseText: string): Promise<AiSuggestResult> =>
    ipcRenderer.invoke('ai:translate-chinese', chineseText),
  testAiConnection: (tempConfig?: AppConfig): Promise<{ ok: boolean; message: string }> =>
    ipcRenderer.invoke('ai:test-connection', tempConfig),

  getPopupQueue: (): Promise<IncomingImage[]> => ipcRenderer.invoke('popup:get-queue'),
  commitRename: (payload: CommitRenamePayload): Promise<CommitRenameResult> =>
    ipcRenderer.invoke('popup:commit', payload),
  dismissImage: (imageId: string): Promise<boolean> => ipcRenderer.invoke('popup:dismiss', imageId),
  openSettings: (): Promise<boolean> => ipcRenderer.invoke('popup:open-settings'),
  testPopup: (): Promise<boolean> => ipcRenderer.invoke('app:test-popup'),
  openPath: (targetPath: string): Promise<void> => ipcRenderer.invoke('shell:open-path', targetPath),

  onQueueUpdate: (callback: (queue: IncomingImage[]) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, queue: IncomingImage[]): void =>
      callback(queue)
    ipcRenderer.on('popup:queue-update', handler)
    return () => ipcRenderer.removeListener('popup:queue-update', handler)
  },

  onWatcherStatus: (callback: (status: WatcherStatus) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, status: WatcherStatus): void =>
      callback(status)
    ipcRenderer.on('watcher:status', handler)
    return () => ipcRenderer.removeListener('watcher:status', handler)
  },

  onConfigUpdated: (callback: (config: AppConfig) => void): (() => void) => {
    const handler = (_event: Electron.IpcRendererEvent, config: AppConfig): void => callback(config)
    ipcRenderer.on('config:updated', handler)
    return () => ipcRenderer.removeListener('config:updated', handler)
  }
}

export type ElectronApi = typeof api

contextBridge.exposeInMainWorld('api', api)

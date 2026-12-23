import chokidar, { type FSWatcher } from 'chokidar'
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import type { AppConfig, FilterMode, IncomingImage, WatcherStatus } from '@shared/types'
import { readImageAsDataUrl } from './fileOps'

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg', '.gif'])
const TEMP_EXTENSIONS = new Set(['.crdownload', '.tmp', '.part', '.download', '.opdownload'])

// Common default names exported from Figma / design tools
const FIGMA_DEFAULT_NAME_REGEX =
  /^(icon|icons|frame|group|vector|rectangle|ellipse|polygon|star|line|image|img|component|instance|slice|untitled|union|subtract|intersect|exclude|mask)(\s*\(\d+\)|[\s_-]*\d+|@\dx)?$/i

export function isSupportedImage(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase()
  return IMAGE_EXTENSIONS.has(ext)
}

export function matchesFilter(fileName: string, filterMode: FilterMode): boolean {
  const ext = path.extname(fileName).toLowerCase()
  if (!IMAGE_EXTENSIONS.has(ext) || TEMP_EXTENSIONS.has(ext)) {
    return false
  }
  if (filterMode === 'all_images') {
    return true
  }
  const baseName = path.basename(fileName, ext).trim()
  return FIGMA_DEFAULT_NAME_REGEX.test(baseName)
}

export function buildIncomingImage(filePath: string): IncomingImage | null {
  try {
    const stat = fs.statSync(filePath)
    if (!stat.isFile() || stat.size === 0) {
      return null
    }
    const ext = path.extname(filePath).toLowerCase()
    const fileName = path.basename(filePath)
    const previewDataUrl = readImageAsDataUrl(filePath)
    return {
      id: crypto.randomUUID(),
      filePath,
      fileName,
      ext,
      sizeBytes: stat.size,
      previewDataUrl,
      createdAt: Date.now()
    }
  } catch {
    return null
  }
}

export class DirectoryWatcher {
  private watcher: FSWatcher | null = null
  private status: WatcherStatus = { running: false, watchDir: '' }
  private recentHandled = new Map<string, number>()

  constructor(
    private readonly onImageDetected: (image: IncomingImage) => void,
    private readonly onStatusChange: (status: WatcherStatus) => void
  ) {}

  getStatus(): WatcherStatus {
    return { ...this.status }
  }

  async start(config: AppConfig): Promise<WatcherStatus> {
    await this.stop()

    const watchDir = config.watchDir?.trim()
    if (!watchDir) {
      this.setStatus({ running: false, watchDir: '', error: '尚未设置监听目录' })
      return this.getStatus()
    }

    if (!fs.existsSync(watchDir)) {
      this.setStatus({ running: false, watchDir, error: '监听目录不存在，请重新选择' })
      return this.getStatus()
    }

    this.watcher = chokidar.watch(watchDir, {
      ignoreInitial: true,
      depth: 0,
      awaitWriteFinish: {
        stabilityThreshold: 350,
        pollInterval: 100
      }
    })

    this.watcher.on('add', (filePath: string) => {
      this.handleFileAdd(filePath, config.filterMode)
    })

    this.watcher.on('error', (err: unknown) => {
      const msg = err instanceof Error ? err.message : String(err)
      this.setStatus({ running: false, watchDir, error: msg })
    })

    this.setStatus({ running: true, watchDir })
    return this.getStatus()
  }

  async stop(): Promise<void> {
    if (this.watcher) {
      await this.watcher.close()
      this.watcher = null
    }
    this.setStatus({ running: false, watchDir: this.status.watchDir })
  }

  private handleFileAdd(filePath: string, filterMode: FilterMode): void {
    const fileName = path.basename(filePath)
    if (!matchesFilter(fileName, filterMode)) {
      return
    }

    // Deduplicate rapid events for the same path within 3 seconds
    const now = Date.now()
    const last = this.recentHandled.get(filePath)
    if (last && now - last < 3000) {
      return
    }
    this.recentHandled.set(filePath, now)

    const incoming = buildIncomingImage(filePath)
    if (incoming) {
      this.onImageDetected(incoming)
    }
  }

  private setStatus(next: WatcherStatus): void {
    this.status = next
    this.onStatusChange(this.getStatus())
  }
}

import fs from 'fs'
import path from 'path'
import type { FileAction, CommitRenameResult } from '@shared/types'

const MIME_MAP: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml'
}

export function getImageMimeType(ext: string): string {
  return MIME_MAP[ext.toLowerCase()] ?? 'application/octet-stream'
}

export function readImageAsDataUrl(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase()
  const mime = getImageMimeType(ext)
  const buffer = fs.readFileSync(filePath)
  return `data:${mime};base64,${buffer.toString('base64')}`
}

export function sanitizeFileName(raw: string): string {
  return raw
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, '_')
    .replace(/\.+$/g, '')
}

function resolveUniquePath(dir: string, baseName: string, ext: string): string {
  let candidate = path.join(dir, `${baseName}${ext}`)
  if (!fs.existsSync(candidate)) {
    return candidate
  }
  let index = 1
  while (index < 1000) {
    candidate = path.join(dir, `${baseName}_${index}${ext}`)
    if (!fs.existsSync(candidate)) {
      return candidate
    }
    index += 1
  }
  return path.join(dir, `${baseName}_${Date.now()}${ext}`)
}

function moveFileCrossDevice(src: string, dest: string): void {
  try {
    fs.renameSync(src, dest)
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code
    if (code === 'EXDEV' || code === 'EPERM') {
      fs.copyFileSync(src, dest)
      fs.unlinkSync(src)
    } else {
      throw err
    }
  }
}

export function commitRenameFile(params: {
  filePath: string
  newName: string
  ext: string
  outputDirPath: string
  fileAction: FileAction
}): CommitRenameResult {
  try {
    if (!fs.existsSync(params.filePath)) {
      return { ok: false, error: '原图片文件已不存在或被移动' }
    }

    const cleanBase = sanitizeFileName(params.newName)
    if (!cleanBase) {
      return { ok: false, error: '请输入有效的文件名' }
    }

    const targetDir = params.outputDirPath?.trim() || path.dirname(params.filePath)
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true })
    }

    const normalizedExt = params.ext.startsWith('.') ? params.ext : `.${params.ext}`
    const targetPath = resolveUniquePath(targetDir, cleanBase, normalizedExt)

    if (params.fileAction === 'copy') {
      fs.copyFileSync(params.filePath, targetPath)
    } else {
      moveFileCrossDevice(params.filePath, targetPath)
    }

    return {
      ok: true,
      finalPath: targetPath,
      finalFileName: path.basename(targetPath)
    }
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return { ok: false, error: `保存失败：${message}` }
  }
}

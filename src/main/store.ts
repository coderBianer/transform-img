import { app } from 'electron'
import fs from 'fs'
import path from 'path'
import type { AppConfig } from '@shared/types'

const CONFIG_FILE = 'config.json'

function getConfigPath(): string {
  return path.join(app.getPath('userData'), CONFIG_FILE)
}

export function createDefaultConfig(): AppConfig {
  const downloadsDir = app.getPath('downloads')
  return {
    watchDir: downloadsDir,
    outputDirs: [],
    activeOutputDirId: '',
    namingStyle: 'snake_case',
    prefix: 'ic_',
    filterMode: 'figma_defaults',
    fileAction: 'move',
    autoAnalyze: true,
    launchAtStartup: false,
    api: {
      preset: 'siliconflow',
      baseUrl: 'https://api.siliconflow.cn/v1',
      apiKey: '',
      model: 'Qwen/Qwen2.5-VL-7B-Instruct'
    }
  }
}

export function loadConfig(): AppConfig {
  const defaults = createDefaultConfig()
  const configPath = getConfigPath()
  try {
    if (!fs.existsSync(configPath)) {
      saveConfig(defaults)
      return defaults
    }
    const raw = fs.readFileSync(configPath, 'utf-8')
    const parsed = JSON.parse(raw) as Partial<AppConfig>
    return {
      ...defaults,
      ...parsed,
      api: {
        ...defaults.api,
        ...(parsed.api ?? {})
      },
      outputDirs: Array.isArray(parsed.outputDirs) ? parsed.outputDirs : defaults.outputDirs
    }
  } catch {
    return defaults
  }
}

export function saveConfig(config: AppConfig): AppConfig {
  const configPath = getConfigPath()
  const dir = path.dirname(configPath)
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true })
  }
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf-8')
  return config
}

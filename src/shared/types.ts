export type NamingStyle = 'kebab-case' | 'snake_case' | 'camelCase' | 'PascalCase'
export type FilterMode = 'figma_defaults' | 'all_images'
export type FileAction = 'move' | 'copy'

export interface OutputDirItem {
  id: string
  label: string
  path: string
}

export interface ApiConfig {
  preset: string
  baseUrl: string
  apiKey: string
  model: string
}

export interface AppConfig {
  watchDir: string
  outputDirs: OutputDirItem[]
  activeOutputDirId: string
  namingStyle: NamingStyle
  prefix: string
  filterMode: FilterMode
  fileAction: FileAction
  autoAnalyze: boolean
  launchAtStartup: boolean
  api: ApiConfig
}

export interface IncomingImage {
  id: string
  filePath: string
  fileName: string
  ext: string
  sizeBytes: number
  previewDataUrl: string
  createdAt: number
}

export interface AiSuggestResult {
  suggestions: string[]
  description?: string
  error?: string
}

export interface CommitRenamePayload {
  imageId: string
  filePath: string
  newName: string
  ext: string
  outputDirPath: string
  fileAction: FileAction
}

export interface CommitRenameResult {
  ok: boolean
  finalPath?: string
  finalFileName?: string
  error?: string
}

export interface WatcherStatus {
  running: boolean
  watchDir: string
  error?: string
}

export interface ApiPreset {
  id: string
  label: string
  baseUrl: string
  defaultModel: string
  hint: string
}

export const API_PRESETS: ApiPreset[] = [
  {
    id: 'siliconflow',
    label: '硅基流动 (SiliconFlow · 国内直连推荐)',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'Qwen/Qwen2.5-VL-7B-Instruct',
    hint: '国内直连无需代理，视觉模型便宜且快'
  },
  {
    id: 'dashscope',
    label: '阿里云百炼 (通义千问 VL)',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen-vl-plus',
    hint: '阿里云 DashScope OpenAI 兼容接口'
  },
  {
    id: 'gemini',
    label: 'Google Gemini (OpenAI 兼容)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    defaultModel: 'gemini-2.5-flash',
    hint: '需要可访问 Google API 的网络环境'
  },
  {
    id: 'openai',
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    defaultModel: 'gpt-4o-mini',
    hint: '官方 OpenAI 接口'
  },
  {
    id: 'custom',
    label: '自定义 OpenAI 兼容接口',
    baseUrl: '',
    defaultModel: '',
    hint: '填任意兼容 /chat/completions 的中转或网关'
  }
]

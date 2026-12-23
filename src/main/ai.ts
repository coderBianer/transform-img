import fs from 'fs'
import path from 'path'
import type { AiSuggestResult, AppConfig, NamingStyle } from '@shared/types'
import { readImageAsDataUrl } from './fileOps'

export function formatAssetName(rawName: string, style: NamingStyle, prefix: string): string {
  const cleaned = rawName
    .trim()
    .replace(/\.[a-z0-9]+$/i, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()

  const words = cleaned.split(/\s+/).filter(Boolean).map((w) => w.toLowerCase())
  if (words.length === 0) {
    return ''
  }

  let formatted = ''
  switch (style) {
    case 'kebab-case':
      formatted = words.join('-')
      break
    case 'snake_case':
      formatted = words.join('_')
      break
    case 'camelCase':
      formatted = words
        .map((w, i) => (i === 0 ? w : w.charAt(0).toUpperCase() + w.slice(1)))
        .join('')
      break
    case 'PascalCase':
      formatted = words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('')
      break
  }

  const trimmedPrefix = prefix.trim()
  if (!trimmedPrefix) {
    return formatted
  }

  const lowerFormatted = formatted.toLowerCase()
  const lowerPrefix = trimmedPrefix.toLowerCase()
  if (lowerFormatted.startsWith(lowerPrefix)) {
    return formatted
  }

  // Avoid ic_icon_search -> ic_search if prefix already looks like icon prefix
  const cleanPrefixWord = lowerPrefix.replace(/[_-]+$/, '')
  if (
    (cleanPrefixWord === 'ic' || cleanPrefixWord === 'icon') &&
    (words[0] === 'ic' || words[0] === 'icon') &&
    words.length > 1
  ) {
    const rest = words.slice(1)
    let restFormatted = ''
    if (style === 'kebab-case') restFormatted = rest.join('-')
    else if (style === 'snake_case') restFormatted = rest.join('_')
    else if (style === 'camelCase') {
      restFormatted = rest
        .map((w, i) => (i === 0 ? w : w.charAt(0).toUpperCase() + w.slice(1)))
        .join('')
    } else {
      restFormatted = rest.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join('')
    }
    return `${trimmedPrefix}${restFormatted}`
  }

  return `${trimmedPrefix}${formatted}`
}

function parseJsonFromContent(content: string): { description?: string; names?: string[] } {
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const jsonText = (fenced ? fenced[1] : content).trim()
  const start = jsonText.indexOf('{')
  const end = jsonText.lastIndexOf('}')
  if (start !== -1 && end !== -1 && end > start) {
    return JSON.parse(jsonText.slice(start, end + 1))
  }
  return JSON.parse(jsonText)
}

function getEndpointUrl(baseUrl: string): string {
  const normalized = baseUrl.trim().replace(/\/+$/, '')
  if (normalized.endsWith('/chat/completions')) {
    return normalized
  }
  return `${normalized}/chat/completions`
}

async function callChatCompletions(
  config: AppConfig,
  messages: unknown[]
): Promise<{ content?: string; error?: string }> {
  const { baseUrl, apiKey, model } = config.api
  if (!baseUrl.trim() || !apiKey.trim() || !model.trim()) {
    return { error: '请先在设置中填写 API Base URL、API Key 和模型名称' }
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 30000)

  try {
    const response = await fetch(getEndpointUrl(baseUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey.trim()}`
      },
      body: JSON.stringify({
        model: model.trim(),
        temperature: 0.2,
        max_tokens: 300,
        messages
      }),
      signal: controller.signal
    })

    if (!response.ok) {
      const errText = await response.text().catch(() => '')
      return {
        error: `接口返回 ${response.status}: ${errText.slice(0, 180) || response.statusText}`
      }
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    const content = data.choices?.[0]?.message?.content
    if (!content) {
      return { error: '模型未返回有效内容' }
    }
    return { content }
  } catch (err: unknown) {
    if ((err as Error)?.name === 'AbortError') {
      return { error: '请求超时（30s），请检查网络或 API 地址' }
    }
    const msg = err instanceof Error ? err.message : String(err)
    return { error: `请求失败：${msg}` }
  } finally {
    clearTimeout(timeout)
  }
}

export async function analyzeImageWithAi(
  config: AppConfig,
  filePath: string
): Promise<AiSuggestResult> {
  if (!fs.existsSync(filePath)) {
    return { suggestions: [], error: '图片文件不存在' }
  }

  const ext = path.extname(filePath).toLowerCase()
  const systemPrompt =
    'You are a senior frontend developer naming UI icon and image asset files exported from Figma. ' +
    'Return ONLY a strict JSON object: {"description": "<short Chinese summary within 12 chars>", "names": ["name1", "name2", "name3"]}. ' +
    'Each name must be 1 to 4 concise lowercase English words separated by spaces, no file extension, no generic word like "icon" or "image" unless necessary.'

  let userContent: unknown
  if (ext === '.svg') {
    const svgCode = fs.readFileSync(filePath, 'utf-8').slice(0, 6000)
    userContent = `Analyze this SVG asset code and suggest 3 concise English asset names:\n\n${svgCode}`
  } else {
    const dataUrl = readImageAsDataUrl(filePath)
    userContent = [
      {
        type: 'text',
        text: 'Analyze this UI icon/image and suggest 3 concise English asset names in JSON.'
      },
      {
        type: 'image_url',
        image_url: { url: dataUrl }
      }
    ]
  }

  const res = await callChatCompletions(config, [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userContent }
  ])

  if (res.error || !res.content) {
    return { suggestions: [], error: res.error ?? '识别失败' }
  }

  try {
    const parsed = parseJsonFromContent(res.content)
    const rawNames = Array.isArray(parsed.names) ? parsed.names : []
    const formatted = Array.from(
      new Set(
        rawNames
          .map((n) => formatAssetName(String(n), config.namingStyle, config.prefix))
          .filter(Boolean)
      )
    ).slice(0, 3)

    if (formatted.length === 0) {
      return { suggestions: [], error: '模型未给出可用文件名' }
    }
    return {
      suggestions: formatted,
      description: typeof parsed.description === 'string' ? parsed.description : undefined
    }
  } catch {
    return { suggestions: [], error: `解析模型返回失败：${res.content.slice(0, 100)}` }
  }
}

export async function translateChineseToNames(
  config: AppConfig,
  chineseText: string
): Promise<AiSuggestResult> {
  const input = chineseText.trim()
  if (!input) {
    return { suggestions: [], error: '请输入中文描述' }
  }

  const systemPrompt =
    'You are a senior frontend developer converting Chinese UI asset descriptions into concise English file names. ' +
    'Return ONLY a strict JSON object: {"names": ["name1", "name2", "name3"]}. ' +
    'Each name must be 1 to 4 concise lowercase English words separated by spaces, idiomatic for web/app UI assets, no file extension.'

  const res = await callChatCompletions(config, [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: `中文描述：${input}` }
  ])

  if (res.error || !res.content) {
    return { suggestions: [], error: res.error ?? '生成失败' }
  }

  try {
    const parsed = parseJsonFromContent(res.content)
    const rawNames = Array.isArray(parsed.names) ? parsed.names : []
    const formatted = Array.from(
      new Set(
        rawNames
          .map((n) => formatAssetName(String(n), config.namingStyle, config.prefix))
          .filter(Boolean)
      )
    ).slice(0, 3)

    if (formatted.length === 0) {
      return { suggestions: [], error: '模型未返回可用英文名' }
    }
    return { suggestions: formatted }
  } catch {
    return { suggestions: [], error: `解析模型返回失败：${res.content.slice(0, 100)}` }
  }
}

export async function testAiConnection(
  config: AppConfig
): Promise<{ ok: boolean; message: string }> {
  const res = await callChatCompletions(config, [
    { role: 'user', content: 'Reply with OK only.' }
  ])
  if (res.error) {
    return { ok: false, message: res.error }
  }
  return { ok: true, message: `连接成功（模型回复：${(res.content ?? '').trim().slice(0, 20)}）` }
}

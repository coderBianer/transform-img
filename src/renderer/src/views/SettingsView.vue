<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { API_PRESETS, type AppConfig, type OutputDirItem, type WatcherStatus } from '@shared/types'

const config = ref<AppConfig | null>(null)
const watcherStatus = ref<WatcherStatus>({ running: false, watchDir: '' })
const saving = ref(false)
const saveToast = ref('')
const testingApi = ref(false)
const apiTestResult = ref<{ ok: boolean; message: string } | null>(null)
const newOutputLabel = ref('')

const currentPresetHint = computed(() => {
  const found = API_PRESETS.find((p) => p.id === config.value?.api.preset)
  return found?.hint ?? ''
})

const namingPreview = computed(() => {
  if (!config.value) return ''
  const words = ['arrow', 'left']
  let body = ''
  switch (config.value.namingStyle) {
    case 'kebab-case':
      body = words.join('-')
      break
    case 'snake_case':
      body = words.join('_')
      break
    case 'camelCase':
      body = 'arrowLeft'
      break
    case 'PascalCase':
      body = 'ArrowLeft'
      break
  }
  return `${config.value.prefix}${body}.png`
})

async function persist(): Promise<void> {
  if (!config.value) return
  saving.value = true
  const plain = JSON.parse(JSON.stringify(config.value)) as AppConfig
  config.value = await window.api.saveConfig(plain)
  saving.value = false
  saveToast.value = '已保存'
  setTimeout(() => {
    saveToast.value = ''
  }, 1800)
}

async function selectWatchDir(): Promise<void> {
  if (!config.value) return
  const dir = await window.api.selectDirectory('选择要监听的下载目录')
  if (dir) {
    config.value.watchDir = dir
    await persist()
  }
}

async function addOutputDir(): Promise<void> {
  if (!config.value) return
  const dir = await window.api.selectDirectory('添加一个常用输出目录')
  if (!dir) return

  const segments = dir.replace(/\\/g, '/').split('/').filter(Boolean)
  const fallbackLabel = segments.slice(-2).join('/') || dir
  const item: OutputDirItem = {
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    label: newOutputLabel.value.trim() || fallbackLabel,
    path: dir
  }
  config.value.outputDirs.push(item)
  if (!config.value.activeOutputDirId) {
    config.value.activeOutputDirId = item.id
  }
  newOutputLabel.value = ''
  await persist()
}

async function removeOutputDir(id: string): Promise<void> {
  if (!config.value) return
  config.value.outputDirs = config.value.outputDirs.filter((d) => d.id !== id)
  if (config.value.activeOutputDirId === id) {
    config.value.activeOutputDirId = config.value.outputDirs[0]?.id ?? ''
  }
  await persist()
}

async function setActiveOutputDir(id: string): Promise<void> {
  if (!config.value) return
  config.value.activeOutputDirId = id
  await persist()
}

function handlePresetChange(): void {
  if (!config.value) return
  const preset = API_PRESETS.find((p) => p.id === config.value?.api.preset)
  if (preset && preset.id !== 'custom') {
    config.value.api.baseUrl = preset.baseUrl
    config.value.api.model = preset.defaultModel
  }
  apiTestResult.value = null
}

async function handleTestApi(): Promise<void> {
  if (!config.value) return
  testingApi.value = true
  apiTestResult.value = null
  const plain = JSON.parse(JSON.stringify(config.value)) as AppConfig
  apiTestResult.value = await window.api.testAiConnection(plain)
  testingApi.value = false
}

async function handleToggleWatcher(): Promise<void> {
  watcherStatus.value = await window.api.toggleWatcher()
}

async function handleTestPopup(): Promise<void> {
  await persist()
  await window.api.testPopup()
}

function openDirInExplorer(targetPath: string): void {
  void window.api.openPath(targetPath)
}

let offWatcher: (() => void) | null = null

onMounted(async () => {
  config.value = await window.api.getConfig()
  watcherStatus.value = await window.api.getWatcherStatus()
  offWatcher = window.api.onWatcherStatus((status) => {
    watcherStatus.value = status
  })
})

onUnmounted(() => {
  offWatcher?.()
})
</script>

<template>
  <div v-if="config" class="settings-root">
    <!-- Header -->
    <header class="header">
      <div>
        <h1>TransformImg</h1>
        <p class="subtitle">监听 Figma 下载目录，AI 识图或中文描述自动规范命名</p>
      </div>
      <div class="header-actions">
        <span class="status-pill" :class="{ on: watcherStatus.running }">
          <span class="status-dot" />
          {{ watcherStatus.running ? '监听中' : '已暂停' }}
        </span>
        <button class="btn-ghost" @click="handleToggleWatcher">
          {{ watcherStatus.running ? '暂停监听' : '启动监听' }}
        </button>
        <button class="btn-primary" @click="handleTestPopup">选图测试弹窗</button>
      </div>
    </header>

    <main class="content">
      <!-- Directory Settings -->
      <section class="card">
        <h2>目录与监听规则</h2>

        <div class="field">
          <label>监听目录（Figma / 浏览器默认下载位置）</label>
          <div class="row">
            <input v-model="config.watchDir" type="text" placeholder="选择监听目录" />
            <button class="btn-ghost" @click="selectWatchDir">选择目录</button>
            <button
              class="btn-ghost"
              :disabled="!config.watchDir"
              @click="openDirInExplorer(config.watchDir)"
            >
              打开
            </button>
          </div>
          <p v-if="watcherStatus.error" class="warn-text">{{ watcherStatus.error }}</p>
        </div>

        <div class="field">
          <label>输出目录列表（可在弹窗里快速切换目标项目目录）</label>
          <div class="row">
            <input
              v-model="newOutputLabel"
              type="text"
              placeholder="可选：目录别名（如 官网项目/icons）"
            />
            <button class="btn-primary" @click="addOutputDir">+ 添加输出目录</button>
          </div>

          <div v-if="config.outputDirs.length > 0" class="dir-list">
            <div
              v-for="item in config.outputDirs"
              :key="item.id"
              class="dir-item"
              :class="{ active: config.activeOutputDirId === item.id }"
            >
              <div class="dir-info" @click="setActiveOutputDir(item.id)">
                <div class="dir-title">
                  <span>{{ item.label }}</span>
                  <span v-if="config.activeOutputDirId === item.id" class="default-tag">默认</span>
                </div>
                <div class="dir-path">{{ item.path }}</div>
              </div>
              <div class="dir-ops">
                <button class="btn-ghost mini" @click="openDirInExplorer(item.path)">打开</button>
                <button class="btn-danger-ghost mini" @click="removeOutputDir(item.id)">删除</button>
              </div>
            </div>
          </div>
          <p v-else class="hint">未添加输出目录时，默认在监听目录原地重命名。</p>
        </div>

        <div class="grid-2">
          <div class="field">
            <label>触发过滤规则</label>
            <select v-model="config.filterMode" @change="persist">
              <option value="figma_defaults">仅拦截 Figma 常见默认名（icon / Frame / Group 等）</option>
              <option value="all_images">拦截监听目录下所有新图片</option>
            </select>
          </div>
          <div class="field">
            <label>保存方式</label>
            <select v-model="config.fileAction" @change="persist">
              <option value="move">移动到输出目录（推荐，保持下载目录整洁）</option>
              <option value="copy">复制到输出目录（保留原文件）</option>
            </select>
          </div>
        </div>
      </section>

      <!-- Naming Style -->
      <section class="card">
        <h2>命名规范</h2>
        <div class="grid-2">
          <div class="field">
            <label>命名风格</label>
            <select v-model="config.namingStyle" @change="persist">
              <option value="snake_case">snake_case（下划线）</option>
              <option value="kebab-case">kebab-case（中划线）</option>
              <option value="camelCase">camelCase（小驼峰）</option>
              <option value="PascalCase">PascalCase（大驼峰）</option>
            </select>
          </div>
          <div class="field">
            <label>统一前缀（可留空，如 ic_ 或 icon-）</label>
            <input v-model="config.prefix" type="text" placeholder="ic_" @blur="persist" />
          </div>
        </div>
        <p class="hint">
          当前效果预览：<code>{{ namingPreview }}</code>
        </p>
      </section>

      <!-- AI API Config -->
      <section class="card">
        <h2>AI 模型接口（OpenAI 兼容协议）</h2>

        <div class="field">
          <label>服务商预设</label>
          <select v-model="config.api.preset" @change="handlePresetChange">
            <option v-for="p in API_PRESETS" :key="p.id" :value="p.id">
              {{ p.label }}
            </option>
          </select>
          <p v-if="currentPresetHint" class="hint">{{ currentPresetHint }}</p>
        </div>

        <div class="grid-2">
          <div class="field">
            <label>API Base URL</label>
            <input
              v-model="config.api.baseUrl"
              type="text"
              placeholder="https://api.siliconflow.cn/v1"
            />
          </div>
          <div class="field">
            <label>模型名称（需支持视觉识图）</label>
            <input
              v-model="config.api.model"
              type="text"
              placeholder="Qwen/Qwen2.5-VL-7B-Instruct"
            />
          </div>
        </div>

        <div class="field">
          <label>API Key</label>
          <div class="row">
            <input
              v-model="config.api.apiKey"
              type="password"
              placeholder="sk-..."
              autocomplete="off"
            />
            <button class="btn-ghost" :disabled="testingApi" @click="handleTestApi">
              {{ testingApi ? '测试中...' : '测试连接' }}
            </button>
          </div>
          <p
            v-if="apiTestResult"
            :class="apiTestResult.ok ? 'ok-text' : 'warn-text'"
          >
            {{ apiTestResult.message }}
          </p>
        </div>

        <div class="checks">
          <label class="checkbox-row">
            <input v-model="config.autoAnalyze" type="checkbox" @change="persist" />
            <span>弹窗出现时自动调用 AI 识图</span>
          </label>
          <label class="checkbox-row">
            <input v-model="config.launchAtStartup" type="checkbox" @change="persist" />
            <span>Windows 开机自动启动（最小化到系统托盘）</span>
          </label>
        </div>
      </section>
    </main>

    <footer class="footer">
      <span class="hint">关闭窗口后程序会常驻右下角系统托盘，右键托盘图标可退出。</span>
      <div class="footer-right">
        <span v-if="saveToast" class="ok-text">{{ saveToast }}</span>
        <button class="btn-primary" :disabled="saving" @click="persist">
          {{ saving ? '保存中...' : '保存配置' }}
        </button>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.settings-root {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.header {
  padding: 16px 20px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

h1 {
  font-size: 16px;
  font-weight: 600;
}

.subtitle {
  font-size: 12px;
  color: var(--text-muted);
  margin-top: 2px;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border-radius: 99px;
  font-size: 12px;
  background: rgba(156, 163, 175, 0.14);
  color: var(--text-muted);
}

.status-pill.on {
  background: rgba(34, 197, 94, 0.14);
  color: #86efac;
}

.status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: currentColor;
}

.content {
  flex: 1;
  overflow-y: auto;
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

h2 {
  font-size: 14px;
  font-weight: 600;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.field > label {
  font-size: 12px;
  color: var(--text-muted);
}

.row {
  display: flex;
  gap: 8px;
}

.row input {
  flex: 1;
  min-width: 0;
}

.grid-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.dir-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 4px;
}

.dir-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--surface-2);
  border: 1px solid var(--border);
}

.dir-item.active {
  border-color: var(--primary);
  background: rgba(99, 102, 241, 0.1);
}

.dir-info {
  flex: 1;
  min-width: 0;
  cursor: pointer;
}

.dir-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
}

.default-tag {
  font-size: 11px;
  padding: 0 6px;
  border-radius: 4px;
  background: var(--primary);
  color: #fff;
}

.dir-path {
  font-size: 11px;
  color: var(--text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.dir-ops {
  display: flex;
  gap: 6px;
}

.mini {
  padding: 3px 8px;
  font-size: 12px;
}

.checks {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 4px;
}

.checkbox-row {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  color: var(--text);
}

.hint {
  font-size: 12px;
  color: var(--text-muted);
}

code {
  padding: 2px 6px;
  border-radius: 4px;
  background: var(--surface-2);
  color: #a5b4fc;
}

.ok-text {
  font-size: 12px;
  color: #86efac;
}

.warn-text {
  font-size: 12px;
  color: #fca5a5;
}

.footer {
  padding: 12px 20px;
  background: var(--surface);
  border-top: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.footer-right {
  display: flex;
  align-items: center;
  gap: 10px;
}
</style>

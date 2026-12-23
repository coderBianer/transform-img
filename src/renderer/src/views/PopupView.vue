<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue'
import type { AppConfig, IncomingImage } from '@shared/types'

const queue = ref<IncomingImage[]>([])
const config = ref<AppConfig | null>(null)
const finalName = ref('')
const chinesePrompt = ref('')
const suggestions = ref<string[]>([])
const aiDescription = ref('')
const aiLoading = ref(false)
const translating = ref(false)
const errorMsg = ref('')
const selectedOutputDir = ref('')
const nameInputRef = ref<HTMLInputElement | null>(null)

const currentImage = computed<IncomingImage | null>(() => queue.value[0] ?? null)

const outputDirOptions = computed(() => {
  const list = config.value?.outputDirs ?? []
  return list
})

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function syncDefaultOutputDir(): void {
  if (!config.value) return
  const active = config.value.outputDirs.find((d) => d.id === config.value?.activeOutputDirId)
  if (active) {
    selectedOutputDir.value = active.path
  } else if (config.value.outputDirs.length > 0) {
    selectedOutputDir.value = config.value.outputDirs[0].path
  } else {
    selectedOutputDir.value = ''
  }
}

async function runAiAnalyze(img: IncomingImage): Promise<void> {
  if (!config.value?.api.apiKey.trim()) {
    errorMsg.value = '尚未配置 API Key，可手动输入名称或点右上角设置'
    return
  }
  aiLoading.value = true
  errorMsg.value = ''
  suggestions.value = []
  aiDescription.value = ''

  const res = await window.api.analyzeImage(img.filePath)
  // Ignore stale response if image already changed
  if (currentImage.value?.id !== img.id) return

  aiLoading.value = false
  if (res.error) {
    errorMsg.value = res.error
    return
  }
  suggestions.value = res.suggestions
  aiDescription.value = res.description ?? ''
  if (res.suggestions.length > 0 && !finalName.value.trim()) {
    finalName.value = res.suggestions[0]
    await nextTick()
    nameInputRef.value?.focus()
    nameInputRef.value?.select()
  }
}

async function handleChineseTranslate(): Promise<void> {
  const text = chinesePrompt.value.trim()
  if (!text || translating.value) return

  translating.value = true
  errorMsg.value = ''
  const res = await window.api.translateChinese(text)
  translating.value = false

  if (res.error) {
    errorMsg.value = res.error
    return
  }
  suggestions.value = res.suggestions
  if (res.suggestions.length > 0) {
    finalName.value = res.suggestions[0]
    await nextTick()
    nameInputRef.value?.focus()
    nameInputRef.value?.select()
  }
}

function pickSuggestion(name: string): void {
  finalName.value = name
  nameInputRef.value?.focus()
}

async function handleBrowseOutputDir(): Promise<void> {
  const dir = await window.api.selectDirectory('选择本次输出目录')
  if (dir) {
    selectedOutputDir.value = dir
  }
}

async function handleCommit(): Promise<void> {
  const img = currentImage.value
  if (!img) return
  if (!finalName.value.trim()) {
    errorMsg.value = '请先输入或选择文件名'
    return
  }

  errorMsg.value = ''
  const res = await window.api.commitRename({
    imageId: img.id,
    filePath: img.filePath,
    newName: finalName.value.trim(),
    ext: img.ext,
    outputDirPath: selectedOutputDir.value,
    fileAction: config.value?.fileAction ?? 'move'
  })

  if (!res.ok) {
    errorMsg.value = res.error ?? '保存失败'
  }
}

async function handleDismiss(): Promise<void> {
  const img = currentImage.value
  if (!img) return
  await window.api.dismissImage(img.id)
}

function handleOpenSettings(): void {
  void window.api.openSettings()
}

function handleKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    e.preventDefault()
    void handleDismiss()
  } else if (e.altKey && ['1', '2', '3'].includes(e.key)) {
    const idx = Number(e.key) - 1
    if (suggestions.value[idx]) {
      e.preventDefault()
      pickSuggestion(suggestions.value[idx])
    }
  }
}

watch(
  currentImage,
  (img, prev) => {
    if (!img || img.id === prev?.id) return
    finalName.value = ''
    chinesePrompt.value = ''
    suggestions.value = []
    aiDescription.value = ''
    errorMsg.value = ''
    if (config.value?.autoAnalyze !== false) {
      void runAiAnalyze(img)
    }
  },
  { immediate: true }
)

let offQueue: (() => void) | null = null
let offConfig: (() => void) | null = null

onMounted(async () => {
  config.value = await window.api.getConfig()
  syncDefaultOutputDir()
  queue.value = await window.api.getPopupQueue()

  offQueue = window.api.onQueueUpdate((nextQueue) => {
    queue.value = nextQueue
  })
  offConfig = window.api.onConfigUpdated((nextCfg) => {
    config.value = nextCfg
    syncDefaultOutputDir()
  })
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  offQueue?.()
  offConfig?.()
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <div class="popup-root">
    <!-- Titlebar -->
    <div class="titlebar">
      <div class="title-left">
        <span class="dot" />
        <span class="brand">TransformImg</span>
        <span v-if="queue.length > 1" class="queue-badge">待处理 {{ queue.length }} 张</span>
      </div>
      <div class="title-actions">
        <button class="icon-btn" title="打开设置" @click="handleOpenSettings">设置</button>
        <button class="icon-btn" title="忽略当前图片 (Esc)" @click="handleDismiss">✕</button>
      </div>
    </div>

    <!-- Body -->
    <div v-if="currentImage" class="body">
      <div class="preview-col">
        <div class="preview-box checkerboard">
          <img :src="currentImage.previewDataUrl" :alt="currentImage.fileName" />
        </div>
        <div class="file-meta">
          <div class="orig-name" :title="currentImage.fileName">{{ currentImage.fileName }}</div>
          <div class="orig-size">{{ formatBytes(currentImage.sizeBytes) }}</div>
        </div>
      </div>

      <div class="form-col">
        <!-- AI Suggestions -->
        <div class="section">
          <div class="section-head">
            <span class="label">
              AI 推荐命名
              <span v-if="aiDescription" class="desc-tag">· {{ aiDescription }}</span>
            </span>
            <button
              class="mini-link"
              :disabled="aiLoading"
              @click="runAiAnalyze(currentImage)"
            >
              {{ aiLoading ? '识图中...' : '重新识图' }}
            </button>
          </div>
          <div class="chips">
            <span v-if="aiLoading" class="loading-tip">正在分析图片内容...</span>
            <button
              v-for="(item, idx) in suggestions"
              :key="item"
              class="chip"
              :class="{ active: finalName === item }"
              :title="`Alt+${idx + 1}`"
              @click="pickSuggestion(item)"
            >
              {{ item }}
            </button>
            <span v-if="!aiLoading && suggestions.length === 0" class="muted-tip">
              暂无推荐，可点“重新识图”或在下方输中文
            </span>
          </div>
        </div>

        <!-- Chinese to English -->
        <div class="section">
          <div class="input-row">
            <input
              v-model="chinesePrompt"
              type="text"
              placeholder="输入中文描述转英文（如：红色删除按钮），回车生成"
              @keydown.enter.prevent="handleChineseTranslate"
            />
            <button
              class="btn-ghost compact-btn"
              :disabled="translating || !chinesePrompt.trim()"
              @click="handleChineseTranslate"
            >
              {{ translating ? '转换中' : '转英文' }}
            </button>
          </div>
        </div>

        <!-- Final filename -->
        <div class="section">
          <div class="section-head">
            <span class="label">最终文件名</span>
          </div>
          <div class="name-input-wrap">
            <input
              ref="nameInputRef"
              v-model="finalName"
              type="text"
              placeholder="输入或选择英文文件名"
              @keydown.enter.prevent="handleCommit"
            />
            <span class="ext-pill">{{ currentImage.ext }}</span>
          </div>
        </div>

        <!-- Output directory -->
        <div class="section">
          <div class="input-row">
            <select v-model="selectedOutputDir" class="dir-select">
              <option value="">保留在原目录（仅重命名）</option>
              <option v-for="d in outputDirOptions" :key="d.id" :value="d.path">
                {{ d.label }} ({{ d.path }})
              </option>
              <option
                v-if="
                  selectedOutputDir &&
                  !outputDirOptions.some((d) => d.path === selectedOutputDir)
                "
                :value="selectedOutputDir"
              >
                {{ selectedOutputDir }}
              </option>
            </select>
            <button class="btn-ghost compact-btn" @click="handleBrowseOutputDir">浏览</button>
          </div>
        </div>

        <div v-if="errorMsg" class="error-bar">{{ errorMsg }}</div>

        <div class="footer">
          <button class="btn-ghost" @click="handleDismiss">忽略 (Esc)</button>
          <button class="btn-primary" :disabled="!finalName.trim()" @click="handleCommit">
            {{ config?.fileAction === 'copy' ? '复制并命名' : '移动并命名' }} (Enter)
          </button>
        </div>
      </div>
    </div>

    <div v-else class="empty-state">等待新图片...</div>
  </div>
</template>

<style scoped>
.popup-root {
  height: 100%;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--border);
  background: var(--bg);
}

.titlebar {
  height: 36px;
  padding: 0 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  -webkit-app-region: drag;
  user-select: none;
}

.title-left {
  display: flex;
  align-items: center;
  gap: 8px;
}

.dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--primary);
}

.brand {
  font-weight: 600;
  font-size: 12px;
}

.queue-badge {
  font-size: 11px;
  padding: 1px 6px;
  border-radius: 99px;
  background: rgba(99, 102, 241, 0.2);
  color: #a5b4fc;
}

.title-actions {
  display: flex;
  gap: 4px;
  -webkit-app-region: no-drag;
}

.icon-btn {
  padding: 2px 8px;
  font-size: 12px;
  background: transparent;
  color: var(--text-muted);
}

.icon-btn:hover {
  color: var(--text);
  background: var(--surface-2);
}

.body {
  flex: 1;
  display: flex;
  gap: 14px;
  padding: 14px;
  overflow: hidden;
}

.preview-col {
  width: 128px;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.preview-box {
  width: 128px;
  height: 128px;
  border-radius: 10px;
  border: 1px solid var(--border);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 10px;
  overflow: hidden;
}

.preview-box img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

.file-meta {
  font-size: 11px;
  color: var(--text-muted);
}

.orig-name {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--text);
}

.form-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 9px;
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 4px;
}

.label {
  font-size: 12px;
  color: var(--text-muted);
}

.desc-tag {
  color: #a5b4fc;
}

.mini-link {
  padding: 1px 6px;
  font-size: 11px;
  background: transparent;
  color: #818cf8;
}

.mini-link:hover:not(:disabled) {
  background: rgba(99, 102, 241, 0.15);
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  min-height: 28px;
  align-items: center;
}

.chip {
  padding: 3px 9px;
  font-size: 12px;
  border-radius: 6px;
  background: var(--surface-2);
  border: 1px solid var(--border);
}

.chip.active {
  border-color: var(--primary);
  background: rgba(99, 102, 241, 0.2);
  color: #c7d2fe;
}

.loading-tip,
.muted-tip {
  font-size: 12px;
  color: var(--text-muted);
}

.input-row {
  display: flex;
  gap: 6px;
}

.input-row input,
.dir-select {
  flex: 1;
  min-width: 0;
}

.compact-btn {
  padding: 6px 10px;
  white-space: nowrap;
}

.name-input-wrap {
  display: flex;
  align-items: center;
  background: var(--surface-2);
  border: 1px solid var(--border);
  border-radius: 7px;
  padding-right: 8px;
}

.name-input-wrap:focus-within {
  border-color: var(--primary);
}

.name-input-wrap input {
  flex: 1;
  border: none;
  background: transparent;
}

.ext-pill {
  font-size: 12px;
  color: var(--text-muted);
  font-family: Consolas, monospace;
}

.error-bar {
  font-size: 12px;
  color: #fca5a5;
  background: rgba(239, 68, 68, 0.12);
  border: 1px solid rgba(239, 68, 68, 0.3);
  border-radius: 6px;
  padding: 4px 8px;
}

.footer {
  margin-top: auto;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.empty-state {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  color: var(--text-muted);
}
</style>

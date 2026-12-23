# TransformImg

面向 Windows 的 Figma 导出图片自动监听与 AI 命名小工具（Electron + Vue 3 + TypeScript）。

## 核心功能
- **系统托盘后台常驻**：监听指定下载目录（支持仅拦截 Figma 默认名如 `icon.png` / `Frame 1.png`，或拦截全部新图片）。
- **防抖落盘检测**：自动忽略 `.crdownload` / `.tmp` 等临时文件，等待写入完成后再弹窗。
- **右下角置顶确认弹窗**：
  - 棋盘格透明底预览（方便看清白色图标）。
  - AI 识图自动给出 3 个规范英文候选名（支持 `.png`/`.jpg`/`.webp`/`.svg`）。
  - 支持输入中文描述（如「红色删除按钮」）回车转英文规范名。
  - 支持多项目输出目录快速切换，支持跨盘符移动（`C:\` → `D:\`）与重名自动去重。
- **OpenAI 兼容 API**：支持硅基流动（国内直连）、通义千问、Gemini、OpenAI 及任意自定义网关。

## 本地开发

```bash
npm install
npm run dev
```

## 打包为 Windows 安装包 / 绿色版

在 Windows 电脑上执行：

```bash
npm run build:win
```

产物位于 `release/` 目录：
- `TransformImg Setup x.x.x.exe`（安装包）
- `TransformImg-x.x.x-portable.exe`（绿色免安装版）

也可以推到 GitHub 后，在 Actions 页面手动触发 `Build Windows Installer` 自动构建 `.exe`。

# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Koodo Reader 的官方插件仓库，提供翻译 (translation)、词典 (dictionary)、语音合成 (voice/TTS)、光学字符识别 (OCR) 四类插件。每个插件以独立 JSON 发布，内含压缩后的 JS 脚本，由主程序运行时加载并通过 SHA-256 校验完整性。

## Commands

```bash
npm install                      # 安装依赖
npm start                        # 本地测试语音插件（修改 index.js 中的调用参数）
npm run build                    # 压缩全部源码并写入 script / scriptSHA256
npm run build -- <文件...>       # 只构建指定插件 JSON 或 code/*.js
npm run check                    # 校验全部插件的 scriptSHA256（CI）
```

无自动化测试框架、无 lint 配置。压缩、JSON 转义与哈希均由 `utils/buildPlugins.js`（terser）完成。

## Architecture

```
code/                 -- 插件可读源码 (.js)
  translation/        -- 翻译插件
  dictionary/         -- 词典插件
  voice/              -- 语音插件
  ocr/                -- OCR 插件
plugins/              -- 发布用 JSON（压缩脚本 + SHA256 哈希）
  translation/
  dictionary/
  voice/
  ocr/
utils/buildPlugins.js -- 插件构建工具（压缩 → script → scriptSHA256）
index.js              -- 语音插件本地调试入口
```

`code/` 与 `plugins/` 一一对应。修改插件时必须同时更新两处。

## Plugin Runtime Environments

- **翻译/词典/OCR 插件**：浏览器环境，挂载到 `window`（`window.translate`、`window.getDictText`、`window.getOcrText`）
- **语音插件**：Node.js 环境，挂载到 `global`（`global.getAudioPath`），可使用 `require()`，但仅限桌面端沙箱白名单内的内置模块与 NPM 包（见 README「运行环境与可用模块」）

## Plugin Function Signatures

```js
// 翻译：返回翻译文本或 URL（embed 模式）
async function translate(text, from, to, axios, config)
window.translate = translate

// 词典：返回 HTML 或 URL，t 为 i18n 函数
async function getDictText(text, from, to, axios, t, config)
window.getDictText = getDictText

// OCR：返回纯文本识别结果，失败时应抛出 Error
async function getOcrText(imageBase64, axios, config)
window.getOcrText = getOcrText

// 语音：返回生成的音频文件绝对路径
async function getAudioPath(text, speed, dirPath, config)
global.getAudioPath = getAudioPath

// 语音可选：动态获取语音列表（当 voiceList 为空数组时调用）
async function getTTSVoice(config)
global.getTTSVoice = getTTSVoice
```

## Plugin JSON Structure

关键字段：`identifier`、`type`、`displayName`、`icon`、`version`、`config`（用户配置项）、`script`（压缩转义后的代码）、`scriptSHA256`（完整性校验）。

类型专有字段：
- translation: `autoValue`、`langList`（对象映射）
- dictionary: `langList`（数组，含 `lang`/`code`/`nativeLang`）
- voice: `voiceList`（数组或空数组表示动态获取）
- ocr: `autoValue`、`langList`（对象映射）

## Plugin Patterns

- **API 模式**：调用第三方 API 返回结果
- **Embed 模式**：仅构造 URL 返回，由主程序内嵌展示，无需 API 调用
- `axios` 和 `config` 通过参数注入（翻译/词典/OCR），语音插件自行 `require('axios')`
- 翻译/词典错误处理统一返回 `"Error happened"` 字符串；OCR 插件改为抛出 `Error`，避免错误信息被当作识别结果
- 语音插件在 `dirPath/tts/` 下生成音频文件，文件名为时间戳
- AWS 插件自行实现 Signature V4 签名（Translation、Polly、Textract）

## Naming Conventions

- 源码文件：camelCase（`deeplTranslate.js`）
- JSON 文件：kebab-case + `-plugin` 后缀（`deepl-translate-plugin.json`）
- `identifier` 字段与 JSON 文件名一致（不含 `.json`）

## Adding a New Plugin

1. 在 `code/<type>/<pluginName>.js` 编写源码，参考同类型已有插件
2. 在 `plugins/<type>/<plugin-name>-plugin.json` 编写 JSON 模板
3. 运行 `npm run build`（或 `node utils/buildPlugins.js <文件>`），自动压缩、转义并写入 `script` 与 `scriptSHA256`
4. `config` 占位值应说明期望格式（如 `"[Your API Key]"`）

## License

AGPL v3

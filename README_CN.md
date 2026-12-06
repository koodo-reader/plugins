# Koodo Reader 插件

[English](./README.md)

本仓库包含 [Koodo Reader](https://github.com/koodo-reader/koodo-reader) 所使用的官方插件，涵盖翻译插件、词典插件、文字转语音（TTS）插件以及光学字符识别（OCR）插件。

## 仓库结构

```
├── code/
│   ├── translation/   # 翻译插件源代码
│   ├── dictionary/    # 词典插件源代码
│   ├── voice/         # 语音（TTS）插件源代码
│   └── ocr/           # OCR 插件源代码
├── plugins/
│   ├── translation/   # 编译后的翻译插件 JSON 文件
│   ├── dictionary/    # 编译后的词典插件 JSON 文件
│   ├── voice/         # 编译后的语音（TTS）插件 JSON 文件
│   └── ocr/           # 编译后的 OCR 插件 JSON 文件
├── utils/             # 工具脚本（如 SHA256 哈希生成）
├── index.js           # 入口文件 / 辅助运行时
└── package.json       # Node.js 项目配置文件
```

## 插件 JSON 格式

每个插件以 JSON 文件定义，结构如下：

**翻译插件：**

```json
{
  "identifier": "插件标识符",
  "type": "translation",
  "displayName": "显示名称",
  "icon": "图标名称",
  "version": "1.0.0",
  "autoValue": "auto",
  "config": {},
  "langList": { "en": "English", "...": "..." },
  "scriptSHA256": "<script 字段的 SHA256 哈希>",
  "script": "<压缩后的 JavaScript 函数>"
}
```

**词典插件：**

```json
{
  "identifier": "插件标识符",
  "type": "dictionary",
  "displayName": "显示名称",
  "icon": "图标名称",
  "version": "1.0.0",
  "config": {},
  "langList": [
    { "lang": "Chinese", "code": "zh-CN", "nativeLang": "简体中文" }
  ],
  "scriptSHA256": "<script 字段的 SHA256 哈希>",
  "script": "<压缩后的 JavaScript 函数>"
}
```

**语音插件：**

```json
{
  "identifier": "插件标识符",
  "type": "voice",
  "displayName": "显示名称",
  "icon": "speaker",
  "version": "1.0.0",
  "config": {},
  "voiceList": [
    {
      "name": "音色 ID",
      "gender": "female | male",
      "locale": "zh-CN",
      "displayName": "音色显示名称",
      "plugin": "插件标识符",
      "config": {}
    }
  ],
  "scriptSHA256": "<script 字段的 SHA256 哈希>",
  "script": "<压缩后的 JavaScript 函数>"
}
```

**OCR 插件：**

```json
{
  "identifier": "插件标识符",
  "type": "ocr",
  "displayName": "显示名称",
  "icon": "ocr",
  "version": "1.0.0",
  "autoValue": "auto",
  "config": {},
  "langList": { "auto": "Automatic" },
  "scriptSHA256": "<script 字段的 SHA256 哈希>",
  "script": "<压缩后的 JavaScript 函数>"
}
```

## 脚本 API

### 翻译脚本

`script` 字段须暴露 `translate` 函数：

```javascript
async function translate(text, from, to, axios, config) {
  // text   - 待翻译文本
  // from   - 源语言代码
  // to     - 目标语言代码
  // axios  - 用于 HTTP 请求的 axios 实例
  // config - 用户配置对象
  return "翻译后的文本"; // 嵌入类插件可返回 URL 字符串
}
window.translate = translate;
```

### 词典脚本

`script` 字段须暴露 `getDictText` 函数：

```javascript
async function getDictText(text, from, to, axios, t, config) {
  // text   - 待查询的词语或短语
  // from   - 源语言代码
  // to     - 目标语言代码
  // axios  - 用于 HTTP 请求的 axios 实例
  // t      - 国际化翻译函数（如 t("Learn more")）
  // config - 用户配置对象
  return "<p>HTML 内容</p>"; // 嵌入类插件可返回 URL 字符串
}
window.getDictText = getDictText;
```

### OCR 脚本

`script` 字段须暴露 `getOcrText` 函数：

```javascript
async function getOcrText(imageBase64, axios, config) {
  // imageBase64 - 图片数据，可以是纯 base64 或 data URL
  // axios       - 用于 HTTP 请求的 axios 实例
  // config      - 用户配置对象（Koodo Reader 会把选中的 OCR 语言
  //               通过 config.language 传入）
  return "识别出的文字"; // 纯文本，每行对应一行识别结果
}
window.getOcrText = getOcrText;
```

与翻译、词典插件不同，OCR 插件在请求失败时应抛出 `Error`，以便阅读器提示失败，而不是把错误信息插入扫描页。

### 语音脚本

`script` 字段须暴露 `getAudioPath` 函数：

```javascript
const getAudioPath = async (text, speed, dirPath, config) => {
  // text    - 待合成文本
  // speed   - 播放速度
  // dirPath - 音频缓存根目录，音频文件需写入 dirPath/tts
  // config  - 用户配置对象
  return "/path/to/audio.wav"; // dirPath/tts 内的音频文件绝对路径
};
global.getAudioPath = getAudioPath;
```

`script` 字段还可以选择性地暴露 `getTTSVoice` 函数，该函数用于动态获取语音列表，仅当插件模板中的 `voiceList` 字段为空数组（`[]`）时才会被调用：

```javascript
const getTTSVoice = async (config) => {
  // config - 用户配置对象
  return [
    {
      name: "音色 ID",
      gender: "female | male",
      locale: "zh-CN",
      displayName: "音色显示名称",
      config: {},
    },
  ];
};
global.getTTSVoice = getTTSVoice;
```

#### 运行环境与可用模块

自定义语音插件（非内置插件）由 Koodo Reader 桌面端在独立的 Node.js 子进程中执行，脚本中的 `require` 仅对以下模块开放。

可用的 Node.js 内置模块（`node:` 前缀等价）：`fs`、`path`、`crypto`、`buffer`、`stream`、`zlib`、`util`、`url`、`events`、`querystring`、`assert`、`string_decoder`、`os`。

可用的 NPM 包：`axios`、`form-data`、`qs`、`uuid`。

其他限制：

- 文件读写限制在 `dirPath/tts`（另外可读取运行环境目录与应用的 `node_modules`）。
- `getAudioPath` 必须返回 `dirPath/tts` 内的绝对路径或指向该目录的 `file://` URL；相对路径、远程 URL、目录外路径都会被拒绝。
- 初始化与单次请求超时 120 秒；子进程空闲 5 分钟后回收；最多同时运行 3 个插件进程。
- 子进程堆内存上限 256 MB，返回值上限 1 MB。

脚本既可以直接声明 `getAudioPath` / `getTTSVoice`，也可以挂到 `global` 或 `module.exports` 上。

## 工具脚本

### `utils/buildPlugins.js`

插件构建脚本：用 terser 压缩源码并写入插件 JSON 的 `script` 字段，再计算 SHA-256 写入 `scriptSHA256`，供 Koodo Reader 验证插件完整性。源文件按 `identifier` 自动匹配（如 `plugins/voice/minimax-tts-voice-plugin.json` ↔ `code/voice/minimaxTTSVoice.js`），只改写这两个字段，保留文件其余格式。支持全部四种插件类型（`translation`、`dictionary`、`voice`、`ocr`）。

```bash
node utils/buildPlugins.js                        # 构建全部插件
node utils/buildPlugins.js plugins/voice/xx.json  # 只构建指定插件
node utils/buildPlugins.js code/voice/xx.js       # 通过源码定位插件
node utils/buildPlugins.js --check                # 只校验哈希，不写入（CI）
```

## 开发指南

### 环境要求

- Node.js >= 16
- npm

### 安装依赖

```bash
npm install
```

### 添加新插件

1. 在 `code/<插件类型>/<插件名>.js` 中编写插件源代码。
2. 在 `plugins/<插件类型>/<插件名>.json` 中编写插件模板。
3. 运行 `node utils/buildPlugins.js`（或指定文件），自动完成压缩、JSON 转义，并写入 `script` 与 `scriptSHA256` 字段。

## 开源许可

本项目基于 [AGPL v3](./LICENSE) 协议开源。

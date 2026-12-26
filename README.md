# Koodo Reader Plugins

[中文文档](./README_CN.md)

This repository contains the official plugins for [Koodo Reader](https://github.com/koodo-reader/koodo-reader), including translation plugins, dictionary plugins, text-to-speech (TTS) voice plugins, and optical character recognition (OCR) plugins.

## Repository Structure

```
├── code/
│   ├── translation/   # Translation plugin source code
│   ├── dictionary/    # Dictionary plugin source code
│   ├── voice/         # Voice (TTS) plugin source code
│   └── ocr/           # OCR plugin source code
├── plugins/
│   ├── translation/   # Compiled translation plugin JSON files
│   ├── dictionary/    # Compiled dictionary plugin JSON files
│   ├── voice/         # Compiled voice (TTS) plugin JSON files
│   └── ocr/           # Compiled OCR plugin JSON files
├── utils/             # Utility scripts (e.g., SHA256 hash generation)
├── index.js           # Entry point / helper runtime
└── package.json       # Node.js project manifest
```

## Plugin JSON Format

Each plugin is defined as a JSON file with the following structure:

**Translation plugins:**

```json
{
  "identifier": "plugin-identifier",
  "type": "translation",
  "displayName": "Display Name",
  "icon": "icon-name",
  "version": "1.0.0",
  "autoValue": "auto",
  "config": {},
  "langList": { "en": "English", "...": "..." },
  "scriptSHA256": "<sha256 of the script field>",
  "script": "<minified JavaScript function>"
}
```

**Dictionary plugins:**

```json
{
  "identifier": "plugin-identifier",
  "type": "dictionary",
  "displayName": "Display Name",
  "icon": "icon-name",
  "version": "1.0.0",
  "config": {},
  "langList": [{ "lang": "English", "code": "en", "nativeLang": "English" }],
  "scriptSHA256": "<sha256 of the script field>",
  "script": "<minified JavaScript function>"
}
```

**Voice plugins:**

```json
{
  "identifier": "plugin-identifier",
  "type": "voice",
  "displayName": "Display Name",
  "icon": "speaker",
  "version": "1.0.0",
  "config": {},
  "voiceList": [
    {
      "name": "voice-id",
      "gender": "female | male",
      "locale": "zh-CN",
      "displayName": "Voice Display Name",
      "plugin": "plugin-identifier",
      "config": {}
    }
  ],
  "scriptSHA256": "<sha256 of the script field>",
  "script": "<minified JavaScript function>"
}
```

**OCR plugins:**

```json
{
  "identifier": "plugin-identifier",
  "type": "ocr",
  "displayName": "Display Name",
  "icon": "ocr",
  "version": "1.0.0",
  "autoValue": "auto",
  "config": {},
  "langList": { "auto": "Automatic" },
  "scriptSHA256": "<sha256 of the script field>",
  "script": "<minified JavaScript function>"
}
```

## Script API

### Translation Script

The `script` field must expose a `translate` function:

```javascript
async function translate(text, from, to, axios, config) {
  // text   - the text to translate
  // from   - source language code
  // to     - target language code
  // axios  - axios instance for HTTP requests
  // config - user-provided configuration object
  return "translated text"; // or a URL string for embed-type plugins
}
window.translate = translate;
```

### Dictionary Script

The `script` field must expose a `getDictText` function:

```javascript
async function getDictText(text, from, to, axios, t, config) {
  // text   - the word or phrase to look up
  // from   - source language code
  // to     - target language code
  // axios  - axios instance for HTTP requests
  // t      - i18n translation function (e.g. t("Learn more"))
  // config - user-provided configuration object
  return "<p>HTML content</p>"; // or a URL string for embed-type plugins
}
window.getDictText = getDictText;
```

### OCR Script

The `script` field must expose a `getOcrText` function:

```javascript
async function getOcrText(imageBase64, axios, config) {
  // imageBase64 - image data, either raw base64 or a data URL
  // axios       - axios instance for HTTP requests
  // config      - user-provided configuration (the selected OCR language is
  //               passed as config.language by Koodo Reader)
  return "recognized text"; // plain text, one line per recognized text line
}
window.getOcrText = getOcrText;
```

Unlike translation and dictionary plugins, OCR plugins should throw an `Error` when a request fails, so the reader can show the failure instead of inserting an error message into the scanned page.

### Voice Script

The `script` field must expose a `getAudioPath` function via `global.getAudioPath`:

```javascript
const getAudioPath = async (text, speed, dirPath, config) => {
  // text    - text to synthesize
  // speed   - playback speed
  // dirPath - root cache directory; write audio files into dirPath/tts
  // config  - user-provided configuration object
  return "/path/to/audio.wav"; // absolute path inside dirPath/tts
};
global.getAudioPath = getAudioPath;
```

Optionally, the `script` field can also expose a `getTTSVoice` function via `global.getTTSVoice`. This function is used to dynamically fetch the voice list and is only called when the `voiceList` field in the plugin template is an empty array (`[]`):

```javascript
const getTTSVoice = async (config) => {
  // config - user-provided configuration object
  return [
    {
      name: "voice-id",
      gender: "female | male",
      locale: "zh-CN",
      displayName: "Voice Display Name",
      config: {},
    },
  ];
};
global.getTTSVoice = getTTSVoice;
```

#### Runtime and allowed modules

Voice plugins run in a Node.js environment. `require` inside the script only supports the modules listed below.

Allowed Node.js built-in modules (`node:` prefix works too): `fs`, `path`, `crypto`, `buffer`, `stream`, `zlib`, `util`, `url`, `events`, `querystring`, `assert`, `string_decoder`, `os`.

Allowed npm packages: `axios`, `form-data`, `qs`, `uuid`.

Other limits:

- Audio files must be written to `dirPath/tts`, and `getAudioPath` must return an absolute path inside that directory.
- Initialization and each call time out after 120 seconds.
- Memory is capped at 256 MB and return values at 1 MB.

## Utilities

### `utils/buildPlugins.js`

Plugin build script: minifies the source with terser, writes it into the `script` field of the plugin JSON, then stores the SHA-256 of that string in `scriptSHA256` for Koodo Reader integrity checks. Sources are matched by `identifier` (e.g. `plugins/voice/minimax-tts-voice-plugin.json` ↔ `code/voice/minimaxTTSVoice.js`); only these two fields are rewritten, the rest of the file keeps its formatting. All four plugin types (`translation`, `dictionary`, `voice`, `ocr`) are built.

```bash
node utils/buildPlugins.js                        # build all plugins
node utils/buildPlugins.js plugins/voice/xx.json  # build specific plugins
node utils/buildPlugins.js code/voice/xx.js       # locate the plugin from a source file
node utils/buildPlugins.js --check                # verify hashes only (CI)
```

## Development

### Prerequisites

- Node.js >= 16
- npm

### Install dependencies

```bash
npm install
```

### Adding a New Plugin

1. Write the plugin source code in `code/<plugin-type>/<plugin-name>.js`.
2. Write the plugin template in `plugins/<plugin-type>/<plugin-name>.json`.
3. Run `node utils/buildPlugins.js` (optionally with file paths). It minifies the source, escapes it into the `script` field, and writes `scriptSHA256` automatically.

## License

This project is licensed under the [AGPL v3](./LICENSE) license.

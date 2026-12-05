/**
 * 插件构建脚本：压缩源码 → 写入 JSON 的 script 字段 → 计算并写入 scriptSHA256
 *
 * 用法:
 *   node utils/buildPlugins.js                          # 构建全部插件
 *   node utils/buildPlugins.js plugins/voice/xx.json    # 只构建指定插件（可多个）
 *   node utils/buildPlugins.js code/voice/xx.js         # 从源文件定位对应插件
 *   node utils/buildPlugins.js --check                  # 只校验 scriptSHA256，不写入（可用于 CI）
 *   node utils/buildPlugins.js <file> --check           # 只校验指定插件
 *
 * 源文件与插件 JSON 的对应关系按 identifier 归一化后自动匹配：
 *   plugins/voice/minimax-tts-voice-plugin.json ↔ code/voice/minimaxTTSVoice.js
 *
 * 写入时只替换 script / scriptSHA256 两个字段的值，其余内容与换行符保持不变。
 */
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { minify } = require("terser");

const ROOT = path.join(__dirname, "..");
const PLUGIN_TYPES = ["translation", "dictionary", "voice", "ocr"];
const MINIFY_OPTIONS = {
  compress: { passes: 2 },
  mangle: true,
  format: { comments: false },
};

// 归一化名称：忽略大小写、连字符和下划线
function normalize(name) {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function sha256(value) {
  return crypto.createHash("sha256").update(value).digest("hex");
}

function listPluginFiles() {
  const files = [];
  for (const type of PLUGIN_TYPES) {
    const dir = path.join(ROOT, "plugins", type);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (name.endsWith("-plugin.json")) files.push(path.join(dir, name));
    }
  }
  return files;
}

// 由插件 JSON 找源文件：plugins/<type>/<identifier>.json → code/<type>/*.js
function findSourceFile(pluginPath, data) {
  const type = path.basename(path.dirname(pluginPath));
  const identifier = String(data.identifier || path.basename(pluginPath, ".json"));
  const target = normalize(identifier.replace(/-plugin$/, ""));
  const codeDir = path.join(ROOT, "code", type);
  if (!fs.existsSync(codeDir)) return null;

  const matches = fs
    .readdirSync(codeDir)
    .filter((name) => name.endsWith(".js") && normalize(name.slice(0, -3)) === target)
    .map((name) => path.join(codeDir, name));

  if (matches.length > 1) {
    throw new Error(`找到多个匹配的源文件: ${matches.map((f) => path.relative(ROOT, f)).join(", ")}`);
  }
  return matches[0] || null;
}

// 由源文件找插件 JSON：code/<type>/<name>.js → plugins/<type>/*-plugin.json
function findPluginFile(sourcePath) {
  const type = path.basename(path.dirname(sourcePath));
  const target = normalize(path.basename(sourcePath, ".js"));
  const matches = listPluginFiles().filter((pluginPath) => {
    if (path.basename(path.dirname(pluginPath)) !== type) return false;
    const data = JSON.parse(fs.readFileSync(pluginPath, "utf8"));
    const identifier = String(data.identifier || path.basename(pluginPath, ".json"));
    return normalize(identifier.replace(/-plugin$/, "")) === target;
  });

  if (matches.length !== 1) {
    throw new Error(
      matches.length === 0
        ? `未找到与 ${path.relative(ROOT, sourcePath)} 对应的插件 JSON`
        : `找到多个对应的插件 JSON: ${matches.map((f) => path.relative(ROOT, f)).join(", ")}`,
    );
  }
  return matches[0];
}

// 只替换指定字段的值，保留文件其它格式
function setJsonField(raw, key, value) {
  const literal = JSON.stringify(value);
  const pattern = new RegExp(`("${key}"\\s*:\\s*)"(?:\\\\[\\s\\S]|[^"\\\\])*"`);

  if (pattern.test(raw)) {
    return raw.replace(pattern, (_, prefix) => prefix + literal);
  }

  // 字段不存在时插入到对象末尾
  const close = raw.lastIndexOf("}");
  const eol = (raw.match(/\r?\n/) || ["\n"])[0];
  const indent = (raw.match(/\r?\n([ \t]+)\S/) || [null, "  "])[1];
  const body = raw.slice(0, close).replace(/[,\s]*$/, "");
  return `${body},${eol}${indent}"${key}": ${literal}${eol}${raw.slice(close)}`;
}

async function buildOne(pluginPath, options) {
  const raw = fs.readFileSync(pluginPath, "utf8");
  let data;
  try {
    data = JSON.parse(raw);
  } catch (err) {
    throw new Error(`JSON 解析失败: ${err.message}`);
  }

  const sourcePath = findSourceFile(pluginPath, data);
  if (!sourcePath) {
    throw new Error(`未找到源文件，请在 code/${path.basename(path.dirname(pluginPath))}/ 下创建同名源码`);
  }

  const source = fs.readFileSync(sourcePath, "utf8");
  const result = await minify(source, MINIFY_OPTIONS);
  if (!result.code) throw new Error("压缩失败，未生成代码");

  const script = result.code;
  const hash = sha256(script);
  const relPlugin = path.relative(ROOT, pluginPath);
  const relSource = path.relative(ROOT, sourcePath);

  if (options.check) {
    const storedScript = typeof data.script === "string" ? data.script : "";
    const expected = sha256(storedScript);
    if (data.scriptSHA256 !== expected) {
      return {
        ok: false,
        relPlugin,
        relSource,
        message: `scriptSHA256 校验失败（实际 ${expected}）`,
      };
    }
    return { ok: true, relPlugin, relSource, message: `${storedScript.length} 字符，哈希正确` };
  }

  let next = setJsonField(raw, "script", script);
  next = setJsonField(next, "scriptSHA256", hash);

  // 写入前校验结果，避免损坏插件文件
  const verify = JSON.parse(next);
  if (verify.script !== script || verify.scriptSHA256 !== hash) {
    throw new Error("写入结果自检失败，文件未修改");
  }

  const changed = next !== raw;
  if (changed) fs.writeFileSync(pluginPath, next, "utf8");

  return {
    ok: true,
    relPlugin,
    relSource,
    changed,
    message: `${script.length} 字符，${hash.slice(0, 12)}…${changed ? "（已更新）" : "（无变化）"}`,
  };
}

function printHelp() {
  console.log(`用法:
  node utils/buildPlugins.js [插件JSON或源码文件...] [--check]

  (无文件参数)   构建全部插件
  --check        只校验 scriptSHA256 是否与 script 一致，不写入文件

示例:
  node utils/buildPlugins.js
  node utils/buildPlugins.js plugins/voice/minimax-tts-voice-plugin.json
  node utils/buildPlugins.js code/voice/minimaxTTSVoice.js`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("-h") || args.includes("--help")) {
    printHelp();
    return;
  }

  const options = { check: args.includes("--check") };
  const inputs = args.filter((arg) => !arg.startsWith("--"));
  const unknown = args.filter((arg) => arg.startsWith("--") && arg !== "--check");
  if (unknown.length) throw new Error(`未知参数: ${unknown.join(", ")}（使用 --help 查看用法）`);

  const targets = [];
  if (inputs.length === 0) {
    targets.push(...listPluginFiles());
  } else {
    for (const input of inputs) {
      const filePath = path.resolve(process.cwd(), input);
      if (!fs.existsSync(filePath)) throw new Error(`文件不存在: ${input}`);
      if (filePath.endsWith(".json")) targets.push(filePath);
      else if (filePath.endsWith(".js")) targets.push(findPluginFile(filePath));
      else throw new Error(`不支持的文件类型: ${input}`);
    }
  }

  let failed = 0;
  let changed = 0;
  for (const pluginPath of targets) {
    try {
      const result = await buildOne(pluginPath, options);
      if (!result.ok) failed += 1;
      if (result.changed) changed += 1;
      console.log(`${result.ok ? "✓" : "✗"} ${result.relPlugin}  ← ${result.relSource}\n  ${result.message}`);
    } catch (err) {
      failed += 1;
      console.log(`✗ ${path.relative(ROOT, pluginPath)}\n  ${err.message}`);
    }
  }

  const summary = options.check
    ? `校验完成: ${targets.length - failed}/${targets.length} 个插件通过`
    : `构建完成: ${targets.length} 个插件，${changed} 个已更新，${failed} 个失败`;
  console.log(`\n${summary}`);

  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error("执行失败:", err.message);
  process.exitCode = 1;
});

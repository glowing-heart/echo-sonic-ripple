#!/usr/bin/env node
/**
 * 零依赖单文件 ESM 构建器：
 * 将 src/ 下的模块化源码严格按拓扑顺序合并为 EchoMusic 插件所需的单文件 ESM (`echo-sonic-ripple/index.js`)。
 * （EchoMusic 通过 Blob URL 加载插件入口，因此运行时不能包含相对 import。）
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const srcDir = path.join(rootDir, "src");
const outDir = path.join(rootDir, "echo-sonic-ripple");
const outFile = path.join(outDir, "index.js");

const orderedFiles = [
  "palette.js",
  "audio-engine.js",
  "ripple-renderer.js",
  "lyric-engine.js",
  "settings.js",
  "plugin-entry.js",
];

function stripImportsAndExports(code, isEntry) {
  // 移除本地相对 import 语句（含多行 import { ... } from "./xxx.js";）
  let next = code.replace(
    /^\s*import\s+[\s\S]*?\s+from\s+["']\.\/[^"']+["'];?\s*$/gm,
    "",
  );
  if (!isEntry) {
    // 内部模块去掉 export 关键字，保留声明供单文件作用域共享
    next = next.replace(/^\s*export\s+(?=(const|let|var|async\s+function|function|class)\b)/gm, "");
  }
  return next.trim();
}

const chunks = [
  `/**`,
  ` * EchoMusic 声波回响歌词页插件 (echo-sonic-ripple)`,
  ` * 由 scripts/build-plugin.mjs 自动打包生成的自包含单文件 ESM。`,
  ` */`,
  ``,
];

for (let i = 0; i < orderedFiles.length; i++) {
  const file = orderedFiles[i];
  const fullPath = path.join(srcDir, file);
  const raw = fs.readFileSync(fullPath, "utf8");
  const isEntry = i === orderedFiles.length - 1;
  const body = stripImportsAndExports(raw, isEntry);

  chunks.push(`// ==================== ${file} ====================`);
  chunks.push(body);
  chunks.push("");
}

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(outFile, chunks.join("\n"), "utf8");
console.log(`Built ${outFile} (${fs.statSync(outFile).size} bytes)`);

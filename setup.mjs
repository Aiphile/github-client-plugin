#!/usr/bin/env node
/**
 * 把模板里的 __SERVER_PATH__ 替换为本机 server.js 的绝对路径，生成可直接粘贴的配置。
 * 用法：node setup.mjs   → 输出到 plugin/rendered/
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const server = path.resolve(here, 'mcp', 'server.js').replace(/\\/g, '\\\\');
const serverPlain = path.resolve(here, 'mcp', 'server.js');
const out = path.join(here, 'rendered');
fs.mkdirSync(out, { recursive: true });

const templates = [
  ['adapters/opencode/opencode.jsonc', 'opencode.json'],
  ['adapters/deepseek-harness/mcp.json', 'deepseek-harness-mcp.json'],
  ['adapters/workbuddy/mcp.json', 'workbuddy-mcp.json'],
  ['adapters/generic/mcp.json', 'generic-mcp.json'],
];
for (const [src, dst] of templates) {
  const p = path.join(here, src);
  if (!fs.existsSync(p)) continue;
  let text = fs.readFileSync(p, 'utf8');
  text = text.replaceAll('__SERVER_PATH_ESC__', server).replaceAll('__SERVER_PATH__', serverPlain);
  fs.writeFileSync(path.join(out, dst), text, 'utf8');
  console.log('已生成', path.join('rendered', dst));
}
console.log('\nserver.js 绝对路径：', serverPlain);
console.log('提示：把这些配置合并进你的 harness 配置，或直接把「命令 node + 参数 ' + serverPlain + '」填进该 harness 的 MCP（stdio）设置。');
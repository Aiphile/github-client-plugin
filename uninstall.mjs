#!/usr/bin/env node
/**
 * GitHub Client Harness Plugin — 卸载脚本
 *
 * 默认只清理本目录下生成的 rendered/ 配置缓存。
 * 加 --config <文件> 会从 harness 配置里安全移除 github-client MCP 项（自动备份 .bak）。
 * 加 --remove-self --yes 会在清理完成后删除整个插件目录，做到完全卸载。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const yes = args.includes('--yes');
const removeSelf = args.includes('--remove-self');
const configs = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--config') {
    if (!args[i + 1]) { console.error('错误：--config 后面需要文件路径'); process.exit(2); }
    configs.push(args[i + 1]); i++;
  } else if (args[i].startsWith('--config=')) {
    configs.push(args[i].slice('--config='.length));
  }
}

if (args.includes('--help') || args.includes('-h')) {
  console.log(`用法：
  node uninstall.mjs                          清理 rendered/ 配置缓存（保留插件文件）
  node uninstall.mjs --config <harness配置>   同时移除配置中的 github-client 项
  node uninstall.mjs --remove-self --yes      清理后删除整个插件目录（完全卸载）
  可加 --dry-run 预览，不会写入或删除任何文件。`);
  process.exit(0);
}

function stripJsonc(text) {
  let out = '';
  let inStr = false, esc = false, line = false, block = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i], n = text[i + 1];
    if (line) { if (c === '\n') { line = false; out += c; } continue; }
    if (block) { if (c === '*' && n === '/') { block = false; i++; } continue; }
    if (inStr) {
      out += c;
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; out += c; continue; }
    if (c === '/' && n === '/') { line = true; i++; continue; }
    if (c === '/' && n === '*') { block = true; i++; continue; }
    out += c;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

function hasGithubClient(json) {
  const maps = [json.mcpServers, json.mcp, json.servers, json.mcp && json.mcp.servers];
  return maps.some(m => m && typeof m === 'object' && Object.prototype.hasOwnProperty.call(m, 'github-client'));
}

function findObjectEnd(text, openIdx) {
  let depth = 0, inStr = false, esc = false, line = false, block = false;
  for (let i = openIdx; i < text.length; i++) {
    const c = text[i], n = text[i + 1];
    if (line) { if (c === '\n') line = false; continue; }
    if (block) { if (c === '*' && n === '/') { block = false; i++; } continue; }
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; continue; }
    if (c === '/' && n === '/') { line = true; i++; continue; }
    if (c === '/' && n === '*') { block = true; i++; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return i; }
  }
  return -1;
}

/** 在保留其它字段与注释的前提下，删除 "github-client": { ... } 这一项 */
function removeGithubClientEntry(text) {
  let changed = 0;
  for (let guard = 0; guard < 20; guard++) {
    const re = /"github-client"\s*:\s*\{/g;
    const m = re.exec(text);
    if (!m) break;
    const keyStart = m.index;
    const openIdx = text.indexOf('{', m.index + m[0].length - 1);
    const closeIdx = findObjectEnd(text, openIdx);
    if (closeIdx < 0) throw new Error('配置结构不完整，无法定位 github-client 项');
    let start = keyStart, end = closeIdx + 1;
    let i = start - 1;
    while (i >= 0 && /\s/.test(text[i])) i--;
    if (text[i] === ',') {
      start = i;
    } else {
      let j = end;
      while (j < text.length && /\s/.test(text[j])) j++;
      if (text[j] === ',') end = j + 1;
    }
    text = text.slice(0, start) + text.slice(end);
    changed++;
  }
  return { text, changed };
}

function removeFromConfig(file) {
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) { console.log(`跳过：找不到配置文件 ${abs}`); return false; }
  const raw = fs.readFileSync(abs, 'utf8');
  let parsed;
  try {
    parsed = JSON.parse(stripJsonc(raw));
  } catch (e) {
    console.error(`跳过：${abs} 不是可解析的 JSON/JSONC（${e.message}）`); return false;
  }
  if (!hasGithubClient(parsed)) {
    console.log(`无需修改：${abs} 中没有 github-client 配置项`); return true;
  }
  if (dryRun) {
    console.log(`将移除：${abs} 中的 github-client 配置项（dry-run）`); return true;
  }
  const { text, changed } = removeGithubClientEntry(raw);
  try {
    JSON.parse(stripJsonc(text));
  } catch (e) {
    console.error(`跳过：移除 ${abs} 的 github-client 项后结构校验失败（${e.message}），原文件未改动`); return false;
  }
  const backup = abs + '.ghclient-uninstall.bak';
  fs.copyFileSync(abs, backup);
  fs.writeFileSync(abs, text, 'utf8');
  console.log(`已移除 ${abs} 中的 github-client 配置项（${changed} 处），备份：${backup}`);
  return true;
}

let ok = true;
// 1) 清理 setup.mjs 生成的本机路径缓存
const rendered = path.join(here, 'rendered');
if (fs.existsSync(rendered)) {
  if (dryRun) console.log(`将删除生成的配置缓存：${rendered}（dry-run）`);
  else { fs.rmSync(rendered, { recursive: true, force: true }); console.log(`已删除生成的配置缓存：${rendered}`); }
} else {
  console.log('无需清理：rendered/ 不存在');
}

// 2) 清理 harness 配置中的 MCP 项
for (const c of configs) {
  if (!removeFromConfig(c)) ok = false;
}

// 3) 最后一步：删除插件自身目录
if (removeSelf) {
  if (!yes) {
    console.log('提示：--remove-self 会删除整个插件目录；确认执行请再加 --yes。');
    ok = false;
  } else if (dryRun) {
    console.log(`将删除插件目录：${here}（dry-run）`);
  } else if (path.basename(here) === 'plugin' || fs.existsSync(path.join(here, 'mcp', 'server.js'))) {
    if (path.dirname(here).toLowerCase() === here.toLowerCase()) {
      console.error('拒绝删除文件系统根目录。'); ok = false;
    } else {
      console.log(`已删除插件目录：${here}`);
      fs.rmSync(here, { recursive: true, force: true });
    }
  } else {
    console.error(`拒绝删除：${here} 看起来不是 GitHub Client 插件目录`); ok = false;
  }
}

if (ok) {
  if (!removeSelf) {
    console.log('\n剩余手动步骤（如已完成可忽略）：');
    console.log('1. 从 harness 的 MCP 配置中删除名为 github-client 的服务（或用 --config <文件> 自动处理）；');
    console.log('2. 如果曾把 adapters/workbuddy/ 复制到 harness 插件目录，删除那份副本；');
    console.log('3. 删除本插件目录即可完全卸载（或运行 node uninstall.mjs --remove-self --yes）；');
    console.log('4. 重启 harness，工具列表不再出现 github_client_*。');
  } else if (dryRun) {
    console.log('dry-run 完成：没有删除任何文件。');
  } else {
    console.log('插件已完全卸载：重启 harness 后即可生效。');
  }
}
process.exit(ok ? 0 : 1);

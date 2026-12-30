#!/usr/bin/env node
/**
 * GitHub Client · 通用 Harness 插件（MCP stdio server）
 *
 * 纯 Node 标准库（Node 18+），不依赖任何 npm 包。
 * 作用：把「GitHub 独立客户端（Windows/Android）」的本地控制 API 暴露成 MCP 工具，
 *      任何支持 MCP 的 harness（DeepSeek Harness / WorkBuddy / CodeBuddy / OpenCode /
 *      Claude Desktop / Cursor / Cline ...）都能直接调用：浏览 GitHub、中文翻译、
 *      下载管理、开关加速、还原网络、读取加速状态。
 *
 * 用法：node server.js            （默认连接 http://127.0.0.1:17892）
 *      GH_CLIENT_API=http://127.0.0.1:17892 node server.js
 */
'use strict';

const readline = require('readline');
const path = require('path');

const API = (process.env.GH_CLIENT_API || 'http://127.0.0.1:17892').replace(/\/+$/, '');
const VERSION = '3.0.0';
const PROTOCOL = '2024-11-05';

function apiFetch(pathname, opts = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeout || 15000);
  const url = API + pathname;
  const init = { method: opts.method || 'GET', headers: { 'Content-Type': 'application/json' }, signal: ctrl.signal };
  if (opts.body) init.body = JSON.stringify(opts.body);
  return fetch(url, init)
    .then(async (res) => {
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (_) { data = { raw: text }; }
      if (!res.ok) {
        const msg = (data && (data.error || data.message)) || `HTTP ${res.status}`;
        throw new Error(msg);
      }
      return data;
    })
    .catch((err) => {
      if (err && err.name === 'AbortError') throw new Error('请求 GitHub 客户端超时');
      const msg = err && err.message ? err.message : String(err);
      if (/fetch failed|ECONNREFUSED|connect/i.test(msg)) {
        throw new Error('无法连接 GitHub 客户端（' + API + '）。请先打开桌面版 GitHub 客户端；插件通过它的本地控制接口工作。');
      }
      throw new Error(msg);
    })
    .finally(() => clearTimeout(timer));
}

function fmtBytes(n) {
  n = Number(n) || 0;
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
  return (n / 1024 / 1024).toFixed(1) + ' MB';
}

function summarizeStatus(st) {
  if (!st) return '无状态数据';
  const a = st.accel || {};
  const active = !!(st.accelerating || a.accelerating);
  const lines = [];
  lines.push(`加速状态：${active ? '加速中' : '未加速'}${a.noAccel ? '（--no-accel 直连测试模式）' : ''}`);
  const px = a.proxy || {};
  lines.push(`本地代理：${px.running ? '运行中' : '未运行'} ${px.host || '127.0.0.1'}:${px.port || 17890}`);
  const sys = a.system || {};
  lines.push(`系统代理：${sys.enable ? '已接管 ' + (sys.server || '') : '未接管'}`);
  const git = a.git || {};
  lines.push(`Git 代理：${git.http || git.https ? '已设置 ' + (git.http || git.https) : '未设置'}`);
  const stats = a.stats || {};
  if (stats.total) lines.push(`加速请求：${stats.total}（直通 ${stats.accelerated ?? 0}）· 活跃连接：${stats.active ?? 0} · 流量：↑${fmtBytes(stats.bytesUp)} ↓${fmtBytes(stats.bytesDown)}`);
  const tr = a.test && a.test.result;
  if (tr) lines.push(`连通性检测：${tr.ok ? '正常' : '异常'}${tr.ms ? '（' + tr.ms + ' ms）' : ''}${tr.error ? ' · ' + tr.error : ''}${tr.stage ? ' · ' + tr.stage : ''}`);
  else lines.push('连通性检测：尚未检测');
  lines.push(`网页中文化：${st.translateEnabled ? '开' : '关'} · 界面语言：${st.language === 'en' ? 'English' : '中文'}`);
  if (st.url) lines.push(`最近打开的页面：${st.url}`);
  const dls = Array.isArray(st.downloads) ? st.downloads : [];
  if (!dls.length) lines.push('下载任务：无');
  else {
    lines.push(`下载任务（${dls.length}）：`);
    for (const d of dls) {
      const pct = d.totalBytes > 0 ? Math.round((d.receivedBytes / d.totalBytes) * 100) : (d.state === 'completed' ? 100 : 0);
      lines.push(`  - [${d.id}] ${d.filename || d.name || 'file'} · ${d.state} · ${pct}%${d.totalBytes > 0 ? ' · ' + fmtBytes(d.receivedBytes) + '/' + fmtBytes(d.totalBytes) : ''}`);
    }
  }
  return lines.join('\n');
}

const TOOLS = [
  {
    name: 'github_client_status',
    description: '读取 GitHub 客户端当前状态：加速是否开启、系统/Git 代理、连通性、当前页面、网页中文化、下载任务列表。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: async () => summarizeStatus(await apiFetch('/api/status')),
  },
  {
    name: 'github_client_open',
    description: '打开或切换到客户端里的 GitHub 页面。不传 url 时回到首页。',
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string', description: 'GitHub 网址，例如 https://github.com/Aiphile/github-accelerator' } },
      additionalProperties: false,
    },
    handler: async (args) => {
      const url = args && args.url ? String(args.url) : '';
      if (!url) {
        await apiFetch('/api/open', { method: 'POST', body: {} });
        return '已打开 GitHub 客户端首页';
      }
      const r = await apiFetch('/api/navigate', { method: 'POST', body: { url } });
      return '已打开：' + (r.url || url);
    },
  },
  {
    name: 'github_client_search',
    description: '在 GitHub 上搜索仓库 / 代码 / 问题 / 用户 / 讨论，并在客户端内打开搜索结果页。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '搜索关键词' },
        type: { type: 'string', enum: ['repositories', 'code', 'issues', 'users', 'discussions', 'commits'], description: '搜索类型，默认 repositories' },
      },
      required: ['query'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const q = String((args && args.query) || '').trim();
      if (!q) throw new Error('缺少搜索关键词 query');
      const type = String((args && args.type) || 'repositories');
      const allowed = ['repositories', 'code', 'issues', 'users', 'discussions', 'commits'];
      const url = 'https://github.com/search?q=' + encodeURIComponent(q) + '&type=' + (allowed.includes(type) ? type : 'repositories');
      await apiFetch('/api/navigate', { method: 'POST', body: { url } });
      return '已在客户端打开 GitHub 搜索：' + q + '（' + type + '）';
    },
  },
  {
    name: 'github_client_translate',
    description: '开启或关闭 GitHub 网页的中文化翻译。',
    inputSchema: {
      type: 'object',
      properties: { enabled: { type: 'boolean', description: 'true 开启，false 关闭并还原英文' } },
      required: ['enabled'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const enabled = !!(args && args.enabled);
      await apiFetch('/api/translate', { method: 'POST', body: { enabled } });
      return enabled ? '网页中文化已开启' : '网页中文化已关闭（已还原英文）';
    },
  },
  {
    name: 'github_client_language',
    description: '切换客户端界面语言（中文 / English）。选中文会默认开启网页中文化，选英文默认关闭。',
    inputSchema: {
      type: 'object',
      properties: { language: { type: 'string', enum: ['zh', 'en'] } },
      required: ['language'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const language = args && args.language === 'en' ? 'en' : 'zh';
      await apiFetch('/api/prefs', { method: 'POST', body: { language } });
      return language === 'en' ? 'Interface language switched to English' : '界面语言已切换为中文';
    },
  },
  {
    name: 'github_client_accelerate',
    description: '开关内置加速器。action 可选 on（开启）、off（关闭并还原网络）、toggle（切换）；也可以只传 enabled=true/false。',
    inputSchema: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean', description: 'true 开启加速，false 关闭并还原' },
        action: { type: 'string', enum: ['on', 'off', 'toggle'] },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      let res;
      if (args && args.action === 'on') res = await apiFetch('/api/accelerate/on', { method: 'POST', body: {}, timeout: 60000 });
      else if (args && args.action === 'off') res = await apiFetch('/api/accelerate/off', { method: 'POST', body: {}, timeout: 60000 });
      else if (args && args.action === 'toggle') res = await apiFetch('/api/toggle', { method: 'POST', body: {}, timeout: 60000 });
      else if (args && typeof args.enabled === 'boolean') res = await apiFetch('/api/accelerate', { method: 'POST', body: { enabled: args.enabled }, timeout: 60000 });
      else throw new Error('请提供 action（on/off/toggle）或 enabled（true/false）');
      const on = !!(res && (res.accelerating || (res.accel && res.accel.accelerating)));
      return on ? '加速已开启' : '加速已关闭，网络已还原为直连';
    },
  },
  {
    name: 'github_client_restore_network',
    description: '还原网络：关闭加速、恢复系统代理与 Git 代理为直连状态，并保持客户端继续以直连方式浏览。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: async () => {
      await apiFetch('/api/restore', { method: 'POST', body: {}, timeout: 60000 });
      return '网络已还原：系统代理与 Git 代理已清空，当前为直连浏览';
    },
  },
  {
    name: 'github_client_selftest',
    description: '执行一次 GitHub 连通性检测，返回是否可达与耗时。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: async () => {
      const r = await apiFetch('/api/selftest', { method: 'POST', body: {}, timeout: 40000 });
      const t = (r && r.result) || r || {};
      return `连通性检测：${t.ok ? '正常' : '失败'}${t.ms ? ' · ' + t.ms + ' ms' : ''}${t.error ? ' · ' + t.error : ''}`;
    },
  },
  {
    name: 'github_client_download',
    description: '让客户端下载一个 GitHub 文件或 Release 附件（仅 https 的 github.com / githubusercontent.com 域）。下载在客户端下载管理器中进行，可在 github_client_downloads 里查看/控制。',
    inputSchema: {
      type: 'object',
      properties: { url: { type: 'string', description: 'https://github.com/... 或 https://raw.githubusercontent.com/... 等下载地址' } },
      required: ['url'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const url = String((args && args.url) || '').trim();
      if (!url) throw new Error('缺少 url');
      const r = await apiFetch('/api/download', { method: 'POST', body: { url } });
      const d = (r && (r.download || r.item)) || {};
      return `已加入下载：${d.filename || d.name || url}${d.id ? '（' + d.id + '）' : ''}`;
    },
  },
  {
    name: 'github_client_downloads',
    description: '查看下载任务，或对某个任务执行操作。action：pause（暂停）、resume（继续）、cancel（取消）、retry（重试）、open（打开）、reveal（定位）、remove（移除）、clearFinished（清除已完成）、open-dir（打开下载文件夹）、clear-all（清空列表）。',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['pause', 'resume', 'cancel', 'retry', 'open', 'reveal', 'remove', 'clearFinished', 'open-dir', 'clear-all'] },
        id: { type: 'string', description: '任务 id（action 为 pause/resume/cancel/retry/open/reveal/remove 时必填）' },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      if (!args || !args.action) {
        const st = await apiFetch('/api/status');
        const dls = Array.isArray(st.downloads) ? st.downloads : [];
        if (!dls.length) return '当前没有下载任务';
        return dls.map((d) => {
          const pct = d.totalBytes > 0 ? Math.round((d.receivedBytes / d.totalBytes) * 100) : (d.state === 'completed' ? 100 : 0);
          return `[${d.id}] ${d.filename || d.name || 'file'} · ${d.state} · ${pct}% · ${fmtBytes(d.receivedBytes)}/${fmtBytes(d.totalBytes)}` + (d.savePath ? ' · ' + d.savePath : '');
        }).join('\n');
      }
      const action = String(args.action);
      const body = { action };
      if (args.id) body.id = String(args.id);
      const r = await apiFetch('/api/downloads/action', { method: 'POST', body });
      return '已执行下载操作：' + action + (r && r.message ? ' · ' + r.message : '');
    },
  },
];

const TOOL_MAP = new Map(TOOLS.map((t) => [t.name, t]));

function send(msg) {
  try { process.stdout.write(JSON.stringify(msg) + '\n'); } catch (_) {}
}

function reply(id, result) { send({ jsonrpc: '2.0', id, result }); }
function replyError(id, code, message) { send({ jsonrpc: '2.0', id, error: { code, message } }); }

async function handle(msg) {
  if (!msg || typeof msg !== 'object') return;
  const { id, method, params } = msg;
  if (method === 'notifications/initialized' || method === 'notifications/cancelled' || method === 'notifications/roots/list_changed') return;
  if (method === 'initialize') {
    reply(id, {
      protocolVersion: PROTOCOL,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'github-client', version: VERSION },
      instructions: 'GitHub 独立客户端（桌面/Android）的通用插件：可浏览 GitHub、切换中文翻译、管理下载、开关加速与还原网络。使用前请先打开 GitHub 客户端。',
    });
    return;
  }
  if (method === 'ping') { reply(id, {}); return; }
  if (method === 'tools/list') {
    reply(id, { tools: TOOLS.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })) });
    return;
  }
  if (method === 'tools/call') {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    const tool = TOOL_MAP.get(name);
    if (!tool) { replyError(id, -32602, '未知工具：' + name); return; }
    try {
      const text = await tool.handler(args);
      reply(id, { content: [{ type: 'text', text: String(text) }] });
    } catch (err) {
      reply(id, { content: [{ type: 'text', text: '操作失败：' + (err && err.message ? err.message : String(err)) }], isError: true });
    }
    return;
  }
  if (method === 'resources/list') { reply(id, { resources: [] }); return; }
  if (method === 'prompts/list') { reply(id, { prompts: [] }); return; }
  if (id !== undefined) replyError(id, -32601, 'Method not found: ' + method);
}

if (require.main === module) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity, terminal: false });
  rl.on('line', (line) => {
    const s = line.trim();
    if (!s) return;
    let msg;
    try { msg = JSON.parse(s); } catch (_) { return; }
    handle(msg).catch((err) => {
      if (msg && msg.id !== undefined) replyError(msg.id, -32603, err && err.message ? err.message : String(err));
    });
  });
  rl.on('close', () => process.exit(0));
  process.stdin.on('error', () => process.exit(0));
  process.stdout.on('error', () => process.exit(0));
  process.stderr.write(`[github-client-mcp] v${VERSION} ready, API=${API}\n`);
}

module.exports = { TOOLS, handle, summarizeStatus };
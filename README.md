# 通用 Harness 插件 · GitHub Client Plugin v3.0.0

把「GitHub 独立客户端」的能力做成 **MCP（Model Context Protocol）stdio server**，可以接入任何支持 MCP 的 harness：DeepSeek Harness、WorkBuddy / CodeBuddy、OpenCode、Claude Desktop、Cursor、Cline、Cherry Studio、自研 Agent 等。

> 它不是加速器插件。它调用的是**正在运行的 GitHub 客户端**（桌面版）的本地控制 API `http://127.0.0.1:17892`，能帮 AI 操作客户端的浏览、翻译、下载与加速面板。
>
> 分仓发布：本仓库只含通用 Harness 插件；桌面客户端见 [Aiphile/github-client](https://github.com/Aiphile/github-client)，Android 客户端见 [Aiphile/github-client-android](https://github.com/Aiphile/github-client-android)。

## 1. 一分钟接入（万用方式）

1. 打开桌面版 GitHub 客户端（`GitHub Client.exe` 或 `electron .`）。
2. 在你的 harness 的 MCP / 工具设置里新增一个 **stdio** 服务：
   - 名称：`github-client`
   - 命令：`node`
   - 参数：`<本目录绝对路径>\mcp\server.js`（例如 `<插件目录>\mcp\server.js`，把插件放到没有中文/空格的目录更稳妥）
   - 环境变量：`GH_CLIENT_API=http://127.0.0.1:17892`（可选，默认就是这个地址）
3. 重启/刷新 harness，工具列表里应出现 `github_client_*` 开头的 10 个工具。

运行 `node setup.mjs` 会把上表里的绝对路径替换好，在 `rendered/` 生成可直接使用的配置：

```
plugin/rendered/
  opencode.json
  deepseek-harness-mcp.json
  workbuddy-mcp.json
  generic-mcp.json
```

## 2. 各 harness 示例

### OpenCode

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "github-client": {
      "type": "local",
      "command": ["node", "C:\\path\\to\\plugin\\mcp\\server.js"],
      "environment": { "GH_CLIENT_API": "http://127.0.0.1:17892" },
      "enabled": true
    }
  }
}
```

把 `rendered/opencode.json` 的 `mcp` 字段合并进项目根目录 `opencode.json` 或全局配置即可；OpenCode 也支持在项目 `.opencode/tools/` 写自定义工具，但 MCP 已足够覆盖全部能力。

### DeepSeek Harness

DeepSeek Harness 通过 MCP 客户端（stdio / Streamable HTTP）接入外部工具。把下面片段登记到它的 MCP 设置（或配置文件的 `mcpServers`）：

```json
{
  "mcpServers": {
    "github-client": {
      "command": "node",
      "args": ["C:\\path\\to\\plugin\\mcp\\server.js"],
      "env": { "GH_CLIENT_API": "http://127.0.0.1:17892" }
    }
  }
}
```

接入后工具通常显示为 `mcp__github-client__github_client_status` 等（deepseek harness 的 `mcp__<server>__<tool>` 命名）。不同版本的配置入口可能在「设置 → MCP / 扩展」或 `.dsh/` 下，按你安装版本的实际入口填写即可，命令和参数与上面完全一致。

### WorkBuddy / CodeBuddy

插件目录结构（`adapters/workbuddy/`，把 `mcp.json` 里的 `__SERVER_PATH_ESC__` 换成本机路径，或直接使用 `rendered/workbuddy-mcp.json`）：

```
github-client/
├─ .codebuddy-plugin/
│  └─ plugin.json        # 插件元信息，声明 mcpServers: ./mcp.json
└─ mcp.json              # mcpServers.github-client（node + server.js 绝对路径）
```

把整个文件夹放到 WorkBuddy/CodeBuddy 的本地插件目录（或其设置里选择「从本地目录加载插件」），启用即可。若你的版本使用 `PLUGIN_ROOT` 变量，可把 `mcp.json` 的 args 改成 `["${CODEBUDDY_PLUGIN_ROOT}/mcp/server.js"]`——但最稳妥的是绝对路径。

### 其它 MCP 客户端

使用 `rendered/generic-mcp.json` 里的 `mcpServers` 片段（Claude Desktop：`claude_desktop_config.json`；Cursor：`.cursor/mcp.json`；Cline：MCP Servers 面板 / `cline_mcp_settings.json`）。

## 3. 工具与示例指令

| 工具 | 说明 | 示例对 AI 说 |
| --- | --- | --- |
| `github_client_status` | 加速/代理/连通性/页面/下载/语言状态 | “看看 GitHub 客户端现在加速开了没” |
| `github_client_open` | 打开 GitHub 页面或回首页 | “在客户端打开 Aiphile/github-accelerator” |
| `github_client_search` | 搜索仓库/代码/Issue/用户/讨论/提交 | “在 GitHub 搜一下 electron 的 issues” |
| `github_client_translate` | 开关网页中文化 | “把 GitHub 页面切回中文” |
| `github_client_language` | 切界面语言 zh / en | “界面换成英文” |
| `github_client_accelerate` | on / off / toggle | “打开加速” |
| `github_client_restore_network` | 还原网络为直连 | “还原网络，别走代理” |
| `github_client_selftest` | 连通性检测 | “测一下 GitHub 通不通” |
| `github_client_download` | 添加 GitHub 下载 | “下载这个仓库的 zip：https://codeload.github.com/...” |
| `github_client_downloads` | 查看/控制下载任务 | “把下载暂停一下” / “继续下载” / “列出下载任务” |

`github_client_downloads` 的 `action`：`pause`、`resume`、`cancel`、`retry`、`open`、`reveal`、`remove`、`clearFinished`、`open-dir`、`clear-all`（需带 `id` 的除外：`clearFinished`/`open-dir`/`clear-all` 不需要 id）。

## 4. 协议与调试

- 仅标准库，无 npm 依赖；Node >= 18（使用全局 `fetch`）。
- 协议：JSON-RPC 2.0 over stdio，按行分隔；支持 `initialize`、`ping`、`tools/list`、`tools/call`、`resources/list`（空）、`prompts/list`（空）。
- 环境变量：`GH_CLIENT_API` 可改控制 API 地址（默认 `http://127.0.0.1:17892`）。
- 自测：运行 `node setup.mjs` 可重新生成 4 份可直接粘贴的配置；随后用你的 MCP 客户端连接 `mcp/server.js` 即可验证。

## 5. 故障排查

| 现象 | 处理 |
| --- | --- |
| 工具提示「无法连接 GitHub 客户端」 | 先打开桌面客户端；确认 `http://127.0.0.1:17892/api/health` 可访问（浏览器打开能看到 `"ok":true`） |
| harness 看不到工具 | 检查命令是 `node`（不是 `node.exe` 路径写错）、参数路径没有中文/空格问题（用引号/转义）、Node >= 18；重启 harness |
| 下载失败 URL_NOT_ALLOWED | 客户端只接受 https 的 `github.com` / `*.githubusercontent.com`（含 codeload、raw、objects 等）地址 |
| 找不到 `node` | 把命令改为本机 `node.exe` 的绝对路径（设置里看 `where node`） |

## 6. 完全卸载

插件本身只是本地文件 + 你写进 harness 配置的一条 stdio 命令：**不装服务、不写注册表、不驻留后台进程**。卸载分三步，全部可逆/可核对：

1. **清理生成的本机路径缓存**（endered/）：
   `node uninstall.mjs`
2. **从 harness 配置里移除 github-client 项**：
   `node uninstall.mjs --config <你的 harness 配置文件>`
   - 支持 JSON / JSONC（OpenCode、Claude Desktop、Cursor、Cline、DeepSeek Harness 等的 MCP 配置），保留其它配置项和注释；
   - 修改前会在同目录生成 `.ghclient-uninstall.bak` 备份；结构校验失败时不会改动原文件；
   - 可重复传多个 `--config`。WorkBuddy / CodeBuddy 如果是以「本地插件目录」加载的，请在 harness 里停用并删除那份插件副本目录。
3. **删除本插件目录**（最后一步，彻底清除）：
   `node uninstall.mjs --remove-self --yes`
   或者手动删除 `github-client-plugin` 整个文件夹。之后重启 harness，工具列表里不会再出现 `github_client_*`。

> 提示：加 `--dry-run` 可以预览将清理哪些文件/配置项，不实际写入或删除。桌面客户端与 Android 客户端各自的仓库里也提供对应的「完全卸载」入口。

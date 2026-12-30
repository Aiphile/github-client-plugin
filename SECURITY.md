# Security Policy / 安全政策

## Supported versions / 支持版本

仅最新发布版本（v3.0.0）获得安全修复。

## Reporting a vulnerability / 漏洞反馈

请通过 GitHub 仓库的 **Security → Report a vulnerability** 私密渠道提交，不要在公开 Issue 中披露利用细节。

## Privacy statement / 隐私说明

- 本插件只是一个本地 stdio MCP server（纯 Node.js 标准库），只连接正在运行的桌面客户端本地控制 API `http://127.0.0.1:17892`，不直接访问外网、不上传数据。
- 不保存任何凭据；`setup.mjs` 只把本机 `server.js` 绝对路径写入 `rendered/`（已在 `.gitignore` 中排除）。
- 完全卸载：`node uninstall.mjs` 清理 `rendered/`；`--config <文件>` 安全移除 harness 配置中的 `github-client` 项并备份 `.ghclient-uninstall.bak`；`--remove-self --yes` 删除整个插件目录。

## Audit notes / 审计说明

- `127.0.0.1:17892` 是桌面客户端的本机回环控制端口，不是内网服务地址。
- 配置模板中的 `C:\path\to\plugin\mcp\server.js` 是占位示例路径，不含真实用户名。
- 仓库内不存在真实个人邮箱、访问令牌、私钥或密码。